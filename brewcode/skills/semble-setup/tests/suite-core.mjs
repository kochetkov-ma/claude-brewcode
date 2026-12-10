#!/usr/bin/env node
// suite-core.mjs (unit B) — lib/semble-common.sh, semble-mcp.sh, semble-cache.sh, semble-state.sh.
// GIVEN repos, cache root, HOME, ~/.claude.json in one mkdtemp base | WHEN real scripts run | THEN unconditional exact checks; no tests/run.sh dependency, real ~/.claude, cache, tree untouched.
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync,
  readdirSync, realpathSync, statSync, utimesSync, chmodSync,
} from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPTS = join(HERE, '..', 'scripts');
const LIB = join(SCRIPTS, 'lib', 'semble-common.sh');
const MCP_SH = join(SCRIPTS, 'semble-mcp.sh');
const CACHE_SH = join(SCRIPTS, 'semble-cache.sh');
const STATE_SH = join(SCRIPTS, 'semble-state.sh');

const PIN = 'semble[mcp]==0.9.0';

// ── isolated base ───────────────────────────────────────────────────────────
const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'semble-b-')));
const HOME = join(BASE, 'home');
const PROJ = join(BASE, 'proj');
const REPO_A = join(BASE, 'repo-a');
const REPO_B = join(BASE, 'repo-b');
const REPO_C = join(BASE, 'repo-c');
const CODE_ROOT = join(BASE, 'cache', 'semble-code');
const STUB = join(BASE, 'claude-stub');
const LOG = join(BASE, 'claude-calls.log');
for (const d of [HOME, PROJ, REPO_A, REPO_B, REPO_C, CODE_ROOT]) mkdirSync(d, { recursive: true });
writeFileSync(join(REPO_A, 'main.py'), 'def main():\n    return 1\n');
writeFileSync(join(REPO_B, 'app.ts'), 'export const app = 1;\n');
writeFileSync(join(REPO_C, 'x.py'), 'x = 1\n');

// Stub `claude`: records argv AND the state phase observed at call time, which
// is how "checkpoint is written before the add" is proven.
writeFileSync(STUB, `#!/usr/bin/env bash
p=$(node -e 'const fs=require("fs");let s={};try{s=JSON.parse(fs.readFileSync(process.env.SEMBLE_STATE_PROBE,"utf8"))}catch(e){};process.stdout.write(String(s.phase||"none"))')
printf '%s|phase=%s\\n' "$*" "$p" >> "$SEMBLE_STUB_LOG"
echo stub-ok
exit \${SEMBLE_STUB_RC:-0}
`);
spawnSync('chmod', ['+x', STUB]);

const STATE_FILE = join(PROJ, '.claude', 'semble', 'state.json');

function env(extra = {}) {
  const e = {
    ...process.env,
    HOME,
    SEMBLE_TEST_HOME: HOME,
    SEMBLE_PROJECT_ROOT: PROJ,
    SEMBLE_CACHE_ROOT_CODE: CODE_ROOT,
    SEMBLE_CLAUDE_BIN: STUB,
    SEMBLE_STUB_LOG: LOG,
    SEMBLE_STATE_PROBE: STATE_FILE,
    SEMBLE_NO_NETWORK: '1',
    ...extra,
  };
  for (const k of Object.keys(extra)) if (extra[k] === undefined) delete e[k];
  return e;
}

// ── harness ─────────────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;
const results = [];

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  for (const k of ak) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k])) return false;
  }
  return true;
}

function check(name, actual, expected, message) {
  if (deepEqual(actual, expected)) {
    passed++;
    results.push(`  PASS  ${name}  (${message})`);
  } else {
    failed++;
    results.push(
      `  FAIL  ${name}  (${message} | actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)})`,
    );
  }
}

// Paths reach bash as env vars (T_LIB, callers' T_ARG), never spliced into the command text.
function sh(code, extra = {}) {
  const r = spawnSync('bash', ['-c', `. "$T_LIB"\n${code}`], {
    encoding: 'utf8', env: env({ T_LIB: LIB, ...extra }), timeout: 20000,
  });
  return { out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), status: r.status };
}

function run(script, args, extra = {}) {
  const r = spawnSync('bash', [script, ...args], {
    encoding: 'utf8', env: env(extra), timeout: 20000, maxBuffer: 64 * 1024 * 1024,
  });
  return { out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), status: r.status };
}

function json(res) {
  try { return JSON.parse(res.out); } catch (e) { return { __PARSE_ERROR__: String(e), raw: res.out }; }
}

function sha(file) {
  return existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'MISSING';
}

function tree(dir) {
  const out = [];
  const walk = (d, rel) => {
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n);
      const r = rel ? `${rel}/${n}` : n;
      if (statSync(p).isDirectory()) { out.push(`${r}/`); walk(p, r); } else { out.push(r); }
    }
  };
  if (existsSync(dir)) walk(dir, '');
  return out;
}

function pyHash(p) {
  const r = spawnSync('python3', ['-I', '-S', '-c',
    'import hashlib,sys,pathlib;print(hashlib.sha256(str(pathlib.Path(sys.argv[1]).expanduser().resolve()).encode()).hexdigest())',
    p], { encoding: 'utf8' });
  return (r.stdout || '').trim();
}

function writeClaudeJson(text) { writeFileSync(join(HOME, '.claude.json'), text); }
// "yes"/"no" — same rule semble-mcp.sh mcp_present() applies to the dump.
function mcpPresent() {
  const d = json(sh('sc_mcp_dump'));
  return (d.user || d.local || d.project) ? 'yes' : 'no';
}
function resetProject() { rmSync(join(PROJ, '.claude'), { recursive: true, force: true }); }
function resetLog() { rmSync(LOG, { force: true }); writeFileSync(LOG, ''); }

// ── 1. repo hash: byte-match against Python ────────────────────────────────
const hashA = sh('sc_repo_hash "$T_ARG"', { T_ARG: REPO_A });
const hashB = sh('sc_repo_hash "$T_ARG"', { T_ARG: REPO_B });
check('hash.python.repo-a', hashA.out, pyHash(REPO_A), 'sc_repo_hash == sha256(str(Path(p).expanduser().resolve()))');
check('hash.python.repo-b', hashB.out, pyHash(REPO_B), 'same equality for a second repo');
check('hash.distinct', hashA.out === hashB.out, false, 'two repos hash to two different directories');
check('hash.len.a', hashA.out.length, 64, 'hash is exactly 64 chars');
check('hash.len.b', hashB.out.length, 64, 'hash is exactly 64 chars');
check('hash.hex.a', /^[0-9a-f]{64}$/.test(hashA.out), true, 'hash is lowercase hex');
check('hash.hex.b', /^[0-9a-f]{64}$/.test(hashB.out), true, 'hash is lowercase hex');
check('hash.symlink-resolved', sh('sc_repo_hash "$T_ARG"', { T_ARG: join(BASE, 'repo-a', '.') }).out, hashA.out, '"." component normalised like Path.resolve()');
check('hash.missing-path.exit', sh('sc_repo_hash /no/such/dir-xyz').status, 1, 'unresolvable path exits 1 instead of hashing a guess');

// ── 2. index dir contract (deviation fix) ──────────────────────────────────
check('indexdir.ok', sh('sc_repo_index_dir "$T_ARG"', { T_ARG: REPO_A }).out, `${CODE_ROOT}/${hashA.out}/index-code-config-docs`,
  'combined code/config/docs uses its exact content-variant leaf');
check('indexdir.legacy', sh('sc_repo_legacy_index_dir "$T_ARG"', { T_ARG: REPO_A }).out, `${CODE_ROOT}/${hashA.out}/index`,
  'the pre-0.5.5 bare index remains separately addressable for migration');
check('indexdir.code-only', sh('SEMBLE_CONTENT_ARGS=code sc_repo_index_dir "$T_ARG"', { T_ARG: REPO_A }).out, `${CODE_ROOT}/${hashA.out}/index`,
  'code-only remains the canonical bare index variant');
check('indexdir.missing.exit', sh('sc_repo_index_dir /no/such/dir-xyz').status, 1,
  'unresolvable repo -> exit 1 instead of returning a partial variant path');

// ── 3. cache roots ─────────────────────────────────────────────────────────
const defCode = sh('sc_cache_root_code',
  { SEMBLE_CACHE_ROOT_CODE: undefined, XDG_CACHE_HOME: undefined }).out;
const expBase = process.platform === 'darwin' ? join(HOME, 'Library', 'Caches') : join(HOME, '.cache');
check('roots.default.code', defCode, join(expBase, 'semble-code'), 'default code root sits under the platform cache base');
check('roots.leaf.code', basename(defCode), 'semble-code', 'code root leaf is exactly semble-code');
check('roots.absolute', defCode.startsWith('/'), true, 'SEMBLE_CACHE_LOCATION must be absolute');
check('scope.combined', sh('sc_content_scope').out, 'code-config-docs',
  'the shared root is partitioned by a stable sorted content scope');
check('leaf.combined', sh('sc_index_leaf').out, 'index-code-config-docs',
  'the live combined corpus maps to its distinct 0.5.5 variant');
check('leaf.code-only', sh('sc_index_leaf code').out, 'index',
  'code-only retains the upstream bare-index compatibility leaf');

// ── 4. sc_mcp_state over the 7 config fixtures ─────────────────────────────
const CORRECT_CFG = {
  type: 'stdio', command: 'uvx',
  args: ['--from', PIN, 'semble', '--content', 'code', 'docs', 'config'],
  env: { SEMBLE_CACHE_LOCATION: CODE_ROOT },
  alwaysLoad: true,
};
// Same entry minus alwaysLoad. Without the key the semble tools stay deferred
// behind ToolSearch, so this is drift and must report stale_args.
const NO_ALWAYSLOAD_CFG = {
  type: 'stdio', command: 'uvx',
  args: ['--from', PIN, 'semble', '--content', 'code', 'docs', 'config'],
  env: { SEMBLE_CACHE_LOCATION: CODE_ROOT },
};
// The old two-bucket corpus: correct in every other respect, but it indexes
// zero markdown and evicts the CLI's index on every alternation.
const OLD_CONTENT_CFG = {
  type: 'stdio', command: 'uvx',
  args: ['--from', PIN, 'semble', '--content', 'code', 'config'],
  env: { SEMBLE_CACHE_LOCATION: CODE_ROOT },
  alwaysLoad: true,
};
const STALE_CFG = {
  type: 'stdio', command: 'uvx',
  args: ['--from', 'semble[mcp]', 'semble', '--content', 'code', 'config'],
  env: { SEMBLE_CACHE_LOCATION: join(HOME, 'Library', 'Caches', 'semble') },
};
const UPSTREAM_CFG = {
  type: 'stdio', command: 'uvx',
  args: ['--from', 'semble[mcp]', 'semble'], env: {},
};
const FIXTURES = {
  absent: JSON.stringify({ mcpServers: {} }),
  correct: JSON.stringify({ mcpServers: { semble_code: CORRECT_CFG } }),
  no_alwaysload: JSON.stringify({ mcpServers: { semble_code: NO_ALWAYSLOAD_CFG } }),
  alwaysload_false: JSON.stringify({ mcpServers: { semble_code: { ...NO_ALWAYSLOAD_CFG, alwaysLoad: false } } }),
  old_content: JSON.stringify({ mcpServers: { semble_code: OLD_CONTENT_CFG } }),
  stale: JSON.stringify({ mcpServers: { semble_code: STALE_CFG } }),
  wrongscope: JSON.stringify({ mcpServers: {}, projects: { [PROJ]: { mcpServers: { semble_code: CORRECT_CFG } } } }),
  // scope and args are both wrong: precedence (DESIGN 6.2) says wrong_scope wins
  wrongscope_stale: JSON.stringify({ mcpServers: {}, projects: { [PROJ]: { mcpServers: { semble_code: STALE_CFG } } } }),
  duplicate: JSON.stringify({ mcpServers: { semble_code: CORRECT_CFG }, projects: { [PROJ]: { mcpServers: { semble_code: CORRECT_CFG } } } }),
  upstream: JSON.stringify({ mcpServers: { semble: UPSTREAM_CFG } }),
  malformed: '{"mcpServers":{},}',
};
const EXPECTED_STATE = {
  absent: 'absent', correct: 'correct', stale: 'stale_args', wrongscope: 'wrong_scope',
  no_alwaysload: 'stale_args', alwaysload_false: 'stale_args', old_content: 'stale_args',
  wrongscope_stale: 'wrong_scope',
  duplicate: 'duplicate', upstream: 'upstream_unpinned', malformed: 'malformed',
};
for (const name of Object.keys(FIXTURES)) {
  writeClaudeJson(FIXTURES[name]);
  check(`mcpstate.${name}`, sh('sc_mcp_state').out, EXPECTED_STATE[name], `${name}.json -> ${EXPECTED_STATE[name]}`);
}

// ── 5. the exact registration command ──────────────────────────────────────
writeClaudeJson(FIXTURES.absent);
const EXPECTED_ADD = `${STUB} mcp add semble_code -s user -e SEMBLE_CACHE_LOCATION=${CODE_ROOT} -- uvx --from '${PIN}' semble --content code docs config`;
check('addcmd.exact', sh('sc_mcp_add_cmd').out, EXPECTED_ADD, 'whole-string equality with DESIGN 6.1, pin single-quoted');
check('addjson.payload', json(sh('sc_mcp_addjson_payload')), CORRECT_CFG, 'add-json payload deep-equals the approved config');

// ── 6. detect --json ───────────────────────────────────────────────────────
writeClaudeJson(FIXTURES.correct);
const detCorrect = json(run(MCP_SH, ['detect', '--json']));
check('detect.correct.state', detCorrect.state, 'correct', 'detect reports the matrix word');
check('detect.correct.diff', detCorrect.diff, [], 'no diff entries when the config matches');
check('detect.correct.expected', detCorrect.expected, { command: 'uvx', args: CORRECT_CFG.args, env: CORRECT_CFG.env, alwaysLoad: true }, 'expected block is the approved form');
check('detect.correct.conn', detCorrect.connectivity, 'connected', 'connectivity comes from `claude mcp get` exit status only');
check('detect.correct.schema', detCorrect.schema, 1, 'detect --json carries schema 1');

// GIVEN no semble_code in any scope WHEN detect THEN no bounded `claude mcp get` probe runs, connectivity unknown
for (const name of ['absent', 'upstream', 'malformed']) {
  writeClaudeJson(FIXTURES[name]);
  resetLog();
  const det = json(run(MCP_SH, ['detect', '--json']));
  check(`detect.${name}.noprobe`, [det.state, det.connectivity, readFileSync(LOG, 'utf8')],
    [EXPECTED_STATE[name], 'unknown', ''], 'nothing registered -> nothing to probe');
}

writeClaudeJson(FIXTURES.stale);
const detStale = json(run(MCP_SH, ['detect', '--json']));
check('detect.stale.state', detStale.state, 'stale_args', 'floating pin is detected as stale_args');
check('detect.stale.diff.fields', detStale.diff.map((d) => d.field), ['args', 'env.SEMBLE_CACHE_LOCATION', 'alwaysLoad'], 'diff names exactly the three wrong fields');
check('detect.stale.diff.expectedArgs', detStale.diff[0].expected, CORRECT_CFG.args.join(' '), 'diff carries the exact expected args');

// alwaysLoad drift: the ONLY wrong field, so it must be the only diff row.
writeClaudeJson(FIXTURES.no_alwaysload);
const detNoAlways = json(run(MCP_SH, ['detect', '--json']));
check('detect.noalways.state', detNoAlways.state, 'stale_args', 'a registration without alwaysLoad is drift, not correct');
check('detect.noalways.diff', detNoAlways.diff, [{ field: 'alwaysLoad', actual: '', expected: 'true' }], 'alwaysLoad is the single reported diff');
check('detect.noalways.human', run(MCP_SH, ['detect']).out.includes('alwaysLoad is not set'),
  true, 'human output names alwaysLoad explicitly');

// An explicit false is just as broken as an absent key.
writeClaudeJson(FIXTURES.alwaysload_false);
const detAlwaysFalse = json(run(MCP_SH, ['detect', '--json']));
check('detect.alwaysfalse.state', detAlwaysFalse.state, 'stale_args', 'alwaysLoad:false is drift');
check('detect.alwaysfalse.diff', detAlwaysFalse.diff, [{ field: 'alwaysLoad', actual: 'false', expected: 'true' }], 'the actual value is reported verbatim');

// Old two-bucket corpus: correct pin and alwaysLoad, wrong content set.
writeClaudeJson(FIXTURES.old_content);
const detOldContent = json(run(MCP_SH, ['detect', '--json']));
check('detect.oldcontent.state', detOldContent.state, 'stale_args', '`code config` is drift once the corpus includes docs');
check('detect.oldcontent.diff', detOldContent.diff,
  [{ field: 'args', actual: `--from ${PIN} semble --content code config`, expected: `--from ${PIN} semble --content code docs config` }],
  'the missing docs bucket surfaces as an args diff');

writeClaudeJson(FIXTURES.malformed);
check('detect.malformed.state', json(run(MCP_SH, ['detect', '--json'])).state, 'malformed', 'unparseable ~/.claude.json is reported, not repaired');

// ── 7. add: confirmation, checkpoint ordering, abort on malformed ──────────
writeClaudeJson(FIXTURES.malformed);
resetProject();
resetLog();
const addMalformed = run(MCP_SH, ['add', '--yes', '--json']);
check('add.malformed.exit', addMalformed.status, 1, 'malformed config -> ABORT exit 1');
check('add.malformed.abort', addMalformed.err.includes('ABORT'), true, 'ABORT message on stderr');
check('add.malformed.nostate', existsSync(STATE_FILE), false, 'nothing was written');
check('add.malformed.nocall', readFileSync(LOG, 'utf8'), '', 'claude was never invoked');

writeClaudeJson(FIXTURES.absent);
resetProject();
resetLog();
const addNoYes = run(MCP_SH, ['add', '--json']);
check('add.noyes.exit', addNoYes.status, 4, 'missing --yes -> exit 4');
check('add.noyes.status', json(addNoYes).status, 'needs_confirmation', 'reports needs_confirmation');
check('add.noyes.nocall', readFileSync(LOG, 'utf8'), '', 'nothing was registered');
check('add.noyes.nostate', existsSync(STATE_FILE), false, 'no state file was created');

resetLog();
dropBackups(HOME, '.claude.json.bak.');
const addOk = run(MCP_SH, ['add', '--yes', '--json']);
check('add.yes.exit', addOk.status, 0, 'add --yes exits 0');
check('add.yes.status', json(addOk).status, 'ok', 'reports ok');
// GIVEN an unregistered ~/.claude.json WHEN add --yes mutates it THEN it is backed up first, like repair and remove
const addBaks = bakList(HOME, '.claude.json.bak.').map((n) => join(HOME, n));
check('add.backup.count', addBaks.length, 1, 'add took exactly one backup of ~/.claude.json before registering');
check('add.backup.bytes', onlyBackupBody(HOME, '.claude.json.bak.'), FIXTURES.absent,
  'the backup is byte-identical to the pre-add file');
check('add.backup.json', json(addOk).backups, addBaks, 'the --json result names the backup path');
dropBackups(HOME, '.claude.json.bak.');
// add-json is the primary form: it is the only one that can carry alwaysLoad.
check('add.yes.call', readFileSync(LOG, 'utf8'),
  `mcp add-json semble_code -s user ${JSON.stringify(CORRECT_CFG)}|phase=awaiting_reload\n`,
  'exact recorded argv AND phase=awaiting_reload observed at call time (checkpoint precedes the add)');
check('add.yes.call.alwaysload', JSON.parse(readFileSync(LOG, 'utf8').split('|')[0].split(' -s user ')[1]).alwaysLoad,
  true, 'the payload that reached claude carries alwaysLoad:true');
const stAfterAdd = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
check('add.state.phase', stAfterAdd.phase, 'awaiting_reload', 'phase parked at awaiting_reload');
check('add.state.completed', stAfterAdd.completed, ['mcp'], 'completed records exactly the mcp step');
check('add.state.scope', stAfterAdd.scope, 'user', 'scope recorded as user');
check('add.state.cacheRoot', stAfterAdd.cacheRoot, CODE_ROOT, 'cacheRoot recorded absolute');
check('add.state.schema', stAfterAdd.schema, 1, 'state schema is 1');
check('add.state.repoHash', stAfterAdd.repoHash, sh('sc_repo_hash "$T_ARG"', { T_ARG: PROJ }).out, 'repoHash matches the project hash');

// add is a no-op when the server is already correct
writeClaudeJson(FIXTURES.correct);
resetLog();
const addAgain = run(MCP_SH, ['add', '--yes', '--json']);
check('add.correct.status', json(addAgain).status, 'unchanged', 'already-correct registration is left alone');
check('add.correct.exit', addAgain.status, 0, 'exit 0');
check('add.correct.nocall', readFileSync(LOG, 'utf8'), '', 'claude was not invoked');

// a differing registration is routed to repair, not silently overwritten
writeClaudeJson(FIXTURES.stale);
resetLog();
const addStale = run(MCP_SH, ['add', '--yes', '--json']);
check('add.stale.exit', addStale.status, 3, 'existing-but-different -> precondition exit 3');
check('add.stale.nocall', readFileSync(LOG, 'utf8'), '', 'nothing was mutated');

// degraded `claude mcp add` fallback when add-json fails
writeClaudeJson(FIXTURES.absent);
resetProject();
resetLog();
const addFail = run(MCP_SH, ['add', '--yes', '--json'], { SEMBLE_STUB_RC: '1' });
check('add.retry.exit', addFail.status, 1, 'both add-json and add failing -> exit 1');
check('add.retry.status', json(addFail).status, 'failed', 'reports failed');
check('add.retry.calls', readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ')[1]),
  ['add-json', 'add'], 'add-json runs first and is retried exactly once with the degraded add');
check('add.retry.rollback', JSON.parse(readFileSync(STATE_FILE, 'utf8')).phase, 'prereq_ready', 'phase rolled back to prereq_ready');
check('add.retry.backup', onlyBackupBody(HOME, '.claude.json.bak.'), FIXTURES.absent,
  'the pre-add backup survives a failed registration, byte-identical');
dropBackups(HOME, '.claude.json.bak.');

// dry run
writeClaudeJson(FIXTURES.absent);
resetProject();
resetLog();
const addDry = run(MCP_SH, ['add', '--yes', '--json'], { SEMBLE_DRY_RUN: '1' });
check('add.dry.exit', addDry.status, 0, 'dry run exits 0');
check('add.dry.nocall', readFileSync(LOG, 'utf8'), '', 'dry run never invokes claude');
check('add.dry.nostate', existsSync(STATE_FILE), false, 'dry run writes no state');
check('add.dry.nobackup', bakList(HOME, '.claude.json.bak.'), [], 'dry run takes no backup');
check('add.dry.bytes', readFileSync(join(HOME, '.claude.json'), 'utf8'), FIXTURES.absent,
  'dry run leaves ~/.claude.json byte-identical');

// GIVEN a stale registration and a project .mcp.json WHEN repair and remove run with
// SEMBLE_DRY_RUN=1 THEN no backup, no state and no config byte lands on disk
const DRY_MCP_JSON = join(PROJ, '.mcp.json');
writeClaudeJson(FIXTURES.stale);
resetProject();
writeFileSync(DRY_MCP_JSON, '{"mcpServers":{"unrelated":{"command":"other-bin"}}}\n');
resetLog();
const dryDisk = () => [tree(HOME), tree(PROJ), sha(join(HOME, '.claude.json')), sha(DRY_MCP_JSON)];
const dryAnnounced = (r) => r.err.split('\n').filter((l) => l.startsWith('DRY backup '));
const DRY_BACKUP_LINES = [`DRY backup ${join(HOME, '.claude.json')}`, `DRY backup ${DRY_MCP_JSON}`];
const dryBefore = dryDisk();
const repairDry = run(MCP_SH, ['repair', '--yes', '--json'], { SEMBLE_DRY_RUN: '1' });
check('repair.dry.exit', repairDry.status, 0, 'dry repair exits 0');
check('repair.dry.disk', dryDisk(), dryBefore, 'dry repair changes zero bytes: no .bak.*, no state, same configs');
check('repair.dry.announce', dryAnnounced(repairDry), DRY_BACKUP_LINES,
  'each backup is announced on stderr and never taken');
const removeDry = run(MCP_SH, ['remove', '--yes', '--json'], { SEMBLE_DRY_RUN: '1' });
check('remove.dry.exit', removeDry.status, 0, 'dry remove exits 0');
check('remove.dry.disk', dryDisk(), dryBefore, 'dry remove changes zero bytes: no .bak.*, no state, same configs');
check('remove.dry.announce', dryAnnounced(removeDry), DRY_BACKUP_LINES,
  'each backup is announced on stderr and never taken');
check('mutations.dry.nocall', readFileSync(LOG, 'utf8'), '', 'neither dry run invoked claude');
rmSync(DRY_MCP_JSON, { force: true });

// GIVEN ~/.claude.json sits in a directory that refuses new files WHEN add --yes runs
// THEN it stops before the checkpoint and before claude: no backup, no mutation
writeClaudeJson(FIXTURES.absent);
resetProject();
resetLog();
chmodSync(HOME, 0o500);
const addNoBak = run(MCP_SH, ['add', '--yes', '--json']);
chmodSync(HOME, 0o700);
check('add.nobackup.exit', addNoBak.status, 1, 'a backup that cannot be taken fails the add');
check('add.nobackup.result', [json(addNoBak).status, json(addNoBak).note],
  ['failed', `cannot back up ${join(HOME, '.claude.json')}; nothing was changed`],
  'the result names the file that could not be backed up');
check('add.nobackup.untouched',
  [readFileSync(LOG, 'utf8'), existsSync(STATE_FILE), bakList(HOME, '.claude.json.bak.')], ['', false, []],
  'claude was never invoked, no state checkpoint was written and no partial backup exists');

// GIVEN a non-default config dir WHEN add --yes runs THEN the backup lands beside
// <config dir>/.claude.json and the default ~/.claude.json gets none
const CFG_DIR = join(BASE, 'cfg-a');
mkdirSync(CFG_DIR, { recursive: true });
writeFileSync(join(CFG_DIR, '.claude.json'), FIXTURES.absent);
resetProject();
resetLog();
const addCfg = run(MCP_SH, ['add', '--yes', '--json'], { SEMBLE_TEST_CONFIG_DIR: CFG_DIR });
const cfgBaks = bakList(CFG_DIR, '.claude.json.bak.').map((n) => join(CFG_DIR, n));
check('add.configdir.count', cfgBaks.length, 1, 'exactly one backup inside the active config dir');
check('add.configdir.backups', [json(addCfg).backups, bakList(HOME, '.claude.json.bak.')], [cfgBaks, []],
  'the result names the config-dir backup and the default ~/.claude.json is not copied');

// GIVEN human output WHEN add --yes runs THEN the backup path is the first line printed
resetProject();
resetLog();
const addHuman = run(MCP_SH, ['add', '--yes']);
check('add.backup.human', addHuman.out.split('\n')[0],
  `✅ backup: ${bakList(HOME, '.claude.json.bak.').map((n) => join(HOME, n)).join('|')}`,
  'human mode prints the backup path before anything is written');
dropBackups(HOME, '.claude.json.bak.');
resetProject();

// ── 8. print-cmd mutates nothing ───────────────────────────────────────────
resetLog();
const pc = json(run(MCP_SH, ['print-cmd', '--json']));
check('printcmd.add', pc.add, EXPECTED_ADD, 'print-cmd emits the exact add command');
check('printcmd.payload', pc.payload, CORRECT_CFG, 'print-cmd emits the exact add-json payload');
check('printcmd.nocall', readFileSync(LOG, 'utf8'), '', 'print-cmd invokes nothing');

// ── 9. usage errors ────────────────────────────────────────────────────────
check('usage.mcp.bad-sub', run(MCP_SH, ['bogus']).status, 2, 'unknown subcommand -> exit 2');
check('usage.mcp.bad-flag', run(MCP_SH, ['detect', '--bogus']).status, 2, 'unknown flag -> exit 2');
check('usage.cache.bad-sub', run(CACHE_SH, ['bogus']).status, 2, 'unknown subcommand -> exit 2');
check('usage.state.no-key', run(STATE_SH, ['get']).status, 2, 'get without KEY -> exit 2');
check('usage.mcp.help', run(MCP_SH, ['--help']).status, 0, '--help exits 0');

// ── 10. state: malformed / unknown keys / transitions / idempotency ────────
resetProject();
mkdirSync(dirname(STATE_FILE), { recursive: true });
writeFileSync(STATE_FILE, '{,}');
const shaBefore = sha(STATE_FILE);
const badPatch = run(STATE_SH, ['patch', '{"phase":"ready"}']);
check('state.malformed.exit', badPatch.status, 1, 'unparseable state -> exit 1');
check('state.malformed.abort', badPatch.err.includes('ABORT'), true, 'ABORT is printed');
check('state.malformed.bytes', sha(STATE_FILE), shaBefore, 'the file is byte-identical after the abort');

resetProject();
mkdirSync(dirname(STATE_FILE), { recursive: true });
writeFileSync(STATE_FILE, JSON.stringify({ customKey: { a: 1 } }));
const okPatch = run(STATE_SH, ['patch', '{"phase":"prereq_ready"}', '--json']);
const afterPatch = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
check('state.unknownkey.exit', okPatch.status, 0, 'patch succeeds');
check('state.unknownkey.preserved', afterPatch.customKey, { a: 1 }, 'unknown top-level keys survive verbatim');
check('state.unknownkey.phase', afterPatch.phase, 'prereq_ready', 'the patched key is applied');
check('state.unknownkey.projectRoot', afterPatch.projectRoot, PROJ, 'projectRoot is rewritten from sc_project_root');
check('state.unknownkey.version', afterPatch.approvedVersion, '0.9.0', 'approvedVersion is the pin');

// `disabled` is not healable from absent: nothing was ever set up to disable.
resetProject();
const illegal = run(STATE_SH, ['phase', 'disabled']);
check('state.illegal.exit', illegal.status, 1, 'absent -> disabled is refused');
check('state.illegal.msg', illegal.out.includes('illegal phase transition absent -> disabled'), true, 'the refusal names the transition');
check('state.illegal.nofile', existsSync(STATE_FILE), false, 'no state file was created');

resetProject();
run(STATE_SH, ['init']);
run(STATE_SH, ['complete', 'warm']);
run(STATE_SH, ['complete', 'warm']);
const twice = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
check('state.complete.union', twice.completed, ['warm'], 'completed is union-merged: exactly one "warm"');
check('state.complete.count', twice.completed.length, 1, 'exactly one entry');
check('state.complete.badstep', run(STATE_SH, ['complete', 'bogus']).status, 2, 'unknown step -> exit 2');

const legal = run(STATE_SH, ['phase', 'awaiting_reload']);
check('state.legal.exit', legal.status, 0, 'prereq_ready -> awaiting_reload is legal');
check('state.legal.phase', run(STATE_SH, ['get', 'phase']).out, 'awaiting_reload', 'get returns the new phase');
check('state.reregister', run(STATE_SH, ['phase', 'verifying']).status, 0, 'awaiting_reload -> verifying is legal');
check('state.toready', run(STATE_SH, ['phase', 'ready']).status, 0, 'verifying -> ready is legal');
check('state.ready-to-awaiting', run(STATE_SH, ['phase', 'awaiting_reload']).status, 0, 'ready -> awaiting_reload (re-registration) is legal');
check('state.absent-not-settable', run(STATE_SH, ['phase', 'absent']).status, 2, 'phase absent is a usage error, not a write');

const showJson = json(run(STATE_SH, ['show', '--json']));
check('state.show.present', showJson.present, true, 'show reports the file exists');
check('state.show.phase', showJson.phase, 'awaiting_reload', 'show reports the phase');
check('state.show.completed', showJson.completed, ['warm'], 'show reports completed');

// schema guard
writeFileSync(STATE_FILE, JSON.stringify({ schema: 2, phase: 'ready' }));
const shaSchema = sha(STATE_FILE);
const mism = run(STATE_SH, ['patch', '{"enabled":false}']);
check('state.schema.exit', mism.status, 1, 'a foreign schema is refused');
check('state.schema.msg', mism.out.includes('state schema mismatch'), true, 'the message names the mismatch');
check('state.schema.bytes', sha(STATE_FILE), shaSchema, 'the file is byte-identical');

// clear
resetProject();
run(STATE_SH, ['init']);
check('state.clear.noyes', run(STATE_SH, ['clear']).status, 4, 'clear without --yes -> exit 4');
check('state.clear.kept', existsSync(STATE_FILE), true, 'the state file survives');
check('state.clear.yes', run(STATE_SH, ['clear', '--yes']).status, 0, 'clear --yes exits 0');
check('state.clear.gone', existsSync(join(PROJ, '.claude', 'semble')), false, '.claude/semble is removed');
check('state.clear.claude-kept', existsSync(join(PROJ, '.claude')), true, 'the surrounding .claude dir is untouched');

// ── 10b. the field defect: close-out on a genuinely absent state file ──────
// Inherited correct USER registration -> add "unchanged", no checkpoint -> Step 4.3 sees phase=absent; `phase ready` heals.
resetProject();
const healed = run(STATE_SH, ['phase', 'ready', '--json']);
const healedJson = json(healed);
check('state.heal.exit', healed.status, 0, 'absent -> ready self-heals instead of failing the close-out');
check('state.heal.flag', healedJson.healed, true, 'the JSON marks the run as healed');
check('state.heal.from', healedJson.from, 'absent', 'from is reported as absent');
check('state.heal.to', healedJson.to, 'ready', 'to is the requested phase');
check('state.heal.walk', healedJson.walked,
  ['absent', 'prereq_ready', 'awaiting_reload', 'verifying', 'ready'],
  'the whole legal forward chain is walked - no pair of the machine is skipped');
const healedState = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
check('state.heal.phase', healedState.phase, 'ready', 'phase on disk is ready');
check('state.heal.schema', healedState.schema, 1, 'the healed file is a schema-1 document');
check('state.heal.completed', healedState.completed, [], 'healing marks no step complete on its own');
check('state.heal.enabled', healedState.enabled, true, 'the healed file carries the init defaults');
check('state.heal.resume', healedState.resumePrompt, '/brewcode:semble-setup resume', 'init defaults verbatim');
check('state.heal.root', healedState.projectRoot, PROJ, 'projectRoot is the resolved project root');

resetProject();
const healMid = json(run(STATE_SH, ['phase', 'verifying', '--json']));
check('state.heal.mid.walk', healMid.walked, ['absent', 'prereq_ready', 'awaiting_reload', 'verifying'],
  'the walk stops exactly at the requested phase');
check('state.heal.mid.phase', JSON.parse(readFileSync(STATE_FILE, 'utf8')).phase, 'verifying', 'phase on disk is verifying');
// Healing is confined to the absent case: a PRESENT file keeps the full table.
check('state.heal.nobypass', run(STATE_SH, ['phase', 'prereq_ready']).status, 1,
  'verifying -> prereq_ready is still refused after a heal');
check('state.heal.nobypass.phase', JSON.parse(readFileSync(STATE_FILE, 'utf8')).phase, 'verifying', 'the refusal left the phase alone');
resetProject();
const healErr = run(STATE_SH, ['phase', 'error', '--json']);
check('state.heal.error.exit', healErr.status, 0, 'absent -> error was legal before and still is');
check('state.heal.error.flag', json(healErr).healed, false, 'it is a plain transition, not a heal');

// ── 10c. `complete` takes a list ──────────────────────────────────────────
resetProject();
run(STATE_SH, ['init']);
const single = run(STATE_SH, ['complete', 'warm']);
check('state.complete.single.out', single.out, '✅ completed += warm -> ["warm"]', 'the single-step human line is unchanged');
const singleJson = json(run(STATE_SH, ['complete', 'warm', '--json']));
check('state.complete.single.step', singleJson.step, 'warm', '`step` still carries the single step verbatim');
check('state.complete.single.steps', singleJson.steps, ['warm'], '`steps` is the array form of the same call');

resetProject();
run(STATE_SH, ['init']);
const multiArgs = run(STATE_SH, ['complete', 'prereq', 'mcp', 'permissions', '--json']);
check('state.complete.multiargs.exit', multiArgs.status, 0, 'several arguments are accepted');
check('state.complete.multiargs.completed', json(multiArgs).completed, ['prereq', 'mcp', 'permissions'],
  'all three land in ONE patch');
const oneString = run(STATE_SH, ['complete', 'guidance agents warm smoke', '--json']);
check('state.complete.string.exit', oneString.status, 0, 'a single whitespace-separated string is accepted');
check('state.complete.string.completed', json(oneString).completed,
  ['prereq', 'mcp', 'permissions', 'guidance', 'agents', 'warm', 'smoke'],
  'the string form union-merges onto the existing set');
check('state.complete.disk', JSON.parse(readFileSync(STATE_FILE, 'utf8')).completed,
  ['prereq', 'mcp', 'permissions', 'guidance', 'agents', 'warm', 'smoke'],
  'the state file holds exactly the seven closed-set steps');

const shaBeforeBadList = sha(STATE_FILE);
const badList = run(STATE_SH, ['complete', 'prereq', 'bogus', 'mcp']);
check('state.complete.badlist.exit', badList.status, 2, 'an unknown token inside the list -> exit 2');
check('state.complete.badlist.msg', badList.out.includes('unknown step: bogus'), true, 'the message names the offending token');
check('state.complete.badlist.bytes', sha(STATE_FILE), shaBeforeBadList, 'nothing was written: the file is byte-identical');
const badString = run(STATE_SH, ['complete', 'warm bogus smoke']);
check('state.complete.badstring.exit', badString.status, 2, 'the string form validates every token too');
check('state.complete.badstring.bytes', sha(STATE_FILE), shaBeforeBadList, 'still byte-identical');
check('state.complete.dedupe', json(run(STATE_SH, ['complete', 'warm', 'warm', 'smoke', '--json'])).steps, ['warm', 'smoke'],
  'a repeated token is deduped inside one call');
check('state.complete.nosteps', run(STATE_SH, ['complete']).status, 2, 'complete without a STEP -> exit 2');
check('state.complete.blank', run(STATE_SH, ['complete', '   ']).status, 2, 'a whitespace-only argument -> exit 2');
check('usage.state.second-positional', run(STATE_SH, ['get', 'phase', 'extra']).status, 2,
  'every other subcommand still rejects a second positional');

// ── 10d. the full Step 4.3 close-out, from a genuinely absent state ────────
resetProject();
const closePhase = run(STATE_SH, ['phase', 'ready']);
const closeSteps = run(STATE_SH, ['complete', 'prereq mcp permissions guidance agents warm smoke']);
const closed = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
check('state.closeout.phase.exit', closePhase.status, 0, 'Step 4.3 `phase ready` exits 0 with no prior state file');
check('state.closeout.steps.exit', closeSteps.status, 0, 'Step 4.3 `complete <seven>` exits 0');
check('state.closeout.phase', closed.phase, 'ready', 'the close-out leaves phase=ready');
check('state.closeout.completed', closed.completed,
  ['prereq', 'mcp', 'permissions', 'guidance', 'agents', 'warm', 'smoke'],
  'all seven steps are recorded in the state file, not just claimed on stdout');
check('state.closeout.readback', run(STATE_SH, ['get', 'completed']).out,
  '["prereq","mcp","permissions","guidance","agents","warm","smoke"]',
  '`get completed` is what SKILL.md prints as `recorded:`');

// ── 10e. the phase machine vs the call sites that actually drive it ────────
// D1: `resume` ran refused awaiting_reload -> ready; targets READ OUT of SKILL.md + scripts, so new call sites join the matrix.
const SKILL_MD = readFileSync(join(HERE, '..', 'SKILL.md'), 'utf8');
const MCP_SRC = readFileSync(MCP_SH, 'utf8');
const PROJECT_SRC = readFileSync(join(SCRIPTS, 'semble-project.sh'), 'utf8');

// SKILL.md executes the script only from an EXECUTE bash block; the mode-routing
// table names it too, and that prose must not be mistaken for a call site.
const SKILL_HOPS = [...SKILL_MD.matchAll(/bash "\$SD\/scripts\/semble-state\.sh" phase ([a-z_]+)/g)]
  .map((m) => m[1]);
const SCRIPT_TARGETS = [
  ...[...MCP_SRC.matchAll(/"\$STATE_SH" phase ([a-z_]+)/g)].map((m) => m[1]),
  ...[...PROJECT_SRC.matchAll(/sp_set_phase ([a-z_]+)/g)].map((m) => m[1]),
];
const CALLSITE_TARGETS = [...new Set([...SKILL_HOPS, ...SCRIPT_TARGETS])].sort();

// Two hops in document order = resume walk only. `correct`-branch checkpoint moved from a skippable EXECUTE block
// into semble-mcp.sh (mcp_checkpoint / mcp_checkpoint_present), so it is asserted against the SCRIPT, not prose.
const RESUME_HOPS = SKILL_HOPS;
check('phase.callsites.skill', SKILL_HOPS, ['verifying', 'ready'],
  'SKILL.md drives resume through verifying and only then to ready; the checkpoint is the script job');
check('phase.callsites.checkpoint', MCP_SRC.includes('"$STATE_SH" phase awaiting_reload'), true,
  'the awaiting_reload checkpoint is guaranteed by semble-mcp.sh, not by a SKILL.md block a model can skip');
check('phase.callsites.union', CALLSITE_TARGETS,
  ['awaiting_reload', 'disabled', 'error', 'prereq_ready', 'ready', 'verifying'],
  'the call sites between them name all six settable phases');

function seedPhase(phase, extra = {}) {
  resetProject();
  if (phase === 'absent') return;
  mkdirSync(dirname(STATE_FILE), { recursive: true });
  writeFileSync(STATE_FILE, `${JSON.stringify({
    schema: 1,
    profile: 'code',
    phase,
    enabled: true,
    scope: 'user',
    projectRoot: PROJ,
    approvedVersion: '0.5.5',
    cacheRoot: CODE_ROOT,
    repoHash: '',
    completed: [],
    notes: [],
    resumePrompt: '/brewcode:semble-setup resume',
    ...extra,
  }, null, 2)}\n`);
}
function diskPhase() {
  return existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')).phase : 'absent';
}
function phaseVerdict(from, to) {
  seedPhase(from);
  const r = run(STATE_SH, ['phase', to]);
  return `${r.status === 0 ? 'ok' : 'refused'}:${diskPhase()}`;
}

const PHASE_SOURCES = ['absent', 'prereq_ready', 'awaiting_reload', 'verifying', 'ready', 'disabled', 'error'];
const callsiteMatrix = {};
for (const to of CALLSITE_TARGETS) {
  for (const from of PHASE_SOURCES) callsiteMatrix[`${from}->${to}`] = phaseVerdict(from, to);
}
check('phase.callsites.matrix.size', Object.keys(callsiteMatrix).length, 42,
  'every call-site target is probed from every source phase');
check('phase.callsites.matrix', callsiteMatrix, {
  // checkpoint (semble-mcp.sh, before EVERY add/repair): legal wherever setup exists, healed from absent;
  // `install`/`upgrade` re-register out of crashed verify, disabled project, failed run.
  'absent->awaiting_reload': 'ok:awaiting_reload',
  'prereq_ready->awaiting_reload': 'ok:awaiting_reload',
  'awaiting_reload->awaiting_reload': 'ok:awaiting_reload',
  'verifying->awaiting_reload': 'ok:awaiting_reload',
  'ready->awaiting_reload': 'ok:awaiting_reload',
  'disabled->awaiting_reload': 'ok:awaiting_reload',
  'error->awaiting_reload': 'ok:awaiting_reload',
  // `disable` is offered in every mode table; only a setup that never happened
  // cannot be disabled.
  'absent->disabled': 'refused:absent',
  'prereq_ready->disabled': 'ok:disabled',
  'awaiting_reload->disabled': 'ok:disabled',
  'verifying->disabled': 'ok:disabled',
  'ready->disabled': 'ok:disabled',
  'disabled->disabled': 'ok:disabled',
  'error->disabled': 'ok:disabled',
  // `error` is a verification outcome; `ready` never degrades to it in place.
  'absent->error': 'ok:error',
  'prereq_ready->error': 'ok:error',
  'awaiting_reload->error': 'ok:error',
  'verifying->error': 'ok:error',
  'ready->error': 'refused:ready',
  'disabled->error': 'refused:disabled',
  'error->error': 'ok:error',
  // add-failed rollback (semble-mcp.sh:270) and the repair restart.
  'absent->prereq_ready': 'ok:prereq_ready',
  'prereq_ready->prereq_ready': 'ok:prereq_ready',
  'awaiting_reload->prereq_ready': 'ok:prereq_ready',
  'verifying->prereq_ready': 'refused:verifying',
  'ready->prereq_ready': 'refused:ready',
  'disabled->prereq_ready': 'refused:disabled',
  'error->prereq_ready': 'ok:prereq_ready',
  // THE D1 INVARIANT: `ready` has exactly one legal source, `verifying`.
  // awaiting_reload -> ready stays refused; resume reaches `ready` via the verify hop, not a wider machine.
  'absent->ready': 'ok:ready',
  'prereq_ready->ready': 'refused:prereq_ready',
  'awaiting_reload->ready': 'refused:awaiting_reload',
  'verifying->ready': 'ok:ready',
  'ready->ready': 'ok:ready',
  'disabled->ready': 'refused:disabled',
  'error->ready': 'refused:error',
  // the verify hop itself: reachable from every state that has a registration.
  'absent->verifying': 'ok:verifying',
  'prereq_ready->verifying': 'refused:prereq_ready',
  'awaiting_reload->verifying': 'ok:verifying',
  'verifying->verifying': 'ok:verifying',
  'ready->verifying': 'ok:verifying',
  'disabled->verifying': 'ok:verifying',
  'error->verifying': 'ok:verifying',
}, 'every phase target named by a call site is legal exactly where the machine says it is');

// The resume walk, end to end, over a state file shaped like the two real
// installs that were stuck: awaiting_reload with mcp/warm/smoke already done.
seedPhase('awaiting_reload', { completed: ['mcp', 'warm', 'smoke'] });
const resumeExits = RESUME_HOPS.map((h) => run(STATE_SH, ['phase', h]).status);
const resumed = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
check('resume.walk.exits', resumeExits, [0, 0], 'both hops SKILL.md performs exit 0 from awaiting_reload');
check('resume.walk.phase', resumed.phase, 'ready', 'the walk lands on ready');
check('resume.walk.completed', resumed.completed, ['mcp', 'warm', 'smoke'],
  'the walk preserves the progress the interrupted install had recorded');

seedPhase('awaiting_reload', { completed: ['mcp', 'warm', 'smoke'] });
const shortcut = run(STATE_SH, ['phase', 'ready']);
check('resume.noshortcut.exit', shortcut.status, 1, 'the verifying hop cannot be skipped');
check('resume.noshortcut.msg',
  shortcut.out.includes('illegal phase transition awaiting_reload -> ready'), true,
  'the refusal names the transition');

// ── 10f. installer-owned fields are refreshed on EVERY run ────────────────
// D5: st_init_file wrote resumePrompt/cacheRoot/repoHash only on create -> stale `/brewcode:semble resume` after rename.
const DEAD_PROMPT = '/brewcode:semble resume';
const LIVE_PROMPT = '/brewcode:semble-setup resume';
const PROJ_HASH = sh('sc_repo_hash "$T_ARG"', { T_ARG: PROJ }).out;
const STALE_FIELDS = { resumePrompt: DEAD_PROMPT, cacheRoot: '/gone/semble-code', repoHash: 'deadbeef' };

check('refresh.prompt.source', SKILL_MD.includes(LIVE_PROMPT), true,
  'SKILL.md and the state file agree on the command the user actually types');
check('refresh.prompt.nodead', SKILL_MD.includes(DEAD_PROMPT), false,
  'the pre-rename command survives nowhere in SKILL.md');

for (const [label, args] of [
  ['phase', ['phase', 'verifying']],
  ['complete', ['complete', 'guidance']],
  ['init', ['init']],
  ['patch', ['patch', '{"notes":["x"]}']],
]) {
  seedPhase('awaiting_reload', { ...STALE_FIELDS, completed: ['mcp', 'warm', 'smoke'], enabled: true });
  const r = run(STATE_SH, args);
  const after = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  check(`refresh.${label}.exit`, r.status, 0, `\`${args[0]}\` over an existing state file exits 0`);
  check(`refresh.${label}.prompt`, after.resumePrompt, LIVE_PROMPT, 'resumePrompt is rewritten from the constant');
  check(`refresh.${label}.cacheRoot`, after.cacheRoot, CODE_ROOT, 'cacheRoot is recomputed from the environment');
  check(`refresh.${label}.repoHash`, after.repoHash, PROJ_HASH, 'repoHash is recomputed from the project root');
  check(`refresh.${label}.version`, after.approvedVersion, '0.9.0', 'approvedVersion stays the pin');
  check(`refresh.${label}.enabled`, after.enabled, true, 'enabled is NOT reset as a side effect');
  check(`refresh.${label}.completed`, after.completed,
    label === 'complete' ? ['mcp', 'warm', 'smoke', 'guidance'] : ['mcp', 'warm', 'smoke'],
    'completed only ever grows by what was asked for');
}
check('refresh.phase.applied', (() => {
  seedPhase('awaiting_reload', STALE_FIELDS);
  run(STATE_SH, ['phase', 'verifying']);
  return diskPhase();
})(), 'verifying', 'the refresh does not swallow the transition it rides along with');
check('refresh.init.phase', (() => {
  seedPhase('awaiting_reload', STALE_FIELDS);
  run(STATE_SH, ['init']);
  return diskPhase();
})(), 'awaiting_reload', '`init` over an existing file refreshes but never rewinds the phase');

// A refused transition still writes nothing at all - the refresh rides on the
// legal path only.
seedPhase('awaiting_reload', STALE_FIELDS);
const shaStale = sha(STATE_FILE);
check('refresh.refused.exit', run(STATE_SH, ['phase', 'ready']).status, 1, 'the illegal hop is still refused');
check('refresh.refused.bytes', sha(STATE_FILE), shaStale,
  'a refused transition leaves the file byte-identical, stale fields included');

// ── 10g. SD fallback: both cache layouts (D6: pre-rename `skills/semble`), ACTIVE profile cache only (F4: CLAUDE_CONFIG_DIR) ──
// D7: `${CLAUDE_SKILL_DIR}` substitutes BARE only, `SD="${CLAUDE_SKILL_DIR:-$(find ...)}"` never.
const SD_LINES = [...SKILL_MD.matchAll(
  /^SD="\$\{CLAUDE_SKILL_DIR\}"; C="\$\{CLAUDE_CONFIG_DIR:-\$HOME\/\.claude\}"; export CLAUDE_PROJECT_DIR="\$\{CLAUDE_PROJECT_DIR\}"\n\[ -n "\$SD" \] \|\| SD="\$\(find "\$C\/plugins\/cache\/[^\n]*\)"$/gm)].map((m) => m[0]);
// Count includes the Step 3.2b guidance+agents block: sole writer of the version-stamped rule file, so `upgrade` clears `stale`.
check('sd.count', SD_LINES.length, 14, 'every bash block re-resolves the skill dir');
check('sd.identical', new Set(SD_LINES).size, 1, 'all of them are the same block, character for character');
// Prose may NAME the broken spelling (Step 0 explains why it is broken); no
// assignment may USE it.
check('sd.noBraceModifier', SKILL_MD.includes('="${CLAUDE_SKILL_DIR:-'), false,
  'no assignment uses the brace-modifier spelling - the substitution regex would not match it and the fallback would always win');
check('sd.noglob', SD_LINES[0].includes('ls -d'), false,
  'the fallback uses find, not a shell glob that zsh turns into a hard error');
// Row 45: the Bash tool has no CLAUDE_PROJECT_DIR; the braced token is substituted to the dir hooks get.
const PD_LINE = 'export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"';
check('sd.projectDir', SD_LINES.map((l) => l.split('\n')[0].endsWith(PD_LINE)),
  Array(SD_LINES.length).fill(true), 'every SD block exports the substituted project dir on its first line');
check('sd.cacheWarn', SKILL_MD.includes('case "$SD" in "$C"/plugins/cache/*)'), true,
  'the cache warning watches the active profile cache, not a hardcoded ~/.claude');
{
  const g = join(BASE, 'pd-git');
  mkdirSync(join(g, 'sub'), { recursive: true });
  spawnSync('git', ['init', '-q', g]);
  const root = (pd) => spawnSync('bash', ['-c', `. "$T_LIB"; ${PD_LINE.replace('${CLAUDE_PROJECT_DIR}', '${T_PD}')}; sc_project_root`], {
    cwd: join(g, 'sub'), encoding: 'utf8', env: { ...process.env, SEMBLE_PROJECT_ROOT: '', CLAUDE_PROJECT_DIR: '', T_LIB: LIB, T_PD: pd },
  }).stdout.trim();
  check('sd.projectDir.resolve', [root(join(g, 'sub')), root('')], [join(g, 'sub'), g],
    'substituted -> the session dir wins over the git toplevel; unsubstituted (empty) -> git toplevel');
}

function sdResolve(layouts, cfg = '') {
  const h = mkdtempSync(join(BASE, 'sdhome-'));
  for (const rel of layouts) mkdirSync(join(h, rel), { recursive: true });
  const r = spawnSync('bash', ['-c', `${SD_LINES[0]}\nprintf '%s' "$SD"`], {
    encoding: 'utf8',
    env: { ...process.env, HOME: h, CLAUDE_SKILL_DIR: '', CLAUDE_CONFIG_DIR: cfg && join(h, cfg) },
    timeout: 20000,
  });
  return (r.stdout || '').replace(h, '<HOME>');
}
const CACHE = '.claude/plugins/cache/claude-brewcode/brewcode';
check('sd.layout.old', sdResolve([`${CACHE}/4.10.1/skills/semble`]),
  `<HOME>/${CACHE}/4.10.1/skills/semble`,
  'the pre-rename layout really present in this machine cache resolves');
check('sd.layout.new', sdResolve([`${CACHE}/4.11.0/skills/semble-setup`]),
  `<HOME>/${CACHE}/4.11.0/skills/semble-setup`,
  'the current layout resolves');
check('sd.layout.mixed', sdResolve([`${CACHE}/4.10.1/skills/semble`, `${CACHE}/4.11.0/skills/semble-setup`]),
  `<HOME>/${CACHE}/4.11.0/skills/semble-setup`,
  'with both installed the newest version wins, not the longest name');
check('sd.layout.same-version', sdResolve([`${CACHE}/4.11.0/skills/semble`, `${CACHE}/4.11.0/skills/semble-setup`]),
  `<HOME>/${CACHE}/4.11.0/skills/semble-setup`,
  'inside one version the current leaf wins over the legacy one');
check('sd.layout.version-order', sdResolve([`${CACHE}/4.9.0/skills/semble-setup`, `${CACHE}/4.10.1/skills/semble`]),
  `<HOME>/${CACHE}/4.10.1/skills/semble`,
  'sort -V orders 4.10.1 above 4.9.0 instead of sorting them as strings');
check('sd.layout.none', sdResolve([]), '', 'no cache at all yields an empty SD, which the Step 0 guard turns into ❌');
const CACHE_A = '.claude-a/plugins/cache/claude-brewcode/brewcode';
check('sd.layout.profile', sdResolve([`${CACHE}/9.0.0/skills/semble-setup`, `${CACHE_A}/4.11.0/skills/semble-setup`], '.claude-a'),
  `<HOME>/${CACHE_A}/4.11.0/skills/semble-setup`,
  'CLAUDE_CONFIG_DIR set -> that profile cache answers, even when ~/.claude holds a newer version');
check('sd.layout.decoy', sdResolve([`${CACHE}/4.11.0/skills/superreview`, `${CACHE}/4.11.0/agents/semble`]),
  '', 'neither a same-named agents dir nor a sibling skill is mistaken for the skill dir');
// And the case the old spelling could never reach: the substitution DID happen,
// so line 1 already holds a literal path and the cache must not be consulted.
{
  const h = mkdtempSync(join(BASE, 'sdsubst-'));
  mkdirSync(join(h, `${CACHE}/9.9.9/skills/semble-setup`), { recursive: true });
  const substituted = SD_LINES[0].replace('${CLAUDE_SKILL_DIR}', '/checkout/brewcode/skills/semble-setup');
  const r = spawnSync('bash', ['-c', `${substituted}\nprintf '%s' "$SD"`], {
    encoding: 'utf8', env: { ...process.env, HOME: h, CLAUDE_SKILL_DIR: '' }, timeout: 20000,
  });
  check('sd.substituted', r.stdout, '/checkout/brewcode/skills/semble-setup',
    'once the literal is substituted the fallback is skipped, even with a newer version in the cache');
}
// Step 0 line 3: the cache warning fires only when SD came from the line-2 find fallback, in bash and zsh.
{
  const step0 = SKILL_MD.split('## Step 0')[1].split('```bash\n')[1].split('\n').slice(0, 3).join('\n');
  const h = mkdtempSync(join(BASE, 'sdwarn-'));
  const cached = join(h, `${CACHE}/9.9.9/skills/semble-setup`);
  mkdirSync(cached, { recursive: true });
  const cases = { cacheToken: cached, emptyToken: '', checkoutToken: '/checkout/brewcode/skills/semble-setup' };
  const shells = [['bash'], ['zsh', '-f']].filter(([b]) => spawnSync(b, ['-c', 'true']).status === 0);
  const warned = (token, shell) => {
    const body = step0.replaceAll('${CLAUDE_SKILL_DIR}', token).replace('"${CLAUDE_PROJECT_DIR}"', '""');
    const r = spawnSync(shell[0], [...shell.slice(1), '-c', body], {
      encoding: 'utf8', env: { ...process.env, HOME: h, CLAUDE_SKILL_DIR: '', CLAUDE_CONFIG_DIR: '' }, timeout: 20000,
    });
    return (r.stdout || '').includes('SD came from the plugin CACHE');
  };
  const got = Object.fromEntries(shells.flatMap((s) => Object.entries(cases).map(([k, t]) => [`${s[0]}:${k}`, warned(t, s)])));
  const want = Object.fromEntries(shells.flatMap((s) => [[`${s[0]}:cacheToken`, false], [`${s[0]}:emptyToken`, true], [`${s[0]}:checkoutToken`, false]]));
  check('sd.cacheWarn.gate', got, want,
    'warns only for an empty token (find fallback), never for a substituted cache or checkout path');
}

resetProject();

// ── 11. cache: resolve / info / staleness ──────────────────────────────────
const res = json(run(CACHE_SH, ['resolve', '--repo', REPO_A, '--json']));
check('cache.resolve.hash', res.hash, hashA.out, 'resolve prints the repo hash');
check('cache.resolve.dir', res.repoDir, join(CODE_ROOT, hashA.out), 'repoDir is <code root>/<hash>');
check('cache.resolve.leaf', res.indexLeaf, 'index-code-config-docs', 'resolve names the selected content variant');
check('cache.resolve.index', res.indexDir, join(CODE_ROOT, hashA.out, 'index-code-config-docs'),
  'indexDir is the combined variant below the shared repo cache');
check('cache.resolve.legacy', res.legacyIndexDir, join(CODE_ROOT, hashA.out, 'index'),
  'resolve also names the migration-only legacy location');

// The set as semble persists it: sorted, comma-joined. Verified against a live
// metadata.json, whose content_type is ["code","docs","config"] -> "code,config,docs".
const CONTENT_CSV = 'code,config,docs';

function makeIndex(repo, {
  contentType = ['code', 'docs', 'config'], version = 3, files = {}, complete = true,
  leaf = 'index-code-config-docs', reset = true, sparse = 'sparse_index',
} = {}) {
  const h = sh('sc_repo_hash "$T_ARG"', { T_ARG: repo }).out;
  const idx = join(CODE_ROOT, h, leaf);
  if (reset) rmSync(join(CODE_ROOT, h), { recursive: true, force: true });
  else rmSync(idx, { recursive: true, force: true });
  if (sparse) mkdirSync(join(idx, sparse), { recursive: true });
  mkdirSync(join(idx, 'semantic_index'), { recursive: true });
  writeFileSync(join(idx, 'chunks.json'), '[]');
  const meta = {
    root_path: repo, time: Date.now() / 1000 + 60, model_path: 'm',
    content_type: contentType, chunk_size: 512, cache_version: version, files,
  };
  writeFileSync(join(idx, 'metadata.json'), JSON.stringify(meta));
  if (!complete) rmSync(join(idx, 'semantic_index'), { recursive: true, force: true });
  return h;
}

const infoAbsent = json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json']));
check('cache.info.absent', infoAbsent.staleness, 'absent', 'no repo dir -> absent');
check('cache.info.present', infoAbsent.present, false, 'present=false');
check('cache.info.size', infoAbsent.sizeBytes, 0, 'sizeBytes is 0');
check('cache.info.codeRoot', infoAbsent.codeRoot, CODE_ROOT, 'codeRoot echoed');

makeIndex(REPO_C, { complete: false });
check('cache.info.incomplete', json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json'])).staleness, 'incomplete', 'a missing persistence path -> incomplete');

makeIndex(REPO_C);
check('cache.info.nonet', json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json'])).staleness, 'unknown', 'SEMBLE_NO_NETWORK=1 -> unknown');
check('cache.info.fresh', json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json'], { SEMBLE_NO_NETWORK: undefined })).staleness, 'fresh', 'complete + matching metadata -> fresh');

// Regression (v5.2.0): staleness readers hardcoded "code,config" vs corpus `code docs config` -> every cache mismatched.
// Expected set now derives from SEMBLE_CONTENT_ARGS; the literal below is its only spelling.
check('content.csv.helper', sh('sc_content_set_csv').out, CONTENT_CSV,
  'sc_content_set_csv sorts SEMBLE_CONTENT_ARGS into the shape metadata.content_type carries');
check('content.csv.source', sh('printf %s "$SEMBLE_CONTENT_ARGS"').out, 'code docs config',
  'SEMBLE_CONTENT_ARGS is the argv order, unsorted');
check('content.csv.no-literal', [CACHE_SH, join(SCRIPTS, 'semble-project.sh')]
  .map((f) => readFileSync(f, 'utf8').split('"code,config"').length - 1), [0, 0],
  'neither staleness reader spells a content set out; both take it from SEMBLE_CONTENT_ARGS');

makeIndex(REPO_C, { contentType: ['code', 'docs', 'config'] });
check('cache.info.live-set.fresh', json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json'], { SEMBLE_NO_NETWORK: undefined })).staleness, 'fresh',
  'the live set ["code","docs","config"] (sorted code,config,docs) is NOT a mismatch');
check('cache.info.live-set.metadata', json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json'], { SEMBLE_NO_NETWORK: undefined })).metadata.content_type, ['code', 'docs', 'config'],
  'the metadata is echoed back unsorted, exactly as written');

makeIndex(REPO_C, { contentType: ['code', 'config'] });
check('cache.info.oldset.mismatch', json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json'], { SEMBLE_NO_NETWORK: undefined })).staleness, 'mismatch',
  'the pre-docs set {code,config} is genuine drift -> mismatch');

makeIndex(REPO_C, { contentType: ['code'] });
check('cache.info.mismatch', json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json'], { SEMBLE_NO_NETWORK: undefined })).staleness, 'mismatch', 'content_type != {code,docs,config} -> mismatch');

// GIVEN each persisted layout WHEN info + project audit read it THEN complete layouts never read `incomplete`;
// only the format the pinned semble writes (SEMBLE_CACHE_FORMAT=3) is reusable, any other is rebuilt -> mismatch.
for (const [tag, version, sparse, want] of [
  ['v3-sparse', 3, 'sparse_index', 'fresh'],
  ['v1-bm25', 1, 'bm25_index', 'mismatch'],
  ['v2', 2, 'sparse_index', 'mismatch'],
  ['no-sparse', 3, '', 'incomplete'],
]) {
  makeIndex(REPO_C, { version, sparse });
  const env = { SEMBLE_NO_NETWORK: undefined, SEMBLE_PROJECT_ROOT: REPO_C };
  check(`cache.format.${tag}`, [json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json'], env)).staleness,
    json(run(join(SCRIPTS, 'semble-project.sh'), ['audit', '--json'], env)).cache.staleness], [want, want],
  'both staleness readers agree on the layout and the cache_version the pin writes');
}

makeIndex(REPO_C, { files: { 'x.py': { mtime_ns: 1, start: 0, count: 1 } } });
const future = new Date(Date.now() + 600000);
utimesSync(join(REPO_C, 'x.py'), future, future);
check('cache.info.stale', json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json'], { SEMBLE_NO_NETWORK: undefined })).staleness, 'stale', 'a source file newer than metadata.time -> stale');

makeIndex(REPO_C, { files: { 'gone.py': { mtime_ns: 1, start: 0, count: 1 } } });
check('cache.info.missing-file', json(run(CACHE_SH, ['info', '--repo', REPO_C, '--json'], { SEMBLE_NO_NETWORK: undefined })).staleness, 'stale', 'an indexed file that vanished -> stale');

// otherRepos + list
const hC = makeIndex(REPO_C);
const hA = makeIndex(REPO_A);
const infoA = json(run(CACHE_SH, ['info', '--repo', REPO_A, '--json']));
check('cache.info.other.count', infoA.otherRepos.length, 1, 'exactly one other indexed repo is reported');
check('cache.info.other.hash', infoA.otherRepos[0].hash, hC, 'the other repo is identified by hash');
check('cache.info.other.root', infoA.otherRepos[0].rootPath, REPO_C, 'root_path comes from that entry metadata');
check('cache.info.entries', infoA.entries, 2, 'entries counts files only (chunks.json + metadata.json; the two empty index dirs hold none)');
makeIndex(REPO_A, { contentType: ['code'], leaf: 'index', reset: false });
const variantsA = json(run(CACHE_SH, ['info', '--repo', REPO_A, '--json']));
check('cache.variants.names', variantsA.variants.map((v) => v.name), ['index', 'index-code-config-docs'],
  'code-only and combined indexes coexist below one repo hash');
check('cache.variants.desired', variantsA.variants.map((v) => [v.name, v.desired]),
  [['index', false], ['index-code-config-docs', true]], 'only the exact combined variant is selected');
check('cache.variants.no-eviction', existsSync(join(CODE_ROOT, hA, 'index', 'metadata.json')), true,
  'creating or reading the combined variant never evicts the code-only sibling');

const hB = makeIndex(REPO_B, { leaf: 'index' });
const legacyB = json(run(CACHE_SH, ['info', '--repo', REPO_B, '--json'], { SEMBLE_NO_NETWORK: undefined }));
check('cache.legacy.detected', [legacyB.present, legacyB.legacyPresent, legacyB.staleness], [false, true, 'legacy'],
  'a bare index carrying the combined content set is classified for rebuild, not accepted as current');
check('cache.legacy.variant', legacyB.variants.map((v) => [v.name, v.legacyCombined]), [['index', true]],
  'legacy classification is attached to the discovered variant');
const listed = json(run(CACHE_SH, ['list', '--json']));
check('cache.list.count', listed.count, 3, 'list reports all 64-hex repo entries in the one shared root');
check('cache.list.hashes', listed.entries.map((e) => e.hash).sort(), [hA, hB, hC].sort(),
  'list reports exactly the three hashes');
check('cache.list.variants', listed.entries.find((e) => e.hash === hA).variants.map((v) => v.name),
  ['index', 'index-code-config-docs'], 'list exposes every content variant without collapsing siblings');

// ── 12b. info past ARG_MAX: the human renderer takes the report on stdin, not env ──
const REPO_BIG = join(BASE, 'repo-big');
const BIG_ROOT = join(BASE, 'cache-big', 'semble-code');
mkdirSync(REPO_BIG, { recursive: true });
const hBig = sh('sc_repo_hash "$T_ARG"', { T_ARG: REPO_BIG }).out;
const bigIdx = join(BIG_ROOT, hBig, 'index-code-config-docs');
mkdirSync(join(bigIdx, 'sparse_index'), { recursive: true });
mkdirSync(join(bigIdx, 'semantic_index'), { recursive: true });
writeFileSync(join(bigIdx, 'chunks.json'), '[]');
const bigFiles = {};
for (let i = 0; i < 18000; i += 1) {
  const n = String(i).padStart(5, '0');
  bigFiles[`src/pkg_${n}/module_${n}.py`] = { mtime_ns: 1, start: i, count: 1 };
}
const bigMeta = {
  root_path: REPO_BIG, time: 1754150000, content_type: ['code', 'docs', 'config'], cache_version: 3, files: bigFiles,
};
const bigMetaText = JSON.stringify(bigMeta);
writeFileSync(join(bigIdx, 'metadata.json'), bigMetaText);
const bigEnv = { SEMBLE_CACHE_ROOT_CODE: BIG_ROOT };
check('cache.info.big.fixture-bytes', Buffer.byteLength(bigMetaText) - Buffer.byteLength(REPO_BIG), 1266992,
  'exact metadata.json bytes minus the temp root path: past the 1 MiB macOS ARG_MAX on its own');
const bigHuman = run(CACHE_SH, ['info', '--repo', REPO_BIG], bigEnv);
check('cache.info.big.human',
  { status: bigHuman.status, err: bigHuman.err, lines: bigHuman.out.split('\n') },
  {
    status: 0, err: '',
    lines: [
      `✅ repo cache present: ${join(BIG_ROOT, hBig)}`,
      `hash: ${hBig}`,
      `size: ${2 + Buffer.byteLength(bigMetaText)} bytes in 2 files | staleness: unknown`,
      `code root: ${BIG_ROOT}`,
      'variant: index-code-config-docs | discovered: index-code-config-docs',
      'other repos in this root: 0',
    ],
  }, 'human info renders a >1 MiB report instead of failing with E2BIG');
const bigJson = run(CACHE_SH, ['info', '--repo', REPO_BIG, '--json'], bigEnv);
check('cache.info.big.json', { status: bigJson.status, metadata: json(bigJson).metadata },
  { status: 0, metadata: bigMeta }, 'info --json echoes the large metadata verbatim');

// ── 13. purge guards ───────────────────────────────────────────────────────
mkdirSync(join(CODE_ROOT, 'notahash'), { recursive: true });
writeFileSync(join(CODE_ROOT, 'notahash', 'keep.txt'), 'keep');
const treeC = tree(join(CODE_ROOT, hC));
const badPurge = run(CACHE_SH, ['purge-repo', '--repo', join(BASE, 'no-such-repo'), '--yes', '--json']);
check('purge.guard.exit', badPurge.status, 1, 'an unresolvable repo -> exit 1');
check('purge.guard.msg', badPurge.out.includes('refusing to delete'), true, 'the guard says what it refused');
check('purge.guard.notahash', existsSync(join(CODE_ROOT, 'notahash', 'keep.txt')), true, 'the non-hex directory is untouched');

const noYes = run(CACHE_SH, ['purge-repo', '--repo', REPO_A, '--json']);
check('purge.noyes.exit', noYes.status, 4, 'purge-repo without --yes -> exit 4');
check('purge.noyes.kept', existsSync(join(CODE_ROOT, hA)), true, 'the cache dir survives');

const purged = run(CACHE_SH, ['purge-repo', '--repo', REPO_A, '--yes', '--json']);
check('purge.yes.exit', purged.status, 0, 'purge-repo --yes exits 0');
check('purge.yes.removed', existsSync(join(CODE_ROOT, hA)), false, 'exactly that hash dir is gone');
check('purge.yes.sibling', tree(join(CODE_ROOT, hC)), treeC, 'the sibling repo cache is byte-for-byte untouched');
check('purge.yes.notahash', existsSync(join(CODE_ROOT, 'notahash', 'keep.txt')), true, 'unrelated entries are untouched');

const dryPurge = run(CACHE_SH, ['purge-repo', '--repo', REPO_C, '--yes'], { SEMBLE_DRY_RUN: '1' });
check('purge.dry.exit', dryPurge.status, 0, 'dry run exits 0');
check('purge.dry.kept', tree(join(CODE_ROOT, hC)), treeC, 'dry run deletes nothing');
check('purge.dry.msg', dryPurge.out.includes('DRY rm -rf'), true, 'dry run prints the command it would run');

const badRoot = run(CACHE_SH, ['purge-root', '--which', 'code', '--yes'], { SEMBLE_CACHE_ROOT_CODE: join(BASE, 'cache') });
check('purge.root.guard', badRoot.status, 1, 'a root whose leaf is not semble-code is refused');
check('purge.root.kept', existsSync(join(BASE, 'cache')), true, 'nothing was deleted');
const oldDocsSelector = run(CACHE_SH, ['purge-root', '--which', 'docs', '--yes', '--json']);
check('purge.root.docs-rejected', oldDocsSelector.status, 2,
  'the removed reserved-docs bucket cannot be selected or deleted');
check('purge.root.shared-kept', existsSync(CODE_ROOT), true,
  'rejecting the obsolete selector leaves the shared root untouched');

// ── 14. remove / repair ────────────────────────────────────────────────────
writeClaudeJson(FIXTURES.absent);
resetLog();
const rmAbsent = run(MCP_SH, ['remove', '--yes', '--json']);
check('remove.absent.status', json(rmAbsent).status, 'unchanged', 'removing an unregistered server is a no-op');
check('remove.absent.nocall', readFileSync(LOG, 'utf8'), '', 'claude was not invoked');

writeClaudeJson(FIXTURES.correct);
resetLog();
const rmNoYes = run(MCP_SH, ['remove', '--json']);
check('remove.noyes.exit', rmNoYes.status, 4, 'remove without --yes -> exit 4');
check('remove.noyes.nocall', readFileSync(LOG, 'utf8'), '', 'nothing was removed');

writeClaudeJson(FIXTURES.correct);
resetLog();
const rmYes = run(MCP_SH, ['remove', '--yes', '--json']);
check('remove.yes.call', readFileSync(LOG, 'utf8').split('|')[0], 'mcp remove semble_code -s user', 'the exact removal command');
check('remove.yes.exit', rmYes.status, 1, 'the stub does not really remove it, so the post-check fails loudly');
const backups = readdirSync(HOME).filter((n) => n.startsWith('.claude.json.bak.'));
check('remove.backup', backups.length, 1, 'exactly one backup of ~/.claude.json was taken before the mutation');
for (const b of backups) rmSync(join(HOME, b));

writeClaudeJson(FIXTURES.stale);
resetProject();
resetLog();
const repairNoYes = run(MCP_SH, ['repair', '--json']);
check('repair.noyes.exit', repairNoYes.status, 4, 'repair without --yes -> exit 4');
check('repair.noyes.nocall', readFileSync(LOG, 'utf8'), '', 'nothing was touched');

resetLog();
const repairYes = run(MCP_SH, ['repair', '--yes', '--json']);
check('repair.calls', readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ').slice(0, 2).join(' ')),
  ['mcp remove', 'mcp add-json'], 'repair removes then re-registers with add-json');
check('repair.checkpoint', readFileSync(LOG, 'utf8').split('\n')[1].includes('phase=awaiting_reload'), true, 'the checkpoint precedes the re-registration');
check('repair.exit', repairYes.status, 1, 'the stub cannot change the file, so repair reports the failure instead of lying');

// An otherwise-perfect registration that predates alwaysLoad must still be
// repaired: `add-json` refuses to overwrite, so it is remove-then-re-add.
writeClaudeJson(FIXTURES.no_alwaysload);
resetProject();
resetLog();
const repairAlways = run(MCP_SH, ['repair', '--yes', '--json']);
const repairAlwaysLog = readFileSync(LOG, 'utf8').split('\n').filter(Boolean);
check('repair.alwaysload.calls', repairAlwaysLog.map((l) => l.split(' ').slice(0, 2).join(' ')),
  ['mcp remove', 'mcp add-json'], 'a missing alwaysLoad is repaired by remove + add-json');
check('repair.alwaysload.payload',
  JSON.parse(repairAlwaysLog[1].split('|')[0].split(' -s user ')[1]).alwaysLoad, true,
  'the re-registered payload carries alwaysLoad:true');
check('repair.alwaysload.exit', repairAlways.status, 1, 'the stub cannot change the file, so repair reports the failure');

writeClaudeJson(FIXTURES.correct);
resetLog();
const repairCorrect = run(MCP_SH, ['repair', '--yes', '--json']);
check('repair.correct.status', json(repairCorrect).status, 'unchanged', 'a correct registration is never rewritten');
check('repair.correct.nocall', readFileSync(LOG, 'utf8'), '', 'claude was not invoked');

writeClaudeJson(FIXTURES.absent);
check('repair.absent.exit', run(MCP_SH, ['repair', '--yes', '--json']).status, 3, 'nothing to repair -> precondition exit 3');

// ── 15. repair backs up <root>/.mcp.json before removing the project scope ──
// M1: backup keyed off $SCOPE (always "user" for repair) while removed scopes come from mcp_scopes.
const MCP_JSON = join(PROJ, '.mcp.json');
const UNRELATED_CFG = { type: 'stdio', command: 'other-server-bin', args: ['--serve'], env: { X: '1' } };
const MCP_JSON_BODY = `${JSON.stringify({ mcpServers: { semble_code: CORRECT_CFG, unrelated: UNRELATED_CFG } }, null, 2)}\n`;

function bakList(dir, prefix) { return readdirSync(dir).filter((n) => n.startsWith(prefix)).sort(); }
function dropBackups(dir, prefix) { for (const n of bakList(dir, prefix)) rmSync(join(dir, n)); }
function onlyBackupBody(dir, prefix) {
  const b = bakList(dir, prefix);
  return b.length === 1 ? readFileSync(join(dir, b[0]), 'utf8') : `NO-SINGLE-BACKUP(${b.length})`;
}

dropBackups(HOME, '.claude.json.bak.');
writeClaudeJson(FIXTURES.correct);
writeFileSync(MCP_JSON, MCP_JSON_BODY);
resetProject();
resetLog();
check('repair.mcpjson.state', sh('sc_mcp_state').out, 'duplicate',
  'semble_code in BOTH ~/.claude.json and <root>/.mcp.json -> duplicate');
const repairDup = run(MCP_SH, ['repair', '--yes', '--json']);
check('repair.mcpjson.scopes', readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => l.split('|')[0]),
  ['mcp remove semble_code -s user', 'mcp remove semble_code -s project',
    `mcp add-json semble_code -s user ${sh('sc_mcp_addjson_payload').out}`],
  'repair removes exactly the scopes mcp_scopes reported, then re-adds at user scope');
check('repair.mcpjson.backup.count', [bakList(HOME, ".claude.json.bak.").length, bakList(PROJ, ".mcp.json.bak.").length],
  [1, 1], 'exactly one backup of EACH file a removal can rewrite');
check('repair.mcpjson.backup.bytes', onlyBackupBody(PROJ, '.mcp.json.bak.'), MCP_JSON_BODY,
  'the .mcp.json backup is byte-identical to the file `claude mcp remove -s project` rewrites');
check('repair.mcpjson.unrelated-kept', JSON.parse(readFileSync(MCP_JSON, 'utf8')).mcpServers.unrelated, UNRELATED_CFG,
  'the unrelated server in .mcp.json is left untouched by the script itself');
check('repair.mcpjson.exit', repairDup.status, 1,
  'the stub cannot rewrite the files, so repair reports the failure instead of lying');
dropBackups(HOME, '.claude.json.bak.');
dropBackups(PROJ, '.mcp.json.bak.');
rmSync(MCP_JSON, { force: true });

// ── 16. repair refuses when only the unpinned upstream server exists ────────
// m11: sc_mcp_state says upstream_unpinned even with zero semble_code scopes.
writeClaudeJson(FIXTURES.upstream);
resetProject();
resetLog();
check('repair.upstream-absent.state', sh('sc_mcp_state').out, 'upstream_unpinned',
  'only the unpinned upstream `semble` server is registered');
check('repair.upstream-absent.present', mcpPresent(), 'no', 'no scope holds semble_code');
const repairUpstream = run(MCP_SH, ['repair', '--yes', '--json']);
check('repair.upstream-absent.exit', repairUpstream.status, 3, 'nothing to repair -> precondition exit 3');
check('repair.upstream-absent.status', json(repairUpstream).status, 'precondition', 'reports precondition, not "unchanged"');
check('repair.upstream-absent.state-word', json(repairUpstream).state, 'absent', 'the result names the real situation: absent');
check('repair.upstream-absent.nocall', readFileSync(LOG, 'utf8'), '', 'claude was never invoked');
check("repair.upstream-absent.nobackup", bakList(HOME, ".claude.json.bak.").length, 0, 'no backup because nothing was mutated');
// add still registers over an unpinned upstream (presence, not the state word)
resetLog();
const addUpstream = run(MCP_SH, ['add', '--yes', '--json']);
check('add.upstream-absent.exit', addUpstream.status, 0, 'add registers semble_code alongside the upstream server');
check('add.upstream-absent.call', readFileSync(LOG, 'utf8').split('|')[0],
  `mcp add-json semble_code -s user ${JSON.stringify(CORRECT_CFG)}`,
  'the exact approved argv');
dropBackups(HOME, '.claude.json.bak.');

// ── 17. purge-repo asserts the cache-root leaf ─────────────────────────────
// m5: without it, an overridden SEMBLE_CACHE_ROOT_CODE let purge-repo delete a 64-hex dir under ANY parent.
const EVIL_ROOT = join(BASE, 'not-semble-code');
const evilHash = sh('sc_repo_hash "$T_ARG"', { T_ARG: REPO_B }).out;
mkdirSync(join(EVIL_ROOT, evilHash), { recursive: true });
writeFileSync(join(EVIL_ROOT, evilHash, 'keep.txt'), 'keep');
const evilPurge = run(CACHE_SH, ['purge-repo', '--repo', REPO_B, '--yes', '--json'], { SEMBLE_CACHE_ROOT_CODE: EVIL_ROOT });
check('purge.rootleaf.exit', evilPurge.status, 1, 'a code root whose leaf is not semble-code is refused');
check('purge.rootleaf.msg', evilPurge.out.includes("leaf must be 'semble-code'"), true, 'the guard names the leaf it required');
check('purge.rootleaf.kept',
  existsSync(join(EVIL_ROOT, evilHash, 'keep.txt')) ? readFileSync(join(EVIL_ROOT, evilHash, 'keep.txt'), 'utf8') : 'DELETED',
  'keep', 'the 64-hex directory under a foreign root is untouched');
check('purge.rootleaf.relative',
  run(CACHE_SH, ['purge-repo', '--repo', REPO_B, '--yes'], { SEMBLE_CACHE_ROOT_CODE: 'semble-code' }).status, 1,
  'a relative cache root is refused as well');

// ── 18. the two §6.2 deviations are documented, not silent ─────────────────
// m2: precedence (wrong_scope before stale_args) is the frozen contract.
const LIB_SRC = readFileSync(LIB, 'utf8');
check('deviation.notes.count', (LIB_SRC.match(/NOTE \(deviation from DESIGN §6\.2\)/g) || []).length, 2,
  'both §6.2 deviations carry a NOTE comment in the §3.2 style');
writeClaudeJson(FIXTURES.wrongscope_stale);
check('deviation.precedence', sh('sc_mcp_state').out, 'wrong_scope',
  'local scope + floating pin reports wrong_scope: precedence wins over the §6.2 definition');

// ── 19. sc_timeout: the bound is enforced with or without a timeout binary ──
// PATH may or may not have `timeout` (Linux yes, stock macOS no) -> backend pinned via SEMBLE_TIMEOUT_BIN.
const TBIN = join(BASE, 'tbin');
mkdirSync(TBIN, { recursive: true });
const TIMEOUT_STUB = join(TBIN, 'timeout');
const TIMEOUT_LOG = join(BASE, 'timeout-calls.log');
writeFileSync(TIMEOUT_STUB, `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "${TIMEOUT_LOG}"
secs="$1"; shift
exec "$@"
`);
spawnSync('chmod', ['+x', TIMEOUT_STUB]);
writeFileSync(TIMEOUT_LOG, '');

check('timeout.backend.none', sh('sc_timeout_backend', { SEMBLE_TIMEOUT_BIN: 'none' }).out, 'none',
  'SEMBLE_TIMEOUT_BIN=none pins the pure-bash watchdog');
check('timeout.backend.stub', sh('sc_timeout_backend', { SEMBLE_TIMEOUT_BIN: TIMEOUT_STUB }).out, 'timeout',
  'an overridden binary is reported by its basename');
check('timeout.backend.missing', sh('sc_timeout_backend', { SEMBLE_TIMEOUT_BIN: '/no/such/gtimeout' }).out, 'none',
  'an override that is not executable falls back to the watchdog, never to an unbounded run');
check('timeout.path.none', sh('sc_timeout_path', { SEMBLE_TIMEOUT_BIN: 'none' }).out, '',
  'the watchdog has no backing binary path');
check('timeout.path.stub', sh('sc_timeout_path', { SEMBLE_TIMEOUT_BIN: TIMEOUT_STUB }).out, TIMEOUT_STUB,
  'the backing binary is reported by absolute path');

// Delegation to a real binary keeps every argument its own argv element.
const delegated = sh(`sc_timeout 42 printf '%s|%s\\n' 'semble[mcp]==0.9.0' two`,
  { SEMBLE_TIMEOUT_BIN: TIMEOUT_STUB });
check('timeout.delegate.stdout', delegated.out, 'semble[mcp]==0.9.0|two',
  'the wrapped command runs with its argv intact');
check('timeout.delegate.log', readFileSync(TIMEOUT_LOG, 'utf8'),
  "42 printf %s|%s\\n semble[mcp]==0.9.0 two\n",
  'the binary was invoked with the seconds first and the pin as one word');

// Tolerance window `Math.abs(elapsed - centre) <= tol`: centre = (secs + 1) * 1000 (SECONDS whole-second tick + 0.1 s TERM->KILL),
// floor = contracted bound (tol = centre - bound), ceiling ~1 s over 12-run spread; 600 s marker ABSENCE pins the upper side clock-free.
{
  const marker = join(BASE, 'watch-ran-to-completion');
  const t0 = Date.now();
  const r = sh(`sc_timeout 1 sh -c 'sleep 600; : > "$T_ARG"'`, { SEMBLE_TIMEOUT_BIN: 'none', T_ARG: marker });
  const elapsed = Date.now() - t0;
  check('timeout.watch.code', r.status, 124, 'the watchdog reports 124, the GNU timeout convention');
  check('timeout.watch.early', existsSync(marker), false,
    'the 600 s command never completed — the watchdog cut it off instead of waiting it out');
  check('timeout.watch.floor', Math.abs(elapsed - 2000) <= 1000, true,
    'it waited out its full 1 s bound before killing (1000-3000 ms): a watchdog that fires early is worse than none');
}
{
  // The bound is a parameter, not a constant: doubling it doubles the floor.
  const marker = join(BASE, 'watch-ran-to-completion-2');
  const t0 = Date.now();
  const r = sh(`sc_timeout 2 sh -c 'sleep 600; : > "$T_ARG"'`, { SEMBLE_TIMEOUT_BIN: 'none', T_ARG: marker });
  const elapsed = Date.now() - t0;
  check('timeout.watch.scale.code', r.status, 124, 'a 2 s bound reports 124 the same way');
  check('timeout.watch.scale.early', existsSync(marker), false, 'and still cuts the command off');
  check('timeout.watch.scale.floor', Math.abs(elapsed - 3000) <= 1000, true,
    'a 2 s bound lands in 2000-4000 ms — the deadline tracks SECONDS, not a hardcoded interval');
}
{
  // Drift-bug guard: deadline is wall clock, not summed poll sleeps (slow /bin/sleep forks stretched it unbounded).
  // A 1 s bound around `sleep 3` must return well inside 3 s.
  const t0 = Date.now();
  const r = sh("sc_timeout 1 sleep 3", { SEMBLE_TIMEOUT_BIN: 'none' });
  const elapsed = Date.now() - t0;
  check('timeout.watch.wallclock.code', r.status, 124, 'the 3 s sleep was cut short, not awaited');
  check('timeout.watch.wallclock.floor', Math.abs(elapsed - 2000) <= 1000, true,
    'and the full 1 s bound was honoured first, then cut short well inside the 3 s sleep (1000-3000 ms)');
}
{
  const t0 = Date.now();
  const r = sh('sc_timeout 30 printf ok', { SEMBLE_TIMEOUT_BIN: 'none' });
  const elapsed = Date.now() - t0;
  check('timeout.watch.fast.out', r.out, 'ok', 'stdout passes through the watchdog unchanged');
  check('timeout.watch.fast.code', r.status, 0, 'a command that finishes keeps its own exit code');
  check('timeout.watch.fast.elapsed', Math.abs(elapsed - 0) <= 1500, true,
    'a fast command is not slowed to anywhere near its 30 s bound');
}
check('timeout.watch.exitcode', sh('sc_timeout 30 sh -c "exit 7"', { SEMBLE_TIMEOUT_BIN: 'none' }).status, 7,
  'a non-zero exit is passed through, not rewritten to 124');
check('timeout.watch.stderr',
  sh('sc_timeout 30 sh -c "echo boom >&2" 2>&1', { SEMBLE_TIMEOUT_BIN: 'none' }).out, 'boom',
  'stderr passes through and job-control chatter never joins it');

// The whole process group dies: a grandchild that would outlive the child must
// never get to write its marker.
{
  const MARK = join(BASE, 'watchdog-grandchild.marker');
  const r = sh(`sc_timeout 1 bash -c '(sleep 3; touch "$T_ARG") & sleep 5'; sleep 4`,
    { SEMBLE_TIMEOUT_BIN: 'none', T_ARG: MARK });
  check('timeout.watch.group.code', r.status, 0, 'the trailing sleep makes the probe itself succeed');
  check('timeout.watch.group.marker', existsSync(MARK), false,
    'the grandchild died with the group instead of surviving the timeout');
}

// ── probe argv gate ────────────────────────────────────────────────────────
// `--version` joined semble's _CLI_DISPATCH_ARGS in 0.5.4 (older pins -> blocking stdio server): argv from pin, exact strings.
check('probearg.pin', sh('printf %s "$SEMBLE_PIN_VERSION"').out, '0.9.0',
  'the shipped pin is 0.9.0');
check('probearg.default', sh('sc_semble_probe_arg').out, '--version',
  'the shipped pin dispatches --version');
for (const [v, want] of [
  ['0.5.4', '--version'], ['0.5.5', '--version'], ['0.6.0', '--version'], ['0.9.0', '--version'], ['1.0.0', '--version'],
  ['0.5.3', '--help'], ['0.5.2', '--help'], ['0.4.9', '--help'], ['0.5.10', '--version'],
  ['', '--help'], ['0.5', '--help'], ['garbage', '--help'], ['0.5.x', '--help'],
]) {
  check(`probearg.${v || 'empty'}`, sh(`sc_semble_probe_arg '${v}'`).out, want,
    `pin ${v || '(empty)'} probes with ${want}`);
}
check('probearg.override', sh('sc_semble_probe_arg', { SEMBLE_PIN_VERSION: '0.5.2' }).out, '--help',
  'a SEMBLE_PIN_VERSION override back to 0.5.2 must NOT issue the hanging --version');

// ── 20-22 fixture: a `claude` stub that REALLY rewrites the config ─────────
// Applies `mcp remove` / `mcp add-json` to the files sc_mcp_dump reads (argv-only stub cannot); can fail the add.
const MUT = join(BASE, 'claude-mutating-stub');
writeFileSync(MUT, `#!/usr/bin/env bash
p=$(node -e 'const fs=require("fs");let s={};try{s=JSON.parse(fs.readFileSync(process.env.SEMBLE_STATE_PROBE,"utf8"))}catch(e){};process.stdout.write(String(s.phase||"none"))')
printf '%s|phase=%s\\n' "$*" "$p" >> "\$SEMBLE_STUB_LOG"
act="$2"; name="$3"; scope="$5"; payload="\${6:-}"
case "$act" in
  remove)
    SC_N="$name" SC_S="$scope" node -e '
const fs=require("fs"),path=require("path");
const n=process.env.SC_N, s=process.env.SC_S, root=process.env.SEMBLE_PROJECT_ROOT;
const f=s==="project"?path.join(root,".mcp.json"):path.join(process.env.SEMBLE_TEST_HOME,".claude.json");
if(!fs.existsSync(f))process.exit(0);
const j=JSON.parse(fs.readFileSync(f,"utf8"));
if(s==="local"){const p=(j.projects||{})[root];if(p&&p.mcpServers)delete p.mcpServers[n];}
else if(j.mcpServers)delete j.mcpServers[n];
fs.writeFileSync(f,JSON.stringify(j,null,2)+"\\n");'
    ;;
  add-json)
    [ "\${SEMBLE_STUB_ADD_RC:-0}" = "0" ] || exit "\${SEMBLE_STUB_ADD_RC}"
    SC_N="$name" SC_P="$payload" node -e '
const fs=require("fs"),path=require("path");
const f=path.join(process.env.SEMBLE_TEST_HOME,".claude.json");
const j=fs.existsSync(f)?JSON.parse(fs.readFileSync(f,"utf8")):{};
j.mcpServers=j.mcpServers||{};
j.mcpServers[process.env.SC_N]=JSON.parse(process.env.SC_P);
fs.writeFileSync(f,JSON.stringify(j,null,2)+"\\n");'
    ;;
esac
exit 0
`);
spawnSync('chmod', ['+x', MUT]);

const PROJ_MCP = join(PROJ, '.mcp.json');
function calls() {
  return readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => l.split('|')[0]);
}
function projectMcp(servers) {
  writeFileSync(PROJ_MCP, `${JSON.stringify({ mcpServers: servers }, null, 2)}\n`);
}
function serversOf(file) {
  return existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8')).mcpServers || {}).sort() : ['NO-FILE'];
}
function userClaudeJson() { return join(HOME, '.claude.json'); }
function dropAllBackups() {
  dropBackups(HOME, '.claude.json.bak.');
  dropBackups(PROJ, '.mcp.json.bak.');
}

// ── 20. SS05: an unqualified remove clears EVERY scope holding semble_code ──
// Pre-fix `remove` cleared only $SCOPE (default `user`): project-scope registration survived behind {"status":"ok"} exit 0.
dropAllBackups();
writeClaudeJson(FIXTURES.absent);
projectMcp({ semble_code: CORRECT_CFG, unrelated: UNRELATED_CFG });
resetProject();
resetLog();
const rmProjOnly = run(MCP_SH, ['remove', '--yes', '--json'], { SEMBLE_CLAUDE_BIN: MUT });
check('remove.unqualified.calls', calls(), ['mcp remove semble_code -s project'],
  'the only scope holding it is the only one removed');
check('remove.unqualified.exit', rmProjOnly.status, 0, 'a complete removal exits 0');
check('remove.unqualified.status', json(rmProjOnly).status, 'ok', 'and reports ok');
check('remove.unqualified.scopes', json(rmProjOnly).scopes, ['project'],
  'the result names every scope the removal targeted');
check('remove.unqualified.gone', serversOf(PROJ_MCP), ['unrelated'],
  'semble_code is really gone from .mcp.json and the unrelated server is untouched');
dropAllBackups();

writeClaudeJson(FIXTURES.correct);
projectMcp({ semble_code: CORRECT_CFG, unrelated: UNRELATED_CFG });
resetLog();
const rmBoth = run(MCP_SH, ['remove', '--yes', '--json'], { SEMBLE_CLAUDE_BIN: MUT });
check('remove.bothscopes.calls', calls(),
  ['mcp remove semble_code -s user', 'mcp remove semble_code -s project'],
  'both holding scopes are removed, in mcp_scopes order');
check('remove.bothscopes.exit', rmBoth.status, 0, 'exit 0 only once nothing is left');
check('remove.bothscopes.scopes', json(rmBoth).scopes, ['user', 'project'], 'both are reported');
check('remove.bothscopes.user', serversOf(userClaudeJson()), [], 'the user entry is gone');
check('remove.bothscopes.project', serversOf(PROJ_MCP), ['unrelated'], 'the project entry is gone');
dropAllBackups();

// The narrowing: an explicit --scope is a targeted request and stays single-scope.
writeClaudeJson(FIXTURES.correct);
projectMcp({ semble_code: CORRECT_CFG, unrelated: UNRELATED_CFG });
resetLog();
const rmExplicit = run(MCP_SH, ['remove', '--scope', 'user', '--yes', '--json'], { SEMBLE_CLAUDE_BIN: MUT });
check('remove.explicit.calls', calls(), ['mcp remove semble_code -s user'],
  'an explicit --scope user removes exactly that scope');
check('remove.explicit.scopes', json(rmExplicit).scopes, ['user'], 'and reports exactly that scope');
check('remove.explicit.exit', rmExplicit.status, 0, 'the targeted removal succeeded');
check('remove.explicit.project-kept', serversOf(PROJ_MCP), ['semble_code', 'unrelated'],
  'the project scope is deliberately left alone');
dropAllBackups();

// The confirmation plan names the whole set before anything is deleted.
writeClaudeJson(FIXTURES.correct);
projectMcp({ semble_code: CORRECT_CFG, unrelated: UNRELATED_CFG });
resetLog();
const rmPlan = run(MCP_SH, ['remove', '--json'], { SEMBLE_CLAUDE_BIN: MUT });
check('remove.plan.exit', rmPlan.status, 4, 'no --yes -> exit 4');
check('remove.plan.note', json(rmPlan).note, 'would remove semble_code from scope(s) [user project]',
  'the plan lists every scope that will be removed');
check('remove.plan.scopes', json(rmPlan).scopes, ['user', 'project'], 'the same set in the JSON');
check('remove.plan.nocall', readFileSync(LOG, 'utf8'), '', 'nothing was invoked');
rmSync(PROJ_MCP, { force: true });
dropAllBackups();

// ── 21. SS06: a failed repair restores the configs instead of losing them ───
// Pre-fix failing `add-json` exited 1: registration removed, no restore, backup path human-mode only (callers pass --json).
const STALE_PLUS = `${JSON.stringify({
  mcpServers: { semble_code: STALE_CFG, other: UNRELATED_CFG }, someUserKey: 'keep-me',
}, null, 2)}\n`;
writeClaudeJson(STALE_PLUS);
resetProject();
resetLog();
const repairFail = run(MCP_SH, ['repair', '--yes', '--json'],
  { SEMBLE_CLAUDE_BIN: MUT, SEMBLE_STUB_ADD_RC: '7' });
check('repair.rollback.calls', calls(),
  ['mcp remove semble_code -s user', `mcp add-json semble_code -s user ${JSON.stringify(CORRECT_CFG)}`],
  'the stale entry was really removed and the re-add really failed');
check('repair.rollback.exit', repairFail.status, 1, 'a failed repair exits 1');
check('repair.rollback.status', json(repairFail).status, 'failed', 'and says failed');
check('repair.rollback.bytes', readFileSync(userClaudeJson(), 'utf8'), STALE_PLUS,
  'the pre-repair ~/.claude.json is byte-restored — a failed repair loses no registration');
check('repair.rollback.state', sh('sc_mcp_state').out, 'stale_args',
  'the restored registration is the stale one that was there before, not absent');
const rollbackBaks = bakList(HOME, '.claude.json.bak.').map((n) => join(HOME, n));
check('repair.rollback.backup.count', rollbackBaks.length, 1, 'exactly one backup was taken');
check('repair.rollback.backup.json', json(repairFail).backups, rollbackBaks,
  'the --json result names the backup files, which used to be echoed in human mode only');
dropAllBackups();

// GIVEN a claude that half-writes ~/.claude.json and then fails both add forms WHEN add --yes runs
// THEN the pre-add bytes are restored from the backup, like repair and remove
const HALF = join(BASE, 'claude-halfwrite-stub');
writeFileSync(HALF, `#!/usr/bin/env bash\nprintf '{"half":' > "\${SEMBLE_TEST_HOME}/.claude.json"\nexit 1\n`);
chmodSync(HALF, 0o755);
writeClaudeJson(FIXTURES.absent);
resetProject();
resetLog();
const addHalf = run(MCP_SH, ['add', '--yes', '--json'], { SEMBLE_CLAUDE_BIN: HALF });
check('add.rollback.result', [addHalf.status, json(addHalf).status], [1, 'failed'], 'a failed add exits 1 and says failed');
check('add.rollback.bytes', readFileSync(userClaudeJson(), 'utf8'), FIXTURES.absent,
  'the half-written ~/.claude.json is byte-restored from the pre-add backup');
dropAllBackups();

// ── 22. SS07: a successful repair writes completed:["mcp"] like `add` ───────
// Before the fix `repair` wrote only the phase; status then reported the mcp step unrecorded.
writeClaudeJson(FIXTURES.stale);
resetProject();
resetLog();
const repairOk = run(MCP_SH, ['repair', '--yes', '--json'], { SEMBLE_CLAUDE_BIN: MUT });
check('repair.completed.exit', repairOk.status, 0, 'the repair succeeded');
check('repair.completed.status', json(repairOk).status, 'ok', 'and reports ok');
check('repair.completed.state', json(repairOk).state, 'correct',
  'the state is re-read after the state patch, so `ok` is backed by a fresh detection');
check('repair.completed.registration', JSON.parse(readFileSync(userClaudeJson(), 'utf8')).mcpServers.semble_code,
  CORRECT_CFG, 'the approved entry is what landed on disk');
const stAfterRepair = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
check('repair.completed.flag', stAfterRepair.completed, ['mcp'],
  'the repair patched the SAME completed:["mcp"] entry `add` writes — the three hook gates read exactly this key');
check('repair.completed.scope', stAfterRepair.scope, 'user', 'with the scope the repair re-registered at');
check('repair.completed.cacheroot', stAfterRepair.cacheRoot, CODE_ROOT, 'and the cache root add records');
dropAllBackups();

// ── 23. R4: sc_backup writes 0600 and keeps the newest 3 per file ───────────
// GIVEN a 0644 config and 4 older backups WHEN sc_backup runs THEN the new copy is 0600 and the 2 oldest are pruned
{
  const dir = join(BASE, 'bak');
  mkdirSync(dir, { recursive: true });
  const target = join(dir, 'cfg.json');
  writeFileSync(target, '{"token":"x"}');
  chmodSync(target, 0o644);
  for (const e of [100, 101, 102, 103]) writeFileSync(`${target}.bak.${e}`, 'old');
  writeFileSync(join(dir, 'cfg.json.bak.notes'), 'foreign');
  const r = sh('sc_backup "$T_ARG"', { T_ARG: target });
  const made = r.out;
  check('backup.r4', {
    status: r.status,
    pathShape: /\/cfg\.json\.bak\.[0-9]{10}$/.test(made),
    mode: (statSync(made).mode & 0o777).toString(8),
    bytes: readFileSync(made, 'utf8'),
    left: readdirSync(dir).sort(),
    stderr: r.err.split('\n'),
  }, {
    status: 0,
    pathShape: true,
    mode: '600',
    bytes: '{"token":"x"}',
    left: ['cfg.json', 'cfg.json.bak.102', 'cfg.json.bak.103', basename(made), 'cfg.json.bak.notes'].sort(),
    stderr: [`pruned backup: ${target}.bak.101 (keeping newest 3)`, `pruned backup: ${target}.bak.100 (keeping newest 3)`],
  }, 'backups of token-bearing configs are owner-only and capped at 3; non-epoch siblings are never touched');
}

// ── report ─────────────────────────────────────────────────────────────────
console.log('suite-core.mjs (unit B: lib + mcp + cache + state)');
for (const line of results) console.log(line);
console.log(`  ${passed} passed, ${failed} failed`);
rmSync(BASE, { recursive: true, force: true });
process.exit(failed === 0 ? 0 : 1);
