import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('../scripts/convention.sh', import.meta.url));
const run = (cwd, args, input = '') => spawnSync('sh', [script, ...args], { cwd, encoding: 'utf8', input });
const GIT = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const today = new Date().toLocaleDateString('sv');

function project(t, files, git = false) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'convention-scripts-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  write(root, files);
  if (git) commit(root, git, 'init');
  return root;
}
function write(root, files) {
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  }
}
function commit(root, date, init) {
  const env = { ...GIT, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  const git = (...args) => assert.equal(spawnSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd: root, env }).status, 0, `git ${args[0]}`);
  if (init) git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'x');
}
const read = (root, path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : 'ABSENT');
const pad = (body = '') => `${body}\n${'x'.repeat(400)}\n`;
const many = (dir, n, ext) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${dir}/f${i}.${ext}`, '']));

// [files, args, expected lines; WORKER files without their numbers]
const FACTS = {
  'small, fan-in ranks; vendored, generated and tiny files and minified lines stay out': [
    { 'package.json': '{}', '.prettierrc': '{}', 'src/orders.ts': pad(), 'src/a.ts': pad("import { b } from './orders'"), 'src/tiny.ts': '',
      'test/a.test.ts': pad(`import '../src/orders'\nimport '../src/a' // ${'x'.repeat(1000)}`), 'vendor/v.ts': pad(), 'build/b.ts': pad(), 'src/api.min.js': pad(), 'src/x_pb2.py': pad() }, [],
    ['SIZE small src=4 test=1', 'ENFORCED .prettierrc', 'WORKER 1 docs=reference-patterns,testing-conventions,project-architecture', 'src/orders.ts fanin=2', 'test/a.test.ts fanin=0', 'src/a.ts fanin=0']],
  'the folder of the best file comes first, not the fullest one, and a folder gives more than three files': [
    { 'many/a.ts': pad(), 'many/b.ts': pad(), 'many/c.ts': pad(), 'many/d.ts': pad(), 'one/core.ts': pad(), 'x/u.ts': pad("import './a'\nimport './b'\nimport './c'\nimport './d'\nimport './core'"),
      'x/v.ts': pad("import './core'"), 'x/w.ts': pad("import './core'") }, [],
    ['SIZE small src=8 test=0', 'WORKER 1 docs=reference-patterns,project-architecture', 'one/core.ts fanin=3', 'many/a.ts fanin=1', 'x/u.ts fanin=0', 'many/b.ts fanin=1', 'x/v.ts fanin=0',
      'many/c.ts fanin=1', 'x/w.ts fanin=0', 'many/d.ts fanin=1']],
  'medium splits code and tests': [{ ...many('src', 150, 'py'), ...many('tests', 60, 'py'), 'src/core.py': pad(), 'tests/base.py': pad() }, [],
    ['SIZE medium src=212 test=61', 'WORKER 1 docs=reference-patterns,project-architecture', 'WORKER 2 docs=testing-conventions']],
  'large splits off the biggest module': [{ ...many('api/src', 1200, 'go'), ...many('web/src', 301, 'ts') }, [],
    ['SIZE large src=1501 test=0', 'WORKER 1 docs=reference-patterns,project-architecture', 'WORKER 2 docs=reference-patterns,project-architecture']],
  '--paths limits the files': [{ 'a/x.go': pad(), 'lib/мой y.go': pad(), 'lib2/z.go': pad() }, ['--paths', 'lib/'],
    ['SIZE small src=1 test=0', 'WORKER 1 docs=reference-patterns,project-architecture', 'lib/мой y.go fanin=0']],
  'no source files': [{ 'notes.txt': 'x' }, [], ['SIZE small src=0 test=0']],
};

test('facts sizes the project, picks files per worker and writes nothing', (t) => {
  for (const [name, [files, args, want]] of Object.entries(FACTS)) {
    // GIVEN a project without git.
    const root = project(t, files);
    const before = readdirSync(root, { recursive: true }).length;
    // WHEN facts runs.
    const r = run(root, ['facts', ...args]);
    const lines = r.stdout.split('\n').map((l) => l.trim().replace(/ churn=0| commits12m=0| bytes=\d+/g, ''));
    // THEN the groups and picks match; pick rows are compared for the small projects only.
    const shown = lines.filter((l) => l && l !== 'ENFORCED' && (want[0].includes('small') || /^[A-Z]/.test(l)));
    assert.deepEqual([r.status, shown, readdirSync(root, { recursive: true }).length], [0, want, before], `${name}: ${r.stderr}`);
  }
});

test('facts leaves the parts of a running run alone, drops them with --restart, and refuses a linked .claude before anybody reads', (t) => {
  // GIVEN a project with a part of a killed run, and one whose .claude is a symbolic link.
  const [left, linked] = [project(t, { 'src/a.ts': pad(), [PART('reference-patterns', 1)]: 'old\n' }), project(t, { 'src/a.ts': pad(), 'real/convention/.parts/keep.md': 'old\n' })];
  symlinkSync(join(linked, 'real'), join(linked, '.claude'));
  // WHEN facts runs.
  const got = [[left, []], [left, ['--restart']], [linked, []]].map(([root, more]) => { const r = run(root, ['facts', ...more]); return [r.status, r.stdout.split('\n')[0], r.stderr, read(root, PART('reference-patterns', 1))]; });
  // THEN without the word it names the part and keeps it, the linked project ends with the reason and keeps its files.
  assert.deepEqual([...got, readdirSync(join(left, '.claude/convention/.parts')), read(linked, 'real/convention/.parts/keep.md')],
    [[1, '', `facts: ${PART('reference-patterns', 1)} belongs to a run that has not joined it: let that run end, or drop its parts with --restart\n`, 'old\n'],
      [0, 'SIZE small src=1 test=0 commits12m=0', '', 'ABSENT'], [2, '', 'symbolic link in path: .claude\n', 'ABSENT'], [], 'old\n'], 'facts before the workers');
});

test('facts counts commits per file, and --since keeps only what changed after the date', (t) => {
  // GIVEN one file committed in 2020, one now, one not committed.
  const root = project(t, { 'src/old.rb': pad() }, '2020-01-01T00:00:00');
  write(root, { 'src/new.rb': pad() });
  commit(root, new Date().toISOString());
  write(root, { 'src/draft.rb': pad() });
  // WHEN facts runs without and with a date.
  const files = (args) => run(root, ['facts', ...args]).stdout.split('\n').filter((l) => /^ |^SIZE/.test(l)).map((l) => l.trim().replace(/ fanin.*/, ''));
  // THEN a file without a commit gives way to one that has some, but not when the date already chose the files.
  assert.deepEqual([files([]), files(['--since', '2021-01-01'])], [
    ['SIZE small src=3 test=0 commits12m=1', 'src/new.rb churn=1'],
    ['SIZE small src=2 test=0 commits12m=1', 'src/draft.rb churn=0', 'src/new.rb churn=1'],
  ], 'churn and --since');
});

const CODE = {
  'src/orders/service.py': 'from x import OrderService\ndef create(): pass\nclass OrderService:\n    def create(self):\n        pass\n',
  'src/web/service.py': 'x = 1\n', 'src/orders/repo.py': 'def load(): pass\n', 'package.json': '{\n  "scripts": {\n    "build": "x"\n  }\n}\n',
  '.gitignore': 'secret.env\ngen/\n', 'secret.env': 'A=1\n', 'src/app/[...slug]/page.tsx': 'export function Page() {}\n',
};
const HEAD = (doc, date, more = '') => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const version = JSON.parse(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8')).version;
  const content = /content_version=([\d.]+)/.exec(readFileSync(join(root, 'skills/convention-setup/SKILL.md'), 'utf8'))[1];
  return `---\ndoc_type: llm\nversion: "${version}"\ncontent_version: "${content}"\ngenerated_by: "brewcode:convention-setup"\nlast_updated: "${date}"\n${more}---\n# ${doc}\n`;
};
const BUILT = (doc) => HEAD(doc, today, `code_read: "${today}"\n`);
const FIELDS = 'update_every: 7d\nupdate_mode: skill:memory-sync\nupdate_compress: none\nupdate_protocol: "Counts first: the code decides."\n';
const TABLE = '| Work | Copy from | Trap |\n|---|---|---|\n';
const DOCS = ['reference-patterns', 'testing-conventions', 'project-architecture'];
const DOC = (name) => `.claude/convention/${name}.md`;
const PART = (name, n) => `.claude/convention/.parts/${name}.${n}.md`;

test('cite resolves paths and symbols and names every row that does not hold', (t) => {
  // GIVEN a document with one row per kind of citation, and a tracked file deleted on disk.
  const rows = ['`src/orders/service.py::OrderService`', '`orders/service.py::OrderService.create()`', '`repo.py:7`', '`package.json::scripts.build`', '`secret.env`', '`gen/`',
    '`service.py`', '`src/gone.py`', '`old.py`', '`src/orders/repo.py::save`', '`*_test.py`, `std::vector`, `a.b`, `../x.py`', '`src/app/[...slug]/page.tsx::Page`',
    '`src/orders/repo.py::load`, `src/модуль.py`', '`gen/отчёт.json`',
    '`src/orders/repo.py::load`, `app/(shop)/[id]/page.tsx`, `routes/orders.$id.tsx`, `$ROOT/x.py`', '`src/orders/Repo.py::load`'];
  const root = project(t, { ...CODE, 'src/old.py': '', [DOC('reference-patterns')]: `${HEAD('R', today)}\n${TABLE}${rows.map((r) => `| w | ${r} | t |\n`).join('')}\n\`\`\`\n\`no/file.py\`\n\`\`\`\n` }, '2026-01-01T00:00:00');
  rmSync(join(root, 'src/old.py'));
  // WHEN cite reads it.
  const r = run(root, ['cite']);
  // THEN each row has one line with the resolved place.
  assert.deepEqual([r.status, r.stdout.trim().split('\n').map((l) => l.replace('reference-patterns:', ''))], [1, [
    'OK 12 src/orders/service.py:3', 'OK 13 src/orders/service.py:4', 'OK 14 src/orders/repo.py:1', 'OK 15 package.json:3', 'OK 16 secret.env:1', 'OK 17 gen/',
    'OK 18 service.py (2 files)', 'DEAD 19 src/gone.py', 'DEAD 20 old.py', 'NOSYM 21 src/orders/repo.py::save', 'NOCITE 22', 'OK 23 src/app/[...slug]/page.tsx:1',
    'OK 24 src/orders/repo.py:1', 'DEAD 24 src/модуль.py', 'OK 25 gen/отчёт.json:1',
    'OK 26 src/orders/repo.py:1', 'DEAD 26 app/(shop)/[id]/page.tsx', 'DEAD 26 routes/orders.$id.tsx', 'DEAD 27 src/orders/Repo.py (is src/orders/repo.py)', 'CITED ok=11 dead=6 nosym=1 nocite=1']], `cite lines: ${r.stderr}`);
});

test('a cited path inside a submodule does not hide the ignored ones behind it', (t) => {
  // GIVEN a repository with a submodule `ext`, and a row for a lost file in it before a row for an ignored file.
  const lib = project(t, { 'a.py': '' }, '2026-01-01T00:00:00'), root = project(t, { 'app.py': 'x = 1\n', '.gitignore': 'gen/\n' }, '2026-01-01T00:00:00');
  assert.equal(spawnSync('git', ['-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', lib, 'ext'], { cwd: root, env: GIT }).status, 0, 'submodule is there');
  write(root, { [DOC('reference-patterns')]: `${HEAD('R', today)}${TABLE}| a | \`ext/gone.py\` | t |\n| b | \`gen/api.py\` | t |\n` });
  // WHEN cite reads it. THEN only the file of the submodule is dead.
  assert.equal(run(root, ['cite']).stdout, 'DEAD reference-patterns:11 ext/gone.py\nOK reference-patterns:12 gen/api.py:1\nCITED ok=1 dead=1 nosym=0 nocite=0\n', 'rows of the document');
});

test('build writes a document without rows only for a name that was given, so that a lost part stops it', (t) => {
  // GIVEN workers that found no row. WHEN build runs with two names, with all three, then install. THEN the first run writes nothing, the others succeed.
  const root = project(t, CODE);
  const lost = run(root, ['build', DOCS[0], DOCS[2]]), nothing = existsSync(join(root, '.claude'));
  const [built, installed] = [run(root, ['build', ...DOCS]), run(root, ['install'])];
  assert.deepEqual([lost.status, lost.stderr, nothing, built.status, built.stdout.split('\n').filter((l) => !l.startsWith('PUT ')), installed.status, JSON.parse(installed.stdout).state],
    [1, `build: no part for ${DOCS[1]}, nothing written: its worker writes it again, or 'build ${DOCS[1]}' if nobody found a row\n`, false, 0, [...DOCS.map((d) => `EMPTY ${d}: no part written`), 'CITED ok=0 dead=0 nosym=0 nocite=0', ''], 0, 'installed'], `zero rows: ${built.stderr}${installed.stderr}`);
});

test('build joins parts, appends to an existing document, and never takes over a hand-written one', (t) => {
  // GIVEN two parts of one document.
  const root = project(t, { ...CODE,
    [PART('reference-patterns', 1)]: `# Ignored title\n## Orders\n${TABLE}| service | \`src/orders/service.py::OrderService\` | - |\n`,
    [PART('reference-patterns', 2)]: `## Orders\n${TABLE}| repo | \`src/orders/repo.py::load\` | - |\n## Web\n${TABLE}| x | \`service.py\` | - |\nno citation\n`,
    [`${PART('reference-patterns', 3)}.put.77`]: '| half a row of a killed worker\n' });
  const first = run(root, ['build', 'testing-conventions', 'project-architecture']);
  const built = read(root, DOC('reference-patterns'));
  // WHEN a later run adds one part, and another meets a hand-written document.
  write(root, { [DOC('reference-patterns')]: built.replace(/^last_updated[^]*?\n---\n/m, `last_updated: "2020-01-01"\n${FIELDS}code_read: "2020-01-01"\n---\n`).replace('`service.py`', '`src/web/service.py`'),
    [PART('reference-patterns', 1)]: `## Web\n${TABLE}| y | \`src/web/service.py\` | - |\n` });
  const second = run(root, ['build']);
  const grown = read(root, DOC('reference-patterns'));
  write(root, { [DOC('testing-conventions')]: '# Mine\n', [PART('testing-conventions', 1)]: `## T\n${TABLE}| z | \`package.json\` | - |\n` });
  const refused = ['facts', 'build', 'purge'].map((mode) => run(root, [mode]));
  // THEN sections merge, bad new rows fail the build, old text, date and fields stay, only `code_read` moves, the hand-written file stops every command.
  const body = `${BUILT('Reference patterns')}\n## Orders\n\n${TABLE}| service | \`src/orders/service.py::OrderService\` | - |\n| repo | \`src/orders/repo.py::load\` | - |\n\n## Web\n\n${TABLE}| x | \`service.py\` | - |\nno citation\n`;
  const empty = (d) => `EMPTY ${d}: no part written\nPUT ${DOC(d)} ${`${BUILT(d.replace('-', ' '))}\nNo rows on ${today}.\n`.length} bytes\n`;
  assert.deepEqual({
    first: [first.status, first.stdout], built, second: second.status, grown, refused: refused.map((r) => [r.status, r.stdout, r.stderr]),
    kept: [DOC('testing-conventions'), DOC('reference-patterns')].map((f) => read(root, f)), parts: readdirSync(join(root, '.claude/convention/.parts')).sort(),
  }, {
    first: [1, `PUT ${DOC('reference-patterns')} ${body.length} bytes\n${empty('testing-conventions')}${empty('project-architecture')}VERIFY reference-patterns: lines 1-${body.split('\n').length - 1}\nDEAD reference-patterns:22 service.py (2 files, write the full path)\nNOCITE reference-patterns:23\nCITED ok=2 dead=1 nosym=0 nocite=1\n`],
    built: body, second: 0, grown: `${body.replace(BUILT('Reference patterns'), HEAD('Reference patterns', '2020-01-01', `${FIELDS}code_read: "${today}"\n`)).replace('`service.py`', '`src/web/service.py`')}\n## Added ${today}\n\n### Web\n\n${TABLE}| y | \`src/web/service.py\` | - |\n`,
    refused: Array(3).fill([1, '', `${DOC('testing-conventions')} is hand-written, nothing changed: rename it first\n`]), kept: ['# Mine\n', grown], parts: ['reference-patterns.3.md.put.77', 'testing-conventions.1.md', 'unverified'],
  }, `build: ${first.stderr}${second.stderr}`);
});

test('a document that grows past 12 KB fails the build, one that was over it before does not', (t) => {
  // GIVEN a part of 13 KB.
  const part = (cell) => ({ [PART('reference-patterns', 1)]: `## A\n${TABLE}| ${cell} | \`package.json\` | - |\n` });
  const root = project(t, { ...CODE, ...part('x'.repeat(13000)) });
  const first = run(root, ['build', 'testing-conventions', 'project-architecture']);
  const size = read(root, DOC('reference-patterns')).length;
  const cited = run(root, ['cite']);
  // WHEN a small part follows.
  write(root, part('y'));
  const second = run(root, ['build']);
  // THEN only the first build fails, and cite names the size as long as it is too big.
  const big = `BIG reference-patterns ${size} bytes, limit 12288`;
  assert.deepEqual([[first.status, first.stdout.split('\n').at(-2)], [cited.status, cited.stdout.split('\n')[0]], second.status], [[1, big], [0, big], 0], `size limit: ${second.stdout}`);
});

const LINES = `${HEAD('R', '2020-01-01')}| a |\n| b |\n| c |\n`;
// [args after `row`, stdin, rc, resulting document]
const ROW = {
  'the last line of a file without a newline at the end': [['reference-patterns', '11'], '| d |\n', 0, LINES.replace('| c |', '| d |'), LINES.trimEnd()],
  'replaces one line, special characters literal': [['reference-patterns', '10'], '| & \\1 $1 `x|y` |\n', 0, LINES.replace('| b |', '| & \\1 $1 `x|y` |')],
  'empty stdin deletes the line': [['reference-patterns.md', '10'], '', 0, LINES.replace('| b |\n', '')],
  'two lines are refused': [['reference-patterns', '10'], 'x\ny\n', 2, LINES],
  'frontmatter is refused': [['reference-patterns', '3'], 'x\n', 1, LINES],
  'a line past the end is refused': [['reference-patterns', '12'], 'x\n', 1, LINES],
  'an unknown document is refused': [['notes', '10'], 'x\n', 2, LINES],
};

test('row changes exactly one line of one document', (t) => {
  for (const [name, [args, input, rc, want, before = LINES]] of Object.entries(ROW)) {
    // GIVEN a document. WHEN row gets the line. THEN only that line differs.
    const root = project(t, { [DOC('reference-patterns')]: before });
    const r = run(root, ['row', ...args], input);
    assert.deepEqual([r.status, read(root, DOC('reference-patterns'))], [rc, want], `${name}: ${r.stderr}`);
  }
});

test('upgrade moves the stamps only, also of a rule edited here, completes an old frontmatter and reports dead rows', (t) => {
  // GIVEN documents of an old version, one without content_version, the rule, and a CLAUDE.md that names them too.
  const READ = 'code_read: "2020-01-01"\n';
  const old = (body) => `---\ndoc_type: llm\nversion: "1.0.0"\ncontent_version: "1.0.0"\ngenerated_by: "brewcode:convention-setup"\nlast_updated: "2020-01-01"\n---\n${body}`;
  const docs = { [DOC('reference-patterns')]: old('# Mine\nversion: "body"\n| a | `gone.py` |\n'), [DOC('testing-conventions')]: old('# T\n').replace(/^content_version.*\n/m, '').replace('-setup', ''),
    [DOC('project-architecture')]: old('# A\n').replace('2020-01-01', '2019-06-30') };
  const root = project(t, { ...docs, '.claude/rules/convention.md': old('Rule\n'), 'CLAUDE.md': `See .claude/convention/: ${DOCS.map((d) => `${d}.md`).join(', ')}.\n` });
  // WHEN upgrade runs twice.
  const [first, second] = [run(root, ['upgrade']), run(root, ['upgrade'])];
  // THEN bodies and dates stay, and the second run has nothing to stamp.
  const kept = `KEPT .claude/rules/convention.md: its text was edited here; ours stands in ${script}, write_rule\n`;
  const tail = `{"state":"installed","rule":".claude/rules/convention.md","docs":3,"owned_docs":3,"hand_written":false,"loader":"rule"}
LOADER duplicate: CLAUDE.md already names the three documents, 'uninstall' removes the rule
SINCE 2019-06-30
DEAD reference-patterns:11 gone.py
CITED ok=0 dead=1 nosym=0 nocite=0\n`;
  const stamps = ['.claude/rules/convention.md', ...DOCS.map(DOC)].map((f) => `STAMP ${f}\n`).join('');
  assert.deepEqual([first.status, first.stdout, second.status, second.stdout, read(root, DOC('reference-patterns')), read(root, DOC('testing-conventions')).split('\n').slice(0, 9).sort().join('\n')],
    [0, kept + stamps + tail, 0, kept + tail, HEAD('Mine', '2020-01-01', READ) + 'version: "body"\n| a | `gone.py` |\n', HEAD('T', '2020-01-01', READ).split('\n').slice(0, 9).sort().join('\n')], `upgrade: ${first.stderr}`);
});

// lines of one document, the two others are of 2024-01-01 -> [its lines after the mode, SINCE after a check has moved every last_updated]
const DATES = {
  'last_updated: "2019-06-30"\n': ['last_updated: "2019-06-30"\ncode_read: "2019-06-30"\n', '2019-06-30'],
  [`last_updated: "2025-01-01"\ncode_read: "2019-06-30"\n${FIELDS}`]: [`last_updated: "2025-01-01"\ncode_read: "2019-06-30"\n${FIELDS}`, '2019-06-30'],
  'code_read: 2025-01-01\nlast_updated: 2019-06-30\n': ['code_read: 2025-01-01\nlast_updated: "2019-06-30"\n', '2024-01-01'],
  'last_updated: "soon"\n': ['last_updated: "soon"\n', '2024-01-01'],
};

test('upgrade and a build without a part keep the day up to which the code was read, whatever a freshness check does to the date', (t) => {
  for (const mode of ['upgrade', 'build']) for (const [lines, want] of Object.entries(DATES)) {
    // GIVEN the row's lines in one document. WHEN the mode runs, a check moves all dates, and upgrade runs. THEN SINCE is exact, and no date was made up.
    const doc = (more) => HEAD('T', '2024-01-01').replace('last_updated: "2024-01-01"\n', more);
    const root = project(t, Object.fromEntries(DOCS.map((d, i) => [DOC(d), doc(i ? 'last_updated: "2024-01-01"\n' : lines)])));
    const first = run(root, [mode]), stamped = read(root, DOC(DOCS[0]));
    write(root, Object.fromEntries(DOCS.map((d) => [DOC(d), read(root, DOC(d)).replace(/^last_updated.*$/m, 'last_updated: "2026-01-01"')])));
    const since = /^SINCE (.*)$/m.exec(run(root, ['upgrade']).stdout)?.[1];
    assert.deepEqual([first.status, stamped, since], [0, doc(want[0]), want[1]], `${mode}: ${lines}${first.stderr}`);
  }
});

// [seed files, symlinks {link: target}, dest (ROOT -> realpath of the project), stdin, expected]
const PUT = {
  'part of a worker': [{}, {}, '.claude/convention/.parts/reference-patterns.1.md', 'row\n', { status: 0, out: 'PUT .claude/convention/.parts/reference-patterns.1.md 4 bytes', body: 'row\n' }],
  'new rule file': [{}, {}, '.claude/rules/java-avoid.md', 'row\n', { status: 0, out: 'PUT .claude/rules/java-avoid.md 4 bytes', body: 'row\n' }],
  'overwrite convention doc': [{ '.claude/convention/reference-patterns.md': 'old\n' }, {}, '.claude/convention/reference-patterns.md', 'new doc\n',
    { status: 0, out: 'PUT .claude/convention/reference-patterns.md 8 bytes', body: 'new doc\n' }],
  'absolute path under the root': [{}, {}, 'ROOT/.claude/rules/x.md', 'cp\n', { status: 0, out: 'PUT .claude/rules/x.md 3 bytes', body: 'cp\n' }],
  'unowned .claude path': [{}, {}, '.claude/settings.json', '{}\n', { status: 2, out: '', body: 'ABSENT' }],
  'dot-dot escape': [{}, {}, '.claude/rules/../../x.md', 'x\n', { status: 2, out: '', body: 'ABSENT' }],
  'empty input keeps the file': [{ '.claude/rules/avoid.md': 'keep\n' }, {}, '.claude/rules/avoid.md', '', { status: 2, out: '', body: 'keep\n' }],
  'symlinked rules dir': [{ 'elsewhere/.keep': '' }, { '.claude/rules': 'elsewhere' }, '.claude/rules/x.md', 'x\n', { status: 2, out: '', body: 'ABSENT' }],
};

const RULES = '.claude/rules/avoid.md';
// The same columns, for `add`.
const ADD = {
  'rows go behind the text, also after a missing last newline': [{ [RULES]: '| 1 | a |' }, {}, RULES, '| 2 | {b} |\n', { status: 0, out: `PUT ${RULES} 22 bytes`, body: '| 1 | a |\n| 2 | {b} |\n' }],
  'empty lines at the end go, those in the middle stay': [{ [RULES]: '# A\n\n| 1 | a |\n\n\n' }, {}, RULES, '| 2 | b |\n', { status: 0, out: `PUT ${RULES} 25 bytes`, body: '# A\n\n| 1 | a |\n| 2 | b |\n' }],
  'no rows': [{ [RULES]: '| 1 | a |\n\n' }, {}, RULES, '', { status: 2, out: '', body: '| 1 | a |\n\n' }],
  'a file that does not exist': [{}, {}, RULES, '| 2 |\n', { status: 2, out: '', body: 'ABSENT' }],
  'a file outside our folders': [{ 'CLAUDE.md': 'x\n' }, {}, 'CLAUDE.md', 'y\n', { status: 2, out: '', body: 'x\n' }],
};

test('put and add write only owned .claude/ paths from stdin, refusing escapes, symlinks and empty input', (t) => {
  for (const [command, name, [files, links, dest, input, want]] of [...Object.entries(PUT).map((row) => ['put', ...row]), ...Object.entries(ADD).map((row) => ['add', ...row])]) {
    // GIVEN a project with the row's files and links.
    const root = project(t, { ...files, '.claude/.keep': '' });
    for (const [link, target] of Object.entries(links)) symlinkSync(join(root, target), join(root, link));
    const arg = dest.replace('ROOT', root);
    // WHEN the command receives the row's stdin.
    const r = run(root, [command, arg], input);
    const file = join(root, dest.replace('ROOT/', ''));
    // THEN status, output and the resulting bytes match exactly.
    assert.deepEqual({ status: r.status, out: r.stdout.trim(), body: existsSync(file) ? readFileSync(file, 'utf8') : 'ABSENT' },
      want, `${name}: ${r.stderr}`);
  }
});
