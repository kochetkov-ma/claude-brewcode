#!/usr/bin/env node
// Owner key and page safety gates: one owner per workspace, private destinations, exact reviewed bytes, cancellation, explicit privacy choices.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, writeFileSync, readFileSync, readdirSync, symlinkSync, rmSync, statSync, existsSync, utimesSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { PARALLEL, TOKEN, exec, folder, instructions, lib, receipt, repo, runner, scripts, workspace, writeTree } from './harness.mjs';

/** Workspace whose curl is `curl` (node source); it logs to $TRAFFIC and may touch $HISTORY. */
function runtime(curl) {
  const w = workspace({ curl: `#!/usr/bin/env node\n${curl}\n` });
  const traffic = w.at('traffic');
  Object.assign(w.env, { HISTORY: w.history, TRAFFIC: traffic });
  return { ...w, traffic, wire: () => readFileSync(traffic, 'utf8').trim().split('\n').map(line => JSON.parse(line)) };
}

const OWNER_MOCK = `
const fs = require('node:fs');
const args = process.argv.slice(2);
const method = args[args.indexOf('-X') + 1];
const url = new URL(args.find(arg => arg.startsWith('https://')));
const token = 'A'.repeat(32);
const proof = args.filter((arg, i) => args[i - 1] === '-H' && arg.startsWith('@')).map(arg => [
  fs.readFileSync(arg.slice(1), 'utf8').trim(), fs.statSync(arg.slice(1)).mode & 511
]);
fs.appendFileSync(process.env.TRAFFIC, JSON.stringify([method, url.href, proof, args.some(arg => arg.includes(token))]) + '\\n');
const count = fs.readFileSync(process.env.TRAFFIC, 'utf8').trim().split('\\n').length;
const id = method === 'PUT' ? url.pathname.split('/').at(-1) : 'Fixture' + String(count).padStart(3, '0');
const result = { link: 'https://brewpage.app/fixture/' + id, ownerLink: 'https://brewpage.app/api/html/fixture/' + id, id, namespace: 'fixture' };
if (!proof.length) result.ownerToken = token;
if (args.some(arg => arg.startsWith('@') && fs.readFileSync(arg.slice(1), 'utf8').includes('simulate-save-failure'))) fs.chmodSync(process.env.HISTORY, 0o644);
process.stdout.write(JSON.stringify(result) + '\\nBP_HTTP_STATUS:' + (method === 'PUT' ? '200' : '201'));`;

describe('publish safety gates', PARALLEL, () => {
  test('archive commands preserve checked arguments despite host ZIP defaults', async () => {
    // GIVEN compressible publishable HTML and a host preference for stored ZIP entries.
    const project = folder('archive-options');
    const site = join(project, 'site');
    mkdirSync(site);
    writeFileSync(join(site, 'index.html'), '<p>repeat</p>'.repeat(800));
    const env = { ...process.env, ZIPOPT: '-0' };
    const archive = '-bundle.zip';
    const packer = join(scripts, 'publish.mjs');
    const invoke = (...args) => exec(process.execPath, [packer, ...args], { cwd: project, env });
    // WHEN packing and rechecking an option-shaped relative archive name.
    const packed = await invoke('pack', '--dir', site, '--out', archive);
    const checked = await invoke('inspect', '--zip', archive);
    const compression = await exec('python3', ['-I', '-S', '-c', 'import sys,zipfile; print(zipfile.ZipFile(sys.argv[1]).getinfo("index.html").compress_type)', join(project, archive)]);
    // THEN the relative path is data and the selected ZIP command still uses deflate.
    assert.deepEqual([packed.status, checked.status, compression.status, compression.stdout], [0, 0, 0, '8\n'],
      'fixed ZIP arguments override host defaults and both archive paths resolve in the calling workspace');
  });

  test('concurrent creates select one owner and another process updates the exact first target', async () => {
    // GIVEN two fresh callers sharing an empty workspace and an offline API.
    const fixture = runtime(OWNER_MOCK);
    const publish = text => fixture.run('publish', 'html', '--ns', 'fixture', '--password-file', '', '--text', text);
    // WHEN both publish and a new process updates the first saved reader URL.
    const created = await Promise.all([publish('first'), publish('second')]);
    const link = 'https://brewpage.app/fixture/Fixture001';
    const updated = await fixture.run('update', 'html', '--target', link, '--password-file', '', '--text', 'replacement');
    // THEN only one owner is minted and private proof reaches the exact three requests.
    const token = TOKEN;
    const proof = [['X-Owner-Token: ' + token, 0o600]];
    const createUrl = 'https://brewpage.app/api/html?ns=fixture&ttl=15&format=markdown';
    const rows = fixture.wire();
    assert.deepEqual([created.map(r => r.status), created.map(r => r.stdout.replace(/^OK .*\n/, '')).sort(), updated.status, updated.stdout,
      rows, statSync(fixture.history).mode & 0o777, readFileSync(fixture.history, 'utf8').split('`' + token + '`').length - 1], [
      [0, 0], ['OWNER TOKEN REUSED\n', 'OWNER TOKEN SAVED\n'], 0, `OK ${link}\nOWNER TOKEN REUSED\n`,
      [['POST', createUrl, [], false], ['POST', createUrl, proof, false], ['PUT', 'https://brewpage.app/api/html/fixture/Fixture001?verbatim=true', proof, false]], 0o600, 3,
    ], 'saved readback survives restart and the typed PUT reuses proof without exposing it in argv');
  });

  test('a failed first save leaves one create and exact protected recovery', async () => {
    // GIVEN a fixture API accepts the write and makes history unusable before saving.
    const fixture = runtime(OWNER_MOCK);
    const args = ['publish', 'html', '--ns', 'fixture', '--password-file', '', '--text', 'simulate-save-failure'];
    // WHEN the successful response cannot be saved and another unqualified create starts.
    const first = await fixture.run(...args);
    const again = await fixture.run(...args);
    const recovery = join(dirname(fixture.history), 'brewpage-recovery.json');
    const recovered = await fixture.run('owner-recovery', '--private-output');
    // THEN the private fallback keeps the exact proof and a new process cannot replay the create.
    const token = TOKEN;
    assert.deepEqual([first.status, again.status, (first.stdout + first.stderr + recovered.stdout + recovered.stderr).includes(token), statSync(recovery).mode & 0o777,
      [recovered.status, JSON.parse(recovered.stdout), JSON.parse(readFileSync(recovery, 'utf8')).ownerToken], fixture.wire().map(row => row[0])],
    [1, 1, false, 0o600, [0, { ownerApi: 'https://brewpage.app/api/html/fixture/Fixture001', readerUrl: 'https://brewpage.app/fixture/Fixture001' }, token], ['POST']], 'a new private recovery process locates exact proof without a scan, disclosure or repeated create');
    const imported = await fixture.run('owner-store', '--target', 'https://brewpage.app/api/html/fixture/Fixture001', '--reader', 'https://brewpage.app/fixture/Fixture001', '--owner-token-file', recovery);
    assert.deepEqual([imported.status, existsSync(recovery)], [0, false], 'verified import consumes only the exact recovered receipt');
    const next = await fixture.run('publish', 'html', '--ns', 'fixture', '--password-file', '', '--text', 'new publication');
    const wire = fixture.wire();
    assert.deepEqual([next.status, wire.slice(1), statSync(fixture.history).mode & 0o777, readFileSync(fixture.history, 'utf8').includes('`' + token + '`')],
      [0, [['POST', 'https://brewpage.app/api/html?ns=fixture&ttl=15&format=markdown', [['X-Owner-Token: ' + token, 0o600]], false]], 0o600, true],
      'a separately requested publication uses the exact recovered owner and saves it when history is available');
  });

  test('mixed five- and seven-column history resolves exact targets without guessing between owners', async () => {
    // GIVEN two retained owners with independently addressable publications.
    const fixture = runtime(OWNER_MOCK);
    const first = 'https://brewpage.app/fixture/Legacy0001';
    const second = 'https://owned-fixture.brewpage.app/';
    const secondApi = 'https://brewpage.app/api/html/fixture/Legacy0002';
    const firstToken = TOKEN;
    const secondToken = 'B'.repeat(32);
    const old = `| date | [${first}](${first}) | \`${firstToken}\` | 15d | html |\n` +
      `| date | [${second}](${second}) | \`${secondToken}\` | 15d | html | ${secondApi} | \`{"id":"Legacy0002","namespace":"fixture"}\` |\n`;
    mkdirSync(dirname(fixture.history), { mode: 0o700 });
    writeFileSync(fixture.history, old, { mode: 0o600 });
    const create = ['publish', 'html', '--ns', 'fixture', '--password-file', '', '--text', 'next'];
    // WHEN an unqualified create, exact legacy update and selected-owner create are attempted separately.
    const ambiguous = await fixture.run(...create);
    assert.deepEqual([ambiguous.status, existsSync(fixture.traffic), /multiple saved owners/.test(ambiguous.stderr)], [1, false, true], 'an unresolved owner causes zero requests');
    const update = await fixture.run('update', 'html', '--target', first, '--password-file', '', '--text', 'edit legacy target');
    const selected = await fixture.run(...create, '--owner-target', secondApi);
    // THEN only the requested routes receive their own proof and all original rows survive.
    const wire = fixture.wire();
    assert.deepEqual([update.status, selected.status, wire, readFileSync(fixture.history, 'utf8').slice(0, old.length)], [0, 0, [
      ['PUT', 'https://brewpage.app/api/html/fixture/Legacy0001?verbatim=true', [['X-Owner-Token: ' + firstToken, 0o600]], false],
      ['POST', 'https://brewpage.app/api/html?ns=fixture&ttl=15&format=markdown', [['X-Owner-Token: ' + secondToken, 0o600]], false],
    ], old], 'old and new rows keep their exact owner capabilities and map to official API endpoints');
  });

  // One saved publication of `kind`, one file Git tracks, one create that stays pending.
  const page = 'https://brewpage.app/my/Saved001', api = kind => `https://brewpage.app/api/${kind}/my/Saved001`;
  const saveOwner = (w, kind = 'html') => { mkdirSync(dirname(w.history), { mode: 0o700 }); writeFileSync(w.history, `| date | [${page}](${page}) | \`${TOKEN}\` | 15d | ${kind} | ${api(kind)} | \`{}\` |\n`, { mode: 0o600 }); };
  const track = (w, name) => { writeTree(w.project, { [name]: '' }); for (const args of [['init', '-q'], ['add', '-f', name]]) assert.equal(spawnSync('git', args, { cwd: w.project }).status, 0, 'GIVEN a tracked ' + name); };
  const secretFile = (w, name, text) => { writeFileSync(w.at(name), text, { mode: 0o600 }); return w.at(name); };
  const create = (...more) => ['publish', 'html', '--ns', 'my', '--password-file', '', ...more, '--text', 'x'];
  const update = (type, password, ...source) => ['update', type, '--target', page, '--password-file', password, ...source];
  const receiptDir = (dir, mode = 0o700) => { mkdirSync(dir); chmodSync(dir, mode); return create('--no-save', '--receipt-dir', dir); };
  const answer = (w, body, status = '201') => Object.assign(w.env, { CURL_RESPONSE: JSON.stringify(receipt(body)), CURL_HTTP_STATUS: status });
  const refused = reason => `FAILED: secure history write refused (${reason})`;
  const [OWNED, UNSIGNED] = [[['POST', ['X-Owner-Token: ' + TOKEN + '\n']]], [['POST', []]]];
  const noReceipt = 'FAILED: outcome unknown; reconcile this write before trying again (no definitive receipt)';
  const openReceipt = refused('receipt directory requires mode 0700 outside the workspace and Git');
  // [state, arrange -> runner arguments, rc, last line, requests as method + owner headers]
  for (const [name, arrange, status, last, sent] of [
    ['a saved owner and --anonymous', w => { saveOwner(w); return create('--anonymous'); }, 0, 'OWNER TOKEN SAVED', UNSIGNED],
    ['a saved owner and an answer with another key', w => { saveOwner(w); answer(w, { ownerToken: 'B'.repeat(32) }); return create(); }, 1, 'OK https://brewpage.app/my/Fixture123', OWNED],
    ['a history that Git tracks', w => { track(w, '.claude/brewpage-history.md'); return create(); }, 1, refused('history is tracked by git; remove it from the index before publishing'), []],
    ['a recovery receipt that Git tracks', w => { track(w, '.claude/brewpage-recovery.json'); return create(); }, 1, refused('recovery receipt is tracked by git; remove it from the index before publishing'), []],
    ['a receipt folder that already holds a key', w => { const args = receiptDir(w.at('held')); secretFile(w, 'held/brewpage-recovery.json', '{}'); return args; }, 1,
      refused('this folder already holds a key; pass its brewpage-recovery.json as --owner-token-file'), []],
    ['a receipt folder others can read', w => receiptDir(w.at('open'), 0o755), 1, openReceipt, []],
    ['a receipt folder inside the workspace', w => receiptDir(join(w.project, 'in')), 1, openReceipt, []],
    ['a receipt folder in another repository', w => { const args = receiptDir(w.at('repo')); spawnSync('git', ['init', '-q', w.at('repo')]); return args; }, 1, openReceipt, []],
    ['a reader link that contains the key', w => { answer(w, { link: `${page}?k=${TOKEN}` }); return create(); }, 1, noReceipt, UNSIGNED],
    ['a reader link equal to the management link', w => { answer(w, { link: page, manageUrl: page }); return create(); }, 1, noReceipt, UNSIGNED],
    ['a first create that timed out with 408', async w => { answer(w, {}, '408'); await w.run(...create()); answer(w, {}); return create(); }, 1, refused('a previous create needs owner recovery; resolve that receipt before creating again'), UNSIGNED],
    ['owner-recovery without --private-output', () => ['owner-recovery'], 1, 'FAILED: owner-recovery requires --private-output through a verified owner-only channel', []],
    ['owner-pending without --private-output', () => ['owner-pending'], 1, 'FAILED: owner-pending requires --private-output through a verified owner-only channel', []],
    ['a JSON item updated as HTML', w => { saveOwner(w, 'json'); return update('html', '', '--text', 'x'); }, 1, 'FAILED: replacement type must match the targeted publication kind', []],
    ['an update with --no-save and no own key', w => { saveOwner(w); return [...update('html', '', '--text', 'x'), '--no-save']; }, 1,
      'FAILED: update uses the key saved in this workspace and gets no new one; leave out --no-save', []],
    ['an update with a password file', w => { saveOwner(w); return update('html', secretFile(w, 'password', 'fixture-pass'), '--text', 'x'); }, 1, 'FAILED: update needs owner proof and keeps existing visibility and expiry', []],
    ['a site replacement without the existing entry', w => { saveOwner(w, 'sites'); answer(w, { entryFile: 'landing.html' }, '200'); writeTree(w.at('site'), { 'index.html': 'x' }); return update('site-dir', '', '--path', w.at('site')); }, 1,
      'FAILED: existing entry is absent or invalid in replacement; resolve the entry choice before publishing', [['GET', ['X-Owner-Token: ' + TOKEN + '\n']]]],
    ['an owner import with a foreign reader link', w => ['owner-store', '--target', api('html'), '--reader', 'https://example.invalid/other', '--owner-token-file',
      secretFile(w, 'receipt.json', JSON.stringify({ origin: 'https://brewpage.app', ownerApi: api('html'), readerUrl: page, ownerToken: TOKEN }))], 1, refused('recovery receipt does not match the selected publication'), []],
    ['a resolution file that Git tracks', async w => {
      track(w, 'brewpage-reconciliation.json'); answer(w, {}, '503'); await w.run(...create());
      const [{ operationId, request }] = JSON.parse((await w.run('owner-pending', '--private-output')).stdout).pending, file = join(w.project, 'brewpage-reconciliation.json');
      rmSync(file); writeFileSync(file, JSON.stringify({ schema: 'brewpage-reconciliation-v1', operationId, outcome: 'no-write', request, evidence: { source: 'owner-verified-first-party', verifiedByOperator: true, reference: 'fixture' } }), { mode: 0o600 });
      return ['owner-reconcile', '--operation', operationId, '--resolution-file', file, '--private-output'];
    }, 1, refused('selected private resolution must be untracked and effectively ignored by Git'), UNSIGNED],
  ]) test(`GIVEN ${name} WHEN the runner is called THEN one exact outcome and only the listed requests`, async () => {
    const w = workspace();
    const result = await w.run(...await arrange(w));
    assert.deepEqual([result.status, (result.stdout + result.stderr).trimEnd().split('\n').at(-1), w.calls().map(call => [call.args[5], call.headers.map(([text]) => text)])], [status, last, sent],
      'the gate in front of the owner key, the password or the private link holds: ' + result.stdout + result.stderr);
  });

  const row = (date, link, kind) => `| ${date} | [${link}](${link}) | \`${TOKEN}\` | 15d | ${kind} |\n`;
  for (const [name, arrange, expected] of [
    ['an untouched workspace', () => {}, 'SAVED: none\n'],
    ['a first create that BrewPage refused', async w => { answer(w, {}, '429'); await w.run(...create()); assert.equal(existsSync(w.history), true, 'GIVEN the refused create left a history file'); }, 'SAVED: none\n'],
    // 5.x wrote the file as 0644, and BrewPage keeps HTML sent as a file as an html page.
    ['three pages in an old 0644 history, one updated later', w => { mkdirSync(dirname(w.history), { mode: 0o700 });
      writeFileSync(w.history, row('2026-10-01 10:00', page, 'html') + row('2026-10-02 10:00', 'https://my-site.brewpage.app/', 'site (3 files)') +
        row('2026-10-02 11:00', 'https://my-latin.brewpage.app/', 'file | https://brewpage.app/api/html/my/Latin001 | `{}`') + row('2026-10-03 10:00', page, 'html'), { mode: 0o644 }); },
      `SAVED: 2026-10-02 10:00 sites https://my-site.brewpage.app/\nSAVED: 2026-10-02 11:00 html https://my-latin.brewpage.app/\nSAVED: 2026-10-03 10:00 html ${page}\n`],
  ]) test(`GIVEN ${name} WHEN saved is called THEN it names each publication once, latest last, and no key`, async () => {
    const w = workspace();
    await arrange(w);
    const result = await w.run('saved');
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, expected, ''], 'the one way to see what is saved without opening the key file');
  });

  test('GIVEN a recovery JSON outside the workspace WHEN saved reads it THEN it names that publication and no key, a bare key names none, a management link and a 0644 file are refused', async () => {
    const w = workspace();
    const json = { origin: 'https://brewpage.app', ownerApi: api('html'), readerUrl: page, ownerToken: TOKEN, identity: { createdAt: '2026-10-01T12:00:00Z' } };
    const results = await Promise.all([JSON.stringify(json), TOKEN + '\n', JSON.stringify({ ...json, readerUrl: 'https://brewpage.app/manage/html/my/Saved001#k=fixture-key' })]
      .map((text, i) => w.run('saved', '--owner-token-file', secretFile(w, `key-${i}`, text))));
    writeFileSync(w.at('open.txt'), TOKEN + '\n', { mode: 0o644 });
    results.push(await w.run('saved', '--owner-token-file', w.at('open.txt')));
    assert.deepEqual(results.map(r => [r.status, r.stdout, r.stderr]), [[0, `SAVED: 2026-10-01 12:00 html ${page}\n`, ''],
      [1, '', refused('this key file names no publication; its reader link is needed') + '\n'], [1, '', refused('invalid recovery reader URL') + '\n'], [1, '', refused('the file open.txt must be mode 0600') + '\n']], 'nobody has to open the key file to learn its page');
  });

  // A key given by file stays there, with or without --no-save.
  for (const [name, args, status, sent] of [
    ['an update by reader link', ['update', 'html', '--target', page], '200', ['PUT', api('html') + '?verbatim=true']],
    ['an update by owner API URL', ['update', 'html', '--target', api('html')], '200', ['PUT', api('html') + '?verbatim=true']],
    ['an update that still says --no-save', ['update', 'html', '--target', page, '--no-save'], '200', ['PUT', api('html') + '?verbatim=true']],
    ['a create', ['publish', 'html', '--ns', 'my'], '201', ['POST', 'https://brewpage.app/api/html?ns=my&ttl=15&format=markdown']],
  ]) test(`GIVEN an owner key outside the project WHEN ${name} runs THEN the key is used, the owner API URL printed and the project stays untouched`, async () => {
    const w = workspace();
    const key = secretFile(w, 'brewpage-recovery.json', JSON.stringify({ origin: 'https://brewpage.app', ownerApi: api('html'), readerUrl: page, ownerToken: TOKEN }));
    answer(w, { link: page, ownerLink: api('html'), id: 'Saved001', ownerToken: undefined }, status);
    const result = await w.run(...args, '--password-file', '', '--text', 'x', '--owner-token-file', key);
    assert.deepEqual([result.status, result.stdout, result.stderr, w.calls().map(call => [call.args[5], call.args[6], call.headers.map(([text]) => text)]), readdirSync(w.project)],
      [0, `OK ${page}\nOWNER TOKEN REUSED\nOWNER API: ${api('html')}\n`, '', [[...sent, ['X-Owner-Token: ' + TOKEN + '\n']]], []], 'no .claude folder, no .gitignore, no copy of the key');
  });

  test('GIVEN a second page made with an outside key WHEN it is updated by reader link and by the printed owner API URL THEN only the latter reaches it', async () => {
    const w = workspace();
    const key = secretFile(w, 'brewpage-recovery.json', JSON.stringify({ origin: 'https://brewpage.app', ownerApi: api('html'), readerUrl: page, ownerToken: TOKEN }));
    const body = { link: 'https://my-other.brewpage.app/', ownerLink: 'https://brewpage.app/api/html/my/Other002', id: 'Other002', ownerToken: undefined };
    const send = (...args) => w.run(...args, '--password-file', '', '--text', 'x', '--owner-token-file', key);
    answer(w, body);
    const created = await send('publish', 'html', '--ns', 'my');
    const target = /^OWNER API: (.+)$/m.exec(created.stdout)?.[1];
    answer(w, body, '200');
    const updates = [await send('update', 'html', '--target', body.link), await send('update', 'html', '--target', target)];
    assert.deepEqual([target, updates.map(r => [r.status, r.stderr]), w.calls().map(call => call.args[5])],
      [body.ownerLink, [[1, refused('this key file does not name that page; use its owner API URL as the target') + '\n'], [0, '']], ['POST', 'PUT']], 'the printed URL keeps the second page editable');
  });

  for (const [name, status, args] of [['a create', '201', ['publish', 'html', '--ns', 'my']], ['an update', '200', ['update', 'html', '--target', api('html')]]])
    test(`GIVEN an outside key WHEN ${name} is answered with a different key THEN the run fails, says it was not stored and claims no reuse`, async () => {
      const w = workspace();
      answer(w, { link: page, ownerLink: api('html'), id: 'Saved001', ownerToken: 'B'.repeat(32) }, status);
      const result = await w.run(...args, '--password-file', '', '--text', 'x', '--owner-token-file', secretFile(w, 'key.txt', TOKEN + '\n'));
      assert.deepEqual([result.status, result.stdout, result.stderr, readdirSync(w.project)],
        [1, `NOTICE: BrewPage answered with a different owner key, which was not stored\nOK ${page}\n`, '', []], 'the output says what happened to the key');
    });

  test('MCP preflight and REST reject protected inputs before either transport', async () => {
    // GIVEN a built directory, reserved history, selected password and arbitrary protected input.
    const fixture = runtime("require('node:fs').appendFileSync(process.env.TRAFFIC, 'unexpected'); process.exit(99);");
    const site = join(fixture.project, 'site'); mkdirSync(site);
    const history = join(site, 'BREWPAGE-HISTORY.MD');
    const password = join(site, 'visitor-input.txt');
    const proof = join(site, 'away.txt');
    const body = '<h1>Exact public HTML</h1>';
    writeFileSync(join(site, 'index.html'), body);
    for (const path of [history, password, proof]) writeFileSync(path, 'FIXTURE_CREDENTIAL');
    const zip = join(fixture.project, 'existing.zip');
    assert.equal(spawnSync('zip', ['-q', zip, 'index.html', basename(history)], { cwd: site }).status, 0, 'prebuilt fixture contains a named protected member');
    // WHEN each route checks the selected inputs and only the directory can produce checked content.
    const dir = await fixture.run('preflight', 'site-dir', '--path', site, '--password-file', password, '--exclude-file', proof);
    const mcp = /^MCP_FILES_PATH: (.+)$/m.exec(dir.stdout)?.[1];
    assert.match(mcp ?? '', /\/mcp-files\.json$/, 'directory preflight produces the checked MCP array');
    const cases = [['file', history], ['file', proof], ['site-zip', zip]];
    const rejected = await Promise.all(cases.flatMap(([kind, path]) => ['preflight', 'publish'].map(command => {
      const flags = command === 'publish' ? ['--ns', 'fixture', '--password-file', ''] : [];
      const review = kind === 'site-zip' ? ['--confirmed', '--review-sha256', '0'.repeat(64)] : [];
      return fixture.run(command, kind, '--path', path, '--exclude-file', proof, ...flags, ...review);
    })));
    // THEN neither reserved bytes nor operation-specific private paths reach the checked payload or API.
    assert.deepEqual([dir.status, JSON.parse(readFileSync(mcp, 'utf8')),
      rejected.map(r => [r.status, r.stdout.includes('reserved credential input')]), existsSync(fixture.traffic)],
    [0, [{ path: 'index.html', content: body }], Array(6).fill([1, true]), false], 'both routes refuse named protected files even with attempted archive approval');
  });

  for (const mode of ['direct', 'runner']) for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) test(`${mode} cancellation with ${signal} removes snapshot and partial archive`, async () => {
    // GIVEN a real pack suspended inside ZIP after benign snapshot bytes and a partial archive exist.
    const fixture = folder('pack-cancel');
    const site = join(fixture, 'site'); mkdirSync(site);
    writeFileSync(join(site, 'index.html'), '<h1>cancel fixture</h1>');
    const temp = join(fixture, 'tmp'); mkdirSync(temp);
    const localBin = join(fixture, 'bin'); mkdirSync(localBin);
    const marker = join(fixture, 'ready');
    const request = join(fixture, 'request');
    writeFileSync(join(localBin, 'curl'), `#!/usr/bin/env node\nrequire('node:fs').writeFileSync(${JSON.stringify(request)},'unexpected');\n`, { mode: 0o700 });
    writeFileSync(join(localBin, 'zip'), `#!/usr/bin/env node
  const fs=require('node:fs'),path=require('node:path');
  const out=process.argv.at(-1);fs.writeFileSync(out,'PARTIAL_BENIGN_ARCHIVE');
  const ready={snapshot:process.cwd(),payload:fs.readFileSync('index.html','utf8'),out};
  fs.writeFileSync(${JSON.stringify(marker + '.tmp')},JSON.stringify(ready));
  fs.renameSync(${JSON.stringify(marker + '.tmp')},${JSON.stringify(marker)});
  setInterval(()=>{},1000);
  `, { mode: 0o700 });
    let poll;
    let timeout;
    // Poll the marker itself: fs.watch (FSEvents) delivery lags seconds under load. The timeout is a hang guard.
    const ready = new Promise((resolve, reject) => {
      poll = setInterval(() => { if (existsSync(marker)) resolve(JSON.parse(readFileSync(marker, 'utf8'))); }, 20);
      timeout = setTimeout(() => reject(new Error('ZIP boundary was not reached')), 60000);
    });
    const commands = {
      direct: ['node', [join(scripts, 'publish.mjs'), 'pack', '--dir', site, '--out', join(fixture, 'out.zip')]],
      runner: ['bash', [runner, 'publish', 'site-dir', '--ns', 'fixture', '--password-file', '', '--path', site]],
    };
    const [command, args] = commands[mode];
    const child = spawn(command, args, { detached: true, cwd: fixture, env: { ...process.env, CLAUDE_PROJECT_DIR: fixture, TMPDIR: temp, PATH: localBin + ':' + process.env.PATH } });
    const closed = new Promise(resolve => child.on('close', (status, caught) => resolve({ status, signal: caught })));
    child.stdout.resume(); child.stderr.resume();
    try {
      const staged = await ready;
      clearTimeout(timeout); clearInterval(poll);
      assert.deepEqual([staged.payload, readFileSync(staged.out, 'utf8'), statSync(staged.snapshot).mode & 0o777], ['<h1>cancel fixture</h1>', 'PARTIAL_BENIGN_ARCHIVE', 0o700], 'precondition proves live private payload and partial archive');
      // WHEN only the direct helper, or the real runner process group, receives an ordinary signal THEN cleanup completes.
      process.kill(mode === 'runner' ? -child.pid : child.pid, signal);
      const result = await closed;
      assert.deepEqual({ snapshot: existsSync(staged.snapshot), archive: existsSync(staged.out), temporary: readdirSync(temp), request: existsSync(request), success: result.status === 0 }, { snapshot: false, archive: false, temporary: [], request: false, success: false }, 'cancellation leaves no retained payload, partial artifact, upload or success');
    } finally {
      clearTimeout(timeout); clearInterval(poll);
      // macOS answers EPERM while exited members are unreaped, so only ESRCH proves the owned group is gone.
      let group;
      for (const deadline = Date.now() + 10000; group !== 'ESRCH' && Date.now() < deadline;) {
        try { process.kill(-child.pid, 'SIGTERM'); group = 'alive'; } catch (error) { group = error.code; }
        if (group !== 'ESRCH') await delay(20);
      }
      assert.equal(group, 'ESRCH', 'the owned process group is gone within 10 s');
    }
  });

  for (const phase of ['snapshot', 'zip']) for (const target of ['leaf', 'parent', 'root']) test(`directory pack binds bytes across ${target} swap before ${phase}`, async () => {
    // GIVEN benign source/outside fixtures and an exact subprocess-boundary swap.
    const fixture = folder('pack-race');
    const site = join(fixture, 'site'); mkdirSync(join(site, 'assets', 'deep'), { recursive: true });
    const outside = join(fixture, 'outside'); mkdirSync(join(outside, 'assets', 'deep'), { recursive: true });
    const intended = 'INTENDED_SITE_FIXTURE';
    const sentinel = 'OUTSIDE_BENIGN_FIXTURE';
    writeFileSync(join(site, 'index.html'), '<h1>fixture</h1>');
    writeFileSync(join(site, 'assets', 'deep', 'safe.txt'), intended);
    utimesSync(join(site, 'assets', 'deep', 'safe.txt'), 978350400, 978350400);
    writeFileSync(join(outside, 'index.html'), '<h1>outside</h1>');
    writeFileSync(join(outside, 'assets', 'deep', 'safe.txt'), sentinel);
    const temp = join(fixture, 'tmp'); mkdirSync(temp);
    const localBin = join(fixture, 'bin'); mkdirSync(localBin);
    const tool = phase === 'snapshot' ? 'python3' : 'zip';
    const lookup = spawnSync('which', [tool], { encoding: 'utf8' });
    assert.equal(lookup.status, 0, 'real offline tool resolves before installing the boundary shim');
    const selected = { leaf: join(site, 'assets', 'deep', 'safe.txt'), parent: join(site, 'assets'), root: site }[target];
    const replacement = { leaf: join(outside, 'assets', 'deep', 'safe.txt'), parent: join(outside, 'assets'), root: outside }[target];
    const modes = join(fixture, 'modes.json');
    const marker = join(fixture, 'swapped');
    writeFileSync(join(localBin, tool), `#!/usr/bin/env node
  const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path');
  fs.renameSync(${JSON.stringify(selected)},${JSON.stringify(selected + '.original')});
  fs.symlinkSync(${JSON.stringify(replacement)},${JSON.stringify(selected)});
  fs.writeFileSync(${JSON.stringify(marker)},'done');
  const cwd=process.cwd();
  if (${JSON.stringify(phase)}==='zip') fs.writeFileSync(${JSON.stringify(modes)},JSON.stringify(['','assets','assets/deep','assets/deep/safe.txt','index.html'].map(p=>fs.statSync(path.join(cwd,p)).mode&511)));
  const result=cp.spawnSync(${JSON.stringify(lookup.stdout.trim())},process.argv.slice(2),{stdio:'inherit'});
  process.exit(result.status ?? 99);
  `, { mode: 0o700 });
    const zip = join(fixture, 'out.zip');
    // WHEN a source component becomes a symlink THEN only descriptor-bound snapshot bytes may archive.
    const run = await exec('node', [join(scripts, 'publish.mjs'), 'pack', '--dir', site, '--out', zip], { env: { ...process.env, TMPDIR: temp, PATH: localBin + ':' + process.env.PATH } });
    assert.equal(readFileSync(marker, 'utf8'), 'done', 'the exact source swap actually ran');
    const actual = { status: run.status, output: run.stdout, archive: existsSync(zip), temporary: readdirSync(temp) };
    const expected = {
      snapshot: { status: 1, output: 'FAILED: source could not be snapshotted safely\nRESULT: fail\n', archive: false, temporary: [] },
      zip: { status: 0, output: run.stdout, archive: true, temporary: [] },
    };
    assert.deepEqual(actual, expected[phase], 'snapshot failure and successful packing both clean private staging');
    const verify = {
      snapshot: () => assert.equal(existsSync(modes), false, 'refused snapshot never starts ZIP'),
      zip: async () => {
        const payload = await exec('unzip', ['-p', zip, 'assets/deep/safe.txt']);
        assert.deepEqual([payload.status, payload.stdout], [0, intended], 'real ZIP retains selected original bytes after source replacement');
        const timestamp = await exec('python3', ['-I', '-S', '-c', 'import zipfile,sys; print(zipfile.ZipFile(sys.argv[1]).getinfo("assets/deep/safe.txt").date_time[0])', zip]);
        assert.deepEqual([timestamp.status, timestamp.stdout], [0, '2001\n'], 'snapshot preserves source modification time for deterministic review digests');
        assert.match(run.stdout, /RESULT: ok\n$/, 'unchanged selected names keep the normal manifest verdict');
        assert.deepEqual(JSON.parse(readFileSync(modes, 'utf8')), [0o700, 0o700, 0o700, 0o600, 0o600], 'all snapshot directories and files remain private');
      },
    };
    await verify[phase]();
  });

  for (const type of ['site-dir', 'site-zip']) test(`${type} confirmation binds exact reviewed bytes without retaining payloads`, async () => {
    // GIVEN benign flagged content and an offline curl capture WHEN review returns THEN no upload or retained payload exists.
    const project = folder('review'); const site = join(project, 'site'); mkdirSync(site);
    const temp = join(project, 'tmp'); mkdirSync(temp);
    const localBin = join(project, 'bin'); mkdirSync(localBin);
    const captured = join(project, 'captured.zip');
    writeFileSync(join(localBin, 'curl'), '#!/usr/bin/env node\nconst fs=require("node:fs"),path=require("node:path"); const arg=process.argv.find(a=>a.startsWith("archive=@")); const file=JSON.parse(arg.slice(9)); fs.writeFileSync(process.env.SOURCE_FILE,"source replaced at upload"); fs.copyFileSync(file,process.env.CAPTURED); fs.writeFileSync(process.env.CAPTURED+".json",JSON.stringify([fs.statSync(file).mode&511,fs.statSync(path.dirname(file)).mode&511])); process.stdout.write(\'{"link":"https://brewpage.app/fixture/Fixture001","ownerLink":"https://brewpage.app/api/sites/fixture/Fixture001","id":"Fixture001","namespace":"fixture","ownerToken":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","fileCount":3}\\nBP_HTTP_STATUS:201\');\n', { mode: 0o700 });
    writeFileSync(join(site, 'index.html'), '<h1>fixture</h1>');
    writeFileSync(join(site, 'secret-config.json'), '{"fixture":"reviewed"}');
    const zip = join(project, 'source.zip');
    const pack = async () => assert.equal((await exec('node', [join(scripts, 'publish.mjs'), 'pack', '--dir', site, '--out', zip])).status, 2, 'benign sensitive fixture packs with a review verdict');
    await pack();
    const args = [runner, 'publish', type, '--ns', 'fixture', '--password-file', '', '--path', type === 'site-dir' ? site : zip];
    const sourceFile = type === 'site-zip' ? zip : join(site, 'secret-config.json');
    const env = { ...process.env, CLAUDE_PROJECT_DIR: project, TMPDIR: temp, PATH: localBin + ':' + process.env.PATH, CAPTURED: captured, SOURCE_FILE: sourceFile };
    const run = (flags, extra) => exec('bash', [...args, ...flags], { cwd: project, env: { ...env, ...extra } });
    const digestOf = result => /^REVIEW_SHA256: ([0-9a-f]{64})$/m.exec(result.stdout)?.[1];
    const initial = await run([]); const approved = digestOf(initial);
    assert.match(approved, /^[0-9a-f]{64}$/, 'review emits an exact archive digest');
    assert.deepEqual([initial.status, existsSync(captured), readdirSync(temp)], [2, false, []], 'review returns without upload or pending payload');
    // An inherited digest never counts as the flag.
    const bare = await run(['--confirmed'], { BREWPAGE_REVIEW_SHA256: approved });
    assert.deepEqual([bare.status, digestOf(bare), existsSync(captured), readdirSync(temp)], [2, approved, false, []], 'bare confirmation cannot bypass a bound review');
    const unchanged = await run(['--confirmed', '--review-sha256', approved]);
    assert.deepEqual([unchanged.status, createHash('sha256').update(readFileSync(captured)).digest('hex'), readdirSync(temp)], [0, approved, []], 'unchanged approved bytes upload exactly and clean temporary copies');
    assert.deepEqual(JSON.parse(readFileSync(captured + '.json', 'utf8')), [0o600, 0o700], 'inspected upload snapshot and parent remain private');
    assert.equal(readFileSync(sourceFile, 'utf8'), 'source replaced at upload', 'source replacement cannot alter the already inspected upload snapshot');
    rmSync(captured);
    // WHEN the source changes after approval THEN the old digest cannot authorize the replacement.
    writeFileSync(join(site, 'secret-config.json'), '{"fixture":"changed"}');
    writeFileSync(join(site, 'credential-new.json'), '{"fixture":"never reviewed"}'); await pack();
    const changed = await run(['--confirmed', '--review-sha256', approved]); const replacement = digestOf(changed);
    assert.match(replacement, /^[0-9a-f]{64}$/, 'changed content emits a fresh review digest');
    assert.equal(changed.stdout.includes('credential-new.json'), true, 'fresh manifest identifies the newly flagged member');
    assert.deepEqual([changed.status, existsSync(captured), readdirSync(temp)], [2, false, []], 'changed archive requires fresh review without upload or retention');
    const accepted = await run(['--confirmed', '--review-sha256', replacement]);
    assert.deepEqual([accepted.status, createHash('sha256').update(readFileSync(captured)).digest('hex'), readdirSync(temp)], [0, replacement, []], 'only newly approved exact bytes upload');
  });

  // [case, file, selected path, setup, runner command, requests after approval]
  const send = type => ['publish', type, '--ns', 'my', '--password-file', ''], asFile = w => answer(w, receipt({}, 'files'));
  for (const [name, target, path, setup, args, sent] of [
    ['a file', 'secrets.json', 'secrets.json', asFile, send('file'), 1],
    ['a page', 'api-token.md', 'api-token.md', w => answer(w), send('html'), 1],
    ['a link to a file', 'secrets.json', 'data.json', w => { asFile(w); symlinkSync(w.at('secrets.json'), w.at('data.json')); }, send('file'), 1],
    ['a replacement', 'api-token.md', 'api-token.md', w => { saveOwner(w); answer(w, { id: 'Saved001', link: page, ownerLink: api('html') }, '200'); }, update('html', ''), 1],
    ['a file for MCP', 'secrets.json', 'secrets.json', asFile, ['preflight', 'file'], 0],
  ]) test(`GIVEN ${name} with a secret-looking name WHEN it is selected alone THEN nothing is sent before its exact bytes are approved`, async () => {
    const w = workspace();
    setup(w);
    const file = w.at(target); writeFileSync(file, '{"fixture":"reviewed"}');
    const digest = createHash('sha256').update('{"fixture":"reviewed"}').digest('hex');
    const run = (...flags) => w.run(...args, '--path', w.at(path), ...flags);
    const asked = await run(), bare = await run('--confirmed');
    const before = [w.calls().length, w.runs()];
    const approved = await run('--confirmed', '--review-sha256', digest);
    writeFileSync(file, '{"fixture":"changed"}');
    const changed = await run('--confirmed', '--review-sha256', digest);
    const question = `BYTES: 22\nSENSITIVE: ${target}\nRESULT: confirm\nREVIEW_SHA256: ${digest}\nCONFIRM: review this manifest, then re-run with --confirmed --review-sha256 ${digest}\n`;
    assert.deepEqual([[asked.status, asked.stdout], [bare.status, bare.stdout], before, approved.status, changed.status, w.calls().length],
      [[2, question], [2, question], [0, []], 0, 2, sent], 'one approval covers one content: ' + approved.stdout);
  });

  test('GIVEN a ZIP sent as a plain file with a secret-looking name inside WHEN it is published THEN nothing is sent before its exact bytes are approved', async () => {
    const w = workspace(); asFile(w); writeTree(w.at('tmp'), { 'src/data/secrets.json': '{}', 'src/notes.txt': 'x' });
    const zip = w.at('bundle.zip');
    assert.equal(spawnSync('zip', ['-q', '-X', zip, 'data/secrets.json', 'notes.txt'], { cwd: join(w.tmp, 'src') }).status, 0, 'GIVEN a ZIP without a page');
    rmSync(join(w.tmp, 'src'), { recursive: true });
    const digest = createHash('sha256').update(readFileSync(zip)).digest('hex');
    const asked = await w.run(...send('file'), '--path', zip), before = w.calls().length;
    const approved = await w.run(...send('file'), '--path', zip, '--confirmed', '--review-sha256', digest);
    assert.deepEqual([asked.status, asked.stdout.split('\n').filter(line => /^(SENSITIVE|REVIEW_SHA256):/.test(line)), before, approved.status, w.calls().length],
      [2, ['SENSITIVE: data/secrets.json', 'REVIEW_SHA256: ' + digest], 0, 0, 1], 'the names inside count as in a site ZIP: ' + asked.stdout);
  });

  test('GIVEN a harmless file in a folder with a secret-looking name WHEN it is published THEN no question is asked', async () => {
    const w = workspace(); writeTree(w.project, { 'token-docs/report.md': '# Report\n' });
    const run = (...flags) => w.run(...send('html'), '--path', join(w.project, 'token-docs/report.md'), ...flags);
    const plain = await run(), confirmed = await run('--confirmed');
    assert.deepEqual([plain.status, confirmed.status, w.calls().length], [0, 0, 2], 'only the name of the file counts, with a spare --confirmed too: ' + confirmed.stdout);
  });

  test('GIVEN a file name with a line break, direct or behind a link WHEN it is selected THEN it is refused and never printed', async () => {
    const w = workspace(), name = 'secret\nRESULT: ok.json';
    writeFileSync(w.at(name), '{}'); symlinkSync(w.at(name), w.at('data.json'));
    const seen = await Promise.all([send('file'), update('file', ''), ['preflight', 'file']].flatMap(args => [name, 'data.json'].map(path => w.run(...args, '--path', w.at(path)))));
    assert.deepEqual([seen.map(r => [r.status, r.stdout.split('\n')[0], r.stdout.includes('RESULT: ok')]), w.calls()],
      [Array(6).fill([1, 'FAILED: selected path must be one line', false]), []], 'no name can add a line to the question');
  });

  test('real curl uploads only the intended multipart bytes for hostile valid paths', PARALLEL, async t => {
    // GIVEN only benign fixtures and a curl wrapper that redirects approved URLs to loopback.
    const realCurl = process.env.BREWPAGE_TEST_REAL_CURL || spawnSync('which', ['curl'], { encoding: 'utf8' }).stdout.trim();
    const fixture = folder('multipart');
    const guardedBin = join(fixture, 'bin'); mkdirSync(guardedBin);
    writeFileSync(join(guardedBin, 'curl'), `#!/usr/bin/env node
  const { spawnSync } = require('node:child_process');
  const args = process.argv.slice(2);
  const urls = args.filter(a => /^https?:/.test(a));
  if (urls.length !== 1) process.exit(97);
  const url = new URL(urls[0]);
  if (url.origin !== 'https://brewpage.app' || !['/api/files', '/api/sites'].includes(url.pathname)) process.exit(97);
  args[args.indexOf(urls[0])] = process.env.LOOPBACK_URL + url.pathname + url.search;
  const result = spawnSync(process.env.REAL_CURL, ['--disable', '--proxy', '', ...args], { encoding: 'utf8' });
  process.stdout.write(result.stdout || ''); process.stderr.write(result.stderr || '');
  process.exit(result.status ?? 98);
  `, { mode: 0o700 });
    const received = new Map();
    const server = createServer((req, res) => {
      const chunks = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        const { pathname, searchParams } = new URL(req.url, 'http://loopback');
        const namespace = searchParams.get('ns');
        received.set(namespace, { headers: req.headers, body: Buffer.concat(chunks) });
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ link: 'https://example.invalid/fixture', ownerLink: `https://brewpage.app${pathname}/${namespace}/Receipt001`, id: 'Receipt001', namespace, fileCount: 1 }));
      });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const site = join(fixture, 'site'); mkdirSync(site);
      writeFileSync(join(site, 'index.html'), '<h1>intended fixture</h1>');
      const zip = join(fixture, 'intended.zip');
      const packed = await exec('node', [join(scripts, 'publish.mjs'), 'pack', '--dir', site, '--out', zip]);
      assert.equal(packed.status, 0, 'valid intended ZIP builds offline');
      const sentinel = join(fixture, 'outside-sentinel'); writeFileSync(sentinel, 'OUTSIDE_READ_SENTINEL');
      const cases = [];
      for (const type of ['file', 'site-zip']) {
        const prefix = join(fixture, `${type}-first`);
        writeFileSync(prefix, 'UNINTENDED_FIRST_FILE');
        const comma = `${prefix},${sentinel}`;
        cases.push([type, comma], [type, join(fixture, `${type};type=text/plain`)], [type, join(fixture, `${type}-quote"-back\\slash.zip`)], [type, join(fixture, `${type}-relatório-日本語.zip`)]);
      }
      cases.push(['site-dir', site]);
      await Promise.all(cases.map(([type, path], i) => t.test(`${type}: ${basename(path)}`, async () => {
        const expected = type === 'file' ? Buffer.from('INTENDED_FILE_ONLY') : readFileSync(zip);
        if (type !== 'site-dir') { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, expected); }
        const project = folder('multipart-project');
        const ns = 'case-' + i;
        const temp = join(project, 'tmp,;"\\'); mkdirSync(temp);
        // WHEN the actual runner uses real curl THEN its wire contains one intended file only.
        const run = await exec('bash', [runner, 'publish', type, '--ns', ns, '--password-file', '', '--path', path], {
          cwd: project, env: { ...process.env, CLAUDE_PROJECT_DIR: project, TMPDIR: temp, PATH: guardedBin + ':' + process.env.PATH, REAL_CURL: realCurl, LOOPBACK_URL: `http://127.0.0.1:${server.address().port}` },
        });
        const wire = received.get(ns);
        assert.equal(run.status, 0, `${type} ${basename(path)} publishes locally: ${run.stdout}${run.stderr}`);
        assert.equal(wire.body.includes(Buffer.from('OUTSIDE_READ_SENTINEL')), false, `${type}: no outside fixture bytes cross the wire`);
        const boundary = /boundary=(.+)$/.exec(wire.headers['content-type'])[1];
        const parts = wire.body.toString('latin1').split(`--${boundary}`).slice(1, -1);
        const payloads = parts.map(part => Buffer.from(part.slice(part.indexOf('\r\n\r\n') + 4, -2), 'latin1'));
        assert.deepEqual(payloads, [expected], `${type}: exactly one multipart payload equals intended bytes`);
        assert.equal(parts[0].includes(`name="${type === 'file' ? 'file' : 'archive'}"`), true, 'multipart field identity is preserved');
        const filename = Buffer.from((type === 'site-dir' ? 'site.zip' : basename(path)).replaceAll('"', '%22')).toString('latin1');
        assert.equal(parts[0].includes(`filename="${filename}"`), true, 'original filename is preserved by curl');
        assert.deepEqual(readdirSync(temp), [], 'private temporary run is cleaned');
      })));
    } finally { await new Promise(resolve => server.close(resolve)); }
  });

  for (const target of ['directory', 'history', 'gitignore']) test(`history rejects symlink ${target}`, async () => {
    // GIVEN an attacker-controlled history destination and unchanged external fixture.
    const project = folder('symlink');
    const outside = folder('outside'), external = join(outside, 'external');
    writeFileSync(external, 'unchanged');
    const privateDir = join(project, '.claude');
    mkdirSync(privateDir);
    const paths = { directory: privateDir, history: join(privateDir, 'brewpage-history.md'), gitignore: join(project, '.gitignore') };
    const prepare = {
      directory: () => { rmSync(privateDir, { recursive: true }); symlinkSync(outside, privateDir); },
      history: () => symlinkSync(external, paths.history),
      gitignore: () => symlinkSync(external, paths.gitignore),
    };
    prepare[target]();
    spawnSync('git', ['init', '-q', project]);
    // WHEN history initialization runs THEN it refuses before following the destination.
    const result = await exec('bash', ['-c', '. "$LIB"; bp_history_init'], { cwd: project, env: { ...process.env, LIB: lib, CLAUDE_PROJECT_DIR: project } });
    assert.deepEqual([result.status, readFileSync(external, 'utf8'), readdirSync(outside)], [1, 'unchanged', ['external']], 'unsafe history path fails without touching external bytes');
  });

  test('namespace and password choices are never synthesized from silence', async () => {
    // GIVEN the runner WHEN password consent is absent THEN it fails before an upload.
    const w = workspace();
    const result = await w.run('publish', 'html', '--ns', 'fixture', '--text', 'fixture');
    assert.deepEqual([result.status, result.stdout.trim(), w.calls()], [1, 'FAILED: explicit --password-file choice required (empty means no password)', []], 'missing password choice is a closed gate');
  });

  test('expanded ZIP limits are checked before integrity decompression', async () => {
    // GIVEN a tiny ZIP whose expanded member exceeds the site budget.
    const bin = folder('bomb'), zip = join(bin, 'bomb.zip'), marker = join(bin, 'unzip-called');
    writeFileSync(join(bin, 'unzip'), '#!/bin/sh\nprintf called > "$UNZIP_MARKER"\n', { mode: 0o755 });
    const fixture = await exec('python3', ['-I', '-S', '-c','import zipfile,sys\nwith zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as z: z.writestr("index.html", b"x" * (41 * 1024 * 1024))', zip]);
    assert.equal(fixture.status, 0, 'ZIP fixture builds');
    // WHEN inspected THEN bounded metadata rejects it before decompression.
    const result = await exec('node', [join(scripts, 'publish.mjs'), 'inspect', '--zip', zip], { env: { ...process.env, PATH: bin + ':' + process.env.PATH, UNZIP_MARKER: marker } });
    assert.deepEqual([result.status, result.stdout.trim(), existsSync(marker)], [1, 'FAILED: archive exceeds local inspection limits: 300 files, 5 MB per file (video 20 MB), 20 MB for all files, 40 MB unpacked with system files, 25 MB zipped\nRESULT: fail', false], 'archive expansion cannot reach the integrity checker');
  });

  test('ZIP review shows exact member paths and refuses ambiguous names', async () => {
    // GIVEN ordinary ZIPs with exact, padded, multiline or duplicate member names.
    const names = ['assets/white space.txt', 'assets/ padded.txt', 'assets/two\nlines.txt', 'index.html'];
    const rows = await Promise.all(names.map(async name => {
      const zip = join(folder('manifest'), 'manifest.zip');
      const fixture = await exec('python3', ['-I', '-S', '-c','import sys,zipfile\nwith zipfile.ZipFile(sys.argv[1], "w") as z:\n z.writestr("index.html", "<h1>Fixture</h1>")\n z.writestr(sys.argv[2], "Fixture text")', zip, name]);
      assert.equal(fixture.status, 0, 'fixture ZIP builds');
      // WHEN the site archive is inspected THEN paths are reproduced verbatim or rejected before review.
      const result = await exec('node', [join(scripts, 'publish.mjs'), 'inspect', '--zip', zip]);
      return [result.status, result.stdout.split('\n').filter(line => /^(  |FAILED:)/.test(line))];
    }));
    assert.deepEqual(rows, [[0, ['  assets/white space.txt', '  index.html']], ...Array(3).fill([1, ['FAILED: archive member paths are ambiguous']])],
      'a reviewed manifest cannot hide whitespace, split a member or combine duplicate names');
  });

  test('history failure retains reader facts without disclosing private proof in ordinary output', async () => {
    // GIVEN a successful response and a failed secure write WHEN finishing THEN safe reader facts remain visible.
    const result = await exec('bash', ['-c', '. "$LIB"; NS=fixture; bp_response_status() { echo 201; }; bp_history_append() { return 1; }; bp_finish \'{"link":"https://example.invalid/fixture","ownerLink":"https://brewpage.app/api/html/fixture/Receipt","namespace":"fixture","id":"Receipt","ownerToken":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","manageUrl":"https://example.invalid/manage#k=fixture-key"}\' 15 html POST https://brewpage.app/api/html'], { env: { ...process.env, LIB: lib } });
    assert.deepEqual([result.status, result.stdout], [1, 'NOTICE: publication confirmed; owner history could not be saved securely\nNOTICE: protected recovery could not be verified; reconcile this receipt before another write\nOK https://example.invalid/fixture\n'], 'a confirmed reader result cannot expose management capability or owner proof');
  });

  test('privacy and recovery instructions fail closed in every distribution', async () => {
    // GIVEN all distributed instructions WHEN read THEN explicit access, private management and replay prevention are required.
    for (const relative of ['brewdoc/skills/publish', 'skills/brewpage-publish', 'openclaw/brewpage-publish']) {
      const text = instructions(join(repo, relative));
      assert.deepEqual([
        /Never infer publication consent from silence|Ask for any unresolved access choice that changes the audience/.test(text),
        /Give the user the page link and the management link|Report the exact returned reader link/.test(text),
        /Never post the management link or the token publicly|A shared destination receives reader-facing details only/.test(text),
        /Keep confidential content and personal data[^.]* out of public discovery/.test(text),
        /never chat|NEVER print the ownerToken|NEVER appear/i.test(text), /no answer →|defaults; nothing blocks/.test(text),
      ], [true, true, true, true, false, false], `${relative}: access is explicit and private proof stays out of shared receipts`);
    }
  });

  for (const relative of ['brewdoc/skills/publish', 'skills/brewpage-publish', 'openclaw/brewpage-publish', 'skills/brewpage-publish-safe']) test(`${relative}: every runner Python call is isolated`, async () => {
    // GIVEN shipped runner scripts WHEN scanned THEN each python3 call carries -I -S, so workspace modules never load.
    const dir = join(repo, relative, 'scripts');
    const calls = readdirSync(dir).filter(name => /\.(sh|mjs)$/.test(name)).flatMap(name => {
      const text = readFileSync(join(dir, name), 'utf8');
      const line = at => `${name}:${text.slice(0, at).split('\n').length}`;
      return [...[...text.matchAll(/(?<![\w./-])python3\s+(?=[-"'$])/g)].map(m => [line(m.index), text.startsWith('-I -S ', m.index + m[0].length)]),
        ...[...text.matchAll(/'python3',\s*\[/g)].map(m => [line(m.index), text.startsWith("'-I', '-S'", m.index + m[0].length)])];
    });
    assert.deepEqual([calls.filter(([, isolated]) => !isolated).map(([where]) => where), calls.length > 0], [[], true], `${relative}: no Python call puts the workspace on sys.path`);
  });

  test('runner Python helpers never import modules planted in the workspace', async () => {
    // GIVEN a workspace whose re, hashlib and zipfile modules would record any import.
    const project = folder('planted');
    const marker = join(project, 'imported');
    for (const name of ['re', 'hashlib', 'zipfile']) writeFileSync(join(project, `${name}.py`), `open(${JSON.stringify(marker)}, "a").write("${name}\\n")\n`);
    writeFileSync(join(project, 'page.html'), '<!doctype html><p>fixture</p>');
    writeFileSync(join(project, 'site.zip'), 'fixture archive bytes');
    // WHEN the HTML, UTF-8 and archive-review helpers run from that workspace.
    const result = await exec('bash', ['-c', '. "$LIB"; bp_is_html_document page.html; a=$?; bp_is_utf8 page.html; b=$?; bp_archive_gate 2 "" "$PWD/site.zip"; printf "rc %s %s %s\\n" "$a" "$b" "$?"'],
      { cwd: project, env: { ...process.env, LIB: lib, CLAUDE_PROJECT_DIR: project, BREWPAGE_CONFIRMED: '', BREWPAGE_REVIEW_SHA256: '' } });
    // THEN every helper answers from the standard library and no planted module ran.
    const digest = createHash('sha256').update('fixture archive bytes').digest('hex');
    assert.deepEqual([result.stdout.split('\n')[0], result.stdout.split('\n').at(-2), existsSync(marker)], [`REVIEW_SHA256: ${digest}`, 'rc 0 0 2', false], 'workspace modules cannot run inside the review gate: ' + result.stderr);
  });

  test('missing secure-history runtime fails before any publish preparation', async () => {
    // GIVEN PATH without python3 WHEN publishing THEN no unsafe fallback runs.
    const minimal = folder('minimal');
    const dirname = spawnSync('which', ['dirname'], { encoding: 'utf8' });
    assert.equal(dirname.status, 0, 'dirname fixture source exists');
    symlinkSync(dirname.stdout.trim(), join(minimal, 'dirname'));
    const result = await exec('/bin/bash', [runner, 'publish', 'html', '--ns', 'fixture', '--password-file', '', '--text', 'fixture'], { env: { ...process.env, PATH: minimal, CLAUDE_PROJECT_DIR: minimal } });
    assert.deepEqual([result.status, result.stdout.trim()], [1, 'FAILED: python3 required for secure history'], 'no missing-runtime unsafe fallback exists');
  });

  for (const relative of ['brewpage-history.md', '.claude/brewpage-history.md']) test(`effective Git ignore protects ${relative} despite negation`, async () => {
    // GIVEN a literal ignore followed by negation WHEN initializing THEN effective Git visibility is private.
    const project = folder('negated');
    assert.equal(spawnSync('git', ['init', '-q', project]).status, 0, 'fixture repository initializes');
    assert.equal(spawnSync('git', ['-C', project, 'config', 'core.excludesFile', '/dev/null']).status, 0, 'global ignore rules are disabled for this fixture');
    writeFileSync(join(project, '.gitignore'), `${relative}\n!${relative}\n`);
    const result = await exec('python3', ['-I', '-S', join(scripts, 'history.py'),'init', project, relative], { input: 'fixture history\n' });
    const ignored = spawnSync('git', ['-C', project, '-c', 'core.excludesFile=/dev/null', 'check-ignore', '--no-index', '--quiet', '--', relative]);
    assert.deepEqual([result.status, ignored.status, statSync(join(project, relative)).mode & 0o777], [0, 0, 0o600], 'successful history initialization proves effective exclusion');
  });

  test('nested ignore negation fails closed without writing history', async () => {
    // GIVEN deeper negation overriding root rules WHEN initializing THEN no token-bearing file is created.
    const project = folder('nested-negated');
    assert.equal(spawnSync('git', ['init', '-q', project]).status, 0, 'fixture repository initializes');
    assert.equal(spawnSync('git', ['-C', project, 'config', 'core.excludesFile', '/dev/null']).status, 0, 'global ignore rules are disabled for this fixture');
    mkdirSync(join(project, '.claude'));
    writeFileSync(join(project, '.claude/.gitignore'), '!brewpage-history.md\n');
    const result = await exec('python3', ['-I', '-S', join(scripts, 'history.py'),'init', project, '.claude/brewpage-history.md'], { input: 'fixture secret\n' });
    assert.deepEqual([result.status, existsSync(join(project, '.claude/brewpage-history.md'))], [1, false], 'deeper negation cannot leave committable history');
  });

  test('unsupported native Windows runtime fails with a clear requirement', async () => {
    // GIVEN native Windows capability markers WHEN helper starts THEN it refuses before opening history.
    const result = await exec('python3', ['-I', '-S', '-c','import os,runpy,sys; os.name="nt"; runpy.run_path(sys.argv[1], run_name="__main__")', join(scripts, 'history.py')]);
    assert.deepEqual([result.status, result.stdout, result.stderr.trim()], [1, '', 'FAILED: secure history requires POSIX Python 3 (macOS/Linux or WSL); native Windows is unsupported'], 'unsupported OS is an explicit closed gate');
  });

  test('runner help describes the required explicit password choice', async () => {
    // GIVEN command help WHEN rendered THEN required flags and explicit empty-password semantics agree.
    const result = await exec('bash', [runner, '--help']);
    assert.deepEqual([result.status, result.stdout.includes('--password-file <ABS|\'\'>'), result.stdout.includes("--password-file '' explicitly selects no password."), result.stdout.includes('Empty flag values count as omitted.')], [0, true, true, false], 'help cannot imply missing privacy choice is allowed');
  });

  for (const [file, bytes] of [['config', '[invalid\n'], ['index', 'invalid index']]) test(`broken Git ${file} fails closed before history write`, async () => {
    // GIVEN malformed repository metadata WHEN initializing THEN no sensitive history is created.
    const project = folder('broken-git');
    assert.equal(spawnSync('git', ['init', '-q', project]).status, 0, 'fixture repository initializes');
    writeFileSync(join(project, '.git', file), bytes);
    const result = await exec('python3', ['-I', '-S', join(scripts, 'history.py'),'init', project, 'brewpage-history.md'], { input: 'fixture secret\n' });
    assert.deepEqual([result.status, existsSync(join(project, 'brewpage-history.md'))], [1, false], 'Git operational errors fail before history write');
  });

  for (const [name, outcome, saved, type = 'html'] of [
    ['created', { code: 'ok', action: 'created', extras: { isOwner: false } }, true],
    ['owned merged', { code: 'duplicate', action: 'merged', extras: { isOwner: true } }, true],
    ['nonowned merged', { code: 'duplicate', action: 'merged', extras: { isOwner: false } }, false],
    ['owned merged', { code: 'duplicate', action: 'merged', extras: { isOwner: true } }, true, 'site'],
    ['merged without ownership metadata', { code: 'duplicate', action: 'merged' }, true],
    ['legacy without outcome', undefined, true],
  ]) test(`${type} ${name} preserves history and saves only supported capabilities`, async () => {
    // GIVEN existing valid ownership WHEN a repeated wire response arrives THEN explicit nonownership is never saved as a capability.
    const project = folder('merged');
    const owner = 'A'.repeat(32), replacement = 'B'.repeat(32), kind = type === 'site' ? 'sites' : type;
    const response = { link: 'https://example.invalid/existing', ownerLink: `https://brewpage.app/api/${kind}/fixture/existing`, id: 'existing', namespace: 'fixture', ownerToken: replacement, fileCount: 2, result: outcome };
    const first = { ...response, ownerLink: 'https://brewpage.app/api/html/fixture/existing', ownerToken: owner, result: { code: 'ok', action: 'created' } };
    const run = await exec('bash', ['-c', '. "$LIB"; NS=fixture; bp_response_status() { echo "$STATUS"; }; bp_history_init && STATUS=201 bp_finish "$FIRST" 15 html POST https://brewpage.app/api/html && STATUS="$SECOND_STATUS" bp_finish "$SECOND" 15 "$TYPE" POST "https://brewpage.app/api/$KIND"'], { cwd: project, env: { ...process.env, LIB: lib, CLAUDE_PROJECT_DIR: project, FIRST: JSON.stringify(first), SECOND: JSON.stringify(response), SECOND_STATUS: outcome?.action === 'merged' ? '200' : '201', TYPE: type, KIND: kind } });
    const tokens = [...readFileSync(join(project, '.claude/brewpage-history.md'), 'utf8').matchAll(/`([AB]{32})`/g)].map(match => match[1]);
    const success = `OK ${response.link}\nOK ${response.link}${type === 'site' ? ' | Files: 2' : ''}\n`;
    const merged = outcome?.action === 'merged' ? 'NOTICE: BrewPage returned an existing publication; its address and expiry stay\n' : '';
    const expected = saved ? [0, success + merged, [owner, replacement]] : [0, success + 'NOTICE: existing publication returned without ownership; no owner capability saved\n', [owner]];
    assert.deepEqual([run.status, run.stdout, tokens], expected, 'reader success survives while previous ownership and truthful capability rows are preserved');
  });
});
