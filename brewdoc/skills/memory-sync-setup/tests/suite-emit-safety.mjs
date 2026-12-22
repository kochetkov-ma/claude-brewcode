#!/usr/bin/env node
// generate.sh on scratch projects: what it writes, what it never touches, what it reports. GENERATE_SH=<path> runs another copy.
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const GEN = process.env.GENERATE_SH || join(DIR, 'scripts/generate.sh');
const REFS = join(DIR, 'references');
const STATUS = join(DIR, '../../../brewcode/skills/setup-status/scripts/setup-status.mjs'), VALIDATE = join(DIR, '../../../brewcode/scripts/validate-skill.sh');
const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'memory-sync-emit-')));
const MS = '.claude/skills/memory-sync', SKILL = `${MS}/SKILL.md`, PARKED = `${SKILL}.disabled`, CARD = `${MS}/references/project.md`;
const NAMES = ['writer.md', 'checker.md', 'docs-guide.md', 'memory-guide.md', 'agent-audit.md', 'prompting-guide.md', 'hard-sync.md', 'verify.sh', 'SKILL.md'];
const at = (n) => (n === 'SKILL.md' ? SKILL : `${MS}/${n === 'verify.sh' ? 'scripts' : 'references'}/${n}`);
const shipped = (n) => readFileSync(join(REFS, n === 'SKILL.md' ? 'SKILL.md.template' : n), 'utf8');
const LINE = 'After every finished large task run `/memory-sync`.', LINE_AGENTS = LINE.replace(/\.$/, ' (Claude Code only).');
const ABSENT = '(ABSENT)', SKIP = '.claude/setup-skip.txt', REMOVED = 'memory-sync-setup removed DATE\n';

const exec = (cmd, args, { input = '', ...opts }) => new Promise((done) => {
  const child = execFile(cmd, args, { ...opts, encoding: 'utf8' }, (e, stdout, stderr) => done({ code: e ? e.code ?? e.signal : 0, out: `${stdout}${stderr}` }));
  child.stdin.on('error', () => {}); // a refusal may close the input unread
  child.stdin.end(input);
});
const undated = (text) => text.replace(/^last_updated: .*$/m, 'last_updated: "DATE"').replace(/^(memory-sync-setup removed )\d{4}-\d\d-\d\d$/gm, '$1DATE');
// Every file below a folder with its text; the day of the run and a link target in a neutral form.
const tree = (root, skip = /^\.git\//) => Object.fromEntries(readdirSync(root, { recursive: true }).map(String).sort()
  .filter((f) => !skip.test(f) && !lstatSync(join(root, f)).isDirectory())
  .map((f) => [f, lstatSync(join(root, f)).isSymbolicLink() ? `-> ${readlinkSync(join(root, f))}` : undated(readFileSync(join(root, f), 'utf8'))]));

// One scratch project with its own HOME and TMPDIR: neither the host profile nor a global gitignore counts, a killed run leaves nothing behind.
let count = 0;
function project(files = {}, { git = false } = {}) {
  const top = join(BASE, `p${++count}`), root = join(top, 'Проект repo'), home = join(top, 'home'), TMPDIR = join(top, 'tmp');
  mkdirSync(home, { recursive: true }); mkdirSync(root); mkdirSync(TMPDIR);
  const { PATH } = process.env;
  const env = { PATH, TMPDIR, HOME: home, GIT_CONFIG_NOSYSTEM: '1', CLAUDE_PROJECT_DIR: root };
  const p = {
    root, home, env, gen: GEN,
    at: (f) => join(root, f),
    has: (f) => existsSync(join(root, f)),
    read: (f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : ABSENT),
    write(f, body) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), body); },
    edit(f, change) { p.write(f, change(p.read(f))); },
    drop: (f) => rmSync(join(root, f)),
    git: (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, env, stdio: 'ignore' }),
    commit() { p.git('add', '-Af'); p.git('commit', '-qm', 'x'); },
    run: (mode, input = '', more = {}, cwd = root) => exec('bash', [p.gen, ...(Array.isArray(mode) ? mode : mode.split(' '))], { cwd, env: { ...env, ...more }, input }),
  };
  for (const [f, body] of Object.entries(files)) p.write(f, body);
  if (git) p.git('init', '-q', '-b', 'trunk');
  return p;
}
const card = (docs = 'context only', rows = '', facts = '| Лимит 5 MB 🚀 | `cat src/limits.js` |') => `# What /memory-sync knows about this project

Documentation: ${docs}

## Files

| Files | Treatment | Owner | Why |
|---|---|---|---|
${rows}
## Facts

| Claim | How to verify |
|---|---|
${facts}
`;
const install = async (files = { 'CLAUDE.md': '# Проект\n' }, opts, text = card()) => { const p = project(files, opts); await p.run('emit', text); return p; };
const lines = (out, re) => out.split('\n').filter((l) => re.test(l));
const key = (p, k) => new RegExp(`^${k}: "?([^"\\n]*)`, 'm').exec(p.read(CARD))?.[1] ?? ABSENT;
const crc = (text) => execFileSync('cksum', { input: text.replace(/^<!-- brewcode-meta: .*\n/m, ''), encoding: 'utf8' }).split(' ')[0];

// Another release of the plugin: its texts hold one more line, its stamps say `version`.
function release(version, names = NAMES) {
  const root = join(BASE, `release-${version}-${names.length}`), skill = join(root, 'skills/memory-sync-setup');
  if (existsSync(root)) return { gen: join(skill, 'scripts/generate.sh'), text: (n) => readFileSync(join(skill, 'references', n === 'SKILL.md' ? 'SKILL.md.template' : n), 'utf8') };
  mkdirSync(join(skill, 'scripts'), { recursive: true }); mkdirSync(join(root, '.claude-plugin'));
  writeFileSync(join(root, '.claude-plugin/plugin.json'), JSON.stringify({ version }));
  cpSync(REFS, join(skill, 'references'), { recursive: true }); cpSync(GEN, join(skill, 'scripts/generate.sh')); cpSync(join(DIR, 'SKILL.md'), join(skill, 'SKILL.md'));
  const stamp = (f, more = '') => writeFileSync(f, `${readFileSync(f, 'utf8').replace(/( content_|: )version=\S+/g, `$1version=${version}`)}${more}`);
  stamp(join(skill, 'SKILL.md'));
  for (const n of NAMES) stamp(join(skill, 'references', n === 'SKILL.md' ? 'SKILL.md.template' : n), names.includes(n) ? `# text of ${version}\n` : '');
  return release(version, names);
}

const cases = [];
const test = (name, body) => cases.push([name, body]);

// ── install ─────────────────────────────────────────────────────────────────────
test('GIVEN a text WHEN emit THEN our files byte for byte, project.md with its keys, the line, a clean validate and status, `current` in setup-status, and a skill that our validator passes', async () => {
  const p = project({ 'CLAUDE.md': '# Проект\n', 'src/limits.js': '' }, { git: true }), emit = await p.run('emit', card());
  const validate = await p.run('validate'), status = await p.run('status');
  const setups = await exec('node', [STATUS, '--project', p.root, 'memory-sync-setup'], { cwd: p.root, env: { ...p.env, CLAUDE_CONFIG_DIR: p.home } });
  const skill = await exec('sh', [VALIDATE, p.at(MS)], { cwd: p.root, env: p.env });
  const sums = NAMES.map((n) => `${n}:${crc(shipped(n))}`).join(' ');
  return [
    [emit, tree(p.root), validate, lines(status.out, /^(INSTALLED|BODY|DOCUMENTATION|MEMORY|LINE|FILE|DRIFT|VERDICT)/), / (\w+) \| [\d.]+ \| [\d.]+ \|/.exec(setups.out)?.[1], skill.code, / 0 failed, 0 warned/.test(skill.out)],
    [{ code: 0, out: `${[CARD, ...NAMES.map(at)].map((f) => `WROTE ${f}\n`).join('')}LINE added: CLAUDE.md\nNOTE CLAUDE.md is not in Git: the line counts in this checkout only\n` },
      Object.fromEntries([['CLAUDE.md', `# Проект\n\n${LINE}\n`], ['src/limits.js', ''], ...NAMES.map((n) => [at(n), shipped(n)]),
        [CARD, `---\nclaude_line: "CLAUDE.md"\ndoc_type: llm\ngenerated_by: "brewdoc:memory-sync-setup"\nlast_updated: "DATE"\nfiles_cksum: "${sums}"\n---\n${card()}`]].sort(([a], [b]) => (a < b ? -1 : 1))),
      { code: 0, out: '✅ validate PASSED\n' },
      ['INSTALLED=yes', 'BODY=new', 'DOCUMENTATION=context only', 'MEMORY=out', `LINE is there: CLAUDE.md:3:${LINE}`, ...NAMES.map((n) => `FILE ${n}=ok`), 'VERDICT=IN SYNC'], 'current', 0, true]];
});
for (const [what, prepare, mode, input, says] of [
  ['a live install', () => {}, 'emit', card(), /exists: use upgrade/],
  ['a parked install', (p) => p.run('disable'), 'emit', card(), /disabled, not missing/],
  ['a parked install', (p) => p.run('disable'), 'update', '', /disabled, not missing/],
  ['a live install', () => {}, 'emit old', card(), /exists: use upgrade/],
  ['a live install', () => {}, 'emit again', '\n  \n', /no text on standard input/],
  ['a live install', () => {}, 'update nothing.md', '', /not a file of this setup/],
  ['a live install', () => {}, 'update keep', '', /does not have the old form/],
  ['an install without project.md', (p) => p.drop(CARD), 'update', '', /project\.md is missing/],
  ['nothing', (p) => p.run('purge'), 'emit', '', /no text on standard input/],
  ['nothing', (p) => p.run('purge'), 'emit old', card(), /no \S+ of the old form: use emit/],
]) test(`GIVEN ${what} WHEN ${mode} with ${input.trim() ? 'a text' : 'no text'} THEN it refuses and no byte moves`, async () => {
  const p = await install();
  await prepare(p);
  const before = tree(p.root), r = await p.run(mode, input);
  return [[r.code, says.test(r.out), tree(p.root)], [1, true, before]];
});
test('GIVEN what is left of an install, one reference edited, project.md of the owner, the line deleted by him WHEN status and emit THEN it is completed, both texts stay and the line stays out', async () => {
  const p = await install();
  p.drop(SKILL); p.drop(at('verify.sh')); p.edit(at('memory-guide.md'), (s) => `${s}mine\n`); p.edit(CARD, (s) => `${s}mine\n`); p.edit(CARD, (s) => s.replace(/^claude_line.*$/m, 'claude_line: "removed"')); p.write('CLAUDE.md', '# Проект\n'); p.write(`${MS}/notes.md`, 'n\n');
  const status = await p.run('status'), emit = await p.run('emit', card('included')), kept = p.read(CARD);
  return [[lines(status.out, /^(INSTALLED|LEFT)/), emit.code, lines(emit.out, /^KEPT/).map((l) => l.split(' (')[0]), kept.endsWith(`${card()}mine\n`), lines(emit.out, /^LINE/), p.read('CLAUDE.md'), p.read(at('memory-guide.md')), p.read(`${MS}/notes.md`), (await p.run('validate')).code],
    [['INSTALLED=no', `LEFT=project.md ${NAMES.slice(0, 7).join(' ')} (install completes it and keeps edited files)`], 0, [`KEPT ${CARD}`, `KEPT ${at('memory-guide.md')}`], true, ['LINE removed by you: it stays out'], '# Проект\n', `${shipped('memory-guide.md')}mine\n`, 'n\n', 0]];
});
test('GIVEN an install WHEN more, then emit again with a frontmatter of its own THEN the text grows, then is replaced, and the keys of the script stay', async () => {
  const p = await install(), head = () => p.read(CARD).split('\n---\n')[0], before = head();
  const more = await p.run('more', '---\n\n## House rules\n\n---\n'), grown = p.read(CARD);
  const again = await p.run('emit again', `---\nfoo: bar\nclaude_line: "removed"\n---\n${card('included')}`);
  return [[more.code, grown, again.code, p.read(CARD)], [0, `${before}\n---\n${card()}\n---\n\n## House rules\n\n---\n`, 0, `${before}\n---\n${card('included')}`]];
});

// ── a body of the old form ──────────────────────────────────────────────────────
const OLD_BODY = ['---', 'name: memory-sync', 'description: "Syncs Проект"', 'disable-model-invocation: true', 'doc_type: llm', 'version: "7.0.0"', 'content_version: "7.0.0"', 'generated_by: "brewdoc:memory-sync-setup"',
  'last_updated: "2026-01-01"', 'surface_files: "3 files"', '---', '# Memory Sync', '', 'Read `references/memory-guide.md`, then `src/оплата.ts` and `src/limits.js`; `src/оплата.ts` never; ` `.', '', 'last line `make sync` without newline'].join('\n');
const OLD_CARD = card('context only', '', '| limits | `cat src/limits.js` |');
const oldInstall = (opts, files = {}) => project({ 'CLAUDE.md': '# П\n', [SKILL]: OLD_BODY, [at('memory-guide.md')]: 'text of 7.0\n', [at('hard-sync.md')]: 'my tables\n', [at('verify.sh')]: 'old script\n', ...files }, opts);
const withSums = (p) => p.edit(SKILL, (s) => s.replace('surface_files', `refs_cksum: "memory-guide.md:${crc('text of 7.0\n')} hard-sync.md:1"\nsurface_files`));
const NOT_TAKEN = ['NOT-TAKEN disable-model-invocation: true', 'NOT-TAKEN src/оплата.ts', 'NOT-TAKEN make sync'];
for (const [what, git, prepare, state, mode, converts] of [
  ['committed', true, (p) => p.commit(), 'clean', 'emit old', true],
  ['committed, then edited', true, (p) => { p.commit(); p.edit(SKILL, (s) => `${s}\nmine`); }, 'dirty', 'emit old', false],
  ['committed, then edited', true, (p) => { p.commit(); p.edit(SKILL, (s) => `${s}\nmine`); }, 'dirty', 'emit old replace', true],
  ['staged only', true, (p) => { p.git('commit', '-q', '--allow-empty', '-m', 'x'); p.git('add', '-A'); }, 'dirty', 'emit old', false],
  ['ignored by Git', true, (p) => { p.write('.gitignore', '.claude/\n'); p.git('add', '-A'); p.git('commit', '-qm', 'x'); }, 'ignored', 'emit old', false],
  ['a committed link to a file outside', true, (p) => { renameSync(p.at(SKILL), join(p.home, 'body.md')); symlinkSync(join(p.home, 'body.md'), p.at(SKILL)); p.commit(); }, 'dirty', 'emit old', false],
  ['without Git', false, () => {}, 'ignored', 'emit old', false],
  ['without Git', false, () => {}, 'ignored', 'emit old replace', true],
]) test(`GIVEN a body of 7.0, ${what} WHEN ${mode} THEN OLD=${state} and it is ${converts ? 'converted, the lost names are listed, the edited reference stays' : 'refused without a write'}`, async () => {
  const p = oldInstall({ git });
  withSums(p); prepare(p);
  const status = await p.run('status'), before = tree(p.root), plain = await p.run('emit', OLD_CARD), r = await p.run(mode, OLD_CARD), after = tree(p.root);
  const seen = [lines(status.out, /^(BODY|OLD|DRIFT)/), plain.code, r.code, lines(r.out, /^NOT-TAKEN/), lines(r.out, /^KEPT/).map((l) => l.split(' ')[1])];
  const start = ['BODY=old', `OLD=${state}`, 'DRIFT=the old form: upgrade converts it'];
  if (!converts) return [[...seen, after], [start, 1, 1, [], [], before]];
  return [[...seen, NAMES.filter((n) => p.read(at(n)) === shipped(n)), p.read(at('hard-sync.md')), p.read(CARD).split('\n---\n').slice(1).join('\n---\n'), lines((await p.run('status')).out, /^(BODY|DRIFT|VERDICT)/), (await p.run('validate')).code],
    [start, 1, 0, NOT_TAKEN, [at('hard-sync.md')], NAMES.filter((n) => n !== 'hard-sync.md'), 'my tables\n', OLD_CARD, ['BODY=new', 'VERDICT=IN SYNC'], 0]];
});
// Release 8.0.0 still writes the old form: the text decides, never the number.
for (const cv of ['7.0.0', '8.0.0']) test(`GIVEN a body of 7.0 stamped 8.0.0 with content_version ${cv} WHEN status, setup-status, update and emit old THEN it is the old form for the first three, and converted to one that is current for both`, async () => {
  const p = oldInstall({ git: true });
  p.edit(SKILL, (s) => s.replace('version: "7.0.0"\ncontent_version: "7.0.0"', `version: "8.0.0"\ncontent_version: "${cv}"`)); withSums(p); p.drop(at('hard-sync.md')); p.commit();
  const setups = async () => /🟢 current/.test((await exec('node', [STATUS, '--project', p.root, 'memory-sync-setup'], { cwd: p.root, env: { ...p.env, CLAUDE_CONFIG_DIR: p.home } })).out);
  const status = await p.run('status'), before = await setups(), update = await p.run('update'), emit = await p.run('emit old', OLD_CARD);
  return [[lines(status.out, /^(BODY|DRIFT|VERDICT)/), before, update.code, emit.code, lines((await p.run('status')).out, /^(BODY|VERDICT)/), await setups()],
    [['BODY=old', 'DRIFT=the old form: upgrade converts it', 'VERDICT=STALE (1 drifts)'], false, 1, 0, ['BODY=new', 'VERDICT=IN SYNC'], true]];
});
test('GIVEN a body of 7.0 that Git ignores WHEN update keep, twice THEN only its four stamp values change, status still offers the conversion, validate accepts it', async () => {
  const p = oldInstall({ git: true }), before = tree(p.root);
  const plain = await p.run('update'), keep = await p.run('update keep'), again = await p.run('update keep'), after = tree(p.root);
  const v = JSON.parse(readFileSync(join(DIR, '../../.claude-plugin/plugin.json'), 'utf8')).version, cv = / content_version=(\S+)/.exec(readFileSync(join(DIR, 'SKILL.md'), 'utf8'))[1];
  return [[plain.code, keep.code, again.code, after, lines((await p.run('status')).out, /^VERDICT/), (await p.run('validate')).code],
    [1, 0, 0, { ...before, [SKILL]: before[SKILL].replace('version: "7.0.0"\ncontent_version: "7.0.0"', `version: "${v}"\ncontent_version: "${cv}"`) }, ['VERDICT=STALE (1 drifts)'], 0]];
});
// A `cksum` that answers with the recorded sum of a released text for its stand-in.
const OLD_SUM = join(BASE, 'old-sum');
mkdirSync(OLD_SUM);
writeFileSync(join(OLD_SUM, 'cksum'), `#!/bin/sh\nt=$(cat)\n[ "$t" != 'text of 6.16.1' ] || { echo '2864546515 9'; exit; }\nprintf '%s\\n' "$t" | ${execFileSync('sh', ['-c', 'command -v cksum'], { encoding: 'utf8' }).trim()}\n`, { mode: 0o755 });
test('GIVEN a body of 6.16.1 without sums, one released and one edited reference, state files of the old sync WHEN emit old THEN the first is replaced, the second stays, the states go', async () => {
  const p = oldInstall({ git: true }, { [at('memory-guide.md')]: 'text of 6.16.1\n' });
  p.commit(); p.write('.git/memory-sync.state', 'x'); p.write('.git/memory-sync.state.files', 'x'); p.write('.git/memory-sync@api.state', 'x');
  const r = await p.run('emit old', OLD_CARD, { PATH: `${OLD_SUM}:${p.env.PATH}` });
  return [[r.code, p.read(at('memory-guide.md')) === shipped('memory-guide.md'), p.read(at('hard-sync.md')), readdirSync(p.at('.git')).filter((f) => f.startsWith('memory-sync'))], [0, true, 'my tables\n', ['memory-sync@api.state']]];
});

// ── update: nothing the owner changed or removed is undone ──────────────────────
const OLDER = release('1.0.0'), NEWER = release('99.0.0');
const uncite = (name) => (p) => { p.drop(at(name)); for (const f of [SKILL, at('writer.md'), at('checker.md')]) p.edit(f, (s) => s.replaceAll(name, 'gone')); };
const mine = (s) => `${s}моё\n`;
const OFFER = { clean: (n) => `Git holds this text, 'update ${n}' takes ours`, other: (n) => `Git does not hold this text, only after the user's yes 'update ${n} replace' takes ours` };
const NEWER_ROW = (n) => `KEPT ${at(n)} (edited here, ours is newer; ${OFFER.other(n)}; compare: diff -u ${join(REFS, n === 'SKILL.md' ? 'SKILL.md.template' : n)} ${at(n)})`;
for (const name of ['SKILL.md', 'hard-sync.md']) for (const [what, from, prepare, state, rows, after] of [
  ['the text of the release before', OLDER, (p) => { for (const f of ['.sync-state', '.sync-state.files']) p.write(`${MS}/${f}`, 'state of the old sync'); }, 'outdated', [`UPDATED ${at(name)}`], () => shipped(name)],
  ['only an older stamp', release('1.0.0', []), () => {}, 'outdated', [`UPDATED ${at(name)}`], () => shipped(name)],
  ['edited, ours is the same', { gen: GEN }, (p) => p.edit(at(name), mine), 'edited', [], () => mine(shipped(name))],
  ['edited, ours is newer', OLDER, (p) => p.edit(at(name), mine), 'edited', [NEWER_ROW(name), ...(name === 'SKILL.md' ? [`STAMPED ${SKILL}`] : [])],
    (old) => (name === 'SKILL.md' ? old.replace(/^<!-- brewcode-meta.*$/m, /^<!-- brewcode-meta.*$/m.exec(shipped(name))[0]) : old)],
  ...(name === 'SKILL.md' ? [['edited, its stamp deleted', { gen: GEN }, (p) => p.edit(at(name), (s) => s.replace(/^<!-- brewcode-meta.*\n/m, '')), 'outdated', [`UPDATED ${SKILL}`], () => shipped(name)]] : [
    ['missing, writer.md names it', { gen: GEN }, (p) => p.drop(at(name)), 'missing', [`RESTORED ${at(name)}`], () => shipped(name)],
    ['missing, no text names it', { gen: GEN }, uncite(name), 'dropped', [`DROPPED ${at(name)} (removed here)`], () => ABSENT]]),
]) test(`GIVEN ${name}: ${what} WHEN status, update, update THEN ${state}, one row, the file as the row says, and the second run changes nothing`, async () => {
  const p = project({ 'CLAUDE.md': '# П\n' });
  p.gen = from.gen; await p.run('emit', card()); p.gen = GEN;
  prepare(p);
  const old = p.read(at(name)), status = await p.run('status'), update = await p.run('update'), done = tree(p.root), again = await p.run('update');
  const row = (out) => lines(out, /^[A-Z]+ \S/).filter((l) => l.split(' ')[1] === at(name));
  return [[lines(status.out, new RegExp(`^FILE ${name.replace('.', '\\.')}=`)), update.code, row(update.out), p.read(at(name)), row(again.out), tree(p.root), lines((await p.run('status')).out, /^(DRIFT|VERDICT)/), (await p.run('validate')).code, records(p, MS)],
    [[`FILE ${name}=${state}`], 0, rows, after(old), state === 'dropped' ? rows : [], done, ['VERDICT=IN SYNC'], 0, []]];
});
test('GIVEN two edited files and ours newer WHEN update with the name of one THEN only that one is replaced and the other is still reported by the next update', async () => {
  const p = project({ 'CLAUDE.md': '# П\n' });
  p.gen = OLDER.gen; await p.run('emit', card()); p.gen = GEN;
  p.edit(at('checker.md'), mine); p.edit(at('hard-sync.md'), mine);
  const one = await p.run('update hard-sync.md replace'), untouched = p.read(at('writer.md')) === OLDER.text('writer.md'), all = await p.run('update');
  return [[one, p.read(at('hard-sync.md')) === shipped('hard-sync.md'), untouched, lines(all.out, /^KEPT/), p.read(at('checker.md'))],
    [{ code: 0, out: `UPDATED ${at('hard-sync.md')}\n` }, true, true, [NEWER_ROW('checker.md')], mine(OLDER.text('checker.md'))]];
});
// Our text replaces an edited guide only if HEAD holds exactly that text, or after the user's yes.
for (const [what, git, prepare, held] of [
  ['committed', true, (p) => p.commit(), true],
  ['committed, then edited again', true, (p) => { p.commit(); p.edit(at('hard-sync.md'), mine); }, false],
  ['staged only', true, (p) => { p.git('add', '-Af'); }, false],
  ['ignored by Git', true, (p) => { p.write('.gitignore', '.claude/skills/memory-sync/references/hard-sync.md\n'); p.git('add', '-A'); p.git('commit', '-qm', 'x'); }, false],
  ['a committed link to a file outside', true, (p) => { renameSync(p.at(at('hard-sync.md')), join(p.home, 'guide.md')); symlinkSync(join(p.home, 'guide.md'), p.at(at('hard-sync.md'))); p.commit(); }, false],
  ['without Git', false, () => {}, false],
]) for (const old of [true, false]) test(`GIVEN an edited guide, ${what}, in ${old ? 'an install converted from 7.0' : 'an install of the new form'} WHEN update with its name THEN it is ${held ? 'replaced' : 'refused, and replaced only with the word for it'}`, async () => {
  const p = old ? oldInstall({ git }) : await install(undefined, { git });
  if (!old) p.edit(at('hard-sync.md'), mine);
  prepare(p);
  const converted = old ? lines((await p.run('emit old replace', OLD_CARD)).out, /^KEPT .*hard-sync/) : [], text = p.read(at('hard-sync.md'));
  const plain = await p.run('update'), kept = p.read(at('hard-sync.md')) === text, one = await p.run('update hard-sync.md'), after = p.read(at('hard-sync.md')), yes = await p.run('update hard-sync.md replace');
  return [[converted, plain.code, kept, one, after === shipped('hard-sync.md'), after === text, yes.code, p.read(at('hard-sync.md')) === shipped('hard-sync.md')],
    [old ? [`KEPT ${at('hard-sync.md')} (edited here; ${OFFER[held ? 'clean' : 'other']('hard-sync.md')})`] : [], 0, true,
      held ? { code: 0, out: `UPDATED ${at('hard-sync.md')}\n` } : { code: 1, out: `❌ FAILED: ${at('hard-sync.md')} is edited here: ${OFFER.other('hard-sync.md')}\n` }, held, !held, 0, true]];
});
test('GIVEN an install of a newer plugin WHEN status and update THEN neither asks for a step back', async () => {
  const p = project({ 'CLAUDE.md': '# П\n' });
  p.gen = NEWER.gen; await p.run('emit', card()); p.gen = GEN;
  const before = tree(p.root), status = await p.run('status'), update = await p.run('update');
  return [[lines(status.out, /^(DRIFT|VERDICT)/), update.code, tree(p.root)], [['VERDICT=NEWER THAN THIS PLUGIN: update brewdoc, change nothing here'], 1, before]];
});
test("GIVEN the project's own skill under our name WHEN any mode runs THEN status says so and nothing changes", async () => {
  const p = project({ [SKILL]: '---\nname: memory-sync\n---\nours\n', [`${MS}/references/writer.md`]: 'x\n', [CARD]: 'theirs\n', 'CLAUDE.md': '# П\n' }), before = tree(p.root);
  const status = await p.run('status'), codes = [];
  for (const m of ['emit', 'emit old replace', 'emit again', 'more', 'update', 'update keep', 'set memory in', 'line add-again', 'validate', 'files', 'disable', 'uninstall', 'purge']) codes.push((await p.run(m, card())).code);
  return [[lines(status.out, /^(INSTALLED|VERDICT)/), codes, tree(p.root)], [['INSTALLED=own', `VERDICT=OWN SKILL, ${SKILL} was not written by this setup`], Array(13).fill(1), before]];
});

// ── a run that is killed before any of its writes ───────────────────────────────
const BIN = join(BASE, 'bin'), which = (cmd) => execFileSync('sh', ['-c', `command -v ${cmd}`], { encoding: 'utf8' }).trim();
mkdirSync(BIN);
// `mv` and `rm` count their calls inside the project; the one with the number STOP_AT kills the script instead.
for (const cmd of ['mv', 'rm']) writeFileSync(join(BIN, cmd), `#!/bin/sh
for last; do :; done
case "$last" in */memory-sync-setup.*) exec ${which(cmd)} "$@" ;; esac
echo x >> "$STOP_COUNT"
if [ "$(wc -l < "$STOP_COUNT" | tr -d ' ')" = "$STOP_AT" ]; then kill -9 $PPID; exit 1; fi
exec ${which(cmd)} "$@"
`, { mode: 0o755 });
const oldRelease = async (p) => { p.gen = OLDER.gen; await p.run('emit', card()); p.gen = GEN; p.edit(at('hard-sync.md'), mine); };
for (const [mode, input, git, prepare, what = '', then = mode] of [
  ['emit', card(), true, () => {}],
  ['emit old', OLD_CARD, true, (p) => { for (const [f, s] of Object.entries({ [SKILL]: OLD_BODY, [at('memory-guide.md')]: 'text of 7.0\n', [at('hard-sync.md')]: 'my tables\n', [at('verify.sh')]: 'old\n' })) p.write(f, s); withSums(p); p.commit(); }],
  ['update', '', true, oldRelease],
  ['update', '', true, async (p) => { await oldRelease(p); p.write(at('verify.sh'), 'my old text\n'); }, ' over an edited verify.sh'],
  ['disable', '', true, (p) => p.run('emit', card())],
  ['enable', '', false, async (p) => { await p.run('emit', card()); await p.run('disable'); }],
  ['uninstall', '', false, (p) => p.run('emit', card())],
]) test(`GIVEN ${mode}${what} killed before each of its writes in turn WHEN ${then} runs again THEN every project ends like one that was never stopped`, async () => {
  const start = async () => { const p = project({ 'CLAUDE.md': '# Проект', '.claude/agents/dev.md': 'x\n' }, { git }); await prepare(p); return p; };
  const killed = (p, n) => p.run(mode, input, { PATH: `${BIN}:${p.env.PATH}`, STOP_AT: String(n), STOP_COUNT: join(p.home, 'count') });
  const whole = await start(), control = await killed(whole, 0), want = tree(whole.root), writes = lines(readFileSync(join(whole.home, 'count'), 'utf8'), /x/).length;
  const ends = await Promise.all(Array.from({ length: writes }, async (_, i) => {
    const p = await start(), stop = await killed(p, i + 1), half = tree(p.root);
    // The conversion may be past SKILL.md: then only the line is due, and `status` and `update` know it.
    const next = await p.run(then, input);
    return [stop.code !== 0, Object.entries(half).filter(([f, s]) => !f.endsWith('-new') && s !== want[f] && NAMES.some((n) => at(n) === f) && !(s.endsWith(OLD_BODY.split('\n---\n')[1]) || /old|text of|моё|my tables/.test(s) || s === shipped(f.split('/').pop()))).map(([f]) => f), next.code, tree(p.root)];
  }));
  return [[control.code, writes > 1, ends], [0, true, ends.map(() => [true, [], 0, want])]];
});
test('GIVEN a conversion killed after the new verify.sh landed beside the old body WHEN status and update keep THEN the first says how to finish and the second refuses', async () => {
  const p = oldInstall({ git: true });
  p.commit(); p.write(at('verify.sh'), shipped('verify.sh')); p.write(CARD, OLD_CARD);
  const before = tree(p.root), status = await p.run('status'), keep = await p.run('update keep');
  return [[lines(status.out, /^LEFT/), keep.code, /finish it with 'emit old'/.test(keep.out), tree(p.root)], [["LEFT=project.md (a conversion stopped half way, 'emit old' completes it)"], 1, true, before]];
});

// ── the line in CLAUDE.md ───────────────────────────────────────────────────────
const outside = (p) => { writeFileSync(join(p.home, 'outside.md'), 'ext\n'); symlinkSync(join(p.home, 'outside.md'), p.at('CLAUDE.md')); };
const put = (f, s) => (p) => p.write(f, s);
// files, then steps: a mode with its expected LINE row and record, or a change by the owner. `end` = the files at the end.
for (const [what, files, steps, end] of [
  ['install, upgrade, disable, enable, uninstall give the same bytes back', { 'CLAUDE.md': '# a\n- b\n' },
    [['emit', 'added: CLAUDE.md', 'CLAUDE.md'], ['update', `is there: CLAUDE.md:4:${LINE}`, 'CLAUDE.md'], ['disable', 'removed: CLAUDE.md', 'parked CLAUDE.md', '# a\n- b\n'], ['enable', 'added: CLAUDE.md', 'CLAUDE.md', `# a\n- b\n\n${LINE}\n`], ['uninstall', 'removed: CLAUDE.md', ABSENT]], { 'CLAUDE.md': '# a\n- b\n' }],
  ['no newline at the end: none after the line, and the same bytes back', { 'CLAUDE.md': '# a' }, [['emit', 'added: CLAUDE.md', 'CLAUDE.md', `# a\n\n${LINE}`], ['uninstall', 'removed: CLAUDE.md', ABSENT]], { 'CLAUDE.md': '# a' }],
  ['CRLF: the line gets CRLF too', { 'CLAUDE.md': '# a\r\nb\r\n' }, [['emit', 'added: CLAUDE.md', 'CLAUDE.md', `# a\r\nb\r\n\r\n${LINE}\r\n`], ['update', `is there: CLAUDE.md:4:${LINE}`, 'CLAUDE.md'], ['uninstall', 'removed: CLAUDE.md', ABSENT]], { 'CLAUDE.md': '# a\r\nb\r\n' }],
  ['CRLF without a newline at the end', { 'CLAUDE.md': '# a\r\nb' }, [['emit', 'added: CLAUDE.md', 'CLAUDE.md', `# a\r\nb\r\n\r\n${LINE}`], ['uninstall', 'removed: CLAUDE.md', ABSENT]], { 'CLAUDE.md': '# a\r\nb' }],
  ['an empty file', { 'CLAUDE.md': '' }, [['emit', 'added: CLAUDE.md', 'CLAUDE.md', `${LINE}\n`], ['uninstall', 'removed: CLAUDE.md', ABSENT]], { 'CLAUDE.md': '' }],
  ['the owner writes below the line, which then goes', { 'CLAUDE.md': '# a\n' }, [['emit', 'added: CLAUDE.md', 'CLAUDE.md'], (p) => p.edit('CLAUDE.md', (s) => `${s}\n## Ещё\n`), ['uninstall', 'removed: CLAUDE.md', ABSENT]], { 'CLAUDE.md': '# a\n\n## Ещё\n' }],
  ['the owner deletes the line, upgrades twice, then asks for it', { 'CLAUDE.md': 'a\n' },
    [['emit', 'added: CLAUDE.md', 'CLAUDE.md'], put('CLAUDE.md', 'a\n'), ['update', 'removed by you: it stays out', 'removed'], ['update', 'removed by you: it stays out', 'removed'],       ['disable', 'none', 'removed'], ['enable', 'removed by you: it stays out', 'removed'], ['line add-again', 'added: CLAUDE.md', 'CLAUDE.md']], { 'CLAUDE.md': `a\n\n${LINE}\n` }],
  ['the owner rewords it: left alone in every mode', { 'CLAUDE.md': 'a\n' },
    [['emit', 'added: CLAUDE.md', 'CLAUDE.md'], put('CLAUDE.md', 'Big task done -> `/memory-sync`\n'), ['update', "yours: CLAUDE.md:1:Big task done -> `/memory-sync` (if it does not tell Claude to run the sync: 'line add-again')", 'CLAUDE.md'], ['disable', 'kept, your wording: CLAUDE.md:1:Big task done -> `/memory-sync`', 'CLAUDE.md'],
      ['enable', "yours: CLAUDE.md:1:Big task done -> `/memory-sync` (if it does not tell Claude to run the sync: 'line add-again')", 'CLAUDE.md'], ['uninstall', 'kept, your wording: CLAUDE.md:1:Big task done -> `/memory-sync`', ABSENT]], { 'CLAUDE.md': 'Big task done -> `/memory-sync`\n' }],
  ['own wording before the install, later deleted', { 'CLAUDE.md': 'run /memory-sync weekly\n' }, [['emit', "yours: CLAUDE.md:1:run /memory-sync weekly (if it does not tell Claude to run the sync: 'line add-again')", 'yours'], put('CLAUDE.md', 'gone\n'), ['update', 'removed by you: it stays out', 'removed']], { 'CLAUDE.md': 'gone\n' }],
  ['a mere mention, then the owner asks for the line, disable and enable', { 'CLAUDE.md': '| `/memory-sync` | by hand |\n' },
    [['emit', "yours: CLAUDE.md:1:| `/memory-sync` | by hand | (if it does not tell Claude to run the sync: 'line add-again')", 'yours'], ['line add-again', 'added: CLAUDE.md', 'CLAUDE.md'], ['update', `is there: CLAUDE.md:3:${LINE}`, 'CLAUDE.md'],
      ['disable', 'removed: CLAUDE.md', 'parked CLAUDE.md'], ['enable', 'added: CLAUDE.md', 'CLAUDE.md'], ['line add-again', `is there: CLAUDE.md:3:${LINE}`, 'CLAUDE.md']], { 'CLAUDE.md': `| \`/memory-sync\` | by hand |\n\n${LINE}\n` }],
  ['only AGENTS.md', { 'AGENTS.md': 'a\n' }, [['emit', 'added: AGENTS.md', 'AGENTS.md']], { 'AGENTS.md': `a\n\n${LINE_AGENTS}\n`, 'CLAUDE.md': ABSENT }],
  ['CLAUDE.md -> AGENTS.md: written through', { 'AGENTS.md': 'a\n' }, [(p) => symlinkSync('AGENTS.md', p.at('CLAUDE.md')), ['emit', 'added: CLAUDE.md', 'CLAUDE.md', `a\n\n${LINE_AGENTS}\n`], ['uninstall', 'removed: CLAUDE.md', ABSENT], (p) => { if (!lstatSync(p.at('CLAUDE.md')).isSymbolicLink()) p.write('CLAUDE.md', 'no link any more'); }], { 'AGENTS.md': 'a\n', 'CLAUDE.md': 'a\n' }],
  ['CLAUDE.md -> a file outside the project: refused', {}, [outside, ['emit', 'not added: CLAUDE.md is a link out of the project', 'none']], { 'CLAUDE.md': 'ext\n' }],
  ['no file, then one appears', {}, [['emit', 'not added: no CLAUDE.md or AGENTS.md. Create one, then run upgrade', 'none'], put('CLAUDE.md', 'a\n'), ['update', 'added: CLAUDE.md', 'CLAUDE.md']], { 'CLAUDE.md': `a\n\n${LINE}\n` }],
  ['only the setup and a path are mentioned', { 'CLAUDE.md': 'see /brewdoc:memory-sync-setup, /memory-sync-setup and `.claude/skills/memory-sync/SKILL.md`\n' }, [['emit', 'added: CLAUDE.md', 'CLAUDE.md']], {}],
  ['a read-only file', { 'CLAUDE.md': 'a\n' }, [(p) => chmodSync(p.at('CLAUDE.md'), 0o444), ['emit', 'not added: CLAUDE.md is not writable', 'none']], { 'CLAUDE.md': 'a\n' }],
]) test(`GIVEN the line: ${what} WHEN the modes run in turn THEN each says so and records it`, async () => {
  const p = project(files, { git: true }), seen = [], want = [];
  for (const step of steps) {
    if (typeof step === 'function') { step(p); continue; }
    const [mode, row, rec, bytes] = step, r = await p.run(mode, card());
    seen.push([mode, r.code, lines(r.out, /^LINE/), key(p, 'claude_line'), ...(bytes === undefined ? [] : [p.read('CLAUDE.md')])]);
    want.push([mode, 0, [`LINE ${row}`], rec, ...(bytes === undefined ? [] : [bytes])]);
  }
  return [[seen, Object.keys(end).map(p.read)], [want, Object.values(end)]];
});
test('GIVEN CLAUDE.md tracked, untracked and ignored WHEN emit THEN the last two get the note that the line counts in this checkout only', async () => {
  const seen = [];
  for (const prepare of [(p) => p.commit(), () => {}, (p) => p.write('.gitignore', 'CLAUDE.md\n')]) { const p = project({ 'CLAUDE.md': 'a\n' }, { git: true }); prepare(p); seen.push(lines((await p.run('emit', card())).out, /^NOTE/)); }
  const note = ['NOTE CLAUDE.md is not in Git: the line counts in this checkout only'];
  return [seen, [[], note, note]];
});

// ── choices and validate ────────────────────────────────────────────────────────
const MEMORY_ROW = '| `kind=memory` | edit | - | the user agreed |\n';
for (const [args, before, after, says] of [
  [['documentation', 'included'], card(), card('included'), ['DOCUMENTATION=included', 'MEMORY=out']],
  [['documentation', 'context only'], card('included, since May'), card(), ['DOCUMENTATION=context only', 'MEMORY=out']],
  [['documentation', 'context', 'only'], '# Card\ntext\n', '# Card\n\nDocumentation: context only\ntext\n', ['DOCUMENTATION=context only', 'MEMORY=out']],
  [['memory', 'in'], card('included', '| `a.md` | out | - | Причина |\n'), card('included', `${MEMORY_ROW}| \`a.md\` | out | - | Причина |\n`), ['DOCUMENTATION=included', 'MEMORY=in']],
  [['memory', 'in'], card('included', '| `kind=memory` | people | dev | mine |\n'), card('included', '| `kind=memory` | people | dev | mine |\n'), ['DOCUMENTATION=included', 'MEMORY=in']],
  [['memory', 'out'], card('included', MEMORY_ROW), card('included'), ['DOCUMENTATION=included', 'MEMORY=out']],
]) test(`GIVEN ${JSON.stringify(before.slice(0, 120))} WHEN set ${args.join(' ')} THEN only that line or row changes`, async () => {
  const p = await install(undefined, {}, before), r = await p.run(['set', ...args]);
  return [[r.code, p.read(CARD).split('\n---\n').slice(1).join('\n---\n'), lines((await p.run('status')).out, /^(DOCUMENTATION|MEMORY)/)], [0, after, says]];
});
const AGENTS = { '.claude/agents/dev.md': '---\nname: dev\n---\n', '.claude/agents/ed.md': '---\nname: ed\ntools: Read, Edit(src/**)\ndisallowedTools: Edit(.env)\n---\n', '.claude/agents/ro.md': '---\nname: ro\ntools:\n  - Read\n  - NotebookEdit\n---\n', '.claude/agents/no.md': '---\nname: no\ndisallowedTools: Write, Edit\n---\n' };
for (const [what, text, says] of [
  ['good rows', () => card('included', '| `a.md`, `docs/**` | edit | dev | - |\n| `CLAUDE.md` | people | `ed` | x |\n| `.claude/agents/*.md` | check | ro | /home/node/app |\n| `kind=ci` | out | - | x |\n'), ['✅ validate PASSED']],
  ['a pattern without a file', () => card('included', '| `docs/*`, `nope/**` | out | - | x |\n'), ['NOTE line 16: `docs/*` matches no file', 'NOTE line 16: `nope/**` matches no file', '✅ validate PASSED']],
  ['an unknown treatment and no pattern', () => card('included', '| `a.md` | skip | - | x |\n| a.md | out | - | x |\n'), ["❌ line 16: unknown treatment 'skip', one of edit, check, people, model, out", '❌ line 17: no pattern in backticks, the row takes nothing']],
  ['owners that are absent or cannot edit', () => card('included', '| `a.md` | edit | ghost | x |\n| `a.md` | model | ro | x |\n| `a.md` | people | no | x |\n'), ["❌ line 16: no agent 'ghost' in .claude/agents/", "❌ line 17: the agent 'ro' cannot edit", "❌ line 18: the agent 'no' cannot edit"]],
  ['paths of this machine', (p) => card('included', '', `| x | \`ls ${p.root}\` |\n| y | \`ls ${p.home}/notes\` |\n| z | \`ls ~/.claude/projects/-Users-x/memory\` |`), [`❌ ${CARD} holds a path of this machine, line 21 22 23: the file is committed`]],
  ['no choice about documentation', () => card('maybe'), [`❌ ${CARD} has no line 'Documentation: included' or 'Documentation: context only'`]],
]) test(`GIVEN ${what} WHEN validate THEN exactly these rows`, async () => {
  const p = project({ 'CLAUDE.md': '# П\n', 'a.md': '', 'docs/модуль/b.md': '', 'src/x.js': '', ...AGENTS });
  await p.run('emit', text(p));
  const r = await p.run('validate');
  return [[r.code, lines(r.out, /./)], [says.at(-1).startsWith('✅') ? 0 : 1, says]];
});
test('GIVEN files lost after the install WHEN validate THEN each cause is named', async () => {
  const p = await install(), seen = [];
  p.drop(at('writer.md')); seen.push(await p.run('validate')); p.drop(CARD); seen.push(await p.run('validate')); p.drop(SKILL); seen.push(await p.run('validate'));
  return [seen.map((r) => [r.code, lines(r.out, /❌/).map((l) => l.split(':')[0] === '❌ FAILED' ? l.split(': ')[1] : l)]),
    [[1, [`❌ ${at('writer.md')} is missing: run 'generate.sh update'`]], [1, [`${CARD} is missing`]], [1, ['not installed']]]];
});

// ── project folder, parking and removal ─────────────────────────────────────────
// The record comes from the installed verify.sh itself, so another name or place there turns this red.
const mark = async (p, dir = '.') => {
  const verify = (...args) => exec('bash', [at('verify.sh'), ...args], { cwd: p.at(dir), env: p.env });
  return (await verify('mark', /^RUN=(.*)$/m.exec((await verify('start')).out)?.[1] ?? 'no RUN')).code;
};
const records = (p, dir) => (p.has(dir) ? readdirSync(p.at(dir)).filter((f) => /^(memory-sync|\.sync-state)/.test(f)).sort() : []);
test('GIVEN installs in web/, api/ and at the repo top WHEN a session runs below them THEN the nearest one is the project and a removal leaves the records of the others', async () => {
  const p = project({ 'web/deep/x': '', 'api/CLAUDE.md': '# A\n', 'lib/x': '' }, { git: true });
  const from = (dir, mode) => p.run(mode, card(), { CLAUDE_PROJECT_DIR: p.at(dir) }, p.at(dir));
  const seen = async (dir) => lines((await from(dir, 'status')).out, /^(TARGET|INSTALLED)/);
  const marks = [];
  for (const dir of ['web', 'api']) { await from(dir, 'emit'); marks.push(await mark(p, dir)); }
  const none = await seen('lib');
  await from('.', 'emit');
  const found = [await seen('web/deep'), await seen('lib')], again = await from('lib', 'emit'), parked = await from('lib', 'disable'), still = await seen('lib'), before = records(p, '.git');
  const removed = await from('web/deep', 'uninstall');
  return [[marks, none, found, again.code, [parked.code, still], before, removed.code, p.has(`web/${SKILL}`), records(p, '.git')],
    [[0, 0], [`TARGET=${p.at('lib')}`, 'INSTALLED=no'], [[`TARGET=${p.at('web')}`, 'INSTALLED=yes'], [`TARGET=${p.root}`, 'INSTALLED=yes']], 1, [0, [`TARGET=${p.root}`, 'INSTALLED=parked']],
      ['memory-sync@api.tsv', 'memory-sync@web.tsv'], 0, false, ['memory-sync@api.tsv']]];
});
test('GIVEN an edited install WHEN disable, status, enable, enable again, a second copy THEN the text only changes its name', async () => {
  const p = await install();
  p.edit(SKILL, mine);
  const before = p.read(SKILL), off = await p.run('disable'), parked = [p.read(PARKED) === before, p.has(SKILL)], status = await p.run('status'), on = await p.run('enable'), again = await p.run('enable');
  p.write(PARKED, 'second copy\n');
  const both = await p.run('disable');
  return [[off.code, parked, lines(status.out, /^(INSTALLED|VERDICT)/), on.code, again.out, both.code, p.read(SKILL) === before, p.read(PARKED)],
    [0, [true, false], ['INSTALLED=parked', 'VERDICT=PARKED - IN SYNC'], 0, `✅ already enabled\nLINE is there: CLAUDE.md:3:${LINE}\n`, 1, true, 'second copy\n']];
});
for (const [mode, git, kept] of [['uninstall', true, true], ['uninstall', false, true], ['purge', true, false]]) {
  test(`GIVEN an install ${git ? 'in' : 'outside'} Git with an added file, a record and states of the old sync WHEN files and ${mode} THEN what files names goes, the removal is noted, the added file ${kept ? 'stays and is listed' : 'goes too'}`, async () => {
    const p = await install({ 'CLAUDE.md': '# П\n' }, { git }), note = `${MS}/заметка.md`, where = git ? '.git' : MS;
    const old = git ? ['memory-sync.state', 'memory-sync.state.files'] : ['.sync-state.files'], rec = git ? 'memory-sync.tsv' : '.sync-state';
    const marked = await mark(p), before = records(p, where);
    for (const f of old) p.write(`${where}/${f}`, 'x');
    p.write(note, 'n\n');
    const files = await p.run('files'), r = await p.run(mode), named = lines(files.out, /^DELETE/).map((l) => l.slice(7));
    return [[marked, before, named.length, files.out.split('\n').slice(named.length), r.code, lines(r.out, /^REMOVED/).slice(0, named.length).map((l) => l.slice(8)), records(p, where), tree(p.root), lines(r.out, /^KEPT/)],
      [0, [rec], 10 + 1 + old.length, ['LINE goes: CLAUDE.md', `ADDED ${note} (only purge deletes it)`, ''], 0, named, [], { [SKIP]: REMOVED, ...(kept ? { [note]: 'n\n' } : {}), 'CLAUDE.md': '# П\n' }, kept ? [`KEPT ${note}`] : []]];
  });
}

// The list that `setup-status apply` reads: our line after a removal, never twice, gone with the next install.
for (const [what, before, removed, installed] of [
  ['no list', null, REMOVED, ABSENT],
  ['a foreign line without a newline at the end', 'own-setup никогда', `own-setup никогда\n${REMOVED}`, 'own-setup никогда\n'],
  ['our name without a reason', 'memory-sync-setup', REMOVED, ABSENT],
  ['our name without a reason between two foreign lines', 'a-setup never\nmemory-sync-setup\nmemory-sync-setup-x\n', `a-setup never\nmemory-sync-setup-x\n${REMOVED}`, 'a-setup never\nmemory-sync-setup-x\n'],
  ['our line in the words of the owner between two foreign ones', '# list\n\tmemory-sync-setup\tnever\nmemory-sync-setup-x never\n', `# list\nmemory-sync-setup-x never\n${REMOVED}`, '# list\nmemory-sync-setup-x never\n'],
]) for (const mode of ['uninstall', 'purge']) test(`GIVEN ${what} in ${SKIP} WHEN ${mode} twice and emit THEN one line of ours comes and goes, foreign lines stay`, async () => {
  const p = await install(), list = () => undated(p.read(SKIP));
  if (before !== null) p.write(SKIP, before);
  const seen = [(await p.run(mode)).code, list(), (await p.run(mode)).code, list()];
  // A second removal that finds something again.
  p.write(at('writer.md'), 'x\n');
  return [[...seen, (await p.run(mode)).code, list(), (await p.run('emit', card())).code, list()], [0, removed, 0, removed, 0, removed, 0, installed]];
});
test('GIVEN a foreign list without a newline at the end, then one nobody may read WHEN emit, disable, enable, update, then uninstall THEN not one byte of it changes and the last run stops', async () => {
  const p = project({ 'CLAUDE.md': '# П\n', [SKIP]: 'own-setup never' }), codes = [];
  for (const mode of ['emit', 'disable', 'enable', 'update']) codes.push((await p.run(mode, card())).code, p.read(SKIP));
  const bare = await install(); await bare.run('disable');
  const deny = join(p.home, 'bin'); mkdirSync(deny); writeFileSync(join(deny, 'grep'), `#!/bin/sh\ncase "$*" in *setup-skip.txt) exit 2 ;; esac\nexec ${which('grep')} "$@"\n`, { mode: 0o755 });
  const stopped = await p.run('uninstall', '', { PATH: `${deny}:${p.env.PATH}` });
  return [[codes, bare.has(SKIP), stopped.code, /❌ FAILED: grep cannot/.test(stopped.out), p.read(SKIP), p.has(SKILL)], [Array(4).fill([0, 'own-setup never']).flat(), false, 1, true, 'own-setup never', true]];
});

// ── scan ────────────────────────────────────────────────────────────────────────
test('GIVEN agents of every kind, a long description, a profile with a memory folder WHEN scan THEN the list of verify.sh, one row per agent and the values', async () => {
  const p = project({ 'CLAUDE.md': '# П\n', 'docs/a.md': 'a\n', ...AGENTS, '.claude/agents/sub/long.md': `---\nname: long\ndescription: "${'Проверяет '.repeat(20)}"\n---\n` }, { git: true }), dir = join(p.home, 'mem');
  mkdirSync(dir); p.write('.claude/settings.local.json', JSON.stringify({ autoMemoryDirectory: dir }));
  const scan = await p.run('scan'), list = await exec('bash', [join(REFS, 'verify.sh'), 'list', 'docs'], { cwd: p.root, env: p.env });
  return [[scan.code, scan.out.split(/^--- .* ---\n/m).slice(1)], [0, [`${list.out}\n`,
    `${['dev.md :: dev', 'ed.md :: ed', 'no.md :: no (read-only)', 'ro.md :: ro (read-only)'].map((a) => `.claude/agents/${a} :: \n`).join('')}.claude/agents/sub/long.md :: long :: ${'Проверяет '.repeat(8)}\n\n`, `MEMORY_DIR=${dir}\nDEFAULT_BRANCH=trunk\n`]]];
});
// An edited script cannot stay beside new texts; ours of 7.0 and of the last build are known by their sums.
for (const [what, text, git, row, old] of [
  ['edited, in Git', 'mine\n', true, [`REPLACED ${at('verify.sh')}, edited here: Git holds your text`], ABSENT],
  ['edited, not in Git', 'mine\n', false, [`REPLACED ${at('verify.sh')}, edited here: your text is ${at('verify.sh')}.old`], 'mine\n'],
]) test(`GIVEN verify.sh ${what} WHEN emit old and, in an install that has not seen our newer script, update THEN ours is there and the old text is not lost`, async () => {
  const seen = [];
  for (const mode of ['emit old replace', 'update']) {
    const p = mode === 'update' ? await install(undefined, { git: true }) : oldInstall({ git: true });
    if (mode === 'update') { p.edit(CARD, (s) => s.replace(/ verify\.sh:\d+/, '')); }
    p.write(at('verify.sh'), text); if (git) p.commit();
    const r = await p.run(mode, OLD_CARD);
    seen.push([r.code, lines(r.out, /^REPLACED/), p.read(at('verify.sh')) === shipped('verify.sh'), p.read(`${at('verify.sh')}.old`), lines((await p.run('status')).out, /^FILE verify/)]);
  }
  const want = [0, row, true, old, ['FILE verify.sh=ok']];
  return [seen, [want, want]];
});
test('GIVEN verify.sh edited twice, never in Git WHEN a newer script comes each time THEN ours is there and both old texts are kept', async () => {
  const p = await install(), forget = () => p.edit(CARD, (s) => s.replace(/ verify\.sh:\d+/, '')), seen = [];
  for (const text of ['first\n', 'second\n']) {
    forget(); p.write(at('verify.sh'), text);
    seen.push([(await p.run('update')).code, p.read(at('verify.sh')) === shipped('verify.sh')]);
  }
  return [[...seen, readdirSync(p.at(`${MS}/scripts`)).filter((f) => f !== 'verify.sh').map((f) => p.read(`${MS}/scripts/${f}`)).sort()], [[0, true], [0, true], ['first\n', 'second\n']]];
});
for (const [what, text, want, cut = false] of [
  ['the last heading, a table head and rows', '\n## House rules\n\n| What | Rule |\n|---|---|\n| a | b |\n\n## More\n', '| a | b |\n\n## More\n'],
  ['rows', '| a | b |\n', '| a | b |\n'],
  ['another heading', '\n## Facts\n\n| What | Rule |\n', '\n## Facts\n\n| What | Rule |\n'],
  ['the last heading and a sentence', '## House rules\n\nNever renumber ids.\n', '\nNever renumber ids.\n'],
  ['a sentence alone', 'Never renumber ids.\n', '\nNever renumber ids.\n'],
  ['rows behind a text without its last line break', '| a | b |\n', '| a | b |\n', true],
]) test(`GIVEN project.md that ends with the table of House rules WHEN more brings ${what} THEN no heading stands twice in a row and no other line is lost`, async () => {
  const p = await install(undefined, undefined, `${card()}\n## House rules\n\n| What | Rule |\n|---|---|\n| x | y |\n`), before = p.read(CARD);
  if (cut) p.edit(CARD, (s) => s.trimEnd());
  const r = await p.run('more', text);
  return [[r.code, p.read(CARD)], [0, before + want]];
});
test('GIVEN remotes and branches WHEN scan THEN the branch is derived or UNDERIVABLE, never guessed', async () => {
  const p = project({ 'CLAUDE.md': '# П\n' }, { git: true }), seen = [], branch = async () => seen.push(...lines((await p.run('scan')).out, /^DEFAULT_BRANCH/));
  await branch(); p.git('commit', '-q', '--allow-empty', '-m', 'x'); p.git('branch', 'dev'); await branch();
  p.git('remote', 'add', 'up', '/nowhere'); p.git('symbolic-ref', 'refs/remotes/up/HEAD', 'refs/remotes/up/staging'); await branch();
  return [seen, ['DEFAULT_BRANCH=trunk', 'DEFAULT_BRANCH=UNDERIVABLE', 'DEFAULT_BRANCH=staging']];
});
test('GIVEN a run by hand below a project, a profile and nothing WHEN status THEN the project is found and the others are refused', async () => {
  const p = project({ 'repo/pkg/src/x': '', 'repo/pkg/.claude/x': '', 'plain/.claude/x': '', 'plain/a/x': '', 'none/x': '' });
  mkdirSync(p.at('repo/.git')); mkdirSync(join(p.home, '.claude')); mkdirSync(join(p.home, 'notes'));
  const from = async (cwd, more) => { const r = await p.run('status', '', { CLAUDE_PROJECT_DIR: '', ...more }, cwd); return [r.code, r.out.split('\n')[0]]; };
  return [[await from(p.at('repo/pkg/src')), await from(p.at('plain/a')), (await from(p.at('none')))[0], (await from(join(p.home, 'notes')))[0], await from(p.root, { CLAUDE_PROJECT_DIR: p.home })],
    [[0, `TARGET=${p.at('repo')}`], [0, `TARGET=${p.at('plain')}`], 1, 1, [1, `❌ FAILED: ${p.home} holds a Claude profile, it is not a project`]]];
});

// ── a crashed tool never reads as a result ──────────────────────────────────────
const CRASH = join(BASE, 'crash');
mkdirSync(CRASH);
writeFileSync(join(CRASH, 'awk'), `#!/bin/sh\ncase "$*" in *"$AWK_CRASH"*) exit 2 ;; esac\nexec ${which('awk')} "$@"\n`, { mode: 0o755 });
for (const [mode, program, prepare = async (p) => { await p.run('emit', card()); }] of [
  ['status', 'index($0, k ":")'], ['status', '^## Files'], ['validate', 'FILENAME == ARGV[1]'], ['validate', 'index($0, k ":")'], ['scan', 'inlist'],
  ['update', 'print NR; exit', oldRelease], ['update', '"is there: "', oldRelease], ['disable', 'at = i'], ['emit', '-v kv=', () => {}],
  ['emit old', 'NOT-TAKEN', (p) => { p.write(SKILL, OLD_BODY); p.write(at('verify.sh'), 'old\n'); p.commit(); }],
]) test(`GIVEN awk dies on the program with \`${program}\` WHEN ${mode} THEN rc 1 naming awk, no good end, CLAUDE.md and, but for the last step of update, SKILL.md as before`, async () => {
  const attempt = async (crash) => {
    const p = project({ 'CLAUDE.md': '# П\n', ...AGENTS }, { git: true });
    await prepare(p);
    const texts = () => JSON.stringify([/is there|at = i/.test(program) ? '' : p.read(SKILL), p.read('CLAUDE.md')]), before = texts(), r = await p.run(mode, OLD_CARD, { PATH: `${CRASH}:${p.env.PATH}`, AWK_CRASH: crash });
    return [r.code, /❌ FAILED: awk cannot/.test(r.out), /PASSED|VERDICT|DEFAULT_BRANCH|LINE (added|removed|is there)/.test(r.out), texts() === before];
  };
  const [control, crashed] = [await attempt('no such program'), await attempt(program)];
  return [[control.slice(0, 3), crashed], [[0, false, true], [1, true, false, true]]];
});

// The places where two values differ, long texts cut around the first difference.
function differences(want, got, path = '') {
  if (want && got && typeof want === 'object' && typeof got === 'object') return [...new Set([...Object.keys(want), ...Object.keys(got)])].flatMap((k) => differences(want[k], got[k], `${path}/${k}`));
  if (want === got) return [];
  const [a, b] = [want, got].map((v) => (typeof v === 'string' ? v : JSON.stringify(v) ?? 'nothing')), i = [...a].findIndex((c, n) => c !== [...b][n]), from = Math.max(0, (i < 0 ? a.length : i) - 40);
  return [`${path || '/'}\n         expected ${JSON.stringify(a.slice(from, from + 300))}\n         actual   ${JSON.stringify(b.slice(from, from + 300))}`];
}

// ── run: independent cases, eight at a time; ONLY=<text> runs the cases whose name holds it ──
let failed = 0;
const queue = cases.filter(([name]) => name.includes(process.env.ONLY ?? '')).map((c, i) => [i, ...c]), report = [], total = queue.length;
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let c = queue.shift(); c; c = queue.shift()) {
    const [i, name, body] = c;
    const [actual, expected] = await body().catch((e) => [String(e.stack), 'no exception']), ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (!ok) failed++;
    report[i] = ok ? `  ok   ${name}` : [`  FAIL ${name}`, ...differences(expected, actual)].join('\n       ');
  }
}));
console.log(report.join('\n'));
rmSync(BASE, { recursive: true, force: true });
console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'}  passed=${total - failed} failed=${failed}`);
process.exit(failed === 0 ? 0 : 1);
