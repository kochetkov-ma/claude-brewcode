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
// Logs "<cwd>: <args>", reads stdin as a real CLI may, fails on $FAIL; the subcommands in $CACHES put version 2.0.0 into the cache.
const STUB = `#!/bin/sh
echo "$(pwd -P): $*" >> "$HOME/calls"
cat > /dev/null
case "$*" in *"$FAIL"*) echo "stub failure"; exit 3 ;; esac
case "$2" in list) cat "$HOME/rows.json" ;; esac
case " $CACHES " in *" $2 "*) mkdir -p "$CLAUDE_CONFIG_DIR/plugins/cache/claude-brewcode/\${3%@*}/2.0.0/x" ;; esac
`;
const user = { id: ID, scope: 'user', version: '1.0.0' };
const project = (dir) => ({ id: ID, scope: 'project', version: '1.0.0', projectPath: dir });
const LIST = '~: plugin list --json';
const MARKET = '~: plugin marketplace update claude-brewcode';
const UPDATE = `~: plugin update ${ID} --scope user`;
const inProject = (dir) => `~/${dir}: plugin update ${ID} --scope project`;
const SETTINGS = { enabledPlugins: { [ID]: false }, pluginConfigs: { [ID]: { options: { effort: 'max', line: false, label: 'a=b c' } } } };

// [given and when, args, sandbox, rc, CLI calls, errors and warnings]; the marketplace holds 2.0.0, a release this checkout does not have.
const CASES = [
  ['a user and two project installs, all plugins', ['all'], { rows: [user, project('p1'), project('p2')] }, 0,
    [LIST, MARKET, UPDATE, inProject('p1'), inProject('p2')], []],
  ['the same installs, dry run', ['--dry-run'], { rows: [user, project('p1')] }, 0, [LIST], []],
  ['one named plugin that is not installed', ['brewcode'], { rows: [] }, 0, [LIST, MARKET, `~: plugin install ${ID} --scope user`], []],
  ['an update that does not bring the new version, options saved, plugin disabled', ['brewcode'],
    { rows: [user], caches: 'install', settings: SETTINGS }, 0,
    [LIST, MARKET, UPDATE, `~: plugin uninstall ${ID} --scope user --keep-data`,
      `~: plugin install ${ID} --scope user --config effort=max --config line=false --config label=a=b c`, `~: plugin disable ${ID}`], []],
  ['a failing update without the new version in the cache', ['brewcode'], { rows: [user], fail: 'plugin update', caches: 'install' }, 0,
    [LIST, MARKET, UPDATE, `~: plugin uninstall ${ID} --scope user --keep-data`, `~: plugin install ${ID} --scope user`], []],
  ['a failing user update with the new version already cached', ['all'], { rows: [user, project('p1')], fail: 'scope user', cached: true }, 1,
    [LIST, MARKET, UPDATE], ['ERROR: brewcode: update failed (exit 3)']],
  ['a failing project update', ['all'], { rows: [user, project('p1')], fail: 'scope project' }, 1,
    [LIST, MARKET, UPDATE, inProject('p1')], ['ERROR: 1 project update(s) failed; their old versions stay in the cache']],
  ['a project that no longer exists', ['all'], { rows: [user, project('gone')] }, 0, [LIST, MARKET, UPDATE],
    [`Warning: brewcode 1.0.0 is installed for a missing project. Remove it: mkdir -p ~/gone && cd ~/gone && claude plugin uninstall ${ID} --scope project`]],
  ['an unreadable plugin list', ['all'], { rows: [user], fail: 'list' }, 1, [LIST],
    ["ERROR: cannot read 'claude plugin list --json' (details: ~/log); nothing was changed"]],
  ['an unknown plugin name', ['brewcod'], { rows: [user] }, 2, [], [/^Unknown argument 'brewcod'\. Use all, --dry-run or one of: .*brewcode/]],
];

for (const [name, args, { rows, fail = 'no such call', caches = 'update install', settings = {}, cached = false }, rc, calls, said] of CASES) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'update-plugin-')));
  try {
    const profile = join(home, '.claude-t'), market = join(home, 'market/.claude-plugin');
    for (const dir of ['bin', 'p1', 'p2']) mkdirSync(join(home, dir));
    mkdirSync(join(profile, 'plugins/cache/claude-brewcode/brewcode', cached ? '2.0.0' : '1.0.0', 'x'), { recursive: true });
    mkdirSync(market, { recursive: true });
    writeFileSync(join(market, 'marketplace.json'), JSON.stringify({ plugins: [{ name: 'brewcode', version: '2.0.0' }] }));
    writeFileSync(join(profile, 'plugins/known_marketplaces.json'), JSON.stringify({ 'claude-brewcode': { installLocation: dirname(market) } }));
    writeFileSync(join(profile, 'settings.json'), JSON.stringify(settings));
    writeFileSync(join(home, 'rows.json'), JSON.stringify(rows.map((r) => ({ ...r, projectPath: r.projectPath && join(home, r.projectPath) }))));
    writeFileSync(join(home, 'bin/claude'), STUB, { mode: 0o755 });
    const run = spawnSync('/bin/bash', [SCRIPT, ...args], { cwd: home, encoding: 'utf8', env: { PATH: `${home}/bin:${process.env.PATH}`, HOME: home,
      CLAUDE_CONFIG_DIR: profile, BREWCODE_UPDATE_LOG: join(home, 'log'), FAIL: fail, CACHES: caches } });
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
