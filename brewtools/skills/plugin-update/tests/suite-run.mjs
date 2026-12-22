#!/usr/bin/env node
// The SKILL.md command, one real run per case: a stub `claude` on PATH, a fixture marketplace clone, a stub status script.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const FENCES = [...readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8').matchAll(/```bash\n([\s\S]*?)```/g)].map(m => m[1]);
const STATUS = 'skills/setup-status/scripts/setup-status.mjs';
const REAL_SKILLS = join(SKILL_DIR, '..', '..', '..', 'brewcode', 'skills');
const ID = n => `${n}@claude-brewcode`;
const NOTES_URL = 'https://github.com/kochetkov-ma/claude-brewcode/blob/main/RELEASE-NOTES.md';
// Logs cwd and arguments; `update` moves the matching row to the clone's version. STUB = {fail, warn, stuck, garbage}.
const STUB = `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), env = process.env, args = process.argv.slice(2), cwd = fs.realpathSync(process.cwd());
const how = JSON.parse(env.STUB), line = args.slice(1).join(' '), file = path.join(env.STUB_DIR, 'state.json'), log = path.join(env.STUB_DIR, 'calls');
const nth = (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('list --json').length : 1);
fs.appendFileSync(log, cwd + ' $ ' + line + '\\n');
const fail = (how.fail || []).find(x => line.startsWith(x));
if (fail) { process.stderr.write('✘ no ' + fail + '\\n'); process.exit(1); }
if ((how.warn || []).some(x => line.startsWith(x))) process.stderr.write('⚠ old npm\\n');
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
if (args[1] === 'list') process.stdout.write(how.garbage === nth ? 'not json' : JSON.stringify(state));
else if (args[1] === 'update' && !(how.stuck || []).includes(line)) {
  const manifest = path.join(env.STUB_DIR, 'market', args[2].split('@')[0], '.claude-plugin', 'plugin.json');
  const hit = r => r.id === args[2] && r.scope === args[4] && (!r.projectPath || r.projectPath === cwd);
  if (fs.existsSync(manifest)) fs.writeFileSync(file, JSON.stringify(state.map(r => (hit(r) ? { ...r, version: JSON.parse(fs.readFileSync(manifest, 'utf8')).version } : r))));
}
`;

function put(file, body, mode) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body), { mode });
}

// Clone at 6.10.0: plugin.json beats the catalog version; newplug has a git source; delta has no version at all.
function fixture(t, { rows, catalog = true, claudeDir = true }) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'plugin-update-run-')));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const fx = { base, proj: join(base, 'proj'), other: join(base, 'other'), gone: join(base, 'gone') };
  const market = join(base, 'market');
  if (catalog) {
    put(join(market, '.claude-plugin/marketplace.json'), { plugins: [
      { name: 'brewcode', source: './brewcode', version: '1.0.0' }, { name: 'gamma', source: './gamma', version: '6.10.0' },
      { name: 'brewtools', source: './brewtools', version: '6.10.0' }, { name: 'delta', source: './delta' },
      { name: 'newplug', source: { source: 'github', repo: 'x/y' }, version: '6.10.0', description: 'brand new' }] });
  }
  for (const n of ['brewcode', 'gamma', 'brewtools']) put(join(market, n, '.claude-plugin/plugin.json'), { name: n, version: '6.10.0' });
  put(join(market, 'RELEASE-NOTES.md'), '# Release Notes\n\n## v6.10.0 (2026-12-01)\n\n**What changed for you**\n\n- a\n- b\n');
  put(join(base, 'profile/plugins/known_marketplaces.json'), { 'claude-brewcode': { installLocation: market, autoUpdate: false } });
  for (const d of [claudeDir ? join(fx.proj, '.claude') : fx.proj, fx.other]) mkdirSync(d, { recursive: true });
  put(join(base, 'state.json'), rows(fx));
  put(join(base, 'bin/claude'), STUB, 0o755);
  return fx;
}

// Runs the only fence of SKILL.md, tokens filled in as at skill load; `args` replace those of the fence.
function run(fx, stub = {}, args = null) {
  const command = FENCES.join('').replace('${CLAUDE_SKILL_DIR}', SKILL_DIR).replace('${CLAUDE_PROJECT_DIR}', fx.proj);
  const r = spawnSync('/bin/bash', ['-c', args ? command.replace(/ --project[\s\S]*/, ' "$@"') : command, 'fence', ...(args || [])], { cwd: fx.other, encoding: 'utf8',
    env: { PATH: `${join(fx.base, 'bin')}:${process.env.PATH}`, HOME: fx.base, CLAUDE_CONFIG_DIR: join(fx.base, 'profile'), STUB_DIR: fx.base, STUB: JSON.stringify(stub) } });
  const log = join(fx.base, 'calls');
  const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(l => l.replace(`${fx.base}/`, '')) : [];
  return { rc: r.status, calls, json: r.stdout ? JSON.parse(r.stdout) : null };
}

const user = (name, version, more = {}) => ({ id: ID(name), version, scope: 'user', ...more });
const at = (name, version, scope, projectPath) => ({ id: ID(name), version, scope, projectPath });

test('GIVEN outdated, current, stuck, orphaned, gone and foreign installs WHEN the updater runs THEN it calls only list, refresh and update, and every fact is exact', t => {
  const fx = fixture(t, { rows: f => [
    user('brewcode', '6.10.0'), at('brewcode', '6.9.0', 'project', f.proj), at('brewcode', '6.9.0', 'project', f.other), at('brewcode', '6.9.0', 'local', f.gone),
    user('gamma', '6.9.0'), user('brewtools', '6.9.6'), user('delta', '1.0.0'),
    user('oldplug', '6.9.0'), at('oldplug', '6.9.0', 'project', f.gone), { ...user('oldmanaged', '6.9.0'), scope: 'managed' },
    { id: 'other@mkt', version: '1.0.0', scope: 'user' }, { id: 'cc-plugin-x@builtin', version: 'unknown', scope: 'user' }] });
  const row = (name, scope, projectPath, before, after, latest, status) => ({ name, scope, projectPath, before, after, latest, status });
  const uninstallGone = (id, scope) => `(mkdir -p "${fx.gone}" && cd "${fx.gone}" && claude plugin uninstall ${id} --scope ${scope})`;
  const stuck = `update ${ID('brewcode')} --scope project`;
  assert.deepEqual(run(fx, { fail: [`update ${ID('gamma')}`], warn: ['list', 'update'], stuck: [stuck] }), { rc: 0, calls: [
    'proj $ list --json', 'proj $ marketplace update claude-brewcode', `other $ ${stuck}`, `proj $ ${stuck}`, `proj $ update ${ID('gamma')} --scope user`,
    `proj $ update ${ID('brewtools')} --scope user`, `proj $ update ${ID('delta')} --scope user`, 'proj $ list --json',
  ], json: {
    rows: [
      row('brewcode', 'user', null, '6.10.0', '6.10.0', '6.10.0', 'current'),
      row('brewcode', 'project', fx.other, '6.9.0', '6.9.0', '6.10.0', 'failed'), row('brewcode', 'project', fx.proj, '6.9.0', '6.9.0', '6.10.0', 'failed'),
      { ...row('brewcode', 'local', fx.gone, '6.9.0', '6.9.0', '6.10.0', 'orphan'), command: uninstallGone(ID('brewcode'), 'local') },
      row('gamma', 'user', null, '6.9.0', '6.9.0', '6.10.0', 'failed'), row('brewtools', 'user', null, '6.9.6', '6.10.0', '6.10.0', 'updated'),
      row('delta', 'user', null, '1.0.0', '1.0.0', null, 'unknown'),
    ],
    changes: [{ from: '6.9.6', to: '6.10.0', names: ['brewtools'], requirement: null, migration: [], removed: [], versions: [{ version: '6.10.0', bullets: ['a', 'b'] }], hidden: 0, missing: false }],
    gone: [{ name: 'oldmanaged', commands: [] }, { name: 'oldplug', commands: [`claude plugin uninstall ${ID('oldplug')}`, uninstallGone(ID('oldplug'), 'project')] }],
    available: [{ name: 'newplug', description: 'brand new', command: `claude plugin install ${ID('newplug')}` }],
    reload: true, otherProjects: [fx.other], setupStatus: null,
    failed: [{ command: `claude plugin update ${ID('gamma')} --scope user`, error: `✘ no update ${ID('gamma')}` }], warnings: ['⚠ old npm'],
    autoUpdate: false, notesUrl: NOTES_URL,
  } }, 'project rows run in their own folder; a gone, foreign, orphaned or current row is never updated; rc 0 without a new version is a failed row; one warning is kept once');
});

test('GIVEN something unreadable or failing WHEN the updater runs THEN the error names it, nothing is guessed and nothing runs without an inventory', t => {
  const rows = f => [user('brewcode', '6.10.0'), at('brewtools', '6.9.0', 'project', f.proj), user('oldplug', '6.9.0')];
  const refresh = 'proj $ marketplace update claude-brewcode', list = 'proj $ list --json', tools = `proj $ update ${ID('brewtools')} --scope project`;
  const CASES = [
    { name: 'list fails', stub: { fail: ['list'] }, want: { rc: 1, error: 'no-inventory', calls: [list], rows: [], gone: 0, available: 0, reload: false, failed: ['claude plugin list --json'] } },
    { name: 'list is no JSON', stub: { garbage: 1 }, want: { rc: 1, error: 'no-inventory', calls: [list], rows: [], gone: 0, available: 0, reload: false, failed: [] } },
    { name: 'second list is no JSON', stub: { garbage: 2 }, want: { rc: 1, error: 'after-unreadable', calls: [list, refresh, tools, list],
      rows: ['brewcode 6.10.0 current', 'brewtools 6.9.0 unknown'], gone: 1, available: 3, reload: true, failed: [] } },
    { name: 'no catalog', catalog: false, stub: {}, want: { rc: 1, error: 'no-catalog', calls: [list, refresh, `proj $ update ${ID('brewcode')} --scope user`, tools, `proj $ update ${ID('oldplug')} --scope user`, list],
      rows: ['brewcode 6.10.0 unknown', 'brewtools 6.10.0 updated', 'oldplug 6.9.0 unknown'], gone: 0, available: 0, reload: true, failed: [] } },
    { name: 'refresh and a project update fail', stub: { fail: ['marketplace', 'update'] }, want: { rc: 0, error: undefined, calls: [list, refresh, tools, list],
      rows: ['brewcode 6.10.0 current', 'brewtools 6.9.0 failed'], gone: 1, available: 3, reload: false,
      failed: ['claude plugin marketplace update claude-brewcode', `(cd "<proj>" && claude plugin update ${ID('brewtools')} --scope project)`] } },
  ];
  assert.deepEqual(CASES.map(c => {
    const fx = fixture(t, { rows, catalog: c.catalog }), { rc, calls, json } = run(fx, c.stub);
    return { name: c.name, rc, error: json.error, calls, rows: json.rows.map(r => `${r.name} ${r.after} ${r.status}`), gone: json.gone.length,
      available: json.available.length, reload: json.reload, failed: json.failed.map(f => f.command.replace(fx.proj, '<proj>')) };
  }), CASES.map(c => ({ name: c.name, ...c.want })), 'an unreadable catalog claims no gone or available plugin; a failed step never stops the next one');
});

test('GIVEN brewcode installs WHEN the update is done THEN the setups table comes from the copy that serves this project, or is null', t => {
  const say = (word, rc = 0) => `console.log(${JSON.stringify(word)}, process.argv.slice(2).join(' ')); process.exitCode = ${rc};`;
  const CASES = [
    { name: 'project copy wins', scripts: { user: say('user'), project: say('project') }, want: { rc: 0, text: 'project --project <proj> --todo' } },
    { name: 'user copy', scripts: { user: say('user') }, want: { rc: 0, text: 'user --project <proj> --todo' } },
    { name: 'not checked', scripts: { user: say('ERROR settings.json:', 1) }, want: { rc: 1, text: 'ERROR settings.json: --project <proj> --todo' } },
    { name: 'crash', scripts: { user: 'throw new Error("x")' }, want: null },
    { name: 'no script in that release', scripts: { user: null }, want: null },
    { name: 'only in another project', scripts: { other: say('other') }, want: null },
    { name: 'no .claude folder', claudeDir: false, scripts: { user: say('user') }, want: null },
    { name: 'brewcode absent', scripts: {}, want: null },
  ];
  assert.deepEqual(CASES.map(c => {
    const fx = fixture(t, { claudeDir: c.claudeDir, rows: f => Object.keys(c.scripts).map(k => ({ ...user('brewcode', '6.10.0', { installPath: join(f.base, k) }),
      ...(k === 'user' ? {} : { scope: 'project', projectPath: k === 'other' ? f.other : f.proj }) })) });
    for (const [k, body] of Object.entries(c.scripts)) if (body) put(join(fx.base, k, STATUS), body);
    const got = run(fx).json.setupStatus;
    return [c.name, got && { ...got, text: got.text.replace(fx.proj, '<proj>') }];
  }), CASES.map(c => [c.name, c.want]), 'the status script gets --project and --todo; its own error is passed on, silence is null');
  const real = fixture(t, { rows: f => [user('brewcode', '6.10.0', { installPath: join(f.base, 'cache/claude-brewcode/brewcode/6.10.0') })] });
  const root = join(real.base, 'cache/claude-brewcode/brewcode/6.10.0');
  put(join(root, '.claude-plugin/plugin.json'), { name: 'brewcode', version: '6.10.0' });
  // All skills, as in an install: the script imports from its neighbours.
  cpSync(REAL_SKILLS, join(root, 'skills'), { recursive: true, filter: (path) => !/\/tests$/.test(path) });
  const got = run(real).json.setupStatus;
  assert.deepEqual({ rc: got?.rc, line: got?.text.split('\n')[1] }, { rc: 0, line: 'No setup here needs work.' }, 'the shipped setup-status.mjs accepts the call');
});

test('GIVEN bad arguments WHEN the CLI runs THEN it exits 2, prints nothing on stdout and never calls claude', t => {
  const fx = fixture(t, { rows: () => [] });
  const cases = [['nope'], ['--project'], ['--project', join(fx.base, 'missing')], ['--project', fx.proj, 'extra']];
  assert.deepEqual(cases.map(a => run(fx, {}, a)), cases.map(() => ({ rc: 2, calls: [], json: null })), 'usage errors never print JSON a caller could mistake for facts');
});
