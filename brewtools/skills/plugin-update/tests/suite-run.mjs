#!/usr/bin/env node
// SKILL.md fences run in step order against a stub `claude` and a fixture clone: only list/refresh/update ever run;
// project/local updates (SKILL and update-commands.md) run from projectPath; a failed list leaves no scratch dir.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = readFileSync(join(ROOT, 'SKILL.md'), 'utf8');
const COMMANDS = readFileSync(join(ROOT, 'references', 'update-commands.md'), 'utf8');
const FENCES = SKILL.split(/^(?=## )/m).flatMap(s => [...s.matchAll(/```bash\n([\s\S]*?)```/g)]
  .map(m => ({ step: s.split('\n')[0].slice(3, 9), key: (m[1].match(/"✅ (.+?) OK"/) || [])[1], body: m[1] })));
const ID = n => `${n}@claude-brewcode`;
// Logs every call; keeps the inventory in STUB_STATE; `plugin update` moves the matching row to the clone's version.
const STUB = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), cwd = fs.realpathSync(process.cwd());
fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ cwd, args }) + '\\n');
const state = () => JSON.parse(fs.readFileSync(process.env.STUB_STATE, 'utf8'));
const latest = id => JSON.parse(fs.readFileSync(path.join(process.env.STUB_MARKET, id.split('@')[0], '.claude-plugin', 'plugin.json'), 'utf8')).version;
const here = r => r.id === args[2] && r.scope === args[4] && (['project', 'local'].includes(r.scope) ? r.projectPath === cwd : true);
const verb = args.slice(0, 2).join(' ');
if (verb === 'plugin list') { if (process.env.STUB_FAIL_LIST) process.exitCode = 1; else process.stdout.write(JSON.stringify(state())); }
else if (verb === 'plugin marketplace' && args[2] === 'update') {}
else if (verb === 'plugin update' && state().some(here)) fs.writeFileSync(process.env.STUB_STATE, JSON.stringify(state().map(r => here(r) ? { ...r, version: latest(r.id) } : r)));
else { process.stderr.write('stub: unexpected ' + args.join(' ') + '\\n'); process.exitCode = 1; }
`;

function put(file, body) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body));
}

function fixture(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'plugin-update-run-')));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const fx = { base, market: join(base, 'market'), proj: join(base, 'proj'), session: join(base, 'session'), bin: join(base, 'bin'), log: join(base, 'stub.log'), n: 0 };
  put(join(fx.market, '.claude-plugin', 'marketplace.json'), { name: 'claude-brewcode', plugins: ['brewcode', 'brewtools', 'newplug']
    .map(name => ({ name, source: `./${name}`, description: `${name} tools` })) });
  for (const n of ['brewcode', 'brewtools', 'newplug']) put(join(fx.market, n, '.claude-plugin', 'plugin.json'), { name: n, version: '6.10.0' });
  put(join(fx.market, 'RELEASE-NOTES.md'), '# Release Notes\n\n## v6.10.0 (2026-12-01)\n\n**What changed for you**\n\n- a\n- b\n');
  put(join(base, 'profile', 'plugins', 'known_marketplaces.json'), { 'claude-brewcode': { installLocation: fx.market, autoUpdate: true } });
  for (const d of [join(fx.proj, '.claude'), fx.session, join(base, 'tmp')]) mkdirSync(d, { recursive: true });
  put(join(base, 'state.json'), [
    { id: ID('brewcode'), version: '6.9.6', scope: 'user' },
    { id: ID('brewcode'), version: '6.9.6', scope: 'project', projectPath: fx.proj },
    { id: ID('brewtools'), version: '6.10.0', scope: 'user' },
    { id: ID('oldplug'), version: '6.9.0', scope: 'user' },
    { id: 'other@mkt', version: '1.0.0', scope: 'user' },
  ]);
  put(join(fx.bin, 'claude'), STUB);
  chmodSync(join(fx.bin, 'claude'), 0o755);
  return fx;
}

// Runs the one fence of `step` marked `key` (or a given body), tokens substituted as at skill load, from the session cwd.
function fence(fx, step, key, vars = {}, env = {}, body = null) {
  const hits = body === null ? FENCES.filter(f => f.step === step && f.key === key) : [{ body }];
  assert.equal(hits.length, 1, `exactly one ${step} fence is marked ${key}`);
  const tokens = { '${CLAUDE_PLUGIN_ROOT}': join(ROOT, '..', '..'), '${CLAUDE_PROJECT_DIR}': fx.proj, ...vars };
  const script = join(fx.base, `fence-${fx.n++}.sh`);
  writeFileSync(script, Object.entries(tokens).reduce((s, [t, v]) => s.replaceAll(t, v), hits[0].body));
  const r = spawnSync('/bin/bash', [script], { cwd: fx.session, encoding: 'utf8', env: {
    PATH: `${fx.bin}:${process.env.PATH}`, HOME: fx.base, TMPDIR: join(fx.base, 'tmp'), CLAUDE_CONFIG_DIR: join(fx.base, 'profile'),
    STUB_LOG: fx.log, STUB_STATE: join(fx.base, 'state.json'), STUB_MARKET: fx.market, ...env } });
  return r.stdout;
}

test('GIVEN one outdated user and project row, a gone and a new plugin WHEN the SKILL fences run in order THEN only list, refresh and update run and the facts match', t => {
  const fx = fixture(t);
  const dir = fence(fx, 'Step 1', 'list').match(/^SCRATCH (.+)$/m)[1];
  const at = { '<dir>': dir };
  fence(fx, 'Step 2', 'marketplace update', at);
  const plan = JSON.parse(fence(fx, 'Step 2', 'plan', at).split('\n')[0]);
  for (const u of plan.update) {
    const vars = { ...at, '<id>': u.id, '<scope>': u.scope, '<projectPath>': u.projectPath ?? '' };
    fence(fx, 'Step 3', u.projectPath ? 'update <id> (<scope> <projectPath>)' : 'update <id>', vars);
  }
  fence(fx, 'Step 4', 'list', at);
  const facts = JSON.parse(fence(fx, 'Step 5', 'report', at).split('\n')[0]);
  const removed = fence(fx, 'Step 6', 'scratch removed', at);
  assert.deepEqual({
    calls: readFileSync(fx.log, 'utf8').trim().split('\n').map(l => JSON.parse(l)),
    rows: facts.rows.map(r => `${r.name} ${r.scope} ${r.before}->${r.after} ${r.status}`),
    gone: facts.gone, available: facts.available.map(a => a.command), next: facts.next, error: facts.error, removed, scratch: existsSync(dir),
  }, {
    calls: [
      { cwd: fx.session, args: ['plugin', 'list', '--json'] },
      { cwd: fx.session, args: ['plugin', 'marketplace', 'update', 'claude-brewcode'] },
      { cwd: fx.session, args: ['plugin', 'update', ID('brewcode'), '--scope', 'user'] },
      { cwd: fx.proj, args: ['plugin', 'update', ID('brewcode'), '--scope', 'project'] },
      { cwd: fx.session, args: ['plugin', 'list', '--json'] },
    ],
    rows: ['brewcode user 6.9.6->6.10.0 updated', 'brewcode project 6.9.6->6.10.0 updated', 'brewtools user 6.10.0->6.10.0 current'],
    gone: [{ name: 'oldplug', commands: ['claude plugin uninstall oldplug@claude-brewcode'] }],
    available: ['claude plugin install newplug@claude-brewcode'],
    next: { reload: true, setupUpgrade: { version: '6.10.0', others: [] } }, error: undefined,
    removed: '✅ scratch removed OK\n', scratch: false,
  }, 'never install, uninstall or prune; the project row updates from its projectPath; the scratch dir is removed');
});

test('GIVEN a failing list or a project row WHEN Step 1 or a project-scope line runs THEN no scratch dir stays and claude runs in projectPath', t => {
  const fx = fixture(t);
  const failed = fence(fx, 'Step 1', 'list', {}, { STUB_FAIL_LIST: '1' });
  const vars = { '<id>': ID('brewcode'), '<scope>': 'project', '<projectPath>': fx.proj };
  const lines = COMMANDS.split('\n').filter(l => l.startsWith('(cd "<projectPath>"'));
  for (const l of lines) fence(fx, 'ref', 'line', vars, {}, l);
  assert.deepEqual({ failed, tmp: readdirSync(join(fx.base, 'tmp')), calls: readFileSync(fx.log, 'utf8').trim().split('\n').map(l => JSON.parse(l)) }, {
    failed: '❌ list FAILED\n', tmp: [],
    calls: [{ cwd: fx.session, args: ['plugin', 'list', '--json'] }, { cwd: fx.proj, args: ['plugin', 'update', ID('brewcode'), '--scope', 'project'] }],
  }, 'a failed list creates no scratch dir; the update-commands.md project line never runs from the session cwd');
});
