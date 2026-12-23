#!/usr/bin/env node
// update-plugin.sh against a stub `claude`: which CLI calls it makes, from which directory, and what it reports.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'update-plugin.sh');
const ID = 'brewcode@claude-brewcode';
// Logs "<cwd>: <args>", reads stdin as a real CLI may, fails on $FAIL, ends with rc 0 and does nothing on $SKIP; else update and install put version 2.0.0 into the cache.
const STUB = `#!/bin/sh
echo "$(pwd -P): $*" >> "$HOME/calls"
cat > /dev/null
case "$*" in *"$FAIL"*) echo "stub failure"; exit 3 ;; esac
case "$*" in *"$SKIP"*) echo "Skipped"; exit 0 ;; esac
case "$2" in list) cat "$HOME/rows.json" ;; update|install) mkdir -p "\${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/cache/claude-brewcode/\${3%@*}/2.0.0/x" ;; esac
`;
const user = { id: ID, scope: 'user', version: '1.0.0' };
const second = { ...user, id: 'brewtools@claude-brewcode' };
const project = (dir) => ({ id: ID, scope: 'project', version: '1.0.0', projectPath: dir });
const LIST = '~: plugin list --json';
const MARKET = '~: plugin marketplace update claude-brewcode';
const UPDATE = `~: plugin update ${ID} --scope user`;
const inProject = (dir) => `~/${dir}: plugin update ${ID} --scope project`;
const NEXT = `~: plugin update ${second.id} --scope user`;
const failed = (n) => [`ERROR: ${n} update(s) failed, see FAILED above; the installed versions still work`];
const gone = (profile) => `Warning: brewcode 1.0.0 is installed for a missing project. Remove it: mkdir -p ~/gone && cd ~/gone && ${profile} claude plugin uninstall ${ID} --scope project`;

// [given and when, args, sandbox, rc, CLI calls, errors and warnings]; the marketplace holds 2.0.0, a release this checkout does not have.
const CASES = [
  ['a user and two project installs, all plugins', ['all'], { rows: [user, project('p1'), project('p2')] }, 0,
    [LIST, MARKET, UPDATE, inProject('p1'), inProject('p2')], []],
  ['the same installs, dry run', ['--dry-run'], { rows: [user, project('p1')] }, 0, [LIST], []],
  ['one named plugin that is not installed', ['brewcode'], { rows: [] }, 0, [LIST, MARKET, `~: plugin install ${ID} --scope user`], []],
  ['a version Claude Code skips with rc 0, a second plugin after it', ['all'], { rows: [user, second, project('p1')], skip: `update ${ID}` }, 1,
    [LIST, MARKET, UPDATE, NEXT, inProject('p1')], failed(2)],
  ['a failing user update with the new version already cached', ['all'], { rows: [user, second], fail: `update ${ID}`, cached: true }, 1,
    [LIST, MARKET, UPDATE, NEXT], failed(1)],
  ['a failing project update', ['all'], { rows: [user, project('p1')], fail: 'scope project' }, 1, [LIST, MARKET, UPDATE, inProject('p1')], failed(1)],
  ['a failing install', ['brewcode'], { rows: [], fail: 'plugin install' }, 1, [LIST, MARKET, `~: plugin install ${ID} --scope user`], failed(1)],
  ['a project that no longer exists', ['all'], { rows: [user, project('gone')] }, 0, [LIST, MARKET, UPDATE],
    [gone('CLAUDE_CONFIG_DIR=~/.claude-t')]],
  ['the same in the default profile', ['all'], { rows: [user, project('gone')], profileName: '.claude' }, 0, [LIST, MARKET, UPDATE], [gone('env -u CLAUDE_CONFIG_DIR')]],
  ['an unreadable plugin list', ['all'], { rows: [user], fail: 'list' }, 1, [LIST],
    ["ERROR: cannot read 'claude plugin list --json' (details: ~/log); nothing was changed"]],
  ['an unknown plugin name', ['brewcod'], { rows: [user] }, 2, [], [/^Unknown argument 'brewcod'\. Use all, --dry-run or one of: .*brewcode/]],
];

for (const [name, args, { rows, fail = 'no such call', skip = 'no such call', cached = false, profileName = '.claude-t' }, rc, calls, said] of CASES) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'update-plugin-')));
  try {
    const profile = join(home, profileName), market = join(home, 'market/.claude-plugin');
    for (const dir of ['bin', 'p1', 'p2']) mkdirSync(join(home, dir));
    mkdirSync(join(profile, 'plugins/cache/claude-brewcode/brewcode', cached ? '2.0.0' : '1.0.0', 'x'), { recursive: true });
    mkdirSync(market, { recursive: true });
    writeFileSync(join(market, 'marketplace.json'), JSON.stringify({ plugins: ['brewcode', 'brewtools'].map((plugin) => ({ name: plugin, version: '2.0.0' })) }));
    writeFileSync(join(profile, 'plugins/known_marketplaces.json'), JSON.stringify({ 'claude-brewcode': { installLocation: dirname(market) } }));
    writeFileSync(join(home, 'rows.json'), JSON.stringify(rows.map((r) => ({ ...r, projectPath: r.projectPath && join(home, r.projectPath) }))));
    writeFileSync(join(home, 'bin/claude'), STUB, { mode: 0o755 });
    const run = spawnSync('/bin/bash', [SCRIPT, ...args], { cwd: home, encoding: 'utf8', env: { PATH: `${home}/bin:${process.env.PATH}`, HOME: home,
      CLAUDE_CONFIG_DIR: profile, BREWCODE_UPDATE_LOG: join(home, 'log'), FAIL: fail, SKIP: skip } });
    const short = (text) => text.replaceAll(home, '~').split('\n').filter(Boolean);
    const seen = short(run.stdout + run.stderr).filter((line) => /^(ERROR|Warning|Unknown)/.test(line));
    assert.deepEqual({
      rc: run.status, calls: existsSync(join(home, 'calls')) ? short(readFileSync(join(home, 'calls'), 'utf8')) : [],
      said: seen.map((line, i) => (said[i] instanceof RegExp && said[i].test(line) ? said[i] : line)),
    }, { rc, calls, said }, `GIVEN ${name} WHEN update-plugin.sh runs THEN rc, CLI calls and messages are exact\n${run.stdout}${run.stderr}`);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
console.log(`suite-update-plugin: ${CASES.length} cases passed`);
