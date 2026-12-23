#!/usr/bin/env node
// Shipped REST commands on a fake curl: credentials only in private header files, run dirs isolated and removed, exact receipts.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { LIMIT_ARGS, PARALLEL, RUN, STATUS_ARGS, TEXT, TOKEN, UA, executable, exec, fill, folder, lib, publishSlots, receipt, workspace } from './harness.mjs';

const password = 'fixture-$(id)-пароль';
const unsafeDir = 'FAILED: publish run directory must be owned, private and non-symlink\n';
const payloadArgs = url => ['-q', '-s', '-A', UA, '-X', 'POST', url, ...LIMIT_ARGS, '-H', 'Content-Type: application/json', '-d'];
const text = (content, extra) => fill(TEXT, publishSlots({ content, ...extra }));
const staged = (run_id, password_file = '', extra = {}) => fill(RUN, publishSlots({ password_file, run_id, ...extra }));
const stage = (run_id, chunk) => fill('stage --run', { run_id, chunk });
const runId = result => result.stdout.split('\n')[0].replace('RUN: ', '');

describe('publish isolation', PARALLEL, () => {
  test('GIVEN hostile text WHEN the shipped command publishes THEN nothing executes and the owner key lands only in the private history', async () => {
    const w = workspace();
    // GIVEN shell syntax in the text, a stale shared password file and a CURL_RESPONSE with an owner key.
    writeFileSync(join(w.tmp, 'brewpage-password.txt'), 'stale-password');
    const hostile = "Fixture it's $(touch injected) `id`; && | markdown";
    const result = await w.command(text(hostile));
    const history = readFileSync(w.history, 'utf8');
    assert.deepEqual({ out: [result.status, result.stdout, result.stderr], calls: w.calls(), runs: w.runs(), injected: existsSync(join(w.project, 'injected')),
      claudeTmp: existsSync(join(w.project, '.claude/tmp')), history: [history.split('`' + TOKEN + '`').length - 1, statSync(w.history).mode & 0o777] }, {
      out: [0, 'OK https://brewpage.app/my/Fixture123\nOWNER TOKEN SAVED\n', ''],
      calls: [{ args: [...payloadArgs('https://brewpage.app/api/html?ns=my&ttl=15&format=markdown'), '@' + w.tmp + '/brewpage.RUN/payload.json', ...STATUS_ARGS],
        headers: [], payload: JSON.stringify({ content: hostile }, null, 2) + '\n', upload: null }],
      runs: ['brewpage-password.txt'], injected: false, claudeTmp: false, history: [1, 0o600],
    }, 'text arrives verbatim, no implicit password, one private history row, run dir removed');
  });

  test('GIVEN a password file and a saved owner WHEN publishing THEN both reach curl through 0600 header files and never through argv or output', async () => {
    const w = workspace();
    const source = w.at('source-password.txt'); writeFileSync(source, password + '\n', { mode: 0o600 });
    await w.command(text('first'));
    const result = await w.command(text('second', { password_file: source, delivery_mode: 'subdomain' }));
    const call = w.calls()[1];
    const copy = await w.shell('. "$LIB"; umask 022; run=$(bp_prepare); printf "%s\\n" "$SOURCE" > "$run/brewpage-password-source.txt"; bp_begin mysite 15 "" "${run##*/}" file && ls -l "$run/page-password-copy.txt" | cut -c1-10', { SOURCE: source });
    assert.deepEqual({ out: [result.status, result.stdout, result.stderr], headers: call.headers, flags: call.args.filter((arg, i) => call.args[i - 1] === '-H'),
      exposed: [password, TOKEN].some(secret => call.args.join('\n').includes(secret)), source: readFileSync(source, 'utf8'), copy: copy.stdout, runs: w.runs() }, {
      out: [0, 'OK https://brewpage.app/my/Fixture123\nOWNER TOKEN REUSED\n', ''],
      headers: [['X-Password: ' + password + '\n', 0o600], ['X-Owner-Token: ' + TOKEN + '\n', 0o600]],
      flags: [`@${w.tmp}/brewpage.RUN/password-header.txt`, `@${w.tmp}/brewpage.RUN/owner-token.txt`, 'X-Delivery-Mode: subdomain', 'Content-Type: application/json'],
      exposed: false, source: password + '\n', copy: '-rw-------\n', runs: [],
    }, 'header files are private at the moment curl reads them and go with the run');
  });

  test('GIVEN text staged in chunks WHEN publish names bad flags or password files THEN the run survives and the retry publishes it', async () => {
    const w = workspace();
    writeFileSync(w.at('short.txt'), 'abc\n'); writeFileSync(w.at('good.txt'), password + '\n');
    writeFileSync(join(w.project, 'relative.txt'), 'fixture-relative\n');
    const id = runId(await w.command(stage('', 'part one')));
    const second = await w.command(stage(id, "part two's"));
    const kept = [id, id + '/brewpage-content.md'];
    const refused = [
      [staged(id, '', { ns: 'Bad NS' }), 'FAILED: namespace must be 1-32 chars of a-z0-9-\n'],
      [staged(id, 'relative.txt'), 'FAILED: password file must be an absolute path\n'],
      [staged(id, w.at('missing.txt')), 'FAILED: password source must be a non-symlink regular file\n'],
      [staged(id, w.at('short.txt')), 'FAILED: password must have at least 4 characters and no control characters\n'],
    ];
    const outcomes = [];
    for (const [command] of refused) { const r = await w.command(command); outcomes.push([r.status, r.stdout, w.runs(), w.calls().length]); }
    assert.deepEqual([second.stdout, outcomes], [`RUN: ${id}\nBYTES: 19\n`, refused.map(([, message]) => [1, message, kept, 0])],
      'every refusal leaves the staged text in place and sends nothing');
    // WHEN the corrected command runs with an empty ttl slot THEN the 15-day default and the joined chunks go out once.
    const retry = await w.command(staged(id, w.at('good.txt'), { days: '' }));
    const [call] = w.calls();
    assert.deepEqual([retry.status, call.args[6], JSON.parse(call.payload), call.headers, w.runs()],
      [0, 'https://brewpage.app/api/html?ns=my&ttl=15&format=markdown', { content: "part one\npart two's" }, [['X-Password: ' + password + '\n', 0o600]], []],
      'chunks rejoin with one newline and the run is removed after success');
  });

  test('GIVEN several live runs WHEN one is cleaned, fails or is no longer private THEN the others stay byte-identical', async () => {
    const w = workspace();
    const [dropped, other, open] = [runId(await w.command(stage('', 'drop me'))), runId(await w.command(stage('', 'other owner'))), runId(await w.command(stage('', 'kept')))];
    const cleaned = await w.command(fill('cleanup --run', { run_id: dropped }));
    // bp_begin arms the run's own cleanup: a missing password source fails it.
    const failed = await w.shell('. "$LIB"; run=$(bp_prepare); stat=$(ls -ld "$run"); printf "%s\\n" "${stat%%"${stat#??????????}"}"; bp_begin mysite 15 "" "${run##*/}" file || exit 1');
    chmodSync(join(w.tmp, open), 0o755);
    const rejected = [await w.command(staged(open)), await w.command(stage(open, 'more'))];
    assert.deepEqual({ cleaned: [cleaned.status, cleaned.stdout], failed: [failed.status, failed.stdout], rejected: rejected.map(r => [r.status, r.stdout]),
      runs: w.runs(), content: [other, open].map(id => readFileSync(join(w.tmp, id, 'brewpage-content.md'), 'utf8')), calls: w.calls() }, {
      cleaned: [0, `CLEANED: ${dropped}\n`], failed: [1, 'drwx------\nFAILED: password source path file missing or unsafe\n'], rejected: [[1, unsafeDir], [1, unsafeDir]],
      runs: [other, open].flatMap(id => [id, id + '/brewpage-content.md']).sort(), content: ['other owner', 'kept'], calls: [],
    }, 'a run dir is 0700, each call removes only its own, and a rejected existing run is neither discarded, written nor sent');
  });

  test('GIVEN two shells preparing at once WHEN both exit THEN each owned and removed a distinct run dir', async () => {
    const w = workspace();
    const prelude = '. "$LIB"; run=$(bp_prepare); bp_begin mysite 15 "" "${run##*/}" none || exit 1; printf "%s" "$run"';
    const both = await Promise.all([w.shell(prelude), w.shell(prelude)]);
    assert.deepEqual([both.map(r => r.status), new Set(both.map(r => r.stdout)).size, w.runs()], [[0, 0], 2, []], 'concurrent preludes share neither run nor cleanup');
  });

  test('GIVEN mktemp yields a readable-by-others dir WHEN stage or publish allocates THEN it is discarded and nothing uploads', async () => {
    const w = workspace();
    executable(w.at('bin'), 'mktemp', '#!/bin/sh\nd="${2%XXXXXX}LEAKED"; mkdir "$d" && chmod 755 "$d" && printf \'%s\\n\' "$d"\n');
    const results = [await w.command(stage('', 'x')), await w.command(text('x'))];
    assert.deepEqual([results.map(r => [r.status, r.stdout]), w.runs(), w.calls()], [[[1, unsafeDir], [1, unsafeDir]], [], []], 'both fresh dirs are removed');
  });

  // Management link, identity and original expiry exist only in the receipt: losing them loses the page for its owner.
  const FIELDS = ['id', 'namespace', 'type', 'routingCohort', 'deliveryMode', 'modeLocked', 'hostingVersion', 'managementLink', 'manageUrl', 'entryFile', 'createdAt', 'expiresAt'];
  const winners = [
    ['', { link: 'https://fixture123.brewpage.app/', manageUrl: 'https://brewpage.app/manage/html/public/Fixture123#k=fixture-key', routingCohort: 'new-v1', deliveryMode: 'subdomain',
      modeLocked: false, hostingVersion: 1, createdAt: '2026-10-01T12:00:00Z', expiresAt: '2026-10-16T12:00:00Z' }],
    ['subdomain', {}],
    ['path', { routingCohort: 'old', deliveryMode: null, hostingVersion: null }],
  ];
  for (const [mode, extra] of winners) test(`GIVEN delivery mode '${mode}' WHEN the server answers with its own identity THEN the exact link is printed and the full identity kept privately`, async () => {
    const w = workspace();
    const winner = receipt(extra, 'html', 'public');
    const result = await w.command(text('Fixture markdown', { ns: 'public', delivery_mode: mode }), { CURL_RESPONSE: JSON.stringify(winner) });
    const identity = Object.fromEntries(FIELDS.map(key => [key, winner[key] ?? null]));
    const [call] = w.calls();
    assert.deepEqual({ out: [result.status, result.stdout, result.stderr], mode: call.args.filter(arg => arg.startsWith('X-Delivery-Mode:')), payload: JSON.parse(call.payload),
      row: readFileSync(w.history, 'utf8').trimEnd().split('\n').at(-1).replace(/^\| [0-9-]{10} [0-9:]{5} /, '| DATE ') }, {
      out: [0, `OK ${winner.link}\nOWNER TOKEN SAVED\n${winner.expiresAt ? `EXPIRES: ${winner.expiresAt}\n` : ''}`, ''], mode: mode ? ['X-Delivery-Mode: ' + mode] : [], payload: { content: 'Fixture markdown' },
      row: `| DATE | [${winner.link}](${winner.link}) | \`${TOKEN}\` | 15d | html | ${winner.ownerLink} | \`${JSON.stringify(identity)}\` |`,
    }, 'only a requested mode is sent, and link, key, owner API and identity land in one history row');
  });

  const secret = 'error-private-owner';
  const unknown = 'FAILED: outcome unknown; reconcile this write before trying again';
  for (const [name, body, http, status, stdout] of [
    ['a rejection', { status: 400, error: 'Bad Request', message: `Sites allow at most 300 files, not ${secret}.\nRemove some.`, ownerToken: secret }, '400', 1,
      'FAILED: publish rejected (HTTP 400: Sites allow at most 300 files, not [redacted]. Remove some.)\n'],
    ['a timeout', { status: 408, message: 'Upload was interrupted before it finished; please retry.' }, '408', 1, unknown + '\n'],
    ['no receipt', { ownerToken: secret }, '201', 1, unknown + ' (no definitive receipt)\n'],
    ['notices', receipt({ visibilityNotice: `Anyone with ${TOKEN} can open it.`, notices: [{ code: 'a', message: `Tags of ${TOKEN} were cut.` }, { code: 'b', message: 'Second.' }] }), '201', 0,
      'OK https://brewpage.app/my/Fixture123\nOWNER TOKEN SAVED\nVISIBILITY: Anyone with [redacted] can open it.\nNOTICE: Tags of [redacted] were cut.\nNOTICE: Second.\n'],
    ['address, expiry and Page data facts', receipt({ expiresAt: '2026-10-16T12:00:00Z', deliveryNotice: `Sites of ${TOKEN} get their own subdomain.`, stateApplied: false }), '201', 0,
      'OK https://brewpage.app/my/Fixture123\nOWNER TOKEN SAVED\nEXPIRES: 2026-10-16T12:00:00Z\nDELIVERY: Sites of [redacted] get their own subdomain.\nPAGE DATA APPLIED: false\n'],
    ['the owner\'s existing page', receipt({ result: { action: 'merged', extras: { isOwner: true } } }), '200', 0,
      'OK https://brewpage.app/my/Fixture123\nOWNER TOKEN SAVED\nNOTICE: BrewPage returned an existing publication; its address and expiry stay\n'],
    ['somebody else\'s existing page', receipt({ result: { action: 'merged', extras: { isOwner: false } } }), '200', 0,
      'OK https://brewpage.app/my/Fixture123\nNOTICE: existing publication returned without ownership; no owner capability saved\n'],
  ]) test(`GIVEN a response with ${name} WHEN it is rendered THEN the reason or facts show and no key does`, async () => {
    const w = workspace();
    const result = await w.command(text('x'), { CURL_RESPONSE: JSON.stringify(body), CURL_HTTP_STATUS: http });
    assert.deepEqual([result.status, result.stdout, result.stderr, readFileSync(w.history, 'utf8').includes(secret)], [status, stdout, '', false], 'exact reader-safe output');
  });

  test('GIVEN an unsupported delivery mode WHEN publishing THEN it is refused before curl', async () => {
    const w = workspace();
    const result = await w.command(text('x', { delivery_mode: 'invalid' }));
    assert.deepEqual([result.status, result.stdout, w.calls(), w.runs()], [1, 'FAILED: delivery mode must be path or subdomain\n', [], []], 'nothing sent, nothing left');
  });

  test('GIVEN the limits endpoint WHEN the shipped command reads it THEN exact KEY: value lines or one failure', async () => {
    const w = workspace();
    const body = { requestMaxBytes: 26214400, sites: { maxFiles: 300, maxFileBytes: 5242880, maxTotalBytes: 20971520, maxArchiveExpansionBytes: 41943040,
      maxPathChars: 380, maxPathBytes: 900, maxNameBytes: 200, defaultTtlDays: 15 } };
    const results = [];
    for (const answer of [JSON.stringify(body), '{"status":404,"message":"Resource not found"}', '']) results.push(await w.command(fill(' limits', {}), { CURL_RESPONSE: answer }));
    assert.deepEqual([results.map(r => [r.status, r.stdout]), w.calls().map(call => call.args)], [[
      [0, 'REQUEST_MAX_MB: 25\nSITE_MAX_FILES: 300\nSITE_MAX_FILE_MB: 5\nSITE_MAX_TOTAL_MB: 20\nSITE_MAX_ARCHIVE_EXPANSION_MB: 40\nPATH_MAX_CHARS: 380\nPATH_MAX_BYTES: 900\nNAME_MAX_BYTES: 200\n'],
      ...Array(2).fill([1, 'FAILED: limits unavailable (unexpected response)\n']),
    ], Array(3).fill(['-q', '-s', '-A', UA, ...LIMIT_ARGS, 'https://brewpage.app/api/limits'])], 'one GET per call; a changed body is never half-printed, an empty one never reads as success');
  });

  test('GIVEN a .claude that belongs to a profile WHEN the history path is resolved THEN the key never goes into the global profile', async () => {
    // GIVEN outer/.git > h/.claude > h/notes/misc, where h is HOME, the config dir's parent, or a plain folder.
    const outer = folder('profile-walk');
    const h = join(outer, 'h'), cwd = join(h, 'notes/misc');
    for (const dir of [join(outer, '.git'), join(h, '.claude'), cwd]) mkdirSync(dir, { recursive: true });
    const historyAs = async extra => (await exec('bash', ['-c', '. "$LIB"; printf %s "$HISTORY_FILE"'], { cwd,
      env: { ...process.env, LIB: lib, HOME: join(outer, 'elsewhere'), CLAUDE_PROJECT_DIR: undefined, CLAUDE_CONFIG_DIR: undefined, ...extra } })).stdout;
    assert.deepEqual([await historyAs({ HOME: h }), await historyAs({ CLAUDE_CONFIG_DIR: join(h, '.claude') }), await historyAs({})],
      [outer, outer, h].map(root => join(root, '.claude/brewpage-history.md')), 'a profile parent is skipped, a plain folder stays the root');
  });
});
