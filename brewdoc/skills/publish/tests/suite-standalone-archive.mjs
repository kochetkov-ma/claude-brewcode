#!/usr/bin/env node
// Site archives end to end through brewpage-run.sh: real zip/unzip, real curl to a loopback server, every refusal before curl.
// The copies' scripts are byte-equal or differ only in the history root (suite-standalone.mjs), so one copy runs here.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { PARALLEL, UA, executable, exec, fill, folder, publishSlots, receipt, workspace, writeTree } from './harness.mjs';

const PRIVATE = ['.env', '.env.local', '.git/config', 'node_modules/pkg.js', '.DS_Store', 'Thumbs.db', '.idea/workspace.xml', '.vscode/settings.json', '.cache/build.json', 'site.css.map',
  'brewpage-history.md', '.claude/brewpage-history.md', 'brewpage-recovery.json', '.claude/brewpage-recovery.json', 'brewpage-recovery.txt', 'brewpage-reconciliation.json'];
const KEPT = { 'index.html': '<h1>home</h1>', 'assets/site.css': 'body{color:#111}', 'nested/about.html': '<h1>about</h1>', 'build.log': 'kept' };
const NOT_VERIFIED = 'RESULT: fail\nFAILED: archive not verified (publish.mjs exit 1) — nothing was uploaded\n';
const realCurl = process.env.BREWPAGE_TEST_REAL_CURL || spawnSync('sh', ['-c', 'command -v curl'], { encoding: 'utf8' }).stdout.trim();
// The shipped path command with its anonymous flag, as a model runs it.
const site = (path, type = 'site-dir', extra = {}) => {
  const command = fill(" publish {type} --ns '{ns}' --ttl '{days}' --entry '{entry}'", publishSlots({ type, ns: 'fixture', days: '7', entry: '', path, ...extra }));
  return { ...command, code: command.code + ' --anonymous' };
};
const zipped = (dir, members) => {
  const archive = dir + '.zip';
  assert.equal(spawnSync('zip', ['-q', archive, ...members], { cwd: dir }).status, 0, 'GIVEN a valid fixture archive');
  return archive;
};

describe('site archives', PARALLEL, () => {
  const requests = new Map();
  let server;
  before(async () => {
    server = createServer((request, reply) => {
      const chunks = [];
      request.on('data', chunk => chunks.push(chunk));
      request.on('end', () => {
        const url = new URL(request.url, 'http://loopback');
        const ns = url.searchParams.get('ns');
        requests.set(ns, { url: request.url, query: Object.fromEntries(url.searchParams), ua: request.headers['user-agent'], mode: request.headers['x-delivery-mode'], body: Buffer.concat(chunks) });
        reply.writeHead(201, { 'Content-Type': 'application/json' });
        reply.end(JSON.stringify(receipt({ fileCount: 1 }, 'sites', ns)));
      });
    });
    await new Promise(listening => server.listen(0, '127.0.0.1', listening));
  });
  after(() => new Promise(closed => server.close(closed)));
  // Real curl; only the origin moves to the loopback server.
  const loopback = () => {
    const w = workspace({ curl: '#!/bin/bash\nargs=()\nfor a in "$@"; do args+=("${a/#https:\\/\\/brewpage.app/$ENDPOINT}"); done\nexec "$REAL_CURL" --disable --proxy "" "${args[@]}"\n' });
    Object.assign(w.env, { ENDPOINT: `http://127.0.0.1:${server.address().port}`, REAL_CURL: realCurl });
    return w;
  };

  for (const [kind, entry] of [['site-dir', 'pages/A & B.html'], ['site-zip', "pages/quote'$(touch injected)`id`.html"]]) {
    test(`GIVEN ${kind} with the hostile entry ${entry} WHEN published through real curl THEN one encoded query value and real ZIP bytes arrive`, async () => {
      const w = loopback();
      const ns = 'entry-' + kind;
      const dir = join(folder('site'), 'pages-site');
      writeTree(dir, { [entry]: '<h1>entry fixture</h1>' });
      const result = await w.command(site(kind === 'site-zip' ? zipped(dir, ['-r', '.']) : dir, kind, { ns }));
      // jq 1.6 and 1.7 encode a different set of marks, so the raw URL is checked for structure and the query for its decoded value.
      const { body, url, ...request } = requests.get(ns);
      assert.deepEqual({ out: [result.status, result.stdout.split('\n').filter(line => /^(ENTRY|OK) ?/.test(line))], request, path: url.replace(/entry=[A-Za-z0-9%.!*'()_~-]+$/, 'entry='), zip: body.includes(Buffer.from('PK\x03\x04')),
        injected: existsSync(join(w.project, 'injected')), runs: w.runs() }, {
        out: [0, ['ENTRY: ' + entry, `OK https://brewpage.app/${ns}/Fixture123 | Files: 1`]],
        request: { query: { ns, ttl: '7', entry }, ua: UA, mode: undefined }, path: `/api/sites?ns=${ns}&ttl=7&entry=`, zip: true, injected: false, runs: [],
      }, 'every entry character survives the URL and nothing in it executes');
    });
  }

  test('GIVEN a built directory with private and irrelevant files WHEN published THEN exactly the kept files arrive intact', async () => {
    const w = loopback();
    const dir = join(folder('site'), 'built site');
    writeTree(dir, { ...Object.fromEntries(PRIVATE.flatMap(name => [name, 'nested/' + name]).map(name => [name, 'private fixture'])), ...KEPT });
    const result = await w.command(site(dir, 'site-dir', { ns: 'built', delivery_mode: 'subdomain' }));
    const { body, ua, mode } = requests.get('built');
    const archive = w.at('received.zip');
    writeFileSync(archive, body.subarray(body.indexOf('PK\x03\x04'), body.lastIndexOf('PK\x05\x06') + 22));
    const listed = (await exec('unzip', ['-Z1', archive])).stdout.trim().split('\n').filter(name => !name.endsWith('/'));
    const bytes = await Promise.all(listed.map(async name => [name, (await exec('unzip', ['-p', archive, name])).stdout]));
    assert.deepEqual({ status: result.status, received: Object.fromEntries(bytes), ua, mode, runs: w.runs(), source: readFileSync(join(dir, '.env'), 'utf8') },
      { status: 0, received: KEPT, ua: UA, mode: 'subdomain', runs: [], source: 'private fixture' }, 'owner history, recovery and credentials never leave the machine and the source stays untouched');
  });

  test('GIVEN an owner store or credential file, alone or inside a ZIP WHEN selected THEN it is refused before curl', async () => {
    const dir = join(folder('site'), 'protected');
    const names = ['brewpage-history.md', 'brewpage-recovery.json', '.claude/.credentials.json', 'brewpage-reconciliation.json'];
    writeTree(dir, Object.fromEntries([['index.html', '<p>Fixture</p>'], ...names.map(name => [name, 'synthetic private fixture'])]));
    const inputs = names.flatMap((name, i) => {
      writeTree(dir + i, { 'index.html': '<p>Fixture</p>', [name]: 'synthetic private fixture' });
      return [['file', join(dir, name)], ['site-zip', zipped(dir + i, ['index.html', name])]];
    });
    const w = workspace();
    const outcomes = await Promise.all(inputs.map(async ([type, path]) => { const r = await w.command(site(path, type)); return [r.status, /reserved credential input/.test(r.stdout + r.stderr)]; }));
    assert.deepEqual([outcomes, w.calls(), w.runs()], [inputs.map(() => [1, true]), [], []], 'nothing sent, no run dir left');
  });

  test('GIVEN an explicit entry with a space and an ampersand WHEN publishing THEN the slot check refuses it first', async () => {
    const w = workspace();
    writeTree(w.at('site'), { 'pages/A & B.html': '<h1>x</h1>' });
    const result = await w.command(site(w.at('site'), 'site-dir', { entry: 'pages/A & B.html' }));
    assert.deepEqual([result.status, result.stdout, w.calls(), w.runs()], [1, 'FAILED: entry must be a plain relative file name\n', [], []], 'nothing packed or sent');
  });

  // Fake `zip -q -X -@ <out>`. Unread stdin is amplified past the pipe buffer by a preload, so EPIPE is the real OS error.
  const amplify = join(folder('preload'), 'amplify-zip-input.cjs');
  writeFileSync(amplify, `const cp=require('node:child_process'),run=cp.spawn;
cp.spawn=(bin,args,options)=>{const child=run(bin,args,options);if(bin==='zip'){const end=child.stdin.end.bind(child.stdin);child.stdin.end=input=>end(input.repeat(Math.ceil(2097152/input.length)));}return child;};
require('node:module').syncBuiltinESMExports();\n`);
  const unread = { NODE_OPTIONS: `--require=${amplify}` };
  for (const [failure, zip, message, env] of [
    ['fails after a partial write', 'cat > /dev/null\nprintf partial > "$4"\nexit 3', 'FAILED: zip exited 3 — no archive produced'],
    ['reports success with an empty archive', 'cat > /dev/null\n: > "$4"', 'FAILED: zip produced no usable archive'],
    ['reports success with a corrupt archive', 'cat > /dev/null\nprintf invalid > "$4"', 'FAILED: archive has no valid central directory'],
    ['exits 0 without reading the list', 'exit 0', 'FAILED: zip failed (EPIPE) — no archive produced', unread],
    ['exits 3 without reading the list', 'exit 3', 'FAILED: zip exited 3 — no archive produced', unread],
  ]) test(`GIVEN zip ${failure} WHEN publishing THEN the real cause is named and nothing uploads`, async () => {
    const w = workspace();
    executable(w.at('bin'), 'zip', `#!/bin/bash\n${zip}\n`);
    writeTree(w.at('site'), { 'index.html': '<h1>x</h1>' });
    const result = await w.command(site(w.at('site')), env);
    assert.deepEqual([result.status, result.stdout, w.calls(), w.runs()], [1, `${message}\n${NOT_VERIFIED}`, [], []], 'curl never runs and the run dir goes');
  });
});
