import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('../scripts/convention.sh', import.meta.url));
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', XDG_CONFIG_HOME: '/dev/null' }; // the ignore list of this machine may name .claude/
const invoke = (cwd, mode, more) => spawnSync('sh', [script, ...mode.split(' ')], { cwd, encoding: 'utf8', env: { ...env, ...more } });
const BUILD = 'build testing-conventions project-architecture'; // these two stay without rows
const state = (cwd) => JSON.parse(invoke(cwd, 'status').stdout).state;

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'convention-lifecycle-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, '.claude/convention/.parts'), { recursive: true });
  writeFileSync(join(root, 'app.py'), 'x = 1\n');
  writeFileSync(join(root, '.claude/convention/.parts/reference-patterns.1.md'), '## App\n| Work | Copy from |\n|---|---|\n| app | `app.py::x` |\n');
  const built = invoke(root, BUILD);
  assert.equal(built.status, 0, `documents are built: ${built.stderr}${built.stdout}`);
  return root;
}

test('status leaves an absent project untouched', (t) => {
  // GIVEN an empty project.
  const root = mkdtempSync(join(tmpdir(), 'convention-status-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // WHEN status probes it.
  assert.equal(state(root), 'missing', 'absent installation reports missing');
  // THEN status creates no directory.
  assert.equal(existsSync(join(root, '.claude')), false, 'status remains read-only');
});

test('disable and enable preserve loading bytes, and upgrade keeps a disabled installation disabled', (t) => {
  // GIVEN installed, validated convention documents and loading guidance.
  const root = fixture(t);
  assert.equal(invoke(root, 'install').status, 0, 'install succeeds with complete documents');
  const rule = join(root, '.claude/rules/convention.md');
  const body = readFileSync(rule, 'utf8');
  // WHEN loading is disabled and upgraded.
  assert.equal(invoke(root, 'disable').status, 0, 'disable succeeds');
  assert.equal(readFileSync(`${rule}.disabled`, 'utf8'), body, 'parking preserves the complete body');
  assert.equal(invoke(root, 'upgrade').status, 0, 'upgrade succeeds on a parked installation');
  assert.equal(state(root), 'disabled', 'upgrade preserves disabled state');
  // THEN enabling restores byte-identical discovery guidance.
  assert.equal(invoke(root, 'enable').status, 0, 'enable succeeds');
  assert.equal(readFileSync(rule, 'utf8'), body, 'enable restores the original bytes');
  assert.equal(state(root), 'installed', 'restored installation is current');
});

test('uninstall preserves evidence and accepted rules; purge removes only generated evidence', (t) => {
  // GIVEN convention setup plus user-owned accepted rules and an extra document.
  const root = fixture(t);
  assert.equal(invoke(root, 'install').status, 0, 'install precondition succeeds');
  const accepted = join(root, '.claude/rules/accepted.md');
  const extra = join(root, '.claude/convention/notes.md');
  writeFileSync(accepted, '# Accepted rule\n');
  writeFileSync(extra, '# Notes\n');
  // WHEN uninstall removes loading guidance.
  assert.equal(invoke(root, 'uninstall').status, 0, 'uninstall succeeds');
  assert.equal(existsSync(join(root, '.claude/convention/reference-patterns.md')), true, 'uninstall preserves generated evidence');
  // THEN purge removes known generated docs but preserves independent user material.
  assert.equal(invoke(root, 'purge').status, 0, 'purge succeeds after uninstall');
  assert.equal(existsSync(join(root, '.claude/convention/reference-patterns.md')), false, 'purge removes owned generated evidence');
  assert.equal(readFileSync(accepted, 'utf8'), '# Accepted rule\n', 'accepted coding rules remain intact');
  assert.equal(readFileSync(extra, 'utf8'), '# Notes\n', 'other convention documents remain intact');
});

test('loading collision refuses all mutations', (t) => {
  // GIVEN both live and parked discovery entries.
  const root = fixture(t);
  assert.equal(invoke(root, 'install').status, 0, 'install precondition succeeds');
  const rule = join(root, '.claude/rules/convention.md');
  const body = readFileSync(rule, 'utf8');
  writeFileSync(`${rule}.disabled`, body);
  // WHEN disable encounters the collision.
  assert.equal(invoke(root, 'disable').status, 1, 'conflicting entries fail without toggling');
  // THEN both copies survive unchanged.
  assert.equal(readFileSync(rule, 'utf8'), body, 'live entry is preserved');
  assert.equal(readFileSync(`${rule}.disabled`, 'utf8'), body, 'parked entry is preserved');
});

test('purge validates all owners before deleting any generated document', (t) => {
  // GIVEN an unowned document replacing one generated output.
  const root = fixture(t);
  const first = join(root, '.claude/convention/reference-patterns.md');
  const before = readFileSync(first, 'utf8');
  writeFileSync(join(root, '.claude/convention/testing-conventions.md'), '# User document\n');
  // WHEN purge checks ownership.
  assert.equal(invoke(root, 'purge').status, 1, 'unowned evidence blocks purge');
  // THEN even earlier generated outputs are preserved.
  assert.equal(readFileSync(first, 'utf8'), before, 'ownership preflight prevents partial deletion');
});

test('the dashboard classifies stale generated evidence and rejects missing metadata', (t) => {
  // GIVEN a current installation.
  const root = fixture(t);
  assert.equal(invoke(root, 'install').status, 0, 'install precondition succeeds');
  const doc = join(root, '.claude/convention/reference-patterns.md');
  const body = readFileSync(doc, 'utf8');
  // WHEN only a generated document carries an older content version.
  writeFileSync(doc, body.replace(/^content_version:.*$/m, 'content_version: "0.0.1"'));
  assert.equal(state(root), 'stale', 'stale document evidence makes setup stale');
  // THEN missing metadata does not count as a valid installation.
  writeFileSync(doc, '# Unstamped evidence\n');
  assert.equal(state(root), 'partial', 'unstamped evidence reports a partial setup');
});

const NOTHING = 'loading comes from CLAUDE.md, nothing to switch';
const RULE = '.claude/rules/convention.md';
const NAMES = 'Read .claude/convention/: `reference-patterns.md`, `testing-conventions.md`, `project-architecture.md`\n';
const TWINS = ['project-architecture.md', 'reference-patterns.md', 'testing-conventions.md'];
// [generated documents?, own documents, project files, modes to run, output of the last mode]
const STATUS = {
  'hand-written documents with other names': [false, ['architecture.md', 'logging.md'], {}, ['status'], { state: 'missing', rule: '', docs: 0, owned_docs: 0, hand_written: false, loader: 'none' }],
  'hand-written documents with our names': [false, ['design.md', ...TWINS], {}, ['status'], { state: 'missing', rule: '', docs: 3, owned_docs: 0, hand_written: true, loader: 'none' }],
  'nothing loads the documents': [true, ['design.md'], {}, ['install', 'uninstall'], { state: 'partial', rule: '', docs: 3, owned_docs: 3, hand_written: false, loader: 'none' }],
  'install writes the rule': [true, [], {}, ['install'], { state: 'installed', rule: RULE, docs: 3, owned_docs: 3, hand_written: false, loader: 'rule' }],
  'install leaves loading to CLAUDE.md': [true, [], { 'CLAUDE.md': NAMES }, ['install'], { state: 'installed', rule: '', docs: 3, owned_docs: 3, hand_written: false, loader: 'claude-md' }],
  'install writes the rule although AGENTS.md names the folder: Claude Code may not load that file': [true, [], { 'AGENTS.md': 'Read .claude/convention/ first.\n' }, ['install'], { state: 'installed', rule: RULE, docs: 3, owned_docs: 3, hand_written: false, loader: 'rule' }],
  'install writes the rule beside a CLAUDE.md that names other files of the folder': [true, ['logging.md'], { 'CLAUDE.md': 'Logs: `.claude/convention/logging.md`.\n' }, ['install'], { state: 'installed', rule: RULE, docs: 3, owned_docs: 3, hand_written: false, loader: 'rule' }],
  'install writes the rule beside a CLAUDE.md that names two of the documents': [true, [], { 'CLAUDE.md': NAMES.replace('`testing-conventions.md`, ', '') }, ['install'], { state: 'installed', rule: RULE, docs: 3, owned_docs: 3, hand_written: false, loader: 'rule' }],
  'both files of the project together may name the three': [true, [], { 'CLAUDE.md': 'Read .claude/convention/reference-patterns.md\n', '.claude/CLAUDE.md': 'testing-conventions.md, project-architecture.md\n' }, ['install'], { state: 'installed', rule: '', docs: 3, owned_docs: 3, hand_written: false, loader: 'claude-md' }],
  'three equal names in another folder load nothing': [true, [], { 'CLAUDE.md': NAMES.replace('.claude/convention/', 'docs/') }, ['install', 'uninstall'], { state: 'partial', rule: '', docs: 3, owned_docs: 3, hand_written: false, loader: 'none' }],
  'disable parks the rule': [true, [], {}, ['install', 'disable'], { state: 'disabled', rule: `${RULE}.disabled`, docs: 3, owned_docs: 3, hand_written: false, loader: 'disabled' }],
  'enable without a rule while CLAUDE.md loads the documents': [true, [], { 'CLAUDE.md': NAMES }, ['enable'], NOTHING],
  'disable without a rule while CLAUDE.md loads the documents': [true, [], { 'CLAUDE.md': NAMES }, ['disable'], NOTHING],
};

test('status names what loads the documents, and install writes the rule only when nothing else does', (t) => {
  for (const [name, [ours, own, files, modes, want]] of Object.entries(STATUS)) {
    // GIVEN the row's documents and project files.
    const root = ours ? fixture(t) : mkdtempSync(join(tmpdir(), 'convention-hand-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    mkdirSync(join(root, '.claude/convention'), { recursive: true });
    for (const file of own) writeFileSync(join(root, '.claude/convention', file), '# Hand-written\n');
    for (const [file, body] of Object.entries(files)) writeFileSync(join(root, file), body);
    // WHEN the modes run.
    const results = modes.map((mode) => invoke(root, mode));
    // THEN the last one prints exactly this.
    assert.deepEqual([results.map((r) => r.status), results.at(-1).stdout], [modes.map(() => 0), `${typeof want === 'string' ? want : JSON.stringify(want)}\n`], `${name}: ${results.at(-1).stderr}`);
  }
});

// [git at the top? null = a .git that Git refuses, .gitignore, where status runs, own .git there?, lines after the JSON of install, of status]
const PLACES = {
  'a folder below the documents names the folder that holds them': [true, '', 'app', false, [], ['ABOVE=ROOT']],
  'a repository of its own below the documents stands alone': [true, '', 'app', true, [], []],
  'without git nothing is said about folders above': [false, '', 'app', false, [], []],
  'a repository that Git refuses still names the folder above': [null, '', 'app', false, [], ['ABOVE=ROOT']],
  'the nearest of two folders counts': [true, '', 'near/app', false, [], ['ABOVE=ROOT/near']],
  'an ignored folder comes with the command that commits it': [true, '.claude/\n', '.', false, [`IGNORED by git: 'git add -f .claude/convention ${RULE}', else a clone has no documents`], []],
};

test('status names an install in a folder above, install names documents that git ignores', (t) => {
  for (const [name, [git, ignore, where, own, installed, status]] of Object.entries(PLACES)) {
    // GIVEN documents at the top and the row's folder.
    const root = realpathSync(fixture(t)), below = join(root, where);
    mkdirSync(below, { recursive: true });
    if (git === null) mkdirSync(join(root, '.git'));
    if (where.startsWith('near/')) cpSync(join(root, '.claude'), join(root, 'near/.claude'), { recursive: true });
    for (const dir of [...(git ? [root] : []), ...(own ? [below] : [])]) assert.equal(spawnSync('git', ['init', '-q', dir]).status, 0, 'git init');
    writeFileSync(join(root, '.gitignore'), ignore);
    // WHEN install runs at the top and status in the folder.
    const got = [invoke(root, 'install'), invoke(below, 'status')].map((r) => r.stdout.replaceAll(root, 'ROOT').split('\n').slice(1, -1));
    // THEN only these lines follow the JSON.
    assert.deepEqual(got, [installed, status], name);
  }
});

const MARK = ['UNFINISHED: a run stopped before its rows were verified', 'VERIFY reference-patterns: lines 1-14'];
// Modes after the first `build`; `part` = one worker wrote rows again. [modes, state, lines after the JSON of status]
const STOPPED = {
  'a first run stopped after build': [[], 'partial', MARK],
  'install ends the run': [['install'], 'installed', []],
  'uninstall ends it too': [['uninstall'], 'partial', []],
  'an update stopped after build: its own rows are named, not the older ones': [['install', 'part', 'build'], 'installed', [MARK[0], 'VERIFY reference-patterns: lines 16-22']],
  'a second one behind it, the first verified': [['install', 'part', 'build', 'install', 'part', 'build'], 'installed', [MARK[0], 'VERIFY reference-patterns: lines 24-30']],
  'upgrade does not hide it': [['install', 'part', 'build', 'upgrade'], 'installed', [MARK[0], 'VERIFY reference-patterns: lines 16-22']],
  'an update stopped while workers write: no row to verify': [['install', 'part'], 'installed', [`${MARK[0]}; newest part 0 min old`]],
  'the newest part counts': [['install', 'old part', 'part'], 'installed', [`${MARK[0]}; newest part 0 min old`]],
  'a part of an earlier hour': [['install', 'old part'], 'installed', [`${MARK[0]}; newest part 90 min old`]],
  'a new start does not take unverified rows for verified': [['part', 'facts --restart'], 'partial', MARK],
  'facts starts nothing by itself': [['install', 'facts'], 'installed', []],
};

test('status names a run that stopped before its rows were verified, until install or uninstall', (t) => {
  for (const [name, [modes, want, lines]] of Object.entries(STOPPED)) {
    // GIVEN documents fresh from build.
    const root = fixture(t);
    // WHEN the modes run.
    const codes = modes.map((mode) => {
      if (!mode.endsWith('part')) return invoke(root, mode).status;
      const old = mode.startsWith('old'), part = join(root, `.claude/convention/.parts/reference-patterns.${old ? 2 : 1}.md`);
      mkdirSync(join(root, '.claude/convention/.parts'), { recursive: true });
      writeFileSync(part, '## App\n| Work | Copy from |\n|---|---|\n| again | `app.py::x` |\n');
      if (old) utimesSync(part, new Date(), new Date(Date.now() - 90.5 * 60_000));
      return 0;
    });
    // THEN status prints the state and, for an unfinished run, the marker line.
    const [json, ...more] = invoke(root, 'status').stdout.split('\n').slice(0, -1);
    assert.deepEqual([codes, JSON.parse(json).state, more], [modes.map(() => 0), want, lines], name);
  }
});

test('uninstall and purge name the setup in the skip list, install takes only its own line out', (t) => {
  // GIVEN a list with a line of the user and no newline at the end.
  const root = fixture(t), list = join(root, '.claude/setup-skip.txt'), docs = join(root, '.claude/convention'), copy = join(root, 'copy');
  cpSync(docs, copy, { recursive: true });
  writeFileSync(list, 'own-setup never');
  // WHEN the setup is removed twice, installed again, purged, installed beside a CLAUDE.md that loads the documents, uninstalled there.
  const got = ['uninstall', 'purge', 'install', 'purge', 'memory', 'install', 'uninstall'].map((mode) => {
    if (mode === 'install') cpSync(copy, docs, { recursive: true });
    if (mode === 'memory') { writeFileSync(join(root, 'CLAUDE.md'), NAMES); return mode; }
    assert.equal(invoke(root, mode).status, 0, `${mode} succeeds`);
    return readFileSync(list, 'utf8').replace(/\d{4}-\d\d-\d\d/, 'DATE');
  });
  // THEN each file is exact.
  const gone = 'own-setup never\nconvention-setup removed DATE\n';
  assert.deepEqual(got, [gone, gone, 'own-setup never\n', gone, 'memory', 'own-setup never\n', 'own-setup never\n'], 'skip list after each mode');
});

test('a skip list that does not name us, or that nobody can read, keeps every byte', (t) => {
  // GIVEN a list of the user without a newline at the end, and a grep that cannot read it.
  const root = fixture(t), list = join(root, '.claude/setup-skip.txt'), bin = join(root, 'bin');
  writeFileSync(list, 'own-setup never');
  mkdirSync(bin);
  writeFileSync(join(bin, 'grep'), `#!/bin/sh\ncase "$*" in *setup-skip.txt) exit 2 ;; esac\nexec ${spawnSync('sh', ['-c', 'command -v grep'], { encoding: 'utf8' }).stdout.trim()} "$@"\n`);
  chmodSync(join(bin, 'grep'), 0o755);
  // WHEN install runs, then purge with that grep.
  const got = [['install'], ['purge', { PATH: `${bin}:${process.env.PATH}` }]].map(([mode, more]) => {
    const r = invoke(root, mode, more);
    return [r.status, r.stderr, readFileSync(list, 'utf8'), existsSync(join(root, '.claude/convention/reference-patterns.md'))];
  });
  // THEN the list is untouched, and the purge stops before it deletes a document.
  assert.deepEqual(got, [[0, '', 'own-setup never', true], [1, 'grep cannot read .claude/setup-skip.txt, nothing changed\n', 'own-setup never', true]], 'foreign skip list');
});

// The loading rule as the releases wrote it, without its frontmatter.
const FORMER = {
  '6.3.0 to 6.16.1': `# Project conventions

Before implementing or reviewing code, read the relevant document in \`.claude/convention/\`:
- \`reference-patterns.md\`: representative implementations and coding patterns.
- \`testing-conventions.md\`: testing and assertion patterns.
- \`project-architecture.md\`: architecture, dependencies, and project layout.
Follow these alongside project instructions and accepted rules; report conflicts before writing.
`,
  '7.0.x': `# Project conventions

Before writing or reviewing code, read the matching \`.claude/convention/\` document: \`reference-patterns.md\` (what to copy), \`testing-conventions.md\` (tests), \`project-architecture.md\` (where things live). On a conflict the project rule wins; say so.
`,
};

test('upgrade and install give a former loading rule the text of today, live or parked, and keep an edited one', (t) => {
  for (const [release, body] of Object.entries(FORMER)) for (const mode of ['upgrade', 'install']) for (const parked of [false, true]) for (const edited of [false, true]) {
    // GIVEN an installation whose rule has the text of a former release, in the row live or parked, with or without a line of the user.
    const root = fixture(t), rule = join(root, RULE), file = parked ? `${rule}.disabled` : rule;
    assert.equal(invoke(root, 'install').status, 0, 'install succeeds');
    const now = readFileSync(rule, 'utf8'), head = now.slice(0, now.indexOf('# Project')), mine = edited ? `${body}Ask Bob.\n` : body;
    if (parked) assert.equal(invoke(root, 'disable').status, 0, 'disable succeeds');
    writeFileSync(file, head.replace(/ersion: ".*"/g, 'ersion: "6.3.0"') + mine);
    // WHEN the mode runs twice.
    const said = [1, 2].map(() => invoke(root, mode).stdout.split('\n').filter((line) => /^(RENEWED|KEPT|STAMP) .*rules/.test(line)).map((line) => line.replace(/ .*(rules\S*md(\.disabled)?).*/, ' $1')));
    // THEN the file is whole and in its place, and the second run changes nothing.
    const name = `rules/convention.md${parked ? '.disabled' : ''}`;
    assert.deepEqual([said, readFileSync(file, 'utf8'), existsSync(parked ? rule : `${rule}.disabled`)],
      [edited ? [[`KEPT ${name}`, `STAMP ${name}`], [`KEPT ${name}`]] : [[`RENEWED ${name}`], []], edited ? head + mine : now, false], `${release}, ${mode}, ${name}, edited: ${edited}`);
  }
});

// [mode, the file whose replacement the kill hits]
const KILLED = {
  'upgrade, a document': ['upgrade', '.claude/convention/testing-conventions.md'],
  'upgrade, a former rule': ['upgrade', RULE],
  'uninstall, the skip list of the user': ['uninstall', '.claude/setup-skip.txt'],
  'row': ['row reference-patterns 14', '.claude/convention/reference-patterns.md'],
};

test('a kill in the middle of a write leaves the old text whole, a full write keeps mode and symbolic link', (t) => {
  for (const [name, [mode, file]] of Object.entries(KILLED)) {
    // GIVEN stale files with the user's words, the hit one behind a symbolic link and mode 600, and an `mv` that kills the script.
    const root = fixture(t), path = join(root, file), bin = join(root, 'bin'), real = join(root, 'real.md');
    assert.equal(invoke(root, 'install').status, 0, 'install succeeds');
    writeFileSync(join(root, RULE), readFileSync(join(root, RULE), 'utf8').replace(/# Project[^]*/, FORMER['7.0.x']));
    writeFileSync(join(root, '.claude/setup-skip.txt'), 'own-setup never\n');
    for (const doc of TWINS) writeFileSync(join(root, '.claude/convention', doc), `${readFileSync(join(root, '.claude/convention', doc), 'utf8').replace(/^content_version.*$/m, 'content_version: "6.5.0"')}Owner.\n`);
    renameSync(path, real);
    const link = !mode.startsWith('row'); // `row` refuses links
    if (link) symlinkSync(real, path); else renameSync(real, path);
    chmodSync(path, 0o600);
    const before = readFileSync(path, 'utf8');
    mkdirSync(bin);
    writeFileSync(join(bin, 'mv'), `#!/bin/sh\ncase "$*" in *${link ? 'real.md' : basename(file)}) kill -9 $PPID; exit 1 ;; esac\nexec /bin/mv "$@"\n`, { mode: 0o755 });
    // WHEN the mode is killed there, then runs again.
    const killed = invoke(root, mode, { PATH: `${bin}:${process.env.PATH}` }), between = readFileSync(path, 'utf8'), again = invoke(root, mode);
    // THEN the first run changed nothing in that file, the second one did, through the link and with the old mode.
    assert.deepEqual([killed.signal, between === before, again.status, readFileSync(path, 'utf8') === before, statSync(path).mode & 0o777, lstatSync(path).isSymbolicLink()],
      ['SIGKILL', true, 0, false, 0o600, link], `${name}: ${again.stderr}`);
  }
});

test('uninstall and purge where nothing is installed write nothing', (t) => {
  for (const mode of ['uninstall', 'purge']) {
    // GIVEN a project without .claude. WHEN the mode runs. THEN it reports the state and makes no folder.
    const root = mkdtempSync(join(tmpdir(), 'convention-none-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const { status, stderr } = invoke(root, mode);
    assert.deepEqual([status, stderr, existsSync(join(root, '.claude'))], [0, '', false], mode);
  }
});

test('install ends a run: it names parts nobody joined and deletes half-written files, not files of the user', (t) => {
  // GIVEN finished documents, a part of a stopped update, halves of killed writes and a file of the user with a similar name.
  const root = fixture(t), at = (path) => join(root, '.claude', path);
  mkdirSync(at('rules'), { recursive: true });
  for (const path of ['convention/.parts/testing-conventions.1.md', 'convention/reference-patterns.md.put.77', 'rules/convention.md.put.78', 'rules/how.put.md', 'setup-skip.txt.put.79']) writeFileSync(at(path), 'x\n');
  // WHEN install runs.
  const said = invoke(root, 'install').stdout.split('\n').filter((line) => line.startsWith('DROPPED'));
  // THEN the part is named and only the user's file is left beside ours.
  assert.deepEqual([said, readdirSync(at('.')).sort(), readdirSync(at('convention')).sort(), readdirSync(at('rules')).sort()],
    [['DROPPED testing-conventions.1.md: a stopped run never joined it, its code counts as unread'], ['convention', 'rules'], TWINS, ['convention.md', 'how.put.md']], 'files after install');
});

test('a line the user wrote by hand counts as ours, with a reason or without', (t) => {
  for (const line of ['convention-setup', '  convention-setup ', 'convention-setup\r', 'convention-setup\tnever']) for (const mode of ['install', 'uninstall', 'purge']) {
    // GIVEN the line of the row between two foreign ones, one of them with a longer name.
    const root = fixture(t), list = join(root, '.claude/setup-skip.txt');
    writeFileSync(list, `own-setup\n${line}\nconvention-setup-x never\n`);
    // WHEN the mode runs. THEN `install` takes the line out, a removal puts one of its own in place.
    const { status } = invoke(root, mode), removed = mode === 'install' ? '' : 'convention-setup removed DATE\n';
    assert.deepEqual([status, readFileSync(list, 'utf8').replace(/\d{4}-\d\d-\d\d/, 'DATE')], [0, `own-setup\nconvention-setup-x never\n${removed}`], `${JSON.stringify(line)}, ${mode}`);
  }
});
