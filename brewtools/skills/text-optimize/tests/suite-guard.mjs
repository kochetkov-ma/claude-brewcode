#!/usr/bin/env node
// suite-guard.mjs - scripts/text-guard.sh: scan, snapshot, draft gate, accept tokens, all-or-nothing commit.
// Everything runs in one mkdtemp base, from a foreign cwd and project dir: the root must come from the targets.
import { spawnSync } from 'node:child_process';
import {
  appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const HERE = dirname(fileURLToPath(import.meta.url));
const GUARD = join(HERE, '..', 'scripts', 'text-guard.sh');
const fixture = (name) => readFileSync(join(HERE, name), 'utf8');
const ORIG = fixture('fixture-rules.md');
const LOSSY = fixture('fixture-rules-lossy.md');
const LOSSLESS = fixture('fixture-rules-lossless.md');
const PIN = 'Keep the deploy checklist short and readable.';

const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'text-guard-')));
const ELSEWHERE = join(BASE, 'elsewhere');
mkdirSync(ELSEWHERE);

// ── harness ─────────────────────────────────────────────────────────────────
let failed = 0;
let passed = 0;
function check(name, actual, expected, message) {
  const ok = isDeepStrictEqual(actual, expected);
  if (ok) passed++; else failed++;
  console.log(ok ? `  PASS  ${name}  (${message})`
    : `  FAIL  ${name}  (${message} | actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)})`);
}

function guard(args, cwd = ELSEWHERE) {
  const r = spawnSync('bash', [GUARD, ...args],
    { encoding: 'utf8', cwd, timeout: 120000, env: { ...process.env, CLAUDE_PROJECT_DIR: ELSEWHERE } });
  return { out: r.stdout, err: r.stderr, status: r.status };
}
const git = (repo, ...args) => spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com',
  '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', timeout: 120000 }).stdout;
const sha12 = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
const read = (file) => readFileSync(file, 'utf8');
const lines = (out, re) => out.split('\n').filter((l) => re.test(l));
const field = (out, key) => lines(out, new RegExp(`^${key}: `)).map((l) => l.slice(key.length + 2)).join('\n');
const findings = (out) => lines(out, /^ {2}- /).map((l) => l.slice(4)).sort();
const mode = (file) => statSync(file).mode & 0o777;

function write(dir, files) {
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), body);
  }
  return dir;
}
let seq = 0;
const folder = (files) => write(join(BASE, `d${seq++}`), files);

// One committed repo, copied per row.
const TEMPLATE = folder({ 'rules.md': ORIG, 'docs/b.md': ORIG, 'tests/x.mjs': `export const PIN = '${PIN}';\n` });
git(TEMPLATE, 'init', '-q');
git(TEMPLATE, 'add', '-A');
git(TEMPLATE, 'commit', '-q', '-m', 'seed');
function repo() {
  const dir = join(BASE, `d${seq++}`);
  cpSync(TEMPLATE, dir, { recursive: true });
  return dir;
}

/** Folder without Git (commit and verify need none) with a snapshot of FILES. */
function snapped(files) {
  const dir = folder(files);
  const res = guard(['snapshot', '--allow-dirty', ...Object.keys(files).map((f) => join(dir, f))]);
  const run = field(res.out, 'RUN_DIR');
  return { dir, run, files: Object.keys(files), target: (f = 'rules.md') => join(dir, f), draft: (f = 'rules.md') => join(run, 'draft', f) };
}

// ── 1. snapshot: contents, privacy, and a Git status that stays clean ───────
{
  const dir = repo();
  chmodSync(join(dir, 'rules.md'), 0o444);
  const res = guard(['snapshot', join(dir, 'rules.md'), join(dir, 'docs/b.md'), join(dir, 'rules.md')]);
  const run = field(res.out, 'RUN_DIR');
  check('snapshot', {
    exit: res.status, root: [field(res.out, 'ROOT'), read(join(run, 'root'))], files: lines(res.out, /^SNAPSHOT|^ {2}/),
    run: run.slice(dir.length).replace(/\d{8}-\d{6}-[A-Za-z0-9]{6}$/, 'ID'), pins: [field(res.out, 'PINS'), read(join(run, 'pins/rules.md'))],
    copies: ['orig/rules.md', 'draft/rules.md', 'orig/docs/b.md', 'draft/docs/b.md'].map((f) => read(join(run, f)) === ORIG),
    modes: ['', 'orig', 'draft', 'pins', 'draft/docs', 'orig/rules.md', 'draft/rules.md'].map((f) => mode(join(run, f))),
  }, {
    exit: 0, root: [dir, `${dir}\n`], files: ['SNAPSHOT: 2 files', '  rules.md', '  docs/b.md'],
    run: '/.text-optimize/ID', pins: ['2 lines', `${PIN}\n`], copies: [true, true, true, true],
    modes: [0o700, 0o700, 0o700, 0o700, 0o700, 0o600, 0o600],
  }, 'GIVEN a read-only target named twice WHEN snapshotting from a foreign cwd THEN drafts are private writable copies under its own Git root');
}
const STATUS = [
  { name: 'nothing-ignored', prepare: () => {} },
  { name: 'info-exclude', prepare: (dir) => appendFileSync(join(dir, '.git/info/exclude'), '.text-optimize/\n') },
  { name: 'gitignore-no-final-newline', prepare: (dir) => {
    writeFileSync(join(dir, '.gitignore'), 'node_modules'); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'ignore');
  } },
];
for (const row of STATUS) {
  const dir = repo();
  row.prepare(dir);
  const tree = readdirSync(dir).sort();
  const codes = [1, 2].map(() => guard(['snapshot', join(dir, 'rules.md')]).status);
  check(`status.${row.name}`, { codes, status: git(dir, 'status', '--porcelain', '-uall'), tree: readdirSync(dir).sort(), runs: readdirSync(join(dir, '.text-optimize')).length },
    { codes: [0, 0], status: '', tree: ['.text-optimize', ...tree].sort(), runs: 3 },
    `GIVEN ${row.name} WHEN snapshotting twice THEN git status stays empty and only .text-optimize/ is new`);
}

// ── 2. preconditions: Git must hold the pre-state unless --allow-dirty ─────
const PRE = [
  { name: 'dirty', make: () => { const d = repo(); appendFileSync(join(d, 'rules.md'), 'stray\n'); return d; }, says: ' M rules.md' },
  { name: 'untracked', make: () => write(repo(), { 'loose.md': ORIG }), file: 'loose.md', says: 'untracked or ignored' },
  { name: 'ignored', make: () => write(repo(), { 'loose.md': ORIG, '.gitignore': 'loose.md\n' }), file: 'loose.md', says: 'untracked or ignored' },
  { name: 'no-git', make: () => folder({ 'rules.md': ORIG }), says: 'not a git repository' },
];
for (const { name, make, file = 'rules.md', says } of PRE) {
  const dir = make();
  const refused = guard(['snapshot', join(dir, file)]);
  const before = existsSync(join(dir, '.text-optimize'));
  const forced = guard(['snapshot', '--allow-dirty', join(dir, file)]);
  check(`pre.${name}`, { exit: refused.status, says: refused.err.includes(says), before, forced: forced.status },
    { exit: 3, says: true, before: false, forced: 0 }, `GIVEN a ${name} target WHEN snapshotting THEN exit 3, nothing written, --allow-dirty overrides`);
}

// ── 3. root: from the targets, never from cwd or CLAUDE_PROJECT_DIR ────────
{
  const plain = folder({ 'x/one.md': ORIG, 'x/deep/two.md': ORIG });
  const pair = join(BASE, `d${seq++}`);
  for (const r of ['p', 'q']) cpSync(TEMPLATE, join(pair, r), { recursive: true });
  const ROOTS = [
    { name: 'common-folder', args: ['--allow-dirty', join(plain, 'x/deep/two.md'), join(plain, 'x/one.md')], exit: 0, root: join(plain, 'x') },
    { name: 'two-clean-repos', args: [join(pair, 'p/rules.md'), join(pair, 'q/rules.md')], exit: 0, root: pair },
    { name: 'relative-path', cwd: join(pair, 'p/docs'), args: ['../rules.md'], exit: 0, root: join(pair, 'p') },
  ];
  for (const row of ROOTS) {
    const res = guard(['snapshot', ...row.args], row.cwd);
    check(`root.${row.name}`, { exit: res.status, root: field(res.out, 'ROOT') }, { exit: row.exit, root: row.root },
      `GIVEN ${row.name} WHEN snapshotting THEN ROOT is the Git toplevel, else the deepest common folder`);
  }
  const slash = guard(['scan', realpathSync('/etc/hosts'), realpathSync(process.execPath)]);
  check('root.slash', { exit: slash.status, says: slash.err.includes('share no folder below /') }, { exit: 2, says: true },
    'GIVEN targets that share only / WHEN scanning THEN refused');
}

// ── 4. gate: each failing row flips exactly one fact; tolerant rows exit 0 ──
const at = (text) => ORIG.split('\n').indexOf(text);
const region = (cls, from, to, line = from) => `${cls}:${sha12(`${ORIG.split('\n').slice(from, to).join('\n')}\n`)}@L${line + 1}`;
const nc = at('<!-- nocompress -->');
const bg = at('<!-- BEGIN brewcode:semble -->');
const fence = at('```bash');
const GONE = region('code', fence + 1, fence + 2, fence);
const TABLES = {
  'ports.md': '| Port | Role |\n|---|---|\n| 5432 | postgres primary |\n| 6379 | redis |\n',
  'steps.md': '| Step | Do |\n|---|---|\n| 1 | build |\n| 2 | test |\n| 3 | ship |\n',
  'nocol.md': '| No. | Do |\n|---|---|\n| 10 | build |\n| 20 | ship |\n',
  'nul.md': 'port 8443 \u0000 NEVER edit docs/a.md !=stable\n',
};
const CASES = [
  { name: 'num', edit: ['port 8443 only', 'port only'], findings: ['num:8443'] },
  { name: 'num+', edit: ['capped at 3.', 'capped at 3. Budget 9000.'], findings: ['num+:9000'] },
  { name: 'num.date', edit: ['Policy added on 2025-03-14.\n', ''], findings: ['num:2025-03-14'] },
  { name: 'url', edit: ['mode=fast', 'mode=slow'], findings: ['url:https://example.com/runbook?mode=fast'] },
  { name: 'url.longer', edit: ['mode=fast', 'mode=faster'], findings: ['url:https://example.com/runbook?mode=fast'] },
  { name: 'inl', edit: ['`build/`', '`build`'], findings: ['inl:build/'] },
  { name: 'path', edit: ['See docs/deploy.md for', 'See the deploy doc for'], findings: ['path:docs/deploy.md'] },
  { name: 'path.longer', edit: ['docs/deploy.md', 'docs/deploy.mdx'], findings: ['path:docs/deploy.md'] },
  { name: 'kw', edit: ['REQUIRED before', 'needed before'], findings: ['kw:required'] },
  { name: 'neg', edit: [', !=stable', ''], findings: ['neg:!=stable'] },
  { name: 'negcount', edit: ['Do not delete the', 'Delete the'], findings: ['negcount:4->3'] },
  { name: 'code.gone', edit: ['```bash\nmake deploy ENV=prod\n```\n', ''], findings: [GONE] },
  { name: 'code.altered', edit: ['make deploy ENV', 'make  deploy ENV'], accept: false,
    findings: [`code+:${sha12('make  deploy ENV=prod\n')}@L${fence + 1}`, GONE] },
  { name: 'fm', edit: ['for the app.', 'for the service.'], accept: false, findings: [region('fm', 0, 4)] },
  { name: 'blk.nocompress', edit: ['stays as written', 'stays as typed'], accept: false, findings: [region('blk', nc, nc + 3)] },
  { name: 'blk.owned', edit: ['owns these lines', 'owns this block'], accept: false, findings: [region('blk', bg, bg + 3)] },
  { name: 'pin', edit: ['short and readable', 'brief and readable'], accept: false, findings: [`pin:${PIN}`] },
  { name: 'index.data-cell', file: 'ports.md', edit: ['| 5432 | postgres primary |\n', ''], findings: ['num:5432'] },
  { name: 'ok.index-1..n', file: 'steps.md', edit: ['| 2 | test |\n| 3 |', '| 2 |'] },
  { name: 'ok.index-no-column', file: 'nocol.md', edit: ['| 10 | build |\n| 20 |', '| 1 | build |\n| 2 |'] },
  { name: 'nul', file: 'nul.md', edit: [' !=stable', ''], findings: ['neg:!=stable'] },
  { name: 'ok.word-slash-word', edit: ['and/or canary; the site is built from apps/web', 'or canary'] },
  { name: 'ok.stands-without-backticks', edit: ['`myapp:2.4.1`', 'myapp:2.4.1'] },
  { name: 'ok.kw-casefold', edit: ['NEVER open', 'never open'] },
  { name: 'ok.renumber', edit: [/^(\| |)(\d)( \||\.) /gm, (_, a, n, z) => `${a}${Number(n) + 5}${z} `] },
  { name: 'ok.heading-warn', edit: ['## Steps\n\n', ''], warn: ['WARN: headings 2->1'] },
  { name: 'ok.lossless', edit: [ORIG, () => LOSSLESS] },
  { name: 'lossy', edit: [ORIG, () => LOSSY],
    findings: ['inl:scripts/rollback.sh', 'kw:never', 'neg:!=stable', 'negcount:4->3', 'num:22', 'path:scripts/rollback.sh'] },
];
{
  const dir = write(repo(), TABLES);
  rmSync(join(dir, 'docs'), { recursive: true });
  const all = { 'rules.md': ORIG, ...TABLES };
  const run = field(guard(['snapshot', '--allow-dirty', ...Object.keys(all).map((f) => join(dir, f))]).out, 'RUN_DIR');
  for (const { name, file = 'rules.md', edit, accept = true, findings: want = [], warn = [] } of CASES) {
    const draft = all[file].replace(edit[0], edit[1]);
    writeFileSync(join(run, 'draft', file), draft);
    const { out, status } = guard(['verify', '--run-dir', run, file]);
    const [a, b] = [all[file], draft].map((t) => Buffer.byteLength(t));
    check(`gate.${name}`, {
      changed: draft !== all[file], exit: status, size: field(out, 'SIZE'), missing: field(out, 'MISSING'), findings: findings(out),
      accept: field(out, 'ACCEPT').replace(/=[0-9a-f]{12}$/, '=HEX'), warn: lines(out, /^WARN/), gate: field(out, 'GATE'),
      removed: lines(read(join(run, 'diff', `${file}.diff`)), /^-(?!--)/).length > 0, target: read(join(dir, file)) === all[file],
    }, {
      changed: true, exit: want.length ? 1 : 0, size: `${a} -> ${b} bytes (${b > a ? '+' : '-'}${Math.floor((Math.abs(a - b) * 100) / a)}%)`,
      missing: String(want.length), findings: want, accept: want.length && accept ? `${file}=HEX` : '', warn,
      gate: want.length ? 'FAIL' : 'PASS', removed: true, target: true,
    }, `GIVEN a draft with "${name}" WHEN verified THEN exactly these findings, a diff file, target untouched`);
  }
}

// ── 5. MOVED: a token another file of the run holds is listed, not counted ──
{
  const ctx = snapped({ 'rules.md': ORIG, 'docs/b.md': 'Rollback: `scripts/rollback.sh`.\n', 'c.md': 'Unrelated.\n' });
  writeFileSync(ctx.draft(), LOSSY);
  const res = guard(['verify', '--run-dir', ctx.run]);
  check('moved', { exit: res.status, files: field(res.out, 'FILE'), findings: findings(res.out), moved: field(res.out, 'MOVED'), failed: field(res.out, 'FILES_FAILED') },
    { exit: 1, files: 'c.md\ndocs/b.md\nrules.md', findings: ['kw:never', 'neg:!=stable', 'negcount:4->3', 'num:22'],
      moved: '2 tokens -> docs/b.md', failed: '1' },
    'GIVEN no file names WHEN verifying THEN every file of the run is gated and tokens held by docs/b.md are no findings');
  const accept = field(res.out, 'ACCEPT');
  const done = guard(['commit', '--run-dir', ctx.run, '--accept', accept, 'rules.md']);
  const rest = guard(['verify', '--run-dir', ctx.run]);
  check('moved.commit-one', { exit: done.status, events: lines(done.out, /^(ACCEPTED|COMMIT|FILES)/), target: read(ctx.target()) === LOSSY, rest: field(rest.out, 'FILE') },
    { exit: 0, events: ['ACCEPTED: 4 findings', 'COMMITTED: rules.md', 'FILES_COMMITTED: 1'], target: true, rest: 'c.md\ndocs/b.md' },
    'GIVEN the unchanged holder is left out WHEN committing THEN the token still matches; a later verify skips the committed file');
}

// ── 6. commit and restore: all or nothing, accept tokens bound to one draft ──
const LABEL = { [ORIG]: 'orig', [LOSSY]: 'lossy', [LOSSLESS]: 'lossless', [`${ORIG}other\n`]: 'orig+edit', [`${LOSSLESS}other\n`]: 'lossless+edit' };
const NO_FENCE = ORIG.replace('```bash\nmake deploy ENV=prod\n```\n', '');
const ALTERED = LOSSLESS.replace('make deploy ENV', 'make ENV');
const put = (ctx, body, file) => writeFileSync(ctx.draft(file), body);
const verify = (ctx) => lines(guard(['verify', '--run-dir', ctx.run]).out, /^ACCEPT: /).map((l) => l.slice(8));
const commit = (ctx, accepts = []) => guard(['commit', '--run-dir', ctx.run, ...accepts.flatMap((a) => ['--accept', a]), ...ctx.files]);
const restore = (ctx) => guard(['restore', '--run-dir', ctx.run, ctx.target()]);
const hexOf = (accept) => accept.slice(accept.lastIndexOf('=') + 1);
const NOTHING = 'FILES_COMMITTED: 0 (nothing written)';
const TWO = { 'rules.md': ORIG, 'docs/b.md': ORIG };
const COMMIT = [
  { name: 'success', run: (c) => { put(c, LOSSLESS); return commit(c); }, exit: 0, events: ['COMMITTED: rules.md', 'FILES_COMMITTED: 1'], targets: ['lossless'] },
  { name: 'gate-fail', run: (c) => { put(c, LOSSY); return commit(c); },
    exit: 1, events: ['COMMIT_REFUSED: rules.md (gate failed)', 'FILES_REFUSED: 1', NOTHING], targets: ['orig'] },
  { name: 'untouched-draft', run: (c) => commit(c),
    exit: 1, events: [`NO_GAIN: rules.md (draft ${Buffer.byteLength(ORIG)} bytes >= original ${Buffer.byteLength(ORIG)})`, 'FILES_REFUSED: 1', NOTHING], targets: ['orig'] },
  { name: 'target-edited', run: (c) => { put(c, LOSSLESS); appendFileSync(c.target(), 'other\n'); return commit(c); },
    exit: 1, events: ['COMMIT_REFUSED: rules.md (target changed since snapshot)', 'FILES_REFUSED: 1', NOTHING], targets: ['orig+edit'] },
  { name: 'one-of-two-fails', files: TWO, run: (c) => { put(c, LOSSLESS); put(c, NO_FENCE, 'docs/b.md'); return commit(c); },
    exit: 1, events: ['COMMIT_REFUSED: docs/b.md (gate failed)', 'FILES_REFUSED: 1', NOTHING], targets: ['orig', 'orig'] },
  { name: 'accept', run: (c) => { put(c, LOSSY); return commit(c, verify(c)); },
    exit: 0, events: ['ACCEPTED: 6 findings', 'COMMITTED: rules.md', 'FILES_COMMITTED: 1'], targets: ['lossy'] },
  { name: 'accept-removed-fence', run: (c) => { put(c, NO_FENCE); return commit(c, verify(c)); },
    exit: 0, events: ['ACCEPTED: 1 findings', 'COMMITTED: rules.md', 'FILES_COMMITTED: 1'], targets: ['other'] },
  { name: 'accept-stale-draft', run: (c) => { put(c, LOSSY); const t = verify(c); put(c, LOSSY.replace('Steps', 'Step')); return commit(c, t); },
    exit: 1, events: ['COMMIT_REFUSED: rules.md (accept token does not match: verify again)', 'FILES_REFUSED: 1', NOTHING], targets: ['orig'] },
  { name: 'accept-other-file', files: TWO, run: (c) => { put(c, LOSSY); put(c, NO_FENCE, 'docs/b.md');
    const hex = verify(c).map(hexOf); return commit(c, [`docs/b.md=${hex[1]}`, `rules.md=${hex[0]}`]); },
    exit: 1, events: ['COMMIT_REFUSED: rules.md (accept token does not match: verify again)',
      'COMMIT_REFUSED: docs/b.md (accept token does not match: verify again)', 'FILES_REFUSED: 2', NOTHING], targets: ['orig', 'orig'] },
  { name: 'accept-altered-fence', run: (c) => { put(c, ALTERED); const out = guard(['verify', '--run-dir', c.run]).out;
    return commit(c, [`rules.md=${sha12(ALTERED + lines(out, /^ {2}- /).map((l) => `${l.slice(4)}\n`).join(''))}`]); },
    exit: 1, events: ['COMMIT_REFUSED: rules.md (accept token does not match: verify again)', 'FILES_REFUSED: 1', NOTHING], targets: ['orig'] },
  { name: 'restore', run: (c) => { put(c, LOSSLESS); commit(c); return restore(c); }, exit: 0, events: ['RESTORED: rules.md'], targets: ['orig'] },
  { name: 'restore-after-edit', run: (c) => { put(c, LOSSLESS); commit(c); appendFileSync(c.target(), 'other\n'); return restore(c); },
    exit: 1, events: ['RESTORE_REFUSED: rules.md (target differs from the commit record)'], targets: ['lossless+edit'] },
];
for (const row of COMMIT) {
  const ctx = snapped(row.files || { 'rules.md': ORIG });
  chmodSync(ctx.target(), 0o640);
  const res = row.run(ctx);
  check(`commit.${row.name}`, { exit: res.status, events: lines(res.out + res.err, /^(ACCEPTED|COMMIT|NO_GAIN|FILES_|REST)/),
    targets: ctx.files.map((f) => LABEL[read(ctx.target(f))] || 'other'), mode: mode(ctx.target()) },
  { exit: row.exit, events: row.events, targets: row.targets, mode: 0o640 }, `GIVEN ${row.name} WHEN committing or restoring THEN exact events, target bytes and mode`);
}

// ── 7. scan ────────────────────────────────────────────────────────────────
{
  const RU = 'Каждый агент обязан прочитать файл целиком прежде чем менять в нём хоть одну строку текста.';
  const top = `# Top\n${RU}\n`;
  const fenced = '## Fenced\n````md\n```bash\n# no heading\n```\n# still none\n````\n';
  const pad = `## Pad\n${Array.from({ length: 900 }, (_, i) => `w${i}`).join(' ')}\n`;
  const dir = folder({ 'a=b.md': top + fenced + pad, 'docs/b.md': `${RU}\n` });
  const size = Buffer.byteLength;
  const res = guard(['scan', join(dir, 'a=b.md'), join(dir, 'docs/b.md')]);
  check('scan.report', { exit: res.status, out: res.out, tree: readdirSync(dir).sort() }, {
    exit: 0, tree: ['a=b.md', 'docs'], out: [`FILE: a=b.md ${size(top + fenced + pad)} bytes`, `  SECTION L10-11 ${size(pad)} bytes | Pad`,
      `  SECTION L1-2 ${size(top)} bytes | Top`, `  SECTION L3-9 ${size(fenced)} bytes | Fenced`, `FILE: docs/b.md ${size(RU) + 1} bytes`,
      'REPEAT 15 words docs/b.md:1 = a=b.md:2 | Каждый агент обязан прочитать файл целиком прежде чем ...',
      `TOTAL: 2 files ${size(top + fenced + pad + RU) + 1} bytes`, ''].join('\n'),
  }, 'GIVEN nested fences, a Russian repeat and "=" in a name WHEN scanning THEN exact FILE, SECTION, REPEAT, TOTAL, nothing written');

  const line = (n) => `Rule ${n} stands on its own line and says one thing only.\n`;
  const body = Array.from({ length: 100 }, (_, i) => line(i)).join('');
  const rewritten = Array.from({ length: 100 }, (_, i) => `Rule ${i}: one thing.\n`).join('');
  const ctx = snapped({ 'rules.md': body, 'small.md': 'Short.\n' });
  put(ctx, rewritten);
  guard(['commit', '--run-dir', ctx.run, 'rules.md']);
  const id = basename(ctx.run);
  const scan = () => lines(guard(['scan', ctx.target(), ctx.target('small.md')]).out, /^(FILE|TOTAL)/);
  const after = scan();
  appendFileSync(ctx.target(), body.replaceAll('Rule', 'New rule'));
  const later = scan();
  const grown = size(rewritten) + size(body) + 400;
  check('scan.seen', { after, later }, {
    after: [`FILE: rules.md ${size(rewritten)} bytes | run ${id}, 0% new since | SEEN`, `FILE: small.md 7 bytes | run ${id}, 0% new since | SEEN`, 'TOTAL: 0 files 0 bytes | SMALL'],
    later: [`FILE: rules.md ${grown} bytes | run ${id}, ${Math.floor((100 * (size(body) + 400)) / (grown + 1))}% new since`,
      `FILE: small.md 7 bytes | run ${id}, 0% new since | SEEN`, `TOTAL: 1 files ${grown} bytes`],
  }, 'GIVEN a file whose every line the last run rewrote WHEN scanning THEN SEEN, until enough new text arrives; SEEN files leave TOTAL');
  const fresh = folder({ 'one.md': 'Short.\n' });
  check('scan.small', guard(['scan', join(fresh, 'one.md')]).out, 'FILE: one.md 7 bytes\nTOTAL: 1 files 7 bytes | SMALL\n',
    'GIVEN one new tiny file WHEN scanning THEN SMALL');
}

// ── 8. usage and state errors: exit 2, never a silent pass ─────────────────
{
  const ctx = snapped({ 'rules.md': ORIG, 'docs/b.md': ORIG });
  const other = join(ctx.dir, 'other.md');
  writeFileSync(other, 'x\n');
  symlinkSync(ctx.target(), join(ctx.dir, 'link.md'));
  const linked = folder({ 'rules.md': ORIG });
  symlinkSync(ELSEWHERE, join(linked, '.text-optimize'));
  const rootless = snapped({ 'rules.md': ORIG });
  unlinkSync(join(rootless.run, 'root'));
  const bad = snapped({ 'rules.md': ORIG });
  unlinkSync(bad.draft());
  const run = ['--run-dir', ctx.run];
  const ERRORS = {
    'no command': [], 'unknown command': ['status', ...run], 'scan without files': ['scan'], 'target is a symlink': ['snapshot', '--allow-dirty', join(ctx.dir, 'link.md')],
    'run folder is a symlink': ['snapshot', '--allow-dirty', join(linked, 'rules.md')], 'snapshot --run-dir': ['snapshot', '--run-dir', ELSEWHERE, ctx.target()],
    'verify without run': ['verify', ctx.target()], 'verify unknown run': ['verify', '--run-dir', join(BASE, 'nope')], 'verify run without root': ['verify', '--run-dir', rootless.run],
    'verify file outside': ['verify', ...run, GUARD], 'verify file not in run': ['verify', ...run, other], 'verify ../root': ['verify', ...run, '../root'],
    'verify without draft': ['verify', '--run-dir', bad.run], 'verify --accept': ['verify', ...run, '--accept', 'rules.md=0123456789ab'],
    'commit without files': ['commit', ...run], 'accept without file': ['commit', ...run, '--accept', '0123456789ab', 'rules.md'],
    'accept class value': ['commit', ...run, '--accept', 'rules.md=num:22', 'rules.md'], 'accept foreign file': ['commit', ...run, '--accept', 'docs/b.md=0123456789ab', 'rules.md'],
  };
  const codes = (list) => Object.fromEntries(Object.entries(list).map(([k, args]) => [k, guard(args).status]));
  check('errors', codes(ERRORS), Object.fromEntries(Object.keys(ERRORS).map((k) => [k, 2])), 'GIVEN a wrong call WHEN run THEN exit 2');
  unlinkSync(ctx.draft());
  symlinkSync(join(HERE, 'fixture-rules-lossless.md'), ctx.draft());
  check('errors.linked-draft', { exit: guard(['commit', ...run, 'rules.md']).status, target: read(ctx.target()) === ORIG, elsewhere: readdirSync(ELSEWHERE) },
    { exit: 2, target: true, elsewhere: [] }, 'GIVEN a symlinked draft WHEN committing THEN exit 2, target and foreign folder untouched');
}

console.log(`  ${passed} passed, ${failed} failed`);
rmSync(BASE, { recursive: true, force: true });
process.exit(failed === 0 ? 0 : 1);
