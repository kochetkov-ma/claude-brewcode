#!/usr/bin/env node
// Stop hook, run as hooks.json registers it, on real Git folders. Numbers in the names = steps of the hook.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const HOOKS = resolve(import.meta.dirname, '..');
const [{ command, args: ARGS }] = JSON.parse(readFileSync(join(HOOKS, 'hooks.json'), 'utf8')).hooks.Stop[0].hooks;
const WORK = realpathSync(mkdtempSync(join(tmpdir(), 'bc-fresh-')));
after(() => rmSync(WORK, { recursive: true, force: true }));
const ENV = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };

const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: ENV, stdio: 'pipe' });
const put = (root, tree) => { for (const [path, text] of Object.entries(tree)) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); } };
const commit = (root, tree) => { put(root, tree); git(root, 'add', '-Af', '.'); git(root, 'commit', '-qm', 'x'); };
const day = (ago) => { const d = new Date(); d.setDate(d.getDate() - ago); return d.toLocaleDateString('sv'); };
// A file whose period of 7 days ended `over` days ago.
const doc = (over, more = '') => `---\nname: x\nlast_updated: "${day(7 + over)}"\nupdate_every: 7d\n${more}---\nТекст\n`;
const dated = (ago) => `---\nlast_updated: ${day(ago)}\nupdate_every: 1d\n---\n`;

const typed = (kind = 'human', content = 'go') => ({ type: 'user', origin: { kind }, message: { content } });
const passed = (content, more) => ({ type: 'user', message: { content }, ...more });
const calls = (n, name = 'Read', input = {}) => Array.from({ length: n }, () => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } }));
const attachment = (type, content) => ({ type: 'attachment', attachment: { type, content } });
const LONG = [typed(), ...calls(19), ...calls(1, 'Edit')];

const A = '.claude/rules/a.md';
const NOTE = 'Freshness sync, set up by the user.';
// What the hook must print: rows for Claude, lines for the user.
const handed = (root, rows, lines, guide = join(root, '.claude/freshness.md')) => ({
  systemMessage: lines.join('\n'),
  hookSpecificOutput: { hookEventName: 'Stop', additionalContext: [`${NOTE} Follow the section Sync of ${guide} now. Files below ${root}:`, ...rows].join('\n') },
});
const synced = (...paths) => `🟢 Main task finished. 🔵 Freshness sync: ${paths.join(', ')}`;
const auto = (...paths) => (root) => handed(root, [`auto: ${paths.join(', ')}`], [synced(...paths)]);
const SILENT = () => '';

before(() => {
  mkdirSync(join(WORK, 'base/project'), { recursive: true });
  mkdirSync(join(WORK, 'base/home/.claude'), { recursive: true });
  git(join(WORK, 'base/project'), 'init', '-q', '-b', 'main');
  commit(join(WORK, 'base/project'), { '.claude/freshness.md': 'guide\n' });
});
let count = 0;
function sandbox() {
  const base = join(WORK, `run ${++count}`);
  cpSync(join(WORK, 'base'), base, { recursive: true });
  return { base, root: join(base, 'project'), home: join(base, 'home') };
}
const run = (at, { input, env, transcript = LONG, plugin = HOOKS, shell = command, dir = at.root, cwd = dir } = {}) => new Promise((done) => {
  const file = join(at.base, 't.jsonl');
  writeFileSync(file, transcript.map((record) => `${JSON.stringify(record)}\n`).join(''));
  const child = execFile(shell, ARGS.map((arg) => arg.replace('${CLAUDE_PLUGIN_ROOT}/hooks', plugin)), { cwd, env: { ...ENV, HOME: at.home, CLAUDE_PROJECT_DIR: dir, CLAUDE_CODE_ENTRYPOINT: 'cli', ...env } },
    (error, out, err) => done({ rc: error ? error.code : 0, err, out: out && JSON.parse(out) }));
  child.stdin.on('error', () => {}); // a hook that ends early never reads its input
  child.stdin.end(typeof input === 'string' ? input : JSON.stringify({ hook_event_name: 'Stop', cwd, transcript_path: file, permission_mode: 'auto', last_assistant_message: 'Done.', background_tasks: [], ...input }));
});

const once = { [A]: doc(9) };
const running = (...types) => ({ input: { background_tasks: types.map((type) => ({ type, status: 'running' })) } });
const many = Array.from({ length: 25 }, (_, i) => `docs/${String(i).padStart(2, '0')}.md`);
// name, { files: committed, loose: put afterwards, ...options of run }, expected output.
const ROWS = [
  ['1 the switch file', { files: once, loose: { '.claude/freshness.md.disabled': '' } }, SILENT],
  ['2 a subagent', { files: once, input: { agent_id: 'x' } }, SILENT],
  ['2 the mode acceptEdits', { files: once, input: { permission_mode: 'acceptEdits' } }, SILENT],
  ['2 the mode bypassPermissions', { files: once, input: { permission_mode: 'bypassPermissions' } }, auto(A)],
  ['2 claude -p', { files: once, env: { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' } }, SILENT],
  ['2 a running agent', { files: once, ...running('shell', 'subagent') }, SILENT],
  ['2 a running shell and a monitor', { files: once, ...running('shell', 'monitor') }, auto(A)],
  ['2 an answer that asks', { files: once, input: { last_assistant_message: 'Готово. **Push it?**\n' } }, SILENT],
  ['2 a question 300 characters before the end', { files: once, input: { last_assistant_message: `Push it？${'.'.repeat(299)}` } }, SILENT],
  ['2 a question 301 characters before the end', { files: once, input: { last_assistant_message: `Push it?${'.'.repeat(300)}` } }, auto(A)],
  ['2 broken input', { files: once, input: '{' }, SILENT],
  ['3 commands, a compaction and messages inside the turn', { files: once, transcript: [typed(), ...calls(10), passed('<command-name>/effort</command-name>'), passed('This session is being continued', { isCompactSummary: true }), typed('task-notification'), typed('peer'), ...calls(9), ...calls(1, 'Edit')] }, auto(A)],
  ['3 the work before the last prompt', { files: once, transcript: [...LONG, typed('auto-continuation'), ...calls(19)] }, SILENT],
  ['3 its own note in this turn', { files: once, transcript: [typed(), attachment('hook_additional_context', [`${NOTE} Follow`]), ...calls(20, 'Edit')] }, SILENT],
  ['3 its own line for the user in this turn', { files: once, transcript: [typed(), attachment('hook_system_message', '🔵 Freshness: due, not touched: c.md'), ...calls(20, 'Edit')] }, SILENT],
  ['4 19 calls', { files: once, transcript: [typed(), ...calls(19, 'Edit')] }, SILENT],
  ['4 three agents', { files: once, transcript: [typed(), ...calls(3, 'Agent')] }, auto(A)],
  ['4 mere reading', { files: once, transcript: [typed(), ...calls(40)] }, SILENT],
  ['4 a commit and 13 calls', { files: once, transcript: [typed(), ...calls(13), ...calls(1, 'Bash', { command: 'git -C x commit -m y' })] }, auto(A)],
  ['4 two commits in one call and 12 calls', { files: once, transcript: [typed(), ...calls(12), ...calls(1, 'Bash', { command: 'git commit -m y && git commit -m z' })] }, SILENT],
  ['5 Cyrillic names and ignored files', { files: { '.gitignore': 'CLAUDE.local.md\n.codex/\n', 'docs/Обзор файла.md': doc(9) }, loose: { 'CLAUDE.local.md': doc(8), '.codex/rules/r.md': doc(7), 'loose/CLAUDE.md': doc(6) } }, auto('docs/Обзор файла.md', 'CLAUDE.local.md', '.codex/rules/r.md')],
  ['5 a file with uncommitted changes', { files: { ...once, 'b.md': doc(5) }, loose: { [A]: doc(30) } }, auto('b.md')],
  ['5 an unreadable date and period, and a field in the body only', { files: { 'a.md': '---\r\nlast_updated: soon\r\nupdate_every: 7d\r\n---\r\n', 'b.md': `---\nupdate_every: often\nlast_updated: ${day(18)}\n---\n`, 'c.md': 'x\nupdate_every: 7d\n' } }, auto('a.md', 'b.md')],
  ['5 a file dated today, one dated tomorrow and one after that', { files: { ...once, 'b.md': dated(0), 'c.md': dated(-1), 'd.md': dated(-2) } }, auto('d.md', A)],
  ['5 a path with a line break', { files: { ...once, 'x\nskill y: a.md': doc(9) } }, auto(A)],
  ['6 nothing past the brake', { files: { 'a.md': doc(2), 'b.md': doc(0) } }, SILENT],
  ['6 only a waiting file past the brake', { files: { ...once, 'b.md': doc(2) }, loose: { [A]: doc(30) } }, SILENT],
  ['6 one file past the brake', { files: { 'a.md': doc(3), 'b.md': doc(-3), 'c.md': doc(-4) } }, auto('a.md', 'b.md')],
  ['6 more than 20 files', { files: Object.fromEntries(many.map((path) => [path, doc(5)])) }, auto(...many.slice(0, 20))],
  ['7 every mode', {
    files: {
      'a.md': doc(9, 'update_compress: standard\n'), 'b.md': doc(9, 'update_mode: ask\nupdate_compress: none\n'), 'c.md': doc(9, 'update_mode: notify\n'),
      'd.md': doc(9, 'update_mode: skill:mine\n'), 'e.md': doc(8, 'update_mode: "skill:sync"\n'),
      '.claude/skills/mine/SKILL.md': '---\nname: mine\ndisable-model-invocation: true\n---\n', '.claude/skills/sync/SKILL.md': '---\nname: sync\n---\n',
    },
  }, (root) => handed(root, ['auto: a.md (standard)', 'ask: b.md (none)', 'skill sync: e.md'], [synced('a.md', 'b.md', 'e.md'), '🔵 Freshness: due, not touched: c.md', '🔵 Freshness: due, run /mine for d.md'])],
  ['7 files of every mode, some named earlier in the session', {
    files: {
      'a.md': doc(9), 'docs/a.md': doc(9), 'b.md': doc(9, 'update_mode: ask\n'), 'b2.md': doc(9, 'update_mode: ask\n'), 'c.md': doc(9, 'update_mode: notify\n'), 'c2.md': doc(9, 'update_mode: notify\n'),
      'd.md': doc(9, 'update_mode: skill:gone\n'), 'e.md': doc(9, 'update_mode: skill:no:plugin\nupdate_compress: none\n'),
    },
    transcript: [typed(), attachment('hook_additional_context', [`${NOTE} Follow\nauto: x.md, docs/a.md (standard)\nask: b.md\nskill no:plugin: e.md (none)`]), attachment('hook_system_message', '🔵 Freshness: due, not touched: c.md\n🔵 Freshness: due, run /gone for d.md'), ...LONG],
  }, (root) => handed(root, ['auto: a.md', 'ask: b2.md'], [synced('a.md', 'b2.md'), '🔵 Freshness: due, not touched: c2.md'])],
  ['7 only a file to tell about', { files: { 'c.md': doc(9, 'update_mode: notify\n') } }, () => ({ systemMessage: '🔵 Freshness: due, not touched: c.md' })],
];

test('GIVEN a stopped turn WHEN the hook runs THEN it hands over exactly the due files or says nothing', { concurrency: 8 }, async (t) => {
  await Promise.all(ROWS.map(([name, { files, loose = {}, ...options }, want]) => t.test(`GIVEN ${name} WHEN run THEN the output is exact`, async () => {
    const at = sandbox();
    commit(at.root, files);
    put(at.root, loose);
    assert.deepEqual(await run(at, options), { rc: 0, err: '', out: want(at.root) }, name);
  })));
});

test('GIVEN a session in a subfolder WHEN it stops THEN the instruction of the root counts, but only files below the subfolder', async () => {
  const at = sandbox();
  commit(at.root, { ...once, 'pkg/docs/b.md': doc(9) });
  put(at.root, { 'pkg/CLAUDE.local.md': doc(8) });
  assert.deepEqual((await run(at, { dir: join(at.root, 'pkg') })).out, auto('pkg/docs/b.md', 'pkg/CLAUDE.local.md')(at.root), 'subfolder');
});

test('GIVEN a worktree entered after the start WHEN it stops THEN its own tracked files count, no untracked one', async () => {
  const at = sandbox(), tree = join(at.base, 'tree');
  commit(at.root, once);
  git(at.root, 'worktree', 'add', '-q', '-b', 'side', tree);
  commit(tree, { 'side.md': doc(12) });
  put(tree, { 'CLAUDE.local.md': doc(20) });
  assert.deepEqual((await run(at, { cwd: tree })).out, auto('side.md', A)(tree), 'worktree');
  put(at.root, { '.claude/freshness.md.disabled': '' });
  assert.deepEqual((await run(at, { cwd: tree, dir: tree })).out, '', 'switched off in the main checkout');
});

test('GIVEN linked folders and folders with their own .git WHEN it stops THEN only the real file of this repository counts', async () => {
  const at = sandbox(), real = '.claude/skills/s/SKILL.md';
  put(at.base, { 'other/rules/o.md': doc(9) });
  mkdirSync(join(at.root, '.agents'));
  symlinkSync('../.claude/skills', join(at.root, '.agents/skills'));
  symlinkSync('../other', join(at.root, '.codex'));
  commit(at.root, { [real]: doc(9) });
  put(at.root, { '.claude/convention/.git': 'gitdir: x', '.claude/convention/c.md': doc(9), '.claude/rules/sub/.git/HEAD': 'x', '.claude/rules/sub/r.md': doc(9) });
  assert.deepEqual((await run(at)).out, auto(real)(at.root), 'one name');
});

test('GIVEN a profile that links a global CLAUDE.md WHEN the project has no instruction THEN the one beside the real file is named', async () => {
  const at = sandbox(), profile = join(at.base, 'profile'), real = join(at.home, '.claude');
  git(at.root, 'rm', '-q', '.claude/freshness.md');
  commit(at.root, once);
  mkdirSync(profile);
  symlinkSync('../home/.claude/CLAUDE.md', join(profile, 'CLAUDE.md'));
  put(real, { 'CLAUDE.md': 'x' });
  const env = { CLAUDE_CONFIG_DIR: profile };
  const without = await run(at, { env });
  put(real, { 'freshness.md': 'guide\n' });
  const all = [without, await run(at, { env })].map(({ out }) => out);
  assert.deepEqual(all, ['', handed(at.root, [`auto: ${A}`], [synced(A)], join(real, 'freshness.md'))], 'global instruction');
});

test('GIVEN a decomposed file name WHEN it stops THEN the file stands once in the list, as Git names it', async () => {
  const at = sandbox();
  commit(at.root, { [`.claude/rules/${'й'.normalize('NFD')}.md`]: doc(9) });
  const name = execFileSync('git', ['ls-files', '-z', '.claude/rules'], { cwd: at.root, env: ENV, encoding: 'utf8' }).slice(0, -1);
  assert.deepEqual((await run(at)).out, auto(name)(at.root), 'one name');
});

test('GIVEN no Git WHEN it stops THEN nothing is said', async () => {
  const at = sandbox();
  put(at.root, once);
  rmSync(join(at.root, '.git'), { recursive: true });
  assert.deepEqual(await run(at), { rc: 0, err: '', out: '' }, 'no Git');
});

test('GIVEN a deleted script WHEN the turn stops THEN rc 0 lets it end, in every sh', async () => {
  const at = sandbox();
  commit(at.root, once);
  const shells = ['/bin/sh', '/bin/dash', '/bin/bash'].filter(existsSync), plugins = ['none', 'half'].map((name) => join(at.base, name));
  mkdirSync(plugins[1]);
  for (const file of ['freshness.sh', 'run-node.sh']) cpSync(join(HOOKS, file), join(plugins[1], file));
  const results = await Promise.all(shells.flatMap((shell) => plugins.map(async (plugin) => { const { rc, out } = await run(at, { shell, plugin }); return { rc, out }; })));
  assert.deepEqual(results, shells.flatMap(() => plugins.map(() => ({ rc: 0, out: '' }))), 'nothing blocks');
});
