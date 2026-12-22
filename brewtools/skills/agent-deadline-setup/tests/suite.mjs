// Behaviour of the two hooks, black box: real processes, scratch HOME and TMPDIR, a fixed clock.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ASSETS = fileURLToPath(new URL('../assets/', import.meta.url));
const GUARD = join(ASSETS, 'agent-deadline-guard.mjs'), CLEANUP = join(ASSETS, 'agent-deadline-cleanup.mjs');
const NOW = 1700000000000, MIN = 60000, DAY = 24 * 60 * MIN;
const PARALLEL = { concurrency: 8 };

// ── the texts, word for word ──
const LIST = 'Read, Write, Edit, NotebookEdit, TodoWrite, TaskUpdate, SubagentHandback';
const HARD_LIST = 'Write, Edit, SubagentHandback';
const REPORT = 'Final report: done, not done, files left half-changed (or "none"), next steps.';
const FINISH = 'Finish the edit already open or undo it, so that every file is left working, and open no other. ' +
  'Run your last check now: Bash is blocked once the budget is spent. Save results to a file if the task expects one. ';
const LAST = 'Use Write or Edit only to finish or undo the edit already open, or to save results the task expects in a file. ';
const context = (additionalContext) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext } });
const deny = (permissionDecisionReason) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason } });
const warn = (used, budget = 20, more = FINISH) => context(`Time budget notice (agent-deadline hook): ${used} of ${budget} min used. Start no new work. ` +
  `${more}Then return. ${REPORT} After the budget only these tools stay available: ${LIST}.`);
const spent = (used, budget = 20, more = LAST) => context(`Time budget spent (${used} of ${budget} min; agent-deadline hook). Still available: ${LIST}. ${more}Return now. ${REPORT}`);
const spentDeny = (used, budget = 20, more = LAST, tool = 'Bash') => deny(`Time budget spent (${used} of ${budget} min; agent-deadline hook), so "${tool}" is blocked and a retry will be blocked too. ` +
  `Still available: ${LIST}. ${more}Return now. ${REPORT}`);
const far = (used, budget = 20, more = LAST) => context(`Time budget far exceeded (${used} of ${budget} min; agent-deadline hook). Still available: ${HARD_LIST}. ${more}Return now. ${REPORT}`);
const farDeny = (used, budget = 20, more = LAST, tool = 'Bash') => deny(`Time budget far exceeded (${used} of ${budget} min; agent-deadline hook), so "${tool}" is blocked and a retry will be blocked too. ` +
  `Still available: ${HARD_LIST}. ${more}Return now. ${REPORT}`);
const MISSING = { systemMessage: 'agent-deadline: the hook is registered in this project but .claude/agent-deadline.json is missing (not committed?), so subagents have no time limit. ' +
  'Run "/brewtools:agent-deadline-setup install <minutes>" to restore it, or "uninstall" to remove the hook.' };
const BROKEN = { systemMessage: 'agent-deadline: .claude/agent-deadline.json is not a JSON object, so subagents have no time limit. ' +
  'Fix it, or delete it and run "/brewtools:agent-deadline-setup install <minutes>".' };

// ── worlds: `tree` maps a path below the scratch folder to a config object or raw text ──
const worlds = [];
after(() => worlds.forEach((base) => rmSync(base, { recursive: true, force: true })));
const ON = { enabled: true, defaultMinutes: 20 };
const CONFIG = '.claude/agent-deadline.json';

function world(tree = { [`p/${CONFIG}`]: ON }) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'deadline-')));
  worlds.push(base);
  for (const dir of ['p', 'home', 'tmp']) mkdirSync(join(base, dir));
  for (const [path, value] of Object.entries(tree)) {
    mkdirSync(dirname(join(base, path)), { recursive: true });
    writeFileSync(join(base, path), typeof value === 'string' ? value : JSON.stringify(value));
  }
  return { base, cwd: join(base, 'p'), root: join(base, 'tmp/brewtools-agent-deadline') };
}
const stateFile = (w, agent = 'A1', session = 'S') => join(w.root, session, `${agent}.json`);
function seed(w, state, { agent, session, age = 0 } = {}) {
  const file = stateFile(w, agent, session);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  chmodSync(w.root, 0o700);
  writeFileSync(file, typeof state === 'string' ? state : JSON.stringify(state));
  touch(file, age);
}
const touch = (path, age) => utimesSync(path, new Date(NOW - age), new Date(NOW - age));
const mode = (path) => (statSync(path).mode & 0o777).toString(8);
const stateOf = (w, agent, session) => JSON.parse(readFileSync(stateFile(w, agent, session), 'utf8'));
const files = (w) => (existsSync(w.root) ? readdirSync(w.root, { recursive: true }).filter((name) => statSync(join(w.root, name)).isFile()).sort() : []);

const agentCall = (tool_name, more) => ({ session_id: 'S', agent_id: 'A1', agent_type: 'tester', hook_event_name: 'PreToolUse', tool_name, tool_input: {}, ...more });
function run(w, script, payload, { now = NOW, env = {} } = {}) {
  const stdin = typeof payload === 'string' ? payload : JSON.stringify({ cwd: w.cwd, ...payload });
  const options = { env: { PATH: process.env.PATH, HOME: join(w.base, 'home'), TMPDIR: join(w.base, 'tmp'), AGENT_DEADLINE_NOW: String(now), ...env } };
  return new Promise((resolve) => {
    execFile(process.execPath, [script], options, (error, stdout, stderr) => resolve(error || stderr ? { rc: error?.code, stdout, stderr } : JSON.parse(stdout))).stdin.end(stdin);
  });
}
const verdict = (out) => out.hookSpecificOutput?.permissionDecision ?? (out.hookSpecificOutput ? 'context' : 'silent');

// ── phases ──
const FRESH = { warned: false, expired: false }, WARNED = { warned: true, expired: false }, SPENT = { warned: true, expired: true }, FAR = { ...SPENT, hard: true };
describe('GIVEN a 20 minute budget WHEN a subagent calls a tool', PARALLEL, () => {
  const rows = {
    // name: [minutes used, tool, state before, answer, state after, agent type, minutes since the last notice]
    'first half': [10, 'Bash', FRESH, {}, FRESH],
    'one ms before 80 %': [16 - 1 / MIN, 'Bash', FRESH, {}, FRESH],
    'at 80 %': [16, 'Bash', FRESH, warn(16), WARNED],
    'at 80 %, reads only': [17, 'Bash', FRESH, warn(17, 20, ''), WARNED, 'Explore'],
    'at 80 %, reporting': [17, 'SubagentHandback', FRESH, warn(17), WARNED],
    'told less than 10 % ago': [18, 'Bash', WARNED, {}, WARNED, 'tester', 2 - 1 / MIN],
    'told 10 % ago': [18, 'Bash', WARNED, warn(18), WARNED, 'tester', 2],
    'at 100 %, blocked tool': [20, 'Bash', WARNED, spentDeny(20), SPENT],
    'at 100 %, blocked tool, reads only': [25, 'Bash', WARNED, spentDeny(25, 20, ''), SPENT, 'Plan'],
    'at 100 %, first allowed tool': [25, 'Read', WARNED, spent(25), SPENT],
    'at 100 %, first allowed tool, reads only': [25, 'Read', WARNED, spent(25, 20, ''), SPENT, 'Explore'],
    'at 100 %, never told before': [25, 'Edit', FRESH, spent(25), SPENT],
    'past 100 %, allowed tool, just told': [25, 'Write', SPENT, {}, SPENT, 'tester', 1],
    'past 100 %, allowed tool, told 10 % ago': [25, 'Write', SPENT, spent(25), SPENT, 'tester', 2],
    'past 100 %, blocked again': [25, 'Bash', SPENT, spentDeny(25), SPENT, 'tester', 1],
    'at 200 %, blocked tool': [40, 'Read', SPENT, farDeny(40, 20, LAST, 'Read'), FAR],
    'at 200 %, reads only': [45, 'Bash', SPENT, farDeny(45, 20, ''), FAR, 'Explore'],
    'at 200 %, first allowed tool, told of 100 % just now': [40, 'Write', SPENT, far(40), FAR, 'tester', 0],
    'at 200 %, reporting': [45, 'SubagentHandback', SPENT, far(45), FAR],
    'past 200 %, allowed tool, just told': [45, 'Edit', FAR, {}, FAR, 'tester', 1],
    'past 200 %, allowed tool, told 10 % ago': [45, 'Edit', FAR, far(45), FAR, 'tester', 2],
  };
  for (const [name, [used, tool, before, answer, state, agent_type = 'tester', told = 0]] of Object.entries(rows)) {
    test(`THEN ${name}: exact answer and state`, async () => {
      const w = world(), start = NOW - used * MIN;
      seed(w, { start, ...before }, { age: told * MIN });
      const out = await run(w, GUARD, agentCall(tool, { agent_type }));
      assert.deepEqual({ out, state: stateOf(w) }, { out: answer, state: { start, ...state } }, name);
    });
  }

  test('THEN each phase lets through exactly its own tools', async () => {
    const keep = ['Read', 'Write', 'Edit', 'NotebookEdit', 'TodoWrite', 'TaskUpdate', 'TaskCreate', 'SubagentHandback'], hard = ['Write', 'Edit', 'SubagentHandback'];
    const tools = [...keep, 'Bash', 'Grep', 'WebFetch', 'AskUserQuestion', 'Agent', 'Skill', 'mcp__x__y'];
    const w = world();
    const at = async (used) => Object.fromEntries(await Promise.all(tools.map(async (tool) => {
      seed(w, { start: NOW - used * MIN, ...FRESH }, { agent: `${used}-${tool}` });
      return [tool, verdict(await run(w, GUARD, agentCall(tool, { agent_id: `${used}-${tool}` })))];
    })));
    const want = (allowed) => Object.fromEntries(tools.map((tool) => [tool, allowed.includes(tool) ? 'context' : 'deny']));
    assert.deepEqual({ spent: await at(25), far: await at(45) }, { spent: want(keep), far: want(hard) }, 'allow lists of both phases');
  });
});

// ── who is limited ──
describe('GIVEN an installed guard WHEN the call is not a limited subagent call', PARALLEL, () => {
  const rows = {
    'main session': agentCall('Bash', { agent_id: undefined, agent_type: undefined }),
    'main session starts a subagent': agentCall('Agent', { agent_id: undefined, agent_type: undefined }),
    'id without type': agentCall('Bash', { agent_type: undefined }),
    'blank type': agentCall('Bash', { agent_type: '  ' }),
    'id is a dot path': agentCall('Bash', { agent_id: '..' }),
    'empty stdin': '', 'broken stdin': '{not json', 'array on stdin': '[1,2,3]',
  };
  for (const [name, payload] of Object.entries(rows)) {
    test(`THEN ${name}: silent, no state`, async () => {
      const w = world();
      assert.deepEqual([await run(w, GUARD, payload), files(w)], [{}, []], name);
    });
  }
  test('THEN switched off: silent, no state', async () => {
    for (const enabled of [false, 'yes', undefined]) {
      const w = world({ [`p/${CONFIG}`]: { ...ON, enabled } });
      assert.deepEqual([await run(w, GUARD, agentCall('Bash')), files(w)], [{}, []], `enabled=${enabled}`);
    }
  });
});

// ── config lookup ──
describe('GIVEN configs in several places WHEN a subagent has used 9 minutes', PARALLEL, () => {
  const deep = (n) => Array.from({ length: n }, (_, i) => `d${i}`).join('/');
  const budget = (defaultMinutes, more) => ({ ...ON, defaultMinutes, ...more });
  const rows = {
    // name: [tree, cwd, answer, env by scratch folder]
    'nearest wins': [{ [`p/${CONFIG}`]: budget(100), [`p/sub/${CONFIG}`]: budget(10) }, 'p/sub/x', warn(9, 10)],
    'broken one is skipped': [{ [`p/${CONFIG}`]: budget(10), [`p/sub/${CONFIG}`]: '{oops' }, 'p/sub', warn(9, 10)],
    'array is skipped': [{ [`p/${CONFIG}`]: budget(10), [`p/sub/${CONFIG}`]: '[]' }, 'p/sub', warn(9, 10)],
    '15 levels up': [{ [`p/${CONFIG}`]: budget(10) }, `p/${deep(15)}`, warn(9, 10)],
    '16 levels up': [{ [`p/${CONFIG}`]: budget(10) }, `p/${deep(16)}`, MISSING],
    'cwd outside the project': [{ [`p/${CONFIG}`]: budget(10), 'other/file': '' }, 'other', warn(9, 10), (base) => ({ CLAUDE_PROJECT_DIR: join(base, 'p') })],
    'only in HOME, an old machine-wide one': [{ [`home/${CONFIG}`]: budget(10), 'home/work/file': '' }, 'home/work', MISSING],
    'only in the active profile': [{ [`home/x/${CONFIG}`]: budget(10), 'home/x/work/file': '' }, 'home/x/work', MISSING, (base) => ({ CLAUDE_CONFIG_DIR: join(base, 'home/x/.claude') })],
    'own budget of the type': [{ [`p/${CONFIG}`]: budget(100, { byAgentType: { tester: 10 } }) }, 'p', warn(9, 10)],
    'budget of another type': [{ [`p/${CONFIG}`]: budget(10, { byAgentType: { other: 100 } }) }, 'p', warn(9, 10)],
    'unusable budget of the type': [{ [`p/${CONFIG}`]: budget(10, { byAgentType: { tester: '5' } }) }, 'p', warn(9, 10)],
    'unusable default budget': [{ [`p/${CONFIG}`]: budget(0) }, 'p', {}],
    'own hard stop': [{ [`p/${CONFIG}`]: budget(6, { hardStopRatio: 1.5 }) }, 'p', farDeny(9, 6)],
    'hard stop of 1 is ignored': [{ [`p/${CONFIG}`]: budget(6, { hardStopRatio: 1 }) }, 'p', spentDeny(9, 6)],
    'hard stop below 0 is ignored': [{ [`p/${CONFIG}`]: budget(6, { hardStopRatio: -3 }) }, 'p', spentDeny(9, 6)],
    'own read-only types': [{ [`p/${CONFIG}`]: budget(10, { readOnlyAgentTypes: ['tester'] }) }, 'p', warn(9, 10, '')],
  };
  for (const [name, [tree, cwd, answer, env = () => ({})]] of Object.entries(rows)) {
    test(`THEN ${name}`, async () => {
      const w = world(tree);
      w.cwd = join(w.base, cwd);
      mkdirSync(w.cwd, { recursive: true });
      seed(w, { start: NOW - 9 * MIN, ...FRESH });
      assert.deepEqual(await run(w, GUARD, agentCall('Bash'), { env: env(w.base) }), answer, name);
    });
  }
});

// ── registered hook without a config ──
describe('GIVEN the hook is registered but has no usable config', PARALLEL, () => {
  const main = (tool, session_id) => ({ session_id, hook_event_name: 'PreToolUse', tool_name: tool, tool_input: {} });
  const rows = {
    'missing, the main session starts agents': [{}, [[main('Bash', 'S'), {}], [main('Agent', 'S'), MISSING], [main('Agent', 'S'), {}], [agentCall('Bash'), {}], [main('Workflow', 'S2'), MISSING]]],
    'missing, a subagent calls first': [{}, [[agentCall('Bash'), MISSING], [agentCall('Bash', { agent_id: 'A2' }), {}], [main('Agent', 'S'), {}]]],
    'broken JSON': [{ [`p/${CONFIG}`]: '{oops' }, [[main('Agent', 'S'), BROKEN], [main('Agent', 'S'), {}]]],
  };
  for (const [name, [tree, calls]] of Object.entries(rows)) {
    test(`WHEN ${name} THEN one notice per session, and its marker names the config`, async () => {
      const w = world(tree), answers = [];
      mkdirSync(join(w.cwd, '.claude'), { recursive: true });
      for (const [payload] of calls) answers.push(await run(w, GUARD, payload));
      assert.deepEqual([answers, readFileSync(join(w.root, 'S/no-config'), 'utf8')], [calls.map(([, want]) => want), JSON.stringify({ config: join(w.cwd, CONFIG) })], name);
    });
  }
});

// ── state ──
describe('GIVEN the shared temp folder', PARALLEL, () => {
  test('WHEN a subagent calls for the first time THEN its clock starts, whatever its ids look like', async () => {
    const w = world(), ids = { plain: 'A1', numeric: 12345, traversal: '../../etc/passwd' };
    const outs = await Promise.all(Object.values(ids).map((agent_id) => run(w, GUARD, agentCall('Bash', { agent_id, session_id: '../S' }))));
    const state = { start: NOW, ...FRESH, config: join(w.cwd, CONFIG) };
    assert.deepEqual({ outs, files: files(w), state: stateOf(w, '12345', '.._S'), outside: readdirSync(join(w.base, 'tmp')) },
      { outs: [{}, {}, {}], files: ['.._S/.._.._etc_passwd.json', '.._S/12345.json', '.._S/A1.json'], state, outside: ['brewtools-agent-deadline'] }, 'one file per agent, all inside the state folder');
  });

  test('WHEN the start lies in the future THEN the clock is set to now', async () => {
    const w = world();
    seed(w, { start: NOW + 10 * MIN, ...FRESH });
    assert.deepEqual([await run(w, GUARD, agentCall('Bash')), stateOf(w)], [{}, { start: NOW, ...FRESH }], 'future start');
  });

  test('WHEN the state is unreadable THEN the call passes and the file stays', async () => {
    const w = world();
    seed(w, '{torn');
    assert.deepEqual([await run(w, GUARD, agentCall('Bash')), readFileSync(stateFile(w), 'utf8')], [{}, '{torn'], 'no fresh budget');
  });

  test('WHEN the state folder is a symlink THEN nothing is written through it', async () => {
    const w = world(), victim = join(w.base, 'victim');
    mkdirSync(victim);
    chmodSync(victim, 0o755);
    symlinkSync(victim, w.root);
    const outs = [await run(w, GUARD, agentCall('Bash')), await run(w, CLEANUP, agentCall('Bash'))];
    assert.deepEqual([outs, readdirSync(victim), mode(victim), lstatSync(w.root).isSymbolicLink()], [[{}, {}], [], '755', true], 'symlinked state folder');
  });

  test('WHEN the state folder is open to others THEN it is closed first', async () => {
    const w = world();
    mkdirSync(w.root);
    chmodSync(w.root, 0o755);
    await run(w, GUARD, agentCall('Bash'));
    assert.deepEqual([mode(w.root), files(w)], ['700', ['S/A1.json']], 'mode and state');
  });
});

// ── stop, resume, prune ──
describe('GIVEN a subagent that stopped', PARALLEL, () => {
  const stop = (agent_id = 'A1') => ({ session_id: 'S', agent_id, agent_type: 'tester', hook_event_name: 'SubagentStop', stop_hook_active: false });
  test('WHEN it is stopped, goes on and stops again THEN the clock is kept and each stop is stamped', async () => {
    const w = world(), before = { start: NOW - 25 * MIN, ...SPENT };
    seed(w, before);
    writeFileSync(`${stateFile(w)}.99.tmp`, '');
    const seen = [];
    for (const [script, payload, now] of [[CLEANUP, stop(), NOW], [GUARD, agentCall('Bash'), NOW + 3000], [CLEANUP, stop(), NOW + 4000]]) {
      seen.push([await run(w, script, payload, { now }), stateOf(w)]);
    }
    assert.deepEqual([seen, files(w)], [[[{}, { ...before, stopped: NOW }], [spentDeny(25), before], [{}, { ...before, stopped: NOW + 4000 }]], ['S/A1.json']], 'stop, call, stop');
  });

  for (const [ago, answer, state] of [[5 * MIN - 1, farDeny(40), (w, start) => ({ start, ...FAR })], [5 * MIN, {}, (w) => ({ start: NOW, ...FRESH, config: join(w.cwd, CONFIG) })]]) {
    test(`WHEN it is resumed after ${ago} ms THEN ${verdict(answer)}`, async () => {
      const w = world(), start = NOW - 40 * MIN;
      seed(w, { start, ...SPENT, stopped: NOW - ago });
      assert.deepEqual([await run(w, GUARD, agentCall('Bash')), stateOf(w)], [answer, state(w, start)], `${ago} ms after the stop`);
    });
  }

  test('WHEN old state lies around THEN a stop removes only what is dead', async () => {
    const w = world(), live = { start: NOW - 10 * MIN, ...FRESH }, put = (agent, state, age, session) => seed(w, state, { agent, age, session });
    put('silent', live, 10 * MIN);
    put('stopped-recently', { ...live, stopped: NOW - 5 * MIN + 1 }, 6 * MIN);
    put('stopped-long-ago', { ...live, stopped: NOW - 5 * MIN }, 6 * MIN);
    put('orphan', live, DAY + 1000);
    put('A1', live, 0, 'day-old');
    put('A1', live, 0, 'younger');
    touch(join(w.root, 'day-old'), DAY + 1000);
    touch(join(w.root, 'younger'), DAY - 1000);
    const out = await run(w, CLEANUP, stop('unknown'));
    assert.deepEqual([out, files(w)], [{}, ['S/silent.json', 'S/stopped-recently.json', 'younger/A1.json']], 'prune by age');
  });

  test('WHEN 70 dead files are left THEN one stop looks at 64 of them, the next at the rest', async () => {
    const w = world(), left = [];
    for (let i = 0; i < 70; i++) seed(w, { start: 1, ...SPENT, stopped: 2 }, { agent: `dead-${i}`, age: 10 * MIN });
    for (let i = 0; i < 2; i++) { await run(w, CLEANUP, stop('unknown')); left.push(files(w).length); }
    assert.deepEqual([left, existsSync(join(w.root, 'S'))], [[6, 0], false], 'bounded prune');
  });
});

test('GIVEN both hook files THEN they agree on the state folder and the resume window', () => {
  const facts = (file) => ['STATE_ROOT', 'RESUME_GRACE_MS', 'STALE_MS'].map((name) => new RegExp(`const ${name} = ([^;]+);`).exec(readFileSync(file, 'utf8'))[1]);
  assert.deepEqual(facts(GUARD), facts(CLEANUP), relative(ASSETS, CLEANUP));
});
