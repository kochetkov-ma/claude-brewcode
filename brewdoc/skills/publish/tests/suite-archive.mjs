#!/usr/bin/env node
// `publish.mjs pack`: only allowlisted files enter the archive, and only a verified archive exists afterwards. Real zip/unzip.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { PARALLEL, exec, executable, folder, scripts, writeTree } from './harness.mjs';

const publish = join(scripts, 'publish.mjs');
/** One site dir and one output path per call; `bin` holds fake tools that win on PATH, `path` replaces PATH behind them. */
async function pack(files, { flags = [], bin = {}, path = process.env.PATH, before } = {}) {
  const home = folder('pack');
  const site = join(home, 'site'), out = join(home, 'out.zip');
  mkdirSync(site); mkdirSync(join(home, 'bin'));
  writeTree(site, files);
  for (const [name, source] of Object.entries(bin)) executable(join(home, 'bin'), name, `#!/bin/sh\n${source}\n`);
  if (before !== undefined) writeFileSync(out, before);
  const result = await exec(process.execPath, [publish, 'pack', '--dir', site, '--out', out, ...flags.map(flag => flag.replace('SITE', site))],
    { env: { ...process.env, PATH: join(home, 'bin') + ':' + path } });
  const field = name => result.stdout.match(new RegExp(`^${name}: (.*)$`, 'm'))?.[1] ?? null;
  const listed = existsSync(out) ? (await exec('unzip', ['-Z1', out])).stdout.split('\n').filter(name => name && !name.endsWith('/')).sort() : null;
  return { site, out, result, field, listed, manifest: result.stdout.split('\n').filter(line => line.startsWith('  ')).map(line => line.slice(2)) };
}
const refused = message => [1, `FAILED: ${message}\nRESULT: fail\n`, null];

const SITE = { 'index.html': '<h1>home</h1>', 'about.html': '<h1>about</h1>', 'css/site.css': 'body{color:#111}', 'assets/logo.png': 'PNGDATA', 'deep/nested/page.html': '<p>deep</p>', 'notes.txt': 'release notes' };
const OVER_5_MB = Buffer.alloc(5 * 1024 * 1024 + 1);
const EXCLUDED = { '.env': 'API_KEY=sk-live-000', '.git/config': '[core]\n', '.DS_Store': 'junk', 'node_modules/pkg.js': 'module.exports=1', 'app.js.map': '{"version":3}', 'build.sh': 'echo build' };

describe('pack', PARALLEL, () => {
  test('GIVEN a project folder and a stale 0-byte output WHEN packed THEN manifest and archive hold exactly the publishable files', async () => {
    const packed = await pack({ ...SITE, ...EXCLUDED }, { before: '' });
    const kept = Object.keys(SITE).sort();
    assert.deepEqual({ status: packed.result.status, manifest: packed.manifest, listed: packed.listed, fields: ['FILES', 'BYTES', 'ENTRY', 'SKIPPED', 'RESULT'].map(packed.field) }, {
      status: 0, manifest: kept, listed: kept,
      fields: ['6', String(statSync(packed.out).size), 'index.html', '6 (.DS_Store, .git, app.js.map, build.sh, node_modules, 1 protected credential inputs)', 'ok'],
    }, 'no .env, .git or node_modules entry, and the protected one is counted without its name');
  });

  test('GIVEN owner history, recovery and selected secret files in the folder WHEN packed THEN neither names nor bytes leave it', async () => {
    const secrets = ['BREWPAGE-HISTORY.MD', 'nested/brewpage-recovery.txt', 'secret-read-input.txt', 'nested/external-proof.txt'];
    const packed = await pack({ 'index.html': '<h1>Only public bytes</h1>', ...Object.fromEntries(secrets.map(name => [name, 'FIXTURE_CREDENTIAL'])) },
      { flags: ['--password-file', 'SITE/' + secrets[2], '--exclude-file', 'SITE/' + secrets[3]] });
    const bytes = await exec('unzip', ['-p', packed.out]);
    assert.deepEqual([packed.result.status, packed.listed, bytes.stdout, secrets.filter(name => packed.result.stdout.includes(name))], [0, ['index.html'], '<h1>Only public bytes</h1>', []],
      'reserved names and the operation\'s own secret inputs are excluded and not disclosed');
  });

  for (const [name, files, flags, kept, entry] of [
    ['an explicit entry', { 'index.html': 'i', 'about.html': 'a' }, ['--entry', 'about.html'], ['about.html', 'index.html'], 'about.html'],
    ['root .well-known and hidden or system files', { 'index.html': 'i', '.well-known/security.txt': 's', '.well-known/.hidden.txt': 'h', 'sub/.well-known/x.txt': 'x', '__MACOSX/._index.html': 'm' }, [], ['.well-known/security.txt', 'index.html'], 'index.html'],
    ['bare .well-known files', { 'index.html': 'i', '.well-known/apple-app-site-association': '{}', 'sub/README': 'r' }, [], ['.well-known/apple-app-site-association', 'index.html'], 'index.html'],
    ['no index', { 'a/deep/first.html': 'a', 'z.html': 'z', 'b/page.html': 'b' }, [], ['a/deep/first.html', 'b/page.html', 'z.html'], 'z.html'],
    ['no index and equal depth', { 'docs/b.html': 'b', 'app/a.htm': 'a', 'x/y/c.html': 'c' }, [], ['app/a.htm', 'docs/b.html', 'x/y/c.html'], 'app/a.htm'],
    ['a video over the limit of other files', { 'index.html': 'i', 'clip.MP4': OVER_5_MB }, [], ['clip.MP4', 'index.html'], 'index.html'],
    ['an uppercase index', { 'INDEX.HTML': 'i', 'about.html': 'a' }, [], ['INDEX.HTML', 'about.html'], 'INDEX.HTML'],
  ]) test(`GIVEN ${name} WHEN packed THEN files and entry follow the server rules`, async () => {
    const packed = await pack(files, { flags });
    assert.deepEqual([packed.result.status, packed.listed, packed.field('ENTRY')], [0, kept, entry], 'the shallowest, then first HTML wins without index.html');
  });

  test('GIVEN a kept file with a sensitive name WHEN packed THEN it is named and waits for confirmation', async () => {
    const packed = await pack({ 'index.html': '<h1>hi</h1>', 'secrets.json': '{"k":"v"}' });
    assert.deepEqual([packed.result.status, packed.field('RESULT'), packed.field('SENSITIVE'), packed.listed], [2, 'confirm', 'secrets.json', ['index.html', 'secrets.json']], 'the archive is verified, only the upload waits');
  });

  // Runner-level zip failures (exit code, empty or corrupt archive, EPIPE) are in suite-standalone-archive.mjs.
  const toolless = folder('no-tool'); mkdirSync(join(toolless, 'zip'));
  const manyNames = count => Object.fromEntries(Array.from({ length: count }, (_, i) => [`p${i}.html`, 'x']));
  for (const [name, files, options, expected] of [
    ['a missing entry', SITE, { flags: ['--entry', 'missing.html'] }, refused('entry "missing.html" is not in the archive')],
    ['a traversal entry', SITE, { flags: ['--entry', '../../etc/passwd'] }, refused('entry "../../etc/passwd" is not a plain relative file name')],
    ['no HTML', { 'readme.txt': 'no pages here' }, {}, refused('no .html file in the bundle — refusing to guess an entry file')],
    ['only excluded files', { '.git/HEAD': 'ref: x' }, {}, refused('no publishable files under SITE after the allowlist filter')],
    ['more files than the site limit', manyNames(301), {}, refused('site is over a BrewPage limit: 301 files, at most 300')],
    ['a file over the size limit', { 'index.html': 'i', 'data.bin': OVER_5_MB }, {}, refused('site is over a BrewPage limit: data.bin is 5.1 MB, at most 5 MB')],
    ['files that are too much together', Object.fromEntries([['index.html', 'i'], ...'abcde'.split('').map(name => [name + '.bin', Buffer.alloc(5 * 1024 * 1024)])]), {}, refused('site is over a BrewPage limit: 25.1 MB in total, at most 20 MB')],
    ['no zip but a directory of that name on PATH', SITE, { path: toolless }, refused('zip required')],
    ['a zip killed by a signal', SITE, { bin: { zip: 'cat > /dev/null\nkill -9 $$' } }, refused('zip killed by SIGKILL — no archive produced')],
    ['an unzip killed by a signal', SITE, { bin: { unzip: 'kill -9 $$' } }, refused('archive could not be checked: unzip killed by SIGKILL')],
  ]) test(`GIVEN ${name} WHEN packed THEN it fails with its cause and leaves no archive`, async () => {
    const packed = await pack(files, options);
    assert.deepEqual([packed.result.status, packed.result.stdout.replaceAll(packed.site, 'SITE'), packed.listed], expected, 'nothing uploadable remains');
  });

  test('GIVEN the largest allowed manifest and a reader that stalls WHEN inspected THEN no byte of the review list is lost', async () => {
    // GIVEN 300 members, the site limit, with 754-byte paths: 226 KB of names against a 64 KB pipe.
    const deep = `p/${'a'.repeat(250)}/${'b'.repeat(250)}`;
    const names = ['index.html', ...Array.from({ length: 299 }, (_, i) => `${deep}/${String(i).padStart(5, '0')}${'c'.repeat(240)}.html`)];
    const packed = await pack(Object.fromEntries(names.map(name => [name, 'x'])));
    const slow = await new Promise((done, fail) => {
      const child = spawn(process.execPath, [publish, 'inspect', '--zip', packed.out], { stdio: ['ignore', 'pipe', 'inherit'] });
      const chunks = [];
      child.stdout.on('data', chunk => chunks.push(chunk)).pause();
      setTimeout(() => child.stdout.resume(), 1000);
      child.on('error', fail);
      child.on('close', status => done([status, Buffer.concat(chunks).toString('utf8')]));
    });
    const expected = `ARCHIVE MANIFEST — out.zip\n${names.sort().map(name => `  ${name}\n`).join('')}FILES: 300\nBYTES: ${statSync(packed.out).size}\nENTRY: index.html\nSKIPPED: 0\nRESULT: ok\n`;
    assert.ok(Buffer.byteLength(expected) > 131072, 'GIVEN the manifest is larger than two pipe buffers');
    assert.deepEqual([packed.result.stdout === expected, slow[0], slow[1].length, slow[1] === expected], [true, 0, expected.length, true], 'the lagging reader gets the same manifest');
  });
});
