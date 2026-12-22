#!/usr/bin/env node
// tasks.mjs as a user has it: a copy in a temp project, called through its command line; retention on real Git commits.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, readlinkSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, test } from 'node:test';

// Before the import: tasks.mjs copies the environment for its git calls when it loads.
Object.assign(process.env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: '/dev/null' });
for (const who of ['AUTHOR', 'COMMITTER']) Object.assign(process.env, { [`GIT_${who}_NAME`]: 't', [`GIT_${who}_EMAIL`]: 't@example.com' });
const KIT = join(dirname(fileURLToPath(import.meta.url)), '../templates/tasks.mjs');
const { readTasks, retain, writeBoard } = await import('../templates/tasks.mjs');

const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'tasks-')));
after(() => rmSync(TMP, { recursive: true, force: true }));
const F = '.claude/features', T = `${F}/tasks`;
const TEMPLATES = {
  'templates/task.md': '---\nid: {{ID}}\ntitle: {{TITLE}}\nstatus: {{STATUS}}\npriority: {{PRIORITY}}\nowner:\nepic: {{EPIC}}\nspec: {{SPEC}}\ncreated: {{TODAY}}\nclosed:\nnote:\n---\n\n{{BODY}}\n\n{{REFS}}\n',
  'templates/spec.md': '# {{ID}} {{SPEC}}\n\n<!-- how, not what -->\n## Approach\n\n## Questions\n',
};
const IGNORE = '!/tasks/\n!/archive/\n/tasks/*/local/\n/archive/*/local/\n*.tmp\n';

// ---- fixtures

let count = 0;
function put(dir, files) {
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); }
}
const task = (id, fields = {}, body = '## Context\n\n## Acceptance\n') => `---\n${Object.entries({ id, title: `Title ${id}`, status: 'todo', priority: 'P2', owner: '', epic: '', spec: 'none', created: '2026-01-01', closed: '', note: '', ...fields }).map(([k, v]) => `${k}:${v ? ` ${v}` : ''}`).join('\n')}\n---\n\n${body}`;
const file = (id, fields, body) => ({ [`tasks/${id}/${id}.md`]: task(id, fields, body) });
const archived = (id, closed) => ({ [`archive/${id}/${id}.md`]: task(id, { status: 'closed', closed }) });
const num = (n) => String(n).padStart(2, '0');
const range = (from, to, make) => Array.from({ length: to - from + 1 }, (_, i) => make(num(from + i)));
const merge = (list) => Object.assign({}, ...list);
const BROKEN = { ...file('T-TWICE', { status: 'todo\nstatus: closed' }), ...file('T-MERGE', { status: 'todo\n<<<<<<< HEAD\npriority: P1\n=======\nowner: max\n>>>>>>> other' }) };
// T-C01 is the oldest.
const dated = (i, year = 2026) => `${year}-${num(Math.ceil(i / 28))}-${num(((i - 1) % 28) + 1)}`;
const closedTasks = (n, more = {}) => merge(range(1, n, (i) => file(`T-C${i}`, { status: 'closed', closed: dated(i), ...more })));
const git = (dir, ...args) => { const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' }); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`); return r.stdout; };
const commit = (dir) => { git(dir, 'init', '-q', '--template='); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x', '--allow-empty'); };

function project(files = {}, { kit = { cap: 30, archive: 30 }, root = {}, repo = false, force = false, nest = '' } = {}) {
  const top = join(TMP, `p${++count}`), dir = join(top, nest), board = join(dir, F);
  mkdirSync(board, { recursive: true });
  cpSync(KIT, join(board, 'tasks.mjs'));
  put(dir, root);
  put(board, { ...TEMPLATES, '.gitignore': IGNORE, ...(kit === null ? {} : { '.kit.json': typeof kit === 'string' ? kit : JSON.stringify(kit) }), ...files });
  writeBoard(board);
  if (repo) commit(top);
  if (force) { git(top, 'add', '-f', F); git(top, 'commit', '-qm', 'y'); }
  return { dir, board, read: (path) => readFileSync(join(board, path), 'utf8'), run: (args, options) => cli(dir, args, options) };
}

// Without `input` the child's standard input stays open and silent, so a command that reads it unasked would hang here.
function cli(dir, args, { input, cwd = dir, env } = {}) {
  return new Promise((done) => {
    const child = execFile(process.execPath, [join(dir, F, 'tasks.mjs'), ...args], { cwd, env: { ...process.env, ...env }, timeout: 300_000 }, (e, stdout, stderr) => {
      const text = (stdout + stderr).trimEnd();
      done({ rc: e?.signal ? `killed by ${e.signal}` : e?.code ?? 0, out: text ? text.split('\n') : [] });
    });
    child.stdin.on('error', () => {});
    if (typeof input === 'function') input(child.stdin); else if (input !== undefined) child.stdin.end(input);
  });
}
function tree(dir, rel = '') {
  return Object.fromEntries(readdirSync(join(dir, rel), { withFileTypes: true }).filter((e) => e.name !== '.git').flatMap((e) => {
    const path = rel ? `${rel}/${e.name}` : e.name;
    return e.isDirectory() ? [[`${path}/`, ''], ...Object.entries(tree(dir, path))] : [[path, e.isSymbolicLink() ? `-> ${readlinkSync(join(dir, path))}` : readFileSync(join(dir, path), 'latin1')]];
  }));
}
const names = (dir) => { try { return readdirSync(dir).sort(); } catch { return []; } };
const day = (text) => text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<NOW>').replace(/^created: \d{4}-\d\d-\d\d$/m, 'created: <DAY>');
const steady = (line) => line.replace(/(git \S+ failed):.*/, '$1').replace(/: E[A-Z]+\b.*;/, ': <E>;').replace(/(file changed) .*/, '$1 <TIME>');
const usage = (r) => ({ rc: r.rc, first: r.out[0], usage: r.out.slice(1).every((l) => l.startsWith(`USAGE node ${F}/tasks.mjs `)) && r.out.length > 1 });

describe('tasks.mjs', { concurrency: availableParallelism() }, () => {
  // ---- add and put

  test('GIVEN an empty board WHEN add gets only id and title THEN task, folder and board row exist and the missing body is named', async () => {
    const p = project(), r = await p.run(['add', 'T-API-ONE', 'Fix: "it" | <!-- tasks:end -->']);
    assert.deepEqual({ ...r, text: day(p.read('tasks/T-API-ONE/T-API-ONE.md')), row: p.read('board.md').split('\n').filter((l) => l.includes('T-API-ONE')) }, {
      rc: 0, out: ['ADDED T-API-ONE todo P2', `FOLDER ${T}/T-API-ONE`, `FILE ${T}/T-API-ONE/T-API-ONE.md`, 'NO BODY: write Context and Acceptance with put T-API-ONE T-API-ONE.md -'],
      text: '---\nid: T-API-ONE\ntitle: "Fix: \\"it\\" | <!-- tasks:end -->"\nstatus: todo\npriority: P2\nowner:\nepic:\nspec: none\ncreated: <DAY>\nclosed:\nnote:\n---\n\n## Context\n\n## Acceptance\n',
      row: ['| [T-API-ONE](tasks/T-API-ONE/T-API-ONE.md) | Fix: "it" \\| &lt;!-- tasks:end --> | P2 | -- | -- | none | -- |'],
    }, 'defaults');
  });

  test('GIVEN a repository and an epic WHEN add gets every option THEN text, references, spec skeleton and the lines for a start are there', async () => {
    const p = project(file('EPIC-API'), { root: { 'in/a b.txt': 'one', 'other/a b.txt': 'two' }, repo: true });
    const r = await p.run(['add', 'T-API-ONE', 'One', '--body', '-', '--priority', 'P1', '--status', 'progress', '--epic', 'EPIC-API', '--spec', 'short', '--ref', '../../in/a b.txt', '--ref', '../../other/a b.txt', '--ref', 'https://x.y/z?a=1', '--ref', 'gone.png'],
      { input: '## Context\nWhy {{TITLE}} $& \n\n## Acceptance\n- [ ] S1 works\n', cwd: join(p.dir, F) });
    assert.deepEqual({ ...r, files: Object.fromEntries(Object.entries(tree(join(p.board, 'tasks/T-API-ONE'))).map(([k, v]) => [k, day(v)])) }, {
      rc: 0, out: ['ADDED T-API-ONE progress P1', `FOLDER ${T}/T-API-ONE`, `FILE ${T}/T-API-ONE/T-API-ONE.md`, `SAVED ${T}/T-API-ONE/local/a b.txt`, `SAVED ${T}/T-API-ONE/local/a b-2.txt`, 'LISTED https://x.y/z?a=1',
        `FAILED gone.png: not found; copy it to ${T}/T-API-ONE/local/ by hand`, `READ ${T}/EPIC-API/EPIC-API.md`, `OWED spec short for T-API-ONE: /task-spec writes ${T}/T-API-ONE/spec.md before any code`, 'NOT COMMITTED: a new worktree will not have it'],
      files: { 'local/': '', 'local/a b.txt': 'one', 'local/a b-2.txt': 'two', 'spec.md': '# T-API-ONE short\n\n<!-- how, not what -->\n## Approach\n\n## Questions\n',
        'T-API-ONE.md': '---\nid: T-API-ONE\ntitle: One\nstatus: progress\npriority: P1\nowner:\nepic: EPIC-API\nspec: short\ncreated: <DAY>\nclosed:\nnote:\n---\n\n## Context\nWhy {{TITLE}} $& \n\n## Acceptance\n- [ ] S1 works\n\n## References\n- [local/a b.txt](local/a%20b.txt)\n- [local/a b-2.txt](local/a%20b-2.txt)\n- https://x.y/z?a=1\n' },
    }, 'all options');
  });

  test('GIVEN two tasks WHEN an epic is added with --tasks THEN both name it and its view lists them', async () => {
    const p = project({ ...file('T-A-ONE'), ...file('T-A-TWO') }), r = await p.run(['add', 'EPIC-A', 'All of A', '--tasks', 'T-A-ONE, T-A-TWO', '--tasks', 'T-A-ONE', '--body', '-'], { input: 'Shared.\n' });
    const v = await p.run(['view', 'EPIC-A']);
    assert.deepEqual({ ...r, epics: readTasks(p.board).map((t) => [t.id, t.epic]), rows: v.out.filter((l) => l.startsWith('TODO')) }, {
      rc: 0, out: ['ADDED EPIC-A todo P2', `FOLDER ${T}/EPIC-A`, `FILE ${T}/EPIC-A/EPIC-A.md`, 'EPIC EPIC-A has T-A-ONE T-A-TWO'],
      epics: [['EPIC-A', ''], ['T-A-ONE', 'EPIC-A'], ['T-A-TWO', 'EPIC-A']],
      rows: ['TODO EPIC-A P2: All of A', 'TODO T-A-ONE P2, epic EPIC-A: Title T-A-ONE', 'TODO T-A-TWO P2, epic EPIC-A: Title T-A-TWO'],
    }, 'epic with tasks');
  });

  for (const [name, args, message] of [
    ['an id on the board', ['add', 'T-A-ONE', 'x'], `T-A-ONE exists: ${T}/T-A-ONE/T-A-ONE.md (todo); change it with set, or take another id`],
    ['an id in the archive', ['add', 'T-OLD', 'x'], `T-OLD exists: ${F}/archive/T-OLD/T-OLD.md (archived); change it with set, or take another id`],
    ['a folder without its task file', ['add', 'T-LEFT', 'x'], `T-LEFT exists: ${T}/T-LEFT (no task file); move its files away, or take another id`],
    ['an epic that is not there', ['add', 'T-NEW', 'x', '--epic', 'EPIC-NONE'], "no epic EPIC-NONE on the board; create it first: add EPIC-<SLUG> '<title>' --tasks T-NEW"],
    ['an epic in the archive', ['add', 'T-NEW', 'x', '--epic', 'EPIC-OLD'], 'EPIC-OLD is archived; bring it back first: set EPIC-OLD --status todo'],
    ['set on a file with a doubled key', ['set', 'T-A-ONE', 'T-TWICE', '--status', 'closed', '--force', 'x'], `T-TWICE has the key status twice; keep one in ${T}/T-TWICE/T-TWICE.md`],
    ['an epic over a file with a merge conflict', ['add', 'EPIC-NEW', 'x', '--tasks', 'T-MERGE'], `T-MERGE has merge conflict markers; resolve them in ${T}/T-MERGE/T-MERGE.md`],
    ['a task for the epic that is not there', ['add', 'EPIC-NEW', 'x', '--tasks', 'T-NONE'], 'no task T-NONE; view lists them'],
    ['a closed task for the backlog', ['set', 'T-DONE', '--status', 'backlog'], 'T-DONE is closed; bring it back first: set T-DONE --status todo'],
    ['an archived task for the backlog', ['set', 'T-OLD', '--status', 'backlog'], 'T-OLD is archived; bring it back first: set T-OLD --status todo'],
    ['set on an unknown id', ['set', 'T-A-ONE', 'T-NONE', '--note', 'x'], 'no task T-NONE; view lists them'],
    ['set on an archived task', ['set', 'T-OLD', '--note', 'x'], 'T-OLD is archived; bring it back first: set T-OLD --status todo'],
    ['put on an archived task', ['put', 'T-OLD', 'notes.md', '-'], 'T-OLD is archived; bring it back first: set T-OLD --status todo'],
    ['put outside the workspace', ['put', 'T-A-ONE', '../T-B/notes.md', '-'], `../T-B/notes.md is outside the folder; name it relative to ${T}/T-A-ONE/`],
    ['put with an absolute path', ['put', 'project', '/etc/x', '-'], `/etc/x is outside the folder; name it relative to ${F}/commons/`],
    ['put with a path from the project', ['put', 'T-A-ONE', `${T}/T-A-ONE/notes.md`, '-'], `${T}/T-A-ONE/notes.md is outside the folder; name it relative to ${T}/T-A-ONE/`],
    ['put on a saved reference', ['put', 'T-A-ONE', 'local/log.txt', '-'], `${T}/T-A-ONE/local/log.txt exists; take another name or add --append`],
    ['a drop of an accepted task', ['set', 'T-A-ONE', '--status', 'dropped'], "T-A-ONE is todo, only a backlog task can be dropped; use --status closed --force '<reason>'"],
    ['a drop of an idea with files', ['set', 'T-IDEA', 'T-RICH', '--status', 'dropped'], `T-RICH has 1 other files, such as ${T}/T-RICH/notes.md; move or delete them first`],
    ['a drop of an epic with open tasks', ['set', 'EPIC-IDEA', '--status', 'dropped'], 'EPIC-IDEA has open tasks; move them first: set <ID> --epic none'],
    ['a box that is not there', ['set', 'T-A-ONE', '--done', 'S1,S9'], 'T-A-ONE has no box S9; nothing written', 'BOX T-A-ONE 1 [ ] S1 first'],
    ['an unknown word for view', ['view', 'T-NONE'], 'no task T-NONE; known: an id, progress, todo, backlog, closed, archive'],
  ].map(([n, a, ...m]) => [n, a, m])) test(`GIVEN ${name} WHEN it is asked for THEN rc 1, the next step is named and nothing is written`, async () => {
    const p = project({ ...file('T-A-ONE', {}, '## Acceptance\n- [ ] S1 first\n- [x] S2 second\n'), 'tasks/T-A-ONE/local/log.txt': 'log', 'tasks/T-LEFT/local/x': 'x', ...file('T-DONE', { status: 'closed', closed: '2026-01-02' }), ...archived('T-OLD', '2026-01-01'), ...archived('EPIC-OLD', '2026-01-01'), ...BROKEN,
      ...file('T-IDEA', { status: 'backlog' }), ...file('T-RICH', { status: 'backlog' }), 'tasks/T-RICH/notes.md': 'n', ...file('EPIC-IDEA', { status: 'backlog' }), ...file('T-CHILD', { epic: 'EPIC-IDEA' }) });
    const before = tree(p.dir), r = await p.run(args);
    assert.deepEqual([r.rc, r.out, tree(p.dir)], [1, [`ERROR ${message[0]}`, ...message.slice(1)], before], 'refusal');
  });

  for (const [args, message, input] of [
    [[], 'no command'], [['start'], 'unknown command start'], [['add', 'T-A'], 'add needs an id and one title in quotes'], [['add', 'T-A', 'two', 'words'], 'add needs an id and one title in quotes'],
    [['add', 't-a', 'x'], 'id "t-a": capitals, digits and hyphens, such as T-LOGIN-LIMIT'], [['add', 'T-A', 'x', '--priority', 'P9'], '--priority takes P1, P2, P3, not "P9"'],
    [['add', 'T-A', 'x', '--domain', 'API'], 'add has no option --domain'], [['add', 'T-A', 'x', '--body', 'text'], '--body takes -, not "text"'], [['add', 'T-A', 'x', '--tasks', 'T-B'], '--tasks needs an id that starts with EPIC-'],
    [['add', 'EPIC-A', 'x', '--epic', 'EPIC-B'], 'EPIC-A is an epic itself; epics are one level deep'],
    [['add', 'T-A', 'x', '--body', '-'], "the input is empty; send it with <<'EOF'", ''], [['put', 'project', 'x.md', '-'], "the input is empty; send it with <<'EOF'", ' \n'],
    [['put', 'project', 'x.md'], "put needs an id or project, a file and -; the text comes from <<'EOF'"],
    [['set', 'T-ONE'], 'set needs an id and an option'], [['set', '--note', 'x'], 'set needs an id and an option'], [['set', 'T-ONE', '--note'], '--note needs a value'],
    [['set', 'T-ONE', '--status', 'done'], '--status takes todo, progress, backlog, closed, dropped, not "done"'], [['set', 'T-ONE', '--priority=P1'], 'set has no option --priority=P1'], [['set', 'T-ONE', '--force', 'x'], '--force needs a reason and --status closed'],
    [['set', 'T-ONE', 'T-TWO', '--done', '1'], '--done and --title take one task'],
    [['view', 'a', 'b'], 'view takes one id, status or archive'], [['check', '--dry-run'], 'check has no option --dry-run'],
  ]) test(`GIVEN the call "${args.join(' ')}" WHEN it runs THEN rc 2, the usage is shown and nothing is written`, async () => {
    const p = project({ ...file('T-ONE'), ...file('T-TWO') }), before = tree(p.dir), r = await p.run(args, { input });
    assert.deepEqual([usage(r), tree(p.dir)], [{ rc: 2, first: `ERROR ${message}`, usage: true }, before], 'usage');
  });

  for (const args of [['add', 'T-A', 'x', '--body', '-'], ['put', 'project', 'x.md', '-']]) test(`GIVEN an open standard input that stays silent WHEN "${args.join(' ')}" runs THEN it ends with rc 2 and writes nothing`, async () => {
    const p = project(), before = tree(p.dir), r = await p.run(args);
    assert.deepEqual([usage(r), tree(p.dir)], [{ rc: 2, first: 'ERROR no input for 10 s', usage: true }, before], 'silent input');
  });

  test('GIVEN eight parallel adds WHEN the ids differ THEN the board lists all; WHEN the id is the same THEN exactly one wins', async () => {
    const p = project(), ids = range(1, 8, (i) => `T-P${i}`);
    // Only a child that reads takes 2 MB, so all eight are past their check for the id before the first one goes on.
    let reading = 0, go;
    const all = new Promise((done) => { go = done; }), hold = (stdin) => stdin.write('x'.repeat(2 ** 21), () => { if (++reading === ids.length) go(); all.then(() => stdin.end()); });
    const many = await Promise.all(ids.map((id) => p.run(['add', id, id])));
    const listed = p.read('board.md').match(/(?<=^\| \[)T-P\d\d/gm), same = await Promise.all(ids.map((id) => p.run(['add', 'T-SAME', id, '--body', '-'], { input: hold })));
    const check = await p.run(['check']), won = same.findIndex((r) => r.rc === 0);
    assert.deepEqual({ many: many.map((r) => r.rc), listed: listed.sort(), same: same.map((r) => r.rc).sort(), title: readTasks(p.board).find((t) => t.id === 'T-SAME').title, check: check.out },
      { many: ids.map(() => 0), listed: ids, same: [0, 1, 1, 1, 1, 1, 1, 1], title: ids[won], check: ['OK nothing to fix'] }, 'parallel adds');
  });

  test('GIVEN a workspace WHEN put writes and appends THEN bytes are kept, the task body is replaced below its frontmatter and references stay', async () => {
    const p = project({ ...file('T-A', { extra: 'mine' }, '## Context\nold\n\n## References\n- https://x.y\n'), 'tasks/T-A/notes.md': 'one\n' });
    const calls = [[['T-A', 'notes.md', '-', '--append'], 'next\n'], [['T-A', 'local/chat.txt', '-'], 'a\r\nb'], [['T-A', 'local/chat.txt', '-', '--append'], 'c'], [['project', 'METHODOLOGY.md', '-'], 'Lint.\n'],
      [['T-A', 't-a.md', '-'], '---\nid: T-Z\n---\n## Context\nnew\n'], [['T-A', './T-A.md', '-', '--append'], '\n## More\nx\n']];
    const got = [];
    for (const [args, input] of calls) got.push(await p.run(['put', ...args], { input }));
    assert.deepEqual({ rc: got.map((r) => r.rc), out: got.flatMap((r) => r.out), notes: p.read('tasks/T-A/notes.md'), chat: p.read('tasks/T-A/local/chat.txt'), method: p.read('commons/METHODOLOGY.md'), task: p.read('tasks/T-A/T-A.md') }, {
      rc: calls.map(() => 0), out: ['T-A/notes.md', 'T-A/local/chat.txt', 'T-A/local/chat.txt', '', 'T-A/T-A.md', 'T-A/T-A.md'].map((f) => `SAVED ${f ? `${T}/${f}` : `${F}/commons/METHODOLOGY.md`}`),
      notes: 'one\nnext\n', chat: 'a\r\nbc', method: 'Lint.\n', task: task('T-A', { extra: 'mine' }, '## Context\nnew\n\n## More\nx\n\n## References\n- https://x.y\n'),
    }, 'put');
  });

  // ---- set

  const OPEN = '## Context\n- [ ] not a requirement\n\n## Acceptance\n- [x] S1 one\n- [ ] **S2** two\n```x```\n\n### Later\n1. [ ] three\n- [ ]\n~~~\n- [ ] in code\n~~~\n<!-- - [ ] hidden -->\n\n## Notes\n- [ ] no box\n';
  const TICKED = OPEN.replace('[ ] **S2', '[x] **S2').replace('1. [ ]', '1. [x]');
  const gate = (status, boxes, asked, ...lines) => ['ERROR T-A stays ' + status + ': open boxes ' + boxes + ', blocking questions ' + asked, ...lines, NEXT];
  const NEXT = "NEXT finish them, tick boxes with --done, or add --force '<reason>'; nothing written";
  const OLD_ROWS = '| id | question | blocking | owner |\n|---|---|---|---|\n| AQ1 | open or closed? | yes | max |\n| AQ2 | later? | no | max |\n';
  const CLOSED = { status: 'closed', closed: '<NOW>' }, READ = `READ ${T}/T-A/T-A.md`;
  const PARTS = '## Acceptance\n- [] S1 reads `<!--`\n- [ ] S1.1 stops at `-->`\n- [x] S3 shows `[ ]`\n\n## Notes\n- [ ] no box\n\n## Acceptance of part two\n- [ ] S2 b\n';
  const ASKED = ['Q1 blocking: a?', '**Q2** — blocking: b?', 'Q3 **blocking**: c?', 'Q4 [blocking] d?', 'Q5 (blocking) e?'];
  for (const { name, was = {}, body = 'Text.\n', more = {}, crlf = false, beside, args, rc = 0, out, now = {}, bodyNow = body } of [
    { name: 'a todo task that starts', args: ['--status', 'progress', '--owner', 'max'], out: ['SET T-A todo -> progress, owner', `READ ${T}/T-A/T-A.md`], now: { status: 'progress', owner: 'max' } },
    { name: 'a start by someone else', was: { status: 'progress', owner: 'max' }, args: ['--status', 'progress', '--owner', 'eva', '--note', 'mine'], out: ['ALREADY T-A progress, owner max, file changed <TIME>', READ] },
    { name: 'a task that someone takes over', was: { status: 'progress', owner: 'max' }, args: ['--owner', 'eva'], out: ['SET T-A progress, owner'], now: { owner: 'eva' } },
    { name: 'a parked task with a long note', was: { status: 'progress' }, args: ['--status', 'todo', '--note', ' waits\nfor: QA '], out: ['SET T-A progress -> todo, note'], now: { status: 'todo', note: '"waits for: QA"' } },
    { name: 'a todo task for the backlog', args: ['--status', 'backlog'], out: ['SET T-A todo -> backlog'], now: { status: 'backlog' } },
    { name: 'a task in progress for the backlog', was: { status: 'progress', owner: 'max' }, args: ['--status', 'backlog', '--note', 'later'], out: ['SET T-A progress -> backlog, note'], now: { status: 'backlog', note: 'later' } },
    { name: 'an accepted idea with new fields', was: { status: 'backlog', extra: 'mine' }, more: file('EPIC-B'), args: ['--status', 'todo', '--title', 'New', '--priority', 'P1', '--epic', 'EPIC-B'], out: ['SET T-A backlog -> todo, title, priority, epic'], now: { status: 'todo', title: 'New', priority: 'P1', epic: 'EPIC-B' } },
    { name: 'a task leaving its epic', was: { epic: 'EPIC-GONE' }, args: ['--epic', 'none'], out: ['SET T-A todo, epic'], now: { epic: '' } },
    { name: 'a finished task', was: { status: 'progress' }, args: ['--status', 'closed'], out: ['SET T-A progress -> closed'], now: CLOSED },
    { name: 'a second close', was: { status: 'closed', closed: '2026-01-02' }, args: ['--status', 'closed'], out: ['ALREADY T-A closed'] },
    { name: 'a closed task that starts again', was: { status: 'closed', closed: '2026-01-02' }, args: ['--status', 'progress'], out: ['SET T-A closed -> progress', `READ ${T}/T-A/T-A.md`], now: { status: 'progress', closed: '' } },
    { name: 'an unknown status', was: { status: 'doing' }, args: ['--status', 'todo'], out: ['SET T-A doing -> todo'], now: { status: 'todo' } },
    { name: 'a box by label and one by number', body: OPEN, args: ['--done', 'S2,3'], out: ['SET T-A todo, boxes 3/3'], bodyNow: TICKED },
    { name: 'repeated labels and numbers', body: PARTS, args: ['--done', 'S1', '--done', '4, S3'], out: ['SET T-A todo, boxes 3/4'], bodyNow: PARTS.replace('[] S1', '[x] S1').replace('[ ] S2', '[x] S2') },
    { name: 'open boxes in two Acceptance sections', body: PARTS, args: ['--status', 'closed', '--done', 'S1'], rc: 1, out: gate('todo', 2, 0, 'BOX T-A 2 [ ] S1.1 stops at `-->`', 'BOX T-A 4 [ ] S2 b') },
    { name: 'a byte order mark and Windows line ends', body: OPEN, crlf: true, args: ['--status', 'closed', '--done', 'S2,3', '--note', 'ok'], out: ['SET T-A todo -> closed, boxes 3/3, note'], now: { ...CLOSED, note: 'ok' }, bodyNow: TICKED },
    { name: 'a close with open boxes', body: OPEN, args: ['--status', 'closed'], rc: 1, out: gate('todo', 2, 0, 'BOX T-A 2 [ ] **S2** two', 'BOX T-A 3 [ ] three') },
    { name: 'a close with its last boxes', body: OPEN, args: ['--status', 'closed', '--done', 'S2,3'], out: ['SET T-A todo -> closed, boxes 3/3'], now: CLOSED, bodyNow: TICKED },
    { name: 'boxes without an Acceptance heading', body: 'Do it.\n- [ ] S1 one\n- [ ] Q1 later?\n', args: ['--status', 'closed'], rc: 1, out: gate('todo', 1, 0, 'BOX T-A 1 [ ] S1 one') },
    { name: 'new blocking questions', more: { 'tasks/T-A/spec-api.md': [...ASKED, 'Q6 non-blocking: f?', 'Q7 is it blocking?'].map((q) => `- [ ] ${q}\n`).join('') + '- [x] Q8 blocking: done\n' }, args: ['--status', 'closed'], rc: 1, out: gate('todo', 0, 5, ...ASKED.map((q) => `QUESTION T-A ${q}`)) },
    { name: 'a table of quarters', body: '| quarter | plan | done |\n|---|---|---|\n| Q1 | ship | yes |\n', args: ['--status', 'closed'], out: ['SET T-A todo -> closed'], now: CLOSED },
    { name: 'an old blocking question', more: { 'tasks/T-A/design.md': OLD_ROWS }, args: ['--status', 'closed'], rc: 1, out: gate('todo', 0, 1, 'QUESTION T-A AQ1 blocking: open or closed?') },
    { name: 'a forced close', was: { note: 'old' }, body: OPEN, more: { 'tasks/T-A/design.md': OLD_ROWS }, args: ['--status', 'closed', '--force', 'not needed'], out: ['SET T-A todo -> closed, force'], now: { ...CLOSED, note: '"forced: not needed; old"' } },
    { name: 'a forced close with a new note', was: { note: 'old' }, body: OPEN, args: ['--status', 'closed', '--force', 'x', '--note', 'new'], out: ['SET T-A todo -> closed, force, note'], now: { ...CLOSED, note: '"forced: x; new"' } },
    { name: 'a close while another folder cannot be joined', more: { ...file('T-X'), 'tasks/T-X/notes': 'n', 'archive/T-X/notes/a': 'a' }, args: ['--status', 'closed'], out: ['SET T-A todo -> closed', `PROBLEM ${F}/archive/T-X: <E>; repair it by hand, then run check`], now: CLOSED },
    { name: 'a forced close together with an epic that has open tasks', more: { ...file('EPIC-B'), ...file('T-C', { epic: 'EPIC-B', status: 'backlog' }) }, args: ['EPIC-B', '--status', 'closed', '--force', 'x'], rc: 1, out: ['ERROR EPIC-B has open tasks: T-C; close them or take them out with --epic none', NEXT] },
    { name: 'a new spec level', args: ['--spec', 'full'], out: ['SET T-A todo, spec', `OWED spec full for T-A: /task-spec writes ${T}/T-A/spec.md before any code`], now: { spec: 'full' }, beside: { 'spec.md': '# T-A full\n\n<!-- how, not what -->\n## Approach\n\n## Questions\n' } },
    ...['spec.md', 'design.md'].map((name) => ({ name: `a new level over a finished ${name}`, more: { [`tasks/T-A/${name}`]: 'Done.\n' }, args: ['--spec', 'full'], out: ['SET T-A todo, spec'], now: { spec: 'full' } })),
    { name: 'a spec level on a closed task', was: { status: 'closed', closed: '2026-01-02' }, args: ['--spec', 'short'], out: ['SET T-A closed, spec'], now: { spec: 'short' } },
  ]) test(`GIVEN ${name} WHEN set runs THEN rc ${rc} and only the named fields change`, async () => {
    const lines = (text) => (crlf ? text.replace(/\n/g, '\r\n') : text), own = lines(task('T-A', was, body));
    const p = project({ 'tasks/T-A/T-A.md': crlf ? `\uFEFF${own}` : own, ...more }), before = tree(p.dir), r = await p.run(['set', 'T-A', ...args]);
    const { 'T-A.md': _, ...rest } = tree(join(p.board, 'tasks/T-A')), given = Object.fromEntries(Object.entries(more).filter(([k]) => k.startsWith('tasks/T-A/')).map(([k, v]) => [k.slice(10), Buffer.from(v).toString('latin1')]));
    const same = JSON.stringify(tree(p.dir)) === JSON.stringify(before);
    assert.deepEqual({ rc: r.rc, out: r.out.map(steady), same, rest, text: p.read('tasks/T-A/T-A.md').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/, '<NOW>') }, { rc, out, same: rc === 1 || out[0].startsWith('ALREADY'), rest: beside ?? given, text: lines(task('T-A', { ...was, ...now }, bodyNow)) }, 'set');
  });

  test('GIVEN a missing template WHEN add has already saved a reference THEN it is refused and the folder is gone', async () => {
    const p = project(file('T-A'), { root: { 'log.txt': 'x' } });
    rmSync(join(p.board, 'templates/spec.md'));
    const before = tree(p.dir), r = await p.run(['add', 'T-NEW', 'x', '--spec', 'short', '--ref', 'log.txt']);
    assert.deepEqual([r, tree(p.dir)], [{ rc: 1, out: [`ERROR ${F}/templates/spec.md is missing; run /brewtools:task-board-setup upgrade`] }, before], 'failed add');
  });

  test('GIVEN no Git, no archive and a full board WHEN tasks close THEN those deleted by the same call are reported', async () => {
    const ids = range(1, 7, (i) => `T-N${i}`), p = project(merge(ids.map((id) => file(id))), { kit: { cap: 1, archive: 0 } }), r = await p.run(['set', ...ids, '--status', 'closed']);
    assert.deepEqual({ ...r, left: names(join(p.board, 'tasks')), archive: names(join(p.board, 'archive')) }, { rc: 0, out: [...ids.map((id) => `SET ${id} todo -> closed`), 'ARCHIVED T-N07', 'ARCHIVED T-N06', 'DELETED T-N07', 'DELETED T-N06', 'DELETED files that Git never had: 2'], left: ids.slice(0, 5), archive: [] }, 'closed and deleted');
  });

  test('GIVEN an epic and its last task WHEN both close in one call THEN both are closed', async () => {
    const p = project({ ...file('EPIC-A'), ...file('T-A', { epic: 'EPIC-A' }) }), r = await p.run(['set', 'EPIC-A', 'T-A', '--status', 'closed']);
    assert.deepEqual({ ...r, now: readTasks(p.board).map((t) => [t.id, t.status]) }, { rc: 0, out: ['SET EPIC-A todo -> closed', 'SET T-A todo -> closed'], now: [['EPIC-A', 'closed'], ['T-A', 'closed']] }, 'epic close');
  });

  test('GIVEN a task in progress with spec, notes, epic and methods WHEN it starts again THEN its owner and the same reading list are shown', async () => {
    const p = project({ ...file('T-A', { status: 'progress', owner: 'max', epic: 'EPIC-A', spec: 'short' }), 'tasks/T-A/spec.md': '# T-A\nDo this.\n', 'tasks/T-A/notes.md': 'n', 'tasks/T-A/METHODOLOGY.md': 'm',
      ...file('EPIC-A', { spec: 'full' }), 'tasks/EPIC-A/spec.md': '---\nkind: spec\n---\n# Only a head\n<!-- a\nb -->\n', 'tasks/EPIC-A/METHODOLOGY.md': 'm', 'commons/METHODOLOGY.md': 'm' });
    utimesSync(join(p.board, 'tasks/T-A/T-A.md'), new Date(2026, 0, 2, 3, 4), new Date(2026, 0, 2, 3, 4));
    assert.deepEqual(await p.run(['set', 'T-A', '--status', 'progress']), { rc: 0, out: ['ALREADY T-A progress, owner max, file changed 2026-01-02 03:04',
      ...['T-A/T-A.md', 'T-A/spec.md', 'T-A/notes.md', 'EPIC-A/EPIC-A.md'].map((f) => `READ ${T}/${f}`), ...['tasks/T-A', 'tasks/EPIC-A', 'commons'].map((f) => `METHOD ${F}/${f}/METHODOLOGY.md`)] }, 'second start');
  });

  test('GIVEN an archived task with files WHEN it starts THEN it is back in tasks/ with all of them; an idea alone in its folder can be dropped', async () => {
    const p = project({ ...archived('T-OLD', '2026-01-01'), 'archive/T-OLD/local/x': 'x', ...file('T-IDEA', { status: 'backlog' }) });
    const start = await p.run(['set', 'T-OLD', '--status', 'progress']), drop = await p.run(['set', 'T-IDEA', '--status', 'dropped']);
    assert.deepEqual({ start, drop, archive: names(join(p.board, 'archive')), files: tree(join(p.board, 'tasks')) }, {
      start: { rc: 0, out: ['SET T-OLD archived -> progress', `READ ${T}/T-OLD/T-OLD.md`] }, drop: { rc: 0, out: ['DROPPED T-IDEA: Title T-IDEA'] }, archive: [],
      files: { 'T-OLD/': '', 'T-OLD/T-OLD.md': task('T-OLD', { status: 'progress' }), 'T-OLD/local/': '', 'T-OLD/local/x': 'x' },
    }, 'reopen and drop');
  });

  // ---- view and board.md

  test('GIVEN a full board and a broken board.md WHEN view runs THEN it answers from the task files and writes nothing', async () => {
    const p = project({ ...file('T-A', { status: 'progress', owner: 'max', priority: 'P1', spec: 'short', note: 'waits' }), 'tasks/T-A/spec.md': '# head\n- [ ] Q1 blocking: a?\n- [ ] Q2 b?\n', ...file('T-B', { spec: 'full' }), ...file('T-C', { priority: 'P1' }),
      ...file('T-I', { status: 'backlog' }), ...file('T-D', { status: 'closed', closed: '2026-01-02' }), ...archived('T-Z', '2026-01-01'), 'todo/T-X.md': 'x', 'specs/SPEC_TEMPLATE.md': 'x', 'backlog/README.md': 'x', 'board.md': '<<<<<<< broken' });
    const before = tree(p.dir), got = {};
    for (const what of ['', 'T-A', 'backlog', 'closed', 'archive']) got[what] = await p.run(['view', ...(what ? [what] : [])]);
    const COUNTS = 'COUNTS progress 1, todo 2, backlog 1, closed 1, archive 1', ROW = 'PROGRESS T-A P1, owner max: Title T-A (waits)', ASKED = ['QUESTION T-A Q1 blocking: a?', 'QUESTION T-A Q2 b?'];
    assert.deepEqual({ got, tree: tree(p.dir) }, { got: {
      '': { rc: 0, out: [COUNTS, ROW, 'TODO T-C P1: Title T-C', 'TODO T-B P2: Title T-B', ...ASKED, `OWED spec full for T-B: /task-spec writes ${T}/T-B/spec.md before any code`, 'PROBLEM old folders hold task files: todo/; run /brewtools:task-board-setup upgrade'] },
      'T-A': { rc: 0, out: [ROW, 'FIELDS priority P1, owner max, epic --, spec short, created 2026-01-01, closed --', `FILE ${T}/T-A/T-A.md`, `FILE ${T}/T-A/spec.md`, ...ASKED] },
      backlog: { rc: 0, out: [COUNTS, 'BACKLOG T-I P2: Title T-I'] }, closed: { rc: 0, out: [COUNTS, 'CLOSED T-D 2026-01-02: Title T-D'] }, archive: { rc: 0, out: [COUNTS, 'ARCHIVE T-Z 2026-01-01: Title T-Z'] },
    }, tree: before }, 'view');
  });

  const BEGIN = '<!-- tasks:begin (generated by tasks.mjs, never edit by hand) -->', END = '<!-- tasks:end -->', EMPTY = [BEGIN, 'Counts: progress 0, todo 0, backlog 1, closed 1, archive 1', '', '## Progress', '', '## Todo', '', '## Closed', '',
    '| id | title | closed | note |', '| --- | --- | --- | --- |', '| [T-D](tasks/T-D/T-D.md) | Title T-D | 2026-01-02 | -- |', '', '<details><summary>Backlog (1)</summary>', '', '- [T-I](tasks/T-I/T-I.md) Title T-I', '', '</details>', END].join('\n');
  for (const [name, text, expected] of [
    ['no board.md', null, `# Task board\n\n${EMPTY}\n`],
    ['a board without the block', 'Mine  \nno line end', `Mine  \nno line end\n\n${EMPTY}\n`],
    ['text around an old block', `\n\n Mine \t\n${BEGIN}\nold\n${END} tail\n\n\n`, `\n\n Mine \t\n${EMPTY} tail\n\n\n`],
    ['a merge conflict inside the block', `A\n${BEGIN}\n<<<<<<< HEAD\n| a |\n=======\n| b |\n>>>>>>> x\n${END}\nB\n`, `A\n${EMPTY}\nB\n`],
    ['Windows line ends', `A\r\n${BEGIN}\r\n${END}\r\nB\r\n`, `A\r\n${EMPTY.replace(/\n/g, '\r\n')}\r\nB\r\n`],
  ]) test(`GIVEN ${name} WHEN check runs THEN the block is right, the other text is byte-equal and a second check finds nothing`, async () => {
    const p = project({ ...file('T-I', { status: 'backlog' }), ...file('T-D', { status: 'closed', closed: '2026-01-02' }), ...archived('T-Z', '2026-01-01') });
    if (text === null) rmSync(join(p.board, 'board.md')); else writeFileSync(join(p.board, 'board.md'), text);
    const first = await p.run(['check']), second = await p.run(['check']);
    assert.deepEqual({ first, second, text: p.read('board.md') }, { first: { rc: 0, out: [`FIXED ${F}/board.md`] }, second: { rc: 0, out: ['OK nothing to fix'] }, text: expected }, 'board.md');
  });

  test('GIVEN a doubled marker, an unknown status, strays and old folders WHEN add and check run THEN board.md stays and each problem has its line', async () => {
    const text = `${BEGIN}\nmine\n${BEGIN}\n${END}\n`, p = project({ ...file('T-A', { status: 'doing', title: '"half \\ud83d"' }), ...BROKEN, 'tasks/T-B.md': 'x', 'tasks/T-C/local/x': 'x', 'archive/T-D/local/x': 'x', 'closed/T-E.md': 'x', 'specs/T-E-shot.png': 'x' });
    writeFileSync(join(p.board, 'board.md'), text);
    const MARKERS = `PROBLEM ${F}/board.md needs one ${BEGIN} and one ${END} below it: repair them by hand, then run check`;
    const add = await p.run(['add', 'T-NEW', 'x']), check = await p.run(['check']);
    assert.deepEqual({ add: [add.rc, add.out.at(-1)], check, text: p.read('board.md') }, { add: [0, MARKERS], check: { rc: 1, out: [MARKERS, 'PROBLEM T-A has status "doing"; set T-A --status todo', `PROBLEM T-MERGE has merge conflict markers; resolve them in ${T}/T-MERGE/T-MERGE.md`, `PROBLEM T-TWICE has the key status twice; keep one in ${T}/T-TWICE/T-TWICE.md`,
      'PROBLEM no task file: tasks/T-B.md, tasks/T-C, archive/T-D; it may be on another branch, else add the task or delete the entry', 'PROBLEM old folders hold task files: closed/ specs/; run /brewtools:task-board-setup upgrade'] }, text }, 'problems');
  });

  // ---- retention

  const C = (from, to) => range(from, to, (i) => 'T-C' + i), R = (from, to) => range(from, to, (i) => 'T-R' + i);
  const history = (n) => merge(range(1, n, (i) => archived('T-R' + i, dated(i, 2025))));
  const lines = (word, ids, end = '') => ids.map((id) => word + ' ' + id + end), BOARD = `FIXED ${F}/board.md`, OK = ['OK nothing to fix'];
  const NONE = { cap: 3, archive: 0 }, repo = { repo: true }, IGNORED = { root: { '.gitignore': '.claude/\n' }, repo: true }, WAIT = ': not committed';
  for (const { name, files, options = repo, env, prepare, archive = [], gone = [], waits = [], out, rc = 0, tasks, left, text } of [
    { name: '30 rows', files: closedTasks(30), out: OK, tasks: C(1, 30), left: [] },
    { name: '31 rows', files: closedTasks(31), archive: C(1, 10), out: [...lines('ARCHIVED', C(1, 10)), BOARD], tasks: C(11, 31), left: C(1, 10) },
    { name: '40 open tasks and six closed', files: { ...closedTasks(6), ...merge(range(1, 40, (i) => file('T-O' + i))) }, archive: C(1, 1), out: ['ARCHIVED T-C01', 'OVER CAP 40 open, cap 30', BOARD], tasks: [...C(2, 6), ...range(1, 40, (i) => 'T-O' + i)], left: C(1, 1) },
    { name: 'a backlog above the cap', files: { ...closedTasks(6), ...merge(range(1, 40, (i) => file('T-O' + i, { status: 'backlog' }))) }, out: OK, tasks: [...C(1, 6), ...range(1, 40, (i) => 'T-O' + i)], left: [] },
    { name: 'a closed task without a date', files: { ...closedTasks(30), ...file('T-UNDATED', { status: 'closed' }) }, archive: ['T-UNDATED', ...C(1, 9)], out: [...lines('ARCHIVED', ['T-UNDATED', ...C(1, 9)]), BOARD], tasks: C(10, 30), left: [...C(1, 9), 'T-UNDATED'],
      text: ['archive/T-UNDATED/T-UNDATED.md', task('T-UNDATED', { status: 'closed', closed: '<NOW>' })] },
    { name: 'an open epic and a closed one with an open task', files: { ...file('EPIC-OPEN', { status: 'progress' }), ...file('EPIC-SHUT', { status: 'closed', closed: '2025-01-01' }), ...file('T-KID', { epic: 'EPIC-SHUT' }), ...closedTasks(28, { epic: 'EPIC-OPEN' }) },
      archive: C(1, 10), out: [...lines('ARCHIVED', C(1, 10)), BOARD], tasks: ['EPIC-OPEN', 'EPIC-SHUT', ...C(11, 28), 'T-KID'], left: C(1, 10) },
    { name: '31 archived and committed, called from a Git hook', files: history(31), env: { GIT_DIR: '/nowhere', GIT_INDEX_FILE: '/nowhere', GIT_WORK_TREE: '/nowhere' }, gone: R(1, 1), out: ['DELETED T-R01', BOARD], tasks: [], left: R(2, 31) },
    { name: 'archived files that Git lacks, in a subfolder of the repository', files: { ...history(33), 'archive/T-R03/local/x': 'x' }, options: { repo: true, nest: 'packages/app' }, prepare: ({ board }) => put(board, { 'archive/T-R01/new.txt': 'x', ...merge([archived('T-R02', '2025-01-02')].map((f) => ({ 'archive/T-R02/T-R02.md': `${Object.values(f)[0]}changed\n` }))) }),
      gone: R(3, 3), waits: R(1, 2), out: ['DELETED T-R03', 'DELETED files that Git never had: 1', ...lines('WAITS', R(1, 2), WAIT), BOARD], tasks: [], left: [...R(1, 2), ...R(4, 33)] },
    { name: 'changes hidden from git status', files: history(3), options: { kit: NONE, repo: true }, prepare: ({ dir, board }) => ['--assume-unchanged', '--skip-worktree'].forEach((flag, i) => { const path = `archive/T-R0${i + 1}/T-R0${i + 1}.md`; git(dir, 'update-index', flag, `${F}/${path}`); put(board, { [path]: task(`T-R0${i + 1}`, { status: 'closed', closed: `2025-01-0${i + 1}` }, 'edit\n') }); }),
      gone: R(3, 3), waits: R(1, 2), out: ['DELETED T-R03', ...lines('WAITS', R(1, 2), WAIT), BOARD], tasks: [], left: R(1, 2) },
    { name: 'nested repositories', files: { ...history(3), 'archive/T-R03/local/poc/.git': 'gitdir: /nowhere\n', 'archive/T-R01/poc/x': 'x' }, options: { kit: NONE }, prepare: ({ dir, board }) => { commit(join(board, 'archive/T-R01/poc')); commit(dir); },
      gone: R(2, 3), waits: R(1, 1), out: ['DELETED T-R02', 'DELETED T-R03', 'DELETED files that Git never had: 1', 'WAITS T-R01: not committed', BOARD], tasks: [], left: R(1, 1) },
    { name: 'epics that open ideas hold, on the board and in the archive', files: { ...merge(range(1, 4, (i) => ({ ...file('EPIC-E' + i, { status: 'closed', closed: '2026-01-01' }), ...file('T-K' + i, { status: 'backlog', epic: 'EPIC-E' + i }) }))), ...archived('EPIC-Z', '2020-01-01'), ...file('T-Z', { status: 'backlog', epic: 'EPIC-Z' }) }, options: { kit: NONE, repo: true },
      out: ['OVER CAP 4 open, cap 3'], tasks: [...range(1, 4, (i) => 'EPIC-E' + i), ...range(1, 4, (i) => 'T-K' + i), 'T-Z'], left: ['EPIC-Z'] },
    { name: 'files with a doubled key', files: { ...closedTasks(6), ...file('T-C01', { status: 'closed\nstatus: closed', closed: '2026-01-01' }), 'archive/T-R01/T-R01.md': task('T-R01', { status: 'closed\nstatus: closed', closed: '2025-01-01' }) }, options: { kit: NONE, repo: true }, rc: 1,
      out: [`PROBLEM T-C01 has the key status twice; keep one in ${T}/T-C01/T-C01.md`, `PROBLEM T-R01 has the key status twice; keep one in ${F}/archive/T-R01/T-R01.md`], tasks: C(1, 6), left: R(1, 1) },
    { name: 'a board that Git ignores', files: { ...history(31), 'archive/T-R01/local/x': 'x' }, options: IGNORED, gone: R(1, 1), out: ['DELETED T-R01', 'DELETED files that Git never had: 2', BOARD], tasks: [], left: R(2, 31) },
    { name: 'no Git', files: history(31), options: {}, gone: R(1, 1), out: ['DELETED T-R01', 'DELETED files that Git never had: 1', BOARD], tasks: [], left: R(2, 31) },
    { name: 'a Git that fails', files: { ...closedTasks(31), ...history(31) }, options: { root: { '.git': 'gitdir: /nowhere\n' } }, archive: C(1, 10), rc: 1, out: [...lines('ARCHIVED', C(1, 10)), 'PROBLEM nothing deleted, git rev-parse failed', BOARD], tasks: C(11, 31), left: [...C(1, 10), ...R(1, 31)] },
    ...[['no limits', null], ['unreadable limits', '{'], ['limits out of range', { cap: 0, archive: -1 }], ['limits of a wrong type', { cap: '9', archive: '9' }], ['an endless archive', { cap: 30, archive: 'all' }]].map(([name, kit]) => (
      { name, files: { ...closedTasks(31), ...history(31) }, options: { kit, repo: true }, archive: C(1, 10), out: [...lines('ARCHIVED', C(1, 10)), BOARD], tasks: C(11, 31), left: [...C(1, 10), ...R(1, 31)] })),
    { name: 'a small cap, no archive and a saved kit', files: { ...closedTasks(6), 'archive/KIT-2026-01-01/TRACKER.md': 'mine' }, options: { kit: NONE, repo: true }, archive: C(1, 1), waits: C(1, 1), out: ['ARCHIVED T-C01', `WAITS T-C01${WAIT}`, BOARD], tasks: C(2, 6), left: ['KIT-2026-01-01', 'T-C01'] },
    { name: 'more than ten of each', files: { ...closedTasks(45), ...history(11) }, options: { kit: { cap: 30, archive: 0 }, repo: true }, archive: C(1, 20), gone: R(1, 11), waits: C(1, 20), out: ['ARCHIVED 20 tasks', 'DELETED 11 tasks', 'WAITS 20 tasks: not committed', BOARD], tasks: C(21, 45), left: C(1, 20) },
    { name: 'a second copy in the archive', files: { ...file('T-A', { status: 'progress' }), 'tasks/T-A/notes.md': 'same', ...archived('T-A', '2026-01-01'), 'archive/T-A/notes.md': 'same', 'archive/T-A/more.md': 'more' }, prepare: ({ board }) => ['tasks', 'archive'].forEach((root) => symlinkSync('../..', join(board, root, 'T-A/link'))), out: ['FIXED archive/T-A (closed) joined into tasks/T-A (progress), saved beside it: T-A.md.old, link.old'], tasks: ['T-A'], left: [],
      text: ['tasks/T-A/T-A.md.old', task('T-A', { status: 'closed', closed: '2026-01-01' })] },
  ]) test(`GIVEN ${name} WHEN check runs THEN exactly the named tasks move or go, as the dry run said`, async () => {
    const p = project(files, options);
    prepare?.(p);
    const before = tree(p.dir), dry = retain(p.board, { dryRun: true }), untouched = JSON.stringify(tree(p.dir)) === JSON.stringify(before), r = await p.run(['check'], { env });
    assert.deepEqual({ untouched, archived: dry.archived, deleted: dry.deleted, waits: dry.waits, rc: r.rc, out: r.out.map(steady), tasks: names(join(p.board, 'tasks')), left: names(join(p.board, 'archive')), text: text && [text[0], day(p.read(text[0])).replace('<DAY>', '2026-01-01')] },
      { untouched: true, archived: archive, deleted: gone, waits, rc, out, tasks, left, text }, 'retention');
  });

  test('GIVEN a full board WHEN tasks close one after another THEN an archived task waits for its commit and goes with the next close', async () => {
    const p = project({ ...closedTasks(5), ...file('T-X'), ...file('T-Y'), ...file('T-Z') }, { kit: { cap: 1, archive: 0 }, repo: true }), got = [];
    for (const [id, save] of [['T-X', false], ['T-Y', true], ['T-Z', true]]) {
      if (save) commit(p.dir);
      got.push(await p.run(['set', id, '--status', 'closed']));
    }
    const COMMIT = `COMMIT ${F}/ with the work`, OVER = 'OVER CAP 2 open, cap 1';
    assert.deepEqual({ got, archive: names(join(p.board, 'archive')) }, { got: [
      { rc: 0, out: ['SET T-X todo -> closed', 'ARCHIVED T-C01', `WAITS T-C01${WAIT}`, OVER, COMMIT] },
      { rc: 0, out: ['SET T-Y todo -> closed', 'ARCHIVED T-C02', 'DELETED T-C01', `WAITS T-C02${WAIT}`, COMMIT] },
      { rc: 0, out: ['SET T-Z todo -> closed', 'ARCHIVED T-C03', 'DELETED T-C02', `WAITS T-C03${WAIT}`, COMMIT] },
    ], archive: ['T-C03'] }, 'converges');
  });

  test('GIVEN local files left in a second checkout WHEN its tasks were archived, archived and deleted, or never there THEN they move, go, or stay with one line', async () => {
    const p = project({ ...file('T-A'), ...file('T-B'), ...file('T-BACK') }, repo), dir = join(TMP, `p${++count}`), board = join(dir, F);
    const move = (from, to) => { mkdirSync(join(p.board, 'archive'), { recursive: true }); renameSync(join(p.board, from), join(p.board, to)); };
    for (const id of ['T-A', 'T-B', 'T-BACK']) move('tasks/' + id, 'archive/' + id);
    commit(p.dir);
    git(TMP, 'clone', '-q', '--template=', p.dir, dir);
    put(board, { 'tasks/T-A/local/a': 'a', 'archive/T-B/local/b': 'b', 'archive/T-BACK/local/c': 'c', 'tasks/T-ELSE/local/d': 'd', 'archive/T-ELSE2/local/e': 'e' });
    move('archive/T-BACK', 'tasks/T-BACK');
    rmSync(join(p.board, 'archive/T-B'), { recursive: true });
    commit(p.dir);
    git(dir, 'pull', '-q');
    const dry = retain(board, { dryRun: true }), r = await cli(dir, ['check']);
    assert.deepEqual({ dry: [dry.deleted, dry.strays], ...r, tasks: Object.keys(tree(join(board, 'tasks'))), archive: Object.keys(tree(join(board, 'archive'))) }, {
      dry: [['T-B'], ['tasks/T-ELSE', 'archive/T-ELSE2']], rc: 1,
      out: ['FIXED tasks/T-A joined into archive/T-A (closed)', 'FIXED archive/T-BACK joined into tasks/T-BACK (todo)', 'DELETED T-B', 'DELETED files that Git never had: 1', BOARD, 'PROBLEM no task file: tasks/T-ELSE, archive/T-ELSE2; it may be on another branch, else add the task or delete the entry'],
      tasks: ['T-BACK/', 'T-BACK/T-BACK.md', 'T-BACK/local/', 'T-BACK/local/c', 'T-ELSE/', 'T-ELSE/local/', 'T-ELSE/local/d'], archive: ['T-A/', 'T-A/T-A.md', 'T-A/local/', 'T-A/local/a', 'T-ELSE2/', 'T-ELSE2/local/', 'T-ELSE2/local/e'],
    }, 'leftovers');
  });

  for (const [name, options, after] of [['a linked worktree', repo, [`COMMIT ${F}/ with the work`]], ['a tracked board below an ignored folder', { ...IGNORED, force: true }, []]]) test(`GIVEN ${name} WHEN a reference is saved and the task closes THEN LOCAL ONLY is said both times and COMMIT only if Git takes new tasks`, async () => {
    const p = project({}, { ...options, root: { ...options.root, 'log.txt': 'x' } }), dir = join(TMP, `p${++count}`), LOCAL = `LOCAL ONLY ${T}/T-A/local: not in Git, goes with this worktree`;
    git(p.dir, 'worktree', 'add', '-q', '--detach', dir);
    const add = await cli(dir, ['add', 'T-A', 'x', '--body', '-', '--ref', 'log.txt'], { input: 'x\n' }), close = await cli(dir, ['set', 'T-A', '--status', 'closed']);
    assert.deepEqual([add, close], [{ rc: 0, out: ['ADDED T-A todo P2', `FOLDER ${T}/T-A`, `FILE ${T}/T-A/T-A.md`, `SAVED ${T}/T-A/local/log.txt`, LOCAL, 'NOT COMMITTED: a new worktree will not have it'] }, { rc: 0, out: ['SET T-A todo -> closed', LOCAL, ...after] }], 'worktree');
  });
});
