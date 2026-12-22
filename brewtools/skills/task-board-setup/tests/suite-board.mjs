#!/usr/bin/env node
// board.mjs and prune.mjs on temp projects: install, upgrade states, parking, removal, and every never-delete rule of the retention.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, test } from 'node:test';

// Before the import: prune.mjs copies the environment for its git calls when it loads.
Object.assign(process.env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: '/dev/null' });
for (const who of ['AUTHOR', 'COMMITTER']) Object.assign(process.env, { [`GIT_${who}_NAME`]: 't', [`GIT_${who}_EMAIL`]: 't@example.com' });
const { run } = await import('../scripts/board.mjs');
const { plan } = await import('../templates/prune.mjs');

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'task-board-')));
after(() => rmSync(TMP, { recursive: true, force: true }));

const VARS = { repoName: 'shop', domains: ['API', 'WEB'], exclusions: ['src/'], spec: true, methods: [{ domain: 'API', checks: 'npm test | tee log' }], domainAgents: [{ agent: 'api-expert', domains: ['API'], specialty: 'REST' }] };
const ENTRIES = ['agents/task-tracker.md', 'rules/tasks.md', 'skills/task-board/SKILL.md', 'skills/task-spec/SKILL.md'];
const F = 'features/', TRACKER = `${F}TRACKER.md`, KIT = `${F}.kit.json`;

let count = 0;
const fresh = () => { const dir = join(TMP, `p${++count}`); mkdirSync(dir); return dir; };
function put(root, files) {
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); }
}
const git = (dir, ...args) => { const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' }); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`); return r.stdout; };
const commit = (dir) => { git(dir, 'init', '-q', '--template='); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x', '--allow-empty'); };
function tree(root, rel = '') {
  return Object.fromEntries(readdirSync(join(root, rel), { withFileTypes: true }).filter((e) => e.name !== '.git').flatMap((e) => {
    const path = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) return [[`${path}/`, ''], ...Object.entries(tree(root, path))];
    return [[path, e.isSymbolicLink() ? `-> ${readlinkSync(join(root, path))}` : readFileSync(join(root, path), 'latin1')]];
  }));
}
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((p) => a[p] !== b[p]).map((p) => `${!(p in a) ? '+' : !(p in b) ? '-' : '~'}${p}`).sort();
const varsFile = (vars) => { const file = join(TMP, `vars${++count}.json`); writeFileSync(file, typeof vars === 'string' ? vars : JSON.stringify(vars)); return file; };
const installed = (vars = VARS) => { const dir = fresh(); assert.equal(run(['install', dir, '--vars', varsFile(vars), '--apply']).rc, 0, 'fixture install'); return dir; };
const TASK = '---\nid: T-API-ONE\nupdated: 2026-01-01\n---\nmine\n';

// Committed board with one task, a foreign agent and a legacy file; every case works on its own copy.
const BASE = installed();
put(join(BASE, '.claude'), { [`${F}todo/T-API-ONE.md`]: TASK, 'agents/other.md': 'foreign\n', [`${F}INDEX.md`]: 'old index\n' });
commit(BASE);
const board = () => { const dir = fresh(); cpSync(BASE, dir, { recursive: true }); return { dir, root: join(dir, '.claude'), at: (p) => join(dir, '.claude', p) }; };
const edit = (path, change) => writeFileSync(path, change(readFileSync(path, 'utf8')));

for (const spec of [true, false]) test(`GIVEN an empty project WHEN install with spec=${spec} THEN exactly the kit is written and status finds nothing to do`, () => {
  const dir = installed({ ...VARS, spec }), files = tree(join(dir, '.claude'));
  const specFiles = [`${F}specs/DESIGN_TEMPLATE.md`, `${F}specs/SPEC_TEMPLATE.md`, 'skills/task-spec/', 'skills/task-spec/SKILL.md'];
  const kit = [KIT, 'METHODOLOGY.md', 'PROGRESS.md', 'TASK_TEMPLATE.md', 'TRACKER.md', 'backlog/', 'backlog/README.md', 'board.md', 'closed/', 'progress/', 'prune.mjs', 'specs/', 'todo/'].map((p) => (p === KIT ? p : F + p));
  assert.deepEqual({
    files: Object.keys(files).sort(),
    left: Object.keys(files).filter((p) => /\{\{|<!-- (if|end)/.test(files[p])),
    specField: /^spec: none$/m.test(files[`${F}TASK_TEMPLATE.md`]),
    method: files[`${F}METHODOLOGY.md`].split('\n').filter((l) => /^\| (API|WEB)/.test(l)),
    keep: JSON.parse(files[KIT]).keepClosed,
    status: run(['status', dir]).out.slice(-2),
  }, {
    files: [...kit, 'agents/', 'agents/task-tracker.md', 'features/', 'rules/', 'rules/tasks.md', 'skills/', 'skills/task-board/', 'skills/task-board/SKILL.md', ...(spec ? specFiles : [])].sort(),
    left: [], specField: spec, method: ['| API | -- | -- | npm test \\| tee log |', '| WEB | -- | -- | missing |'], keep: 10,
    status: ['state=live', 'next: nothing to do'],
  }, 'installed tree');
});

test('GIVEN wrong arguments or values WHEN a mode runs THEN usage is rc 2, a bad value rc 1, and nothing is written', () => {
  const rows = [
    [2, 'usage: ', []], [2, 'usage: ', ['frobnicate', '.']], [2, 'usage: ', ['install']], [2, 'usage: ', ['install', '.']], [2, 'usage: ', ['status', '.', '--force']], [2, 'usage: ', ['status', '.', '--keep', '-1']],
    [1, 'unknown key "domain"', { ...VARS, domain: [] }], [1, '"domains" is empty', { ...VARS, domains: [] }], [1, 'domain "api"', { ...VARS, domains: ['api'] }], [1, 'wrong type', { ...VARS, spec: 'yes' }],
    [1, '"closeMarker" is one of', { ...VARS, closeMarker: 'x' }], [1, 'unknown key "check"', { ...VARS, methods: [{ domain: 'API', check: 'x' }] }], [1, 'slot or gate left', { ...VARS, repoName: '{{X}}' }], [1, 'JSON', '{'],
  ];
  const got = rows.map(([, text, args]) => {
    const dir = fresh(), r = run(Array.isArray(args) ? args.map((a) => (a === '.' ? dir : a)) : ['install', dir, '--vars', varsFile(args), '--apply']);
    return [r.rc, r.out.join('\n').includes(text), tree(dir)];
  });
  assert.deepEqual(got, rows.map(([rc]) => [rc, true, {}]), 'rc, message and tree per row');
});

for (const [name, files, message] of [
  ['a board', { [`${F}board.md`]: 'x' }, `already there: ${F}board.md`],
  ['a rule of its own', { 'rules/tasks.md': 'x' }, 'already there: rules/tasks.md'],
  ['a parked agent', { 'agents/task-tracker.md.disabled': 'x' }, 'already there: agents/task-tracker.md.disabled'],
  ['a symlinked skills folder', null, 'is a symlink'],
]) test(`GIVEN ${name} WHEN install THEN it is refused by name and the tree stays`, () => {
  const dir = fresh(), root = join(dir, '.claude');
  if (files) put(root, files); else { mkdirSync(root); mkdirSync(join(dir, 'elsewhere')); symlinkSync('../elsewhere', join(root, 'skills')); }
  const before = tree(dir), r = run(['install', dir, '--vars', varsFile(VARS), '--apply']);
  assert.deepEqual([r.rc, r.out.at(-1).includes(message), tree(dir)], [1, true, before], r.out.at(-1));
});

for (const [name, env] of [['the folder of the active profile', (dir) => ({ CLAUDE_CONFIG_DIR: join(dir, '.claude') })], ['HOME while another profile is active', (dir) => ({ HOME: dir, CLAUDE_CONFIG_DIR: TMP })]]) test(`GIVEN ${name} WHEN install THEN it is refused`, () => {
  const dir = fresh(), was = { ...process.env };
  mkdirSync(join(dir, '.claude'));
  Object.assign(process.env, env(dir));
  const r = run(['install', dir, '--vars', varsFile(VARS), '--apply']);
  for (const key of ['HOME', 'CLAUDE_CONFIG_DIR']) if (was[key] === undefined) delete process.env[key]; else process.env[key] = was[key];
  assert.deepEqual([r.rc, /is your Claude Code profile/.test(r.out.at(-1)), tree(dir)], [1, true, { '.claude/': '' }], r.out.at(-1));
});

// Older kit text: the record knows its hash, the file differs from today's rendering.
function older({ at }) {
  edit(at(TRACKER), (t) => `${t}old line\n`);
  const bare = readFileSync(at(TRACKER), 'utf8').replace(/^(version|content_version|last_updated):.*\n/gm, '');
  edit(at(KIT), (t) => JSON.stringify({ ...JSON.parse(t), files: { ...JSON.parse(t).files, [TRACKER]: createHash('sha256').update(bare).digest('hex') } }));
}
const mine = ({ at }) => edit(at(TRACKER), (t) => `${t}my line\n`);
const save = (b) => { git(b.dir, 'add', '-A'); git(b.dir, 'commit', '-qm', 'y'); };
const take = ['--take', '.claude/features/TRACKER.md'];
for (const [name, prepare, args, state, rc, changes, recorded] of [
  ['only stamps and template dates differ', ({ at }) => { edit(at(TRACKER), (t) => t.replace(/^(version|last_updated): .*$/gm, '$1: "0"')); edit(at(`${F}TASK_TEMPLATE.md`), (t) => t.replace(/^(created|updated): .*$/gm, '$1: 2020-01-01')); }, [], 'current', 0, [], 'hash'],
  ['a CRLF checkout', ({ at }) => edit(at(TRACKER), (t) => t.replace(/\n/g, '\r\n')), [], 'current', 0, [], 'hash'],
  ['an untouched older kit file', older, [], 'update', 0, [`~${KIT}`, `~${TRACKER}`], 'hash'],
  ['a file the user edited', mine, [], 'yours', 0, [`~${KIT}`], 'user'],
  ['an edited, committed file and --take', (b) => { mine(b); save(b); }, take, 'yours', 0, [`~${TRACKER}`], 'hash'],
  ['an edited, uncommitted file and --take', mine, take, 'yours', 1, [], 'hash'],
  ['a file the user deleted', ({ at }) => rmSync(at(TRACKER)), [], 'removed', 0, [], 'hash'],
  ['a deleted file and --take', ({ at }) => rmSync(at(TRACKER)), take, 'removed', 0, [`+${TRACKER}`], 'hash'],
  ['a file older kits did not have', ({ at }) => { rmSync(at(TRACKER)); edit(at(KIT), (t) => t.replace(/^.*"features\/TRACKER\.md".*\n/m, '')); }, [], 'new', 0, [`+${TRACKER}`, `~${KIT}`], 'hash'],
]) test(`GIVEN ${name} WHEN upgrade THEN state ${state}, rc ${rc}, and only the named files change`, () => {
  const b = board();
  prepare(b);
  const before = tree(b.root), dry = run(['upgrade', b.dir, ...args]), unwritten = changed(before, tree(b.root)), r = run(['upgrade', b.dir, ...args, '--apply']);
  assert.deepEqual({
    dry: [dry.rc, unwritten], state: r.out.find((l) => l.includes(` ${TRACKER}`)).split(' ')[0], rc: r.rc, changes: changed(before, tree(b.root)),
    recorded: JSON.parse(readFileSync(b.at(KIT), 'utf8')).files[TRACKER] === 'user' ? 'user' : 'hash',
  }, { dry: [0, []], state, rc, changes, recorded }, r.out.join('\n'));
});

for (const [name, prepare, changes] of [
  ['with its own texts', ({ at }) => { mine({ at }); rmSync(at('rules/tasks.md')); }, []],
  ['after an old uninstall', ({ at }) => { mine({ at }); for (const p of ENTRIES) rmSync(at(p)); }, ENTRIES.map((p) => `+${p}`)],
]) test(`GIVEN an old board without a record, ${name}, WHEN upgrade THEN only the missing machinery is added and all closed tasks stay`, () => {
  const b = board();
  rmSync(b.at(KIT)); rmSync(b.at(`${F}prune.mjs`)); prepare(b);
  const before = tree(b.root), bare = run(['upgrade', b.dir, '--apply']), r = run(['upgrade', b.dir, '--vars', varsFile(VARS), '--apply']);
  assert.deepEqual([bare.rc, r.rc, changed(before, tree(b.root)), JSON.parse(readFileSync(b.at(KIT), 'utf8')).keepClosed],
    [1, 0, [`+${KIT}`, `+${F}prune.mjs`, ...changes].sort(), 'all'], r.out.join('\n'));
});

test('GIVEN a board WHEN disable, upgrade, enable THEN four files are parked, the upgrade is refused and the tree returns byte for byte', () => {
  const b = board(), before = tree(b.root), off = run(['disable', b.dir, '--apply']), parked = changed(before, tree(b.root)), up = run(['upgrade', b.dir, '--apply']), state = run(['status', b.dir]).out.slice(-2), on = run(['enable', b.dir, '--apply']);
  assert.deepEqual([off.rc, parked, up.rc, up.out.at(-1), state, on.rc, tree(b.root)],
    [0, ENTRIES.flatMap((p) => [`+${p}.disabled`, `-${p}`]).sort(), 1, 'ERROR the board is disabled: enable first, then upgrade', ['state=disabled', 'next: /brewtools:task-board-setup enable'], 0, before], 'parking');
});

for (const [name, prepare, next, up] of [
  ['TRACKER.md is lost', ({ at }) => rmSync(at(TRACKER)), '/brewtools:task-board-setup upgrade --take features/TRACKER.md', 'Done.'],
  ['board.md is lost', ({ at }) => rmSync(at(`${F}board.md`)), 'git checkout -- .claude/features/board.md', 'ERROR no board here (.claude/features/board.md is missing): get it back with git checkout -- .claude/features/board.md'],
]) test(`GIVEN ${name} WHEN status and upgrade THEN the next command brings it back`, () => {
  const b = board();
  prepare(b);
  assert.deepEqual([run(['status', b.dir]).out.at(-1), run(['upgrade', b.dir, '--apply']).out.at(-1)], [`next: ${next}`, up], name);
});

test('GIVEN the spec layer is switched off WHEN status and uninstall THEN its files are still named and an edited one is marked', () => {
  const b = board(), spec = ['skills/task-spec/SKILL.md', `${F}specs/SPEC_TEMPLATE.md`, `${F}specs/DESIGN_TEMPLATE.md`], before = tree(b.root);
  run(['upgrade', b.dir, '--vars', varsFile({ spec: false }), '--apply']);
  const gone = changed(before, tree(b.root)).filter((p) => p.startsWith('-')), untouched = run(['uninstall', b.dir]).out.find((l) => l.includes(spec[0]));
  edit(b.at(spec[0]), (t) => `${t}my line\n`);
  assert.deepEqual([gone, run(['status', b.dir]).out.find((l) => l.startsWith('  legacy')), untouched, run(['uninstall', b.dir]).out.find((l) => l.includes(spec[0]))],
    [[], `  legacy: ${spec.join(', ')}`, `delete ${spec[0]}`, `delete ${spec[0]} (yours)`], 'files of the former spec layer');
});

test('GIVEN one folder is read-only WHEN uninstall THEN rc 1 and nothing is deleted', { skip: process.getuid?.() === 0 && 'root ignores folder modes' }, () => {
  const b = board(), before = tree(b.root);
  chmodSync(b.at('rules'), 0o555);
  const r = run(['uninstall', b.dir, '--apply']);
  chmodSync(b.at('rules'), 0o755);
  assert.deepEqual([r.rc, r.out.at(-1).startsWith('ERROR EACCES'), tree(b.root)], [1, true, before], r.out.at(-1));
});

for (const mode of ['enable', 'disable']) test(`GIVEN a live and a parked copy of one file WHEN ${mode} THEN rc 1 and nothing moves`, () => {
  const b = board();
  put(b.root, { 'rules/tasks.md.disabled': 'x' });
  const before = tree(b.root), r = run([mode, b.dir, '--apply']);
  assert.deepEqual([r.rc, r.out.at(-1).includes('rules/tasks.md.disabled'), tree(b.root)], [1, true, before], r.out.at(-1));
});

test('GIVEN a committed board WHEN uninstall and upgrade THEN features/ keeps every byte and the machinery comes back', () => {
  const b = board(), before = tree(b.root), off = run(['uninstall', b.dir, '--apply']), gone = changed(before, tree(b.root)), state = run(['status', b.dir]).out.slice(-2), on = run(['upgrade', b.dir, '--apply']);
  assert.deepEqual([off.rc, gone, state, on.rc, changed(before, tree(b.root))],
    [0, [...ENTRIES, 'skills/task-board/', 'skills/task-spec/'].map((p) => `-${p}`).concat(`~${KIT}`).sort(), ['state=uninstalled', 'next: /brewtools:task-board-setup upgrade'], 0, []], 'uninstall round trip');
});

const FOREIGN = { '.claude/': '', '.claude/agents/': '', '.claude/agents/other.md': 'foreign\n', '.claude/rules/': '', '.claude/skills/': '' };
for (const [name, mode, prepare, rc, message] of [
  ['a committed board', 'purge', () => {}, 0, 'Done.'],
  ['a task that is not committed', 'purge', (b) => put(b.root, { [`${F}backlog/idea.md`]: 'x' }), 1, `${F}backlog/idea.md`],
  ['a changed board.md', 'purge', (b) => edit(b.at(`${F}board.md`), (t) => `${t}x`), 1, `${F}board.md`],
  ['an edited, uncommitted agent', 'uninstall', (b) => edit(b.at(ENTRIES[0]), (t) => `${t}x`), 1, ENTRIES[0]],
  ['an edited, uncommitted, parked agent', 'uninstall', (b) => { edit(b.at(ENTRIES[0]), (t) => `${t}x`); renameSync(b.at(ENTRIES[0]), b.at(`${ENTRIES[0]}.disabled`)); }, 1, `${ENTRIES[0]}.disabled`],
]) test(`GIVEN ${name} WHEN ${mode} THEN rc ${rc}: only files that Git or the kit can restore go`, () => {
  const b = board();
  prepare(b);
  const before = tree(b.dir), dry = run([mode, b.dir]), unwritten = changed(before, tree(b.dir)), r = run([mode, b.dir, '--apply']);
  assert.deepEqual([dry.rc, dry.out.some((l) => l.startsWith('BLOCKED')), dry.out.at(-1), unwritten, r.rc, r.out.at(-1).includes(message), tree(b.dir)],
    [0, rc === 1, `Dry run, nothing written.${rc ? '' : ' Add --apply.'}`, [], rc, true, rc ? before : FOREIGN], r.out.join('\n'));
});

test('GIVEN a new install outside Git WHEN purge THEN only empty folders stay; an own file at a kit path without a board is never touched', () => {
  const dir = installed(), own = fresh();
  put(own, { '.claude/rules/tasks.md': 'mine\n' });
  const r = run(['purge', dir, '--apply']), results = ['disable', 'uninstall', 'purge'].map((m) => run([m, own, '--apply']).rc);
  assert.deepEqual([r.rc, Object.keys(tree(dir)).sort(), results, tree(own), run(['status', own]).out],
    [0, ['.claude/', '.claude/agents/', '.claude/rules/', '.claude/skills/'], [1, 1, 1], { '.claude/': '', '.claude/rules/': '', '.claude/rules/tasks.md': 'mine\n' }, ['state=none', 'next: /brewtools:task-board-setup install']], r.out.join('\n'));
});

for (const [name, prepare, found] of [
  ['a board at the Git top', () => {}, true],
  ['a disabled board there', ({ dir }) => run(['disable', dir, '--apply']), true],
  ['only the tasks left there', ({ dir }) => run(['uninstall', dir, '--apply']), false],
  ['a Git top in between', ({ dir }) => mkdirSync(join(dir, 'src/.git'), { recursive: true }), false],
  ['no Git', ({ dir }) => rmSync(join(dir, '.git'), { recursive: true }), false],
]) test(`GIVEN ${name} WHEN status runs in a subfolder THEN ${found ? 'the folder above is named and no install is offered' : 'install is offered'}`, () => {
  const b = board(), sub = join(b.dir, 'src/api');
  mkdirSync(sub, { recursive: true });
  prepare(b);
  assert.deepEqual(run(['status', sub]), { rc: 0, out: ['state=none', found ? `ABOVE=${b.dir}` : 'next: /brewtools:task-board-setup install'] }, name);
});

test('GIVEN the default or an own architect WHEN install THEN /task-spec names each fallback once', () => {
  const order = (vars) => /the table above, (.*?)\. An agent/.exec(readFileSync(join(installed({ ...VARS, ...vars }), '.claude/skills/task-spec/SKILL.md'), 'utf8'))?.[1];
  assert.deepEqual([order({}), order({ architectAgent: 'arch' })], ['`Plan`', '`arch`, `Plan`'], 'order after the domain table');
});

test('GIVEN a project WHEN detect THEN it prints the facts for the values', () => {
  const dir = fresh();
  put(dir, { 'src/a.js': 'x', 'src/b.js': 'x', 'web/c.js': 'x', 'CLAUDE.md': 'four', 'docs/plan/tasks-q1.md': 'x', 'TODO.md': 'x', 'node_modules/x/TODO.md': 'x', '.gitignore': 'node_modules\n',
    '.github/workflows/ci.yml': 'x', '.claude/agents/api-expert.md': '---\nname: api-expert\ndescription: "Owns the API."\n---\n', '.claude/rules/tasks.md.disabled': 'x' });
  commit(dir); git(dir, 'tag', 'v1.0.0');
  assert.deepEqual(run(['detect', dir]), { rc: 0, out: [`target: ${dir}`, 'folders: src/ (2 files), docs/ (1 files), web/ (1 files)', 'agents: 1', '  api-expert: Owns the API.', 'last tags: v1.0.0', 'workflows: ci.yml',
    'instructions: CLAUDE.md (4 B)', 'old task documents: TODO.md (1 B), docs/plan/tasks-q1.md (1 B)', 'board files: rules/tasks.md.disabled'] }, 'facts');
});

// ---- retention: prune.mjs in a real repository

const record = (id, day, more = '') => `---\nid: ${id}\nupdated: ${day}\n---\n${more}\n`;
const OLD_DAY = '2026-01-01';
// Each row is a closed task as old as T-CLEAN, so without its rule it would be deleted like T-CLEAN.
const ROWS = [
  { id: 'T-CLEAN', specs: { '-spec.md': 'x', '-shot.png': 'x' }, want: ['DELETE closed/T-CLEAN.md', 'DELETE specs/T-CLEAN-spec.md'] },
  { id: 'T-UNTRACKED', late: true, want: ['KEEP closed/T-UNTRACKED.md not committed'] },
  { id: 'T-IGNORED', want: ['KEEP closed/T-IGNORED.md not committed'] },
  { id: 'T-STAGED', dirty: (dir, file) => git(dir, 'add', file), want: ['KEEP closed/T-STAGED.md not committed'] },
  { id: 'T-CHANGED', specs: { '-spec.md': 'x' }, dirty: () => {}, want: ['KEEP closed/T-CHANGED.md not committed', 'KEEP specs/T-CHANGED-spec.md closed/T-CHANGED.md stays'] },
  { id: 'T-HIDDEN', dirty: (dir, file) => git(dir, 'update-index', '--skip-worktree', file), want: ['KEEP closed/T-HIDDEN.md not committed'] },
  { id: 'T-LINK', link: '../../../docs/linked.md', want: ['KEEP closed/T-LINK.md symlink'] },
  { id: 'T-DOC', doc: 'see `.claude/features/closed/T-DOC.md`.', want: ['KEEP closed/T-DOC.md named by docs/T-DOC.txt'] },
  { id: 'T-DOCNEW', lateDoc: 'closed/T-DOCNEW.md', want: ['KEEP closed/T-DOCNEW.md named by docs/T-DOCNEW.txt'] },
  { id: 'T-MOVED', doc: '[old link](../.claude/features/progress/T-MOVED.md)', want: ['KEEP closed/T-MOVED.md named by docs/T-MOVED.txt'] },
  { id: 'T-FOLDER', specs: { '/deep/a.md': 'x' }, doc: 'all of specs/T-FOLDER/', want: ['DELETE closed/T-FOLDER.md', 'KEEP specs/T-FOLDER/deep/a.md named by docs/T-FOLDER.txt'] },
  { id: 'T-GLOB', specs: { '-spec.md': 'x' }, doc: 'specs/T-GLOB-{spec,design}.md', want: ['DELETE closed/T-GLOB.md', 'KEEP specs/T-GLOB-spec.md named by docs/T-GLOB.txt'] },
  { id: 'T-SPACE', specs: { '/Screen Shot.md': 'x' }, doc: 'specs/T-SPACE/Screen%20Shot.md', want: ['DELETE closed/T-SPACE.md', 'KEEP specs/T-SPACE/Screen Shot.md named by docs/T-SPACE.txt'] },
  { id: 'T-ENCODED', specs: { '-схема.md': 'x' }, doc: `(specs/${encodeURI('T-ENCODED-схема.md')})`, want: ['DELETE closed/T-ENCODED.md', 'KEEP specs/T-ENCODED-схема.md named by docs/T-ENCODED.txt'] },
  { id: 'T-SIBLING', specs: { '-spec.md': 'x' }, want: ['DELETE closed/T-SIBLING.md', 'KEEP specs/T-SIBLING-spec.md named by .claude/features/specs/T-OPEN-spec.md'] },
  { id: 'T-NAMED', specs: { '-spec.md': 'x' }, want: ['KEEP closed/T-NAMED.md named by progress/T-OPEN.md', 'KEEP specs/T-NAMED-spec.md closed/T-NAMED.md stays'] },
  { id: 'T-WHOLE', specs: { '-spec.md': 'x', '-design.md': 'x', '-shot.png': 'x' }, doc: 'closed/T-WHOLE.md', want: ['KEEP closed/T-WHOLE.md named by docs/T-WHOLE.txt', 'KEEP specs/T-WHOLE-design.md closed/T-WHOLE.md stays', 'KEEP specs/T-WHOLE-spec.md closed/T-WHOLE.md stays'] },
  { id: 'T-WIKI', doc: '[[closed/T-WIKI]]', want: ['KEEP closed/T-WIKI.md named by docs/T-WIKI.txt'] },
  { id: 'T-WIKIOLD', doc: '[[progress/T-WIKIOLD]]', want: ['KEEP closed/T-WIKIOLD.md named by docs/T-WIKIOLD.txt'] },
  { id: 'T-BARE', specs: { '-spec.md': 'x' }, doc: 'why: T-BARE, see specs/T-BARE-spec', want: ['DELETE closed/T-BARE.md', 'KEEP specs/T-BARE-spec.md named by docs/T-BARE.txt'] },
  { id: 'T-OWNER', specs: { '-SPLIT-spec.md': 'x' }, want: ['DELETE closed/T-OWNER.md'] },
  { id: 'T-LISTED', want: ['DELETE closed/T-LISTED.md', 'ROW board.md:4 T-LISTED'] },
  { id: 'T-PRE', want: ['DELETE closed/T-PRE.md'] },
  { id: 'T-SECRET', specs: { '-spec.md': 'x' }, want: ['DELETE closed/T-SECRET.md', 'KEEP specs/T-SECRET-spec.md named by .claude/features/todo/T-PRIVATE.md'] },
  { id: 'T-NODATE', day: 'soon', want: [] },
  { id: 'T-REOPENED', want: [] },
];
function retentionRepo() {
  const dir = fresh(), features = join(dir, '.claude/features'), file = (id) => `.claude/features/closed/${id}.md`;
  put(features, {
    'prune.mjs': readFileSync(join(SKILL_DIR, 'templates/prune.mjs'), 'utf8'), '.kit.json': '{"keepClosed": 1}',
    'board.md': '| id | title |\n|---|---|\n| [T-OPEN](progress/T-OPEN.md) | after T-LISTED |\n| `T-LISTED` | closed/T-LISTED.md |\n',
    'closed/T-NEW.md': record('T-NEW', '2026-02-01', 'follows closed/T-LISTED.md'), 'specs/T-NEW/shot.png': 'x', 'specs/T-NEW-spec.md': 'x',
    'progress/T-OPEN.md': record('T-OPEN', OLD_DAY, 'after T-NAMED'), 'specs/T-OPEN/shot.png': 'x', 'specs/T-OPEN-spec.md': '[base](T-SIBLING-spec.md)',
    'todo/T-PRE-LONG.md': record('T-PRE-LONG', OLD_DAY), 'specs/T-PRE-LONG-spec.md': 'x', 'specs/notes.md': 'x', 'todo/T-REOPENED.md': record('T-REOPENED', OLD_DAY),
  });
  put(dir, { 'docs/linked.md': record('T-LINK', OLD_DAY), '.gitignore': 'T-IGNORED.md\nT-PRIVATE.md\n', 'README.md': 'closed/ and specs/T-* hold tasks\n' });
  const write = (r) => { if (r.link) symlinkSync(r.link, join(dir, file(r.id))); else put(dir, { [file(r.id)]: record(r.id, r.day ?? OLD_DAY) }); };
  for (const r of ROWS) {
    if (!r.late) write(r);
    put(features, Object.fromEntries(Object.entries(r.specs ?? {}).map(([k, v]) => [`specs/${r.id}${k}`, v])));
    if (r.doc) put(dir, { [`docs/${r.id}.txt`]: r.doc });
  }
  put(features, { 'todo/T-PRIVATE.md': 'base: specs/T-SECRET-spec.md\n' });
  commit(dir);
  for (const r of ROWS) {
    if (r.late) write(r);
    if (r.lateDoc) put(dir, { [`docs/${r.id}.txt`]: r.lateDoc });
    if (r.dirty) { edit(join(dir, file(r.id)), (t) => `${t}more\n`); r.dirty(dir, file(r.id)); }
  }
  return dir;
}
const PRUNED = retentionRepo();
const copy = () => { const dir = fresh(); cpSync(PRUNED, dir, { recursive: true, verbatimSymlinks: true }); return dir; };
const prune = (dir, args = [], env = {}) => new Promise((done) => {
  execFile(process.execPath, [join(dir, '.claude/features/prune.mjs'), ...args], { env: { ...process.env, ...env } }, (e, out, err) => done({ rc: e ? e.code : 0, out: out.trimEnd().split('\n'), err: err.trim() }));
});
const listed = (out) => out.filter((l) => /^(DELETE|KEEP|ROW) /.test(l)).map((l) => l.replace(/^(DELETE .*) \d+ KB$/, '$1')).sort();

describe('prune.mjs', { concurrency: true }, () => {
test('GIVEN one closed task per never-delete rule WHEN prune runs dry THEN each is kept with its reason and nothing changes', async () => {
  const dir = copy(), before = tree(dir), index = readFileSync(join(dir, '.git/index')), r = await prune(dir);
  assert.deepEqual([r.rc, listed(r.out), changed(before, tree(dir)), readFileSync(join(dir, '.git/index')).equals(index)], [0, ROWS.flatMap((t) => t.want).sort(), [], true], r.err);
});

const ASSETS = ['specs/T-CLEAN-shot.png', 'specs/T-WHOLE-shot.png', 'specs/T-NEW/', 'specs/T-NEW/shot.png'];
for (const [name, args, more] of [['--apply', ['--apply'], []], ['--apply --assets', ['--apply', '--assets'], ASSETS]]) test(`GIVEN the same board WHEN prune ${name} THEN exactly the listed files and emptied folders go`, async () => {
  const dir = copy(), before = tree(dir), r = await prune(dir, args), gone = [...ROWS.flatMap((t) => t.want).filter((l) => l.startsWith('DELETE ')).map((l) => l.slice(7)), ...more];
  assert.deepEqual([r.rc, changed(before, tree(dir))], [0, gone.map((p) => `-.claude/features/${p}`).sort()], r.err);
});

test('GIVEN a hostile Git environment WHEN prune runs THEN it gives the same answer', async () => {
  const dir = copy(), config = { 'color.ui': 'always', 'color.grep': 'always', 'grep.lineNumber': 'true', 'grep.column': 'true', 'grep.patternType': 'perl', 'status.relativePaths': 'true', 'status.branch': 'true' };
  const env = { GIT_DIR: join(BASE, '.git'), GIT_WORK_TREE: BASE, GIT_CONFIG_COUNT: String(Object.keys(config).length) };
  Object.entries(config).forEach(([k, v], i) => { env[`GIT_CONFIG_KEY_${i}`] = k; env[`GIT_CONFIG_VALUE_${i}`] = v; });
  const [noisy, plain] = await Promise.all([prune(dir, [], env), prune(dir)]);
  assert.deepEqual(noisy, plain, 'output with a foreign GIT_DIR and noisy config');
});

test('GIVEN each source of the limit WHEN plan runs THEN only a whole number starts a deletion list', () => {
  const project = fresh(), dir = join(project, '.claude/features');
  put(dir, { 'board.md': '', 'closed/T-A.md': record('T-A', OLD_DAY), 'closed/T-B.md': record('T-B', '2026-02-01') });
  commit(project);
  const limit = (json, options) => { rmSync(join(dir, '.kit.json'), { force: true }); if (json !== null) put(dir, { '.kit.json': json }); const p = plan(dir, options); return [p.keep, p.old.length > 0]; };
  assert.deepEqual([limit(null), limit('{'), limit('{}'), limit('{"keepClosed": "all"}'), limit('{"keepClosed": "1"}'), limit('{"keepClosed": -1}'), limit('{"keepClosed": 1}', { keep: 'all' }), limit('{"keepClosed": 1}'), limit(null, { keep: 1 })],
    [...Array(7).fill(['all', false]), [1, true], [1, true]], 'keep and whether OLD is filled');
});

test('GIVEN a failing Git or no repository WHEN prune --apply THEN rc 1 and nothing is deleted', async () => {
  const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
  const stub = (when, then) => { const bin = fresh(); writeFileSync(join(bin, 'git'), `#!/bin/sh\ncase " $* " in *" ${when} "*) ${then} ;; esac\nexec "${real}" "$@"\n`); chmodSync(join(bin, 'git'), 0o755); return { PATH: `${bin}${delimiter}${process.env.PATH}` }; };
  const rows = [...['rev-parse', 'grep', 'status', 'ls-files'].map((c) => [c, stub(c, 'exit 3')]), ['unreadable file', stub('grep', 'echo "error: cannot read x" >&2; exit 0')], ['no git', { PATH: fresh() }], ['no repository', {}]];
  const got = await Promise.all(rows.map(async ([name, env]) => {
    const dir = copy();
    if (name === 'no repository') rmSync(join(dir, '.git'), { recursive: true });
    const before = tree(dir), r = await prune(dir, ['--apply', '--assets', '--keep', '0'], env);
    return [name, r.rc, r.err.startsWith('ERROR git '), changed(before, tree(dir))];
  }));
  assert.deepEqual(got, rows.map(([name]) => [name, 1, true, []]), 'rc, message and tree per failure');
});

test('GIVEN an unknown option WHEN prune THEN usage and rc 2', async () => {
  const runs = await Promise.all([['--keep'], ['--keep', '-1'], ['--force']].map((args) => prune(PRUNED, args)));
  assert.deepEqual(runs.map((r) => r.rc), [2, 2, 2], 'rc per row');
});
});
