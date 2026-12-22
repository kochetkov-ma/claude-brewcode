// Behaviour of scripts/deadline.mjs, black box: scratch projects, exact file trees before and after.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SKILL = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = join(SKILL, 'scripts/deadline.mjs');
const PARALLEL = { concurrency: 8 };
const read = (...path) => readFileSync(join(...path), 'utf8');

// ── worlds: `tree` maps a path below the project to a text or an object (JSON file) ──
const worlds = [];
after(() => worlds.forEach((base) => rmSync(base, { recursive: true, force: true })));
const text = (value) => (typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
function world(tree = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'deadline-install-')));
  worlds.push(base);
  for (const dir of ['p', 'home', 'cfg', 'tmp']) mkdirSync(join(base, dir));
  for (const [path, value] of Object.entries(tree)) {
    mkdirSync(dirname(join(base, 'p', path)), { recursive: true });
    writeFileSync(join(base, 'p', path), text(value).replaceAll('<base>', base));
  }
  return base;
}
// Every file below the scratch folder with its text.
function snapshot(base) {
  const paths = readdirSync(base, { recursive: true, withFileTypes: true }).filter((e) => !e.parentPath.includes('/.git'));
  return Object.fromEntries(paths.filter((e) => e.isFile()).map((e) => [relative(join(base, 'p'), join(e.parentPath, e.name)).replace(/\.bak\.\d{10}$/, '.bak.<epoch>'), read(e.parentPath, e.name).replaceAll(base, '<base>').replace(/ removed \d{4}-\d\d-\d\d$/gm, ' removed <date>')]));
}
const expected = (tree) => Object.fromEntries(Object.entries(tree).filter(([, value]) => value !== null).map(([path, value]) => [path, text(value)]).sort());
const sorted = (tree) => Object.fromEntries(Object.entries(tree).sort());

function run(base, args, { root = join(base, 'p'), env = {} } = {}) {
  const options = { cwd: join(base, 'p'), env: { PATH: process.env.PATH, HOME: join(base, 'home'), CLAUDE_CONFIG_DIR: join(base, 'cfg'), TMPDIR: join(base, 'tmp'), GIT_CONFIG_GLOBAL: '/dev/null', ...env } };
  return new Promise((resolve) => execFile(process.execPath, [SCRIPT, ...args.split(' '), ...(root === null ? [] : ['--root', root])], options, (error, stdout, stderr) => {
    resolve({ rc: error ? error.code : 0, out: (stdout + stderr).replaceAll(base, '<base>').trim().split('\n') });
  }));
}

// ── what an install is ──
const [GUARD, CLEANUP] = ['guard', 'cleanup'].map((name) => `.claude/hooks/agent-deadline-${name}.mjs`);
const CONFIG = '.claude/agent-deadline.json', SETTINGS = '.claude/settings.json', LOCAL = '.claude/settings.local.json';
const ASSET = { [GUARD]: read(SKILL, 'assets/agent-deadline-guard.mjs'), [CLEANUP]: read(SKILL, 'assets/agent-deadline-cleanup.mjs') };
const config = (keys) => ({ enabled: true, defaultMinutes: 20, byAgentType: {}, ...keys });
const node = (path, timeout, dir = '${CLAUDE_PROJECT_DIR}/') => ({ type: 'command', command: 'node', args: [`${dir}${path}`], timeout });
const PRE = { matcher: '.*', hooks: [node(GUARD, 5)] }, STOP = { hooks: [node(CLEANUP, 3)] };
const WIRED = { hooks: { PreToolUse: [PRE], SubagentStop: [STOP] } };
const NEW = { ...ASSET, [CONFIG]: config(), [SETTINGS]: WIRED };
const SKIP = '.claude/setup-skip.txt', REMOVED = 'agent-deadline-setup removed <date>\n';
const sh = (command) => ({ type: 'command', command });

// ── install and the registration ──
const own = sh('echo own'), OWN = { matcher: 'Bash', hooks: [own] };
const launch = (path) => sh(`"$CLAUDE_PROJECT_DIR/.claude/run.py" exec node -- "$CLAUDE_PROJECT_DIR/${path}"`);
const settings = {
  // name: [settings before, settings after]
  'none': [null, WIRED],
  'an empty file': ['', WIRED],
  'own keys and hooks': [{ model: 'opus', hooks: { PreToolUse: [OWN], Stop: [{ hooks: [own] }] } }, { model: 'opus', hooks: { PreToolUse: [OWN, PRE], Stop: [{ hooks: [own] }], SubagentStop: [STOP] } }],
  'an older install with absolute paths beside own handlers': [
    { hooks: { PreToolUse: [{ matcher: '.*', hooks: [node(GUARD, 5, '/old/checkout/'), own] }], SubagentStop: [{ hooks: [node(CLEANUP, 3, '/old/checkout/')] }] } },
    { hooks: { PreToolUse: [{ matcher: '.*', hooks: [own] }, PRE], SubagentStop: [STOP] } }],
  'duplicates': [{ hooks: { PreToolUse: [PRE, PRE], SubagentStop: [STOP, STOP] } }, WIRED],
  'one string command, wrong event and timeout': [{ hooks: { PostToolUse: [{ hooks: [node(CLEANUP, 60)] }], PreToolUse: [{ matcher: 'Bash', hooks: [sh(`node "$CLAUDE_PROJECT_DIR/${GUARD}"`)] }] } }, WIRED],
  'half an install': [{ hooks: { PreToolUse: [PRE, OWN] } }, { hooks: { PreToolUse: [OWN, PRE], SubagentStop: [STOP] } }],
  'the project launcher': [{ hooks: { PreToolUse: [{ hooks: [launch(GUARD)] }], SubagentStop: [{ hooks: [launch(CLEANUP)] }] } }, 'same'],
  'the launcher and a second plain copy': [{ hooks: { PreToolUse: [{ hooks: [launch(GUARD)] }, PRE] } }, { hooks: { PreToolUse: [{ hooks: [launch(GUARD)] }], SubagentStop: [STOP] } }],
  'a hook with a similar name': [{ hooks: { PreToolUse: [{ hooks: [node('.claude/hooks/my-agent-deadline-guard.mjs', 9)] }] } }, { hooks: { PreToolUse: [{ hooks: [node('.claude/hooks/my-agent-deadline-guard.mjs', 9)] }, PRE], SubagentStop: [STOP] } }],
  'own indent': ['{\n    "model": "opus"\n}\n', `${JSON.stringify({ model: 'opus', ...WIRED }, null, 4)}\n`],
};
describe('GIVEN a project WHEN the limit is installed twice', PARALLEL, () => {
  for (const [name, [before, wanted]] of Object.entries(settings)) {
    test(`THEN with ${name} both hooks are registered once, the second run changes nothing`, async () => {
      const base = world(before === null ? {} : { [SETTINGS]: before });
      const first = await run(base, 'install --minutes 20 --apply'), tree = snapshot(base), second = await run(base, 'install --minutes 20 --apply');
      assert.deepEqual({ rc: [first.rc, second.rc], second: second.out, tree: sorted(tree), again: sorted(snapshot(base)) },
        { rc: [0, 0], second: ['project=<base>/p', 'nothing to change'], tree: expected({ ...NEW, [SETTINGS]: wanted === 'same' ? before : wanted }), again: sorted(tree) }, name);
    });
  }
});

// ── the other modes ──
const KEYS = { enabled: false, defaultMinutes: 7, byAgentType: { Explore: 3 }, hardStopRatio: 3, readOnlyAgentTypes: ['x'], note: 'mine' };
const OLD = read(SKILL, 'tests/fixtures/agent-deadline-cleanup-6.4.0.mjs'); // the released text, byte for byte
const noHeader = (body) => body.replace(/\/\/ SPDX[^\n]*\n\/\/ Copyright[^\n]*\n\n/, '').replace(/version=\S+/, 'version=0.0.1');
// An old stamp must not make an edited hook look outdated.
const kept = `${ASSET[GUARD]}// mine\n`, edited = kept.replace(/content_version=\S+/, 'content_version=1.0.0');
const KEEP = `KEEP ${GUARD} (edited here, 1 lines differ): to take the shipped file delete it and run upgrade`;
const MIXED = { model: 'opus', hooks: { PreToolUse: [{ matcher: '.*', hooks: [node(GUARD, 5), own] }], SubagentStop: [{ hooks: [launch(CLEANUP)] }] } };
const LEFT = { model: 'opus', hooks: { PreToolUse: [{ matcher: '.*', hooks: [own] }] } };
const MACHINE = { '../cfg/hooks/agent-deadline-guard.mjs': ASSET[GUARD], '../cfg/hooks/agent-deadline-cleanup.mjs': OLD, '../cfg/agent-deadline.json': config(),
  '../cfg/settings.json': { model: 'opus', hooks: { PreToolUse: [{ matcher: '.*', hooks: [node('agent-deadline-guard.mjs', 5, '<base>/cfg/hooks/')] }],
    SubagentStop: [{ hooks: [node('agent-deadline-cleanup.mjs', 3, '<base>/cfg/hooks/')] }] } } };
const modes = {
  // name: [arguments, tree before, changes afterwards (null = gone), lines]
  'install on an existing install sets only the minutes': ['install --minutes 45', { ...NEW, [CONFIG]: KEYS }, { [CONFIG]: { ...KEYS, defaultMinutes: 45 } }, [`write ${CONFIG}`]],
  'upgrade replaces an old hook and leaves the config alone': ['upgrade', { ...NEW, [CLEANUP]: OLD, [CONFIG]: { ...KEYS, version: '1.0.0', doc_type: 'llm' } }, ASSET, [`replace ${CLEANUP} (84 lines differ)`]],
  'upgrade registers what is missing': ['upgrade', { ...NEW, [CLEANUP]: null, [SETTINGS]: { hooks: { PreToolUse: [PRE] } } }, { ...ASSET, [SETTINGS]: WIRED }, [`copy ${CLEANUP}`, `write ${SETTINGS} (both hooks registered once)`]],
  'upgrade leaves other stamps and a missing license header alone': ['upgrade', { ...NEW, [CLEANUP]: noHeader(ASSET[CLEANUP]) }, {}, []],
  'install with the handlers in settings.local.json': ['install --minutes 45', { ...NEW, [SETTINGS]: null, [LOCAL]: WIRED }, { [CONFIG]: config({ defaultMinutes: 45 }) }, [`write ${CONFIG}`]],
  'upgrade with one handler there and one doubled here': ['upgrade', { ...NEW, [SETTINGS]: { hooks: { SubagentStop: [STOP, STOP] } }, [LOCAL]: { hooks: { PreToolUse: [PRE] } } }, { [SETTINGS]: { hooks: { SubagentStop: [STOP] } } }, [`write ${SETTINGS} (both hooks registered once)`]],
  'upgrade moves only the version line of an edited hook': ['upgrade', { ...NEW, [GUARD]: edited }, { [GUARD]: kept }, [`stamp ${GUARD} (only its version line)`], [KEEP]],
  'upgrade adds the version line that releases up to 5.0.0 lack': ['upgrade', { ...NEW, [GUARD]: kept.replace(/\/\/ brewcode-meta.*\n/, '') }, { [GUARD]: kept }, [`stamp ${GUARD} (only its version line)`], [KEEP]],
  'upgrade leaves an edited hook with today\'s version line alone': ['upgrade', { ...NEW, [GUARD]: kept }, {}, [], [KEEP]],
  'disable': ['disable', { ...NEW, [CONFIG]: { ...KEYS, enabled: true } }, { [CONFIG]: KEYS }, [`write ${CONFIG}`]],
  'enable': ['enable', { ...NEW, [CONFIG]: KEYS }, { [CONFIG]: { ...KEYS, enabled: true } }, [`write ${CONFIG}`]],
  'disable twice': ['disable', { ...NEW, [CONFIG]: KEYS }, {}, []],
  'uninstall leaves own hooks and the config': ['uninstall', { ...NEW, [SETTINGS]: MIXED, [LOCAL]: { permissions: {}, ...WIRED }, '.claude/hooks/own.mjs': 'x' }, { [GUARD]: null, [CLEANUP]: null, [SETTINGS]: LEFT, [LOCAL]: { permissions: {} } },
    [`strip ${SETTINGS} (2 hook entries)`, `strip ${LOCAL} (2 hook entries)`, `delete ${GUARD}`, `delete ${CLEANUP}`]],
  'uninstall keeps an edited hook': ['uninstall', { ...NEW, [GUARD]: edited }, { [GUARD]: null, [`${GUARD}.bak.<epoch>`]: edited, [CLEANUP]: null, [SETTINGS]: null }, [`delete ${SETTINGS}`, `rename ${GUARD} to ${GUARD}.bak.<epoch> (edited here, 1 lines differ)`, `delete ${CLEANUP}`]],
  'purge names an edited hook': ['purge', { ...NEW, [GUARD]: edited }, { [GUARD]: null, [CLEANUP]: null, [SETTINGS]: null, [CONFIG]: null, [SKIP]: REMOVED }, [`delete ${SETTINGS}`, `delete ${GUARD} (edited here, 1 lines differ)`, `delete ${CLEANUP}`, `delete ${CONFIG}`]],
  'uninstall ignores a broken config': ['uninstall', { ...NEW, [CONFIG]: '{oops' }, { [GUARD]: null, [CLEANUP]: null, [SETTINGS]: null }, [`delete ${SETTINGS}`, `delete ${GUARD}`, `delete ${CLEANUP}`]],
  'purge leaves nothing of its own': ['purge', { ...NEW, [LOCAL]: WIRED }, { [GUARD]: null, [CLEANUP]: null, [SETTINGS]: null, [LOCAL]: null, [CONFIG]: null, [SKIP]: REMOVED },
    [`delete ${SETTINGS}`, `delete ${LOCAL}`, `delete ${GUARD}`, `delete ${CLEANUP}`, `delete ${CONFIG}`]],
  'uninstall without a config leaves its line beside a foreign one': ['uninstall', { ...NEW, [CONFIG]: null, [SKIP]: 'own-setup never' }, { [GUARD]: null, [CLEANUP]: null, [SETTINGS]: null, [SKIP]: `own-setup never\n${REMOVED}` },
    [`delete ${SETTINGS}`, `delete ${GUARD}`, `delete ${CLEANUP}`]],
  'install takes only its own line out': ['install --minutes 20', { [SKIP]: `own-setup never\n${REMOVED}` }, { ...NEW, [SKIP]: 'own-setup never\n' },
    [`copy ${GUARD}`, `copy ${CLEANUP}`, `write ${SETTINGS} (both hooks registered once)`, `write ${CONFIG}`]],
  'machine-wide purge touches the profile only': ['purge --profile', { ...NEW, ...MACHINE }, { ...Object.fromEntries(Object.keys(MACHINE).map((path) => [path, null])), '../cfg/settings.json': { model: 'opus' } },
    ['strip <base>/cfg/settings.json (2 hook entries)', 'delete <base>/cfg/hooks/agent-deadline-guard.mjs', 'delete <base>/cfg/hooks/agent-deadline-cleanup.mjs', 'delete <base>/cfg/agent-deadline.json']],
};
describe('GIVEN an install', PARALLEL, () => {
  for (const [name, [args, before, changes, lines, notes = []]] of Object.entries(modes)) {
    test(`WHEN ${name} THEN the dry run writes nothing and --apply does exactly what it said`, async () => {
      const present = Object.fromEntries(Object.entries(before).filter(([, value]) => value !== null)), base = world(present), start = sorted(snapshot(base));
      const dry = await run(base, args), untouched = sorted(snapshot(base)), done = await run(base, `${args} --apply`);
      const head = args.includes('--profile') ? 'profile=<base>/cfg' : 'project=<base>/p';
      const told = (word) => ({ rc: 0, out: [head, ...lines.map((line) => `${word} ${line}`), ...notes, ...(lines.length ? [] : ['nothing to change'])] });
      assert.deepEqual({ dry, untouched, done, tree: sorted(snapshot(base)) }, { dry: told('WILL'), untouched: start, done: told('DID'), tree: expected({ ...present, ...changes }) }, name);
    });
  }
  const lists = {
    // name: [list before, after an install, after the purge that follows]
    'without a last newline': ['own-setup never', 'own-setup never', `own-setup never\n${REMOVED}`],
    'with CRLF, a comment and an empty line': ['# mine\r\n\r\nown-setup never\r\n', '# mine\r\n\r\nown-setup never\r\n', `# mine\r\n\r\nown-setup never\r\n${REMOVED}`],
    'with our line written by hand': ['  agent-deadline-setup\tnever\nown-setup never', 'own-setup never', `own-setup never\n${REMOVED}`],
    'with only our name': ['agent-deadline-setup\nown-setup never\n', 'own-setup never\n', `own-setup never\n${REMOVED}`],
    'with bytes that are not UTF-8': [Buffer.from('own-setup caf\xe9\n', 'latin1'), 'own-setup caf\xe9\n', `own-setup caf\xe9\n${REMOVED}`],
  };
  for (const [name, [before, installed, purged]] of Object.entries(lists)) {
    test(`WHEN the list of removed setups is one ${name} THEN only our line changes`, async () => {
      const base = world({ 'x.md': '' }), path = join(base, 'p', SKIP), seen = [];
      mkdirSync(dirname(path));
      writeFileSync(path, before);
      for (const args of ['install --minutes 20 --apply', 'purge --apply']) {
        await run(base, args);
        seen.push(readFileSync(path, 'latin1').replace(/ removed \d{4}-\d\d-\d\d$/gm, ' removed <date>'));
      }
      assert.deepEqual(seen, [installed, purged], name);
    });
  }
  test('WHEN the list of removed setups cannot be read THEN it stays, the rest is done and the message says so', async () => {
    const base = world({ ...NEW, [`${SKIP}/x`]: 'mine' }), { rc, out } = await run(base, 'purge --apply');
    assert.deepEqual([rc, out[1], sorted(snapshot(base))], [0, 'WARN .claude/setup-skip.txt: EISDIR: illegal operation on a directory, read; its line for agent-deadline-setup is not changed, edit it by hand', expected({ [`${SKIP}/x`]: 'mine' })], out.join('\n'));
  });
  test('WHEN purged THEN the emptied hooks folder goes, the line about the removal and foreign folders stay', async () => {
    const [bare, shared] = [world(NEW), world({ ...NEW, '.claude/rules/own.md': 'x' })];
    await Promise.all([bare, shared].map((base) => run(base, 'purge --apply')));
    assert.deepEqual([bare, shared].map((base) => readdirSync(join(base, 'p/.claude'))), [['setup-skip.txt'], ['rules', 'setup-skip.txt']], 'folders after purge');
  });
});

// ── refusals ──
const refusals = {
  // name: [arguments, tree, rc, what the message says, options]
  'settings are not JSON': ['install --minutes 20 --apply', { [SETTINGS]: '{oops' }, 1, /settings\.json is not valid JSON .*Nothing written/],
  'settings are an array': ['uninstall --apply', { ...NEW, [SETTINGS]: '[]' }, 1, /settings\.json is not a JSON object.*Nothing written/],
  'an event is no list': ['install --minutes 20 --apply', { [SETTINGS]: { hooks: { SubagentStop: {} } } }, 1, /not iterable.*Nothing written/],
  'a foreign entry with a list as matcher': ['install --minutes 20 --apply', { [SETTINGS]: { hooks: { PreToolUse: [OWN, { ...OWN, matcher: ['Bash'] }] } } }, 1, /\.claude\/settings\.json: hooks\.PreToolUse\[1\] needs .*Nothing written/],
  'a foreign entry without a hooks list': ['upgrade --apply', { ...NEW, [LOCAL]: { hooks: { PreToolUse: [own] } } }, 1, /\.claude\/settings\.local\.json: hooks\.PreToolUse\[0\] needs .*Nothing written/],
  'the config is not JSON': ['install --minutes 20 --apply', { [CONFIG]: '{oops' }, 1, /agent-deadline\.json is not valid JSON .*Nothing written/],
  'upgrade without a config': ['upgrade --apply', { ...NEW, [CONFIG]: null }, 1, /there is no \.claude\/agent-deadline\.json: run install <minutes>\. Nothing written/],
  'upgrade after uninstall': ['upgrade --apply', { [CONFIG]: config() }, 1, /only the config is left here: run install <minutes>\. Nothing written/],
  'enable without a config': ['enable --apply', {}, 1, /run install <minutes>\. Nothing written/],
  'machine-wide install': ['install --profile --minutes 20 --apply', {}, 1, /no longer offered.*Nothing written/],
  'the project is a profile': ['install --minutes 20 --apply', {}, 1, /is a Claude Code profile, not a project.*Nothing written/, (base) => ({ root: join(base, 'home') })],
  'the project does not exist': ['install --minutes 20 --apply', {}, 1, /is not a folder\. Nothing written/, (base) => ({ root: join(base, 'none') })],
  'no --root': ['install --minutes 20 --apply', {}, 2, /--root <dir> is missing/, () => ({ root: null })],
  'no minutes': ['install --apply', {}, 2, /install needs --minutes 1-600/],
  '0 minutes': ['install --minutes 0 --apply', {}, 2, /install needs --minutes 1-600/],
  '601 minutes': ['install --minutes 601 --apply', {}, 2, /install needs --minutes 1-600/],
  'minutes for another mode': ['upgrade --minutes 5 --apply', NEW, 2, /no other mode takes it/],
  'two modes': ['enable disable', NEW, 2, /one mode expected, got "enable disable"/],
  'unknown option': ['status --global', NEW, 2, /Unknown option '--global'/],
};
describe('GIVEN something is wrong', PARALLEL, () => {
  for (const [name, [args, tree, rc, says, options = () => ({})]] of Object.entries(refusals)) {
    test(`WHEN ${name} THEN rc ${rc} and nothing is written`, async () => {
      const base = world(Object.fromEntries(Object.entries(tree).filter(([, value]) => value !== null))), before = snapshot(base);
      const result = await run(base, args, options(base));
      assert.deepEqual({ rc: result.rc, says: says.test(result.out.join(' ')), tree: snapshot(base) }, { rc, says: true, tree: before }, `${name}: ${result.out.join(' ')}`);
    });
  }
  test('WHEN a write fails half way THEN rc 1 and the message says how far it came', async () => {
    const { rc, out } = await run(world({ '.claude/hooks': 'a file' }), 'install --minutes 20 --apply');
    assert.deepEqual([rc, out.slice(0, -1), /^FAIL .*\. 0 of 4 steps done, run status$/.test(out.at(-1))], [1, ['project=<base>/p'], true], out.at(-1));
  });
  // Preloaded into the script: SIGKILL right after its nth rename or deletion.
  const killAfter = (n) => ({ NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
let left = ${n}; for (const f of ['renameSync', 'rmSync']) { const real = fs[f]; fs[f] = (...a) => { real(...a); if (!(left -= 1)) process.kill(process.pid, 'SIGKILL'); }; } syncBuiltinESMExports();`)}` });
  const ORDER = [GUARD, CLEANUP, SETTINGS, CONFIG];
  ORDER.forEach((file, i) => test(`WHEN an install is killed after ${file} THEN the config is not alone and the next install completes it`, async () => {
    const base = world({ 'x.md': '' });
    await run(base, 'install --minutes 20 --apply', { env: killAfter(i + 1) });
    const killed = sorted(snapshot(base));
    const { rc } = await run(base, 'install --minutes 20 --apply'), pick = Object.fromEntries(ORDER.slice(0, i + 1).map((path) => [path, NEW[path]]));
    assert.deepEqual({ killed, rc, tree: sorted(snapshot(base)) }, { killed: expected({ ...pick, 'x.md': '' }), rc: 0, tree: expected({ ...NEW, 'x.md': '' }) }, file);
  }));
  test('WHEN a purge is killed after its first file THEN the removal is noted already', async () => {
    const base = world(NEW);
    await run(base, 'purge --apply', { env: { NODE_OPTIONS: killAfter(2).NODE_OPTIONS } });
    assert.deepEqual(sorted(snapshot(base)), expected({ ...NEW, [SETTINGS]: null, [SKIP]: REMOVED }), 'setup-status apply leaves it alone');
  });
  test('WHEN settings.json is a link and holds nothing else THEN uninstall empties its target and leaves the link', async () => {
    const base = world({ ...ASSET, [CONFIG]: config(), 'team/s.json': WIRED });
    symlinkSync('../team/s.json', join(base, 'p', SETTINGS));
    const { rc } = await run(base, 'uninstall --apply');
    assert.deepEqual([rc, readlinkSync(join(base, 'p', SETTINGS)), read(base, 'p/team/s.json')], [0, '../team/s.json', '{}\n'], 'no hook stays registered in the shared file');
  });
});

// ── status ──
const line = (hooks, wired, state, enabled = true, minutes = 20) => `scope=project hooks=${hooks} wired=${wired} config=${state} enabled=${enabled} minutes=${minutes}`;
const next = (mode) => `next: /brewtools:agent-deadline-setup ${mode}`;
const reports = {
  'nothing': [{}, [line('missing', 'no', 'missing', '-', '-'), next('install <minutes>')]],
  'fresh install': [NEW, [line('current', 'yes', 'ok'), 'next: nothing to do']],
  'config lost': [{ ...NEW, [CONFIG]: null }, [line('current', 'yes', 'missing', '-', '-'), next('install <minutes>')]],
  'config broken': [{ ...NEW, [CONFIG]: '{' }, [line('current', 'yes', 'invalid', '-', '-'), `next: fix or delete ${CONFIG}: it is not a JSON object`]],
  'settings broken': [{ ...NEW, [SETTINGS]: '{' }, [line('current', 'invalid', 'ok'), `next: fix ${SETTINGS}: it is not a JSON object`]],
  'settings that Claude Code does not load': [{ ...NEW, [SETTINGS]: { hooks: { ...WIRED.hooks, PreToolUse: [{ ...OWN, matcher: ['Bash'] }, PRE] } } },
    [line('current', 'invalid', 'ok'), `next: fix ${SETTINGS}: hooks.PreToolUse[0] needs a "hooks" list and, if any, a text "matcher"; until then Claude Code loads nothing from this file`]],
  'switched off': [{ ...NEW, [CONFIG]: KEYS }, [line('current', 'yes', 'ok', false, 7), next('enable')]],
  'old hook': [{ ...NEW, [CLEANUP]: OLD }, [line('stale', 'yes', 'ok'), next('upgrade')]],
  'edited hook': [{ ...NEW, [GUARD]: kept }, [line('edited', 'yes', 'ok'), 'next: nothing to do']],
  'edited hook with an old version line': [{ ...NEW, [GUARD]: edited }, [line('edited', 'yes', 'ok'), next('upgrade')]],
  'hook file lost': [{ ...NEW, [CLEANUP]: null }, [line('missing', 'yes', 'ok'), next('upgrade')]],
  'not registered': [{ ...NEW, [SETTINGS]: null }, [line('current', 'no', 'ok'), next('upgrade')]],
  'registered in settings.local.json': [{ ...NEW, [SETTINGS]: null, [LOCAL]: WIRED }, [line('current', 'local', 'ok'), 'next: nothing to do']],
  'registered twice': [{ ...NEW, [SETTINGS]: { hooks: { PreToolUse: [PRE, PRE], SubagentStop: [STOP] } } }, [line('current', 'legacy', 'ok'), next('upgrade')]],
  'project launcher': [{ ...NEW, [SETTINGS]: settings['the project launcher'][0] }, [line('current', 'custom', 'ok'), 'next: nothing to do']],
  'uninstalled': [{ [CONFIG]: config({ defaultMinutes: 45 }) }, [line('missing', 'no', 'ok', true, 45), next('install 45')]],
  'old machine-wide install': [MACHINE, [line('missing', 'no', 'missing', '-', '-'), line('stale', 'yes', 'ok').replace('project', 'profile'),
    next('install <minutes>'), 'next, machine-wide: /brewtools:agent-deadline-setup uninstall, and say "machine-wide" (an old machine-wide install, it still works)']],
};
describe('GIVEN a project WHEN asked for status', PARALLEL, () => {
  for (const [name, [tree, lines]] of Object.entries(reports)) {
    test(`THEN ${name}: state and next command`, async () => {
      const base = world(Object.fromEntries(Object.entries(tree).filter(([, value]) => value !== null)));
      assert.deepEqual(await run(base, 'status'), { rc: 0, out: ['project=<base>/p', ...lines] }, name);
    });
  }
  const above = {
    // name: [tree, is the folder above named, options]
    'an install at the Git top': [{ ...NEW, '.git/HEAD': '' }, true],
    'only the config left there': [{ [CONFIG]: config(), '.git/HEAD': '' }, false],
    'no Git': [NEW, false],
    'a Git top that is a profile': [{ ...NEW, '.git/HEAD': '' }, false, (base) => ({ env: { HOME: join(base, 'p') } })],
  };
  for (const [name, [tree, named, options = () => ({})]] of Object.entries(above)) {
    test(`THEN in a subfolder with ${name} the folder above is ${named ? '' : 'not '}named`, async () => {
      const base = world({ ...tree, 'src/api/a.txt': '' });
      const lines = ['project=<base>/p/src/api', line('missing', 'no', 'missing', '-', '-'), ...(named ? ['ABOVE=<base>/p'] : []), next('install <minutes>')];
      assert.deepEqual(await run(base, 'status', { root: join(base, 'p/src/api'), ...options(base) }), { rc: 0, out: lines }, name);
    });
  }
  test('THEN a config that git ignores while the settings are shared is a warning', async () => {
    const shared = '.claude/*\n!.claude/settings.json\n!.claude/hooks/\n';
    const outs = await Promise.all([shared, '.claude/\n', ''].map(async (ignore) => {
      const base = world({ ...NEW, '.gitignore': ignore });
      execFileSync('git', ['-C', join(base, 'p'), 'init', '-q']);
      return (await run(base, 'status')).out.slice(1);
    }));
    const warning = `WARN git ignores ${CONFIG} but not ${SETTINGS}: clones get the hook without it. Fix: git add -f ${CONFIG}`;
    assert.deepEqual(outs, [[line('current', 'yes', 'git-ignored'), warning, 'next: nothing to do'], [line('current', 'yes', 'ok'), 'next: nothing to do'], [line('current', 'yes', 'ok'), 'next: nothing to do']], 'only half of the install is shared');
  });
});

const STATUS = join(SKILL, '../../../brewcode/skills/setup-status/scripts/setup-status.mjs');
test('GIVEN an edited hook with an old version line WHEN upgraded THEN setup-status calls it modified and offers nothing more', { skip: !existsSync(STATUS) && 'brewcode is not beside this plugin' }, async () => {
  const base = world({ ...NEW, [GUARD]: edited }), env = { PATH: process.env.PATH, HOME: join(base, 'home'), CLAUDE_CONFIG_DIR: join(base, 'cfg') };
  const row = () => execFileSync(process.execPath, [STATUS, '--project', join(base, 'p'), 'agent-deadline-setup'], { env, encoding: 'utf8' }).split('\n').find((l) => l.startsWith('| agent-deadline')).split('|').map((c) => c.trim());
  const before = row(), { rc } = await run(base, 'upgrade --apply'), after = row();
  assert.deepEqual([before[2], before[6], rc, after[2], after[6]], ['🔵 stale', '`/brewtools:agent-deadline-setup upgrade`', 0, '⚪ modified', ''], after.join(' | '));
});

test('GIVEN every hook text ever released WHEN asked for status THEN none counts as edited', async (t) => {
  const git = (args, input) => execFileSync('git', ['-C', SKILL, ...args], { input, stdio: 'pipe', maxBuffer: 1e9 });
  let tags = [];
  try { tags = git(['tag', '--list', 'v*']).toString().trim().split('\n').filter(Boolean); } catch { /* not a repository */ }
  if (!tags.length) return t.skip('no release tag here');
  const released = (path) => {
    const names = tags.flatMap((tag) => ['agent-deadline', 'agent-deadline-setup'].map((dir) => `${tag}:brewtools/skills/${dir}/assets/${path.split('/').at(-1)}\n`));
    const texts = new Map();
    for (let rest = git(['cat-file', '--batch'], names.join('')); rest.length;) {
      const start = rest.indexOf('\n') + 1, [, type, size] = rest.subarray(0, start - 1).toString().split(' ');
      const end = type === 'blob' ? start + Number(size) : start - 1, body = rest.subarray(start, end).toString();
      if (type === 'blob') texts.set(body.replace(/^\/\/ brewcode-meta.*$/m, ''), body);
      rest = rest.subarray(end + 1);
    }
    return [...texts.values()];
  };
  const found = [GUARD, CLEANUP].map((path) => [path, released(path)]);
  assert.deepEqual(found.map(([, texts]) => texts.length >= 2), [true, true], 'the tags hold both hooks, in more than one version');
  const states = await Promise.all(found.flatMap(([path, texts]) => texts.map(async (body) => /hooks=(\w+)/.exec((await run(world({ ...NEW, [path]: body }), 'status')).out[1])[1])));
  assert.deepEqual(states.filter((state) => !['stale', 'current'].includes(state)), [], 'add the digest of the last release to RELEASED');
});
