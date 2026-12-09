#!/usr/bin/env node
// Emitted scripts/verify.sh (source references/verify.sh): quick-level selection, per-file checks, bounds, last-sync state.
// VERIFY_SH=<path> runs another copy (pre-fix falsification); every case = own mkdtemp git repo.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync, utimesSync } from 'node:fs';
import { join, dirname, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const VERIFY = process.env.VERIFY_SH || join(HERE, '..', 'references', 'verify.sh');
const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'memory-sync-verify-')));
const ENV = { ...process.env, TMPDIR: BASE, TZ: 'UTC' };
const TODAY = new Date().toISOString().slice(0, 10);

let passed = 0, failed = 0, n = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { passed++; console.log(`  ok   ${name}`); return; }
  failed++;
  console.log(`  FAIL ${name}\n       expected ${JSON.stringify(expected)}\n       actual   ${JSON.stringify(actual)}`);
}

const write = (p, body) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body); };
const place = (p, body) => (body === null ? rmSync(p) : write(p, body));
const git = (root, ...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
const v = (root, args, env = {}, input) => {
  const r = spawnSync('bash', [VERIFY, ...args], { cwd: root, encoding: 'utf8', env: { ...ENV, ...env }, input });
  return { code: r.status, out: r.stdout.trim(), lines: `${r.stdout}${r.stderr}`.split('\n').filter(Boolean) };
};
// RUN from stdout only, rc 0, absolute and existing; anything else -> a sentinel INSIDE BASE (a captured error once
// became a relative dir and wrote batches.tsv under the repo root).
const runDir = r => (r.code === 0 && isAbsolute(r.out) && existsSync(r.out) ? r.out : join(BASE, `NO-RUN-${n}`));

// Fresh committed repo + RUN dir with batches.tsv; returns { root, run }.
function fixture(files, batches) {
  const root = join(BASE, `repo-${++n}`);
  mkdirSync(root, { recursive: true });
  git(root, 'init', '-q');
  git(root, 'config', 'user.email', 't@t'); git(root, 'config', 'user.name', 't');
  Object.entries(files).forEach(([p, body]) => write(join(root, p), body));
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'init');
  const run = runDir(v(root, ['init']));
  write(join(run, 'batches.tsv'), batches.map(b => b.join('\t')).join('\n') + '\n');
  return { root, run };
}

// ── 1. quick-level batch selection ────────────────────────────────────────────
const SEL_FILES = {
  'CLAUDE.md': '# Root\nbuild: make all\n',
  '.claude/rules/a.md': '# A\nuses FOO_ENV\n',
  '.claude/rules/b.md': '# B\nsee `src/app.ts`\n',
  '.claude/rules/c.md': '# C\nplain\nthree\n',
  'mem/store/MEMORY.md': '- [[x]]\n',
  'mem/store/x.md': 'x fact\n',
  'src/app.ts': 'x\n',
};
const SEL_BATCHES = [['root', 'CLAUDE.md'], ['rules', '.claude/rules/a.md'], ['rules', '.claude/rules/b.md'],
  ['rules', '.claude/rules/c.md'], ['store', 'mem/store/MEMORY.md', 'nosplit'], ['store', 'mem/store/x.md', 'nosplit']];
const SELECT = [
  { name: 'GIVEN a fact term in one rule WHEN quick select THEN only that file spawns and the rest are listed skipped',
    terms: 'FOO_ENV\n', changed: '', args: [],
    want: ['HIT\trules\t.claude/rules/a.md\tterm: FOO_ENV', 'SKIP\troot\tno fact hit', 'SKIP\tstore\tno fact hit',
      'SPAWN\trules#1\t2\t.claude/rules/a.md'] },
  { name: 'GIVEN a changed source path WHEN quick select THEN the rule citing it hits by term',
    terms: '', changed: 'src/app.ts\n', args: [],
    want: ['HIT\trules\t.claude/rules/b.md\tterm: src/app.ts', 'SKIP\troot\tno fact hit', 'SKIP\tstore\tno fact hit',
      'SPAWN\trules#1\t2\t.claude/rules/b.md'] },
  { name: 'GIVEN a changed memory row WHEN quick select THEN its nosplit store spawns whole',
    terms: '', changed: 'mem/store/x.md\n', args: [],
    want: ['HIT\tstore\tmem/store/x.md\tchanged', 'SKIP\troot\tno fact hit', 'SKIP\trules\tno fact hit',
      'SPAWN\tstore#1\t2\tmem/store/MEMORY.md\tmem/store/x.md'] },
  { name: 'GIVEN no terms and no changes WHEN quick select THEN every batch is skipped and nothing spawns',
    terms: '', changed: '', args: [],
    want: ['SKIP\troot\tno fact hit', 'SKIP\trules\tno fact hit', 'SKIP\tstore\tno fact hit'] },
  { name: 'GIVEN level full and a 4-line spawn cap WHEN select --all THEN every batch spawns, split by baseline lines',
    terms: '', changed: '', args: ['--all'], env: { MEMORY_SYNC_SPAWN_LINES: '4' },
    want: ['HIT\troot\tCLAUDE.md\tlevel full', 'HIT\trules\t.claude/rules/a.md\tlevel full',
      'HIT\trules\t.claude/rules/b.md\tlevel full', 'HIT\trules\t.claude/rules/c.md\tlevel full',
      'HIT\tstore\tmem/store/MEMORY.md\tlevel full', 'HIT\tstore\tmem/store/x.md\tlevel full',
      'SPAWN\troot#1\t2\tCLAUDE.md', 'SPAWN\trules#1\t4\t.claude/rules/a.md\t.claude/rules/b.md',
      'SPAWN\trules#2\t3\t.claude/rules/c.md', 'SPAWN\tstore#1\t2\tmem/store/MEMORY.md\tmem/store/x.md'] },
];
for (const c of SELECT) {
  const { root, run } = fixture(SEL_FILES, SEL_BATCHES);
  write(join(run, 'terms.txt'), c.terms);
  write(join(run, 'changed.txt'), c.changed);
  const snap = v(root, ['snapshot', run]);
  const sel = v(root, ['select', run, ...c.args], c.env);
  check(c.name, [snap.code, sel.code, sel.lines], [0, 0, c.want]);
}

// ── 2. snapshot: disjointness, vanished paths, broken-ref candidates ──────────
{
  const { root, run } = fixture({ 'CLAUDE.md': 'see `src/gone.ts` and `CLAUDE.md` and `a/b`\n' },
    [['root', 'CLAUDE.md'], ['dup', 'CLAUDE.md'], ['old', 'old/CLAUDE.md']]);
  const snap = v(root, ['snapshot', run]);
  check('GIVEN an overlapping batch table WHEN snapshot THEN DUP, GONE and BROKEN rows are reported and rc is 1',
    [snap.code, snap.lines], [1, ['DUP\tCLAUDE.md', 'BROKEN\tCLAUDE.md:1\tsrc/gone.ts', 'GONE\told/CLAUDE.md',
      'SNAPSHOT\tfiles=1\tlines=1\tbatches=3']]);
}

// ── 3. per-file mechanical checks (Phase 3 step 1) ────────────────────────────
const FM = body => `---\nlast_updated: 2000-01-01\n---\n${body}`;
const FMT = body => `---\nlast_updated: ${TODAY}\n---\n${body}`;
const CHECKS = [
  { name: 'GIVEN a compressed file with today stamp WHEN check THEN OK', before: FM('a\nb\nc\n'), after: FMT('a b\nc\n'),
    want: [0, ['OK\tr.md\t6->5']] },
  { name: 'GIVEN an untouched file WHEN check THEN SAME', before: 'a\n', after: 'a\n', want: [0, ['SAME\tr.md']] },
  { name: 'GIVEN a deleted memory row WHEN check THEN GONE, not a failure', before: 'a\n', after: null,
    want: [0, ['GONE\tr.md\tdeleted (memory delete: checker rule k)']] },
  { name: 'GIVEN a file that grew WHEN check THEN GROW and rc 1', before: 'a\n', after: 'a\nb\n',
    want: [1, ['GROW\tr.md\t1->2']] },
  { name: 'GIVEN a broken frontmatter close WHEN check THEN FAIL', before: FM('a\n'), after: `---\nlast_updated: ${TODAY}\na\n`,
    want: [1, ['FAIL\tr.md\tfrontmatter open/close broken']] },
  { name: 'GIVEN an edit without a last_updated bump WHEN check THEN FAIL', before: FM('a\nb\n'), after: FM('a\n'),
    want: [1, [`FAIL\tr.md\tlast_updated 2000-01-01 != ${TODAY}`]] },
  { name: 'GIVEN a dropped [DICT:] header WHEN check THEN FAIL', before: '[DICT: A=b]\nx\n', after: 'x\n',
    want: [1, ['FAIL\tr.md\t[DICT:] header lost']] },
  { name: 'GIVEN reordered numbered ids WHEN check THEN id-order FAIL', before: '| 1 | a |\n| 2 | b |\n', after: '| 2 | b |\n| 1 | a |\n',
    want: [1, ['FAIL\tr.md\tid-order 2 before 1 (line 2)']] },
  { name: 'GIVEN a deleted row and a renumbered survivor WHEN check THEN renumbered FAIL', before: '| 1 | a |\n| 2 | b |\n',
    after: '| 1 | b |\n', want: [1, ['FAIL\tr.md\trenumbered 2 -> 1 (line 1)']] },
  { name: 'GIVEN an added secret-shaped value WHEN check THEN FAIL without printing it', before: 'a\nb\n',
    after: 'a\napi_key = "abcdefghijklmnop"\n', want: [1, ['FAIL\tr.md:2\tsecret-shaped value added (value not printed)']] },
  { name: 'GIVEN an added non-English line WHEN check THEN a LANG hit for the coordinator', before: 'a\nb\n',
    after: 'a\nсинхронизируй — ok\n', want: [0, ['LANG\tr.md:2\tсинхронизируй', 'OK\tr.md\t2->2']] },
];
for (const c of CHECKS) {
  const { root, run } = fixture({ 'r.md': c.before }, [['b', 'r.md']]);
  v(root, ['snapshot', run]);
  place(join(root, 'r.md'), c.after);
  const r = v(root, ['check', run, 'r.md']);
  check(c.name, [r.code, r.lines], c.want);
}

// ── 4. edit bounds + total delta (Phase 3, after the last spawn) ───────────────
const BOUNDS = [
  { name: 'GIVEN edits inside the batches only WHEN bounds THEN TOTAL only, rc 0', edit: { 'a.md': 'a\n' },
    want: [0, ['TOTAL\t4\t3\t-1']] },
  { name: 'GIVEN a source file edited WHEN bounds THEN OUTSIDE, rc 1', edit: { 'src/x.ts': 'changed\n' },
    want: [1, ['OUTSIDE\tsrc/x.ts\tnot in any batch', 'TOTAL\t4\t4\t+0']] },
  { name: 'GIVEN a VERIFY-ONLY member edited WHEN bounds THEN OUTSIDE, rc 1', edit: { 'v.md': 'v2\n' },
    want: [1, ['OUTSIDE\tv.md\tVERIFY-ONLY member changed', 'TOTAL\t4\t4\t+0']] },
  { name: 'GIVEN a net growth WHEN bounds THEN a positive TOTAL and rc 1', edit: { 'a.md': 'a\nb\nc\n' },
    want: [1, ['TOTAL\t4\t5\t+1']] },
  { name: 'GIVEN a row moved into a new memory-home file WHEN bounds THEN allowed and counted, TOTAL +0', edit: { 'a.md': 'a\n', 'mem/new.md': 'b\n' },
    want: [0, ['TOTAL\t4\t4\t+0']] },
  { name: 'GIVEN a new memory-home file only WHEN bounds THEN its lines count, TOTAL +1, rc 1', edit: { 'mem/new.md': 'n\n' },
    want: [1, ['TOTAL\t4\t5\t+1']] },
];
for (const c of BOUNDS) {
  const { root, run } = fixture({ 'a.md': 'a\nb\n', 'v.md': 'v\n', 'mem/x.md': 'x\n', 'src/x.ts': 'x\n' },
    [['b', 'a.md'], ['b', 'v.md', 'verify'], ['mem', 'mem/x.md', 'nosplit']]);
  v(root, ['snapshot', run]);
  Object.entries(c.edit).forEach(([p, body]) => write(join(root, p), body));
  const r = v(root, ['bounds', run]);
  check(c.name, [r.code, r.lines], c.want);
}

// ── 5. last-sync state: NO-STATE -> mark -> changed since the mark ─────────────
{
  const { root, run } = fixture({ 'CLAUDE.md': 'a\n', 'src/x.ts': 'x\n' }, [['root', 'CLAUDE.md']]);
  v(root, ['snapshot', run]);
  const first = v(root, ['changed', run]);
  const markFull = v(root, ['mark', '', 'full']);
  const state = join(root, '.git', 'memory-sync.state');
  existsSync(state) && utimesSync(state, new Date(Date.now() - 60000), new Date(Date.now() - 60000));
  write(join(root, 'src/x.ts'), 'y\n'); git(root, 'commit', '-qam', 'src');
  write(join(root, 'CLAUDE.md'), 'b\n');
  const afterFull = v(root, ['changed', run]);
  v(root, ['mark', '', 'quick']);
  const markedRun = v(root, ['mark', run, 'quick']);
  check('GIVEN no state, a full mark, a commit and a memory edit WHEN changed THEN NO-STATE first, then both paths and no AUDIT-DUE',
    [first.lines, markFull.lines, afterFull.lines, markedRun.lines, existsSync(run)],
    [['NO-STATE'], ['MARKED\t.git/memory-sync.state\tlevel=full'], ['CHANGED\tCLAUDE.md', 'CHANGED\tsrc/x.ts'],
      ['MARKED\t.git/memory-sync.state\tlevel=quick'], false]);
}
{
  const { root, run } = fixture({ 'CLAUDE.md': 'a\n' }, [['root', 'CLAUDE.md']]);
  v(root, ['mark', '', 'quick']);
  const r = v(root, ['changed', run]);
  check('GIVEN only quick marks (no full audit yet) WHEN changed THEN AUDIT-DUE', r.lines, ['AUDIT-DUE']);
}

// ── 6. RUN is an absolute existing dir; inventory owns Phase 1 in one call ─────
{
  const { root } = fixture({ 'CLAUDE.md': 'a\n' }, [['root', 'CLAUDE.md']]);
  write(join(root, 'rel/batches.tsv'), 'root\tCLAUDE.md\n');
  const errDir = 'bash: /x/verify.sh: No such file or directory';
  write(join(root, errDir, 'batches.tsv'), 'root\tCLAUDE.md\n');
  const RUNS = [
    { name: 'GIVEN a relative RUN WHEN snapshot THEN refused rc 2', args: ['snapshot', 'rel'],
      want: [2, ["❌ FAILED: RUN must be an absolute dir holding batches.tsv: 'rel'"]] },
    { name: 'GIVEN a captured error message as RUN WHEN snapshot THEN refused rc 2', args: ['snapshot', errDir],
      want: [2, [`❌ FAILED: RUN must be an absolute dir holding batches.tsv: '${errDir}'`]] },
    { name: 'GIVEN a relative RUN WHEN mark THEN state written and the dir kept', args: ['mark', 'rel', 'quick'],
      want: [0, ['MARKED\t.git/memory-sync.state\tlevel=quick']] },
  ];
  for (const c of RUNS) {
    const r = v(root, c.args);
    check(c.name, [r.code, r.lines], c.want);
  }
  check('GIVEN refused RUNs WHEN checked THEN no baseline was written into the relative dirs',
    [existsSync(join(root, 'rel/baseline.tsv')), existsSync(join(root, errDir, 'baseline.tsv')), existsSync(join(root, 'rel'))],
    [false, false, true]);
}
{
  const { root } = fixture({ 'CLAUDE.md': 'a\n' }, [['root', 'CLAUDE.md']]);
  const ok = v(root, ['inventory'], {}, "printf 'root\\tCLAUDE.md\\n'\n");
  const run = ok.lines[0].replace(/^RUN=/, '');
  const bad = v(root, ['inventory'], {}, 'exit 3\n');
  check('GIVEN an Inventory block on stdin WHEN inventory THEN RUN= first, batches written, snapshot and changed follow',
    [ok.code, isAbsolute(run) && existsSync(join(run, 'baseline.tsv')), ok.lines.slice(1), bad.code, bad.lines.length],
    [0, true, ['SNAPSHOT\tfiles=1\tlines=1\tbatches=1', 'NO-STATE'], 2, 2]);
}

{
  const { root } = fixture({ 'CLAUDE.md': 'a\n' }, [['root', 'CLAUDE.md']]);
  const r = spawnSync('bash', [VERIFY, 'inventory'], { cwd: root, encoding: 'utf8', env: { ...ENV, TMPDIR: join(BASE, 'no-such-dir') }, input: 'true\n' });
  check('GIVEN an uncreatable RUN dir WHEN inventory THEN the die message reaches stderr, rc 2',
    [r.status, r.stdout, r.stderr], [2, '', `❌ FAILED: cannot create a RUN dir under ${join(BASE, 'no-such-dir')}\n`]);
}

rmSync(BASE, { recursive: true, force: true });
console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'}  passed=${passed} failed=${failed}`);
process.exit(failed === 0 ? 0 : 1);
