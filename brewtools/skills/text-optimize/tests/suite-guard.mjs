#!/usr/bin/env node
// suite-guard.mjs - scripts/text-guard.sh: snapshot, draft-aware gate (one CASES row per check), all-or-nothing commit.
// Fixtures are COPIED into one mkdtemp base; the repo tree is never touched. Exact values, no `if` gates.
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, statSync, realpathSync, symlinkSync,
  chmodSync, appendFileSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const GUARD = join(HERE, '..', 'scripts', 'text-guard.sh');
const FIX_ORIG = join(HERE, 'fixture-rules.md');
const FIX_LOSSY = join(HERE, 'fixture-rules-lossy.md');
const FIX_LOSSLESS = join(HERE, 'fixture-rules-lossless.md');
const ORIG = readFileSync(FIX_ORIG, 'utf8');
const LOSSY = readFileSync(FIX_LOSSY, 'utf8');
const LOSSLESS = readFileSync(FIX_LOSSLESS, 'utf8');
const PIN = 'Keep the deploy checklist short and readable.';

const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'text-guard-')));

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

function guard(args, cwd, extra = {}) {
  const r = spawnSync('bash', [GUARD, ...args], {
    encoding: 'utf8', cwd, timeout: 20000,
    env: { ...process.env, CLAUDE_PROJECT_DIR: cwd, ...extra },
  });
  return { out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), status: r.status };
}

function sha(file) {
  return existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'MISSING';
}

const sha12 = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);

function field(out, key) {
  const line = out.split('\n').find((l) => l.startsWith(`${key}: `));
  return line === undefined ? `NO_FIELD:${key}` : line.slice(key.length + 2);
}

const findings = (out) => out.split('\n').filter((l) => l.startsWith('  - ')).map((l) => l.slice(4)).sort();
const prefixed = (out, re) => out.split('\n').filter((l) => re.test(l));

// Region finding of ORIG: "<class>:<sha12 of lines [from, to)>@L<line of index at>".
function region(cls, from, to, at = from) {
  const lines = ORIG.split('\n');
  return `${cls}:${sha12(`${lines.slice(from, to).join('\n')}\n`)}@L${at + 1}`;
}
const lineOf = (text) => ORIG.split('\n').indexOf(text);

function git(repo, ...args) {
  return spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', timeout: 20000 });
}

/** Fresh git repo: fixture-rules.md at `rules.md` (+ extra copies), tests/x.mjs pinning PIN. */
let repoSeq = 0;
function makeRepo({ commit = true, nested = false, extra = [], body = ORIG } = {}) {
  const repo = join(BASE, `repo-${repoSeq++}`);
  const rel = nested ? 'docs/rules.md' : 'rules.md';
  for (const r of [rel, ...extra]) {
    mkdirSync(join(repo, dirname(r)), { recursive: true });
    writeFileSync(join(repo, r), body);
  }
  mkdirSync(join(repo, 'tests'), { recursive: true });
  writeFileSync(join(repo, 'tests', 'x.mjs'), `export const PIN = '${PIN}';\n`);
  if (commit) {
    git(repo, 'init', '-q');
    git(repo, 'config', 'user.email', 'test@example.com');
    git(repo, 'config', 'user.name', 'test');
    git(repo, 'add', '-A');
    git(repo, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'seed');
  }
  return { repo, rel, abs: join(repo, rel) };
}

/** Repo + snapshot; returns run dir and the draft path of each target. */
function snapped(opts = {}) {
  const ctx = makeRepo(opts);
  const files = [ctx.rel, ...(opts.extra || [])];
  const res = guard(['snapshot', ...files.map((f) => join(ctx.repo, f))], ctx.repo);
  const runDir = field(res.out, 'RUN_DIR');
  return { ...ctx, files, runDir, draft: (r = ctx.rel) => join(runDir, 'draft', r) };
}

// ── 1. snapshot: preconditions, permissions, draft/ + pins/, gitignore ─────
{
  const { repo, rel, abs } = makeRepo();
  const res = guard(['snapshot', abs], repo);
  const runDir = field(res.out, 'RUN_DIR');
  const snap = join(runDir, 'orig', rel);

  check('snapshot.exit', res.status, 0, 'snapshot of a clean tree exits 0');
  check('snapshot.root', field(res.out, 'ROOT'), repo, 'ROOT is the resolved project root');
  check('snapshot.count', field(res.out, 'SNAPSHOT'), '1 files', 'exactly one file snapshotted');
  check('snapshot.rundir', { re: /^\.text-optimize\/\d{8}-\d{6}-[A-Za-z0-9]{6}$/.test(runDir.slice(repo.length + 1)),
    underRepo: runDir.startsWith(`${repo}/`), underClaude: runDir.includes('/.claude/') },
  { re: true, underRepo: true, underClaude: false },
  'default RUN_DIR is <root>/.text-optimize/<YYYYMMDD-HHMMSS>-<6 unique>, outside .claude/ (Write there is denied)');
  check('snapshot.copy-bytes', sha(snap), sha(abs), 'the snapshot is byte-identical to the original');
  check('snapshot.modes', ['', 'orig', 'draft', 'pins'].map((d) => statSync(join(runDir, d)).mode & 0o777),
    [0o700, 0o700, 0o700, 0o700], 'umask 077 makes RUN_DIR, orig/, draft/ and pins/ exactly 0700');
  check('snapshot.mode.file', (statSync(snap).mode & 0o077), 0,
    'the snapshot file grants no group/other bits');
  check('snapshot.pins', { field: field(res.out, 'PINS'), file: readFileSync(join(runDir, 'pins', rel), 'utf8') },
    { field: '1 lines', file: `${PIN}\n` },
    'exactly the target line a tracked tests/x.mjs contains is pinned');
  check('snapshot.no-draft', existsSync(join(runDir, 'draft', rel)), false, 'snapshot creates no draft file');
}

// ── 1b. gitignore: entry appended once, before a missing final newline is fixed ──
const GITIGNORE_ROWS = [
  { name: 'absent', seed: [], want: '.text-optimize/\n' },
  { name: 'no-final-newline', seed: ['node_modules'], want: 'node_modules\n.text-optimize/\n' },
  { name: 'present', seed: ['dist/\n.text-optimize/\n'], want: 'dist/\n.text-optimize/\n' },
];
for (const row of GITIGNORE_ROWS) {
  const { repo, abs } = makeRepo();
  for (const body of row.seed) writeFileSync(join(repo, '.gitignore'), body);
  const first = guard(['snapshot', abs], repo).status;
  const second = guard(['snapshot', '--run-dir', join(BASE, `gi-${row.name}`), abs], repo).status;
  check(`snapshot.gitignore.${row.name}`, { first, second, body: readFileSync(join(repo, '.gitignore'), 'utf8') },
    { first: 0, second: 0, body: row.want }, `${row.name}: .text-optimize/ ends up in .gitignore exactly once`);
}

// ── 2. clean-tree guard ────────────────────────────────────────────────────
{
  const { repo, abs } = makeRepo();
  writeFileSync(abs, `${readFileSync(abs, 'utf8')}\nstray edit\n`);
  const before = sha(abs);
  const res = guard(['snapshot', abs], repo);
  check('dirty.exit', res.status, 3, 'a dirty target refuses the run with exit 3');
  check('dirty.names-path', res.err.includes('rules.md'), true, 'the refusal names the dirty path');
  check('dirty.no-rundir', existsSync(join(repo, '.text-optimize')), false,
    'nothing is written under .text-optimize/ on refusal');
  check('dirty.file-untouched', sha(abs), before, 'the target file is untouched by a refused run');

  const forced = guard(['snapshot', '--allow-dirty', abs], repo);
  check('dirty.allow-dirty.exit', forced.status, 0, '--allow-dirty accepts the same dirty target');
  check('dirty.allow-dirty.copy', sha(join(field(forced.out, 'RUN_DIR'), 'orig', 'rules.md')),
    sha(abs), '--allow-dirty still snapshots byte-identically');
}

// ── 3. no git = no recovery path ───────────────────────────────────────────
{
  const { repo, abs } = makeRepo({ commit: false });
  const res = guard(['snapshot', abs], repo);
  check('nogit.exit', res.status, 3, 'a non-git root refuses the run with exit 3');
  check('nogit.reason', res.err.includes('not a git repository'), true,
    'the refusal names the missing git recovery path');
  const forced = guard(['snapshot', '--allow-dirty', abs], repo);
  check('nogit.allow-dirty', { exit: forced.status, pins: field(forced.out, 'PINS') }, { exit: 0, pins: '0 lines' },
    '--allow-dirty overrides the git precondition; without git nothing is pinned');
  check('nogit.no-gitignore', existsSync(join(repo, '.gitignore')), false,
    'authorized non-git snapshot creates no unrelated ignore file');
}

// ── 4. CASES: each failing row flips exactly one class; tolerant rows exit 0 ──
const nc = lineOf('<!-- nocompress -->');
const bg = lineOf('<!-- BEGIN brewcode:semble -->');
const fence = lineOf('```bash');
const CASES = [
  { name: 'num', mutate: (t) => t.replace('port 8443 only', 'port only'), exit: 1, findings: ['num:8443'] },
  { name: 'num+', mutate: (t) => t.replace('capped at 3.', 'capped at 3. Budget 9000 requests.'),
    exit: 1, findings: ['num+:9000'] },
  { name: 'url', mutate: (t) => t.replace('mode=fast', 'mode=slow'),
    exit: 1, findings: ['url:https://example.com/runbook?mode=fast'] },
  { name: 'code', mutate: (t) => t.replace('make deploy ENV', 'make  deploy ENV'),
    exit: 1, findings: [region('code', fence + 1, fence + 2, fence)] },
  { name: 'inl', mutate: (t) => t.replace('`build/`', '`build`'), exit: 1, findings: ['inl:build/'] },
  { name: 'negcount', mutate: (t) => t.replace('Do not delete the', 'Delete the'),
    exit: 1, findings: ['negcount:4->3'] },
  { name: 'fm', mutate: (t) => t.replace('for the app.', 'for the service.'),
    exit: 1, findings: [region('fm', 0, 4)] },
  { name: 'blk.nocompress', mutate: (t) => t.replace('stays as written', 'stays as typed'),
    exit: 1, findings: [region('blk', nc, nc + 3)] },
  { name: 'blk.owned', mutate: (t) => t.replace('semble owns these lines', 'semble owns this block'),
    exit: 1, findings: [region('blk', bg, bg + 3)] },
  { name: 'pin', mutate: (t) => t.replace('short and readable', 'brief and readable'),
    exit: 1, findings: [`pin:${PIN}`] },
  { name: 'neg', mutate: (t) => t.replace(', !=stable', ''), exit: 1, findings: ['neg:!=stable'] },
  { name: 'path', mutate: (t) => t.replace('See docs/deploy.md for', 'See the deploy doc for'),
    exit: 1, findings: ['path:docs/deploy.md'] },
  { name: 'kw', mutate: (t) => t.replace('REQUIRED before', 'needed before'), exit: 1, findings: ['kw:required'] },
  { name: 'num.date', mutate: (t) => t.replace('Policy added on 2025-03-14.\n', ''), exit: 1,
    findings: ['num:2025-03-14'] },
  { name: 'ok.stale-date-acked', mutate: (t) => t.replace('Policy added on 2025-03-14.\n', ''),
    ack: 'rules.md=num:2025-03-14', exit: 0, findings: [], acked: ['num:2025-03-14'], target: 'draft' },
  { name: 'ok.kw-casefold', mutate: (t) => t.replace('NEVER open', 'never open'), exit: 0, findings: [] },
  { name: 'ok.renumber', exit: 0, findings: [],
    mutate: (t) => t.replace(/^\| (\d) \|/gm, (_, n) => `| ${Number(n) + 5} |`)
      .replace(/^(\d)\. /gm, (_, n) => `${Number(n) + 6}) `) },
  { name: 'ok.lossless', mutate: () => LOSSLESS, exit: 0, findings: [] },
  { name: 'ok.negcount-acked', mutate: (t) => t.replace('Do not delete the', 'Delete the'),
    ack: 'rules.md=negcount:4->3', exit: 0, findings: [], acked: ['negcount:4->3'], target: 'draft' },
  { name: 'ok.heading-warn', mutate: (t) => t.replace('## Steps\n\n', ''),
    exit: 0, findings: [], warn: ['WARN: headings 2->1'] },
];
for (const row of CASES) {
  const ctx = snapped();
  const draft = row.mutate(ORIG);
  writeFileSync(ctx.draft(), draft);
  const args = row.ack
    ? ['commit', '--run-dir', ctx.runDir, '--ack', row.ack, ctx.abs]
    : ['verify', '--run-dir', ctx.runDir, ctx.abs];
  const res = guard(args, ctx.repo);
  const label = { [createHash('sha256').update(ORIG).digest('hex')]: 'orig',
    [createHash('sha256').update(draft).digest('hex')]: 'draft' }[sha(ctx.abs)] || 'other';
  check(`case.${row.name}`, {
    changed: draft !== ORIG, exit: res.status, missing: field(res.out, 'MISSING'), findings: findings(res.out),
    acked: prefixed(res.out, /^ACKED: /).map((l) => l.slice(7)), warn: prefixed(res.out, /^WARN: /), target: label,
  }, {
    changed: true, exit: row.exit, missing: String(row.findings.length), findings: row.findings,
    acked: row.acked || [], warn: row.warn || [], target: row.target || 'orig',
  }, `GIVEN a draft with "${row.name}" changed WHEN gated THEN exactly the expected findings, target ${row.target || 'untouched'}`);
}

// GIVEN a failing draft, WHEN verify runs with --no-restore, THEN the flag is ignored and nothing is written.
{
  const ctx = snapped();
  writeFileSync(ctx.draft(), LOSSY);
  const plain = guard(['verify', '--run-dir', ctx.runDir, ctx.abs], ctx.repo);
  const flagged = guard(['verify', '--no-restore', '--run-dir', ctx.runDir, ctx.abs], ctx.repo);
  check('verify.no-restore', { exit: flagged.status, out: flagged.out, target: sha(ctx.abs), draft: sha(ctx.draft()) },
    { exit: 1, out: plain.out, target: sha(FIX_ORIG), draft: sha(FIX_LOSSY) },
    '--no-restore is accepted, output identical, target and draft untouched');
  check('verify.lossy-findings', findings(plain.out), ['inl:scripts/rollback.sh', 'kw:never', 'neg:!=stable',
    'negcount:4->3', 'num:22', 'path:scripts/rollback.sh'], 'the lossy fixture names every dropped fact');
  check('verify.source', field(plain.out, 'SOURCE'), 'draft', 'verify gates the pending draft, not the target');
}

// ── 5. COMMIT table: all or nothing, never a broken target ─────────────────
const LABELS = {
  [sha(FIX_ORIG)]: 'orig', [sha(FIX_LOSSY)]: 'lossy', [sha(FIX_LOSSLESS)]: 'lossless',
  [createHash('sha256').update(`${ORIG}other writer\n`).digest('hex')]: 'orig+edit',
  [createHash('sha256').update(`${LOSSLESS}other writer\n`).digest('hex')]: 'lossless+edit',
};
const EVENT = /^(COMMIT_REFUSED|NO_GAIN|COMMITTED|FILES_COMMITTED|FILES_REFUSED|RESTORE_REFUSED|RESTORED|CHECKPOINT): /;
function observe(ctx, res) {
  return {
    exit: res.status,
    events: prefixed(`${res.out}\n${res.err}`, EVENT),
    targets: ctx.files.map((f) => LABELS[sha(join(ctx.repo, f))] || 'other'),
    drafts: ctx.files.map((f) => existsSync(ctx.draft(f))),
  };
}
const commit = (ctx) => guard(['commit', '--run-dir', ctx.runDir, ...ctx.files.map((f) => join(ctx.repo, f))], ctx.repo);
const restore = (ctx) => guard(['restore', '--run-dir', ctx.runDir, ctx.abs], ctx.repo);
function committed() {
  const ctx = snapped();
  writeFileSync(ctx.draft(), LOSSLESS);
  commit(ctx);
  return ctx;
}
const COMMIT = [
  { name: 'gate-fail', run: (ctx) => { writeFileSync(ctx.draft(), LOSSY); return commit(ctx); },
    expect: { exit: 1, events: ['COMMIT_REFUSED: rules.md (gate failed)', 'FILES_REFUSED: 1', 'FILES_COMMITTED: 0 (nothing written)'],
      targets: ['orig'], drafts: [true] } },
  { name: 'no-gain', run: (ctx) => { writeFileSync(ctx.draft(), `${ORIG}\n`); return commit(ctx); },
    expect: { exit: 1, events: [`NO_GAIN: rules.md (draft ${Buffer.byteLength(ORIG) + 1} bytes >= original ${Buffer.byteLength(ORIG)})`,
      'FILES_REFUSED: 1', 'FILES_COMMITTED: 0 (nothing written)'], targets: ['orig'], drafts: [true] } },
  { name: 'concurrent', run: (ctx) => {
    writeFileSync(ctx.draft(), LOSSLESS); appendFileSync(ctx.abs, 'other writer\n'); return commit(ctx);
  }, expect: { exit: 1, events: ['COMMIT_REFUSED: rules.md (target changed since snapshot)', 'FILES_REFUSED: 1',
    'FILES_COMMITTED: 0 (nothing written)'], targets: ['orig+edit'], drafts: [true] } },
  { name: 'two-files-one-failing', opts: { extra: ['docs/b.md'] }, run: (ctx) => {
    writeFileSync(ctx.draft(), LOSSLESS); writeFileSync(ctx.draft('docs/b.md'), LOSSY); return commit(ctx);
  }, expect: { exit: 1, events: ['COMMIT_REFUSED: docs/b.md (gate failed)', 'FILES_REFUSED: 1',
    'FILES_COMMITTED: 0 (nothing written)'], targets: ['orig', 'orig'], drafts: [true, true] } },
  { name: 'success', run: (ctx) => { writeFileSync(ctx.draft(), LOSSLESS); return commit(ctx); },
    expect: { exit: 0, events: ['COMMITTED: rules.md', 'FILES_COMMITTED: 1'], targets: ['lossless'], drafts: [false] } },
  { name: 'restore-after-commit', fresh: committed, run: restore,
    expect: { exit: 0, events: ['RESTORED: rules.md'], targets: ['orig'], drafts: [false] } },
  { name: 'restore-after-outside-edit', fresh: committed,
    run: (ctx) => { appendFileSync(ctx.abs, 'other writer\n'); return restore(ctx); },
    expect: { exit: 1, events: ['RESTORE_REFUSED: rules.md (target differs from the commit record)'],
      targets: ['lossless+edit'], drafts: [false] } },
  { name: 'checkpoint-then-restore', fresh: committed, run: (ctx) => {
    appendFileSync(ctx.abs, 'other writer\n');
    const cp = guard(['checkpoint', '--run-dir', ctx.runDir, ctx.abs], ctx.repo);
    const rs = restore(ctx);
    return { status: cp.status + rs.status, out: `${cp.out}\n${rs.out}`, err: `${cp.err}\n${rs.err}` };
  }, expect: { exit: 0, events: ['CHECKPOINT: rules.md', 'RESTORED: rules.md'], targets: ['orig'], drafts: [false] } },
];
for (const row of COMMIT) {
  const ctx = row.fresh ? row.fresh() : snapped(row.opts);
  check(`commit.${row.name}`, observe(ctx, row.run(ctx)), row.expect,
    `GIVEN ${row.name} WHEN committing/restoring THEN exact events, target bytes and draft state`);
}

// ── 4b. table first cells: only a 1..n index or a #/No. column is layout ──
const PORTS = '| Port | Role |\n|---|---|\n| 5432 | postgres primary |\n| 6379 | redis |\n';
const STEPS = '| Step | Do |\n|---|---|\n| 1 | build |\n| 2 | test |\n| 3 | ship |\n';
const NO_COL = '| No. | Do |\n|---|---|\n| 10 | build |\n| 20 | ship |\n';
const INDEX = [
  { name: 'data-first-cell', body: PORTS, draft: PORTS.replace('| 5432 | postgres primary |\n', ''), exit: 1, findings: ['num:5432'] },
  { name: 'index-1..n', body: STEPS, draft: '| Step | Do |\n|---|---|\n| 1 | build |\n| 2 | ship |\n', exit: 0, findings: [] },
  { name: 'no-header', body: NO_COL, draft: '| No. | Do |\n|---|---|\n| 1 | build |\n| 2 | ship |\n', exit: 0, findings: [] },
];
for (const row of INDEX) {
  const ctx = snapped({ body: row.body });
  writeFileSync(ctx.draft(), row.draft);
  const res = guard(['verify', '--run-dir', ctx.runDir, ctx.abs], ctx.repo);
  check(`index.${row.name}`, { exit: res.status, findings: findings(res.out) }, { exit: row.exit, findings: row.findings },
    `GIVEN table ${row.name} WHEN a row is dropped THEN only non-index first-cell numbers are facts`);
}

// ── 4c. acks are per file and must match a finding ────────────────────────
const DATED = (t) => t.replace('Policy added on 2025-03-14.\n', '');
const ACKS = [
  { name: 'other-file-not-cleared', drafts: [DATED, DATED], acks: ['rules.md=num:2025-03-14'],
    expect: { exit: 1, events: ['COMMIT_REFUSED: docs/b.md (gate failed)', 'FILES_REFUSED: 1', 'FILES_COMMITTED: 0 (nothing written)'],
      targets: ['orig', 'orig'] } },
  { name: 'both-acked', drafts: [DATED, DATED], acks: ['rules.md=num:2025-03-14', 'docs/b.md=num:2025-03-14'],
    expect: { exit: 0, events: ['COMMITTED: rules.md', 'COMMITTED: docs/b.md', 'FILES_COMMITTED: 2'], targets: ['other', 'other'] } },
  { name: 'unmatched', drafts: [() => LOSSLESS, () => LOSSLESS], acks: ['rules.md=num:9999'],
    expect: { exit: 1, events: ['COMMIT_REFUSED: rules.md (ack matches no finding: num:9999)', 'FILES_REFUSED: 1',
      'FILES_COMMITTED: 0 (nothing written)'], targets: ['orig', 'orig'] } },
  { name: 'bare', drafts: [DATED, DATED], acks: ['num:2025-03-14'], expect: { exit: 2, events: [], targets: ['orig', 'orig'] } },
  { name: 'unknown-file', drafts: [DATED, DATED], acks: ['other.md=num:2025-03-14'],
    expect: { exit: 2, events: [], targets: ['orig', 'orig'] } },
];
for (const row of ACKS) {
  const ctx = snapped({ extra: ['docs/b.md'] });
  ctx.files.forEach((f, i) => writeFileSync(ctx.draft(f), row.drafts[i](ORIG)));
  const res = guard(['commit', '--run-dir', ctx.runDir, ...row.acks.flatMap((a) => ['--ack', a]),
    ...ctx.files.map((f) => join(ctx.repo, f))], ctx.repo);
  const o = observe(ctx, res);
  check(`ack.${row.name}`, { exit: o.exit, events: o.events, targets: o.targets }, row.expect,
    `GIVEN acks ${row.acks.join(' ')} WHEN committing THEN an ack clears only its own file's matching finding`);
}

// ── 4d. git must hold the pre-state: untracked/ignored targets exit 3 unless --allow-dirty ──
const TRACK = [
  { name: 'ignored', ignore: 'loose.md\n', allow: false, exit: 3 },
  { name: 'untracked', ignore: '', allow: false, exit: 3 },
  { name: 'ignored-allow-dirty', ignore: 'loose.md\n', allow: true, exit: 0 },
];
for (const row of TRACK) {
  const { repo } = makeRepo();
  writeFileSync(join(repo, '.gitignore'), `${row.ignore}.text-optimize/\n`);
  git(repo, 'add', '.gitignore');
  git(repo, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'ignore');
  const loose = join(repo, 'loose.md');
  writeFileSync(loose, ORIG);
  const res = guard(['snapshot', ...(row.allow ? ['--allow-dirty'] : []), loose], repo);
  check(`track.${row.name}`, { exit: res.status, rundir: existsSync(join(repo, '.text-optimize')) },
    { exit: row.exit, rundir: row.exit === 0 }, `GIVEN a ${row.name} target WHEN snapshotting THEN exit ${row.exit}`);
}

// GIVEN two snapshots in the same second WHEN both use the default run dir THEN both succeed in distinct dirs.
{
  const { repo, abs } = makeRepo();
  const a = guard(['snapshot', abs], repo);
  const b = guard(['snapshot', abs], repo);
  check('snapshot.unique', { a: a.status, b: b.status, distinct: field(a.out, 'RUN_DIR') !== field(b.out, 'RUN_DIR') },
    { a: 0, b: 0, distinct: true }, 'back-to-back default snapshots never collide');
}

// GIVEN a committed 0640 target, WHEN inspecting it, THEN mode kept and commit record equals its bytes.
{
  const ctx = makeRepo();
  chmodSync(ctx.abs, 0o640);
  const runDir = field(guard(['snapshot', ctx.abs], ctx.repo).out, 'RUN_DIR');
  writeFileSync(join(runDir, 'draft', ctx.rel), LOSSLESS);
  const res = guard(['commit', '--run-dir', runDir, ctx.abs], ctx.repo);
  check('commit.mode-record', {
    exit: res.status, mode: statSync(ctx.abs).mode & 0o777,
    record: readFileSync(join(runDir, 'commit', `${ctx.rel}.sha256`), 'utf8').trim(),
  }, { exit: 0, mode: 0o640, record: sha(FIX_LOSSLESS) }, 'atomic replace keeps the mode and records the committed sha');
}

// ── 6. symlinks, reuse, NUL ─────────────────────────────────────────────────
{
  const { repo, abs } = makeRepo();
  const link = join(repo, 'linked.md');
  symlinkSync(abs, link);
  check('symlink.target', guard(['snapshot', '--allow-dirty', link], repo).status, 2,
    'target symlink requires explicitly naming real owner');
  check('symlink.target-preserved', sha(abs), sha(FIX_ORIG), 'symlink refusal preserves owner bytes');
  const outside = join(BASE, 'snapshot-owner');
  mkdirSync(outside);
  const snapshotLink = join(repo, 'snapshot-link');
  symlinkSync(outside, snapshotLink);
  check('symlink.snapshot',
    guard(['snapshot', '--run-dir', join(snapshotLink, 'run'), abs], repo).status, 2,
    'snapshot parent symlink is refused');
  check('symlink.no-copy', existsSync(join(outside, 'run')), false,
    'snapshot refusal writes nothing through linked parent');
  const ignoreOwner = join(BASE, 'ignore-owner');
  writeFileSync(ignoreOwner, 'preserved\n');
  symlinkSync(ignoreOwner, join(repo, '.gitignore'));
  check('symlink.ignore', guard(['snapshot', abs], repo).status, 2,
    'snapshot cannot append through symlink ignore file');
  check('symlink.ignore-preserved', readFileSync(ignoreOwner, 'utf8'), 'preserved\n',
    'external ignore owner bytes remain exact');
}
{
  const ctx = snapped();
  symlinkSync(FIX_LOSSLESS, ctx.draft());
  check('symlink.draft', guard(['commit', '--run-dir', ctx.runDir, ctx.abs], ctx.repo).status, 2,
    'a symlinked draft is a state error, never committed');
  check('symlink.draft-target', sha(ctx.abs), sha(FIX_ORIG), 'target untouched after a symlinked draft');
}

// GIVEN an existing snapshot, WHEN reusing its run directory, THEN retain original evidence.
{
  const { repo, rel, abs } = makeRepo();
  const runDir = join(BASE, 'immutable-run');
  check('reuse.first', guard(['snapshot', '--run-dir', runDir, abs], repo).status, 0,
    'first snapshot creates recoverable pre-state');
  writeFileSync(abs, 'replacement draft\n');
  check('reuse.refused', guard(['snapshot', '--allow-dirty', '--run-dir', runDir, abs], repo).status, 2,
    'existing snapshot directory cannot be overwritten');
  check('reuse.original', sha(join(runDir, 'orig', rel)), sha(FIX_ORIG),
    'original pre-state survives snapshot reuse attempt');
}

// GIVEN a target holding a NUL byte, WHEN verifying it without a draft, THEN tokens are still extracted.
{
  const { repo, abs } = makeRepo();
  writeFileSync(abs, 'port 8443 \u0000 NEVER edit docs/a.md !=stable\n');
  const runDir = field(guard(['snapshot', '--allow-dirty', abs], repo).out, 'RUN_DIR');
  writeFileSync(abs, 'port 8443 \u0000 NEVER edit docs/a.md\n');
  const lossy = guard(['verify', '--run-dir', runDir, abs], repo);
  check('nul.loss', { exit: lossy.status, source: field(lossy.out, 'SOURCE'), findings: findings(lossy.out) },
    { exit: 1, source: 'target', findings: ['neg:!=stable'] },
    'exactly the dropped token is reported for a NUL-bearing target');
  writeFileSync(abs, '8443 \u0000 NEVER docs/a.md !=stable\n');
  const kept = guard(['verify', '--run-dir', runDir, abs], repo);
  check('nul.pass', { exit: kept.status, missing: field(kept.out, 'MISSING') }, { exit: 0, missing: '0' },
    'a lossless rewrite of a NUL-bearing file passes');
}

// ── 7. nested path, explicit --run-dir, status, checkpoint+restore ─────────
{
  const { repo, rel, abs } = makeRepo({ nested: true });
  const runDir = join(BASE, 'explicit-run');
  const snapRes = guard(['snapshot', '--run-dir', runDir, abs], repo);
  check('nested.rundir', field(snapRes.out, 'RUN_DIR'), runDir, '--run-dir is honoured verbatim');
  check('nested.copy', [sha(join(runDir, 'orig', rel)), statSync(join(runDir, 'draft', 'docs')).isDirectory()],
    [sha(FIX_ORIG), true], 'a nested target is snapshotted at its relative path with its draft subdir');

  const st = guard(['status', '--run-dir', runDir], repo);
  check('status', { exit: st.status, count: field(st.out, 'SNAPSHOT'),
    listing: st.out.split('\n').filter((l) => l.startsWith('  ')).map((l) => l.trim()) },
  { exit: 0, count: '1 files', listing: [rel] }, 'status lists exactly the snapshotted relative path');

  writeFileSync(abs, 'obliterated\n');
  check('restore.unowned', restore({ runDir, abs, repo }).status, 1, 'unrecorded outside bytes refuse restore');
  check('restore.checkpoint', guard(['checkpoint', '--run-dir', runDir, abs], repo).status, 0,
    'checkpoint records the current bytes as owned');
  const rs = guard(['restore', '--run-dir', runDir, abs], repo);
  check('restore', { exit: rs.status, report: field(rs.out, 'RESTORED'), bytes: sha(abs) },
    { exit: 0, report: rel, bytes: sha(FIX_ORIG) }, 'restore after checkpoint is byte-identical to the original');
}

// ── 8. usage / state errors ────────────────────────────────────────────────
{
  const { repo, abs } = makeRepo();
  const runDir = field(guard(['snapshot', abs], repo).out, 'RUN_DIR');
  const other = join(repo, 'other.md');
  writeFileSync(other, 'x\n');
  const rc = (args) => guard(args, repo).status;
  check('errors', {
    verifyNoRunDir: rc(['verify', abs]),
    verifyNoSnapshot: rc(['verify', '--run-dir', join(BASE, 'nope'), abs]),
    unknownCmd: rc(['frobnicate']),
    noArgs: rc([]),
    outsideRoot: rc(['snapshot', FIX_ORIG]),
    unsnapshotted: rc(['verify', '--run-dir', runDir, other]),
    commitNoDraft: rc(['commit', '--run-dir', runDir, abs]),
    ackCode: rc(['commit', '--run-dir', runDir, '--ack', 'rules.md=code:abc', abs]),
    ackOnVerify: rc(['verify', '--run-dir', runDir, '--ack', 'rules.md=num:1', abs]),
  }, {
    verifyNoRunDir: 2, verifyNoSnapshot: 2, unknownCmd: 2, noArgs: 2, outsideRoot: 2,
    unsnapshotted: 2, commitNoDraft: 2, ackCode: 2, ackOnVerify: 2,
  }, 'every usage/state error exits 2, never a silent pass');
  check('errors.target-untouched', sha(abs), sha(FIX_ORIG), 'refused commands never write the target');
}

// ── report ─────────────────────────────────────────────────────────────────
console.log('suite-guard.mjs (snapshot, draft-aware gate, all-or-nothing commit)');
for (const line of results) console.log(line);
console.log(`  ${passed} passed, ${failed} failed`);
rmSync(BASE, { recursive: true, force: true });
process.exit(failed === 0 ? 0 : 1);
