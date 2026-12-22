#!/usr/bin/env node
// board.mjs and migrate.mjs on temp projects: install, upgrade and move of old boards, a kill before every write, parking, removal.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs, { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, test } from 'node:test';

// Before the import: both scripts copy the environment for their git calls when they load.
Object.assign(process.env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: '/dev/null' });
for (const who of ['AUTHOR', 'COMMITTER']) Object.assign(process.env, { [`GIT_${who}_NAME`]: 't', [`GIT_${who}_EMAIL`]: 't@example.com' });
const { run } = await import('../scripts/board.mjs');

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'task-board-')));
after(() => rmSync(TMP, { recursive: true, force: true }));

const VARS = { repoName: 'shop', domains: ['API', 'WEB'], lang: 'English', domainAgents: [{ agent: 'api-expert', domains: ['API'], specialty: 'REST | SQL' }] };
const ENTRIES = ['agents/task-tracker.md', 'skills/task-board/SKILL.md', 'skills/task-spec/SKILL.md', 'rules/tasks.md'];
const F = 'features/', TRACKER = `${F}TRACKER.md`, KIT = `${F}.kit.json`, BOARD = `${F}board.md`;
const UNIT = [TRACKER, `${F}tasks.mjs`, ...ENTRIES], TEMPLATES = [`${F}templates/spec.md`, `${F}templates/task.md`], WRITTEN = [`${F}.gitignore`, KIT, BOARD, ...UNIT, ...TEMPLATES];
const NEXT = 'next: /brewtools:task-board-setup';
const now = new Date(), TODAY = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`, COPIES = `${F}archive/KIT-${TODAY}`;
const SKIPPED = `task-board-setup removed ${TODAY}\n`;

let count = 0;
const fresh = () => { const dir = join(TMP, `p${++count}`); mkdirSync(dir); return dir; };
function put(root, files) {
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); }
}
const git = (dir, ...args) => { const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' }); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`); return r.stdout; };
const commit = (dir) => { if (!existsSync(join(dir, '.git'))) git(dir, 'init', '-q', '--template='); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x', '--allow-empty'); };
// Every file with its text; empty folders are left out, Git does not know them either.
function tree(root, rel = '') {
  return Object.fromEntries(readdirSync(join(root, rel), { withFileTypes: true }).filter((e) => e.name !== '.git').flatMap((e) => {
    const path = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) return Object.entries(tree(root, path));
    return [[path, e.isSymbolicLink() ? `-> ${readlinkSync(join(root, path))}` : readFileSync(join(root, path), 'utf8')]];
  }));
}
const pick = (files, test) => Object.fromEntries(Object.entries(files).filter(([p]) => test(p)));
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((p) => a[p] !== b[p]).map((p) => `${!(p in a) ? '+' : !(p in b) ? '-' : '~'}${p}`).sort();
const varsFile = (vars) => { const file = join(TMP, `vars${++count}.json`); writeFileSync(file, typeof vars === 'string' ? vars : JSON.stringify(vars)); return file; };
const project = (dir) => ({ dir, root: join(dir, '.claude'), at: (p) => join(dir, '.claude', p) });
const copyOf = (base) => { const dir = fresh(); cpSync(base, dir, { recursive: true }); return project(dir); };
const edit = (path, change) => writeFileSync(path, change(readFileSync(path, 'utf8')));
const drop = ({ at }, ...paths) => paths.forEach((p) => rmSync(at(p), { recursive: true }));
const stateOf = (dir) => run(['status', dir]).out.slice(-2);
const kitOf = ({ at }) => JSON.parse(readFileSync(at(KIT), 'utf8'));

// A committed board of today with one task; every case works on its own copy.
const TASK = '---\nid: T-API-ONE\ntitle: One\nstatus: todo\n---\nmine\n';
const BASE = fresh();
git(BASE, 'init', '-q', '--template=');
assert.equal(run(['install', BASE, '--vars', varsFile(VARS), '--apply']).rc, 0, 'fixture install');
put(join(BASE, '.claude'), { [`${F}tasks/T-API-ONE/T-API-ONE.md`]: TASK, 'agents/other.md': 'foreign\n' });
assert.equal(run(['upgrade', BASE, '--apply']).rc, 0, 'fixture board');
commit(BASE);
const live = () => copyOf(BASE);

// ---- an invented board of kit 6.5: no record, every kind of file and link

const head = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`.trimEnd()).join('\n')}\n---\n`;
const OLD = {
  'agents/task-tracker.md': '---\nname: task-tracker\ngenerated_by: "brewtools:task-board-setup"\n---\nold agent\n', 'skills/task-board/SKILL.md': 'old skill\n', 'rules/tasks.md': 'old rule\n',
  [TRACKER]: 'old rules\n', [`${F}TASK_TEMPLATE.md`]: 'old template\n', [`${F}PROGRESS.md`]: 'session\n', [`${F}INDEX.md`]: 'index\n', [`${F}METHODOLOGY.md`]: 'Run it: [tracker](TRACKER.md), [vat](closed/BUG-API-VAT.md)\n',
  [`${F}STATUS.md`]: 'See [pay](progress/T-API-PAY.md#now) and `.claude/features/specs/T-API-PAY-design.md`\n', [`${F}closed/.gitkeep`]: '', [`${F}backlog/README.md`]: 'inbox\n',
  [`${F}backlog/dark-mode.md`]: '# Dark mode: later\n\nAsked twice.\n', [`${F}backlog/T-WEB-IDEA.md`]: `${head({ id: 'T-WEB-IDEA', title: 'Idea', status: 'backlog', updated: '2026-02-01' })}Maybe.\n`,
  [`${F}todo/T-API-REFUNDS.md`]: `${head({ id: 'T-API-REFUNDS', title: '"Refunds"', status: 'todo      # backlog | todo', priority: 'P1    # P1 (now)', owner: '     # empty in todo', parent: 'EPIC-PAY', spec: 'pending', links: '[specs/T-API-PAY-spec.md, .claude/features/progress/T-API-PAY.md]' })}
[pay](../progress/T-API-PAY.md) [code](../../../src/pay.mjs) [board](../board.md) [log](../PROGRESS.md) [gone](nothing.md) [web](https://a.b/todo/x.md)\nThe spec will be \`.claude/features/specs/T-API-REFUNDS-spec.md\`; todo/pay.mjs stays.\n`,
  [`${F}todo/EPIC-PAY.md`]: `${head({ id: 'EPIC-PAY', title: 'Payments', status: 'todo', updated: '2026-03-01' })}[map](<../specs/T-API-PAY-flow (new) map.md>) <img src="../specs/T-API-PAY-flow 1.png"> https://a.b/blob/1a/.claude/features/todo/EPIC-PAY.md\n`,
  [`${F}progress/T-API.md`]: `${head({ id: 'T-API', title: 'Api', status: 'progress', spec: 'design-only' })}Old spec: ../specs/T-API.md\nTimer: CronCreate hourly\n`,
  [`${F}progress/T-API-PAY.md`]: `${head({ id: 'T-API-PAY', title: 'Pay', status: 'progress', spec: 'full' })}Read T-API-PAY-design.md and [flow](../specs/T-API-PAY-assets/flow.png).\n`,
  [`${F}closed/BUG-API-VAT.md`]: `${head({ id: 'BUG-API-VAT', title: 'Vat', status: 'closed', updated: '2026-04-05', spec: 'none' })}Done.\n`,
  [`${F}specs/T-API.md`]: 'api spec, see ../backlog/dark-mode.md\n', [`${F}specs/T-API-PAY-spec.md`]: 'Task: [T](../progress/T-API-PAY.md), design: [D](T-API-PAY-design.md)\n', [`${F}specs/T-API-PAY-design.md`]: 'pay design\n',
  [`${F}specs/T-API-PAY-assets/flow.png`]: 'png\n', [`${F}specs/T-API-PAY-flow (new) map.md`]: 'map\n', [`${F}specs/T-API-PAY-flow 1.png`]: 'one\n', [`${F}specs/house-style.md`]: 'For [all](../todo/)\n', [`${F}specs/T-API-LATER-spec.md`]: 'owner unknown\n', [`${F}specs/SPEC_TEMPLATE.md`]: 'old spec template\n',
  [BOARD]: `---\ndoc_type: llm\n---\n\n# Shop Board\n\n> List. Rules: [\`TRACKER.md\`](TRACKER.md), new task: [\`TASK_TEMPLATE.md\`](TASK_TEMPLATE.md).\n\n## Overall status\n\n- **Live:** (set on first close)\n- **Counts:** backlog \`2\` | todo \`2\`\n- **Focus:** [pay](progress/T-API-PAY.md)
\n## Progress (WIP)\n\n| id | title | prio | owner | file |\n|---|---|---|---|---|\n| T-API-PAY | Pay | P1 | ann | [file](progress/T-API-PAY.md) |\n| T-WEB-CART | Cart \\| basket | P2 | bob | -- |\n\nFreeze until Friday.
\n## Backlog (ungroomed)\n\n2 items\n\n| id |\n|---|\n| T-WEB-IDEA |\n| T-WEB-GONE |\n\n## Closed (recent)\n\n| id | title | closed in | file |\n|---|---|---|---|\n| \`T-WEB-OLD\` | Old one | v1.2 | -- |
\n## Services\n\n| id | owner |\n|---|---|\n| SVC-ONE | ann |\n\nStyle: [house](specs/house-style.md).\n`,
};
const row = (id, title, status, more, line) => `---\nid: ${id}\ntitle: ${JSON.stringify(title)}\nstatus: ${status}\n${more}---\n\n## Context\n\nThe old board had no file for this task, only this row:\n\n> ${line}\n`;
const T = `${F}tasks/`;
const MOVED = {
  [`${F}STATUS.md`]: 'See [pay](tasks/T-API-PAY/T-API-PAY.md#now) and `.claude/features/tasks/T-API-PAY/design.md`\n',
  [`${F}commons/METHODOLOGY.md`]: 'Run it: [tracker](../TRACKER.md), [vat](../tasks/BUG-API-VAT/BUG-API-VAT.md)\n', [`${F}commons/house-style.md`]: 'For [all](../tasks/)\n', [`${F}commons/T-API-LATER-spec.md`]: 'owner unknown\n',
  [`${T}T-DARK-MODE/T-DARK-MODE.md`]: '---\nid: T-DARK-MODE\ntitle: "Dark mode: later"\nstatus: backlog\n---\n\n# Dark mode: later\n\nAsked twice.\n', [`${T}T-WEB-IDEA/T-WEB-IDEA.md`]: `${head({ id: 'T-WEB-IDEA', title: 'Idea', status: 'backlog' })}Maybe.\n`,
  [`${T}T-API-REFUNDS/T-API-REFUNDS.md`]: `${head({ id: 'T-API-REFUNDS', title: '"Refunds"', status: 'todo', priority: 'P1', owner: '', epic: 'EPIC-PAY', spec: 'short', links: '[tasks/T-API-PAY/spec.md, .claude/features/tasks/T-API-PAY/T-API-PAY.md]' })}
[pay](../T-API-PAY/T-API-PAY.md) [code](../../../../src/pay.mjs) [board](../../board.md) [log](../../${COPIES.slice(F.length)}/features/PROGRESS.md) [gone](nothing.md) [web](https://a.b/todo/x.md)\nThe spec will be \`.claude/features/tasks/T-API-REFUNDS/spec.md\`; todo/pay.mjs stays.\n`,
  [`${T}EPIC-PAY/EPIC-PAY.md`]: `${head({ id: 'EPIC-PAY', title: 'Payments', status: 'todo' })}[map](<../T-API-PAY/flow (new) map.md>) <img src="../T-API-PAY/flow 1.png"> https://a.b/blob/1a/.claude/features/todo/EPIC-PAY.md\n`,
  [`${T}T-API/T-API.md`]: `${head({ id: 'T-API', title: 'Api', status: 'progress', spec: 'full' })}Old spec: spec.md\nTimer: CronCreate hourly\n`, [`${T}T-API/spec.md`]: 'api spec, see ../T-DARK-MODE/T-DARK-MODE.md\n',
  [`${T}T-API-PAY/T-API-PAY.md`]: `${head({ id: 'T-API-PAY', title: 'Pay', status: 'progress', spec: 'full' })}Read design.md and [flow](assets/flow.png).\n`,
  [`${T}T-API-PAY/spec.md`]: 'Task: [T](T-API-PAY.md), design: [D](design.md)\n', [`${T}T-API-PAY/design.md`]: 'pay design\n', [`${T}T-API-PAY/assets/flow.png`]: 'png\n', [`${T}T-API-PAY/flow (new) map.md`]: 'map\n', [`${T}T-API-PAY/flow 1.png`]: 'one\n',
  [`${T}BUG-API-VAT/BUG-API-VAT.md`]: `${head({ id: 'BUG-API-VAT', title: 'Vat', status: 'closed', closed: '2026-04-05', spec: 'none' })}Done.\n`,
  [`${T}T-WEB-CART/T-WEB-CART.md`]: row('T-WEB-CART', 'Cart | basket', 'progress', 'priority: "P2"\nowner: "bob"\n', '| T-WEB-CART | Cart \\| basket | P2 | bob | -- |'),
  [`${T}T-WEB-OLD/T-WEB-OLD.md`]: row('T-WEB-OLD', 'Old one', 'closed', 'note: "v1.2"\n', '| `T-WEB-OLD` | Old one | v1.2 | -- |'),
};
const SAVED = ['agents/task-tracker.md', 'skills/task-board/SKILL.md', 'rules/tasks.md', ...['TRACKER.md', 'TASK_TEMPLATE.md', 'PROGRESS.md', 'INDEX.md', 'backlog/README.md', 'specs/SPEC_TEMPLATE.md', 'board.md'].map((p) => F + p)];
const SMALL = { [ENTRIES[0]]: OLD[ENTRIES[0]], [BOARD]: '# B\n', [`${F}todo/T-SMALL.md`]: 'x\n' };
const tasksInGit = (b) => { git(b.dir, 'add', '-A'); return git(b.dir, 'ls-files', '.claude/features').split('\n').filter((p) => p.endsWith('T-SMALL.md')); };
// What the kit has recorded since 7.0 for a text without version stamps.
const hashOf = (text) => createHash('sha256').update(text.replace(/^.*brewcode-meta: .*\n/m, '')).digest('hex');
const aroundBlock = (text) => text.replace(/<!-- tasks:begin[^]*tasks:end -->/, '[block]');
const oldBoard = (files = OLD, tracked = false) => { const dir = fresh(); put(join(dir, '.claude'), files); put(dir, { 'src/pay.mjs': 'x' }); if (tracked) commit(dir); return project(dir); };

describe('install', () => {
  test('GIVEN an empty project WHEN install THEN exactly the kit is written, status finds nothing to do and the script works', () => {
    const b = project(fresh()), dry = run(['install', b.dir, '--vars', varsFile(VARS)]), unwritten = tree(b.dir), r = run(['install', b.dir, '--vars', varsFile(VARS), '--apply']), files = tree(b.root), kit = JSON.parse(files[KIT]);
    const add = spawnSync('node', [b.at(`${F}tasks.mjs`), 'add', 'T-API-X', 'X'], { encoding: 'utf8' });
    assert.deepEqual({ dry: [dry.rc, dry.out.at(-1), unwritten], rc: r.rc, files: Object.keys(files).sort(), slots: pick(files, (p) => p.endsWith('.md') && !TEMPLATES.includes(p) && /\{\{/.test(files[p])), limits: [kit.cap, kit.archive], vars: kit.vars, recorded: Object.keys(kit.files).sort(),
      agents: files[ENTRIES[2]].includes('| `api-expert` | API | REST \\| SQL |'), state: stateOf(b.dir), add: [add.status, add.stdout.split('\n')[0]] },
    { dry: [0, 'Dry run, nothing written. Add --apply.', {}], rc: 0, files: [...WRITTEN].sort(), slots: {}, limits: [30, 'all'], vars: VARS, recorded: [...UNIT, ...TEMPLATES].sort(), agents: true, state: ['state=live', 'next: nothing to do'], add: [0, 'ADDED T-API-X todo P2'] }, r.out.join('\n'));
  });

  test('GIVEN recorded agents or none WHEN install THEN /task-spec has their table or nothing in its place, and Plan comes after the project agents of today', () => {
    const got = [VARS, { ...VARS, domainAgents: [] }].map((vars) => {
      const b = project(fresh()), { rc } = run(['install', b.dir, '--vars', varsFile(vars), '--apply']);
      const [, before, step] = /^## 3\..*\n([^]*?)^1\. (.*)$/m.exec(readFileSync(b.at(ENTRIES[2]), 'utf8'));
      return [rc, before.trim(), /table above.*project agent.*`Plan`/.test(step)];
    });
    assert.deepEqual(got, [[0, '| agent | domains | specialty |\n|---|---|---|\n| `api-expert` | API | REST \\| SQL |', true], [0, '', true]], 'rc, text before step 1, order of the choice');
  });

  test('GIVEN wrong arguments or values WHEN a mode runs THEN usage is rc 2, a bad value rc 1, and nothing is written', () => {
    const rows = [
      [2, 'usage: ', []], [2, 'usage: ', ['frobnicate', '.']], [2, 'usage: ', ['install']], [2, 'usage: ', ['status', '.', '--force']], [2, 'usage: ', ['upgrade', '.', '--take', 'all']], [2, 'usage: ', ['install', '.', '--vars']], [2, 'usage: ', ['upgrade', '.', '--unignore']],
      [1, 'is not a directory', ['install', './nothing']], [1, 'unknown key "domain"', { ...VARS, domain: [] }], [1, 'domain "api"', { domains: ['api'] }], [1, 'wrong type', { lang: 1 }], [1, 'unknown key "agents"', { domainAgents: [{ agents: 'x' }] }],
      [1, 'must be a JSON object', '[]'], [1, 'slot left', { repoName: '{{X}}' }], [1, 'JSON', '{'],
    ];
    const got = rows.map(([, text, args]) => {
      const dir = fresh(), r = run(Array.isArray(args) ? args.map((a) => a.replace(/^\.(?=\/|$)/, dir)) : ['install', dir, '--vars', varsFile(args), '--apply']);
      return [r.rc, r.out.join('\n').includes(text), tree(dir)];
    });
    assert.deepEqual(got, rows.map(([rc]) => [rc, true, {}]), 'rc, message and tree per row');
  });

  for (const [name, prepare, message] of [
    ['a board', (b) => put(b.root, OLD), 'already there: a board. Run upgrade'],
    ['a rule of its own', (b) => put(b.root, { 'rules/tasks.md': 'x' }), 'already there: rules/tasks.md. Files of your own'],
    ['a specs folder of its own', (b) => put(b.root, { [`${F}specs/login.md`]: 'x' }), 'already there: features/specs/login.md. Files of your own'],
    ['a board.md that is not ours', (b) => put(b.root, { [BOARD]: 'x' }), 'is not a board of this kit'],
    ['a symlinked board.md', (b) => { put(b.root, { ...OLD, 'real.md': 'x' }); drop(b, BOARD); symlinkSync('../real.md', b.at(BOARD)); }, 'is not a board of this kit'],
    ['a parked agent of ours', (b) => put(b.root, { [`${ENTRIES[0]}.disabled`]: OLD[ENTRIES[0]] }), 'enable first, then install'],
    ['a symlinked skills folder', (b) => { mkdirSync(b.root); mkdirSync(join(b.dir, 'elsewhere')); symlinkSync('../elsewhere', b.at('skills')); }, 'is a symlink'],
  ]) test(`GIVEN ${name} WHEN install THEN it is refused and the tree stays`, () => {
    const b = project(fresh());
    prepare(b);
    const before = tree(b.dir), r = run(['install', b.dir, '--apply']);
    assert.deepEqual([r.rc, r.out.at(-1).includes(message), tree(b.dir)], [1, true, before], r.out.at(-1));
  });

  for (const [name, env] of [['the folder of the active profile', (dir) => ({ CLAUDE_CONFIG_DIR: join(dir, '.claude') })], ['HOME while another profile is active', (dir) => ({ HOME: dir, CLAUDE_CONFIG_DIR: TMP })]]) test(`GIVEN ${name} WHEN install THEN it is refused`, () => {
    const dir = fresh(), was = { ...process.env };
    mkdirSync(join(dir, '.claude'));
    Object.assign(process.env, env(dir));
    const r = run(['install', dir, '--apply']);
    for (const key of ['HOME', 'CLAUDE_CONFIG_DIR']) if (was[key] === undefined) delete process.env[key]; else process.env[key] = was[key];
    assert.deepEqual([r.rc, /is your Claude Code profile/.test(r.out.at(-1)), readdirSync(join(dir, '.claude'))], [1, true, []], r.out.at(-1));
  });

  test('GIVEN a repository and its linked worktree WHEN install THEN both boards carry the name of the repository', () => {
    const shop = join(fresh(), 'shop');
    mkdirSync(shop);
    commit(shop);
    git(shop, 'worktree', 'add', '-q', '../shop-fix');
    const got = [shop, join(dirname(shop), 'shop-fix')].map((dir) => [run(['install', dir, '--apply']).rc, readFileSync(join(dir, '.claude', BOARD), 'utf8').split('\n')[0], kitOf(project(dir)).vars.repoName, kitOf(project(dir)).archive]);
    assert.deepEqual(got, Array(2).fill([0, '# shop task board', 'shop', 30]), 'rc, title, recorded name and limit');
  });

  test('GIVEN leftovers of a killed install, one with another text, WHEN status and install THEN the job is finished and that text is saved', () => {
    const b = live();
    drop(b, 'features');
    edit(b.at(ENTRIES[0]), (t) => `${t}other vars\n`);
    const other = readFileSync(b.at(ENTRIES[0]), 'utf8'), state = stateOf(b.dir), r = run(['install', b.dir, '--vars', varsFile(VARS), '--apply']), files = tree(b.root);
    assert.deepEqual([state, r.rc, Object.keys(files).sort(), files[`${COPIES}/${ENTRIES[0]}`], stateOf(b.dir)],
      [['state=partial', `${NEXT} install`], 0, [...WRITTEN, 'agents/other.md', `${COPIES}/${ENTRIES[0]}`].sort(), other, ['state=live', 'next: nothing to do']], r.out.join('\n'));
  });
});

describe('move of an old board', () => {
  test('GIVEN METHODOLOGY.md of kit 7 WHEN upgrade THEN it leaves the board while each line is the kit\'s, and moves to commons/ once edited', () => {
    const text = `---\ndoc_type: llm\n---\n\n# shop task methodology\n\nHow work in each domain is reviewed and checked. A task takes its row at the start of work. Only commands that were run once; a missing check is written as a gap.\n\n| Domain | Instructions | Review | Checks |\n|---|---|---|---|\n| API | -- | a \\| b | npm test |\n| WEB | -- | -- | missing |\n`;
    const methods = [{ domain: 'API', instructions: '', review: 'a | b', checks: 'npm test' }], COPY = `${COPIES}/${F}METHODOLOGY.md`, COMMON = `${F}commons/METHODOLOGY.md`;
    const got = [text, text.replace(/\n/g, '\r\n'), `${text}\nAsk Ann first.\n`, text.replace('missing |', 'npm run e2e |')].map((written) => {
      const b = oldBoard({ ...SMALL, [`${F}todo/T-SMALL.md`]: '[how](../METHODOLOGY.md)\n', [`${F}METHODOLOGY.md`]: written, [KIT]: JSON.stringify({ content_version: '7.0.0', keepClosed: 10, vars: { ...VARS, methods }, files: {} }) }), r = run(['upgrade', b.dir, '--apply']), files = tree(b.root);
      return [r.rc, [`${F}METHODOLOGY.md`, COPY, COMMON].filter((p) => files[p] === written), /\((.*)\)/.exec(files[`${T}T-SMALL/T-SMALL.md`])[1]];
    });
    const goes = [0, [COPY], `../../${COPY.slice(F.length)}`], moves = [0, [COMMON], '../../commons/METHODOLOGY.md'];
    assert.deepEqual(got, [goes, goes, moves, moves], 'rc, place and link per text');
  });

  test('GIVEN agents and skills that Git ignores, tracked or not, WHEN upgrade THEN the report names each file that still names an old place', () => {
    const b = oldBoard(SMALL), old = 'see .claude/features/todo/T-SMALL.md\n';
    put(b.dir, { 'docs/how.md': old, '.claude/agents/tracked.md': old, 'app.log': old });
    commit(b.dir);
    put(b.dir, { '.gitignore': '.claude/*\n!.claude/features/\n*.log\n', '.claude/skills/own/SKILL.md': old, 'docs/new.md': old, 'other.log': old });
    assert.deepEqual(run(['upgrade', b.dir]).out.filter((l) => l.startsWith('names')), ['names   5 project files still name old places: .claude/agents/tracked.md, .claude/skills/own/SKILL.md, app.log, docs/how.md, docs/new.md'], 'names line');
  });

  test('GIVEN a 6.5 board without a record WHEN upgrade THEN every task, spec, edit and working link is in the new layout, and a second run changes nothing', () => {
    const b = oldBoard(), before = tree(b.dir), dry = run(['upgrade', b.dir]), unwritten = changed(before, tree(b.dir)), r = run(['upgrade', b.dir, '--apply']), files = tree(b.root), again = run(['upgrade', b.dir, '--apply']);
    const block = readFileSync(join(SKILL_DIR, 'templates/board.md'), 'utf8').split('\n')[2];
    assert.deepEqual({ dry: [dry.rc, unwritten], rc: r.rc, moved: pick(files, (p) => !WRITTEN.includes(p) && !p.startsWith(COPIES)), saved: pick(files, (p) => p.startsWith(COPIES)), board: aroundBlock(files[BOARD]), again: [again.rc, again.out, changed(files, tree(b.root))], state: stateOf(b.dir) }, {
      dry: [0, []], rc: 0, moved: MOVED, saved: Object.fromEntries(SAVED.map((p) => [`${COPIES}/${p}`, OLD[p]])),
      board: `# Shop Board\n\n${block}\n\n## Overall status\n\n- **Focus:** [pay](tasks/T-API-PAY/T-API-PAY.md)\n\n[block]\n\n## Services\n\n| id | owner |\n|---|---|\n| SVC-ONE | ann |\n\nStyle: [house](commons/house-style.md).\n`,
      again: [0, ['current 8 of 8 kit files', 'Done.'], []], state: ['state=live', 'next: nothing to do'],
    }, r.out.join('\n'));
  });

  test('GIVEN the same board WHEN the dry run reports THEN it names what a person has to know', () => {
    const b = oldBoard(OLD, true);
    put(b.dir, { 'docs/how.md': 'see .claude/features/todo/T-API-REFUNDS.md\n' });
    const dir = COPIES.slice(F.length);
    assert.deepEqual(run(['upgrade', b.dir]).out, [
      `new     features/tasks.mjs, features/templates/task.md, features/templates/spec.md, skills/task-spec/SKILL.md`,
      `yours   features/TRACKER.md, agents/task-tracker.md, skills/task-board/SKILL.md, rules/tasks.md: edited, or from a kit without a record; replaced, the copies go to features/${dir}/`,
      `saved   features/TASK_TEMPLATE.md, features/backlog/README.md, features/specs/SPEC_TEMPLATE.md, features/PROGRESS.md, features/INDEX.md, features/board.md: old files of the kit, the copies go to features/${dir}/`,
      'move    7 task files (backlog 2, todo 2, progress 2, closed 1) -> tasks/<ID>/<ID>.md',
      'move    6 other files -> the folder of their task',
      'name    backlog/dark-mode.md -> T-DARK-MODE',
      'row     tasks made from board rows without a file: T-WEB-CART (progress), T-WEB-OLD (closed)',
      'text    2 lines between the old tables of board.md stay only in its copy: "Freeze until Friday.", "| T-WEB-GONE |"',
      'commons specs/T-API-LATER-spec.md -> commons/T-API-LATER-spec.md, specs/house-style.md -> commons/house-style.md, METHODOLOGY.md -> commons/METHODOLOGY.md',
      'links   22 old paths rewritten',
      'stays   not part of the kit: STATUS.md',
      'timers  1 open tasks name a session timer, which the kit no longer starts; one line in commons/METHODOLOGY.md brings it back for all: T-API',
      'write   features/.kit.json (cap 30, archive 30)', 'write   features/board.md',
      'names   1 project files still name old places: docs/how.md',
      'Dry run, nothing written. Add --apply.',
    ], 'report of the dry run');
  });

  test('GIVEN a board of kit 7 with a record WHEN upgrade THEN kit files as they were written go without a copy, an edited one is saved', () => {
    const kit = { [`${F}prune.mjs`]: 'prune\n', [`${F}TASK_TEMPLATE.md`]: 'form\n', [TRACKER]: 'rules\n', [ENTRIES[0]]: 'agent\n', [ENTRIES[1]]: 'skill\n', [ENTRIES[3]]: 'rule\n' };
    const b = oldBoard({ ...kit, [BOARD]: '# Board\n', [KIT]: JSON.stringify({ content_version: '7.0.0', keepClosed: 10, vars: { ...VARS, spec: false }, files: Object.fromEntries(Object.entries(kit).map(([p, t]) => [p, hashOf(t)])) }) });
    edit(b.at(`${F}prune.mjs`), (t) => `${t}mine\n`);
    const state = run(['status', b.dir]).out.slice(-4), r = run(['upgrade', b.dir, '--apply']), files = tree(b.root);
    assert.deepEqual([state, r.rc, Object.keys(files).sort(), files[`${COPIES}/${F}prune.mjs`], stateOf(b.dir)], [
      ['  update: features/TRACKER.md, agents/task-tracker.md, skills/task-board/SKILL.md, rules/tasks.md', '  new: features/tasks.mjs, features/templates/task.md, features/templates/spec.md, skills/task-spec/SKILL.md', 'state=live', `${NEXT} upgrade`],
      0, [...WRITTEN, `${COPIES}/${BOARD}`, `${COPIES}/${F}prune.mjs`].sort(), 'prune\nmine\n', ['state=live', 'next: nothing to do']], r.out.join('\n'));
  });

  test('GIVEN odd names, twins and a dangling link in Git WHEN upgrade THEN every file has its own place and the report names what lies beside', () => {
    const at = (id, status, updated, body) => `${head({ id, title: id, status, updated })}${body}\n`, b = oldBoard({ [ENTRIES[0]]: OLD[ENTRIES[0]], [BOARD]: '# B\n',
      [`${F}todo/T-X.md`]: at('T-X', 'todo', '2026-01-01', 'older twin'), [`${F}progress/T-X.md`]: at('T-X', 'progress', '2026-02-01', 'newer twin'), [`${F}specs/T-X.md`]: 'one\n', [`${F}specs/T-X-spec.md`]: 'two\n',
      [`${F}backlog/big photos.md`]: 'idea one\n', [`${F}backlog/T-BIG-PHOTOS.md`]: at('T-BIG-PHOTOS', 'backlog', '', 'another idea'), [`${F}backlog/идея.md`]: 'text\n', [`${F}backlog/named.md`]: at('T-NAMED', 'backlog', '', 'own id'),
      [`${F}closed/2025/T-Y.md`]: at('T-Y', 'closed', '2025-01-01', 'nested'), [`${F}progress/T-X-shot.png`]: 'png\n', [`${F}todo/my-own.md`]: 'accepted\n', [`${F}todo/README.md`]: 'about ../backlog/нет.md\n',
      [`${F}specs/T-X/T-X-flow.md`]: 'id twice\n', [`${F}specs/T-X-2-spec.md`]: 'of a gone task\n', [`${F}specs/T-X-local/a.txt`]: 'in Git\n', [`${F}specs/T-X-b.tmp`]: 'in Git too\n' });
    symlinkSync('../nowhere.md', b.at(`${F}gone.md`));
    commit(b.dir);
    const r = run(['upgrade', b.dir, '--apply']), files = pick(tree(b.root), (p) => /^features\/(tasks|commons)\//.test(p)), body = Object.fromEntries(Object.entries(files).map(([p, t]) => [p.slice(F.length), t.trimEnd().split('\n').at(-1)]));
    assert.deepEqual([r.rc, body, r.out.filter((l) => /^(name|beside)/.test(l))], [0, {
      'commons/README.md': 'about ../backlog/нет.md', 'commons/T-X-2-spec.md': 'of a gone task', 'tasks/T-X/flow.md': 'id twice', 'tasks/T-X/shared/a.txt': 'in Git', 'tasks/T-X/b.temp': 'in Git too', 'tasks/T-X/T-X.md': 'newer twin', 'tasks/T-X/T-X.md.old': 'older twin', 'tasks/T-X/spec.md': 'two', 'tasks/T-X/spec.md.old': 'one', 'tasks/T-X/shot.png': 'png', 'tasks/T-Y/T-Y.md': 'nested',
      'tasks/T-BIG-PHOTOS/T-BIG-PHOTOS.md': 'another idea', 'tasks/T-BIG-PHOTOS-2/T-BIG-PHOTOS-2.md': 'idea one', 'tasks/T-IDEA/T-IDEA.md': 'text', 'tasks/T-NAMED/T-NAMED.md': 'own id', 'tasks/my-own/my-own.md': 'accepted',
    }, ['name    backlog/big photos.md -> T-BIG-PHOTOS-2, backlog/named.md -> T-NAMED, backlog/идея.md -> T-IDEA, specs/T-X-b.tmp -> tasks/T-X/b.temp, specs/T-X-local/a.txt -> tasks/T-X/shared/a.txt',
      'beside  todo/T-X.md (todo) -> tasks/T-X/T-X.md.old: tasks/T-X/T-X.md (progress) is there already', 'beside  specs/T-X.md -> tasks/T-X/spec.md.old: tasks/T-X/spec.md is there already']], r.out.join('\n'));
  });

  test('GIVEN another encoding, a byte order mark, CRLF, an empty closing date and a script WHEN upgrade THEN bytes, line ends and the mode stay', () => {
    const b = oldBoard({ ...SMALL, [`${F}specs/T-SMALL-notes.md`]: Buffer.from('\xcf\xf0\xe8 [t](../todo/T-SMALL.md)\n', 'latin1'), [`${F}todo/T-BOM.md`]: '\uFEFF---\nid: T-BOM\ntitle: Mark\n---\nx\n', [`${F}closed/T-CR.md`]: '---\r\nid: T-CR\r\ntitle: Ends\r\nclosed:\r\nupdated: 2026-01-01\r\n---\r\nx\r\n', [`${F}specs/T-SMALL-run.sh`]: 'run\n' });
    chmodSync(b.at(`${F}specs/T-SMALL-run.sh`), 0o755);
    const r = run(['upgrade', b.dir, '--apply']), bytes = (p) => readFileSync(b.at(T + p), 'latin1');
    assert.deepEqual([r.rc, bytes('T-SMALL/notes.md'), bytes('T-BOM/T-BOM.md'), bytes('T-CR/T-CR.md'), statSync(b.at(`${T}T-SMALL/run.sh`)).mode & 0o777],
      [0, '\xcf\xf0\xe8 [t](T-SMALL.md)\n', '---\nid: T-BOM\ntitle: Mark\nstatus: todo\n---\nx\n', '---\r\nid: T-CR\r\ntitle: Ends\r\nclosed: 2026-01-01\r\nstatus: closed\r\n---\r\nx\r\n', 0o755], r.out.join('\n'));
  });

  test('GIVEN a branch with the old kit brings files back, one task into the folder of another, WHEN upgrade THEN tasks/ wins, the rest lies beside it, and what is the same goes', () => {
    const b = oldBoard();
    run(['upgrade', b.dir, '--apply']);
    edit(b.at(`${T}BUG-API-VAT/BUG-API-VAT.md`), (t) => t.replace('Done.', 'Done twice.'));
    mkdirSync(b.at(`${F}archive`), { recursive: true });
    fs.renameSync(b.at(`${T}T-WEB-IDEA`), b.at(`${F}archive/T-WEB-IDEA`));
    put(b.root, { [`${T}T-API/T-DARK-MODE.md`]: '---\nid: T-DARK-MODE\n---\nmy copy\n' });
    const before = tree(b.root), back = (p) => ({ [F + p]: OLD[F + p] });
    put(b.root, { ...back('closed/BUG-API-VAT.md'), ...back('progress/T-API-PAY.md'), ...back('backlog/dark-mode.md'), ...back('specs/T-API-PAY-spec.md'), ...back('METHODOLOGY.md'), ...back('PROGRESS.md'),
      [`${F}todo/T-WEB-IDEA.md`]: 'came back\n', [`${F}todo/T-API-NEW.md`]: 'Needs [spec](../specs/T-API-PAY-spec.md)\n',
      [`${T}T-API/T-API-LOST.md`]: `${head({ id: 'T-API-LOST', title: 'Lost', status: 'progress # now' })}See specs/T-API-LOST-spec.md\n`, [`${T}T-API/T-API-LOST-spec.md`]: 'lost spec\n', [`${T}T-API/T-API-LOST-assets/x.png`]: 'png\n' });
    const old = stateOf(b.dir), r = run(['upgrade', b.dir, '--apply']), files = tree(b.root);
    assert.deepEqual([old, r.rc, changed(before, files), files[`${T}BUG-API-VAT/BUG-API-VAT.md.old`], files[`${T}T-API-NEW/T-API-NEW.md`], files[`${T}T-API-LOST/T-API-LOST.md`], existsSync(b.at(`${T}T-API/T-API-LOST-assets`)), r.out.filter((l) => l.startsWith('beside')), stateOf(b.dir)], [
      ['state=live', `${NEXT} upgrade`], 0, [`+${F}archive/T-WEB-IDEA/T-WEB-IDEA.md.old`, `+${T}BUG-API-VAT/BUG-API-VAT.md.old`, ...['T-API-LOST.md', 'assets/x.png', 'spec.md'].map((p) => `+${T}T-API-LOST/${p}`), `+${T}T-API-NEW/T-API-NEW.md`, `~${BOARD}`], MOVED[`${T}BUG-API-VAT/BUG-API-VAT.md`],
      '---\nid: T-API-NEW\ntitle: "T API NEW"\nstatus: todo\n---\n\nNeeds [spec](../T-API-PAY/spec.md)\n', `${head({ id: 'T-API-LOST', title: 'Lost', status: 'progress' })}See tasks/T-API-LOST/spec.md\n`, false,
      ['beside  closed/BUG-API-VAT.md (closed) -> tasks/BUG-API-VAT/BUG-API-VAT.md.old: tasks/BUG-API-VAT/BUG-API-VAT.md (closed) is there already', 'beside  todo/T-WEB-IDEA.md (todo) -> archive/T-WEB-IDEA/T-WEB-IDEA.md.old: archive/T-WEB-IDEA/T-WEB-IDEA.md (backlog) is there already'],
      ['state=live', 'next: nothing to do']], r.out.join('\n'));
  });

  for (const [name, rules, rc, message] of [
    ['a rule for tasks/ in .claude/.gitignore', { '.claude/.gitignore': 'tasks/\n' }, 0, 'Done.'],
    ['lines of the user in features/.gitignore', { '.claude/features/.gitignore': 'tasks/\nmine' }, 0, 'Done.'],
    ['a rule that no line in .gitignore undoes', { '.claude/.gitignore': 'T-*.md\n' }, 1, `undoes only that: change the rule.\n${NEXT} upgrade`],
    ['private specs', { '.claude/.gitignore': 'features/specs/\n', [`.claude/${F}specs/T-SMALL-pay.md`]: 'x' }, 1, 'would show at their new places: features/specs/T-SMALL-pay.md -> features/tasks/T-SMALL/pay.md. Nothing is changed.\nThey are hidden by `features/specs/` in .claude/.gitignore:1. Add a rule for the new places'],
    ['private specs with a rule for their new place', { '.gitignore': '.claude/features/specs/\npay.md\n', [`.claude/${F}specs/T-SMALL-pay.md`]: 'x', [`.claude/${F}specs/T-SMALL-local/pay.txt`]: 'x' }, 0, 'Done.'],
  ]) test(`GIVEN a tracked old board and ${name} WHEN upgrade THEN rc ${rc}, no tracked task vanishes from Git, and no private file gets in`, () => {
    const b = oldBoard({ ...SMALL, [`${F}specs/T-SMALL-shot.png`]: 'png' }, true);
    put(b.dir, rules);
    const before = tree(b.dir), dry = run(['upgrade', b.dir]), r = run(['upgrade', b.dir, '--apply']), unwritten = rc ? changed(before, tree(b.dir)) : [];
    assert.deepEqual([dry.rc, r.rc, r.out.at(-1).includes(message), unwritten, tasksInGit(b), /pay\.(?:md|txt)/.test(git(b.dir, 'ls-files'))], [rc, rc, true, [], rc ? ['.claude/features/todo/T-SMALL.md'] : ['.claude/features/tasks/T-SMALL/T-SMALL.md'], false], r.out.at(-1));
  });

  test('GIVEN a rule that hides .claude/ WHEN upgrade of a board Git tracks THEN it is refused, and with the lines it names only features/ gets visible', () => {
    const got = [['.claude/', ['!/.claude/', '/.claude/*', '!/.claude/features/']], ['.claude/*\n!.claude/agents/', ['!/.claude/features/']], ['.claude/**\n!.claude/agents/\n!.claude/agents/**', ['!/.claude/features/', '!/.claude/features/**']]].map(([rule, lines]) => {
      const b = oldBoard(SMALL, true), rules = `${rule}\nother\n`, near = rule.split('\n')[0];
      put(b.dir, { '.gitignore': rules, '.claude/settings.local.json': '{}', '.claude/reports/r.md': 'x' });
      const before = tree(b.dir), refused = run(['upgrade', b.dir, '--apply']), unwritten = changed(before, tree(b.dir)), [, named] = refused.out.join('\n').split(/^Add at the end of .*\n|\nnext: /m);
      edit(join(b.dir, '.gitignore'), (t) => `${t}${named}\n`);
      const r = run(['upgrade', b.dir, '--apply']);
      put(b.root, { [`${T}T-SMALL/local/thread.md`]: 'private' });
      const seen = tasksInGit(b), all = git(b.dir, 'ls-files', '.claude').split('\n').filter((p) => /settings|reports|local\//.test(p));
      return [refused.rc, refused.out.join('\n') === `ERROR Git tracks this board, but would ignore new and moved files in .claude/features/ by \`${near}\` in .gitignore:1: other checkouts would lose the tasks. Nothing is changed.\nAdd at the end of ${b.dir}/.gitignore, the rest of .claude/ stays as it is:\n${lines.join('\n')}\n${NEXT} upgrade`, unwritten, r.rc, seen, all];
    });
    assert.deepEqual(got, Array(3).fill([1, true, [], 0, ['.claude/features/tasks/T-SMALL/T-SMALL.md'], []]), 'refusal, and what Git sees with its lines, per rule');
  });

  test('GIVEN .claude/ is ignored WHEN install, or upgrade of a board Git never had THEN it works and says that no task is in Git', () => {
    const hidden = (b) => { git(b.dir, 'init', '-q', '--template='); put(b.dir, { '.gitignore': '.claude/' }); return b; };
    const got = [['install', hidden(project(fresh()))], ['upgrade', hidden(oldBoard(SMALL))]].map(([mode, b]) => { const r = run([mode, b.dir, '--apply']); return [r.rc, r.out.filter((l) => l.startsWith('ignored')), stateOf(b.dir)[0], kitOf(b).archive]; });
    assert.deepEqual(got, Array(2).fill([0, ['ignored Git ignores .claude/features/ by `.claude/` in .gitignore:1: no task will be in Git, a deleted one cannot come back'], 'state=live', 'all']), 'install and upgrade');
  });

  test('GIVEN a review skill WHEN upgrade THEN its command is named until its script knows the layout and no text names an old folder', () => {
    const script = readFileSync(join(SKILL_DIR, '../../../brewcode/skills/superreview-setup/references/review.sh.template'), 'utf8').replace('{{BOARD_DIRS}}', "'.claude/features'"), older = "BOARD=('.claude/features/tasks/')\ntasks() { find -L \"${BOARD[@]}\" -type f -name '*.md'; }\n";
    const got = [{ 'SKILL.md': 'x' }, { 'scripts/review.sh': older }, { 'scripts/review.sh': script, 'scope.md': 'see `.claude/features/specs/`' }, { 'scripts/review.sh': script, 'scope.md': '.claude/features/{backlog,todo}/' }, { 'scripts/review.sh': script, 'scope.md': '.claude/features/tasks/*/' }, {}].map((files) => {
      const b = live();
      put(join(b.root, 'skills/superreview'), files);
      return run(['upgrade', b.dir]).out.filter((l) => l.startsWith('review'));
    });
    const line = ['review  .claude/skills/superreview does not know this layout; next: /brewcode:superreview-setup upgrade "specs are now in .claude/features/tasks/*/"'];
    assert.deepEqual(got, [line, line, line, line, [], []], 'line per review skill');
  });

  test('GIVEN boards with and without a record and Git WHEN upgrade THEN the limits follow the old choice, and more than fits is only announced', () => {
    const closed = Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`${F}closed/T-N-${i}.md`, head({ id: `T-N-${i}`, title: 'n', status: 'closed', updated: `2026-01-${String(i % 28 + 1).padStart(2, '0')}` })]));
    const record = (more) => ({ [KIT]: JSON.stringify({ content_version: '1.0.0', vars: { domains: ['API'], spec: false, methods: [], exclusions: ['src/'], closeMarker: 'tag', architectAgent: 'Plan' }, files: {}, ...more }) });
    const got = [[{}, true], [{}, false], [record({ keepClosed: 'all' }), true], [record({ keepClosed: 10 }), true], [record({ keepClosed: 10 }), false], [record({ cap: 12, archive: 5 }), true], [record({ cap: 12 }), true], [record({ cap: '12', archive: 5 }), true]].map(([more, tracked]) => {
      const b = oldBoard({ [ENTRIES[0]]: OLD[ENTRIES[0]], [BOARD]: '# B\n', ...closed, ...more }, tracked), r = run(['upgrade', b.dir, '--apply']), { cap, archive, vars } = kitOf(b);
      return [r.rc, cap, archive, Object.keys(vars), readdirSync(b.at(`${F}tasks`)).length, r.out.filter((l) => l.startsWith('later'))];
    });
    const keys = ['repoName', 'domains', 'lang', 'domainAgents'], says = (n, m, w) => [`later   nothing is archived or deleted now; the next close or check archives ${n} closed tasks and deletes ${m}${w ? `, ${w} more once they are committed` : ''}`];
    assert.deepEqual(got, [[0, 30, 30, keys, 41, says(20, 0)], [0, 30, 'all', keys, 41, says(20, 0)], [0, 30, 'all', keys, 41, says(20, 0)], [0, 30, 30, keys, 41, says(20, 0)], [0, 30, 'all', keys, 41, says(20, 0)], [0, 12, 5, keys, 41, says(30, 0, 25)], [0, 12, 'all', keys, 41, says(30, 0)], [0, 30, 5, keys, 41, says(20, 0, 15)]], 'rc, cap, archive, vars, tasks and forecast per board');
  });
});

describe('a kill before every write', () => {
  const CALLS = ['writeFileSync', 'renameSync', 'unlinkSync', 'rmdirSync', 'mkdirSync'], real = Object.fromEntries([...CALLS, 'rmSync'].map((k) => [k, fs[k]]));
  // After `left` changes below dir every further one fails, as if the process were gone; returns how many were made.
  function runKilled(dir, args, left) {
    let made = 0;
    for (const name of CALLS) fs[name] = (path, ...more) => {
      if (!String(path).startsWith(dir) || (name === 'mkdirSync' && existsSync(path))) return real[name](path, ...more);
      if (made >= left) throw new Error('killed');
      made++;
      return real[name](path, ...more);
    };
    fs.rmSync = (path, ...more) => { if (!String(path).startsWith(dir)) real.rmSync(path, ...more); };
    syncBuiltinESMExports();
    try { return { made, ...run(args(dir)), get writes() { return made; } }; } finally { Object.assign(fs, real); syncBuiltinESMExports(); }
  }
  const noGit = () => { const b = live(); drop({ at: (p) => join(b.dir, p) }, '.git'); return b; };
  const vars = varsFile(VARS), mode = (name) => (dir) => [name, dir, ...(name.endsWith('l') && name !== 'install' ? [] : ['--vars', vars]), '--apply'];
  // One file of each kind; every file more costs four runs.
  const FEW = pick(OLD, (p) => !/INDEX|TASK_TEMPLATE|SPEC_TEMPLATE|EPIC|IDEA|VAT|LATER|house|design|flow/.test(p));
  for (const [name, make] of [
    ['install', () => { const b = project(fresh()); put(b.root, { 'setup-skip.txt': SKIPPED }); return b; }],
    ['upgrade', () => oldBoard(FEW)],
    ['purge', () => oldBoard(FEW)],
    ['purge', noGit],
    ['upgrade', () => { const b = noGit(); edit(b.at(TRACKER), (t) => `${t}mine\n`); drop(b, ...ENTRIES, `${F}tasks.mjs`); put(b.root, { [`${T}T-API-ONE/T-API-NEW.md`]: head({ id: 'T-API-NEW', title: 'New', status: 'todo' }), [`${T}T-API-ONE/T-API-NEW-spec.md`]: 'x\n' }); return b; }],
    ['uninstall', noGit],
  ]) test(`GIVEN ${name} is killed before any of its writes WHEN the command that status names, or the same removal, runs THEN the tree equals an undisturbed run`, () => {
    const base = make().dir, whole = copyOf(base), total = runKilled(whole.dir, mode(name), Infinity), want = tree(whole.root), wrong = [];
    assert.equal(total.rc, 0, total.out.join('\n'));
    for (let left = 0; left < total.writes; left++) {
      const b = copyOf(base), killed = runKilled(b.dir, mode(name), left), files = existsSync(b.root) ? tree(b.root) : {}, step = run(['status', b.dir]).out.at(-1).replace(`${NEXT} `, '');
      // An interrupted install or upgrade never looks like a deliberate uninstall: a board whose entry files are all gone.
      const looksUninstalled = name === 'install' && BOARD in files && !ENTRIES.some((p) => p in files);
      const removal = ['uninstall', 'purge'].includes(name), rerun = run(mode(removal ? name : step.replace('next: nothing to do', name))(b.dir)), done = removal && rerun.out.at(-1).includes(`nothing to ${name}`);
      if (killed.rc !== 1 || looksUninstalled || (rerun.rc !== 0 && !done) || changed(want, tree(b.root)).length) wrong.push([left, killed.rc, step, rerun.out.at(-1), changed(want, tree(b.root))]);
      rmSync(b.dir, { recursive: true });
    }
    assert.deepEqual([total.writes > 5, wrong], [true, []], `${name}: kill points that do not end in the same tree`);
  });
});

describe('a write that fails', () => {
  for (const [mode, call, nth, prepare] of [['upgrade', 'writeFileSync', 5, () => oldBoard()], ['disable', 'renameSync', 3, live], ['enable', 'renameSync', 3, () => { const b = live(); run(['disable', b.dir, '--apply']); return b; }]]) test(`GIVEN ${call} no. ${nth} fails WHEN ${mode} THEN rc 1 and the tree is as before, without a temp file`, () => {
    const b = prepare(), before = tree(b.root), real = fs[call];
    let made = 0;
    fs[call] = (path, ...more) => { if (String(path).startsWith(b.dir) && ++made === nth) throw new Error('disk full'); return real(path, ...more); };
    syncBuiltinESMExports();
    let r;
    try { r = run([mode, b.dir, '--apply']); } finally { fs[call] = real; syncBuiltinESMExports(); }
    assert.deepEqual([r.rc, r.out.at(-1), changed(before, tree(b.root))], [1, 'ERROR disk full', []], r.out.join('\n'));
  });

  for (const [mode, folder, make] of [['uninstall', 'rules', live], ['upgrade', `${F}closed`, () => oldBoard()], ['install', 'rules', () => { const b = project(fresh()); put(b.root, { 'setup-skip.txt': SKIPPED, 'rules/own.md': 'x' }); return b; }]]) test(`GIVEN ${folder} is read-only WHEN ${mode} THEN rc 1 and nothing is written or deleted`, { skip: process.getuid?.() === 0 && 'root ignores folder modes' }, () => {
    const b = make(), before = tree(b.root);
    chmodSync(b.at(folder), 0o555);
    const r = run([mode, b.dir, '--apply']);
    chmodSync(b.at(folder), 0o755);
    assert.deepEqual([r.rc, r.out.at(-1).startsWith('ERROR EACCES'), changed(before, tree(b.root))], [1, true, []], r.out.at(-1));
  });
});

describe('upgrade of a board of today', () => {
  // Older kit text: the record knows its hash, the file differs from today's.
  const older = (path) => (b) => { edit(b.at(path), (t) => `${t}// old line\n`); edit(b.at(KIT), (t) => JSON.stringify({ ...JSON.parse(t), files: { ...JSON.parse(t).files, [path]: hashOf(readFileSync(b.at(path), 'utf8')) } })); };
  const SCRIPT = `${F}tasks.mjs`, FORM = `${F}templates/task.md`, mine = (path) => (b) => edit(b.at(path), (t) => `${t}my line\n`);
  for (const [name, prepare, line, changes, recorded] of [
    ['only stamps differ', (b) => edit(b.at(TRACKER), (t) => t.replace(/^(version|last_updated): .*$/gm, '$1: "0"')), 'current 8 of 8 kit files', [], 'hash'],
    ['a CRLF checkout', (b) => edit(b.at(TRACKER), (t) => t.replace(/\n/g, '\r\n')), 'current 8 of 8 kit files', [], 'hash'],
    ['an untouched older script', older(SCRIPT), `update  ${SCRIPT}`, [`~${KIT}`, `~${SCRIPT}`], 'hash'],
    ['an edited file of the rule set', mine(TRACKER), `yours   ${TRACKER}: edited, or from a kit without a record; replaced, the copies go to ${COPIES}/`, [`+${COPIES}/${TRACKER}`, `~${TRACKER}`], 'hash'],
    ['an edited template', mine(FORM), `kept    ${FORM}: edited, stays`, [`~${KIT}`], 'user'],
    ['deleted kit files', (b) => drop(b, FORM, 'rules/tasks.md'), `new     ${FORM}, rules/tasks.md`, [`+${FORM}`, '+rules/tasks.md'], 'hash'],
    ['a clone without the entry files', (b) => drop(b, ...ENTRIES), `new     ${ENTRIES.join(', ')}`, ENTRIES.map((p) => `+${p}`).sort(), 'hash'],
    ['a stale board block', (b) => edit(b.at(`${T}T-API-ONE/T-API-ONE.md`), (t) => t.replace('One', 'Two')), 'current 8 of 8 kit files', [`~${BOARD}`], 'hash'],
  ]) test(`GIVEN ${name} WHEN upgrade THEN only the named files change and the next run finds nothing`, () => {
    const b = live();
    prepare(b);
    const before = tree(b.root), dry = run(['upgrade', b.dir]), unwritten = changed(before, tree(b.root)), r = run(['upgrade', b.dir, '--apply']), files = tree(b.root), again = run(['upgrade', b.dir, '--apply']);
    assert.deepEqual({ dry: [dry.rc, unwritten], rc: r.rc, line: r.out.includes(line), changes: changed(before, files), recorded: kitOf(b).files[FORM] === 'user' ? 'user' : 'hash', again: [again.rc, changed(files, tree(b.root))], state: stateOf(b.dir) },
      { dry: [0, []], rc: 0, line: true, changes, recorded, again: [0, []], state: ['state=live', 'next: nothing to do'] }, r.out.join('\n'));
  });

  test('GIVEN a second edit on the same day WHEN upgrade THEN the first copy stays and the new one goes beside it', () => {
    const b = live(), copies = [1, 2].map((n) => { edit(b.at(TRACKER), (t) => `${t}edit ${n}\n`); run(['upgrade', b.dir, '--apply']); return n; });
    assert.deepEqual([copies, ...['', '-2'].map((end) => readFileSync(b.at(`${COPIES}${end}/${TRACKER}`), 'utf8').trimEnd().split('\n').at(-1))], [[1, 2], 'edit 1', 'edit 2'], 'copies of both edits');
  });

  for (const [name, prepare, message] of [
    ['no board', (b) => drop(b, 'features', ...ENTRIES), 'Run install'], ['a parked board', (b) => run(['disable', b.dir, '--apply']), 'enable first, then upgrade'],
    ['a broken record', (b) => writeFileSync(b.at(KIT), '{'), 'is not valid JSON'], ['a symlinked old folder', (b) => { mkdirSync(b.at(`${F}todo`)); symlinkSync('../board.md', b.at(`${F}todo/T-L.md`)); }, 'features/todo/T-L.md is a symlink'],
    ['an unknown key in the record', (b) => edit(b.at(KIT), (t) => t.replace('"lang"', '"color"')), 'features/.kit.json: vars: unknown key "color"'],
    ['a file and a folder for one place', (b) => put(b.root, { [`${F}specs/shared`]: 'x', [`${F}todo/Shared/x.txt`]: 'x' }), 'become features/commons/Shared: features/todo/Shared/x.txt, features/specs/shared'],
  ]) test(`GIVEN ${name} WHEN upgrade THEN it is refused and the tree stays`, () => {
    const b = live();
    prepare(b);
    const before = tree(b.dir), r = run(['upgrade', b.dir, '--apply']);
    assert.deepEqual([r.rc, r.out.at(-1).includes(message), changed(before, tree(b.dir))], [1, true, []], r.out.at(-1));
  });
});

describe('status', () => {
  const linked = (b) => { put(b.root, { 'real.md': 'x' }); drop(b, BOARD); symlinkSync('../real.md', b.at(BOARD)); };
  for (const [name, make, want] of [
    ['an empty project', () => project(fresh()), ['state=none', `${NEXT} install`]],
    ['a board of kit 6.5', () => oldBoard(), ['state=live', `${NEXT} upgrade`]],
    ['a board.md that is not ours', () => { const b = project(fresh()); put(b.root, { [BOARD]: 'x', 'rules/tasks.md': 'mine' }); return b; }, ['state=foreign']],
    ['a symlinked board.md', () => { const b = live(); linked(b); return b; }, ['state=foreign']],
    ['a clone without the entry files', () => { const b = live(); drop(b, ...ENTRIES); return b; }, ['state=partial', `${NEXT} upgrade`]],
    ['an old clone without the entry files', () => { const b = oldBoard(); drop(b, 'agents', 'skills', 'rules'); return b; }, ['state=uninstalled', `${NEXT} upgrade`]],
    ['one entry file gone', () => { const b = live(); drop(b, ENTRIES[1]); return b; }, ['state=partial', `${NEXT} upgrade`]],
    ['TRACKER.md gone', () => { const b = live(); drop(b, TRACKER); return b; }, ['state=live', `${NEXT} upgrade`]],
    ['one entry file parked', () => { const b = live(); fs.renameSync(b.at(ENTRIES[1]), b.at(`${ENTRIES[1]}.disabled`)); return b; }, ['state=mixed', `${NEXT} enable`]],
    ['no board.md', () => { const b = live(); drop(b, BOARD); return b; }, ['state=partial', `${NEXT} install`]],
    ['no board.md and a parked board', () => { const b = live(); run(['disable', b.dir, '--apply']); drop(b, BOARD); return b; }, ['state=disabled', `${NEXT} enable`]],
    ['old tables beside the block', () => { const b = live(); edit(b.at(BOARD), (t) => `${OLD[BOARD]}${t.slice(t.indexOf('<!-- tasks:begin'))}`); return b; }, ['state=live', `${NEXT} upgrade`]],
    ['an older record', () => { const b = live(); edit(b.at(KIT), (t) => t.replace(/"content_version": "[^"]*"/, '"content_version": "1.0.0"')); return b; }, ['state=live', `${NEXT} upgrade`]],
  ]) test(`GIVEN ${name} WHEN status THEN ${want.join(', ')}, and the commands it names end in a live board`, () => {
    const b = make(), before = tree(b.dir), r = run(['status', b.dir]), next = (line) => /task-board-setup (\w+)$/.exec(line)?.[1], mode = next(want.at(-1));
    assert.deepEqual([r.rc, r.out.slice(-want.length), changed(before, tree(b.dir))], [0, want, []], r.out.join('\n'));
    const states = mode ? [run([mode, b.dir, '--apply']).rc + run([next(stateOf(b.dir).at(-1)) ?? 'status', b.dir, '--apply']).rc, stateOf(b.dir)] : [run(['upgrade', b.dir, '--apply']).rc, changed(before, tree(b.dir))];
    assert.deepEqual(states, mode ? [0, ['state=live', 'next: nothing to do']] : [1, []], `after ${mode ?? 'a refused upgrade'}`);
  });

  test('GIVEN tasks in both layouts and a subfolder WHEN status THEN both are counted, and the install above is named', () => {
    const b = live(), sub = join(b.dir, 'packages/a');
    put(b.root, { [`${F}todo/T-BACK.md`]: 'x\n', [`${F}archive/T-OLD/T-OLD.md`]: head({ id: 'T-OLD', status: 'closed' }) });
    mkdirSync(sub, { recursive: true });
    const version = kitOf(b).content_version;
    assert.deepEqual([run(['status', b.dir]).out, run(['status', sub]).out], [['tasks backlog 0, todo 2, progress 0, closed 0, archive 1', `kit ${version}, plugin ${version}, cap 30, archive 30`,
      'old layout: 1 files in status folders, beside them or in the folder of another task; upgrade moves them to tasks/<ID>/', 'files current=8 update=0 new=0 yours=0', 'state=live', `${NEXT} upgrade`], ['state=none', `ABOVE=${b.dir}`]], 'status lines');
  });
});

describe('park and remove', () => {
  test('GIVEN a board WHEN disable, enable THEN four files are parked and the tree returns byte for byte', () => {
    const b = live(), before = tree(b.root), off = run(['disable', b.dir, '--apply']), parked = changed(before, tree(b.root)), state = stateOf(b.dir), on = run(['enable', b.dir, '--apply']);
    assert.deepEqual([off.rc, parked, state, on.rc, changed(before, tree(b.root))], [0, ENTRIES.flatMap((p) => [`+${p}.disabled`, `-${p}`]).sort(), ['state=disabled', `${NEXT} enable`], 0, []], 'parking');
  });

  const twice = (b) => put(b.root, { 'rules/tasks.md.disabled': 'x' });
  // Another file has the text of the kit: the link to it is not the kit's file.
  const shared = (path) => (b) => { put(b.dir, { 'shared.md': readFileSync(b.at(path), 'utf8') }); drop(b, path); symlinkSync('../../shared.md', b.at(path)); };
  const linked = (b) => { shared(ENTRIES[3])(b); commit(b.dir); };
  for (const [name, mode, prepare, message] of [
    ['a live and a parked copy of one file', 'enable', twice, 'rules/tasks.md.disabled'], ['a live and a parked copy of one file', 'disable', twice, 'rules/tasks.md.disabled'],
    ['a symlinked rule', 'disable', linked, 'rules/tasks.md is a symlink'], ['a symlinked rule', 'uninstall', linked, 'rules/tasks.md is a symlink'],
  ]) test(`GIVEN ${name} WHEN ${mode} THEN rc 1 and nothing moves`, () => {
    const b = live();
    prepare(b);
    const before = tree(b.dir), r = run([mode, b.dir, '--apply']);
    assert.deepEqual([r.rc, r.out.at(-1).includes(message), changed(before, tree(b.dir))], [1, true, []], r.out.at(-1));
  });

  test('GIVEN a committed board WHEN uninstall and upgrade THEN features/ keeps every task and the machinery comes back', () => {
    const b = live(), before = tree(b.root), off = run(['uninstall', b.dir, '--apply']), gone = changed(before, tree(b.root)), state = stateOf(b.dir), on = run(['upgrade', b.dir, '--apply']);
    assert.deepEqual([off.rc, gone, state, on.rc, changed(before, tree(b.root))], [0, [...ENTRIES.map((p) => `-${p}`), `~${KIT}`].sort(), ['state=uninstalled', `${NEXT} upgrade`], 0, []], 'uninstall round trip');
  });

  test('GIVEN lines of other setups or none in setup-skip.txt WHEN purge, install, uninstall THEN only the own line comes once and goes', () => {
    const other = 'other-setup removed 2026-01-01\ntask-board-setup-pro removed 2026-01-01';
    const got = ['', other].map((text) => {
      const b = live(), file = 'setup-skip.txt', seen = () => tree(b.root)[file];
      if (text) put(b.root, { [file]: text });
      const steps = [['purge'], ['install'], ['uninstall']].map(([mode]) => { if (mode === 'uninstall') commit(b.dir); return [run([mode, b.dir, '--apply']).rc, seen()]; });
      return steps;
    });
    assert.deepEqual(got, [[[0, SKIPPED], [0, undefined], [0, undefined]], [[0, `${other}\n${SKIPPED}`], [0, `${other}\n`], [0, `${other}\n`]]], 'rc and file after purge, install and uninstall');
  });

  // Bytes as latin1: \xf6 alone is no valid UTF-8.
  for (const [what, own, other] of [['an indented own line', ' \ttask-board-setup why\n', 'teams-setup no\n'], ['a byte that is not UTF-8 in another line', '', 'teams-setup n\xf6\n']]) test(`GIVEN ${what} in setup-skip.txt WHEN purge, install THEN one own line, then none, and the other bytes stay`, () => {
    const b = live(), file = b.at('setup-skip.txt');
    writeFileSync(file, own + other, 'latin1');
    const got = ['purge', 'install'].map((mode) => [run([mode, b.dir, '--apply']).rc, readFileSync(file, 'latin1')]);
    assert.deepEqual(got, [[0, own + other + (own ? '' : SKIPPED)], [0, other]], 'rc and bytes after purge and install');
  });

  for (const mode of ['purge', 'upgrade']) test(`GIVEN a Git that fails WHEN ${mode} THEN nothing is written`, () => {
    const b = live();
    writeFileSync(join(b.dir, '.git/index'), 'broken');
    const before = tree(b.root), r = run([mode, b.dir, '--apply']);
    assert.deepEqual([r.rc, /^ERROR git \S+ failed/.test(r.out.at(-1)), changed(before, tree(b.root))], [1, true, []], r.out.at(-1));
  });

  const LOCAL = `${T}T-API-ONE/local/thread.md`;
  const OWN = { '.claude/skills/task-spec/SKILL.md': 'my own\n' }, FIRST = 'Run upgrade first';
  for (const [name, mode, prepare, rc, message, stays = {}, lines = []] of [
    ['a committed board', 'purge', () => {}, 0, 'Done.'],
    ['an old committed board beside an own /task-spec', 'purge', (b) => { rmSync(b.root, { recursive: true }); put(b.root, { ...OLD, 'agents/other.md': 'foreign\n' }); put(b.dir, OWN); commit(b.dir); }, 0, 'Done.', OWN, ['also   STATUS.md: not part of the kit, deleted with it']],
    ['references that Git never had', 'purge', (b) => put(b.root, { [LOCAL]: 'x'.repeat(2 ** 20) }), 0, 'Done.', {}, ['final  1 files, 1024 KB that Git never had: no way back']],
    ['a task that is not committed', 'purge', (b) => put(b.root, { [`${T}T-NEW/T-NEW.md`]: 'x' }), 1, `${T}T-NEW/T-NEW.md`],
    ['a changed board.md', 'purge', (b) => edit(b.at(BOARD), (t) => `${t}x`), 1, BOARD],
    ['an uncommitted symlink in place of a kit file', 'purge', shared(TRACKER), 1, TRACKER],
    ['an edited, uncommitted agent', 'uninstall', (b) => edit(b.at(ENTRIES[0]), (t) => `${t}x`), 1, `${ENTRIES[0]}. ${FIRST}`],
    ['an edited agent that Git ignores', 'uninstall', (b) => { git(b.dir, 'rm', '-rq', '--cached', '.claude'); put(b.dir, { '.gitignore': '.claude/' }); edit(b.at(ENTRIES[0]), (t) => `${t}x`); }, 1, `${ENTRIES[0]}. ${FIRST}`],
    ['an edited, uncommitted, parked agent', 'uninstall', (b) => { edit(b.at(ENTRIES[0]), (t) => `${t}x`); fs.renameSync(b.at(ENTRIES[0]), b.at(`${ENTRIES[0]}.disabled`)); }, 1, `${ENTRIES[0]}.disabled`],
    ['nothing of ours', 'purge', (b) => { rmSync(b.root, { recursive: true }); put(b.root, { 'agents/other.md': 'foreign\n', [BOARD]: 'mine' }); }, 1, 'nothing to purge here'],
  ]) test(`GIVEN ${name} WHEN ${mode} THEN rc ${rc}: only files that Git or the kit can restore, or that it never had, go`, () => {
    const b = live();
    prepare(b);
    const before = tree(b.dir), dry = run([mode, b.dir]), unwritten = changed(before, tree(b.dir)), r = run([mode, b.dir, '--apply']), refused = rc === 1 && !message.startsWith('nothing');
    assert.deepEqual({ dry: [dry.rc, dry.out.some((l) => l.startsWith('BLOCKED')), unwritten], lines: dry.out.filter((l) => /^(?:final|also)/.test(l)), rc: r.rc, message: r.out.at(-1).includes(message), left: tree(b.dir) },
      { dry: [message.startsWith('nothing') ? 1 : 0, refused, []], lines, rc, message: true, left: rc ? before : { '.claude/agents/other.md': 'foreign\n', '.claude/setup-skip.txt': SKIPPED, ...stays } }, r.out.join('\n'));
  });
});

describe('detect', () => {
  test('GIVEN old documents, two folders of them and an ignored CLAUDE.md WHEN detect THEN all are listed, no picture', () => {
    const b = project(fresh());
    put(b.dir, { '.gitignore': 'CLAUDE.md\n', 'CLAUDE.md': 'x', 'TODO.md': 'x', 'docs/backlog/a.md': 'x', 'docs/plan/tasks.md': 'x', 'docs/tasks-app/img/x.png': 'x', 'src/a.mjs': 'x' });
    put(b.root, { 'agents/api.md': '---\nname: api\ndescription: "REST"\n---\n' });
    commit(b.dir);
    assert.deepEqual(run(['detect', b.dir]).out, [`target: ${b.dir}`, 'folders: docs/ (3 files), src/ (1 files)', 'agents: 1', '  api: REST', 'instructions: CLAUDE.md (1 B)',
      'old task documents: TODO.md (1 B), docs/backlog/a.md (1 B), docs/plan/tasks.md (1 B)'], 'facts');
  });
});
