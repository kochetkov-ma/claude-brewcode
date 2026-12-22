// Behaviour of scripts/semble.mjs, black box: scratch projects, stub uvx, exact trees before and after.
import assert from 'node:assert/strict';
import { isUtf8 } from 'node:buffer';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL = join(HERE, '..');
const SCRIPT = join(SKILL, 'scripts/semble.mjs');
const read = (...path) => readFileSync(join(...path), 'utf8');
const old = (name) => read(HERE, 'fixtures/old-6.16.1', name);
const sha = (text) => createHash('sha256').update(text).digest('hex');
const without = (tree, ...paths) => Object.fromEntries(Object.entries(tree).filter(([path]) => !paths.includes(path)));

// ── worlds: a tree maps a path below the project to a text, bytes, an object (JSON file) or '-> target' (symlink) ──
const worlds = [];
after(() => worlds.forEach((base) => rmSync(base, { recursive: true, force: true })));
const decode = (bytes) => bytes.toString(isUtf8(bytes) ? 'utf8' : 'latin1').replace(/ removed \d{4}-\d\d-\d\d$/gm, ' removed <date>');
const text = (value) => (typeof value === 'string' ? value : Buffer.isBuffer(value) ? decode(value) : `${JSON.stringify(value, null, 2)}\n`);

function world(tree) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'semble-')));
  worlds.push(base);
  const root = join(base, 'p');
  const own = sha(root);
  for (const dir of ['p', 'home', 'cfg', 'bin']) mkdirSync(join(base, dir));
  symlinkSync(process.execPath, join(base, 'bin/node'));
  for (const [path, value] of Object.entries(tree)) {
    const file = join(root, path.replace('<own>', own));
    mkdirSync(dirname(file), { recursive: true });
    if (text(value).startsWith('-> ')) symlinkSync(value.slice(3), file); else writeFileSync(file, Buffer.isBuffer(value) ? value : text(value).replace('"<root>"', JSON.stringify(root)));
  }
  return { base, root, own };
}

// JSON files compare by content, indent and final newline, the rest by bytes; an empty folder counts.
// The `version` stamp of the release does not: a file where only that differs may stay as it is.
function shape(path, body) {
  try {
    return { json: JSON.parse(path.endsWith('.json') ? body : ''), indent: /^\{\n(\s+)/.exec(body)?.[1], end: body.endsWith('\n') };
  } catch { return body.replace(/^((# brewcode-meta: )?version[=:] ?)\S+/m, '$1*'); }
}
function snapshot({ base, root, own }, raw = false) {
  const tree = {};
  const walk = (dir) => {
    const names = readdirSync(dir);
    const label = (path) => relative(root, path).replace(own, '<own>').replace(/\.bak\.\d{10,}$/, '.bak.<epoch>');
    if (!names.length) tree[`${label(dir)}/`] = 'empty';
    for (const name of names) {
      const path = join(dir, name);
      if (path === join(base, 'bin') || path === join(base, 'uvx.log') || name === '.git') continue;
      const stat = lstatSync(path);
      if (stat.isDirectory()) walk(path);
      else if (stat.isSymbolicLink()) tree[label(path)] = `-> ${readlinkSync(path)}`;
      else tree[label(path)] = raw ? decode(readFileSync(path)) : shape(path, decode(readFileSync(path)));
    }
  };
  walk(base);
  return tree;
}
const EMPTY = { '../home/': 'empty', '../cfg/': 'empty' };
function expected(tree, raw = false) {
  const bare = Object.entries(EMPTY).filter(([dir]) => !Object.keys(tree).some((path) => path.startsWith(dir)));
  return Object.fromEntries([...bare, ...Object.entries(tree).map(([path, value]) => [path, raw ? text(value) : shape(path, text(value))])]);
}

// ── runs ──
// Hang guard only: no assertion depends on how long a run takes.
const HANG_MS = 600_000;
const TOPICS = {
  profile: /claude mcp remove semble_code -s (user|local)/, add: /run install to/, ignored: /ignored by git/,
  copy: /holds your server entry, env included/, list: /setup-skip\.txt: EISDIR/, download: /not downloaded/, unchecked: /not checked/, rejected: /turns semble_code off/, session: /new session/,
};
const topic = (line) => Object.keys(TOPICS).find((key) => TOPICS[key].test(line)) ?? line;
function run({ base, root }, args, env = {}, cwd = '.') {
  const PATH = [join(HERE, 'fixtures'), join(base, 'bin'), '/usr/bin', '/bin'].join(delimiter);
  const options = {
    cwd: join(root, cwd), timeout: HANG_MS, killSignal: 'SIGKILL',
    env: { PATH, HOME: join(base, 'home'), CLAUDE_CONFIG_DIR: join(base, 'cfg'), CLAUDE_PROJECT_DIR: root, UVX_LOG: join(base, 'uvx.log'), ...env },
  };
  return new Promise((resolve, reject) => execFile(process.execPath, [SCRIPT, ...args], options, (error, stdout, stderr) => {
    if (error?.killed) return reject(new Error(`killed by the hang guard, no verdict: semble.mjs ${args.join(' ')}`));
    const of = (word) => stdout.split('\n').filter((line) => line.startsWith(`${word} `)).map((line) => line.slice(word.length + 1));
    resolve({
      rc: error ? error.code : 0, out: stdout + stderr, state: of('STATE').at(-1)?.split(':')[0], will: of('WILL'), did: of('DID'), fail: stdout.split('\n').find((line) => line.startsWith('FAIL ')) ?? '',
      kept: of('KEPT').map((line) => line.split(/:? /)[0]).sort(),
      todo: [...new Set(of('TODO').map(topic))].filter((key) => key !== 'session').sort(),
    });
  }));
}
const noUvx = ({ base }) => ({ PATH: [join(base, 'bin'), '/usr/bin', '/bin'].join(delimiter) });

// ── what an install is ──
const PIN = /\bPIN = '([^']+)'/.exec(read(SCRIPT))[1];
const RULE = read(SKILL, 'assets/semble-first.md.template');
const IGNORE = read(SKILL, 'assets/sembleignore.template');
const TOOLS = ['mcp__semble_code__search', 'mcp__semble_code__find_related'];
const entry = (pin) => ({
  type: 'stdio', command: 'uvx', args: ['--python', '>=3.10,<3.15', '--from', `semble[mcp]==${pin}`, 'semble', '--content', 'code', 'docs', 'config'], alwaysLoad: true,
});
const servers = (semble_code, others) => ({ mcpServers: { ...others, semble_code } });
const F = { rule: '.claude/rules/semble-first.md', ignore: '.sembleignore', settings: '.claude/settings.json', local: '.claude/settings.local.json', mcp: '.mcp.json', memory: 'CLAUDE.md', profile: '../cfg/.claude.json' };
const NEW = {
  [F.rule]: RULE, [F.ignore]: IGNORE, [F.mcp]: servers(entry(PIN)),
  [F.settings]: { permissions: { allow: TOOLS }, enabledMcpjsonServers: ['semble_code'] },
};
const SKIP = '.claude/setup-skip.txt', REMOVED = { [SKIP]: 'semble-setup removed <date>\n' };
const UNREGISTERED = 'FAIL server: boom; the server is not registered, only .sembleignore is written';
const off = (tree, settings) => ({ ...without(tree, F.rule), [`${F.rule}.disabled`]: tree[F.rule], [F.settings]: settings });

// ── an install of 6.16.1, made by its own installer; one real hook text stands in for all three ──
const CACHE = `../home/${process.platform === 'darwin' ? 'Library/Caches' : '.cache'}`;
const FOREIGN_INDEX = { [`${CACHE}/semble-code/${'a'.repeat(64)}/index`]: 'other project', [`${CACHE}/semble/${'a'.repeat(64)}/index`]: 'other project' };
const HOOK = old('semble-stats.mjs'), HOOK_EDITED = `${HOOK}// mine\n`;
const SESSION = '.claude/hooks/semble-session.mjs', NOTES = { '.claude/semble/my-notes.md': 'mine\n' };
const OWN_HOOK = { type: 'command', command: 'node .claude/hooks/semble-reminder.mjs' };
const OWN_FILES = { '.claude/hooks/semble-reminder.mjs': '// my own hook, same name\n' };
const CLONE = {
  ...OWN_FILES, [F.rule]: old('semble-first.md'), [F.ignore]: old('sembleignore'), [F.memory]: old('CLAUDE.md'),
  [F.settings]: old('settings.json'), '.gitignore': 'node_modules/\n\n# brewcode:semble\n.claude/semble/\n',
  [SESSION]: HOOK, '.claude/hooks/semble-stats.mjs': HOOK, '.claude/hooks/semble-subagent.mjs': HOOK,
};
const PROFILE = { [F.profile]: servers({ command: 'uvx', args: ['--from', 'semble[mcp]==0.9.0', 'semble'] }) };
const OLD = {
  ...CLONE, ...PROFILE, ...FOREIGN_INDEX, [`${CACHE}/semble-code/<own>/index`]: 'old',
  '.claude/semble/state.json': { enabled: true, phase: 'ready' }, '.claude/semble/telemetry.jsonl': '{}\n',
  [F.local]: { model: 'opus', hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR"/.claude/hooks/semble-prefetch.mjs' }, OWN_HOOK] }] } },
};
const OLD_OFF = { ...OLD, '.claude/semble/state.json': { enabled: false, phase: 'disabled' } };
// The user's part of those files, which every mode must leave alone.
const own = (allow, more) => ({
  model: 'opus', permissions: { allow: ['Bash(git status:*)', ...allow], deny: ['Read(./.env)'] },
  hooks: {
    SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: 'echo own' }] }],
    PostToolUse: [{ matcher: `${TOOLS.join('|')}|Bash|Grep|Glob|Read`, hooks: [{ type: 'command', command: 'echo own observer' }] }],
  },
  ...more,
});
const OWN = { ...OWN_FILES, [F.memory]: '# My project\n\nOwn text.\n\n## Own section\n\nMore own text.\n', '.gitignore': 'node_modules/\n' };
const REPAIRED = { ...NEW, ...OWN, [F.settings]: own(TOOLS, { enabledMcpjsonServers: ['semble_code'] }) };
const MACHINE = { ...PROFILE, ...FOREIGN_INDEX, [F.local]: { model: 'opus', hooks: { SessionStart: [{ hooks: [OWN_HOOK] }] } } };

// ── a project with files of its own in other formats, and the same files edited after an old install ──
const USER = {
  [F.memory]: '# Mine\n', '.gitignore': 'dist/\n',
  [F.mcp]: '{\n\t"mcpServers": {\n\t\t"other": {\n\t\t\t"command": "x"\n\t\t}\n\t}\n}',
  [F.settings]: `${JSON.stringify({ enabledMcpjsonServers: ['other'], disabledMcpjsonServers: ['third'], hooks: {}, apiKeyHelper: null, permissions: { allow: ['Bash(ls:*)', 'mcp__semble_code__*'], ask: [] } }, null, 4)}\n`,
  '.claude/agents/sub/a.md': '---\nname: a\ntools: Read, Bash\n---\nBody\n',
};
const CONTENT = /^content_version: .*$/m;
const EDITED = {
  ...CLONE, [F.rule]: `${old('semble-first.md').replace(CONTENT, 'content_version: "6.0.0"')}\n- My own rule.\n`, [F.ignore]: `${old('sembleignore')}docs/big.md\n`,
  [F.memory]: old('CLAUDE.md').replace('Semantic search first', 'My words first'),
};
const EDITED_AFTER = { ...REPAIRED, [F.rule]: EDITED[F.rule].replace(CONTENT, CONTENT.exec(RULE)[0]), [F.ignore]: EDITED[F.ignore], [F.memory]: EDITED[F.memory] };
const CANDIDATES = '\n# --- brewcode:semble measured candidates ---\n# PROPOSALS ONLY\n# /web/   heavy-dir\n/docs/big.md\n# --- end brewcode:semble measured candidates ---\n';
const LAUNCHER = servers({ command: 'uvx', args: ['--from', 'our-semble-fork', 'semble'] });
const EXTRA = { ...entry('0.9.0'), env: { FAIL: '' } };
const MINE = { ...NEW, [F.rule]: '-> ../../my-rule.md', 'my-rule.md': `${RULE}- My own rule.\n` };
const PARKED = `${F.rule}.disabled`;
const NEW_OFF = off(NEW, { permissions: { allow: TOOLS }, disabledMcpjsonServers: ['semble_code'] });
const APPROVAL = { [F.local]: { enabledMcpjsonServers: ['semble_code'], permissions: { allow: [TOOLS[0]] } } };
const crlf = (body) => body.replaceAll('\n', '\r\n');
const LINKS = { [F.mcp]: '-> team.json', [F.memory]: '-> AGENTS.md', '.claude/agents': '-> ../crew', 'crew/a.md': '---\nname: a\ntools: Read\n---\n' };
const REJECTED = { '../cfg/settings.json': { disabledMcpjsonServers: ['semble_code'] } };
const VARIABLE = servers({ command: '${HOME}/semble.sh' });
const BOARD = '.claude/agents/task-tracker.md', agentOf = (tools) => `---\nname: task-tracker\ntools: ${tools}\ngenerated_by: "brewtools:task-board-setup"\n---\nBody\n`;
const TRIMMED = { ...without(NEW, F.ignore), '.claude/agents/a.md': USER['.claude/agents/sub/a.md'] };

describe('GIVEN a project WHEN modes run THEN the tree is exactly the expected one', { concurrency: 8 }, () => {
  const rows = [
    { name: 'empty repo, install', tree: {}, modes: ['install'], states: ['absent', 'ready'], want: NEW },
    { name: 'second install changes nothing', tree: NEW, modes: ['install'], states: ['ready', 'ready'], want: NEW, changes: 0 },
    { name: 'install then uninstall gives back every byte', tree: { ...USER, ...FOREIGN_INDEX, [`${CACHE}/semble/<own>/index`]: 'ours' }, modes: ['install', 'uninstall'],
      states: ['absent', 'ready', 'absent'], want: { ...USER, ...FOREIGN_INDEX, ...REMOVED }, raw: true },
    { name: 'disable then enable gives back every byte, an edited rule behind a link too', tree: MINE, modes: ['disable', 'enable'], states: ['ready', 'disabled', 'ready'], want: MINE, raw: true },
    { name: 'old install, upgrade', tree: OLD, modes: ['upgrade'], states: ['outdated', 'ready'], want: { ...REPAIRED, ...MACHINE }, todo: ['profile'] },
    { name: 'clone of an old install, upgrade', tree: CLONE, modes: ['upgrade'], states: ['broken', 'ready'], want: REPAIRED },
    { name: 'old install turned off, upgrade keeps it off', tree: OLD_OFF, modes: ['upgrade'], states: ['disabled', 'disabled'],
      want: { ...off(REPAIRED, own(TOOLS, { disabledMcpjsonServers: ['semble_code'] })), ...MACHINE }, todo: ['profile'] },
    { name: 'old install turned off, edited block, enable', tree: { ...OLD_OFF, [F.memory]: EDITED[F.memory] }, modes: ['enable'], states: ['disabled', 'ready'],
      want: { ...REPAIRED, ...MACHINE, [F.memory]: EDITED[F.memory] }, kept: [F.memory], todo: ['profile'] },
    { name: 'old install, uninstall', tree: OLD, modes: ['uninstall'], states: ['outdated', 'absent'], want: { ...OWN, ...MACHINE, ...REMOVED, [F.settings]: own([]) }, todo: ['profile'] },
    { name: 'edited rule, ignore file and block, upgrade', tree: EDITED, modes: ['upgrade'], states: ['broken', 'ready'], want: EDITED_AFTER, kept: [F.rule, F.ignore, F.memory] },
    { name: 'edited rule, ignore file and block, uninstall', tree: EDITED, modes: ['uninstall'], states: ['broken', 'absent'],
      want: { ...without(EDITED_AFTER, F.rule, F.mcp), ...REMOVED, [`${F.rule}.bak.<epoch>`]: EDITED[F.rule], [F.settings]: own([]) }, kept: [F.ignore, F.memory] },
    { name: 'approval and permissions in settings.local.json, uninstall', tree: { ...NEW, ...APPROVAL }, modes: ['uninstall'], states: ['ready', 'absent'], want: REMOVED },
    { name: 'links stay and their targets are cleaned, uninstall', tree: { ...NEW, ...LINKS, 'team.json': NEW[F.mcp], 'AGENTS.md': /<!-- BEGIN[^]*END brewcode:semble -->\n/.exec(old('CLAUDE.md'))[0] }, modes: ['uninstall'],
      states: ['outdated', 'absent'], want: { ...LINKS, ...REMOVED, 'team.json': {}, 'AGENTS.md': '' }, kept: ['.claude/agents'] },
    { name: 'private state file of an old install beside a tracked server, upgrade', tree: { ...NEW, '.claude/semble/state.json': { enabled: false } }, modes: ['upgrade'], states: ['outdated', 'ready'], want: NEW },
    { name: 'both rule copies, the same text, disable', tree: { ...NEW, [PARKED]: RULE }, modes: ['disable'], states: ['ready', 'disabled'], want: NEW_OFF },
    { name: 'both rule copies, the parked one edited, disable', tree: { ...NEW, [PARKED]: 'my words\n' }, modes: ['disable'], states: ['ready', 'disabled'], want: { ...NEW_OFF, [F.rule]: RULE, [PARKED]: 'my words\n' }, kept: [PARKED] },
    { name: 'CRLF alone is no edit, upgrade', tree: { ...NEW, [F.rule]: crlf(old('semble-first.md')), [F.ignore]: crlf(IGNORE) }, modes: ['upgrade'], states: ['outdated', 'ready'], want: { ...NEW, [F.ignore]: crlf(IGNORE) }, changes: 1 },
    { name: 'line the user took from the measured candidates, upgrade', tree: { ...NEW, [F.ignore]: old('sembleignore') + CANDIDATES }, modes: ['upgrade'],
      states: ['outdated', 'ready'], want: { ...NEW, [F.ignore]: `${IGNORE}/docs/big.md\n` }, kept: [F.ignore] },
    { name: 'two marker blocks, upgrade', tree: { ...NEW, [F.memory]: old('CLAUDE.md') + old('CLAUDE.md') }, modes: ['upgrade'],
      states: ['ready', 'ready'], want: { ...NEW, [F.memory]: old('CLAUDE.md') + old('CLAUDE.md') }, kept: [F.memory] },
    { name: 'parts the user removed, upgrade does not add them', tree: TRIMMED, modes: ['upgrade'], states: ['ready', 'ready'], want: TRIMMED, changes: 0, todo: ['add'] },
    { name: 'semble tools an older install put into the task board\'s agent, upgrade takes them out', tree: { ...NEW, [BOARD]: agentOf(`Read, Bash, ${TOOLS.join(', ')}`) }, modes: ['upgrade'],
      states: ['outdated', 'ready'], want: { ...NEW, [BOARD]: agentOf('Read, Bash') }, raw: true, changes: 1 },
    { name: 'older pin, upgrade changes only the pin and starts the entry with its own env', tree: { ...NEW, [F.mcp]: servers(EXTRA) }, modes: ['upgrade'], env: { FAIL: '1' },
      states: ['outdated', 'ready'], want: { ...NEW, [F.mcp]: servers({ ...EXTRA, args: entry(PIN).args }) }, changes: 1 },
    { name: 'newer pin stays', tree: { ...NEW, [F.mcp]: servers(entry('99.10.0')) }, modes: ['upgrade'], states: ['ready', 'ready'], want: { ...NEW, [F.mcp]: servers(entry('99.10.0')) }, changes: 0 },
    { name: 'own launcher, upgrade changes nothing and announces the start', tree: { ...NEW, [F.mcp]: LAUNCHER }, modes: ['upgrade'], states: ['ready', 'ready'], want: { ...NEW, [F.mcp]: LAUNCHER }, changes: 1, kept: [F.mcp] },
    { name: 'edited server entry, uninstall keeps it beside the file', tree: { ...NEW, [F.mcp]: servers({ ...EXTRA, args: entry(PIN).args }) }, modes: ['uninstall'], states: ['ready', 'absent'], want: { ...REMOVED, [`${F.mcp}.bak.<epoch>`]: servers({ ...EXTRA, args: entry(PIN).args }) }, raw: true, todo: ['copy'] },
    { name: 'own launcher, uninstall', tree: { ...NEW, [F.mcp]: LAUNCHER }, modes: ['uninstall'], states: ['ready', 'absent'], want: { [F.mcp]: LAUNCHER, [F.settings]: NEW[F.settings], ...REMOVED }, kept: [F.mcp] },
    { name: 'an entry with a variable is not started', tree: { ...NEW, [F.mcp]: VARIABLE }, modes: ['upgrade'], env: { FAIL: '1' }, states: ['ready', 'ready'], want: { ...NEW, [F.mcp]: VARIABLE }, changes: 0, kept: [F.mcp], todo: ['unchecked'] },
    { name: 'rejected in settings.local.json and in the profile, enable', tree: { ...NEW, ...REJECTED, [F.local]: { disabledMcpjsonServers: ['x', 'semble_code'] } }, modes: ['enable'],
      states: ['disabled', 'ready'], want: { ...NEW, ...REJECTED, [F.local]: { disabledMcpjsonServers: ['x'] } }, todo: ['rejected'] },
    { name: 'settings.json is a symlink and stays one', tree: { [F.settings]: '-> ../shared.json', 'shared.json': {} }, modes: ['install', 'uninstall'],
      states: ['absent', 'ready', 'absent'], want: { [F.settings]: '-> ../shared.json', 'shared.json': {}, ...REMOVED } },
    { name: 'a removal leaves its line beside a foreign one', tree: { [SKIP]: 'own-setup never' }, modes: ['install', 'uninstall'], states: ['absent', 'ready', 'absent'], want: { [SKIP]: `own-setup never\n${REMOVED[SKIP]}` } },
    { name: 'the next install takes only its own line out', tree: { [SKIP]: `own-setup never\n${REMOVED[SKIP]}` }, modes: ['install'], states: ['absent', 'ready'], want: { ...NEW, [SKIP]: 'own-setup never\n' } },
    { name: 'settings and servers that somebody writes during the search survive', tree: { [F.settings]: {}, [F.mcp]: {} }, modes: ['install'], env: { EDIT: JSON.stringify({ [F.settings]: { model: 'opus' }, [F.mcp]: { mcpServers: { late: { command: 'x' } } } }) }, states: ['absent', 'ready'], want: { ...NEW, [F.settings]: { ...NEW[F.settings], model: 'opus' }, [F.mcp]: servers(entry(PIN), { late: { command: 'x' } }) } },
    { name: 'server dies at start: rc 1, nothing is registered', tree: {}, modes: ['install'], env: { FAIL: '1' }, rc: 1, fail: UNREGISTERED, states: ['absent', 'absent'], want: { [F.ignore]: IGNORE } },
    { name: 'older pin, server dies: upgrade replaces nothing', tree: { ...NEW, [F.mcp]: servers(entry('0.9.0')) }, modes: ['upgrade'], env: { FAIL: '1' }, rc: 1, fail: 'FAIL server: boom, nothing written', states: ['outdated', 'outdated'], want: { ...NEW, [F.mcp]: servers(entry('0.9.0')) }, raw: true },
    { name: 'turned off, server dies: enable changes nothing', tree: NEW_OFF, modes: ['enable'], env: { FAIL: '1' }, rc: 1, fail: 'FAIL server: boom, nothing written', states: ['disabled', 'disabled'], want: NEW_OFF, raw: true },
    ...[['upgrade', REPAIRED, 'ready'], ['disable', off(REPAIRED, own(TOOLS, { disabledMcpjsonServers: ['semble_code'] })), 'disabled'], ['uninstall', { ...without(OWN, F.settings), [F.settings]: own([]), ...REMOVED }, 'absent']].map(([mode, want, state]) => ({
      name: `an edited hook and a file of the user beside the old state, ${mode} keeps both`, tree: { ...CLONE, ...NOTES, [SESSION]: HOOK_EDITED, '.claude/semble/state.json': { enabled: true } }, modes: [mode],
      states: ['broken', state], want: { ...want, ...NOTES, [`${SESSION}.bak.<epoch>`]: HOOK_EDITED } })),
    { name: 'a list of removed setups that nobody can read does not stop an install', tree: { [`${SKIP}/x`]: 'mine' }, modes: ['install'], states: ['absent', 'ready'], want: { ...NEW, [`${SKIP}/x`]: 'mine' }, todo: ['list'] },
    { name: 'server dies after an earlier removal: the line about the removal is gone', tree: { [SKIP]: `own-setup never\n${REMOVED[SKIP]}` }, modes: ['install'], env: { FAIL: '1' }, rc: 1, fail: UNREGISTERED, states: ['absent', 'absent'], want: { [F.ignore]: IGNORE, [SKIP]: 'own-setup never\n' } },
    { name: 'packages not on this machine yet: the download is announced and done', tree: {}, modes: ['install'], env: { FAIL: 'offline' }, states: ['absent', 'ready'], want: NEW, changes: 5 },
    { name: 'server answers the search with an error: rc 1', tree: {}, modes: ['install'], env: { FAIL: 'tool' }, rc: 1, fail: UNREGISTERED, states: ['absent', 'absent'], want: { [F.ignore]: IGNORE } },
  ];
  for (const { name, tree, modes, env, rc = 0, fail = '', states, want, raw = false, changes, kept = [], todo = [] } of rows) {
    test(name, async () => {
      const w = world(tree);
      const seen = { states: [], rcs: [], will: [], did: [] };
      let last;
      for (const mode of modes) {
        const before = snapshot(w, true);
        const dry = await run(w, [mode, '--dry-run'], env);
        assert.deepEqual([dry.rc, snapshot(w, true)], [0, before], `${mode} --dry-run writes nothing\n${dry.out}`);
        last = await run(w, [mode], env);
        seen.states.push(dry.state);
        seen.rcs.push(last.rc);
        const [early, rest] = [true, false].map((first) => dry.will.filter((line) => (mode === 'install' && line.includes(F.ignore)) === first));
        seen.will.push(rc === 0 ? [...early, ...rest] : early);
        seen.did.push(last.did);
      }
      const status = await run(w, ['status'], env);
      assert.deepEqual(
        { states: [...seen.states, status.state], rcs: seen.rcs, did: seen.did, changes: seen.did.at(-1).length, fail: last.fail, kept: last.kept, todo: last.todo, tree: snapshot(w, raw) },
        { states, rcs: modes.map(() => rc), did: seen.will, changes: changes ?? seen.did.at(-1).length, fail, kept: [...kept].sort(), todo, tree: expected(want, raw) },
        `${name}\n${last.out}`,
      );
    });
  }
});

describe('GIVEN a state that must not be touched WHEN a mode runs THEN it fails with its code and writes nothing', { concurrency: 8 }, () => {
  const WRITING = ['install', 'upgrade', 'enable', 'disable', 'uninstall'];
  const rows = [
    ...[F.settings, F.local, F.mcp].map((file) => ({ name: `broken ${file}`, tree: { ...OLD, [file]: '{ "mine": 1, }' }, rc: 1, says: `FAIL ${file}: ` })),
    { name: 'a string where a list belongs', tree: { ...NEW, [F.settings]: { enabledMcpjsonServers: 'mine' } }, modes: ['install', 'upgrade', 'enable'], rc: 1, says: `FAIL ${F.settings}: this would change lines that are not ours` },
    { name: 'read-only settings.json', tree: CLONE, modes: ['install', 'uninstall'], locked: F.settings, rc: 1, says: `FAIL ${F.settings}: ` },
    { name: 'no uvx', tree: OLD, modes: ['install', 'upgrade', 'enable'], env: noUvx, rc: 3, says: 'FAIL uvx is missing' },
    { name: 'root is HOME', tree: OLD, env: ({ root }) => ({ HOME: root }), rc: 1, says: 'FAIL ' },
    { name: 'root holds the active profile', tree: OLD, env: ({ root }) => ({ CLAUDE_CONFIG_DIR: join(root, '.claude') }), rc: 1, says: 'FAIL ' },
    { name: 'no variable, no .git, no .claude', tree: {}, env: () => ({ CLAUDE_PROJECT_DIR: '' }), rc: 1, says: 'FAIL ' },
    { name: 'settings that cannot be written keep their hook files', tree: CLONE, modes: ['uninstall'], locked: '.claude', rc: 1, says: `FAIL ${F.settings}: ` },
    { name: 'unknown mode or flag', tree: OLD, modes: ['', 'resume', 'install --force', 'install --dry-run x'], rc: 2, says: 'FAIL usage' },
  ];
  for (const { name, tree, modes = WRITING, env = () => ({}), locked = '.', rc, says } of rows) {
    test(name, async () => {
      const w = world(tree);
      const before = snapshot(w, true);
      for (const mode of modes) {
        chmodSync(join(w.root, locked), locked === '.' ? 0o755 : 0o555);
        const got = await run(w, mode.split(' ').filter(Boolean), env(w));
        chmodSync(join(w.root, locked), 0o755);
        assert.deepEqual([got.rc, got.fail.slice(0, says.length), got.did, snapshot(w, true)], [rc, says, [], before], `${name}, ${mode}\n${got.out}`);
      }
    });
  }
});

describe('GIVEN an install that cannot search WHEN status runs THEN it is named, with the way out, and nothing is written', { concurrency: 8 }, () => {
  const STILL_RUNS = 'STATE disabled: turned off in this project, but the server in your profile still runs here';
  const rows = [
    { name: 'rule without a server', tree: CLONE, want: ['STATE broken: the MCP server semble_code is missing', 'upgrade'] },
    { name: 'server without uvx', tree: NEW, env: noUvx, want: ['STATE broken: uvx is missing', 'upgrade'] },
    { name: 'server only in the profile', tree: OLD, want: ['STATE outdated', 'upgrade'] },
    { name: 'turned off by an old install, server in the profile', tree: OLD_OFF, want: [STILL_RUNS, 'enable'] },
    { name: 'turned off, server in the profile for this project only', tree: { ...NEW_OFF, [F.profile]: { projects: { '<root>': PROFILE[F.profile] } } }, want: [STILL_RUNS, '-s local, once no other project uses it; to stop it only here, turn semble_code off in /mcp'] },
    { name: 'turned off in /mcp', tree: { ...NEW, [F.profile]: { projects: { '<root>': { disabledMcpServers: ['semble_code'] } } } }, want: ['STATE disabled: turned off in /mcp', 'turn semble_code on in /mcp'] },
    { name: 'search denied by a permission', tree: { ...NEW, [F.local]: { permissions: { deny: ['mcp__semble_code'] } } }, want: ['STATE ready', 'permissions.deny blocks the search, take out: mcp__semble_code'] },
    { name: 'only an approval in settings.local.json', tree: APPROVAL, want: ['STATE absent', 'install'] },
    { name: 'only the ignore file of an install that stopped', tree: { [F.ignore]: IGNORE }, want: ['STATE absent', 'install'] },
    { name: 'not installed', tree: USER, want: ['STATE absent', 'install'] },
    { name: 'searches counted by semble itself', tree: { ...NEW, [`${CACHE}/semble/savings.jsonl`]: '{"ts": 1}\n{"ts": 1797292800.5}\n' }, env: () => ({ FAIL: 'offline' }),
      want: ['STATE ready', 'packages are not downloaded', 'NOTE searches on this machine, all projects: 2, last 2026-12-15'] },
    { name: 'started in a subfolder without the variable', tree: { ...NEW, '.git/HEAD': '', 'src/deep/a.py': '' }, env: () => ({ CLAUDE_PROJECT_DIR: '', FAIL: 'offline' }), cwd: 'src/deep', want: ['STATE ready', 'packages are not downloaded'] },
  ];
  for (const { name, tree, env = () => ({}), cwd, want: [state, next, note = ''] } of rows) {
    test(name, async () => {
      const w = world(tree);
      const before = snapshot(w, true);
      const { rc, out } = await run(w, ['status'], env(w), cwd);
      const lines = out.split('\n');
      const todo = lines.filter((line) => line.startsWith('TODO ') && line.includes(next)).length;
      const notes = lines.filter((line) => line.startsWith('NOTE ')).join();
      assert.deepEqual([rc, out.slice(0, state.length), todo, notes, snapshot(w, true)], [0, state, 1, note, before], `${name}\n${out}`);
    });
  }
});

// Preloaded into the script: SIGKILL right after its nth rename or deletion.
const killAfter = (n) => ({ NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
let left = ${n}; for (const f of ['renameSync', 'rmSync']) { const real = fs[f]; fs[f] = (...a) => { real(...a); if (!(left -= 1)) process.kill(process.pid, 'SIGKILL'); }; } syncBuiltinESMExports();`)}` });
test('GIVEN an uninstall killed after its first file THEN the removal is noted already', async () => {
  const w = world(NEW);
  await run(w, ['uninstall'], killAfter(1));
  assert.deepEqual(snapshot(w), expected({ ...without(NEW, F.settings), ...REMOVED }), 'setup-status apply leaves it alone');
});
describe('GIVEN an install killed after a file WHEN install runs again THEN it is complete', { concurrency: 8 }, () => {
  const pick = (...files) => Object.fromEntries(files.map((file) => [file, NEW[file]]));
  const rows = [['absent', pick(F.ignore)], ['broken', pick(F.ignore, F.settings)], ['ready', pick(F.ignore, F.settings, F.mcp)], ['ready', NEW]];
  rows.forEach(([state, left], i) => test(`${i + 1} of ${rows.length}`, async () => {
    const w = world({});
    await run(w, ['install'], killAfter(i + 1));
    const killed = snapshot(w), status = await run(w, ['status']);
    const again = await run(w, ['install']);
    assert.deepEqual({ killed, state: status.state, rc: again.rc, tree: snapshot(w) }, { killed: expected(left), state, rc: 0, tree: expected(NEW) }, again.out);
  }));
});

test('GIVEN an edited server entry in a private .mcp.json WHEN uninstalled THEN its copy is as private', async () => {
  const w = world({ [F.mcp]: servers(EXTRA) });
  chmodSync(join(w.root, F.mcp), 0o600);
  await run(w, ['uninstall']);
  assert.deepEqual(readdirSync(w.root).filter((name) => name.startsWith(F.mcp)).map((name) => [name.replace(/\d{10}$/, '<epoch>'), statSync(join(w.root, name)).mode & 0o777]), [[`${F.mcp}.bak.<epoch>`, 0o600]], 'mode of the copy');
});

test('GIVEN a folder without an install WHEN status runs THEN ABOVE names the nearest install further up in the same repository and no second one is offered', async () => {
  const SUB = { 'sub/deep/a.py': '' }, GIT = { '.git/HEAD': '' }, OFFER = 'TODO run /brewcode:semble-setup install';
  const rows = {
    'at the Git top': [{ ...NEW, ...GIT, ...SUB }, 'ABOVE=<root>'],
    'at the Git top, only the server': [{ [F.mcp]: NEW[F.mcp], ...GIT, ...SUB }, 'ABOVE=<root>'],
    'at the Git top and in a nearer folder': [{ ...NEW, ...GIT, ...SUB, [`sub/${F.mcp}`]: NEW[F.mcp] }, 'ABOVE=<root>/sub'],
    'above the Git top': [{ ...NEW, ...SUB, 'sub/.git': 'gitdir: x' }, OFFER],
    'no Git': [{ ...NEW, ...SUB }, OFFER],
  };
  const got = await Promise.all(Object.entries(rows).map(async ([name, [tree]]) => {
    const w = world(tree);
    return [name, (await run(w, ['status'], { CLAUDE_PROJECT_DIR: join(w.root, 'sub/deep') })).out.replace(w.root, '<root>')];
  }));
  assert.deepEqual(got, Object.entries(rows).map(([name, [, line]]) => [name, `STATE absent: semble search is not set up in this project\n${line}\n`]), 'one line after the state');
});

describe('GIVEN agents WHEN install, then uninstall THEN only plain tools lists change', () => {
  const [S, R] = TOOLS;
  const agent = (file, head) => `---\nname: a\n${head}\n---\nBody\ntools: Read\n`.replaceAll('\n', file === 'crlf.md' ? '\r\n' : '\n');
  const rows = {
    'csv.md': ['tools: Read, Bash', `tools: Read, Bash, ${S}, ${R}`],
    'sub/comment.md': ['tools: Read, Bash   # mine', `tools: Read, Bash, ${S}, ${R}   # mine`],
    'flow.md': ['tools: [Read, Bash]', `tools: [Read, Bash, ${S}, ${R}]`],
    'block.md': ['tools:\n    - Read\n    - Bash\nmodel: opus', `tools:\n    - Read\n    - Bash\n    - ${S}\n    - ${R}\nmodel: opus`],
    'quote.md': ['description: |\n  Writes agents, e.g.\n  tools: Read, Bash\ntools: Read, Bash', `description: |\n  Writes agents, e.g.\n  tools: Read, Bash\ntools: Read, Bash, ${S}, ${R}`],
    'crlf.md': ['tools: Read', `tools: Read, ${S}, ${R}`],
    'board.md': ['tools: Read, Bash\ngenerated_by: "brewtools:task-board-setup"'],
    'half.md': [`tools: ${S}, Read`, `tools: ${S}, Read, ${R}`, 'tools: Read'],
    'all.md': ['model: opus'], 'star.md': ['tools: Read, mcp__semble_code__*'],
    'only.md': [`tools: ${S}, ${R}`],
    'quoted.md': ['tools: "Read, Bash"'], 'empty.md': ['tools:'], 'twice.md': ['tools: Read\ntools: Bash'], 'denied.md': ['tools: Read\ndisallowedTools: mcp__semble_code__search'],
  };
  const OPEN = { '.claude/agents/open.md': '---\ntools: Read\n', '.claude/agents/latin.md': Buffer.from('---\ntools: Read\n---\nR\xe9sum\xe9\n', 'latin1') };
  const tree = (pick) => ({ ...OPEN, ...Object.fromEntries(Object.entries(rows).map(([file, heads]) => [`.claude/agents/${file}`, agent(file, pick(heads))])) });
  const names = (...files) => files.map((file) => `.claude/agents/${file}.md`);
  test('18 agents', async () => {
    const w = world(tree(([before]) => before));
    const got = [];
    for (const mode of ['install', 'uninstall']) got.push([(await run(w, [mode])).kept, snapshot(w)]);
    assert.deepEqual(got, [
      [names('denied', 'empty', 'latin', 'open', 'quoted', 'twice'), expected({ ...NEW, ...tree(([before, installed = before]) => installed) })],
      [names('denied', 'only', 'open'), expected({ ...REMOVED, ...tree(([before, , after = before]) => after) })],
    ], 'names are added to plain lists only and taken out again');
  });
});

test('GIVEN a fresh install WHEN it is proven THEN the registered command runs in the root and answers one search', async () => {
  const w = world({});
  await run(w, ['install']);
  const { args } = entry(PIN);
  assert.deepEqual(read(w.base, 'uvx.log').trim().split('\n').map((line) => JSON.parse(line)), [
    { argv: ['--offline', ...args.slice(0, 5), '--version'], cwd: w.root },
    { argv: args, cwd: w.root },
    { method: 'initialize' }, { method: 'notifications/initialized' }, { method: 'tools/call', tool: 'search', repo: w.root },
  ], 'what .mcp.json says is what was started');
});

describe('GIVEN an installed and committed project with a linked rules folder WHEN it is cloned THEN the clone searches with an empty profile', { concurrency: 8 }, () => {
  const LINKED = { 'shared/mine.md': 'x', '.claude/rules': '-> ../shared' };
  for (const [name, ignored, todo, state] of [['all files tracked', 'dist/\n', [], 'ready'], ['.mcp.json ignored by git', '.mcp.json\n', ['ignored'], 'broken']]) {
    test(name, async () => {
      const w = world({ ...LINKED, [F.memory]: '# Mine\n', '.gitignore': ignored });
      // No inherited GIT_DIR: inside a git hook it would point at the real repository.
      const env = { PATH: process.env.PATH, HOME: join(w.base, 'home'), GIT_CONFIG_NOSYSTEM: '1' };
      const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: w.root, env, stdio: 'pipe' });
      git('init', '-q');
      const install = await run(w, ['install']);
      git('add', '-A');
      git('commit', '-qm', 'install');
      git('clone', '-q', w.root, join(w.base, 'clone'));
      const status = await run(w, ['status'], { CLAUDE_PROJECT_DIR: join(w.base, 'clone') });
      assert.deepEqual([install.rc, install.todo, status.state], [0, todo, state], `${install.out}${status.out}`);
    });
  }
});

test('GIVEN every released rule and ignore file WHEN upgrade THEN all count as unedited and become the current ones', async (t) => {
  const git = (args, input) => execFileSync('git', ['-C', HERE, ...args], { input, stdio: 'pipe', maxBuffer: 1e9 });
  let tags = [];
  try { tags = git(['tag', '--list', 'v*']).toString().trim().split('\n').filter(Boolean); } catch { /* not a repository */ }
  if (!tags.length) return t.skip('no release tag here');
  const released = (asset) => {
    let rest = git(['cat-file', '--batch'], tags.flatMap((tag) => ['semble-setup', 'semble'].map((dir) => `${tag}:brewcode/skills/${dir}/assets/${asset}\n`)).join(''));
    const texts = new Map();
    while (rest.length) {
      const start = rest.indexOf('\n') + 1;
      const [, type, size] = rest.subarray(0, start - 1).toString().split(' ');
      const length = type === 'blob' ? Number(size) : -1;
      const body = rest.subarray(start, start + Math.max(length, 0)).toString();
      if (length >= 0) texts.set(body.replace(/^(# brewcode-meta|version|content_version|last_updated).*$/gm, ''), body);
      rest = rest.subarray(start + length + 1);
    }
    return [...texts.values()];
  };
  const [rules, ignores] = [released('semble-first.md.template'), released('sembleignore.template')];
  assert.deepEqual([rules.length >= 6, ignores.length >= 3], [true, true], `released texts found: ${rules.length}, ${ignores.length}`);
  await Promise.all(rules.map(async (rule, i) => {
    const w = world({ ...NEW, [F.rule]: rule, [F.ignore]: ignores[i % ignores.length] });
    const { kept, out } = await run(w, ['upgrade']);
    assert.deepEqual([kept, snapshot(w)], [[], expected(NEW)], `released rule ${i + 1} of ${rules.length}: a template edit adds the outgoing hash to PRIOR\n${out}`);
  }));
  const hooks = ['session', 'stats', 'subagent', 'explore', 'reminder', 'prefetch'].flatMap((name) => released(`semble-${name}.mjs`));
  const w = world(Object.fromEntries(hooks.map((text, i) => [`h${i}/${SESSION}`, text])));
  const outs = await Promise.all(hooks.map((_, i) => run(w, ['uninstall', '--dry-run'], { CLAUDE_PROJECT_DIR: join(w.root, `h${i}`) })));
  assert.deepEqual([hooks.length >= 28, outs.flatMap(({ will }) => will).filter((line) => line !== `delete ${SESSION} (old hook)`)], [true, []], 'every released hook text counts as unedited');
});
