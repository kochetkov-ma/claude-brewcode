#!/usr/bin/env node
// Shipped copies (brewdoc, skills/, openclaw/): machine-read contract of each. Content routes run on brewdoc's scripts only:
// the sync check proves the other two carry the same code, one OpenClaw publish proves its own root block.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { LIMIT_ARGS, PARALLEL, STATUS_ARGS, TEXT, TOKEN, UA, commands, fill, publishSlots, repo, skillDir, workspace, writeTree } from './harness.mjs';

const libUa = dir => /^BP_UA="(.*)"$/m.exec(readFileSync(join(dir, 'scripts/brewpage-lib.sh'), 'utf8'))?.[1];
const openclaw = join(repo, 'openclaw/brewpage-publish');
// Quoted form for a path with a space, bare form for a model that drops the quotes: one rule never covers the other.
const CLAUDE_GRANTS = ['Bash(bash "${CLAUDE_SKILL_DIR}/scripts/brewpage-run.sh" *)', 'Bash(bash ${CLAUDE_SKILL_DIR}/scripts/brewpage-run.sh *)'];
const RECIPES = ['custom-domain.md', 'ownership.md', 'page-data.md', 'publishing.md', 'reconcile.md'];
// UA per copy: ClaudeCode/<brewdoc plugin version>; OpenClaw/<ClawHub version>, bumped by hand on each ClawHub publish.
const COPIES = [
  { name: 'brewdoc', dir: skillDir, ua: UA, marker: '${CLAUDE_SKILL_DIR}', recipes: RECIPES, docs: ['../../../web/docs/src/content/docs/brewdoc/skills/publish.mdx'],
    frontmatter: ['name: publish', 'user-invocable: true', 'disable-model-invocation: false', `allowed-tools: [Read, '${CLAUDE_GRANTS.join("', '")}', AskUserQuestion]`, 'model: haiku', 'license: MIT'] },
  { name: 'skills', dir: join(repo, 'skills/brewpage-publish'), ua: UA, marker: '${CLAUDE_SKILL_DIR}', recipes: RECIPES, docs: [],
    frontmatter: ['name: brewpage-publish', `allowed-tools: Read AskUserQuestion ${CLAUDE_GRANTS.join(' ')}`, 'license: MIT'] },
  { name: 'openclaw', dir: openclaw, ua: libUa(openclaw), marker: '{baseDir}', recipes: [...RECIPES, 'rest-runner.md'], docs: [],
    frontmatter: ['name: brewpage-publish', 'homepage: https://brewpage.app', 'user-invocable: true', 'license: MIT'] },
];
const OPERATIONS = ['probe', 'limits', 'publish', 'publish', 'stage', 'publish', 'cleanup', 'preflight', 'saved', 'update', 'owner-store', 'owner-recovery', 'owner-pending', 'owner-reconcile'];
const PUBLISH_FLAGS = ['ns={ns}', 'ttl={days}', 'delivery-mode={delivery_mode}', 'password-file={password_file}'];

test('GIVEN the generated packages WHEN checked against their source THEN every byte and mode matches', () => {
  const check = spawnSync(process.execPath, [join(repo, '.codex/scripts/sync-brewpage-publish.mjs'), '--check'], { encoding: 'utf8' });
  assert.deepEqual([check.status, check.stdout, check.stderr], [0, '', ''], 'the check is a clean, non-writing read');
});

for (const copy of COPIES) {
  const read = file => readFileSync(join(copy.dir, file), 'utf8');

  test(`${copy.name}: GIVEN the shipped entry WHEN a host loads it THEN keys, tool grant and members are exact`, () => {
    const lines = read('SKILL.md').split('\n');
    const header = lines.slice(1, lines.indexOf('---', 1));
    const description = header.find(line => line.startsWith('description: ')) ?? '';
    assert.deepEqual({ frontmatter: header.filter(line => !/^(description|argument-hint): /.test(line)), members: readdirSync(join(copy.dir, 'references')).sort(),
      // Catalogs filter mixed-language descriptions; ClawHub reads the description as the declared scope.
      cyrillic: copy.name !== 'brewdoc' && /[А-Яа-яЁё]/.test(description),
      scope: copy.name !== 'openclaw' || ['owner key', 'brewpage-history.md', 'only to brewpage.app'].every(part => description.includes(part)) },
    { frontmatter: copy.frontmatter, members: copy.recipes, cyrillic: false, scope: true }, 'one scoped shell grant and no write tool');
  });

  test(`${copy.name}: GIVEN the shipped commands WHEN a model fills their slots THEN each is one inert line of the granted runner`, () => {
    const all = commands(copy.dir);
    const prefix = `bash "${copy.marker}/scripts/brewpage-run.sh" `;
    assert.deepEqual({ operations: all.map(command => command.slice(prefix.length).split(' ')[0]),
      unsafe: all.filter(command => !command.startsWith(prefix) || /[\n;&|$`()<>"\\]/.test(command.slice(prefix.length).replace(/'[^'\n]*'/g, ''))),
      publish: all.filter(command => command.startsWith(prefix + 'publish ')).map(command => [...command.matchAll(/ --([a-z-]+) '([^']*)'/g)].map(m => m[1] + '=' + m[2])),
      updates: all.filter(command => command.startsWith(prefix + 'update ')).map(command => /--target '\{target\}' --password-file ''/.test(command)) }, {
      operations: OPERATIONS, unsafe: [],
      publish: [['entry={entry}', 'path={path}'], ['entry=', 'text={content}'], ['entry=', 'run={run_id}']].map(([entry, source]) => [...PUBLISH_FLAGS.slice(0, 2), entry, ...PUBLISH_FLAGS.slice(2), source]),
      updates: [true] }, 'the runner path is quoted, no operator, quote or expansion outside a single-quoted slot');
  });

  test(`${copy.name}: GIVEN a first page without an account WHEN the steps are followed in order THEN the question about the owner key comes before anything is sent`, () => {
    const steps = [...read('SKILL.md').split('## Perform the requested work\n')[1].split('\n## ')[0].matchAll(/^\d\. \*\*(.+?):\*\* (.*)$/gm)];
    const key = steps[1]?.[2] ?? '';
    assert.deepEqual({ steps: steps.map(step => step[1]), step: ['references/ownership.md', 'publish only after the answer', 'No answer → publish nothing'].filter(part => !key.includes(part)),
      question: read('references/ownership.md').includes('“Save the new brewpage.app owner key') },
    { steps: ['Draft', 'Owner key first', 'Publish or compose and publish', 'Update'], step: [], question: true }, 'a key is never stored before the owner agreed');
  });

  test(`${copy.name}: GIVEN every curl line in scripts and docs WHEN collected THEN each sends exactly this copy's User-Agent`, () => {
    const code = ['scripts/brewpage-run.sh', 'scripts/brewpage-lib.sh'].flatMap(file => read(file).split('\n')).filter(line => /^\s*[^#\s>].*\bcurl -/.test(line));
    const docs = ['SKILL.md', 'README.md', ...copy.docs].map(read);
    const shown = docs.flatMap(text => text.split('\n')).filter(line => /\bcurl -/.test(line));
    const literals = [...docs, read('scripts/brewpage-lib.sh')].flatMap(text => [...text.matchAll(/(?:ClaudeCode|OpenClaw)\/[0-9][^"`)]*\)/g)].map(m => m[0]));
    assert.match(copy.ua, /^(ClaudeCode|OpenClaw)\/\d+\.\d+\.\d+ \(\+https:\/\/brewpage\.app\)$/, 'client/<semver> (+https://brewpage.app)');
    assert.deepEqual([libUa(copy.dir), code.length, code.filter(line => !line.includes('-A "$BP_UA"')), shown.length > 0, shown.filter(line => !line.includes(`-A "${copy.ua}"`)), [...new Set(literals)]],
      [copy.ua, 2, [], true, [], [copy.ua]], 'both live requests and every shown command');
  });
}

test('openclaw: GIVEN hostile text WHEN its own command publishes THEN the key lands in the private history at the workspace root', async () => {
  const w = workspace();
  spawnSync('git', ['init', '-q', w.project]);
  const hostile = "Fixture it's $(touch injected) `id`; && | markdown";
  const result = await w.command(fill(TEXT, publishSlots({ content: hostile }), openclaw));
  const history = join(w.project, 'brewpage-history.md');
  assert.deepEqual({ out: [result.status, result.stdout, result.stderr], sent: w.calls().map(call => [call.args[call.args.indexOf('-A') + 1], JSON.parse(call.payload)]), runs: w.runs(),
    files: readdirSync(w.project).filter(name => name !== '.git').sort().map(name => [name, statSync(join(w.project, name)).mode & 0o777]),
    keys: [history, join(w.project, 'brewpage-recovery.json')].map(path => readFileSync(path, 'utf8').split(TOKEN).length - 1),
    ignored: readFileSync(join(w.project, '.gitignore'), 'utf8') }, {
    out: [0, 'OK https://brewpage.app/my/Fixture123\nOWNER TOKEN SAVED\n', ''], sent: [[libUa(openclaw), { content: hostile }]], runs: [],
    files: [['.gitignore', 0o644], ['brewpage-history.md', 0o600], ['brewpage-recovery.json', 0o600]], keys: [1, 0],
    ignored: 'brewpage-history.md\nbrewpage-recovery.json\nbrewpage-reconciliation.json\n' }, 'no .claude folder, one private row, an empty recovery slot, all three private names ignored');
});

const HTML = '<!doctype html>\n<html><body><p>Fixture</p></body></html>\n';
const LATIN1 = Buffer.from('<!doctype html><p>caf\xe9</p>', 'latin1');
const rsvp = { collections: { rsvps: { choices: { coming: ['yes', "it's"] } } } };
const page = (format, extra = '') => `https://brewpage.app/api/html?ns=my&ttl=7&format=${format}${format === 'html' ? '&verbatim=true' : ''}${extra}`;
const FILES = 'https://brewpage.app/api/files?ns=my&ttl=7';

describe('content routes', PARALLEL, () => {
  // [file, bytes, type a caller names, --state, probed type, endpoint, payload | null = multipart upload of the exact bytes]
  for (const [file, bytes, type, state, probed, url, payload] of [
    ['page.html', HTML, 'html-file', '', 'html-file', page('html'), { content: HTML }],
    ['PAGE.HTM', HTML, 'file', '', 'html-file', page('html'), { content: HTML }],
    ['form.htm', HTML, 'html', JSON.stringify(rsvp), 'html-file', page('html'), { content: HTML, state: rsvp }],
    ['notes/REPORT.markdown', HTML, 'file', '', 'markdown', page('markdown'), { content: HTML }],
    ['notes/REPORT.MD', '# Report\n', 'html', '', 'markdown', page('markdown'), { content: '# Report\n' }],
    ['page.txt', HTML, 'file', '', 'file', FILES, null],
    ['latin1.html', LATIN1, 'html-file', '', 'html-file', FILES, null],
    ['latin1.md', LATIN1, 'html', '', 'markdown', FILES, null],
  ]) test(`GIVEN ${file} named as ${type}${state && ' with --state'} WHEN probed and published THEN it goes to ${url.split('/api/')[1].split('?')[0]} with its bytes intact`, async () => {
    const w = workspace();
    writeTree(w.project, { [file]: bytes });
    const source = join(w.project, file);
    const probe = await w.run('probe', file);
    const result = await w.run('publish', type, '--ns', 'my', '--ttl', '7', '--password-file', '', ...(state ? ['--state', state] : []), '--path', source);
    const multipart = payload === null;
    assert.deepEqual({ probe: probe.stdout.split('\n').slice(0, 3), out: [result.status, result.stdout], runs: w.runs(),
      calls: w.calls().map(call => ({ args: call.args.slice(6), payload: JSON.parse(call.payload), upload: call.upload })) }, {
      probe: ['TYPE: ' + probed, 'PATH: ' + source, 'BYTES: ' + Buffer.byteLength(bytes)], out: [0, 'OK https://brewpage.app/my/Fixture123\nOWNER TOKEN SAVED\n'], runs: [],
      calls: [{ args: [url, ...LIMIT_ARGS, ...(multipart ? ['-F', `file=@"${w.tmp}/brewpage.RUN/checked/${file}"`] : ['-H', 'Content-Type: application/json', '-d', `@${w.tmp}/brewpage.RUN/payload.json`]), ...STATUS_ARGS],
        payload, upload: multipart ? Buffer.from(bytes).toString('base64') : null }],
    }, 'the path decides the route, never the caller\'s type or the bytes of another type');
  });

  test('GIVEN inline text WHEN classified THEN only a whole document counts as HTML', async () => {
    const w = workspace();
    const rows = [['<!doctype html><p>x</p>', 0], ['\n \t<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01//EN"><p>x</p>', 0], ['<html lang="en"><body>x</body></html>', 0], ['\ufeff<HTML>\n<body>x</body></HTML>', 0],
      ['<div>fragment</div>', 1], ['<htmlfoo>not a page</htmlfoo>', 1], ['# Title\n<!doctype html>', 1], ['plain text', 1]];
    writeTree(w.at('text'), Object.fromEntries(rows.map(([content], i) => [String(i), content])));
    const result = await w.shell('. "$LIB"; for i in 0 1 2 3 4 5 6 7; do bp_is_html_document "$TEXTS/$i" && echo 0 || echo 1; done', { TEXTS: w.at('text') });
    assert.deepEqual(result.stdout.trim().split('\n').map(Number), rows.map(([, rc]) => rc), 'doctype or <html> first, after an optional BOM and whitespace');
  });

  test('GIVEN a whole document staged in chunks with loose --state WHEN published THEN the rejoined page and one compact state go out', async () => {
    const w = workspace();
    const id = (await w.run('stage', '--run', '', '--text', '<!doctype html>')).stdout.split('\n')[0].replace('RUN: ', '');
    await w.run('stage', '--run', id, '--text', '<p>x</p>');
    const result = await w.run('publish', 'html', '--ns', 'my', '--ttl', '7', '--password-file', '', '--state', ' {"collections": {"g": {"mode": "shared"}}} ', '--run', id);
    assert.deepEqual([result.status, w.calls().map(call => [call.args[6], JSON.parse(call.payload)]), w.runs()],
      [0, [[page('html'), { content: '<!doctype html>\n<p>x</p>', state: { collections: { g: { mode: 'shared' } } } }]], []], 'staged documents are detected too');
  });

  test('GIVEN a site with --state WHEN published THEN the state is one literal form field', async () => {
    const w = workspace();
    writeTree(w.at('site'), { 'index.html': HTML });
    const result = await w.run('publish', 'site-dir', '--ns', 'my', '--password-file', '', '--state', '{ }', '--path', w.at('site'));
    assert.deepEqual([w.calls().map(call => call.args.slice(-4)), w.runs()], [[['--form-string', 'state={}', ...STATUS_ARGS]], []], 'never parsed as a file reference: ' + result.stdout);
  });

  test('GIVEN input a type cannot carry WHEN publishing THEN it is refused before any upload', async () => {
    const w = workspace();
    writeTree(w.project, { 'notes.txt': 'x' });
    const notes = join(w.project, 'notes.txt');
    const object = 'FAILED: --state must be one JSON object, e.g. {}\n';
    const rows = [
      ['html', ['--state', '[]', '--text', HTML], object], ['html', ['--state', '{} {}', '--text', HTML], object],
      ['file', ['--state', '{}', '--path', notes], 'FAILED: --state applies to UTF-8 HTML pages and sites only\n'],
      ['html-file', ['--path', notes], 'FAILED: html-file takes a .html or .htm --path\n'],
    ];
    const outcomes = await Promise.all(rows.map(async ([type, args]) => { const r = await w.run('publish', type, '--ns', 'my', '--password-file', '', ...args); return [r.status, r.stdout]; }));
    assert.deepEqual([outcomes, w.calls(), w.runs(), existsSync(w.history)], [rows.map(([, , message]) => [1, message]), [], [], false], 'no request, no run dir, no history file');
  });
});
