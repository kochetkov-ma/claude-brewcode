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
import { LINE as FRESH_LINE } from '../../../../brewcode/skills/freshness-setup/scripts/freshness.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const GUARD = join(HERE, '..', 'scripts', 'text-guard.sh');
const fixture = (name) => readFileSync(join(HERE, name), 'utf8');
const ORIG = fixture('fixture-rules.md');
const LOSSY = fixture('fixture-rules-lossy.md');
const LOSSLESS = fixture('fixture-rules-lossless.md');
const PIN = 'Keep the deploy checklist short and readable.';

const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'text-guard-')));
process.on('exit', () => rmSync(BASE, { recursive: true, force: true }));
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

// Hang guard only: no check depends on how long a child takes. A kill is no verdict, so it ends the suite.
const HANG_MS = 600000;
function call(command, args, options) {
  const r = spawnSync(command, args, { encoding: 'utf8', timeout: HANG_MS, killSignal: 'SIGKILL', ...options });
  if (r.error?.code === 'ETIMEDOUT') throw new Error(`killed by the hang guard, no verdict: ${command} ${args.join(' ')}`);
  return r;
}
function guard(args, cwd = ELSEWHERE, env = {}) {
  const r = call('bash', [GUARD, ...args], { cwd, env: { ...process.env, CLAUDE_PROJECT_DIR: ELSEWHERE, ...env } });
  return { out: r.stdout, err: r.stderr, status: r.status };
}
const git = (repo, ...args) => call('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args]).stdout;
const sha12 = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
const read = (file) => readFileSync(file, 'utf8');
const lines = (out, re) => out.split('\n').filter((l) => re.test(l));
const field = (out, key) => lines(out, new RegExp(`^${key}: `)).map((l) => l.slice(key.length + 2)).join('\n');
const findings = (out) => lines(out, /^ {2}- /).map((l) => l.slice(4)).sort();
const mode = (file) => statSync(file).mode & 0o777;
/** Path of REL inside orig/, draft/, pins/, diff/ and commit/. */
const kept = (rel) => `/${rel}`.replaceAll('/.claude/', '/_claude/').replace(/\/([^/]*)$/, '/_$1').slice(1);
const tree = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => join(e.parentPath ?? e.path, e.name).slice(dir.length + 1)).sort();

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
  return { dir, run, files: Object.keys(files), target: (f = 'rules.md') => join(dir, f), draft: (f = 'rules.md') => join(run, 'draft', kept(f)) };
}

// ── 1. snapshot: contents, privacy, and a Git status that stays clean ───────
{
  const dir = repo();
  const names = ['rules.md', 'docs/b.md', '.claude/rules/r.md', 'CLAUDE.md', 'AGENTS.md'];
  write(dir, Object.fromEntries(names.slice(2).map((f) => [f, ORIG])));
  const res = guard(['snapshot', '--allow-dirty', ...names.map((f) => join(dir, f)), join(dir, 'rules.md')]);
  const run = field(res.out, 'RUN_DIR');
  const copies = ['_AGENTS.md', '_CLAUDE.md', '_claude/rules/_r.md', '_rules.md', 'docs/_b.md'];
  check('snapshot', {
    exit: res.status, root: [field(res.out, 'ROOT'), read(join(run, 'root'))], files: lines(res.out, /^(SNAPSHOT|FILE|DRAFT)/),
    run: run.slice(dir.length).replace(/\d{8}-\d{6}-[A-Za-z0-9]{6}$/, 'ID'), pins: [field(res.out, 'PINS'), read(join(run, 'pins/_rules.md'))],
    tree: tree(run), same: copies.map((f) => ['orig', 'draft'].every((d) => read(join(run, d, f)) === ORIG)),
    modes: ['', 'orig', 'draft', 'pins', 'draft/docs', 'orig/_rules.md', 'draft/_rules.md'].map((f) => mode(join(run, f))),
  }, {
    exit: 0, root: [dir, `${[dir, ...names].join('\n')}\n`], files: ['SNAPSHOT: 5 files', ...names.flatMap((f) => [`FILE: ${f}`, `DRAFT: ${join(run, 'draft', kept(f))}`])],
    run: '/.text-optimize/ID', pins: ['5 lines', `${PIN}\n`],
    tree: [...['draft', 'orig', 'pins'].flatMap((d) => copies.map((f) => `${d}/${f}`)), 'root'], same: copies.map(() => true),
    modes: [0o700, 0o700, 0o700, 0o700, 0o700, 0o600, 0o600],
  }, 'GIVEN targets that Claude Code loads by name WHEN snapshotting from a foreign cwd THEN private copies whose names it does not load, one DRAFT path each');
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
  const before = readdirSync(dir).sort();
  const codes = [1, 2].map(() => guard(['snapshot', join(dir, 'rules.md')]).status);
  check(`status.${row.name}`, { codes, status: git(dir, 'status', '--porcelain', '-uall'), tree: readdirSync(dir).sort(), runs: readdirSync(join(dir, '.text-optimize')).length },
    { codes: [0, 0], status: '', tree: ['.text-optimize', ...before].sort(), runs: 3 },
    `GIVEN ${row.name} WHEN snapshotting twice THEN git status stays empty and only .text-optimize/ is new`);
}

// ── 2. preconditions: Git must hold the pre-state unless --allow-dirty ─────
// A read-only file is writable for root, so in a root container that row expects no refusal.
const ROOT_USER = process.getuid() === 0;
const PRE = [
  { name: 'dirty', make: () => { const d = repo(); appendFileSync(join(d, 'rules.md'), 'stray\n'); return d; }, says: ' M rules.md' },
  { name: 'untracked', make: () => write(repo(), { 'loose.md': ORIG }), file: 'loose.md', says: 'untracked or ignored' },
  { name: 'ignored', make: () => write(repo(), { 'loose.md': ORIG, '.gitignore': 'loose.md\n' }), file: 'loose.md', says: 'untracked or ignored' },
  { name: 'no-git', make: () => folder({ 'rules.md': ORIG }), says: 'not a git repository' },
  { name: 'read-only', make: () => { const d = repo(); chmodSync(join(d, 'rules.md'), 0o444); return d; }, says: 'target not writable', codes: ROOT_USER ? [0, 0] : [2, 2] },
];
for (const { name, make, file = 'rules.md', says, codes = [3, 0] } of PRE) {
  const dir = make();
  const refused = guard(['snapshot', join(dir, file)]);
  const before = existsSync(join(dir, '.text-optimize'));
  const forced = guard(['snapshot', '--allow-dirty', join(dir, file)]);
  check(`pre.${name}`, { codes: [refused.status, forced.status], says: refused.err.includes(says), before },
    { codes, says: codes[0] > 0, before: codes[0] === 0 }, `GIVEN a ${name} target WHEN snapshotting without and with --allow-dirty THEN exit ${codes}, a refusal writes nothing`);
}

// ── 3. root: from the targets, never from cwd or CLAUDE_PROJECT_DIR ────────
{
  const plain = folder({ 'x/one.md': ORIG, 'x/deep/two.md': ORIG });
  const pair = join(BASE, `d${seq++}`);
  for (const r of ['p', 'q']) cpSync(TEMPLATE, join(pair, r), { recursive: true });
  const wt = join(BASE, `d${seq++}`, 'repo/.claude/worktrees/w1');
  cpSync(TEMPLATE, wt, { recursive: true });
  write(wt, { '.claude/rules/r.md': ORIG });
  const home = folder({ '.claude/rules/r.md': ORIG, '.claude/agents/a.md': ORIG, 'work/rules/r.md': ORIG });
  const own = join(BASE, `d${seq++}`, '.claude');
  cpSync(TEMPLATE, own, { recursive: true });
  const ROOTS = [
    { name: 'claude-rules-without-git', args: ['--allow-dirty', join(home, '.claude/rules/r.md')], exit: 0, root: home },
    { name: 'repo-named-claude', args: [join(own, 'rules.md')], exit: 0, root: dirname(own) },
    { name: 'profile-folder', env: { CLAUDE_CONFIG_DIR: join(home, 'work') }, args: ['--allow-dirty', join(home, 'work/rules/r.md')], exit: 0, root: home },
    { name: 'worktree-session', cwd: wt, args: ['rules.md'], exit: 0, root: wt },
    { name: 'worktree-own-rules', cwd: wt, args: ['--allow-dirty', '.claude/rules/r.md'], exit: 0, root: wt },
    { name: 'common-folder', args: ['--allow-dirty', join(plain, 'x/deep/two.md'), join(plain, 'x/one.md')], exit: 0, root: join(plain, 'x') },
    { name: 'two-clean-repos', args: [join(pair, 'p/rules.md'), join(pair, 'q/rules.md')], exit: 0, root: pair },
    { name: 'relative-path', cwd: join(pair, 'p/docs'), args: ['../rules.md'], exit: 0, root: join(pair, 'p') },
  ];
  for (const row of ROOTS) {
    const res = guard(['snapshot', ...row.args], row.cwd, row.env);
    check(`root.${row.name}`, { exit: res.status, root: field(res.out, 'ROOT'), run: dirname(field(res.out, 'RUN_DIR')) }, { exit: row.exit, root: row.root, run: join(row.root, '.text-optimize') },
      `GIVEN ${row.name} WHEN snapshotting THEN ROOT is the Git toplevel or deepest common folder, never where Claude Code loads rules`);
  }
  const q = write(join(pair, 'q'), { 'own.md': 'This sentence is pinned in q alone.\n', 'tests/y.mjs': "x('This sentence is pinned in q alone.');\n" });
  git(q, 'add', '-A');
  git(q, 'commit', '-q', '-m', 'own pin');
  const both = guard(['snapshot', join(pair, 'p/rules.md'), join(q, 'own.md')]).out;
  check('pins.two-repos', ['p/_rules.md', 'q/_own.md'].map((f) => read(join(field(both, 'RUN_DIR'), 'pins', f))), [`${PIN}\n`, 'This sentence is pinned in q alone.\n'],
    'GIVEN targets in two repositories that pin a line each WHEN snapshotting THEN both pins are found');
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
// The words by which memory-sync-setup finds its line, from its own sources; AGENTS.md gets the second form.
const SYNC = (rel) => read(join(HERE, '../../../../brewdoc/skills/memory-sync-setup', rel));
const LINE = /^LINE='(.*)'$/m.exec(SYNC('scripts/generate.sh'))[1];
const LINE_AGENTS = LINE.slice(0, -1) + /^LINE_AGENTS="\$\{LINE%\.\}(.*)"$/m.exec(SYNC('scripts/generate.sh'))[1];
// The project form of the line of freshness-setup, and the global one.
const [FRESH, FRESH_GLOBAL] = ['`.claude/freshness.md`', 'the project\'s `.claude/freshness.md`, else `~/.claude/freshness.md`,'].map(FRESH_LINE);
const TABLES = {
  'ports.md': '| Port | Role |\n|---|---|\n| 5432 | postgres primary |\n| 6379 | redis |\n',
  'steps.md': '| Step | Do |\n|---|---|\n| 1 | build |\n| 2 | test |\n| 3 | ship |\n',
  'nocol.md': '| No. | Do |\n|---|---|\n| 10 | build |\n| 20 | ship |\n',
  'nul.md': 'port 8443 \u0000 NEVER edit docs/a.md !=stable\n',
  'ru.md': 'Не трогай базу. Это «нельзя». НИКОГДА не\u00a0пушь без спроса. Don\u2019t rush.\n',
  'nested.md': '- step\n\n      ```sh\n      rm -r tmp\n      ```\n\n> ```sh\n> curl -X PUT x\n> ```\n\n```text\n> ```\nkept\n```\n',
  'units.md': 'Stop at 5% load, wait 30s.\n',
  'inline.md': '```x``` is the marker.\n\nSome text that can be cut.\n',
  'glue.md': '## Ports in use\n- Run the tests. They live in src.\n- Go\n- Dump first. Always.\n\n  - nested item\n\nProse ends here. A tail.\nSecond prose line with much\ntext.\n\nguide.md is here.\ndocs/guide.md is here.\n\n| a | b |\r\n|---|---|\r\n| x | y |\r\n\n| c |\n|---|\n| z |\n\nLast line. A tail.\n',
  'owned.md': `Some text.\n${LINE}\n${LINE_AGENTS}\r\n${FRESH}\n${FRESH_GLOBAL}\n`,
};
const CASES = [
  { name: 'num', edit: ['port 8443 only', 'port only'], findings: ['num:8443'] },
  { name: 'num+', edit: ['capped at 3.', 'capped at 3. Budget 9000.'], findings: ['num+:9000'] },
  { name: 'num.unit', edit: ['30 seconds. Retries capped at 3.', '30 seconds. Retries capped at 3ms.'], findings: ['num+:3ms', 'num:3'] },
  { name: 'num.percent', file: 'units.md', edit: ['5%', '5'], findings: ['num+:5', 'num:5%'] },
  { name: 'num.date', edit: ['Policy added on 2025-03-14.\n', ''], findings: ['num:2025-03-14'] },
  { name: 'url', edit: ['mode=fast', 'mode=slow'], findings: ['url:https://example.com/runbook?mode=fast'] },
  { name: 'url.longer', edit: ['mode=fast', 'mode=faster'], findings: ['url:https://example.com/runbook?mode=fast'] },
  { name: 'inl', edit: ['`build/`', '`build`'], findings: ['inl:build/'] },
  { name: 'path', edit: ['See docs/deploy.md for', 'See the deploy doc for'], findings: ['path:docs/deploy.md'] },
  { name: 'path.longer', edit: ['docs/deploy.md', 'docs/deploy.mdx'], findings: ['path:docs/deploy.md'] },
  { name: 'kw', edit: ['REQUIRED before', 'needed before'], findings: ['kw:required'] },
  { name: 'neg', edit: [', !=stable', ''], findings: ['neg:!=stable'] },
  { name: 'negcount', edit: ['Do not delete the', 'Delete the'], findings: ['negcount:4->3'] },
  { name: 'negcount.ru', file: 'ru.md', edit: ['Не трогай', 'Трогай'], findings: ['negcount:6->5'] },
  { name: 'negcount.ru-quoted', file: 'ru.md', edit: ['«нельзя»', '«можно»'], findings: ['negcount:6->5'] },
  { name: 'negcount.ru-nbsp', file: 'ru.md', edit: ['не\u00a0пушь', 'пушь'], findings: ['negcount:6->5'] },
  { name: 'negcount.curly', file: 'ru.md', edit: ['Don\u2019t rush', 'Rush'], findings: ['negcount:6->5'] },
  { name: 'code.in-list', file: 'nested.md', edit: ['rm -r tmp', 'rm -r .'], accept: false,
    findings: [`code+:${sha12('      rm -r .\n')}@L3`, `code:${sha12('      rm -r tmp\n')}@L3`] },
  { name: 'code.in-quote', file: 'nested.md', edit: ['PUT', 'GET'], accept: false,
    findings: [`code+:${sha12('> curl -X GET x\n')}@L7`, `code:${sha12('> curl -X PUT x\n')}@L7`] },
  { name: 'code.holds-quoted-fence', file: 'nested.md', edit: ['kept', 'lost'], accept: false,
    findings: [`code+:${sha12('> ```\nlost\n')}@L11`, `code:${sha12('> ```\nkept\n')}@L11`] },
  { name: 'ok.inline-backticks', file: 'inline.md', edit: ['Some text that can be cut.\n', ''] },
  { name: 'code.gone', edit: ['```bash\nmake deploy ENV=prod\n```\n', ''], findings: [GONE] },
  { name: 'code.altered', edit: ['make deploy ENV', 'make  deploy ENV'], accept: false,
    findings: [`code+:${sha12('make  deploy ENV=prod\n')}@L${fence + 1}`, GONE] },
  { name: 'fm', edit: ['for the app.', 'for the service.'], accept: false, findings: [region('fm', 0, 4)] },
  { name: 'blk.nocompress', edit: ['stays as written', 'stays as typed'], accept: false, findings: [region('blk', nc, nc + 3)] },
  { name: 'blk.owned', edit: ['owns these lines', 'owns this block'], accept: false, findings: [region('blk', bg, bg + 3)] },
  { name: 'pin', edit: ['short and readable', 'brief and readable'], accept: false, findings: [`pin:${PIN}`] },
  { name: 'pin.owned-line-bullet', file: 'owned.md', edit: ['\nAfter', '\n- After'], accept: false, findings: [`pin:${LINE}`] },
  { name: 'pin.owned-line-agents', file: 'owned.md', edit: [`${LINE_AGENTS}\r\n`, ''], accept: false, findings: [`pin:${LINE_AGENTS}`] },
  { name: 'pin.owned-line-freshness', file: 'owned.md', edit: ['an agent, skill,', 'a skill,'], accept: false, findings: [`pin:${FRESH}`] },
  { name: 'pin.owned-line-freshness-global', file: 'owned.md', edit: ['`, else', '`, or'], accept: false, findings: [`pin:${FRESH_GLOBAL}`] },
  { name: 'join.item', file: 'glue.md', edit: [' They live in src.\n', ''], findings: ['join:L2'] },
  { name: 'join.blank-kept', file: 'glue.md', edit: ['They live in src.\n', ''], findings: ['join:L2'] },
  { name: 'join.nested', file: 'glue.md', edit: [' Always.\n\n', ''], findings: ['join:L4', 'kw:always'] },
  { name: 'join.prose', file: 'glue.md', edit: ['here. A tail.\n', 'here.'], findings: ['join:L8'] },
  { name: 'join.end-of-file', file: 'glue.md', edit: ['Last line. A tail.\n', 'Last line.'], findings: ['join:end of file'] },
  { name: 'ok.wanted-merges', file: 'glue.md', edit: [/^[\s\S]*$/, () => '### Ports in use\n- Run the tests.\n- Go\n  - Dump first. Always.\n\n- nested item\n\nProse ends here. Second prose line in context.\n\nguide.md is here.\ndocs/guide.md is here.\n\n| a | b | c |\r\n|---|---|---|\r\n| x | y | z |\r\n\nLast line.\n'],
    warn: ['WARN: table rows 6->3'] },
  { name: 'index.data-cell', file: 'ports.md', edit: ['| 5432 | postgres primary |\n', ''], findings: ['num:5432'], warn: ['WARN: table rows 4->3'] },
  { name: 'ok.index-1..n', file: 'steps.md', edit: ['| 2 | test |\n| 3 |', '| 2 |'], warn: ['WARN: table rows 5->4'] },
  { name: 'ok.index-no-column', file: 'nocol.md', edit: ['| 10 | build |\n| 20 |', '| 1 | build |\n| 2 |'] },
  { name: 'nul', file: 'nul.md', edit: [' !=stable', ''], findings: ['neg:!=stable'] },
  { name: 'ok.word-slash-word', edit: ['and/or canary; the site is built from apps/web', 'or canary'] },
  { name: 'ok.stands-without-backticks', edit: ['`myapp:2.4.1`', 'myapp:2.4.1'] },
  { name: 'ok.kw-casefold', edit: ['NEVER open', 'never open'] },
  { name: 'ok.renumber', edit: [/^(\| |)(\d)( \||\.) /gm, (_, a, n, z) => `${a}${Number(n) + 5}${z} `] },
  { name: 'ok.heading-warn', edit: ['## Steps\n\n', ''], warn: ['WARN: headings 2->1'] },
  { name: 'ok.lossless', edit: [ORIG, () => LOSSLESS], warn: ['WARN: table rows 6->0'] },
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
    writeFileSync(join(run, 'draft', kept(file)), draft);
    const { out, status } = guard(['verify', '--run-dir', run, file]);
    const [a, b] = [all[file], draft].map((t) => Buffer.byteLength(t));
    check(`gate.${name}`, {
      changed: draft !== all[file], exit: status, size: field(out, 'SIZE'), missing: field(out, 'MISSING'), findings: findings(out),
      accept: field(out, 'ACCEPT').replace(/=[0-9a-f]{12}$/, '=HEX'), warn: lines(out, /^WARN/), gate: field(out, 'GATE'),
      paths: [field(out, 'DRAFT'), field(out, 'DIFF').replace(/ \(\d+ bytes\)$/, '')],
      removed: lines(read(join(run, 'diff', `${kept(file)}.diff`)), /^-(?!--)/).length > 0, target: read(join(dir, file)) === all[file],
    }, {
      changed: true, exit: want.length ? 1 : 0, size: `${a} -> ${b} bytes (${b > a ? '+' : '-'}${Math.floor((Math.abs(a - b) * 100) / a)}%)`,
      missing: String(want.length), findings: want, accept: want.length && accept ? `${file}=HEX` : '', warn,
      gate: want.length ? 'FAIL' : 'PASS', paths: [join(run, 'draft', kept(file)), join(run, 'diff', `${kept(file)}.diff`)], removed: true, target: true,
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
const TOKENS = { 'rules.md': '# A\nRollback: `scripts/x.sh`.\n', 'docs/b.md': '# B\nSee `scripts/x.sh`.\n' };
const COMMIT = [
  { name: 'success', run: (c) => { put(c, LOSSLESS); return commit(c); }, exit: 0, events: ['COMMITTED: rules.md', 'FILES_COMMITTED: 1'], targets: ['lossless'] },
  { name: 'gate-fail', run: (c) => { put(c, LOSSY); return commit(c); },
    exit: 1, events: ['COMMIT_REFUSED: rules.md (gate failed)', 'FILES_REFUSED: 1', NOTHING], targets: ['orig'] },
  { name: 'untouched-draft', run: (c) => commit(c),
    exit: 1, events: ['NO_GAIN: rules.md (draft unchanged)', 'FILES_REFUSED: 1', NOTHING], targets: ['orig'] },
  { name: 'two-percent-longer', run: (c) => { put(c, ORIG.replace('is written', 'x').replace('capped at', 'are capped at')); return commit(c); },
    exit: 0, events: ['COMMITTED: rules.md', 'FILES_COMMITTED: 1'], targets: ['other'] },
  { name: 'far-longer', run: (c) => { put(c, `${ORIG}${'Spelled out. '.repeat(9)}\n`); return commit(c); },
    exit: 1, events: [`NO_GAIN: rules.md (${Buffer.byteLength(ORIG)} -> ${Buffer.byteLength(ORIG) + 118} bytes, over +2%)`, 'FILES_REFUSED: 1', NOTHING], targets: ['orig'] },
  { name: 'token-left-over', files: TOKENS, run: (c) => { put(c, '# A\n'); put(c, '# B\n', 'docs/b.md'); const t = verify(c); return guard(['commit', '--run-dir', c.run, '--accept', t.find((a) => a.startsWith('rules.md')), 'rules.md']); },
    exit: 0, events: ['COMMITTED: rules.md', 'FILES_COMMITTED: 1'], targets: ['other', 'other'] },
  { name: 'dash-name', files: { '-dash.md': ORIG }, target: '-dash.md', run: (c) => { put(c, LOSSLESS, '-dash.md'); return commit(c); },
    exit: 0, events: ['COMMITTED: -dash.md', 'FILES_COMMITTED: 1'], targets: ['lossless'] },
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
  chmodSync(ctx.target(row.target), 0o640);
  const res = row.run(ctx);
  check(`commit.${row.name}`, { exit: res.status, events: lines(res.out + res.err, /^(ACCEPTED|COMMIT|NO_GAIN|FILES_|REST)/),
    targets: ctx.files.map((f) => LABEL[read(ctx.target(f))] || 'other'), mode: mode(ctx.target(row.target)) },
  { exit: row.exit, events: row.events, targets: row.targets, mode: 0o640 }, `GIVEN ${row.name} WHEN committing or restoring THEN exact events, target bytes and mode`);
}

// A commit killed at its worst moments leaves nothing beside the target and can be repeated.
for (const [tool, match] of [['mv', '*b.md'], ['rm', '*draft/docs/_b.md']]) {
  const ctx = snapped(TWO);
  put(ctx, LOSSLESS); put(ctx, LOSSLESS, 'docs/b.md');
  const shim = folder({ [tool]: `#!/bin/bash\ncase "$*" in ${match}) kill -TERM $PPID; sleep 0.2; exit 1 ;; esac\nexec /bin/${tool} "$@"\n` });
  chmodSync(join(shim, tool), 0o755);
  const args = ['commit', '--run-dir', ctx.run, 'rules.md', 'docs/b.md'];
  const killed = guard(args, ELSEWHERE, { PATH: `${shim}:${process.env.PATH}` });
  const beside = tree(join(ctx.dir, 'docs'));
  const again = guard(args);
  check(`killed.${tool}`, { killed: killed.status, beside, exit: again.status, events: lines(again.out, /^(COMMIT|FILES)/), targets: ctx.files.map((f) => LABEL[read(ctx.target(f))]), drafts: tree(join(ctx.run, 'draft')) },
    { killed: null, beside: ['b.md'], exit: 0, events: ['COMMITTED: rules.md', 'COMMITTED: docs/b.md', 'FILES_COMMITTED: 2'], targets: ['lossless', 'lossless'], drafts: [] },
    `GIVEN a commit killed at its ${tool} WHEN repeated THEN no temp file is left and both files count as committed`);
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
  const states = {
    unfinished: (c) => put(c, LOSSLESS),
    undone: (c) => { put(c, LOSSLESS); commit(c); restore(c); },
    'untouched draft': () => {},
    'edited after an unfinished run': (c) => { put(c, LOSSLESS); appendFileSync(c.target(), `${'x'.repeat(Buffer.byteLength(ORIG) - 1)}\n`); },
  };
  check('scan.states', Object.fromEntries(Object.entries(states).map(([name, act]) => {
    const c = snapped({ 'rules.md': ORIG }); act(c);
    return [name, lines(guard(['scan', c.target()]).out, /^FILE/)[0].replace(/^FILE: rules.md \d+ bytes/, '').replace(c.run, 'RUN_DIR').replace(basename(c.run), 'ID')];
  })), { unfinished: ' | unfinished RUN_DIR', undone: ' | run ID, undone', 'untouched draft': ' | run ID, 0% new since | SEEN', 'edited after an unfinished run': ' | run ID, 49% new since' },
  'GIVEN a run that was not committed or was undone WHEN scanning THEN the file is not called processed');

  const old = folder({ '.claude/rules/r.md': ORIG, '.text-optimize/20260101-000000-aaaaaa/orig/.claude/rules/r.md': ORIG });
  check('scan.old-run', lines(guard(['scan', join(old, '.claude/rules/r.md')]).out, /^FILE/), [`FILE: .claude/rules/r.md ${size(ORIG)} bytes | run 20260101-000000-aaaaaa, 0% new since | SEEN`],
    'GIVEN a run folder of 6.16 with real names WHEN scanning THEN it is still found');

  const linked = folder({ 'a.md': '# A\n> Draft; `docs/main.md` wins on any difference.\nSee c.md.\n', 'docs/main.md': '# Main\n', 'c.md': 'Этот файл заменён на main.md.\nold-main.md is replaced.\n' });
  check('scan.link', lines(guard(['scan', ...['a.md', 'docs/main.md', 'c.md'].map((f) => join(linked, f))]).out, /^LINK/),
    ['LINK a.md:2 -> docs/main.md | > Draft; `docs/main.md` wins on any difference.', 'LINK c.md:1 -> docs/main.md | Этот файл заменён на main.md.'],
    'GIVEN banners that name another target as the valid one WHEN scanning THEN one LINK row each, none for a plain mention');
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
process.exit(failed === 0 ? 0 : 1);
