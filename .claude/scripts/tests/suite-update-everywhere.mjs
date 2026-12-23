#!/usr/bin/env node
// update-everywhere.sh with stub `gh`, `ssh` and `claude`: which profiles of which host it updates, what it reports, what it leaves behind.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'update-everywhere.sh');
const JQ = spawnSync('/bin/sh', ['-c', 'command -v jq'], { encoding: 'utf8' }).stdout.trim();
const STUBS = {
  gh: `case "$*" in *"$GH_FAIL"*) echo 'gh: no network' >&2; exit 1 ;; *'/contents/.claude-plugin/marketplace.json?ref=main'*) cat "$ROOT/market/.claude-plugin/marketplace.json" ;; *) exit 9 ;; esac`,
  // The far Mac: own home, a PATH without claude, the command run by a shell there; the host "down" does not answer.
  ssh: `while [ $# -gt 2 ]; do shift; done
[ "$1" != down ] || { echo 'ssh: connect to host down: timed out' >&2; exit 255; }
HOME="$ROOT/$1" PATH="$ROOT/sys:/usr/bin:/bin:/usr/sbin:/sbin" exec /bin/sh -c "$2"`,
  // Like the real CLI: a project install is found by the working directory, $FAIL is a part of "<profile>: <args>".
  claude: `set -e
profile="\${CLAUDE_CONFIG_DIR:-$HOME/.claude}" list="$profile/plugins/installed_plugins.json"
case "\${profile##*/}: $*" in *"$FAIL"*) echo 'stub failure'; exit 3 ;; esac
case "$2" in
  list) jq '[.plugins | to_entries[] | .key as $id | .value[] | . + {id: $id}]' "$list" ;;
  update) jq --arg id "$3" --arg scope "$5" --arg dir "$(pwd -P)" '(.plugins[$id][] | select(.scope == $scope and (.projectPath // $dir) == $dir)).version = "2.0.0"' "$list" > "$list.new"
    mv "$list.new" "$list"; mkdir -p "$profile/plugins/cache/claude-brewcode/\${3%@*}/2.0.0/x" ;;
esac`,
};
const OLD = { near: { '.claude': '1.0.0', '.claude-b': '1.0.0 1.0.0' }, far: { '.claude': '1.0.0 1.0.0' } };
const NEW = { near: { '.claude': '2.0.0', '.claude-b': '2.0.0 2.0.0' }, far: { '.claude': '2.0.0 2.0.0' } };
const pass = (host, profile, n) => `${host}: PASS ${profile}: 2.0.0, installs: ${n}`;
const NEAR = [pass('this-mac', '.claude', 1), pass('this-mac', '.claude-b', 2)];
const FAR = pass('far', '.claude', 2);
const LOGGED = 'this-mac:     stub failure';

// [given and when, args, sandbox, rc, verdict lines, versions afterwards]; .claude-b and the far profile also have a project install.
const CASES = [
  ['old versions, --check', ['--check', 'far'], {}, 1, ['this-mac: FAIL .claude: brewcode 1.0.0 -> 2.0.0',
    'this-mac: FAIL .claude-b: brewcode 1.0.0 -> 2.0.0, brewcode 1.0.0 -> 2.0.0 (~/near/p)', 'far: FAIL .claude: brewcode 1.0.0 -> 2.0.0, brewcode 1.0.0 -> 2.0.0 (~/far/p)'], OLD],
  ['new versions, --check', ['far', '--check'], { have: '2.0.0' }, 0, [...NEAR, FAR], NEW],
  ['old versions here and there', ['far'], {}, 0, [...NEAR, FAR], NEW],
  ['no host', [], {}, 0, NEAR, { ...NEW, far: OLD.far }],
  ['one host that does not answer', ['down', 'far'], {}, 1, [...NEAR, 'down: FAIL no answer over ssh, or the connection broke (rc 255)', FAR], NEW],
  ['a host without the plugins', ['empty', 'far'], {}, 1, [...NEAR, 'empty: FAIL no profile has claude-brewcode installed', FAR], NEW],
  ['one profile whose update fails', ['far'], { fail: '.claude-b: plugin update brewcode@claude-brewcode --scope project' }, 1,
    [NEAR[0], 'this-mac: FAIL .claude-b: brewcode 1.0.0 -> 2.0.0 (~/near/p); update rc 1, its log:', LOGGED, FAR], { ...NEW, near: { ...NEW.near, '.claude-b': '2.0.0 1.0.0' } }],
  ['an update that fails with the right version installed', [], { have: '2.0.0', fail: '.claude-b: plugin marketplace' }, 1,
    [NEAR[0], 'this-mac: FAIL .claude-b: 2.0.0, installs: 2; update rc 1, its log:', LOGGED], NEW],
  ['lists that are broken, empty, without installs or missing, --check', ['--check'], { have: '2.0.0', lists: { c: '{', d: '', e: { plugins: {} }, f: null } }, 1,
    [...NEAR, 'this-mac: FAIL .claude-c: cannot read installed_plugins.json', 'this-mac: FAIL .claude-d: cannot read installed_plugins.json',
      'this-mac: PASS .claude-e: no plugin, installs: 0', 'this-mac: FAIL .claude-f: cannot read installed_plugins.json'], NEW],
  ['a profile without a marketplace list', ['--check'], { have: '2.0.0', noMarket: '.claude-b' }, 0, NEAR, NEW],
  ['no answer from GitHub', ['far'], { ghFail: 'api' }, 1, ['ERROR: cannot read marketplace.json on GitHub main; nothing was changed'], OLD],
  ['an unknown option', ['--dry-run', 'far'], {}, 2, ["Unknown argument '--dry-run'. Use --check, --help or ssh hosts"], OLD],
];

for (const [name, args, { have = '1.0.0', fail = 'no such call', ghFail = 'no such call', lists = {}, noMarket }, rc, said, versions] of CASES) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'update-everywhere-')));
  try {
    const put = (file, data) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), typeof data === 'string' ? data : JSON.stringify(data)); };
    const stub = (file) => { put(file, `#!/bin/sh\n${STUBS[file.split('/').pop()]}\n`); chmodSync(join(root, file), 0o755); };
    put('market/.claude-plugin/marketplace.json', { plugins: [{ name: 'brewcode', version: '2.0.0' }] });
    ['bin/gh', 'bin/ssh', 'near/.local/bin/claude', 'far/.local/bin/claude'].forEach(stub);
    for (const dir of ['tmp', 'sys', 'empty/.claude', 'near/p', 'far/p']) mkdirSync(join(root, dir), { recursive: true });
    symlinkSync(JQ, join(root, 'sys/jq'));
    const list = (home, profile) => `${home}/${profile}/plugins/installed_plugins.json`;
    const market = (home, profile) => put(`${home}/${profile}/plugins/known_marketplaces.json`, { 'claude-brewcode': { installLocation: join(root, 'market') } });
    for (const [home, profiles] of Object.entries(OLD)) for (const [profile, installs] of Object.entries(profiles)) {
      const rows = [{ scope: 'user', version: have }, { scope: 'project', version: have, projectPath: join(root, home, 'p') }].slice(0, installs.split(' ').length);
      put(list(home, profile), { plugins: { 'brewcode@claude-brewcode': rows, 'other@elsewhere': [{ scope: 'user', version: '0.1.0' }] } });
      if (profile !== noMarket) market(home, profile);
    }
    for (const [suffix, data] of Object.entries(lists)) {
      market('near', `.claude-${suffix}`);
      if (data !== null) put(list('near', `.claude-${suffix}`), data);
    }
    put(list('near', '.claude-other'), { plugins: { 'other@elsewhere': [{ scope: 'user', version: '0.1.0' }] } });

    const run = spawnSync('/bin/bash', [SCRIPT, ...args], { cwd: root, encoding: 'utf8', env: { ROOT: root, HOME: join(root, 'near'), TMPDIR: join(root, 'tmp'),
      CLAUDE_CONFIG_DIR: join(root, 'near/.claude-b'), PATH: `${root}/bin:${root}/sys:/usr/bin:/bin:/usr/sbin:/sbin`, FAIL: fail, GH_FAIL: ghFail } });
    const read = (home, profile) => JSON.parse(readFileSync(join(root, list(home, profile)), 'utf8')).plugins['brewcode@claude-brewcode'].map((row) => row.version).join(' ');
    const after = Object.fromEntries(Object.entries(OLD).map(([home, profiles]) => [home, Object.fromEntries(Object.keys(profiles).map((profile) => [profile, read(home, profile)]))]));
    assert.deepEqual({
      rc: run.status, said: (run.stdout + run.stderr).replaceAll(root, '~').split('\n').filter((line) => /^(\S+: (PASS|FAIL| +stub failure)|ERROR|Unknown)/.test(line)),
      versions: after, left: readdirSync(join(root, 'tmp')),
    }, { rc, said, versions, left: [] }, `GIVEN ${name} WHEN update-everywhere.sh runs THEN rc, verdicts and versions are exact and no temp folder stays\n${run.stdout}${run.stderr}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
console.log(`suite-update-everywhere: ${CASES.length} cases passed`);
