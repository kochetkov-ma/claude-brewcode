import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('../scripts/convention.sh', import.meta.url));
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', XDG_CONFIG_HOME: '/dev/null' }; // the ignore list of this machine may name .claude/
const invoke = (cwd, mode) => spawnSync('sh', [script, mode], { cwd, encoding: 'utf8', env });
const state = (cwd) => JSON.parse(invoke(cwd, 'status').stdout).state;

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'convention-lifecycle-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, '.claude/convention/.parts'), { recursive: true });
  writeFileSync(join(root, 'app.py'), 'x = 1\n');
  writeFileSync(join(root, '.claude/convention/.parts/reference-patterns.1.md'), '## App\n| Work | Copy from |\n|---|---|\n| app | `app.py::x` |\n');
  const built = invoke(root, 'build');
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
const TWINS = ['project-architecture.md', 'reference-patterns.md', 'testing-conventions.md'];
// [generated documents?, own documents, project files, modes to run, output of the last mode]
const STATUS = {
  'hand-written documents with other names': [false, ['architecture.md', 'logging.md'], {}, ['status'], { state: 'missing', rule: '', docs: 0, owned_docs: 0, hand_written: false, loader: 'none' }],
  'hand-written documents with our names': [false, ['design.md', ...TWINS], {}, ['status'], { state: 'missing', rule: '', docs: 3, owned_docs: 0, hand_written: true, loader: 'none' }],
  'nothing loads the documents': [true, ['design.md'], {}, ['status'], { state: 'partial', rule: '', docs: 3, owned_docs: 3, hand_written: false, loader: 'none' }],
  'install writes the rule': [true, [], {}, ['install'], { state: 'installed', rule: RULE, docs: 3, owned_docs: 3, hand_written: false, loader: 'rule' }],
  'install leaves loading to CLAUDE.md': [true, [], { 'CLAUDE.md': 'Read `.claude/convention/` first.\n' }, ['install'], { state: 'installed', rule: '', docs: 3, owned_docs: 3, hand_written: false, loader: 'claude-md' }],
  'install leaves loading to AGENTS.md': [true, [], { 'AGENTS.md': 'Read .claude/convention/ first.\n' }, ['install'], { state: 'installed', rule: '', docs: 3, owned_docs: 3, hand_written: false, loader: 'claude-md' }],
  'disable parks the rule': [true, [], {}, ['install', 'disable'], { state: 'disabled', rule: `${RULE}.disabled`, docs: 3, owned_docs: 3, hand_written: false, loader: 'disabled' }],
  'enable without a rule while CLAUDE.md loads the documents': [true, [], { 'CLAUDE.md': '.claude/convention/' }, ['enable'], NOTHING],
  'disable without a rule while CLAUDE.md loads the documents': [true, [], { 'CLAUDE.md': '.claude/convention/' }, ['disable'], NOTHING],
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
