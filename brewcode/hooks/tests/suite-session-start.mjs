#!/usr/bin/env node
// SessionStart hooks: update notice, post-compact text, semble notice. No network: fetch is a stub in every row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sembleNotice } from '../semble-notice.mjs';

const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DAY_MS = 24 * 60 * 60 * 1000;
const NO_SERVER = 'semble: off, the MCP server semble_code is missing. Run /brewcode:semble-setup upgrade.';
const NO_UVX = 'semble: off, uvx is missing. Run /brewcode:semble-setup upgrade.';
const UPDATE = 'UPDATE brewcode 1.9.0 -> 1.10.0: https://github.com/kochetkov-ma/claude-brewcode/releases/latest';

// tree = { 'relative/path': text | object }
function sandbox(t, tree) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'bc-start-')));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  mkdirSync(join(base, 'project'));
  for (const [path, content] of Object.entries(tree)) {
    mkdirSync(dirname(join(base, path)), { recursive: true });
    writeFileSync(join(base, path), typeof content === 'string' ? content : JSON.stringify(content), { mode: 0o755 });
  }
  return base;
}

const RULE = { 'project/.claude/rules/semble-first.md': 'x' };
const NEWER = { ok: true, tag_name: 'v1.10.0' };
const cached = (remote, ageMs = 0) => ({ 'data/update-check.json': { remote, fetchedAtMs: Date.now() - ageMs } });

test('GIVEN the startup hook WHEN a session starts THEN the answer and the kept release are exact', async (t) => {
  // github: undefined = a request is a failure (rc 9), null = offline, object = the response.
  for (const [name, { tree = {}, env = {}, input = '{"source":"startup"}', github, message, kept }] of Object.entries({
    'fresh cache, newer release': { tree: cached('1.10.0'), message: UPDATE, kept: '1.10.0' },
    'fresh cache, same release': { tree: cached('1.9.0'), kept: '1.9.0' },
    'fresh cache, broken stdin': { tree: cached('1.10.0'), input: 'not json', message: UPDATE, kept: '1.10.0' },
    'no plugin data folder': { env: { CLAUDE_PLUGIN_DATA: undefined } },
    'first start': { github: NEWER, message: UPDATE, kept: '1.10.0' },
    'day-old cache, offline': { tree: cached('1.10.0', DAY_MS), github: null, message: UPDATE, kept: '1.10.0' },
    'day-old cache, rate limit': { tree: cached('1.9.0', DAY_MS), github: { ...NEWER, ok: false }, kept: '1.9.0' },
    'broken semble and a newer release': { tree: { ...RULE, ...cached('1.10.0') }, message: `${NO_SERVER}\n${UPDATE}`, kept: '1.10.0' },
  })) await t.test(`GIVEN ${name} WHEN run THEN the answer is exact`, (t) => {
    const base = sandbox(t, { 'plugin/.claude-plugin/plugin.json': { version: '1.9.0' }, ...tree });
    const stub = `globalThis.fetch = async () => { const r = ${JSON.stringify(github) ?? 'process.exit(9)'}; if (!r) throw Error('offline'); return { ok: r.ok, json: async () => r }; };`;
    const r = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(stub)}`, join(PLUGIN, 'hooks/session-start.mjs')], {
      input, cwd: join(base, 'project'), encoding: 'utf8',
      env: { HOME: base, PATH: '', CLAUDE_PLUGIN_ROOT: join(base, 'plugin'), CLAUDE_PLUGIN_DATA: join(base, 'data'), CLAUDE_PROJECT_DIR: join(base, 'project'), ...env },
    });
    const file = join(base, 'data/update-check.json');
    const cache = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    assert.deepEqual({ rc: r.status, out: r.stdout, err: r.stderr, kept: cache.remote, today: Date.now() - cache.fetchedAtMs < DAY_MS },
      { rc: 0, out: `${JSON.stringify(message ? { systemMessage: message } : {})}\n`, err: '', kept, today: kept !== undefined }, name);
  });
});

test('GIVEN the shipped compact command WHEN run THEN stdout is the recall text', () => {
  const { hooks } = JSON.parse(readFileSync(join(PLUGIN, 'hooks/hooks.json'), 'utf8'));
  const { command, args } = hooks.SessionStart.find(({ matcher }) => matcher === 'compact').hooks[0];
  const r = spawnSync(command, args.map((a) => a.replace('${CLAUDE_PLUGIN_ROOT}', PLUGIN)), { input: '{}', encoding: 'utf8' });
  assert.deepEqual({ rc: r.status, out: r.stdout, err: r.stderr },
    { rc: 0, out: readFileSync(join(PLUGIN, 'hooks/compact-recall.txt'), 'utf8'), err: '' }, 'plain stdout is the context Claude gets');
});

test('GIVEN a project WHEN semble is checked THEN only a broken install is named', async (t) => {
  const SERVER = { mcpServers: { semble_code: { command: 'uvx' } } };
  const UVX = { 'bin/uvx': '#!/bin/sh\n' };
  for (const [name, tree, want] of [
    ['no rule', {}, ''],
    ['the rule only', { ...RULE, ...UVX }, NO_SERVER],
    ['a tracked server', { ...RULE, ...UVX, 'project/.mcp.json': SERVER }, ''],
    ['a tracked server in a file with a BOM', { ...RULE, ...UVX, 'project/.mcp.json': `\uFEFF${JSON.stringify(SERVER)}` }, ''],
    ['a tracked server without uvx', { ...RULE, 'project/.mcp.json': SERVER }, NO_UVX],
    ['a tracked server without uvx and a private state file that says off', { ...RULE, 'project/.mcp.json': SERVER, 'project/.claude/semble/state.json': { enabled: false } }, NO_UVX],
    ['an own launcher without uvx', { ...RULE, 'project/.mcp.json': { mcpServers: { semble_code: { command: './run.sh' } } } }, ''],
    ['a profile server', { ...RULE, ...UVX, 'profile/.claude.json': SERVER }, ''],
    ['an old install turned off', { ...RULE, 'project/.claude/semble/state.json': { enabled: false } }, ''],
    ['an old install turned on, no server', { ...RULE, ...UVX, 'project/.claude/semble/state.json': { enabled: true } }, NO_SERVER],
    ['a server rejected in settings.local.json', { ...RULE, 'project/.claude/settings.local.json': { disabledMcpjsonServers: ['semble_code'] } }, ''],
    ['a broken .mcp.json', { ...RULE, ...UVX, 'project/.mcp.json': '{' }, NO_SERVER],
  ]) await t.test(`GIVEN ${name} WHEN checked THEN the notice is exact`, (t) => {
    const base = sandbox(t, tree);
    assert.equal(sembleNotice(join(base, 'project'), { CLAUDE_CONFIG_DIR: join(base, 'profile'), PATH: join(base, 'bin') }), want, name);
  });
});
