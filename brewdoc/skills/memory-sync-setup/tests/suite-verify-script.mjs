#!/usr/bin/env node
// Emitted scripts/verify.sh (source references/verify.sh): selection, per-file checks, bounds, lost facts, stale docs, last-sync state.
// VERIFY_SH=<path> runs another copy (pre-fix falsification); every case = own mkdtemp git repo.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, renameSync, realpathSync, existsSync, symlinkSync } from 'node:fs';
import { join, dirname, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const VERIFY = process.env.VERIFY_SH || join(HERE, '..', 'references', 'verify.sh');
const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'memory-sync-verify-')));
// The host's git config (a global ignore of CLAUDE.md, for one) and live profile never reach a fixture.
const ENV = { ...process.env, TMPDIR: BASE, TZ: 'UTC', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', CLAUDE_CONFIG_DIR: join(BASE, 'cfg') };
const TODAY = new Date().toISOString().slice(0, 10);
// One date for the whole run: commits and the script's `date +%F` cannot cross midnight.
const DATE_BIN = join(BASE, 'date-bin'), REAL_DATE = spawnSync('sh', ['-c', 'command -v date'], { encoding: 'utf8' }).stdout.trim();
mkdirSync(DATE_BIN);
writeFileSync(join(DATE_BIN, 'date'), `#!/bin/sh\n[ "$*" != +%F ] || { echo ${TODAY}; exit; }\nexec ${REAL_DATE} "$@"\n`, { mode: 0o755 });
Object.assign(ENV, { PATH: `${DATE_BIN}:${process.env.PATH}`, GIT_COMMITTER_DATE: `${TODAY}T00:00:00Z` });

let passed = 0, failed = 0, n = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { passed++; console.log(`  ok   ${name}`); return; }
  failed++;
  console.log(`  FAIL ${name}\n       expected ${JSON.stringify(expected)}\n       actual   ${JSON.stringify(actual)}`);
}

const write = (p, body) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body); };
const place = (p, body) => (body === null ? rmSync(p) : write(p, body));
const git = (root, ...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', env: ENV });
const commit = root => { git(root, 'add', '-A'); git(root, 'commit', '-qm', 'c'); };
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
  commit(root);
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

// ── 5. lost facts: two batches that each delete their own copy (`check` and `bounds` pass) ──
const FACT = 'Deploys go through `deploy/ship.sh`, never by hand.\n';
const LOST = [
  { name: 'GIVEN two batches that each drop one copy WHEN lost THEN it names the token, rc 1',
    edit: { 'CLAUDE.md': '# Root\n', '.claude/rules/ops.md': '# Ops\n' },
    want: [1, ['LOST\tdeploy/ship.sh\tCLAUDE.md:2', 'LOST-CHECK\ttokens=2\tlost=1']] },
  { name: 'GIVEN one copy left WHEN lost THEN nothing is lost', edit: { 'CLAUDE.md': '# Root\n' },
    want: [0, ['LOST-CHECK\ttokens=2\tlost=0']] },
  { name: 'GIVEN the token survives without backticks WHEN lost THEN nothing is lost',
    edit: { 'CLAUDE.md': '# Root\nship: deploy/ship.sh\n', '.claude/rules/ops.md': '# Ops\n' },
    want: [0, ['LOST-CHECK\ttokens=2\tlost=0']] },
  { name: 'GIVEN a row moved into a new memory-home file WHEN bounds and lost THEN nothing is lost',
    edit: { 'mem/x.md': null, 'mem/new.md': 'see `X_ENV`\n' }, want: [0, ['LOST-CHECK\ttokens=2\tlost=0']] },
  { name: 'GIVEN a baseline copy that cannot be read WHEN lost THEN rc 2 and no LOST-CHECK line', edit: {}, breakBase: true,
    want: [2, ['❌ FAILED: lost-fact scan failed (rc 3)']] },
];
for (const c of LOST) {
  const { root, run } = fixture({ 'CLAUDE.md': `# Root\n${FACT}`, '.claude/rules/ops.md': `# Ops\n${FACT}`, 'mem/x.md': 'see `X_ENV`\n' },
    [['root', 'CLAUDE.md'], ['rules', '.claude/rules/ops.md'], ['mem', 'mem/x.md', 'nosplit']]);
  v(root, ['snapshot', run]);
  Object.entries(c.edit).forEach(([p, body]) => place(join(root, p), body));
  const passed = [v(root, ['check', run, 'CLAUDE.md', '.claude/rules/ops.md']).code, v(root, ['bounds', run]).code];
  if (c.breakBase) rmSync(join(run, 'base/CLAUDE.md'));
  const r = v(root, ['lost', run]);
  check(c.name, [passed, r.code, r.lines], [[0, 0], ...c.want]);
}

// ── 5b. a corrected claim that other files repeat (`dedup_cross` names two places only) ──
for (const c of [
  { name: 'one of three copies and the skill itself still hold the old value', values: ['max 5 MB', '`old.sh`'], edit: {},
    want: [1, ['COPY\tmax 5 MB\t.claude/rules/b.md:2\tUploads: Max 5 MB, 5 files.', 'COPY\tmax 5 MB\t.claude/skills/memory-sync/SKILL.md:1\t| limit | max 5 MB |', 'COPIES-CHECK\tvalues=2\tcopies=2']] },
  { name: 'every copy is corrected and one file is deleted', values: ['max 5 MB'], edit: { '.claude/rules/b.md': null, '.claude/skills/memory-sync/SKILL.md': '| limit | max 8 MB |\n' },
    want: [0, ['COPIES-CHECK\tvalues=1\tcopies=0']] },
  { name: 'no value is given', values: [], edit: {}, want: [2, ['❌ FAILED: copies takes the old values as arguments']] },
]) {
  const { root, run } = fixture({ 'CLAUDE.md': '# Root\nmax 5 MB\n', '.claude/rules/b.md': '# B\nUploads: Max 5 MB, 5 files.\n', '.claude/skills/memory-sync/SKILL.md': '| limit | max 5 MB |\n' },
    [['root', 'CLAUDE.md'], ['rules', '.claude/rules/b.md']]);
  v(root, ['snapshot', run]);
  Object.entries({ 'CLAUDE.md': '# Root\nmax 8 MB\n', ...c.edit }).forEach(([p, body]) => place(join(root, p), body));
  const r = v(root, ['copies', run, ...c.values]);
  check(`GIVEN a fact corrected in one file WHEN copies and ${c.name} THEN exactly the lines that are left`, [r.code, r.lines], c.want);
}

// ── 6. last-sync state: when a run may stop early, which files `full` reads ────
const SURFACE = { 'CLAUDE.md': 'a\nb\n', '.claude/rules/a.md': 'cites `src/x.ts`\n', '.claude/rules/b.md': 'plain\n' };
const ENUM = "find CLAUDE.md .claude/rules -name '*.md' | sort | sed 's/^/all\t/'\n";
const STATE = '.git/memory-sync.state';
const editState = (root, re, to) => write(join(root, STATE), readFileSync(join(root, STATE), 'utf8').replace(re, to));
// A first run that edits one surface file, is marked, then committed together with its own edits.
function synced(mark = ['full', 'NORMAL'], drop = null) {
  const { root } = fixture({ ...SURFACE, 'src/x.ts': 'x\n', 'src/y.ts': 'y\n' }, []);
  const run = v(root, ['inventory', ...mark], {}, ENUM).lines[0].slice(4);
  v(root, ['select', run, '--full']);
  write(join(root, 'CLAUDE.md'), 'a\n');
  if (drop) rmSync(join(root, drop));
  const marked = v(root, ['mark', run, ...mark]);
  commit(root);
  return { root, run, marked };
}
const FRESH = 'FRESH\tlevel=full\tdepth=NORMAL\tdays=0';
const ALL = ['.claude/rules/a.md', '.claude/rules/b.md', 'CLAUDE.md'];
const whole = [...ALL.map(f => `HIT\tall\t${f}\tlevel full`), `SPAWN\tall#1\t3\t${ALL.join('\t')}`];
const skip = (...f) => f.map(x => `SKIP\t${x}\tin sync at these bytes`);
const RUNS = [
  { name: 'nothing else moved', ask: ['quick', 'NORMAL'], state: [FRESH], full: skip(...ALL) },
  { name: 'a body emitted earlier passes no level or depth', mark: ['full'], ask: [], state: [FRESH], full: skip(...ALL) },
  { name: 'depth HARD is asked after NORMAL', ask: ['full', 'HARD'], state: [], full: whole },
  { name: 'the last mark was quick and full is asked', then: r => v(r, ['mark', v(r, ['inventory'], {}, ENUM).lines[0].slice(4), 'quick']), ask: ['full', 'NORMAL'], state: [], full: whole },
  { name: 'the state comes from an older script that recorded no files', then: r => rmSync(join(r, `${STATE}.files`)), ask: ['full', 'NORMAL'],
    state: ['CHANGED\tCLAUDE.md'], full: whole },
  { name: 'the last full audit is too old', then: r => editState(r, /full_audit_epoch=.*/, 'full_audit_epoch=1'), ask: ['quick', 'NORMAL'],
    state: ['AUDIT-DUE'], full: whole },
  { name: 'the recorded commit is gone', then: r => editState(r, /commit=.*/, `commit=${'0'.repeat(40)}`), ask: ['quick', 'NORMAL'],
    state: ['NO-STATE'], full: whole },
  { name: 'the sync deleted a file', drop: '.claude/rules/b.md', ask: ['quick', 'NORMAL'], state: [FRESH], full: skip('.claude/rules/a.md', 'CLAUDE.md') },
  { name: 'a file that the sync deleted is back', drop: '.claude/rules/b.md', then: r => write(join(r, '.claude/rules/b.md'), 'plain\n'), ask: ['quick', 'NORMAL'],
    state: ['CHANGED\t.claude/rules/b.md'],
    full: ['HIT\tall\t.claude/rules/b.md\tchanged', ...skip('.claude/rules/a.md', 'CLAUDE.md'), 'SPAWN\tall#1\t1\t.claude/rules/b.md'] },
  { name: 'a rule changed', then: r => write(join(r, '.claude/rules/b.md'), 'other\n'), ask: ['quick', 'NORMAL'],
    state: ['CHANGED\t.claude/rules/b.md'],
    full: ['HIT\tall\t.claude/rules/b.md\tchanged', ...skip('.claude/rules/a.md', 'CLAUDE.md'), 'SPAWN\tall#1\t1\t.claude/rules/b.md'] },
  { name: 'a cited source file was renamed', then: r => { renameSync(join(r, 'src/x.ts'), join(r, 'src/z.ts')); commit(r); }, ask: ['quick', 'NORMAL'],
    state: ['CHANGED\tsrc/x.ts', 'CHANGED\tsrc/z.ts'],
    full: ['HIT\tall\t.claude/rules/a.md\tterm: src/x.ts', ...skip('.claude/rules/b.md', 'CLAUDE.md'), 'SPAWN\tall#1\t1\t.claude/rules/a.md'] },
];
for (const c of RUNS) {
  const { root } = synced(c.mark, c.drop);
  c.then?.(root);
  const inv = v(root, ['inventory', ...c.ask], {}, ENUM);
  const sel = v(root, ['select', inv.lines[0].slice(4), '--full']);
  check(`GIVEN a full mark and a commit of its own edits WHEN ${c.name} THEN the state rows and the files of select --full`,
    [inv.code, inv.lines.filter(l => !/^(RUN=|SNAPSHOT|BROKEN)/.test(l)), sel.code, sel.lines], [0, c.state, 0, c.full]);
}
{
  const { root, run, marked } = synced();
  editState(root, /full_audit_epoch=.*/, `full_audit_epoch=${Math.floor(Date.now() / 1000) - 86400}`);
  const audit = () => readFileSync(join(root, STATE), 'utf8').match(/full_audit_epoch=.*/)[0];
  const before = audit();
  const next = v(root, ['inventory', 'full', 'NORMAL'], {}, ENUM).lines[0].slice(4);
  v(root, ['select', next, '--full']);
  v(root, ['mark', next, 'full', 'NORMAL']);
  check('GIVEN a full run that skipped files in sync WHEN mark THEN the audit date stays, RUN is removed, the row names level and depth',
    [marked.lines, existsSync(run), existsSync(next), audit()], [[`MARKED\t${STATE}\tlevel=full\tdepth=NORMAL`], false, false, before]);
}
{
  const { root } = fixture({}, []);
  rmSync(join(root, '.git'), { recursive: true });
  write(join(root, 'CLAUDE.md'), 'a\n');
  const one = "printf 'root\\tCLAUDE.md\\n'\n";
  const run = v(root, ['inventory', 'full'], {}, one).lines[0].slice(4);
  v(root, ['select', run, '--full']); v(root, ['mark', run, 'full']);
  const again = v(root, ['inventory', 'quick'], {}, one);
  check('GIVEN no Git repository and a full mark WHEN inventory THEN never FRESH: source changes are invisible there',
    [again.code, again.lines.slice(1)], [0, ['SNAPSHOT\tfiles=1\tlines=1\tbatches=1']]);
}

// ── 7. the project folder: below the repo top, above the session, listed by `find .` ──
const SKILL = '.claude/skills/memory-sync/SKILL.md';
for (const c of [
  { name: 'a project in web/ and a session there', project: 'web', session: 'web', state: '../.git/memory-sync@web.state', outside: 'app/CLAUDE.md', named: '../app/CLAUDE.md' },
  { name: 'the skill at the repo top and a session in web/', project: '', session: 'web', state: STATE, outside: 'web/new.txt', named: 'web/new.txt', above: true },
  { name: 'a batch list from `find .`', project: '', session: '', state: STATE, outside: 'new.txt', named: 'new.txt', list: 'find . -name CLAUDE.md; find ./.claude/rules -type f' },
]) {
  const { root } = fixture(Object.fromEntries([['app/CLAUDE.md', 'a\nb\n'], ['.claude/rules/d.md', '---\nlast_updated: 2001-01-01\n---\nsee `src/a.ts`\n'], ['src/a.ts', 'x\n'], [SKILL, 'x\n']]
    .map(([p, body]) => [join(c.project, p), body]).concat([['web/x.ts', 'x\n']])), []);
  const block = `{ ${c.list ?? 'ls app/CLAUDE.md .claude/rules/d.md'}; } | sort -r | while IFS= read -r p; do printf 'all\\t%s\\n' "$p"; done\n`;
  const at = (args, input) => v(join(root, c.session), args, {}, input);
  const first = at(['inventory', 'full', 'NORMAL'], block), run = first.lines[0].slice(4);
  const docs = at(['docs', run]), sel = at(['select', run, '--full']);
  write(join(root, c.project, 'app/CLAUDE.md'), 'a\n');
  const own = at(['bounds', run]);
  write(join(root, c.outside), 'z\n');
  const foreign = at(['bounds', run]);
  rmSync(join(root, c.outside));
  const marked = at(['mark', run, 'full', 'NORMAL']);
  commit(root);
  const where = c.above ? [`ROOT=${root}`] : [], size = n => `SNAPSHOT\tfiles=2\tlines=${n}\tbatches=1`;
  check(`GIVEN ${c.name} WHEN one full sync edits its own file and is committed THEN no false OUTSIDE, the foreign edit is named, the next run is FRESH`,
    [first.lines.slice(1), docs.lines, sel.lines.at(-1), [own.code, own.lines], [foreign.code, foreign.lines], marked.lines, at(['inventory'], block).lines.slice(1)],
    [[...where, size(6), 'NO-STATE'], [`STALE-DOC\t.claude/rules/d.md\t2001-01-01\t1 cited files changed later, newest src/a.ts ${TODAY}`, 'DOCS-CHECK\tdated=1\tstale=1'],
      'SPAWN\tall#1\t6\tapp/CLAUDE.md\t.claude/rules/d.md', [0, ['TOTAL\t6\t5\t-1']], [1, [`OUTSIDE\t${c.named}\tnot in any batch`, 'TOTAL\t6\t5\t-1']],
      [`MARKED\t${c.state}\tlevel=full\tdepth=NORMAL`], [...where, size(5), FRESH]]);
}

// ── 7b. the memory dir of the session, never a stored path ─────────────────────
{
  const { root } = fixture({ 'CLAUDE.md': 'a\n' }, []), linked = join(BASE, 'linked tree');
  git(root, 'worktree', 'add', '-q', '--detach', linked);
  const profile = name => join(BASE, `profile-${name}`), slug = p => p.replace(/[^A-Za-z0-9]/g, '-');
  const dir = name => join(profile(name), 'projects', slug(root), 'memory');
  for (const name of ['a', 'b']) write(join(dir(name), `${name}.md`), 'fact\n');
  const block = `ls CLAUDE.md | sed 's/^/root\t/'\nfind "$MEMORY_DIR" -name '*.md' | sed 's/^/memory\t/'\n`;
  const seen = (cwd, name) => {
    const r = v(cwd, ['inventory'], { CLAUDE_CONFIG_DIR: profile(name) }, block), run = r.lines[0].slice(4);
    return [r.lines.slice(1).filter(l => l !== 'NO-STATE'), readFileSync(join(run, 'batches.tsv'), 'utf8'), spawnSync('bash', [join(run, 'enum.sh')], { cwd, encoding: 'utf8' }).stdout];
  };
  const want = (name) => { const list = `root\tCLAUDE.md\n${name ? `memory\t${dir(name)}/${name}.md\n` : ''}`;
    return [[`MEMORY=${name ? dir(name) : 'none'}`, `SNAPSHOT\tfiles=${name ? 2 : 1}\tlines=${name ? 2 : 1}\tbatches=${name ? 2 : 1}`], list, list]; };
  check('GIVEN one committed block with $MEMORY_DIR WHEN inventory runs in two profiles, a linked worktree and a profile without memory THEN each lists its own files, also when enum.sh runs again',
    [seen(root, 'a'), seen(root, 'b'), seen(linked, 'a'), seen(root, 'c')], [want('a'), want('b'), want('a'), want(null)]);
}

// ── 8. stale documents, MEMORY.md size, dangling rule links ───────────────────
{
  const dated = (day, body) => `---\nlast_updated: "${day}"\n---\n${body}\n`;
  const { root, run } = fixture({
    '.claude/rules/a.md': dated('2001-01-01', 'see `src/é.ts:3` and `src/x.ts`'),
    'docs/old é.md': dated('2001-01-01', 'see `src/é.ts`, `src/é.ts`, `docs/new.md` and `no/such.ts`'),
    'docs/new.md': dated('2999-01-01', 'see `src/x.ts`'), 'docs/undated.md': 'see `src/x.ts`\n',
    'src/é.ts': 'x\n', 'src/x.ts': 'x\n',
  }, [['rules', '.claude/rules/a.md']]);
  v(root, ['snapshot', run]); v(root, ['changed', run]);
  rmSync(join(run, 'whole'), { force: true });
  const docs = v(root, ['docs', run]);
  const sel = v(root, ['select', run, '--full']);
  check('GIVEN dated documents that cite files committed later WHEN docs and select --full THEN rows for both, the rule becomes a hit',
    [docs.code, docs.lines, sel.lines], [0, [
      `STALE-DOC\t.claude/rules/a.md\t2001-01-01\t2 cited files changed later, newest src/é.ts ${TODAY}`,
      `STALE-DOC\tdocs/old é.md\t2001-01-01\t1 cited files changed later, newest src/é.ts ${TODAY}`,
      'DOCS-CHECK\tdated=3\tstale=2',
    ], ['HIT\trules\t.claude/rules/a.md\tstale doc', 'SPAWN\trules#1\t4\t.claude/rules/a.md']]);
}
{
  const big = n => 'x\n'.repeat(n);
  const { root, run } = fixture({ 'm1/MEMORY.md': big(200), 'm2/MEMORY.md': big(201), 'm3/MEMORY.md': `${'y'.repeat(25000)}\n`, 'm3/x.md': big(300) },
    ['m1/MEMORY.md', 'm2/MEMORY.md', 'm3/MEMORY.md', 'm3/x.md'].map(p => ['mem', p, 'nosplit']));
  const cfg = join(BASE, 'cfg-links');
  mkdirSync(join(root, '.claude/rules'), { recursive: true }); mkdirSync(join(cfg, 'rules'), { recursive: true });
  symlinkSync('gone.md', join(root, '.claude/rules/dead.md')); symlinkSync('../../m1/MEMORY.md', join(root, '.claude/rules/live.md'));
  symlinkSync('/no/such/file', join(cfg, 'rules/dead.md'));
  const r = v(root, ['snapshot', run], { CLAUDE_CONFIG_DIR: cfg });
  check('GIVEN oversized MEMORY.md files and dangling rule links in the project and the profile WHEN snapshot THEN OVER and LINK rows',
    [r.code, r.lines], [0, ['OVER\tm2/MEMORY.md\t201/402', 'OVER\tm3/MEMORY.md\t1/25001', 'LINK\t.claude/rules/dead.md',
      `LINK\t${cfg}/rules/dead.md`, 'SNAPSHOT\tfiles=4\tlines=702\tbatches=1']]);
}

// ── 9. a crashed awk stops the run, it never reads as 0 lines ─────────────────
{
  const { root } = fixture({ 'CLAUDE.md': 'a\n' }, [['root', 'CLAUDE.md']]);
  const real = spawnSync('sh', ['-c', 'command -v awk'], { encoding: 'utf8' }).stdout.trim();
  const bin = join(BASE, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'awk'), `#!/bin/sh\n[ "$1" != 'END { print NR }' ] || exit 2\nexec ${real} "$@"\n`, { mode: 0o755 });
  const r = v(root, ['inventory'], { PATH: `${bin}:${ENV.PATH}` }, "printf 'root\\tCLAUDE.md\\n'\n");
  check('GIVEN an awk that fails on the line count WHEN inventory THEN rc 2 and no SNAPSHOT row',
    [r.code, r.lines.slice(1)], [2, ['❌ FAILED: cannot count the lines of CLAUDE.md']]);
}

// ── 10. the template calls only modes this script has ──────────────────────────
{
  const template = readFileSync(join(HERE, '..', 'references', 'SKILL.md.template'), 'utf8');
  const modes = [...readFileSync(VERIFY, 'utf8').split('case "$MODE" in')[1].matchAll(/^ {2}([a-z]+)\)/gm)].map(m => m[1]);
  const used = [...new Set([...template.matchAll(/(?:bash "\$V"|scripts\/verify\.sh") ([a-z]+)/g)].map(m => m[1]))].sort();
  check('GIVEN the emitted template WHEN its verify.sh calls are read THEN each is a mode of the script',
    [used, used.filter(m => !modes.includes(m))], [['bounds', 'check', 'copies', 'docs', 'drop', 'inventory', 'lost', 'mark', 'select'], []]);
}

// ── 11. RUN is an absolute existing dir; inventory owns Phase 1 in one call ─────
{
  const { root } = fixture({ 'CLAUDE.md': 'a\n' }, [['root', 'CLAUDE.md']]);
  write(join(root, 'rel/batches.tsv'), 'root\tCLAUDE.md\n');
  const errDir = 'bash: /x/verify.sh: No such file or directory';
  write(join(root, errDir, 'batches.tsv'), 'root\tCLAUDE.md\n');
  const BAD_RUNS = [
    { name: 'GIVEN a relative RUN WHEN snapshot THEN refused rc 2', args: ['snapshot', 'rel'],
      want: [2, ["❌ FAILED: RUN must be an absolute dir holding batches.tsv: 'rel'"]] },
    { name: 'GIVEN a captured error message as RUN WHEN snapshot THEN refused rc 2', args: ['snapshot', errDir],
      want: [2, [`❌ FAILED: RUN must be an absolute dir holding batches.tsv: '${errDir}'`]] },
    { name: 'GIVEN a mistyped RUN WHEN mark THEN refused rc 2', args: ['mark', '/no/such/run', 'full'],
      want: [2, ["❌ FAILED: RUN must be an absolute dir holding batches.tsv: '/no/such/run'"]] },
  ];
  for (const c of BAD_RUNS) {
    const r = v(root, c.args);
    check(c.name, [r.code, r.lines], c.want);
  }
  check('GIVEN refused RUNs WHEN checked THEN no baseline was written into the relative dirs and no sync is on record',
    [existsSync(join(root, 'rel/baseline.tsv')), existsSync(join(root, errDir, 'baseline.tsv')), existsSync(join(root, STATE))],
    [false, false, false]);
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
