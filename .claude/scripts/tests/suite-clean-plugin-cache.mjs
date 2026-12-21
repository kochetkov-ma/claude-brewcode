#!/usr/bin/env node
// clean-plugin-cache.sh: the decision per cached version and what is left on disk.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'clean-plugin-cache.sh');
const dead = String(spawnSync('/usr/bin/true').pid);
assert.equal(spawnSync('ps', ['-p', dead]).status, 1, `GIVEN pid ${dead} WHEN checked THEN it is gone`);
// Per version: age of its orphan marker in days, session pin, installed or not.
const VERSIONS = {
  '1.0.0': {}, '1.1.0': { age: 3 }, '1.2.0': { age: 15 }, '1.3.0': { age: 15, pin: String(process.pid) }, '1.4.0': { age: 15, pin: dead },
  '1.5.0': { age: 15, pin: 'x.tmp' }, '1.6.0': { age: 20, installed: true }, '2.0.0': {}, '2.0.0.linking-42': {},
};
const DECISIONS = {
  '1.0.0': 'marked as orphaned, kept 14 days', '1.1.0': 'kept: orphaned for 3 of 14 days', '1.2.0': 'deleted, orphaned for 15 days',
  '1.3.0': 'kept: a live session uses it', '1.4.0': 'deleted, orphaned for 15 days', '1.5.0': 'kept: a live session uses it',
  '1.6.0': 'kept: installed (user)', '2.0.0': 'kept: newest',
};
const DRY = { '1.0.0': 'would mark as orphaned, then keep 14 days', '1.2.0': 'would delete, orphaned for 15 days', '1.4.0': 'would delete, orphaned for 15 days' };
const list = (home) => JSON.stringify({ version: 2, plugins: { 'brewcode@claude-brewcode': [
  { scope: 'user', installPath: join(home, '.claude-t/plugins/cache/claude-brewcode/brewcode/1.6.0') }] } });
const unreadable = (path) => `Cannot read ~/${path} as one JSON object with a plugins map: fix or remove it; nothing was marked or deleted\n`;
const OWN = '.claude-t/plugins/installed_plugins.json', PEER = '.claude-x/plugins/installed_plugins.json';

// [when, {args, env, files, ps}, rc, stderr, decisions, deleted versions, versions with an orphan marker afterwards]
const MARKED = ['1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.6.0'];
const CASES = [
  ['it runs', {}, 0, '', DECISIONS, ['1.2.0', '1.4.0'], ['1.0.0', '1.1.0', '1.3.0', '1.5.0']],
  ['it runs dry', { args: ['--dry-run'] }, 0, '', { ...DECISIONS, ...DRY }, [], MARKED],
  ['--all runs', { args: ['--all'] }, 0, '', { ...DECISIONS, '2.0.0': DECISIONS['1.0.0'] }, ['1.2.0', '1.4.0'], ['1.0.0', '1.1.0', '1.3.0', '1.5.0', '2.0.0']],
  ['the grace is 16 days', { env: { BREWCODE_CACHE_GRACE_DAYS: '016' } }, 0, '', { ...DECISIONS, '1.0.0': 'marked as orphaned, kept 16 days', '1.1.0': 'kept: orphaned for 3 of 16 days',
    ...Object.fromEntries(['1.2.0', '1.3.0', '1.4.0', '1.5.0'].map((v) => [v, 'kept: orphaned for 15 of 16 days'])) }, [], ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0']],
  ['ps itself fails', { ps: '#!/bin/sh\nexit 2\n' }, 0, '', { ...DECISIONS, '1.4.0': 'kept: a live session uses it' }, ['1.2.0'], ['1.0.0', '1.1.0', '1.3.0', '1.4.0', '1.5.0']],
  ...[['is cut off', OWN, '{"version":2,"plugins":{"brewcode@cl'], ['is empty', OWN, ''], ['is null', OWN, 'null'], ['has a plugins array', PEER, '{"plugins":[]}'],
    ['holds two documents', PEER, '{"plugins":{}}{"plugins":{}}']].map(([what, path, text]) => [`an install list ${what}`, { files: { [path]: text } }, 2, unreadable(path), {}, [], MARKED]),
  ['the grace is no number', { env: { BREWCODE_CACHE_GRACE_DAYS: '14d' } }, 2, 'BREWCODE_CACHE_GRACE_DAYS must be whole days 0-9999, got: 14d\n', {}, [], MARKED],
  ['the argument is unknown', { args: ['--al'] }, 2, "Unknown argument '--al'. Use --dry-run, --all or --help\n", {}, [], MARKED],
];

for (const [when, { args = [], env = {}, files = {}, ps }, rc, stderr, decisions, deleted, marked] of CASES) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'clean-cache-')));
  try {
    const cache = join(home, '.claude-t/plugins/cache/claude-brewcode/brewcode');
    for (const [version, { age, pin }] of Object.entries(VERSIONS)) {
      mkdirSync(join(cache, version, '.in_use'), { recursive: true });
      for (const name of pin === undefined ? [] : [pin]) writeFileSync(join(cache, version, '.in_use', name), '');
      for (const days of age === undefined ? [] : [age]) {
        const at = Date.now() / 1000 - days * 86400 - 1800;
        writeFileSync(join(cache, version, '.orphaned_at'), '');
        utimesSync(join(cache, version, '.orphaned_at'), at, at);
      }
    }
    for (const [path, text] of Object.entries({ [OWN]: list(home), 'bin/ps': ps ?? '#!/bin/sh\nexec /bin/ps "$@"\n', ...files })) {
      mkdirSync(dirname(join(home, path)), { recursive: true });
      writeFileSync(join(home, path), text, { mode: 0o755 });
    }
    const run = spawnSync('/bin/bash', [SCRIPT, ...args], { cwd: home, encoding: 'utf8',
      env: { PATH: `${home}/bin:${process.env.PATH}`, HOME: home, CLAUDE_CONFIG_DIR: join(home, '.claude-t'), ...env } });
    const left = readdirSync(cache).sort();
    assert.deepEqual({
      rc: run.status, stderr: run.stderr.replaceAll(home, '~'),
      decisions: Object.fromEntries([...run.stdout.matchAll(/^\| brewcode \| (\S+) \| (.*) \|$/gm)].map((m) => [m[1], m[2]])),
      left, marked: left.filter((v) => existsSync(join(cache, v, '.orphaned_at'))),
    }, { rc, stderr, decisions, left: Object.keys(VERSIONS).filter((v) => !deleted.includes(v)).sort(), marked },
    `GIVEN cached versions of every kind WHEN ${when} THEN decisions and disk are exact`);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
console.log(`suite-clean-plugin-cache: ${CASES.length} cases passed`);
