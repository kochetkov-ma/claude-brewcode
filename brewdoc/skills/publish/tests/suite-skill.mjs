#!/usr/bin/env node
// `scripts/brewpage-lib.sh` as a library: where the owner history lives, who can read it, what Git sees, which values pass as data.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { PARALLEL, exec, folder, lib, workspace, writeTree } from './harness.mjs';

const PRIVATE_NAMES = ['.claude/brewpage-history.md', '.claude/brewpage-recovery.json', 'brewpage-reconciliation.json'];
const lines = path => existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : null;
/** Calls one library function per row in a single shell; each result is [rc, output]. */
async function calls(call, rows, env = {}) {
  const width = rows[0].length;
  const result = await exec('bash', ['-c', `. "$LIB"; while [ $# -gt 0 ]; do out=$(${call} 2>&1); printf '%s|%s\\n' "$?" "$out"; shift ${width}; done`, 'bash', ...rows.flat()],
    { cwd: env.cwd ?? folder('calls'), env: { ...process.env, LIB: lib, ...env } });
  return result.stdout.trimEnd().split('\n').map(line => [Number(line.slice(0, line.indexOf('|'))), line.slice(line.indexOf('|') + 1)]);
}

describe('library contract', PARALLEL, () => {
  test('GIVEN a nested cwd WHEN the project root is resolved THEN one history file serves the whole project', async () => {
    const base = folder('roots');
    const [explicit, repo, marked] = ['explicit', 'repo', 'marked'].map(name => join(base, name));
    for (const dir of [explicit, join(repo, 'packages/web'), join(marked, '.claude'), join(marked, 'a/b')]) mkdirSync(dir, { recursive: true });
    spawnSync('git', ['init', '-q', repo]);
    const historyOf = async (cwd, env) => (await exec('bash', ['-c', '. "$LIB"; printf %s "$HISTORY_FILE"'], { cwd, env: { ...process.env, LIB: lib, CLAUDE_PROJECT_DIR: undefined, GIT_CEILING_DIRECTORIES: base, ...env } })).stdout;
    assert.deepEqual([await historyOf(base, { CLAUDE_PROJECT_DIR: explicit }), await historyOf(join(repo, 'packages/web')), await historyOf(join(marked, 'a/b'))],
      [explicit, repo, marked].map(root => join(root, '.claude/brewpage-history.md')), 'CLAUDE_PROJECT_DIR, then the Git toplevel, then the upward .claude walk');
  });

  // [project state, Git repo?, .gitignore before, extra ignore source, .gitignore after]
  for (const [name, git, before, exclude, after] of [
    ['a fresh repository', true, null, null, PRIVATE_NAMES],
    ['a repository that ignores them in .gitignore and info/exclude', true, ['.claude/'], '.git/info/exclude', ['.claude/']],
    ['a repository covered by the user\'s global ignore', true, null, '../home/git/ignore', null],
    ['a plain folder', false, null, null, null],
    ['a plain folder with its own .gitignore', false, ['dist/'], null, ['dist/', ...PRIVATE_NAMES]],
  ]) test(`GIVEN ${name} WHEN history is initialized twice THEN it is 0600 and only missing ignore lines are added`, async () => {
    const w = workspace();
    if (git) spawnSync('git', ['init', '-q', w.project]);
    if (before) writeFileSync(join(w.project, '.gitignore'), before.join('\n') + '\n');
    if (exclude) writeTree(w.project, { [exclude]: '.claude/\nbrewpage-reconciliation.json\n' });
    const result = await w.shell('. "$LIB"; bp_history_init && bp_history_init && printf %s "$HISTORY_FILE"');
    const status = spawnSync('git', ['-C', w.project, 'status', '--porcelain', '-uall'], { encoding: 'utf8', env: w.env }).stdout;
    assert.deepEqual([result.status, result.stdout, statSync(w.history).mode & 0o777, lines(join(w.project, '.gitignore')), status, existsSync(join(w.project, '.claude/tmp'))],
      [0, w.history, 0o600, after, git && after ? '?? .gitignore\n' : '', false], 'the key file is private and never committable: ' + result.stderr);
  });

  test('GIVEN old, current and update rows WHEN appended THEN each keeps its exact shape and an update claims no new expiry', async () => {
    const w = workspace();
    const url = 'https://fixture123.brewpage.app/', api = 'https://brewpage.app/api/html/public/Fixture123', identity = '{"id":"Fixture123","deliveryMode":"subdomain"}';
    const result = await w.shell('. "$LIB"; bp_history_init && bp_history_append "$URL" tok-old 15 html && bp_history_append "$URL" tok-new 15 html "$API" "$IDENTITY" && bp_history_append "$URL" tok-new "" html "$API" "$IDENTITY"',
      { URL: url, API: api, IDENTITY: identity });
    const link = `[${url}](${url})`;
    const text = lines(w.history);
    assert.deepEqual([result.status, text.filter(line => line.includes(url)).map(line => line.replace(/^\| [0-9-]{10} [0-9:]{5} \|/, '| DATE |')), text.some(line => line.includes('X-Owner-Token:'))], [0, [
      `| DATE | ${link} | \`tok-old\` | 15d | html |`, `| DATE | ${link} | \`tok-new\` | 15d | html | ${api} | \`${identity}\` |`, `| DATE | ${link} | \`tok-new\` | — | html | ${api} | \`${identity}\` |`,
    ], false], 'five- and seven-column rows stay readable, the header recommends no key on a command line');
  });

  test('GIVEN any TMPDIR spelling WHEN a run dir is allocated THEN it sits directly under it', async () => {
    const w = workspace();
    const allocate = async tmp => (await w.shell('. "$LIB"; run=$(bp_prepare) && printf %s "$run" && bp_run_dir "${run##*/}" && bp_cleanup', { TMPDIR: tmp })).stdout.replace(/[A-Za-z0-9]{6}$/, 'XXXXXX');
    assert.deepEqual([await allocate(w.tmp), await allocate(w.tmp + '/'), (await w.shell('. "$LIB"; printf %s "$BP_TMPDIR"', { TMPDIR: undefined })).stdout, w.runs()],
      [join(w.tmp, 'brewpage.XXXXXX'), join(w.tmp, 'brewpage.XXXXXX'), '/tmp', []], 'no double slash, /tmp as fallback, removed by its own cleanup');
  });

  test('GIVEN namespace, ttl and entry values WHEN validated as data THEN only server-compatible ones pass, in any locale', async () => {
    const ns = 'FAILED: namespace must be 1-32 chars of a-z0-9-', long = 'FAILED: namespace must be 1-32 chars', days = 'FAILED: ttl must be a positive integer', entry = 'FAILED: entry must be a plain relative file name';
    const rows = [
      [['mysite', '15', ''], ''], [['my-site-2026', '1', 'index.html'], ''], [['abc', '365', 'Sub/Page.html'], ''], [['a', '15', ''], ''], [['-notes-', '15', ''], ''], [['a'.repeat(32), '15', ''], ''],
      [['a'.repeat(33), '15', ''], long], [['', '15', ''], ns], [['My', '15', ''], ns], [['xÄ', '15', ''], ns], [['é', '15', ''], ns], [['my site', '15', ''], ns], [['my$(id -un)', '15', ''], ns], [['my;rm -rf /', '15', ''], ns],
      [['mysite', '15x', ''], days], [['mysite', '', ''], days], [['mysite', '-3', ''], days], [['mysite', '0', ''], 'FAILED: ttl must be >= 1'],
      [['mysite', '15', '../../etc/passwd'], entry], [['mysite', '15', 'a b.html'], entry], [['mysite', '15', '$(id -un).html'], entry], [['mysite', '15', 'é.html'], entry],
    ];
    // bash 3.2 in en_US.UTF-8 lets [a-z] match A-Z and accents.
    const utf8 = { LANG: 'en_US.UTF-8', LC_ALL: undefined, LC_COLLATE: undefined, LC_CTYPE: undefined };
    const expected = rows.map(([, message]) => [message ? 1 : 0, message]);
    assert.deepEqual([await calls('bp_validate "$1" "$2" "$3"', rows.map(([row]) => row)), await calls('bp_validate "$1" "$2" "$3"', rows.map(([row]) => row), utf8),
      await calls('bp_run_dir "$1"', [['brewpage.é12345'], ['../brewpage.abcdef']], utf8)], [expected, expected, Array(2).fill([1, 'FAILED: invalid publish run id'])], 'exact message per refused value');
  });

  test('GIVEN password file slots WHEN checked THEN only an absolute regular file with a header-safe password passes', async () => {
    const cwd = folder('passwords');
    writeTree(cwd, { 'good.txt': 'fixture-pass\n', 'short.txt': 'abc\n', 'ctrl.txt': 'pass\tword\n' });
    symlinkSync(join(cwd, 'good.txt'), join(cwd, 'link.txt'));
    const absolute = 'FAILED: password file must be an absolute path', regular = 'FAILED: password source must be a non-symlink regular file', invalid = 'FAILED: password must have at least 4 characters and no control characters';
    const rows = [[join(cwd, 'good.txt'), ''], ['good.txt', absolute], ['./good.txt', absolute], ['', absolute], [join(cwd, 'missing.txt'), regular], [join(cwd, 'link.txt'), regular], [cwd, regular],
      [join(cwd, 'short.txt'), invalid], [join(cwd, 'ctrl.txt'), invalid]];
    assert.deepEqual(await calls('bp_password_check "$1"', rows.map(([file]) => [file]), { cwd }), rows.map(([, message]) => [message ? 1 : 0, message]), 'symlinks, relative paths and header injection are refused');
  });

  test('GIVEN verifier results WHEN the archive gate decides THEN flagged bytes wait for their digest and clean ones yield the entry', async () => {
    const w = workspace();
    const zip = w.at('gate.zip'); writeFileSync(zip, 'fixture');
    const digest = createHash('sha256').update('fixture').digest('hex');
    const gate = env => w.shell('. "$LIB"; bp_archive_gate "$RC" "ENTRY: index.html" "$ZIP"; rc=$?; printf "%s\\n" "${ENTRY:-none}"; exit "$rc"', { ZIP: zip, BREWPAGE_CONFIRMED: '0', BREWPAGE_REVIEW_SHA256: '', ...env });
    const results = [await gate({ RC: '2' }), await gate({ RC: '2', BREWPAGE_CONFIRMED: '1', BREWPAGE_REVIEW_SHA256: digest }), await gate({ RC: '0' }), await gate({ RC: '1' })];
    assert.deepEqual([results.map(r => [r.status, r.stdout]), existsSync(zip)], [[
      [2, `REVIEW_SHA256: ${digest}\nCONFIRM: review this manifest, then re-run with --confirmed --review-sha256 ${digest}\nnone\n`], [0, 'index.html\n'], [0, 'index.html\n'],
      [1, 'FAILED: archive not verified (publish.mjs exit 1) — nothing was uploaded\nnone\n'],
    ], false], 'a failed check also removes the archive');
  });
});
