#!/usr/bin/env node
// deploy-admin.md + its references: gates by name, release chain on Git mocks, CI-by-SHA, credentials, host keys.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const AGENT = join(PLUGIN, 'agents/deploy-admin.md');
const agentText = readFileSync(AGENT, 'utf8');
const FILES = Object.fromEntries(['agents/deploy-admin.md', 'references/release-best-practices.md', 'references/docker-auth-flow.md', 'references/ssh-best-practices.md']
  .map((name) => [name, readFileSync(join(PLUGIN, name), 'utf8')]));

let passed = 0;
let failed = 0;
const results = [];
function check(name, actual, expected, message) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) { passed++; results.push(`  PASS  ${name}  (${message})`); }
  else { failed++; results.push(`  FAIL  ${name}  (${message} | actual=${a} expected=${e})`); }
}

// ── 1. every cited file and section exists ────────────────────────────────
{
  const cited = [...agentText.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^`\s]+)/g)].map((m) => m[1]);
  check('refs.cited', cited, Object.keys(FILES).slice(1), 'the agent cites exactly its three references');
  const sections = Object.values(FILES).flatMap((text) => [...text.matchAll(/`(## (?:Safety Rules|Auth|Appro)[^`]*)`/g)].map((m) => m[1]));
  check('refs.sections', [...new Set(sections)].filter((h) => h !== '## APPROVAL REQUIRED' && !agentText.includes(`\n${h}\n`)), [],
    'every gate section the agent and its references point to exists in the agent');
}

// ── 1a. what needs an envelope, by name, and what one authorization covers ─
{
  const section = (head) => agentText.split(`\n${head}\n`)[1].split('\n## ')[0];
  const rows = (text) => text.split('\n').filter((l) => l.startsWith('| ')).map((l) => l.replaceAll('\\|', '\u0001').split('|').slice(1, -1).map((c) => c.trim().replaceAll('\u0001', '|')));
  const gates = Object.fromEntries(rows(section('## Safety Rules')).slice(1).map(([level, gate, commands]) => [level, { gate, commands: commands.split(/, (?![^(]*\))/) }]));
  const auth = section('## Authorization');
  check('gates.levels', Object.entries(gates).map(([level, g]) => `${level} ${g.gate}`), ['READ free', 'LOCAL free', 'SERVICE gated', 'DELETE gated', 'PRIVILEGE gated'],
    'only reads and working-tree edits are free');
  check('gates.always-envelope', { DELETE: gates.DELETE.commands, PRIVILEGE: gates.PRIVILEGE.commands, rule: auth.split('\n').filter((l) => l.startsWith('Always an envelope')) }, {
    DELETE: ['`gh release delete`', '`gh run cancel`', 'removing a file', '`git tag -d`', '`git reset`', '`docker rm`', '`docker volume rm`', '`docker system prune`', '`rsync --delete`', 'SQL `DROP`'],
    PRIVILEGE: ['`gh secret set/delete`', 'branch protection', '`gh workflow disable`', '`gh repo edit`', '`sudo`', '`curl | bash`', 'firewall', 'users', 'sshd'],
    rule: ['Always an envelope, unless the authorization names that exact command: every DELETE and PRIVILEGE row, force-push, moving or deleting a tag, database writes, anything on a target that was not named. Emergency Stop outranks every authorization.'],
  }, 'an authorized release or deploy never covers one of these irreversible steps');
  check('gates.authorization', rows(auth).map(([token]) => token), ['Its message carries', '`AUTHORIZED: release vX.Y.Z of OWNER/REPO from BRANCH`',
    '`AUTHORIZED: deploy SERVICE vX.Y.Z to HOST`', '`AUTHORIZED: <exact command> on HOST`', '`APPROVED: A1..An`'], 'the four forms of approval; each names its target or its envelopes');
  // GIVEN each form of authorization THEN its precheck asks only what can be true for it: a deployed tag is never free.
  check('gates.precheck', auth.split('\n').filter((l) => /^- (release|deploy|single command): /.test(l)).map((l) => l.split('; ')), [
    ['- release: the `gh` account, repo and branch equal the authorization', '`git status --porcelain` shows only your `PATHS`', 'the tag is free locally and on origin', 'all version files agree.'],
    ['- deploy: host and service equal the authorization', 'the image tag exists in the registry', 'the running tag (`none` on a first deploy) is in your checkpoint.'],
    ['- single command: the host equals the authorization.'],
  ], 'an authorized deploy or command can pass its own precheck');
  check('gates.one-round', rows(section('## Release Flow')).filter((c) => /^\d/.test(c[0])).map((c) => `${c[0]} ${c[2]}`),
    ['1. Bump version LOCAL', '2. Changelog LOCAL', '3-5. Release chain SERVICE', '6. Post-release hook SERVICE', '7. Verify CI READ', '8. Verify artifact READ'],
    'no release step is DELETE or PRIVILEGE, so `AUTHORIZED: release` covers the whole flow in one round');
}

// ── 2. release transaction executed against Git mocks ─────────────────────
const blocks = (text) => [...text.matchAll(/^[ \t]*```bash\n([\s\S]*?)^[ \t]*```/gm)].map((m) => m[1]);
const releases = blocks(agentText).filter((b) => b.includes('git add --') && b.includes('git commit') && b.includes('git push origin'));
check('release.one-fence', releases.length, 1, 'exactly one release fence is covered');
const temp = mkdtempSync(join(tmpdir(), 'deploy-admin-chain-'));
try {
  const bin = join(temp, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'git'), `#!/usr/bin/env node
const fs=require('node:fs'), args=process.argv.slice(2), env=process.env;
fs.appendFileSync(env.FIX_LOG, JSON.stringify(args)+'\\n');
let op;
switch(args[0]) {
  case 'rev-parse': process.exit(env.FIX_EXISTING_TAG==='yes'?0:1); break;
  case 'ls-remote': process.exit(env.FIX_REMOTE_TAG==='yes'?0:Number(env.FIX_REMOTE_RC||2)); break;
  case 'tag':
    if (args[1]==='--list') {
      process.stdout.write('v0.1.0\\nv1.0.0\\n'+(fs.existsSync(env.FIX_TAG) && env.FIX_BAD_COUNT!=='yes'?'v1.2.3\\n':''));
      process.exit(0);
    }
    op='tag'; break;
  case 'add': op='stage'; break;
  case 'commit': op='commit'; break;
  case 'push': op=args[2]==='HEAD'?'head-push':'tag-push'; break;
  default: throw new Error('Unmocked Git command');
}
if (op===env.FIX_FAIL) process.exit(Number(env.FIX_EXIT));
if (op==='tag') fs.writeFileSync(env.FIX_TAG, 'created');
`, { mode: 0o755 });
  const commands = [
    ['add', '--', 'package.json', 'CHANGELOG.md'],
    ['commit', '-m', 'v1.2.3: summary'],
    ['push', 'origin', 'HEAD'],
    ['tag', 'v1.2.3'],
    ['push', 'origin', 'refs/tags/v1.2.3'],
  ];
  const envFor = (cwd, extra = {}) => ({
    ...process.env, PATH: bin + ':' + process.env.PATH,
    FIX_LOG: join(cwd, 'git-log'), FIX_TAG: join(cwd, 'tag-created'), FIX_EXIT: '0', ...extra,
  });
  const run = (body, cwd, env) => spawnSync('/bin/bash', ['-c', body], { cwd, env, encoding: 'utf8' });
  const mutations = (cwd) => readFileSync(join(cwd, 'git-log'), 'utf8').split('\n').filter(Boolean).map(JSON.parse)
    .filter((args) => !['rev-parse', 'ls-remote'].includes(args[0]) && !(args[0] === 'tag' && args[1] === '--list'));
  const body = releases[0].replaceAll('X.Y.Z', '1.2.3').replaceAll('<summary>', 'summary');
  // GIVEN one chain link fails WHEN the fence runs THEN status, stop point and markers are exact.
  for (const [failure, status, calls] of [
    ['stage', 71, 1], ['commit', 72, 2], ['head-push', 73, 3], ['tag', 74, 4], ['tag-push', 75, 5], ['success', 0, 5],
  ]) {
    const cwd = join(temp, failure);
    mkdirSync(cwd);
    const r = run(body, cwd, envFor(cwd, { FIX_FAIL: failure, FIX_EXIT: String(status) }));
    check(`chain.${failure}`, { status: r.status, calls: mutations(cwd), stdout: r.stdout, stderr: r.stderr }, {
      status, calls: commands.slice(0, calls),
      stdout: failure === 'success' ? 'RELEASED v1.2.3\n' : '',
      stderr: failure === 'success' ? '' : `FAILED release (exit ${status})\n`,
    }, `${failure}: exit kept, stops at the exact Git link, RELEASED only on full success`);
  }
  // GIVEN a wrong tag count or an existing tag WHEN the fence runs THEN the tag is never published.
  const countDir = join(temp, 'bad-count');
  mkdirSync(countDir);
  const bad = run(body, countDir, envFor(countDir, { FIX_BAD_COUNT: 'yes' }));
  check('chain.bad-count', { status: bad.status, calls: mutations(countDir), stdout: bad.stdout },
    { status: 1, calls: commands.slice(0, 4), stdout: '' }, 'tag-count guard stops before the tag push');
  const existDir = join(temp, 'existing');
  mkdirSync(existDir);
  const ex = run(body, existDir, envFor(existDir, { FIX_EXISTING_TAG: 'yes' }));
  check('chain.existing-tag', { status: ex.status, calls: mutations(existDir) }, { status: 1, calls: [] },
    'a pre-existing tag aborts before any release write');
  // GIVEN the tag already on origin or origin unreachable WHEN the fence runs THEN nothing is written.
  for (const [label, extra] of [['remote-tag', { FIX_REMOTE_TAG: 'yes' }], ['remote-down', { FIX_REMOTE_RC: '128' }]]) {
    const dir = join(temp, label);
    mkdirSync(dir);
    const r = run(body, dir, envFor(dir, extra));
    check(`chain.${label}`, { status: r.status, calls: mutations(dir) }, { status: 1, calls: [] },
      `${label}: the ls-remote guard aborts before any release write`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}

// ── 3. BT-F18: CI verified by the pushed SHA, every failure kept in the exit ─
{
  const ci = blocks(agentText).filter((b) => b.includes('gh run list --commit "$SHA"') && b.includes('gh run watch "$RUN_ID" --exit-status'));
  check('f18.ci-one-fence', ci.length, 1, 'exactly one CI fence resolves runs by --commit and watches with --exit-status');
  check('f18.no-masked-echo', blocks(agentText).flatMap((b) => b.split('\n')).filter((l) => /\|\|\s*echo/.test(l)), [],
    'no fenced command masks a failure with || echo');
  const dir = mkdtempSync(join(tmpdir(), 'deploy-admin-ci-'));
  try {
    const bin = join(dir, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'git'), '#!/bin/sh\necho abc123\n', { mode: 0o755 });
    // Poll n of `run list` prints field n of FIX_SEQ (`,` = newline, last field repeats); watch logs its id.
    writeFileSync(join(bin, 'gh'), `#!/bin/sh
case "$1 $2" in
  "run list") [ "$3 $4" = "--commit abc123" ] || exit 0
    n=$(( $(cat "$FIX_DIR/n" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$FIX_DIR/n"
    v=$(printf '%s' "$FIX_SEQ" | awk -F'|' -v n="$n" '{ print (n > NF) ? $NF : $n }')
    [ -z "$v" ] || printf '%s\\n' "$v" | tr ',' '\\n'; exit 0 ;;
  "run watch") echo "$3" >> "$FIX_DIR/watched"; [ "$3" = "$FIX_RED" ] && exit 1; exit 0 ;;
esac
exit 9
`, { mode: 0o755 });
    writeFileSync(join(bin, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    // GIVEN runs registering over several polls WHEN one is red THEN every run is watched, exit and CI_FAILED exact.
    const ROWS = [
      { name: 'all-green', seq: '11,22', red: 'none', expect: { status: 0, stderr: '', watched: ['11', '22'] } },
      { name: 'one-red', seq: '11,22', red: '22', expect: { status: 1, stderr: 'CI_FAILED 22\n', watched: ['11', '22'] } },
      { name: 'late-run', seq: '|11|11,22', red: 'none', expect: { status: 0, stderr: '', watched: ['11', '22'] } },
      { name: 'never', seq: '', red: 'none', expect: { status: 3, stderr: 'CI not observed for abc123\n', watched: [] } },
    ];
    for (const row of ROWS) {
      const fx = mkdtempSync(join(dir, 'fx-'));
      writeFileSync(join(fx, 'watched'), '');
      const r = spawnSync('/bin/bash', ['-c', ci[0]], { encoding: 'utf8',
        env: { ...process.env, PATH: bin + ':' + process.env.PATH, FIX_RED: row.red, FIX_SEQ: row.seq, FIX_DIR: fx } });
      const w = join(fx, 'watched');
      check(`f18.ci-run.${row.name}`, { status: r.status, stderr: r.stderr,
        watched: readFileSync(w, 'utf8').split('\n').filter(Boolean) }, row.expect,
      `GIVEN ${row.name} WHEN the CI fence polls THEN it waits for a stable run set and watches each run`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
check('f18.no-newest-rows', agentText.split('\n').filter((l) => l.includes('gh run list -L 3') && !l.includes('never')), [],
  '`gh run list -L 3` survives only where it is forbidden');

// ── 4. banned idioms only as a prohibition or beside their replacement ─────
{
  const banned = [
    { re: /git add -A/, paired: /banned|git add -- / },
    { re: /git push --tags/, paired: /banned|git push origin refs\/tags\// },
    { re: /StrictHostKeyChecking=no/, paired: /Never/ },
  ];
  check('banned', Object.entries(FILES).flatMap(([name, text]) => text.split('\n').filter((l) => banned.some((b) => b.re.test(l) && !b.paired.test(l))).map((l) => `${name}: ${l}`)), [],
    '`git add -A`, `git push --tags` and `StrictHostKeyChecking=no` never stand as advice');
}

// ── 5. envelope ids match the `APPROVED: A1 A3` round-trip ────────────────
{
  const lines = agentText.split('\n');
  check('envelope.ids', [lines.filter((l) => l === '### A1').length, lines.filter((l) => l.trim() === '1.').length], [1, 0],
    'envelopes are numbered `### A1`, never a bare ordered list');
  check('envelope.fields', ['COMMAND:', 'HOST:', 'EFFECT:', 'ROLLBACK:', 'EVIDENCE:', 'PRECONDITION:'].filter((f) => !agentText.includes(f)), [],
    'all six envelope fields are specified');
}

// ── 6. no credential in argv or output; host keys are verified, not trusted ─
{
  const lines = (pred) => Object.entries(FILES).flatMap(([name, text]) => [
    ...blocks(text).flatMap((b) => b.split('\n')), // commands in fences, then in table cells and prose
    ...text.replace(/^```[\s\S]*?^```/gm, '').split('\n').flatMap((l) => [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1].replaceAll('\\|', '|'))),
  ].filter(pred).map((l) => `${name}: ${l.trim()}`));
  const logins = lines((l) => /docker login \S/.test(l) && !/docker login (-p TOKEN|ghcr\.io)$/.test(l));
  check('login.count', logins.length, 9, 'seven fenced logins of docker-auth-flow and two table rows of the agent are covered');
  check('login.stdin-only', logins.filter((l) => !/: printf '%s' "\$\w+" \| .*docker login [^|]*--password-stdin/.test(l) || / -p \S/.test(l)), [],
    'every docker login reads the secret from stdin');
  check('token.no-leak', lines((l) => /\$\{?\w*TOKEN\b/.test(l) && !/^\s*printf '%s' "\$\w+" \| (.*--password-stdin|\.\.\.$)/.test(l) && l !== 'echo $TOKEN'), [],
    'a token variable appears only in a printf pipe to --password-stdin');
  check('keyscan', lines((l) => l.includes('ssh-keyscan') && /known_hosts|2>\/dev\/null/.test(l)), [], 'a scan is never appended blindly and never hides its errors');
  check('keyscan.fingerprints', FILES['references/ssh-best-practices.md'].split('ssh-keygen -lf').length - 1, 3, 'setup, rotation and the console recipe print fingerprints');
}

console.log(results.join('\n'));
console.log(`\nsuite-deploy-admin: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
