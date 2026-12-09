#!/usr/bin/env node
// suite-status.mjs - unit A: semble-status.sh (read-only) + semble-install.sh in one mkdtemp base, never the real ~/.claude.
// Injected HOME/root/caches, stub `claude`, narrow PATH (no uv/uvx/brew); read-only = before/after snapshots deep-equal.
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync,
  readdirSync, lstatSync, copyFileSync, symlinkSync, chmodSync, realpathSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = join(fileURLToPath(import.meta.url), '..');
const SKILL = join(HERE, '..');
const SRC_SCRIPTS = join(SKILL, 'scripts');
const FIX = join(HERE, 'fixtures');

let passed = 0;
let failed = 0;
let skipped = 0;
const results = [];

// ── assertion primitives ────────────────────────────────────────────────────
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
    return;
  }
  failed++;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  results.push(`  FAIL  ${name}  (${message} | actual=${trunc(a)} expected=${trunc(e)})`);
}

function trunc(s) {
  const str = String(s);
  return str.length > 600 ? `${str.slice(0, 600)}...` : str;
}

function safeParse(str) {
  try {
    return JSON.parse(str);
  } catch (e) {
    return { __PARSE_ERROR__: String(e && e.message), raw: String(str).slice(0, 400) };
  }
}

// ── temp world ──────────────────────────────────────────────────────────────
// realpath: sc_project_root uses `pwd -P` and macOS /var -> /private/var, so fixtures use the resolved form.
const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'semble-a-')));
const BIN = join(BASE, 'bin');
const BIN2 = join(BASE, 'bin2');
const HOME_DIR = join(BASE, 'home');
const PROJECT = join(BASE, 'project');
const CACHE_CODE = join(BASE, 'cache', 'semble-code');
const STAGE = join(BASE, 'scripts');
const BIN3 = join(BASE, 'bin3');
const CLAUDE_LOG = join(BIN, 'claude-calls.log');
const BREW_LOG = join(BIN2, 'brew-calls.log');
const BREW_FAIL_LOG = join(BIN3, 'brew-fail-calls.log');
const TIMEOUT_STUB = join(BIN3, 'timeout');
const DETECT_FILE = join(BIN, 'detect.json');

for (const d of [BIN, BIN2, BIN3, HOME_DIR, join(HOME_DIR, '.claude'), PROJECT,
  join(PROJECT, '.claude'), CACHE_CODE, STAGE, join(STAGE, 'lib')]) {
  mkdirSync(d, { recursive: true });
}

// node must stay reachable under the narrowed PATH; uv/uvx/brew must not.
symlinkSync(process.execPath, join(BIN, 'node'));

writeFileSync(join(BIN, 'claude'), `#!/usr/bin/env bash
printf 'claude %s\\n' "$*" >> "${CLAUDE_LOG}"
case "\${1:-}" in
  --version) echo "2.1.223 (Claude Code)" ;;
  *) echo "stub claude: unsupported invocation: $*" >&2; exit 1 ;;
esac
`);
chmodSync(join(BIN, 'claude'), 0o755);

writeFileSync(join(BIN2, 'brew'), `#!/usr/bin/env bash
printf 'brew %s\\n' "$*" >> "${BREW_LOG}"
exit 0
`);
chmodSync(join(BIN2, 'brew'), 0o755);

// A brew that fails: `brew install coreutils` blowing up is a warning, never a
// failure, so the failing path needs its own stub to be provable.
writeFileSync(join(BIN3, 'brew'), `#!/usr/bin/env bash
printf 'brew %s\\n' "$*" >> "${BREW_FAIL_LOG}"
echo "stub brew: boom" >&2
exit 1
`);
chmodSync(join(BIN3, 'brew'), 0o755);
writeFileSync(TIMEOUT_STUB, `#!/usr/bin/env bash
secs="$1"; shift
exec "$@"
`);
chmodSync(TIMEOUT_STUB, 0o755);
writeFileSync(CLAUDE_LOG, '');
writeFileSync(BREW_LOG, '');
writeFileSync(BREW_FAIL_LOG, '');

// ── stage the two scripts under test + the shared library ───────────────────
copyFileSync(join(SRC_SCRIPTS, 'lib', 'semble-common.sh'), join(STAGE, 'lib', 'semble-common.sh'));
copyFileSync(join(SRC_SCRIPTS, 'semble-status.sh'), join(STAGE, 'semble-status.sh'));
copyFileSync(join(SRC_SCRIPTS, 'semble-install.sh'), join(STAGE, 'semble-install.sh'));

const STATUS_SH = join(STAGE, 'semble-status.sh');
const INSTALL_SH = join(STAGE, 'semble-install.sh');
const MCP_STUB = join(STAGE, 'semble-mcp.sh');

const ENV = {
  PATH: `${BIN}:/usr/bin:/bin`,
  HOME: HOME_DIR,
  TMPDIR: BASE,
  LANG: 'C',
  SEMBLE_TEST_HOME: HOME_DIR,
  SEMBLE_PROJECT_ROOT: PROJECT,
  SEMBLE_CACHE_ROOT_CODE: CACHE_CODE,
  SEMBLE_CLAUDE_BIN: join(BIN, 'claude'),
  SEMBLE_NO_NETWORK: '1',
};

const SNAP_DIRS = [HOME_DIR, PROJECT, join(BASE, 'cache'), STAGE];

function walk(dir, acc) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    const st = lstatSync(p);
    const kind = e.isDirectory() ? 'd' : (e.isSymbolicLink() ? 'l' : 'f');
    acc.push(`${p}|${kind}|${kind === 'd' ? 0 : st.size}|${Math.round(st.mtimeMs)}`);
    if (e.isDirectory()) walk(p, acc);
  }
}

function snapshot() {
  const acc = [];
  for (const d of SNAP_DIRS) {
    acc.push(`${d}|root|0|${Math.round(lstatSync(d).mtimeMs)}`);
    walk(d, acc);
  }
  acc.sort();
  return acc;
}

let roCounter = 0;
function runStatus(args, extraEnv = {}) {
  const before = snapshot();
  const r = spawnSync('bash', [STATUS_SH, ...args], {
    encoding: 'utf8', env: { ...ENV, ...extraEnv }, timeout: 60000,
  });
  const after = snapshot();
  roCounter += 1;
  check(`readonly-${roCounter}`, after, before,
    `semble-status.sh ${args.join(' ')} must not create, modify or delete a single byte`);
  return { stdout: r.stdout || '', stderr: r.stderr || '', status: r.status };
}

function runInstall(args, extraEnv = {}) {
  const r = spawnSync('bash', [INSTALL_SH, ...args], {
    encoding: 'utf8', env: { ...ENV, ...extraEnv }, timeout: 60000,
  });
  return { stdout: r.stdout || '', stderr: r.stderr || '', status: r.status };
}

// ── fixture helpers ─────────────────────────────────────────────────────────
function fixtureText(rel) {
  return readFileSync(join(FIX, rel), 'utf8')
    .split('__PROJECT_ROOT__').join(PROJECT)
    .split('__CACHE_ROOT_CODE__').join(CACHE_CODE);
}

function installClaudeJson(name) {
  writeFileSync(join(HOME_DIR, '.claude.json'), fixtureText(join('claude-json', name)));
}

// An ERRORING guidance section downgrades `ready` -> `partial`, so a genuine-`ready` block stages the unit;
// stubGuidance() returns the env fragment that feeds the stub its payload.
const GUID_HEALTHY = {
  rule: { state: 'managed' }, ignore: { state: 'managed' }, claudeMd: { state: 'managed' },
  permissions: { wired: true },
  hooks: {
    retired: [], wiredCount: 4, wantCount: 4, staleEntries: 0,
  },
};
function stubGuidance(payload = GUID_HEALTHY) {
  const stub = join(STAGE, 'semble-guidance.sh');
  const file = join(BIN, 'guidance-shared.json');
  writeFileSync(stub, '#!/usr/bin/env bash\nset -euo pipefail\ncat "${SEMBLE_STUB_GUIDANCE:?}"\n');
  chmodSync(stub, 0o755);
  writeFileSync(file, JSON.stringify(payload));
  return { SEMBLE_STUB_GUIDANCE: file };
}
function unstubGuidance() {
  rmSync(join(STAGE, 'semble-guidance.sh'), { force: true });
}

// Mirror of sc_mcp_dump (DESIGN 6.3) - test-side data prep for the detect stub.
function dumpFromClaudeJson(name) {
  const cj = join(HOME_DIR, '.claude.json');
  const out = {
    user: null, local: null, project: null,
    upstreamUser: null, upstreamLocal: null,
    malformed: [], projectEnabled: null,
  };
  let j;
  try {
    j = JSON.parse(fixtureText(join('claude-json', name)));
  } catch {
    out.malformed.push(cj);
    return out;
  }
  const ms = j.mcpServers || {};
  if (ms.semble_code) out.user = ms.semble_code;
  if (ms.semble) out.upstreamUser = ms.semble;
  const pj = (j.projects && j.projects[PROJECT]) || null;
  if (pj && pj.mcpServers) {
    if (pj.mcpServers.semble_code) out.local = pj.mcpServers.semble_code;
    if (pj.mcpServers.semble) out.upstreamLocal = pj.mcpServers.semble;
  }
  return out;
}

function installDetectStub() {
  writeFileSync(MCP_STUB, `#!/usr/bin/env bash
set -euo pipefail
cat "\${SEMBLE_STUB_DETECT:?}"
`);
  chmodSync(MCP_STUB, 0o755);
}

function setDetect(obj) {
  writeFileSync(DETECT_FILE, JSON.stringify(obj));
}

function removeDetectStub() {
  rmSync(MCP_STUB, { force: true });
}

// Every step semble-state.sh accepts: `ready` = the whole required set (SS02), so a "healthy" fixture records all seven.
const ALL_STEPS = ['prereq', 'mcp', 'permissions', 'guidance', 'agents', 'warm', 'smoke'];

function writeState(obj) {
  mkdirSync(join(PROJECT, '.claude', 'semble'), { recursive: true });
  writeFileSync(join(PROJECT, '.claude', 'semble', 'state.json'),
    typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2));
}

function clearState() {
  rmSync(join(PROJECT, '.claude', 'semble'), { recursive: true, force: true });
}

// ═══ 1. Usage and exit codes ═══
{
  const help = runStatus(['--help']);
  check('01-help-exit', help.status, 0, 'semble-status.sh --help must exit 0');
  check('01-help-body', help.stdout.includes('--section'), true, 'help must document --section');

  const badFlag = runStatus(['--nope']);
  check('02-bad-flag-exit', badFlag.status, 2, 'an unknown flag must exit exactly 2 (bad usage)');

  const badSection = runStatus(['--section', 'bogus']);
  check('03-bad-section-exit', badSection.status, 2, 'an unknown --section must exit exactly 2');

  const emptySection = runStatus(['--section']);
  check('04-empty-section-exit', emptySection.status, 2, '--section without a value must exit exactly 2');
}

// ═══ 2. Every sibling missing -> per-section {"error":...}, still exit 0 ═══
{
  installClaudeJson('absent.json');
  clearState();
  const r = runStatus(['--json']);
  check('10-exit', r.status, 0, 'a fully missing sibling set must still exit 0');
  const j = safeParse(r.stdout);
  check('10-schema', j.schema, 1, 'schema must be exactly 1');
  check('10-platform', j.platform, process.platform === 'darwin' ? 'darwin' : 'linux',
    'platform must be the resolved uname family');
  check('10-projectRoot', j.projectRoot, PROJECT, 'projectRoot must be the injected SEMBLE_PROJECT_ROOT');
  check('10-pin', j.pin, { approved: '0.6.2', spec: 'semble[mcp]==0.6.2' }, 'pin must be the approved 0.6.2 spec');

  for (const sec of ['mcp', 'cache', 'guidance', 'agents', 'coverage']) {
    check(`11-${sec}-error-type`, typeof (j[sec] || {}).error, 'string',
      `${sec} must degrade to {"error":"..."} when its sibling script is missing`);
    check(`11-${sec}-error-keys`, Object.keys(j[sec] || {}), ['error'],
      `${sec} must contain nothing but the error field`);
  }

  check('12-state', j.state,
    { present: false, phase: 'absent', enabled: null, completed: [], last_updated: null },
    'a missing state file must read as phase=absent, present=false');
  check('13-verdict', j.verdict, 'partial',
    'no sibling can report -> mcp state unknown -> partial, never a false not_installed');
  check('13-nextStep', j.nextStep, 'Run /brewcode:semble-setup install', 'partial must point at install');

  // prereq under the narrowed PATH: uv/uvx/brew provably absent
  check('14-uv-present', j.prereq.uv.present, false, 'uv must be absent under the narrowed test PATH');
  check('14-uvx-present', j.prereq.uvx.present, false, 'uvx must be absent under the narrowed test PATH');
  check('14-brew-present', j.prereq.brew.present, false, 'brew must be absent under the narrowed test PATH');
  check('14-node-present', j.prereq.node.present, true, 'node must be present (symlinked into the stub bin)');
  check('14-claude-present', j.prereq.claude.present, true, 'the claude stub must be detected');
  check('14-claude-version', j.prereq.claude.version, '2.1.223', 'claude version must come from `claude --version`');
  check('15-semble-source', j.prereq.semble.source, 'uvx-ephemeral',
    'an empty `uv tool list` must report source=uvx-ephemeral');
  check('15-semble', j.prereq.semble,
    { present: false, version: '', source: 'uvx-ephemeral', resolvable: false },
    'no uv tool install and SEMBLE_NO_NETWORK=1 -> not present, not resolvable');
}

// ═══ 3. Per-fixture MCP state and verdict (detect stubbed - unit B owns detection) ═══
installDetectStub();

const FIXTURE_STATES = [
  ['absent.json', 'absent', 'not_installed', 'Run /brewcode:semble-setup install'],
  ['correct.json', 'correct', 'partial', 'Run /brewcode:semble-setup install'],
  ['stale.json', 'stale_args', 'partial', 'Run /brewcode:semble-setup install'],
  ['wrongscope.json', 'wrong_scope', 'partial', 'Run /brewcode:semble-setup install'],
  ['duplicate.json', 'duplicate', 'partial', 'Run /brewcode:semble-setup install'],
  ['upstream.json', 'upstream_unpinned', 'partial', 'Run /brewcode:semble-setup install'],
];

clearState();
for (const [file, state, verdict, nextStep] of FIXTURE_STATES) {
  installClaudeJson(file);
  const dump = dumpFromClaudeJson(file);
  setDetect({ schema: 1, state, dump, expected: {}, diff: [], connectivity: 'unknown' });
  const r = runStatus(['--json'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  const j = safeParse(r.stdout);
  const tag = file.replace('.json', '');
  check(`20-${tag}-exit`, r.status, 0, `${file} must exit 0`);
  check(`20-${tag}-state`, j.mcp.state, state, `${file} must surface mcp.state=${state}`);
  check(`20-${tag}-verdict`, j.verdict, verdict, `${file} with no state file must be verdict=${verdict}`);
  check(`20-${tag}-nextStep`, j.nextStep, nextStep, `${file} next step`);
  check(`20-${tag}-tools`, j.mcp.tools,
    ['mcp__semble_code__search', 'mcp__semble_code__find_related'],
    'the two exact tool names, never a wildcard');
  check(`20-${tag}-scopes`, j.mcp.scopes,
    { user: dump.user, local: dump.local, project: dump.project },
    `${file} scopes must pass through the detect dump verbatim`);
  check(`20-${tag}-upstream`, j.mcp.upstream,
    { user: dump.upstreamUser, local: dump.upstreamLocal },
    `${file} upstream must pass through the detect dump verbatim`);
  check(`20-${tag}-connectivity`, j.mcp.connectivity, 'unknown',
    'connectivity is only ever what detect reports');
}

// malformed: exit is still 0, verdict is error, the bad file is named
{
  installClaudeJson('malformed.json');
  const cj = join(HOME_DIR, '.claude.json');
  setDetect({
    schema: 1, state: 'malformed',
    dump: { user: null, local: null, project: null, upstreamUser: null, upstreamLocal: null, malformed: [cj], projectEnabled: null },
    expected: {}, diff: [], connectivity: 'unknown',
  });
  const r = runStatus(['--json'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  const j = safeParse(r.stdout);
  check('21-malformed-exit', r.status, 0, 'malformed.json must still exit 0 - a broken section may not hide the rest');
  check('21-malformed-state', j.mcp.state, 'malformed', 'mcp.state must be malformed');
  check('21-malformed-list', j.mcp.malformed, [cj], 'the exact unparseable file must be named');
  check('21-malformed-verdict', j.verdict, 'error', 'a malformed MCP config is verdict=error');
  check('21-malformed-nextStep', j.nextStep,
    `Fix by hand, then re-run /brewcode:semble-setup status: ${cj}`,
    'the next step must name the file to fix by hand');
}

// ═══ 4. Verdict x phase matrix ═══
{
  installClaudeJson('correct.json');
  const dump = dumpFromClaudeJson('correct.json');
  setDetect({ schema: 1, state: 'correct', dump, expected: {}, diff: [], connectivity: 'connected' });
  const stateFile = join(PROJECT, '.claude', 'semble', 'state.json');
  // The matrix is about phase -> verdict, so the guidance half is staged healthy
  // here: an unstaged one would downgrade every `ready` row to `partial`.
  const guidEnv = stubGuidance();

  const cases = [
    ['ready', { phase: 'ready', enabled: true }, 'ready', 'none'],
    ['awaiting_reload', { phase: 'awaiting_reload', enabled: true }, 'reload_required',
      `Reload Claude Code (new session), then run: /brewcode:semble-setup resume\nCheckpoint: ${stateFile}`],
    ['verifying', { phase: 'verifying', enabled: true }, 'verifying', 'Run /brewcode:semble-setup resume'],
    ['disabled', { phase: 'disabled', enabled: false }, 'disabled', 'Run /brewcode:semble-setup enable'],
    ['ready-but-off', { phase: 'ready', enabled: false }, 'disabled', 'Run /brewcode:semble-setup enable'],
    ['error', { phase: 'error', enabled: true }, 'error', 'Run /brewcode:semble-setup install to repair'],
    ['prereq_ready', { phase: 'prereq_ready', enabled: true }, 'partial', 'Run /brewcode:semble-setup install'],
  ];

  for (const [tag, st, verdict, nextStep] of cases) {
    writeState({ schema: 1, profile: 'code', ...st, completed: ALL_STEPS, last_updated: '2026-08-02' });
    const r = runStatus(['--json'], { SEMBLE_STUB_DETECT: DETECT_FILE, ...guidEnv });
    const j = safeParse(r.stdout);
    check(`30-${tag}-exit`, r.status, 0, `phase=${st.phase} must exit 0 without --strict`);
    check(`30-${tag}-verdict`, j.verdict, verdict, `mcp=correct + phase=${st.phase} + enabled=${st.enabled} -> ${verdict}`);
    check(`30-${tag}-nextStep`, j.nextStep, nextStep, `phase=${st.phase} next step`);
    check(`30-${tag}-state`, j.state,
      { present: true, phase: st.phase, enabled: st.enabled, completed: ALL_STEPS, last_updated: '2026-08-02' },
      `phase=${st.phase} state section`);
  }

  // absent MCP + prereq_ready -> not_installed
  setDetect({
    schema: 1, state: 'absent',
    dump: { user: null, local: null, project: null, upstreamUser: null, upstreamLocal: null, malformed: [], projectEnabled: null },
    expected: {}, diff: [], connectivity: 'unknown',
  });
  writeState({ schema: 1, phase: 'prereq_ready', enabled: true, completed: [], last_updated: '2026-08-02' });
  const notInstalled = safeParse(runStatus(['--json'], { SEMBLE_STUB_DETECT: DETECT_FILE }).stdout);
  check('31-not-installed', notInstalled.verdict, 'not_installed',
    'mcp=absent + phase=prereq_ready is not_installed, not partial');

  // a malformed state file is an error verdict, and status still never writes
  setDetect({ schema: 1, state: 'correct', dump, expected: {}, diff: [], connectivity: 'connected' });
  writeState('{,}');
  const badState = runStatus(['--json'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  const bj = safeParse(badState.stdout);
  check('32-bad-state-exit', badState.status, 0, 'an unparseable state file must not crash status');
  check('32-bad-state-phase', bj.state.phase, 'error', 'an unparseable state file reads as phase=error');
  check('32-bad-state-verdict', bj.verdict, 'error', 'phase=error is verdict=error');
  unstubGuidance();
}

// ═══ 4b. A v1-shaped project half downgrades ready -> partial ═══
// mcp=correct + phase=ready is not enough: retired hooks, stale entries or a half-wired set must not read `ready`/`none`.
{
  const GUID_STUB = join(STAGE, 'semble-guidance.sh');
  const GUID_FILE = join(BIN, 'guidance.json');
  writeFileSync(GUID_STUB, `#!/usr/bin/env bash
set -euo pipefail
cat "\${SEMBLE_STUB_GUIDANCE:?}"
`);
  chmodSync(GUID_STUB, 0o755);

  installClaudeJson('correct.json');
  const dump = dumpFromClaudeJson('correct.json');
  setDetect({ schema: 1, state: 'correct', dump, expected: {}, diff: [], connectivity: 'connected' });
  writeState({ schema: 1, phase: 'ready', enabled: true, completed: ALL_STEPS, last_updated: '2026-08-02' });

  const healthy = {
    rule: { state: 'managed' }, ignore: { state: 'managed' }, claudeMd: { state: 'managed' },
    permissions: { wired: true },
    hooks: {
      settingsFile: join(PROJECT, '.claude', 'settings.json'),
      session: { file: 'present' }, stats: { file: 'present' }, subagent: { file: 'present' },
      retired: [], retiredWired: [], wiredCount: 4, wantCount: 4, staleEntries: 0,
    },
  };
  const withHooks = (patch) => {
    const g = JSON.parse(JSON.stringify(healthy));
    Object.assign(g.hooks, patch);
    return g;
  };
  const guidRun = (payload) => {
    writeFileSync(GUID_FILE, JSON.stringify(payload));
    const env = { SEMBLE_STUB_DETECT: DETECT_FILE, SEMBLE_STUB_GUIDANCE: GUID_FILE };
    const j = safeParse(runStatus(['--json'], env).stdout);
    // `reason` lives only in the human report - the JSON envelope is fixed.
    const line = runStatus([], env).stdout.split('\n').find((l) => / (ready|partial|verifying|disabled|error|reload_required|not_installed) - /.test(l)) || '';
    j.__reason = line.slice(line.indexOf(' - ') + 3);
    return j;
  };

  const ok = guidRun(healthy);
  check('33-healthy-verdict', ok.verdict, 'ready',
    'a fully migrated project half must leave the ready verdict alone');
  check('33-healthy-nextStep', ok.nextStep, 'none', 'ready means there is nothing to run');

  // This is the exact platfrom shape that used to report ready/none.
  const v1 = guidRun(withHooks({
    retired: ['semble-explore.mjs'], wiredCount: 1, wantCount: 4, staleEntries: 5,
  }));
  check('34-v1-verdict', v1.verdict, 'partial',
    'a v1-shaped repo (retired hook + stale entries + 1/4 wired) must never report ready');
  check('34-v1-nextStep', v1.nextStep, 'Run /brewcode:semble-setup upgrade',
    'and it must name the command that performs the migration');
  check('34-v1-reason', v1.__reason,
    'stale (remove via upgrade): semble-explore.mjs; 5 stale settings entries; hooks wired 1/4',
    'the reason must name all three defects, so the user knows what upgrade will repair');

  const retiredOnly = guidRun(withHooks({ retired: ['semble-explore.mjs'] }));
  check('35-retired-verdict', retiredOnly.verdict, 'partial',
    'a retired hook file still on disk is enough on its own');
  check('35-retired-reason', retiredOnly.__reason, 'stale (remove via upgrade): semble-explore.mjs',
    'one retired file, one clause');

  // A 6.4.0 install after a partial cleanup: files gone, both registrations still in settings.json.
  const leftReg = guidRun(withHooks({
    retiredWired: ['semble-prefetch.mjs', 'semble-reminder.mjs'], staleEntries: 2,
  }));
  check('35b-retired-wired', [leftReg.verdict, leftReg.nextStep, leftReg.__reason,
    leftReg.guidance.hooks.prefetch, leftReg.guidance.hooks.reminder],
  ['partial', 'Run /brewcode:semble-setup upgrade',
    'stale (remove via upgrade): semble-prefetch.mjs, semble-reminder.mjs; 2 stale settings entries',
    undefined, undefined],
  'leftover reminder/prefetch registrations are stale (remove via upgrade), never reported as missing hooks');

  const priorRule = guidRun({ ...healthy, rule: { state: 'stale' } });
  check('35c-prior-rule', [priorRule.verdict, priorRule.nextStep, priorRule.__reason],
    ['partial', 'Run /brewcode:semble-setup upgrade', 'semble-first rule is a prior-release copy'],
    'a pristine prior-release rule is upgraded by `upgrade`, not left as user_modified');

  const staleOnly = guidRun(withHooks({ staleEntries: 1 }));
  check('36-stale-verdict', staleOnly.verdict, 'partial',
    'a settings entry pointing at an older plugin version is enough on its own');
  check('36-stale-reason', staleOnly.__reason, '1 stale settings entry',
    'the singular clause is singular');

  const halfWired = guidRun(withHooks({ wiredCount: 3, wantCount: 4 }));
  check('37-wiring-verdict', halfWired.verdict, 'partial',
    'a missing sibling hook registration is enough on its own');
  check('37-wiring-reason', halfWired.__reason, 'hooks wired 3/4', 'the reason carries the counts');

  // An absent count is not a defect: a report that never collected the wiring
  // numbers must not be read as a half-wired repo.
  const noCounts = guidRun(withHooks({ wiredCount: 0, wantCount: 0 }));
  check('38-nocounts-verdict', noCounts.verdict, 'ready',
    'wantCount=0 means the counts were not reported - never downgrade on a missing measurement');

  // GIVEN correct semble_code + a stray upstream `semble` WHEN status runs THEN the user removal step, never `install` (loop)
  const UP = { type: 'stdio', command: 'uvx', args: ['--from', 'semble[mcp]', 'semble'], env: {} };
  const RM = 'claude mcp remove semble -s ';
  for (const [tag, upUser, upLocal, payload, want] of [
    ['user', UP, null, healthy, ['partial', `User step (the skill never removes the upstream server): ${RM}user`,
      'unpinned upstream `semble` server also registered (user)']],
    ['both+retired', UP, UP, withHooks({ retired: ['semble-explore.mjs'] }), ['partial',
      `Run /brewcode:semble-setup upgrade\nThen remove the unpinned upstream server: ${RM}user && ${RM}local`,
      'stale (remove via upgrade): semble-explore.mjs; unpinned upstream `semble` server also registered (user, local)']],
  ]) {
    setDetect({ schema: 1, state: 'upstream_unpinned', dump: { ...dump, upstreamUser: upUser, upstreamLocal: upLocal },
      expected: {}, diff: [], connectivity: 'connected' });
    const r = guidRun(payload);
    check(`38c-stray-${tag}`, [r.verdict, r.nextStep, r.__reason], want,
      'a stray upstream server beside a correct semble_code names its removal command');
  }
  setDetect({ schema: 1, state: 'correct', dump, expected: {}, diff: [], connectivity: 'connected' });

  // GIVEN a hand-edited rule with an old stamp WHEN status runs THEN nextStep is the user's review + --force, no hand merge
  const RULE = join(PROJECT, '.claude', 'rules', 'semble-first.md');
  const RULE_TPL = join(BASE, 'assets', 'semble-first.md.template');
  const stamped = (state, cv) => ({ ...healthy, rule: { state, content_version: cv, templateContentVersion: '6.5.0' } });
  const EDITED_NEXT = `User review (the skill never edits a hand-edited rule): diff -u ${RULE} ${RULE_TPL}\n`
    + `To replace it with the template: /brewcode:semble-setup upgrade --force (backs up ${RULE}.bak.<epoch> first)`;
  const editedOld = guidRun(stamped('user_modified', '6.1.4'));
  check('38b-edited-rule-old-stamp', [editedOld.verdict, editedOld.nextStep, editedOld.__reason],
    ['partial', EDITED_NEXT,
      'semble-first rule is hand-edited at content_version 6.1.4, plugin at 6.5.0; upgrade keeps it as is'],
    'P1: upgrade never rewrites a user_modified rule and the skill never invites a hand merge');
  // GIVEN an edited rule with no content_version WHEN status runs THEN it is as stale as an old stamp (P2)
  const editedUnstamped = guidRun({ ...healthy,
    rule: { state: 'user_modified', version: '5.3.1', content_version: '', templateContentVersion: '6.5.0' } });
  check('38h-edited-rule-unstamped', [editedUnstamped.verdict, editedUnstamped.nextStep, editedUnstamped.__reason,
    editedUnstamped.guidance.ruleStampStale],
  ['partial', EDITED_NEXT, 'semble-first rule is hand-edited at content_version none, plugin at 6.5.0; upgrade keeps it as is',
    true],
  'P2: a missing content_version is older than any template stamp, never a greener verdict');
  // GIVEN a managed rule with no content_version WHEN status runs THEN upgrade re-syncs its metadata
  const managedUnstamped = guidRun(stamped('managed', ''));
  check('38i-managed-rule-unstamped', [managedUnstamped.verdict, managedUnstamped.nextStep, managedUnstamped.__reason],
    ['partial', 'Run /brewcode:semble-setup upgrade', 'artifacts at content_version none, plugin at 6.5.0'],
    'P2: an unstamped pristine rule is stale and upgrade re-syncs it without --force');
  // GIVEN permissions granted only by settings.local.json WHEN status runs THEN ready, the source is surfaced (P3)
  const localPerms = guidRun({ ...healthy, permissions: { allow: [], wired: true, source: ['local'], missing: [] } });
  check('38j-perms-local-layer', [localPerms.verdict, localPerms.nextStep, localPerms.guidance.permissionsWired,
    localPerms.guidance.permissionsSource], ['ready', 'none', true, ['local']],
  'a grant in any settings layer Claude Code reads is wired; never prescribe install for it');
  const pristineOld = guidRun(stamped('stale', '6.1.4'));
  check('38c-pristine-rule-old-stamp', [pristineOld.verdict, pristineOld.nextStep],
    ['partial', 'Run /brewcode:semble-setup upgrade'],
    'a pristine prior-release copy is replaced by upgrade, so upgrade stays the advice');
  const editedCurrent = guidRun(stamped('user_modified', '6.5.0'));
  check('38d-edited-rule-current-stamp', [editedCurrent.verdict, editedCurrent.nextStep], ['ready', 'none'],
    'a hand-edited rule at the current content_version is a supported ready state');

  // GIVEN only <= 6.5.0 absolute-path hook rows WHEN status runs THEN nextStep is upgrade, an install-owned clause still wins
  const HOOKS_ABS = join(PROJECT, '.claude', 'hooks');
  const ROWS = [['SessionStart', null, 'semble-session.mjs'], ['PostToolUse', 'm', 'semble-stats.mjs'],
    ['PostToolUseFailure', 'm', 'semble-stats.mjs'], ['SubagentStart', null, 'semble-subagent.mjs']];
  const absDrift = ROWS.map(([event, matcher, script]) => ({ event, matcher, script, field: 'args',
    expected: ['${CLAUDE_PROJECT_DIR}/.claude/hooks/' + script], actual: [join(HOOKS_ABS, script)] }));
  const absHooks = { wiredCount: 0, staleEntries: 4, absoluteCount: 4, driftedCount: 4, missingCount: 0,
    duplicateCount: 0, drift: absDrift };
  const absOnly = guidRun(withHooks(absHooks));
  const absHuman = runStatus([], { SEMBLE_STUB_DETECT: DETECT_FILE, SEMBLE_STUB_GUIDANCE: GUID_FILE })
    .stdout.split('\n').filter((l) => l.startsWith('portable:'));
  check('38e-absolute-only', [absOnly.verdict, absOnly.nextStep, absOnly.__reason, absOnly.guidance.absoluteCount, absHuman],
    ['partial', 'Run /brewcode:semble-setup upgrade', '4 stale settings entries; hooks wired 0/4', 4,
      ['portable:  4 absolute-path hook entries (break every other clone) - run /brewcode:semble-setup upgrade']],
    'absolute-only drift is the migration upgrade performs, matching the portable: line');
  const absNoPerms = guidRun({ ...withHooks(absHooks), permissions: { wired: false } });
  check('38f-absolute-plus-install-clause', [absNoPerms.verdict, absNoPerms.nextStep],
    ['partial', 'Run /brewcode:semble-setup install'],
    'an install-owned clause beside the absolute rows keeps install as the next step');
  const absTimeout = guidRun(withHooks({ ...absHooks,
    drift: absDrift.concat([{ ...absDrift[0], field: 'timeout', expected: 5, actual: 5000 }]) }));
  check('38g-absolute-plus-other-drift', [absTimeout.verdict, absTimeout.nextStep],
    ['partial', 'Run /brewcode:semble-setup install'],
    'a row drifted on more than its absolute args is not absolute-only drift');

  // The downgrade only ever applies to `ready`; it must not overwrite a
  // stronger verdict that another signal already produced.
  writeState({ schema: 1, phase: 'verifying', enabled: true, completed: [], last_updated: '2026-08-02' });
  const stillVerifying = guidRun(withHooks({ retired: ['semble-reminder.mjs'], staleEntries: 2 }));
  check('39-precedence-verdict', stillVerifying.verdict, 'verifying',
    'a non-ready verdict outranks the guidance downgrade');
  check('39-precedence-nextStep', stillVerifying.nextStep, 'Run /brewcode:semble-setup resume',
    'and keeps its own next step');

  rmSync(GUID_STUB, { force: true });
  writeState({ schema: 1, phase: 'ready', enabled: true, completed: ALL_STEPS, last_updated: '2026-08-02' });
}

// ═══ 4c. SS02 - `ready` is the whole required set, not mcp + phase ═══
// Each required check (smoke, rule, permissions, index, agents) owns one clause; an unreadable section downgrades nothing.
{
  const GUID_STUB = join(STAGE, 'semble-guidance.sh');
  const CACHE_STUB = join(STAGE, 'semble-cache.sh');
  const AGENTS_STUB = join(STAGE, 'semble-agents.sh');
  const GUID_FILE = join(BIN, 'guidance-4c.json');
  const CACHE_FILE = join(BIN, 'cache-4c.json');
  const AGENTS_FILE = join(BIN, 'agents-4c.json');
  for (const [stub, envVar] of [[GUID_STUB, 'SEMBLE_STUB_GUIDANCE'],
    [CACHE_STUB, 'SEMBLE_STUB_CACHE'], [AGENTS_STUB, 'SEMBLE_STUB_AGENTS']]) {
    writeFileSync(stub, `#!/usr/bin/env bash
set -euo pipefail
cat "\${${envVar}:?}"
`);
    chmodSync(stub, 0o755);
  }

  installClaudeJson('correct.json');
  const dump = dumpFromClaudeJson('correct.json');
  setDetect({ schema: 1, state: 'correct', dump, expected: {}, diff: [], connectivity: 'connected' });

  const HEALTHY_GUID = {
    rule: { state: 'managed' }, ignore: { state: 'managed' }, claudeMd: { state: 'managed' },
    permissions: { wired: true },
    hooks: {
      settingsFile: join(PROJECT, '.claude', 'settings.json'),
      session: { file: 'present' }, stats: { file: 'present' }, subagent: { file: 'present' },
      retired: [], retiredWired: [], wiredCount: 4, wantCount: 4, staleEntries: 0,
    },
  };
  const HEALTHY_CACHE = {
    codeRoot: CACHE_CODE, repoHash: 'a'.repeat(64), repoDir: join(CACHE_CODE, 'a'.repeat(64)),
    repoPresent: true, indexLeaf: 'index-code-config-docs',
    indexDir: join(CACHE_CODE, 'a'.repeat(64), 'index-code-config-docs'),
    legacyIndexDir: join(CACHE_CODE, 'a'.repeat(64), 'index'), legacyPresent: false,
    present: true, variants: [{ name: 'index-code-config-docs', desired: true }],
    sizeBytes: 4096, entries: 3, metadata: null, staleness: 'fresh', otherRepos: [],
  };
  const HEALTHY_AGENTS = {
    schema: 1, total: 2,
    files: [{ action: 'unchanged', reason: 'inherits' }, { action: 'unchanged', reason: 'already-present' }],
    summary: { changed: 0, conflict: 0, skipped: 0 },
  };

  // One run, everything overridable (state.completed + three sibling payloads) -> JSON envelope,
  // human `reason` clause, and the --strict exit code of the same inputs.
  const run = ({ completed = ALL_STEPS, guid = HEALTHY_GUID, cache = HEALTHY_CACHE, agents = HEALTHY_AGENTS }) => {
    writeState({ schema: 1, phase: 'ready', enabled: true, completed, last_updated: '2026-08-02' });
    writeFileSync(GUID_FILE, JSON.stringify(guid));
    writeFileSync(CACHE_FILE, JSON.stringify(cache));
    writeFileSync(AGENTS_FILE, JSON.stringify(agents));
    const env = {
      SEMBLE_STUB_DETECT: DETECT_FILE,
      SEMBLE_STUB_GUIDANCE: GUID_FILE,
      SEMBLE_STUB_CACHE: CACHE_FILE,
      SEMBLE_STUB_AGENTS: AGENTS_FILE,
    };
    const j = safeParse(runStatus(['--json'], env).stdout);
    const line = runStatus([], env).stdout.split('\n').find((l) => / (ready|partial|verifying|disabled|error|reload_required|not_installed) - /.test(l)) || '';
    j.__reason = line.slice(line.indexOf(' - ') + 3);
    j.__strictExit = runStatus(['--json', '--strict'], env).status;
    return j;
  };

  const healthy = run({});
  check('42-healthy-verdict', healthy.verdict, 'ready',
    'all seven steps recorded, rule managed, permissions wired, index present, no agent needs patching');
  check('42-healthy-nextStep', healthy.nextStep, 'none', 'a fully verified install has nothing left to run');
  check('42-healthy-strict-exit', healthy.__strictExit, 0, '--strict exits 0 on the complete required set');

  // The offline install SKILL.md Step 4.3 produces: warm and smoke left out.
  const offline = run({ completed: ['prereq', 'mcp', 'permissions', 'guidance', 'agents'] });
  check('43-smoke-verdict', offline.verdict, 'partial',
    'an install whose smoke query never ran is not ready, whatever the phase says');
  check('43-smoke-reason', offline.__reason, 'warm and smoke not recorded in state.completed',
    'the clause SKILL.md Step 4.3 promises the user, naming both halves of the verification pair');
  check('43-smoke-nextStep', offline.nextStep, 'Run /brewcode:semble-setup resume',
    'only the verification pair is missing, so resume is the fix, not a full install');
  check('43-smoke-strict-exit', offline.__strictExit, 1, '--strict must fail an unverified install');

  const smokeOnly = run({ completed: ['prereq', 'mcp', 'permissions', 'guidance', 'agents', 'warm'] });
  check('44-smokeonly-reason', smokeOnly.__reason, 'smoke not recorded in state.completed',
    'a warmed cache with no smoke names smoke alone');
  check('44-smokeonly-nextStep', smokeOnly.nextStep, 'Run /brewcode:semble-setup resume',
    'still the verification pair, still resume');

  const warmOnly = run({ completed: ['prereq', 'mcp', 'permissions', 'guidance', 'agents', 'smoke'] });
  check('45-warmonly-reason', warmOnly.__reason, 'warm not recorded in state.completed',
    'a missing warm gets its own clause, never the smoke wording');

  const noGuidanceStep = run({ completed: ['prereq', 'mcp', 'permissions', 'agents', 'warm', 'smoke'] });
  check('46-steps-verdict', noGuidanceStep.verdict, 'partial', 'a missing install step is enough on its own');
  check('46-steps-reason', noGuidanceStep.__reason, 'install steps not recorded: guidance',
    'the clause names exactly the steps that are missing');
  check('46-steps-nextStep', noGuidanceStep.nextStep, 'Run /brewcode:semble-setup install',
    'a missing install step is repaired by install, not resume');

  const noRule = run({ guid: { ...HEALTHY_GUID, rule: { state: undefined } } });
  check('47-rule-verdict', noRule.verdict, 'partial', 'no semble-first rule on disk is not ready');
  check('47-rule-reason', noRule.__reason, 'semble-first rule absent', 'one clause naming the rule');

  const userRule = run({ guid: { ...HEALTHY_GUID, rule: { state: 'user_modified' } } });
  check('48-usermod-verdict', userRule.verdict, 'ready',
    'a hand-edited rule is a supported state, never a downgrade');

  const noPerms = run({ guid: { ...HEALTHY_GUID, permissions: { wired: false } } });
  check('49-perms-verdict', noPerms.verdict, 'partial', 'unwired tool permissions are not ready');
  check('49-perms-reason', noPerms.__reason, 'MCP tool permissions not wired', 'one clause naming the permissions');

  const noIndex = run({ cache: { ...HEALTHY_CACHE, present: false } });
  check('50-index-verdict', noIndex.verdict, 'partial', 'no current content variant in the cache is not ready');
  check('50-index-reason', noIndex.__reason, 'no current content variant in the shared cache',
    'one clause names the missing exact variant without implying a second root');
  check('50-index-nextStep', noIndex.nextStep, 'Run /brewcode:semble-setup resume',
    'resume warms (builds) the missing variant; a full install redoes MCP, guidance and agents for nothing');
  const noIndexUnverified = run({ completed: ['prereq', 'mcp', 'permissions', 'guidance', 'agents'],
    cache: { ...HEALTHY_CACHE, present: false } });
  check('50b-index-verify-nextStep', [noIndexUnverified.__reason, noIndexUnverified.nextStep],
    ['warm and smoke not recorded in state.completed; no current content variant in the shared cache',
      'Run /brewcode:semble-setup resume'], 'missing index plus unproven warm/smoke is still one resume');
  const noIndexNoPerms = run({ guid: { ...HEALTHY_GUID, permissions: { wired: false } },
    cache: { ...HEALTHY_CACHE, present: false } });
  check('50c-index-perms-nextStep', noIndexNoPerms.nextStep, 'Run /brewcode:semble-setup install',
    'an install-owned gap next to the missing index still routes to install');

  const needPatch = run({ agents: { ...HEALTHY_AGENTS, summary: { changed: 2, conflict: 0, skipped: 0 } } });
  check('51-agents-verdict', needPatch.verdict, 'partial', 'agents still needing the two tool names are not ready');
  check('51-agents-reason', needPatch.__reason, '2 agents need patching', 'the clause carries the exact count');

  const oneAgent = run({ agents: { ...HEALTHY_AGENTS, summary: { changed: 1, conflict: 0, skipped: 0 } } });
  check('52-agents-singular', oneAgent.__reason, '1 agent needs patching',
    'the singular clause is singular');

  // GIVEN only agents needing a patch (alone, + absolute rows, + a stale stamp) WHEN status runs THEN upgrade, not install
  const PATCH1 = { ...HEALTHY_AGENTS, summary: { changed: 1, conflict: 0, skipped: 0 } };
  const ABS_ROWS = [['SessionStart', null, 'semble-session.mjs'], ['PostToolUse', 'm', 'semble-stats.mjs'],
    ['PostToolUseFailure', 'm', 'semble-stats.mjs'], ['SubagentStart', null, 'semble-subagent.mjs']];
  const absGuid = { ...HEALTHY_GUID, hooks: { ...HEALTHY_GUID.hooks, wiredCount: 0, staleEntries: 4, absoluteCount: 4,
    driftedCount: 4, missingCount: 0, duplicateCount: 0,
    drift: ABS_ROWS.map(([event, matcher, script]) => ({ event, matcher, script, field: 'args',
      expected: ['${CLAUDE_PROJECT_DIR}/.claude/hooks/' + script],
      actual: [join(PROJECT, '.claude', 'hooks', script)] })) } };
  const staleGuid = { ...HEALTHY_GUID, rule: { state: 'managed', content_version: '6.4.0', templateContentVersion: '6.5.0' } };
  const routes = [run({ agents: PATCH1 }), run({ agents: PATCH1, guid: absGuid }), run({ agents: PATCH1, guid: staleGuid }),
    run({ agents: PATCH1, guid: { ...HEALTHY_GUID, permissions: { wired: false } } })]
    .map((j) => [j.verdict, j.nextStep, j.__reason]);
  check('52b-agents-route-upgrade', routes, [
    ['partial', 'Run /brewcode:semble-setup upgrade', '1 agent needs patching'],
    ['partial', 'Run /brewcode:semble-setup upgrade', '4 stale settings entries; hooks wired 0/4; 1 agent needs patching'],
    ['partial', 'Run /brewcode:semble-setup upgrade', '1 agent needs patching; artifacts at content_version 6.4.0, plugin at 6.5.0'],
    ['partial', 'Run /brewcode:semble-setup install', 'MCP tool permissions not wired; 1 agent needs patching'],
  ], 'upgrade runs semble-agents.sh apply; install stays only for a genuinely missing install surface');

  const conflicted = run({ agents: { ...HEALTHY_AGENTS, summary: { changed: 0, conflict: 1, skipped: 1 } } });
  check('53-agents-conflict-verdict', conflicted.verdict, 'ready',
    'a reported conflict is an outcome, not a defect - apply exits 3 on it by design');

  // Every clause at once, fixed display order: guidance-derived (as before SS02), recorded steps, index, agents.
  const everything = run({
    completed: ['prereq', 'mcp'],
    guid: { ...HEALTHY_GUID, rule: { state: undefined }, permissions: { wired: false } },
    cache: { ...HEALTHY_CACHE, present: false },
    agents: { ...HEALTHY_AGENTS, summary: { changed: 3, conflict: 0, skipped: 0 } },
  });
  check('54-all-verdict', everything.verdict, 'partial', 'every unmet check together is still one partial');
  check('54-all-reason', everything.__reason,
    'semble-first rule absent; MCP tool permissions not wired; '
    + 'warm and smoke not recorded in state.completed; '
    + 'install steps not recorded: permissions, guidance, agents; '
    + 'no current content variant in the shared cache; 3 agents need patching',
    'the six clauses, in the fixed display order');
  check('54-all-nextStep', everything.nextStep, 'Run /brewcode:semble-setup install',
    'more than the verification pair is missing, so install owns the repair');

  // An unreadable section is an absent measurement, not a defect: the same
  // rule that keeps wantCount=0 from downgrading a healthy repo.
  {
    rmSync(CACHE_STUB, { force: true });
    rmSync(AGENTS_STUB, { force: true });
    writeState({ schema: 1, phase: 'ready', enabled: true, completed: ALL_STEPS, last_updated: '2026-08-02' });
    writeFileSync(GUID_FILE, JSON.stringify(HEALTHY_GUID));
    const j = safeParse(runStatus(['--json'], {
      SEMBLE_STUB_DETECT: DETECT_FILE, SEMBLE_STUB_GUIDANCE: GUID_FILE,
    }).stdout);
    check('55-unreadable-verdict', j.verdict, 'ready',
      'cache and agents sections that could not be read must never downgrade');
    check('55-unreadable-cache-keys', Object.keys(j.cache), ['error'], 'the cache section still reports its error');
    check('55-unreadable-agents-keys', Object.keys(j.agents), ['error'], 'the agents section still reports its error');
  }

  rmSync(GUID_STUB, { force: true });
  writeState({ schema: 1, phase: 'ready', enabled: true, completed: ALL_STEPS, last_updated: '2026-08-02' });
}

// ═══ 5. --strict ═══
{
  installClaudeJson('correct.json');
  const dump = dumpFromClaudeJson('correct.json');
  setDetect({ schema: 1, state: 'correct', dump, expected: {}, diff: [], connectivity: 'connected' });

  const guidEnv = stubGuidance();
  writeState({ schema: 1, phase: 'ready', enabled: true, completed: ALL_STEPS, last_updated: '2026-08-02' });
  const ready = runStatus(['--json', '--strict'], { SEMBLE_STUB_DETECT: DETECT_FILE, ...guidEnv });
  check('40-strict-ready-exit', ready.status, 0, '--strict must exit 0 when verdict === ready');
  check('40-strict-ready-verdict', safeParse(ready.stdout).verdict, 'ready', 'the ready verdict itself');

  writeState({ schema: 1, phase: 'verifying', enabled: true, completed: [], last_updated: '2026-08-02' });
  const notReady = runStatus(['--json', '--strict'], { SEMBLE_STUB_DETECT: DETECT_FILE, ...guidEnv });
  check('41-strict-notready-exit', notReady.status, 1, '--strict must exit 1 when verdict !== ready');
  check('41-strict-notready-body', safeParse(notReady.stdout).verdict, 'verifying',
    '--strict must still print the full report before failing');
  unstubGuidance();
}

// ═══ 5b. An ERRORED guidance section is an unmeasurable half ═══
// Missing/failing unit -> rule, hooks, permissions unproven: no `ready`, --strict fails; NULL (--section) = not probed, no defect.
{
  installClaudeJson('correct.json');
  const dump = dumpFromClaudeJson('correct.json');
  setDetect({ schema: 1, state: 'correct', dump, expected: {}, diff: [], connectivity: 'connected' });
  writeState({ schema: 1, phase: 'ready', enabled: true, completed: ALL_STEPS, last_updated: '2026-08-02' });
  const env = { SEMBLE_STUB_DETECT: DETECT_FILE };

  const absent = runStatus(['--json', '--strict'], env);
  const aj = safeParse(absent.stdout);
  check('41b-absent-verdict', aj.verdict, 'partial',
    'a guidance unit that is not on disk leaves rule, hooks and permissions unproven');
  check('41b-absent-reason', aj.guidance,
    { error: 'semble-guidance.sh not found - that unit is not installed' },
    'the section still carries the exact reason the probe could not answer');
  check('41b-absent-strict-exit', absent.status, 1,
    'an unmeasurable half must never pass --strict');

  // Same verdict from an installed unit that fails: one rule per probe.
  const failing = join(STAGE, 'semble-guidance.sh');
  writeFileSync(failing, '#!/usr/bin/env bash\nexit 7\n');
  chmodSync(failing, 0o755);
  const broken = runStatus(['--json', '--strict'], env);
  const bj = safeParse(broken.stdout);
  check('41b-failing-verdict', bj.verdict, 'partial',
    'an installed probe that exits non-zero is exactly as unmeasurable as an absent one');
  check('41b-failing-strict-exit', broken.status, 1, 'and it fails --strict the same way');
  rmSync(failing, { force: true });

  // NULL: --section mcp never probes guidance, so there is nothing to downgrade.
  const narrowed = runStatus(['--section', 'mcp', '--json', '--strict'], env);
  check('41b-null-verdict', safeParse(narrowed.stdout).verdict, 'ready',
    'a narrowed report makes no guidance measurement, and an absent one is not a defect');
  check('41b-null-strict-exit', narrowed.status, 0,
    '--section mcp --strict must stay green on a healthy repo');
}

// ═══ 6. Sibling that exists but fails / emits garbage ═══
{
  clearState();
  installClaudeJson('correct.json');

  writeFileSync(MCP_STUB, '#!/usr/bin/env bash\nexit 7\n');
  chmodSync(MCP_STUB, 0o755);
  const failing = runStatus(['--json'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  const fj = safeParse(failing.stdout);
  check('50-failing-exit', failing.status, 0, 'a sibling exiting non-zero must not fail the whole status run');
  check('50-failing-error', fj.mcp.error, 'semble-mcp.sh detect --json exited 7',
    'the failure must be reported verbatim as that section error');
  check('50-failing-verdict', fj.verdict, 'partial', 'an unreadable mcp section degrades to partial');

  writeFileSync(MCP_STUB, '#!/usr/bin/env bash\necho "not json at all"\n');
  chmodSync(MCP_STUB, 0o755);
  const garbage = runStatus(['--json'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  const gj = safeParse(garbage.stdout);
  check('51-garbage-exit', garbage.status, 0, 'a sibling emitting non-JSON must not fail the run');
  check('51-garbage-error-prefix',
    String(gj.mcp.error).startsWith('semble-mcp.sh detect emitted invalid JSON: '), true,
    'invalid sibling JSON must be labelled as such');

  writeFileSync(MCP_STUB, '#!/usr/bin/env bash\necho "[1,2,3]"\n');
  chmodSync(MCP_STUB, 0o755);
  const arr = runStatus(['--json'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  check('52-array-error', safeParse(arr.stdout).mcp.error,
    'semble-mcp.sh detect did not emit a JSON object',
    'a JSON array is not an acceptable section payload');

  installDetectStub();
}

// ═══ 7. --section filtering and permissions read-through ═══
{
  clearState();
  installClaudeJson('correct.json');
  const dump = dumpFromClaudeJson('correct.json');
  setDetect({ schema: 1, state: 'correct', dump, expected: {}, diff: [], connectivity: 'connected' });

  const prereqOnly = runStatus(['--json', '--section', 'prereq'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  check('60-section-keys', Object.keys(safeParse(prereqOnly.stdout)),
    ['schema', 'generatedAt', 'platform', 'projectRoot', 'pin', 'prereq', 'verdict', 'nextStep'],
    '--section prereq must emit exactly the envelope + prereq + verdict + nextStep');

  const eqOnly = runStatus(['--json', '--section=state'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  check('61-section-eq-keys', Object.keys(safeParse(eqOnly.stdout)),
    ['schema', 'generatedAt', 'platform', 'projectRoot', 'pin', 'state', 'verdict', 'nextStep'],
    '--section=state must be accepted in the = form');

  // project + user permissions are read straight from the settings files
  mkdirSync(join(PROJECT, '.claude'), { recursive: true });
  writeFileSync(join(PROJECT, '.claude', 'settings.json'), JSON.stringify({
    permissions: { allow: ['Bash(git status:*)', 'mcp__semble_code__search', 'mcp__other__x'] },
  }, null, 2));
  writeFileSync(join(HOME_DIR, '.claude', 'settings.json'), JSON.stringify({
    permissions: { allow: ['mcp__semble_code__find_related'] },
  }, null, 2));
  const perms = runStatus(['--json', '--section', 'mcp'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  check('62-permissions', safeParse(perms.stdout).mcp.permissions,
    { project: ['mcp__semble_code__search'], user: ['mcp__semble_code__find_related'], local: [] },
    'only the two semble tool entries are reported, foreign entries are ignored');

  writeFileSync(join(PROJECT, '.claude', 'settings.json'), '{ broken');
  const brokenPerms = runStatus(['--json', '--section', 'mcp'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  check('63-permissions-broken', safeParse(brokenPerms.stdout).mcp.permissions,
    { project: [], user: ['mcp__semble_code__find_related'], local: [] },
    'an unparseable project settings.json degrades to an empty allow list, it never throws');
  rmSync(join(PROJECT, '.claude', 'settings.json'), { force: true });
  rmSync(join(HOME_DIR, '.claude', 'settings.json'), { force: true });
}

// ═══ 8. Human (non --json) rendering ═══
{
  installClaudeJson('correct.json');
  const dump = dumpFromClaudeJson('correct.json');
  setDetect({ schema: 1, state: 'correct', dump, expected: {}, diff: [], connectivity: 'connected' });
  writeState({ schema: 1, phase: 'ready', enabled: true, completed: ALL_STEPS, last_updated: '2026-08-02' });

  const guidEnv = stubGuidance();
  const r = runStatus([], { SEMBLE_STUB_DETECT: DETECT_FILE, ...guidEnv });
  const lines = r.stdout.split('\n');
  check('70-human-exit', r.status, 0, 'the human form exits 0 like the JSON form');
  check('70-human-title', lines[0], '# Semble status', 'the report starts with the mode heading');
  check('70-human-mcp', lines.some((l) => l === 'mcp:      correct @ user  [connected]'), true,
    'the mcp line follows the DESIGN 13 Before layout');
  check('70-human-state', lines.some((l) => l === `state:    phase=ready enabled=true completed=[${ALL_STEPS.join(',')}]`), true,
    'the state line follows the DESIGN 13 Before layout');
  check('70-human-verdict', lines.some((l) => l === '✅ ready - pinned server registered at user scope and verified'), true,
    'the verdict line carries the status symbol and one clause of why');
  check('70-human-next', lines.some((l) => l === 'Next Step: none'), true, 'ready has no next step');
  check('70-human-no-json', r.stdout.trim().startsWith('{'), false, 'the human form must not emit JSON');
  unstubGuidance();
}

// Sections 3-8 are the only stub owners; pairing the install at section 3 with its
// teardown here keeps the stub from leaking into the install/fixture sections below.
removeDetectStub();
check('71-detect-stub-removed', existsSync(MCP_STUB), false,
  'the detect stub installed for sections 3-8 must be gone before section 9 runs');

// ═══ 9. semble-install.sh ═══
writeFileSync(CLAUDE_LOG, '');
writeFileSync(BREW_LOG, '');
{
  const help = runInstall(['--help']);
  check('80-help-exit', help.status, 0, 'semble-install.sh --help must exit 0');

  const noSub = runInstall(['--json']);
  check('81-no-subcommand', noSub.status, 2, 'a missing subcommand is bad usage -> exit 2');

  const bogus = runInstall(['bogus']);
  check('82-bad-subcommand', bogus.status, 2, 'an unknown subcommand is bad usage -> exit 2');

  const chk = runInstall(['check', '--json']);
  const cj = safeParse(chk.stdout);
  check('83-check-exit', chk.status, 3, 'check must exit 3 when uv/uvx are missing');
  check('83-check-status', cj.status, 'precondition', 'the status field must be precondition');
  check('83-check-schema', cj.schema, 1, 'install schema is exactly 1');
  check('83-check-uvx', cj.uvx, { present: false, version: '' }, 'uvx must be reported absent');
  check('83-check-spec', cj.semble.spec, 'semble[mcp]==0.6.2', 'the pinned spec is never floating');
  check('83-check-pin', cj.semble.pin, '0.6.2', 'the approved pin');
  check('83-check-commands', cj.commands, [], 'check runs nothing, so it records no commands');
  check('83-check-brewlog', readFileSync(BREW_LOG, 'utf8'), '', 'check must not invoke brew');

  const uvNoYes = runInstall(['uv', '--json']);
  const uj = safeParse(uvNoYes.stdout);
  check('84-uv-noyes-exit', uvNoYes.status, 4, '`uv` without --yes must exit exactly 4');
  check('84-uv-noyes-status', uj.status, 'needs_confirmation', 'status must be needs_confirmation');
  check('84-uv-noyes-commands', uj.commands, ['brew install uv'], 'the exact command it would have run');
  check('84-uv-noyes-brewlog', readFileSync(BREW_LOG, 'utf8'), '', 'nothing may be installed without --yes');
  check('84-uv-noyes-claudelog', readFileSync(CLAUDE_LOG, 'utf8'), '', 'install never touches the claude CLI');

  const uvNoBrew = runInstall(['uv', '--yes', '--json']);
  const ubj = safeParse(uvNoBrew.stdout);
  check('85-uv-nobrew-exit', uvNoBrew.status, 3, 'no brew -> exit 3, the manual route is printed not executed');
  check('85-uv-nobrew-status', ubj.status, 'precondition', 'status must be precondition');
  check('85-uv-nobrew-note',
    String(ubj.note).includes('curl -LsSf https://astral.sh/uv/install.sh | sh'), true,
    'the manual installer command must be printed verbatim');
  check('85-uv-nobrew-brewlog', readFileSync(BREW_LOG, 'utf8'), '', 'brew was never called');

  const semNoUvx = runInstall(['semble', '--json']);
  const sj = safeParse(semNoUvx.stdout);
  check('86-semble-nouvx-exit', semNoUvx.status, 3, '`semble` without uvx must exit 3');
  check('86-semble-nouvx-commands', sj.commands,
    ["uvx --from 'semble[mcp]==0.6.2' semble --version"],
    'the probe command is single-quoted (zsh globs the brackets) and uses --version on the 0.6.2 pin, never bare semble');
  check('86-semble-resolvable', sj.semble.resolvable, false, 'nothing was resolved');
  check('86-semble-toolInstalled', sj.semble.toolInstalled, false, 'default mode is uvx-ephemeral');

  const semTool = runInstall(['semble', '--tool', '--json']);
  const stj = safeParse(semTool.stdout);
  check('87-tool-commands', stj.commands,
    ["uvx --from 'semble[mcp]==0.6.2' semble --version", "uv tool install 'semble[mcp]==0.6.2'"],
    '--tool adds exactly one extra command, still pinned and quoted');

  const all = runInstall(['all', '--json']);
  const aj = safeParse(all.stdout);
  check('88-all-exit', all.status, 4, '`all` stops at the first confirmation gate -> exit 4');
  check('88-all-mode', aj.mode, 'all', 'the mode is echoed back');
  check('88-all-status', aj.status, 'needs_confirmation', 'needs_confirmation outranks precondition');
  check('88-all-brewlog', readFileSync(BREW_LOG, 'utf8'), '', '`all` installed nothing');

  // With a brew stub on PATH: dry-run must print the command and run nothing.
  const brewEnv = { PATH: `${BIN2}:${BIN}:/usr/bin:/bin` };
  const dry = runInstall(['uv', '--yes', '--json'], { ...brewEnv, SEMBLE_DRY_RUN: '1' });
  const dj = safeParse(dry.stdout);
  check('89-dry-exit', dry.status, 0, 'SEMBLE_DRY_RUN=1 changes nothing and exits 0');
  check('89-dry-status', dj.status, 'ok', 'a dry run reports ok');
  check('89-dry-brew-present', dj.brew.present, true, 'the brew stub is detected');
  check('89-dry-commands', dj.commands, ['brew install uv'], 'the command it would have run');
  check('89-dry-brewlog', readFileSync(BREW_LOG, 'utf8'), '', 'a dry run must not execute brew');

  const noNet = runInstall(['uv', '--yes', '--json'], brewEnv);
  const nj = safeParse(noNet.stdout);
  check('90-nonetwork-exit', noNet.status, 3, 'SEMBLE_NO_NETWORK=1 must not run brew -> precondition');
  check('90-nonetwork-status', nj.status, 'precondition', 'status must be precondition');
  check('90-nonetwork-brewlog', readFileSync(BREW_LOG, 'utf8'), '', 'no network means brew is never called');

  const human = runInstall(['check']);
  check('91-human-exit', human.status, 3, 'the human form keeps the same exit code');
  check('91-human-head', human.stdout.split('\n')[0], '# Semble install (check)', 'human heading');
  check('91-human-json', human.stdout.trim().startsWith('{'), false, 'the human form must not emit JSON');
}

// ═══ 9b. the coreutils step and the timeout backend report ═══
// PATH decides nothing (every Linux has `timeout` in /usr/bin, stock macOS neither binary): pinned via SEMBLE_TIMEOUT_BIN.
{
  const NOTMO = { SEMBLE_TIMEOUT_BIN: 'none' };
  const HASTMO = { SEMBLE_TIMEOUT_BIN: TIMEOUT_STUB };
  const brewEnv = { PATH: `${BIN2}:${BIN}:/usr/bin:/bin` };
  const brewFailEnv = { PATH: `${BIN3}:${BIN}:/usr/bin:/bin` };
  writeFileSync(BREW_LOG, '');
  writeFileSync(BREW_FAIL_LOG, '');

  const chkNo = safeParse(runInstall(['check', '--json'], NOTMO).stdout);
  check('92-check-timeout-none', chkNo.timeout,
    { backend: 'none', path: '', bounded: true,
      coreutils: { status: 'skipped', reason: 'the coreutils step does not run in mode check', changed: false } },
    'check reports the backend, and bounded stays true because the bash watchdog takes over');

  const chkYes = safeParse(runInstall(['check', '--json'], HASTMO).stdout);
  check('92-check-timeout-binary', chkYes.timeout,
    { backend: 'timeout', path: TIMEOUT_STUB, bounded: true,
      coreutils: { status: 'present', reason: 'timeout already backs sc_timeout', changed: false } },
    'a real binary is named with its absolute path');

  const chkHuman = runInstall(['check'], NOTMO);
  check('92-check-timeout-human',
    chkHuman.stdout.split('\n').filter((l) => l.startsWith('timeout:')),
    ['timeout: none (bash watchdog) | bounded yes | coreutils skipped - '
      + 'the coreutils step does not run in mode check'],
    'the human summary carries exactly one timeout line');

  const cuNoYes = runInstall(['coreutils', '--json'], NOTMO);
  const cuj = safeParse(cuNoYes.stdout);
  check('93-coreutils-noyes-exit', cuNoYes.status, 4, '`coreutils` without --yes must exit exactly 4');
  check('93-coreutils-noyes-status', cuj.status, 'needs_confirmation', 'status must be needs_confirmation');
  check('93-coreutils-noyes-commands', cuj.commands, ['brew install coreutils'],
    'the exact command it would have run');
  check('93-coreutils-noyes-step', cuj.timeout.coreutils,
    { status: 'needs_confirmation', reason: 'brew install coreutils needs --yes', changed: false },
    'the step reports its own outcome');
  check('93-coreutils-noyes-brewlog', readFileSync(BREW_LOG, 'utf8'), '',
    'nothing may be installed without --yes');

  const cuPresent = runInstall(['coreutils', '--yes', '--json'], { ...brewEnv, ...HASTMO });
  const cupj = safeParse(cuPresent.stdout);
  check('94a-coreutils-present-exit', cuPresent.status, 0, 'an existing timeout binary short-circuits the step');
  check('94a-coreutils-present-commands', cupj.commands, [],
    'a skipped step records no command at all');
  check('94a-coreutils-present-brewlog', readFileSync(BREW_LOG, 'utf8'), '',
    'brew is never consulted when timeout is already there');

  const cuDry = runInstall(['coreutils', '--yes', '--json'], { ...brewEnv, ...NOTMO, SEMBLE_DRY_RUN: '1' });
  const cudj = safeParse(cuDry.stdout);
  check('94b-coreutils-dry-exit', cuDry.status, 0, 'SEMBLE_DRY_RUN=1 changes nothing and exits 0');
  check('94b-coreutils-dry-step', cudj.timeout.coreutils,
    { status: 'skipped', reason: 'SEMBLE_DRY_RUN=1', changed: false }, 'the dry run is reported as a skip');
  check('94b-coreutils-dry-commands', cudj.commands, ['brew install coreutils'],
    'the command it would have run is still printed');
  check('94b-coreutils-dry-brewlog', readFileSync(BREW_LOG, 'utf8'), '', 'a dry run must not execute brew');

  // SEMBLE_NO_NETWORK=1 comes from ENV: the uv step calls that a precondition,
  // the coreutils step may not - a missing bound is degraded, never fatal.
  const cuNoNet = runInstall(['coreutils', '--yes', '--json'], { ...brewEnv, ...NOTMO });
  const cunj = safeParse(cuNoNet.stdout);
  check('94c-coreutils-nonet-exit', cuNoNet.status, 0, 'no network must not turn coreutils into exit 3');
  check('94c-coreutils-nonet-status', cunj.status, 'ok', 'the overall status stays ok');
  check('94c-coreutils-nonet-step', cunj.timeout.coreutils.status, 'skipped', 'the step itself reports skipped');
  check('94c-coreutils-nonet-brewlog', readFileSync(BREW_LOG, 'utf8'), '', 'no network means brew is never called');

  const cuNoBrew = runInstall(['coreutils', '--yes', '--json'], NOTMO);
  const cubj = safeParse(cuNoBrew.stdout);
  check('94d-coreutils-nobrew-exit', cuNoBrew.status, 0, 'a missing brew must not raise precondition here');
  check('94d-coreutils-nobrew-status', cubj.status, 'ok', 'the overall status stays ok');
  check('94d-coreutils-nobrew-step', cubj.timeout.coreutils,
    { status: 'skipped',
      reason: 'brew is not installed - sc_timeout keeps using its bash watchdog',
      changed: false },
    'the reason names the fallback the user is left with');

  const cuFail = runInstall(['coreutils', '--yes', '--json'], { ...brewFailEnv, ...NOTMO, SEMBLE_NO_NETWORK: '' });
  const cufj = safeParse(cuFail.stdout);
  check('94e-coreutils-fail-exit', cuFail.status, 0, 'a failed brew install coreutils still exits 0');
  check('94e-coreutils-fail-status', cufj.status, 'ok', 'it never escalates the overall status');
  check('94e-coreutils-fail-step', cufj.timeout.coreutils,
    { status: 'failed',
      reason: 'brew install coreutils failed - sc_timeout keeps using its bash watchdog',
      changed: false },
    'the failure is reported as a warning-level step outcome');
  check('94e-coreutils-fail-brewlog', readFileSync(BREW_FAIL_LOG, 'utf8'), 'brew install coreutils\n',
    'brew was called exactly once, with exactly that argv');

  writeFileSync(BREW_LOG, '');
  const allDry = runInstall(['all', '--yes', '--json'], { ...brewEnv, ...NOTMO, SEMBLE_DRY_RUN: '1' });
  const adj = safeParse(allDry.stdout);
  // uv/uvx absent under this PATH + dry run -> pin cannot resolve: exit 3 is the uv/uvx precondition,
  // unchanged by the new step; the note must not mention coreutils.
  check('94f-all-dry-exit', allDry.status, 3, '`all` keeps the pre-existing uv/uvx precondition');
  check('94f-all-dry-note', adj.note, 'uv/uvx not on PATH; uvx is not on PATH - install uv first',
    'the coreutils step adds nothing to the note when it is only skipped');
  check('94f-all-dry-order', adj.commands,
    ['brew install uv', 'brew install coreutils', "uvx --from 'semble[mcp]==0.6.2' semble --version"],
    'all runs check -> uv -> coreutils -> semble, in that order');
  check('94f-all-dry-step', adj.timeout.coreutils.status, 'skipped', 'the coreutils step is reported in `all`');
  check('94f-all-dry-brewlog', readFileSync(BREW_LOG, 'utf8'), '', 'a dry `all` installs nothing');

  const allSoft = runInstall(['all', '--json'], { ...brewEnv, ...NOTMO });
  const asj = safeParse(allSoft.stdout);
  check('94g-all-soft-status', asj.status, 'needs_confirmation',
    'the uv gate still owns the status; coreutils never adds one of its own');
  check('94g-all-soft-note', String(asj.note).includes('brew install coreutils needs --yes (optional)'), true,
    'inside `all` the coreutils confirmation is a note, not an escalation');
}

// ═══ 10. Fixture tree integrity ═══
{
  const repoA = [
    'src/auth_service.py', 'src/session.ts', 'web/LoginPanel.tsx', 'build.sh',
    'src/TokenStore.java', 'src/Router.kt', 'build.gradle.kts', 'settings.gradle',
    'conf/deploy.groovy', 'web/theme.css', 'conf/service.yaml', 'pyproject.toml',
    'conf/application.properties', 'web/index.html', 'package.json',
  ];
  check('95-repo-a-count', repoA.filter((f) => existsSync(join(FIX, 'repo-a', f))).length, 15,
    'repo-a must carry all 15 classification fixtures');
  const tooSmall = repoA.filter((f) => lstatSync(join(FIX, 'repo-a', f)).size < 128);
  check('95-repo-a-size', tooSmall, [], 'every repo-a fixture must clear the 128 byte floor semble applies');

  const repoB = ['lib/queue.py', 'lib/metrics.ts', 'config.yml', 'run.sh', 'notes.md'];
  check('96-repo-b-count', repoB.filter((f) => existsSync(join(FIX, 'repo-b', f))).length, 5,
    'repo-b must carry its 5 files');

  const cjFiles = ['absent', 'correct', 'stale', 'wrongscope', 'duplicate', 'upstream', 'malformed'];
  check('97-claude-json-count', cjFiles.filter((f) => existsSync(join(FIX, 'claude-json', `${f}.json`))).length, 7,
    'all 7 detection-state fixtures must exist');
  const parsable = cjFiles.filter((f) => {
    try { JSON.parse(readFileSync(join(FIX, 'claude-json', `${f}.json`), 'utf8')); return true; } catch { return false; }
  });
  check('97-claude-json-parse', parsable,
    ['absent', 'correct', 'stale', 'wrongscope', 'duplicate', 'upstream'],
    'exactly one fixture (malformed.json) must be unparseable');

  const setFiles = ['empty', 'foreign', 'stale-path', 'malformed'];
  check('98-settings-count', setFiles.filter((f) => existsSync(join(FIX, 'settings', `${f}.json`))).length, 4,
    'all 4 settings fixtures must exist');

  const correctCfg = JSON.parse(fixtureText(join('claude-json', 'correct.json'))).mcpServers.semble_code;
  check('99-correct-args', correctCfg.args,
    ['--from', 'semble[mcp]==0.6.2', 'semble', '--content', 'code', 'docs', 'config'],
    'the correct fixture must carry the exact frozen argv');
  check('99-correct-env', correctCfg.env, { SEMBLE_CACHE_LOCATION: CACHE_CODE },
    'placeholder substitution must yield an absolute cache root');
  check('99-correct-alwaysload', correctCfg.alwaysLoad, true,
    'the correct fixture must carry alwaysLoad:true — without it the tools stay deferred');
}

// ═══ 11. Version check: registration vs pin vs upstream, per config dir ═══
{
  const PIN = '0.6.2';
  const SPEC = `semble[mcp]==${PIN}`;
  const OFFLINE = { latest: null, status: 'unknown', reason: 'offline', advisory: '' };
  const entry = (spec, extra = {}) => ({
    type: 'stdio', command: 'uvx',
    args: ['--from', spec, 'semble', '--content', 'code', 'docs', 'config'],
    env: { SEMBLE_CACHE_LOCATION: CACHE_CODE }, alwaysLoad: true, ...extra,
  });
  const profile = (name, body) => {
    const dir = join(HOME_DIR, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, '.claude.json'), typeof body === 'string' ? body : JSON.stringify(body));
    return dir;
  };
  const defDir = join(HOME_DIR, '.claude');
  const defFile = join(HOME_DIR, '.claude.json');

  // GIVEN the approved registration WHEN --versions --json runs offline THEN one ok row
  installClaudeJson('correct.json');
  const ok = runStatus(['--versions', '--json']);
  check('100-versions-ok-exit', ok.status, 0, 'a produced version report exits 0');
  check('100-versions-ok-json', safeParse(ok.stdout), {
    schema: 1, setup: 'brewcode:semble-setup', package: 'semble', pin: PIN, pinSpec: SPEC,
    upstream: OFFLINE,
    active: { dir: defDir, file: defFile },
    profiles: [{
      dir: defDir, file: defFile, active: true, registered: SPEC, registeredVersion: PIN, pin: PIN,
      verdict: 'ok', detail: '', action: 'none',
    }],
  }, 'the default profile is ~/.claude backed by ~/.claude.json; SEMBLE_NO_NETWORK=1 reads as offline');
  check('100-versions-ok-strict', runStatus(['--versions', '--strict']).status, 0,
    '--strict exits 0 when every listed row is ok');

  // GIVEN a registration pinned at an older X.Y.Z THEN stale, naming both versions
  writeFileSync(defFile, JSON.stringify({ mcpServers: { semble_code: entry('semble[mcp]==0.5.4') } }));
  const stale = runStatus(['--versions']);
  check('101-versions-stale-text', stale.stdout.split('\n'), [
    `# semble-versions schema=1 pin=${PIN} upstream=unknown upstream_status=unknown reason=offline`,
    `${defDir} | semble[mcp]==0.5.4 | ${PIN} | stale | ${defFile}`,
    '',
  ], 'text form: one header, then <dir> | <registered> | <pin> | <verdict> | <file>');
  check('101-versions-stale-strict', runStatus(['--versions', '--strict']).status, 1,
    '--strict exits 1 when a listed row is not ok');

  // GIVEN one profile per verdict WHEN --all-profiles THEN every config dir is listed once
  const dA = profile('.claude-a', { mcpServers: {} });
  const dB = profile('.claude-b', { mcpServers: { semble_code: entry(SPEC) } });
  const dC = profile('.claude-c', { mcpServers: { semble_code: entry(SPEC, { alwaysLoad: false }) } });
  const dD = profile('.claude-d', { mcpServers: { semble_code: entry('semble[mcp]') } });
  const dE = profile('.claude-e', '{ broken');
  const dF = profile('.claude-f', { mcpServers: { semble_code: entry('semble[mcp]==9.9.9') } });
  mkdirSync(join(HOME_DIR, '.claude-nojson'), { recursive: true });
  writeFileSync(join(HOME_DIR, '.claude-file'), 'not a directory');
  const all = runStatus(['--versions', '--all-profiles', '--json'], { SEMBLE_TEST_CONFIG_DIR: dA });
  const aj = safeParse(all.stdout);
  check('102-all-active', aj.active, { dir: dA, file: join(dA, '.claude.json') },
    'the active config dir is the configured one, its file is <dir>/.claude.json');
  check('102-all-rows', aj.profiles.map((r) => [r.dir, r.registered, r.verdict, r.detail, r.action, r.active]), [
    [defDir, 'semble[mcp]==0.5.4', 'stale', `registered 0.5.4, pin ${PIN}`, '/brewcode:semble-setup upgrade', false],
    [dA, null, 'not_registered', '', '/brewcode:semble-setup install', true],
    [dB, SPEC, 'ok', '', 'none', false],
    [dC, SPEC, 'drift', 'pin matches, differs: alwaysLoad', '/brewcode:semble-setup upgrade', false],
    [dD, 'semble[mcp]', 'unpinned', 'registered spec carries no exact X.Y.Z', '/brewcode:semble-setup upgrade', false],
    [dE, null, 'malformed', 'config file is not valid JSON', 'fix the file by hand', false],
    [dF, 'semble[mcp]==9.9.9', 'ahead', `registered 9.9.9, pin ${PIN}`, '/brewcode:semble-setup upgrade', false],
  ], 'one row per profile holding a .claude.json; a dir without one and a plain file are skipped');
  check('102-all-files', aj.profiles.map((r) => r.file),
    [defFile, ...[dA, dB, dC, dD, dE, dF].map((d) => join(d, '.claude.json'))],
    'the default profile reads ~/.claude.json, every other profile its own <dir>/.claude.json');

  // GIVEN an ambient CLAUDE_CONFIG_DIR WHEN SEMBLE_TEST_HOME is set THEN it is ignored (hermetic)
  const ambient = safeParse(runStatus(['--versions', '--json'], { CLAUDE_CONFIG_DIR: dB }).stdout);
  check('103-hermetic', ambient.active, { dir: defDir, file: defFile },
    'under SEMBLE_TEST_HOME only SEMBLE_TEST_CONFIG_DIR selects a config dir');

  // GIVEN no test home WHEN the library resolves paths THEN it mirrors Claude Code
  // Lib path reaches bash via env (T_LIB), never spliced into the command text.
  const lib = (fn, env) => spawnSync('bash', ['-c', `. "$T_LIB"; ${fn}`], {
    encoding: 'utf8', env: { PATH: ENV.PATH, HOME: HOME_DIR, T_LIB: join(STAGE, 'lib', 'semble-common.sh'), ...env },
  }).stdout.trim();
  check('104-paths', [
    lib('sc_claude_json', {}), lib('sc_user_settings', {}),
    lib('sc_claude_json', { CLAUDE_CONFIG_DIR: `${dB}/` }), lib('sc_user_settings', { CLAUDE_CONFIG_DIR: dB }),
    lib('sc_claude_json', { CLAUDE_CONFIG_DIR: defDir }),
  ], [
    defFile, join(defDir, 'settings.json'),
    join(dB, '.claude.json'), join(dB, 'settings.json'),
    join(defDir, '.claude.json'),
  ], 'unset = ~/.claude.json + ~/.claude/settings.json; set = both inside that dir, even for ~/.claude');

  // GIVEN an explicit CLAUDE_CONFIG_DIR=~/.claude THEN the row explains which file is read
  const explicit = safeParse(runStatus(['--versions', '--json'], { SEMBLE_TEST_CONFIG_DIR: defDir }).stdout);
  check('105-explicit-default', explicit.profiles, [{
    dir: defDir, file: join(defDir, '.claude.json'), active: true, registered: null, registeredVersion: null,
    pin: PIN, verdict: 'not_registered',
    detail: `no config file; CLAUDE_CONFIG_DIR is set explicitly: Claude Code reads this file, not ${defFile}`,
    action: '/brewcode:semble-setup install',
  }], 'an explicit ~/.claude does not read ~/.claude.json, and the report says so');

  // GIVEN a reachable upstream WHEN it is newer/equal/older/garbage/missing THEN advisory only
  const upstream = (name, body) => {
    const f = join(BIN, name);
    writeFileSync(f, body);
    return safeParse(runStatus(['--versions', '--json'],
      { SEMBLE_NO_NETWORK: '0', SEMBLE_UPSTREAM_URL: `file://${f}` }).stdout).upstream;
  };
  check('106-upstream', [
    upstream('up-newer.json', JSON.stringify({ info: { version: '0.6.3' } })),
    upstream('up-same.json', JSON.stringify({ info: { version: PIN } })),
    upstream('up-older.json', JSON.stringify({ info: { version: '0.6.1' } })),
    upstream('up-garbage.json', '<html>not json</html>'),
  ], [
    { latest: '0.6.3', status: 'behind', reason: 'ok', advisory: `pin behind upstream (${PIN} < 0.6.3)` },
    { latest: PIN, status: 'current', reason: 'ok', advisory: '' },
    { latest: '0.6.1', status: 'ahead', reason: 'ok', advisory: `pin ahead of upstream (${PIN} > 0.6.1)` },
    { latest: null, status: 'unknown', reason: 'unparseable', advisory: '' },
  ], 'pin vs upstream is numeric per component and never changes a row verdict');
  const unreachable = runStatus(['--versions', '--json'],
    { SEMBLE_NO_NETWORK: '0', SEMBLE_UPSTREAM_URL: `file://${join(BIN, 'no-such-file.json')}` });
  check('107-upstream-unreachable', [unreachable.status, safeParse(unreachable.stdout).upstream],
    [0, OFFLINE], 'a failed fetch is offline, and the report still exits 0');

  // GIVEN a stale pinned registration WHEN the full report runs THEN it names the transition
  installDetectStub();
  setDetect({ schema: 1, state: 'stale_args', dump: dumpFromClaudeJson('absent.json'), expected: {}, diff: [], connectivity: 'unknown' });
  clearState();
  const full = runStatus(['--json'], { SEMBLE_STUB_DETECT: DETECT_FILE });
  const fj = safeParse(full.stdout);
  check('108-status-versions', fj.versions, {
    pin: PIN, pinSpec: SPEC, configDir: defDir, configFile: defFile,
    registered: 'semble[mcp]==0.5.4', registeredVersion: '0.5.4',
    verdict: 'stale', detail: `registered 0.5.4, pin ${PIN}`, action: '/brewcode:semble-setup upgrade',
    upstream: OFFLINE,
  }, 'status carries the active config dir slice of the version check');
  check('108-status-next', fj.nextStep, 'Run /brewcode:semble-setup upgrade',
    'a pinned registration at another X.Y.Z is a pin transition, so upgrade owns the repair');
  const human = runStatus([], { SEMBLE_STUB_DETECT: DETECT_FILE }).stdout.split('\n');
  check('109-human-version', human.filter((l) => /^(version|upstream): /.test(l)), [
    `version:  stale (registered 0.5.4, pin ${PIN}) -> run: /brewcode:semble-setup upgrade  [${defFile}]`,
    'upstream: unknown (offline)',
  ], 'the human report prints the version verdict and the offline upstream line');
  removeDetectStub();

  check('110-section-keys', Object.keys(safeParse(runStatus(['--json', '--section', 'versions']).stdout)),
    ['schema', 'generatedAt', 'platform', 'projectRoot', 'pin', 'versions', 'verdict', 'nextStep'],
    '--section versions emits the envelope + versions');
  check('111-all-profiles-alone', runStatus(['--all-profiles']).status, 2,
    '--all-profiles without --versions is bad usage');
}

// ═══ 12. semble-mcp.sh: a user-scope MCP operation never creates project state outside a project ═══
// Real source semble-mcp.sh + lib, own fake HOME; registration pre-seeded so `add` takes the already-registered path.
{
  const W = join(BASE, 'f3');
  const H = join(W, 'home');
  const NOTES = join(H, 'work', 'notes');
  const REPO = join(W, 'repo');
  const CACHE = join(W, 'cache');
  const OKBIN = join(W, 'bin');
  for (const d of [join(H, '.claude'), NOTES, REPO, CACHE, OKBIN]) mkdirSync(d, { recursive: true });
  spawnSync('git', ['init', '-q', REPO]);
  symlinkSync(process.execPath, join(OKBIN, 'node'));
  writeFileSync(join(OKBIN, 'claude'), '#!/usr/bin/env bash\necho stub-ok\n');
  chmodSync(join(OKBIN, 'claude'), 0o755);
  const REAL_MCP = join(SRC_SCRIPTS, 'semble-mcp.sh');
  const REAL_LIB = join(SRC_SCRIPTS, 'lib', 'semble-common.sh');
  const registered = JSON.stringify({ mcpServers: { semble_code: {
    type: 'stdio', command: 'uvx', args: ['--from', 'semble[mcp]==0.6.2', 'semble', '--content', 'code', 'docs', 'config'],
    env: { SEMBLE_CACHE_LOCATION: CACHE }, alwaysLoad: true } } });
  const mcpEnv = {
    PATH: `${OKBIN}:/usr/bin:/bin`, HOME: H, SEMBLE_TEST_HOME: H, TMPDIR: BASE, LANG: 'C',
    SEMBLE_CACHE_ROOT_CODE: CACHE, SEMBLE_CLAUDE_BIN: join(OKBIN, 'claude'), SEMBLE_NO_NETWORK: '1',
  };
  const mcp = (cwd, args) => {
    const r = spawnSync('bash', [REAL_MCP, ...args, '--json'], { cwd, encoding: 'utf8', env: mcpEnv, timeout: 60000 });
    return { status: r.status, json: safeParse((r.stdout || '').trim()) };
  };
  const stateFiles = () => {
    const acc = [];
    walk(W, acc);
    return acc.map((l) => l.split('|')[0]).filter((p) => p.endsWith('/state.json')).map((p) => p.slice(W.length));
  };

  const cand = spawnSync('bash', ['-c', '. "$T_LIB"; sc_root_candidate; echo "rc=$?"'],
    { cwd: NOTES, encoding: 'utf8', env: { ...mcpEnv, T_LIB: REAL_LIB } });
  check('120-walk-skips-home-claude', cand.stdout, `${NOTES}\nrc=1\n`,
    "HOME's .claude is the profile, never a project marker: no root found, PWD with rc 1");

  writeFileSync(join(H, '.claude.json'), registered);
  const outside = mcp(NOTES, ['add', '--scope', 'user']);
  check('121-user-add-outside-project', [outside.status, outside.json.status, outside.json.note, stateFiles()],
    [0, 'unchanged',
      'semble_code is already registered as approved; no project state written (no project root or --no-state)', []],
    'user-scope add from a non-git dir under HOME writes no state.json, not even ~/.claude/semble/state.json');

  const noState = mcp(REPO, ['add', '--scope', 'user', '--no-state']);
  check('122-user-add-no-state', [noState.status, noState.json.status, existsSync(join(REPO, '.claude')), stateFiles()],
    [0, 'unchanged', false, []], '--no-state from a git repo registers profile-only and creates no .claude/ there');

  writeFileSync(join(H, '.claude.json'), '{}');
  const fresh = mcp(NOTES, ['add', '--scope', 'user', '--yes']);
  check('123-fresh-add-outside-project', [fresh.status, fresh.json.status, fresh.json.note, stateFiles()],
    [0, 'ok', 'registered via claude mcp add-json; no project state written (no project root or --no-state); restart Claude Code', []],
    'a new user-scope registration outside a project checkpoints nothing');

  const cp = mcp(NOTES, ['checkpoint']);
  check('124-checkpoint-outside-project', [cp.status, cp.json.status, stateFiles()], [3, 'precondition', []],
    'an explicit checkpoint with no project root is a precondition failure, not a write into HOME');

  writeFileSync(join(H, '.claude.json'), registered);
  const inProject = mcp(REPO, ['add', '--scope', 'user']);
  const st = safeParse(readFileSync(join(REPO, '.claude', 'semble', 'state.json'), 'utf8'));
  check('125-in-project-checkpoint', [inProject.status, inProject.json.note, stateFiles(), st.phase],
    [0, 'semble_code is already registered as approved; project state checkpoint at phase=awaiting_reload',
      ['/repo/.claude/semble/state.json'], 'awaiting_reload'],
    'the in-project skill flow still writes its reload checkpoint');
}

// ── cleanup ─────────────────────────────────────────────────────────────────
try { rmSync(BASE, { recursive: true, force: true }); } catch { /* ignore */ }

console.log('\n=== semble suite-status (unit A) REPORT ===');
for (const line of results) console.log(line);
console.log(`\nTOTAL: ${passed + failed} | PASS: ${passed} | FAIL: ${failed} | SKIP: ${skipped}`);
process.exit(failed > 0 ? 1 : 0);
