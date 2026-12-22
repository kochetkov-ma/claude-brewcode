#!/usr/bin/env node
// generate.sh on scratch projects: what it writes, what it never touches, what it reports. GENERATE_SH=<path> runs another copy.
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const GEN = process.env.GENERATE_SH || join(DIR, 'scripts/generate.sh');
const REFS = join(DIR, 'references');
const STATUS = join(DIR, '../../../brewcode/skills/setup-status/scripts/setup-status.mjs'), VALIDATE = join(DIR, '../../../brewcode/scripts/validate-skill.sh');
const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'memory-sync-emit-')));
const MS = '.claude/skills/memory-sync', SKILL = `${MS}/SKILL.md`, PARKED = `${SKILL}.disabled`, VERIFY = `${MS}/scripts/verify.sh`;
const NAMES = ['memory-guide.md', 'agent-audit.md', 'hard-sync.md', 'prompting-guide.md'];
const OWNED = [SKILL, ...NAMES.map((n) => `${MS}/references/${n}`), VERIFY];
const shipped = (n) => readFileSync(join(REFS, n), 'utf8');

const exec = (cmd, args, cwd, env) => new Promise((done) => {
  execFile(cmd, args, { cwd, env, encoding: 'utf8' }, (e, stdout, stderr) => done({ code: e ? e.code : 0, out: `${stdout}${stderr}` }));
});
// One scratch project with its own HOME, so neither the host profile nor a global gitignore counts.
let count = 0;
function project(files = {}, { git = false } = {}) {
  const top = join(BASE, `p${++count}`), root = join(top, 'repo'), home = join(top, 'home');
  mkdirSync(home, { recursive: true }); mkdirSync(root);
  const { PATH, TMPDIR = tmpdir() } = process.env;
  const env = { PATH, TMPDIR, HOME: home, GIT_CONFIG_NOSYSTEM: '1', CLAUDE_PROJECT_DIR: root };
  const p = {
    root, home, env,
    at: (f) => join(root, f),
    has: (f) => existsSync(join(root, f)),
    read: (f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : '(ABSENT)'),
    write(f, body) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), body); },
    edit(f, change) { p.write(f, change(p.read(f))); },
    git: (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, env, stdio: 'ignore' }),
    run: (mode, more = {}, cwd = root) => exec('bash', [GEN, ...mode.split(' ')], cwd, { ...env, ...more }),
  };
  for (const [f, body] of Object.entries(files)) p.write(f, body);
  if (git) p.git('init', '-q', '-b', 'trunk');
  return p;
}
const BLOCKS = {
  ENUMERATION_BASH: "# root: owner=general-purpose\nls CLAUDE.md | while IFS= read -r p; do printf 'root\\t%s\\t\\n' \"$p\"; done",
  EXCLUDED_TABLE: '| Excluded | Reason |\n|---|---|\n| `docs/**` | owned & kept \\d elsewhere |',
  FACT_CATALOGUE: '| Claim | How to verify |\n|---|---|\n| route `/users/{ID}` | `ls app` |',
  INVARIANTS_TABLE: '| Invariant | Rule |\n|---|---|\n| scalar in a value | `{PROJECT_NAME}` stays |',
};
function blocks(p, skip = []) {
  const dir = join(p.home, 'blocks');
  mkdirSync(dir, { recursive: true });
  for (const [k, v] of Object.entries(BLOCKS)) if (!skip.includes(k)) writeFileSync(join(dir, `${k}.md`), `${v}\n`);
  return { MEMORY_SYNC_BLOCKS: dir };
}
const install = async (files = { 'CLAUDE.md': '# P\n' }, opts) => { const p = project(files, opts); await p.run('emit', blocks(p)); return p; };
const lines = (out, re) => out.split('\n').filter((l) => re.test(l));
const crc = (text) => execFileSync('cksum', { input: text, encoding: 'utf8' }).split(' ')[0];

const cases = [];
const test = (name, body) => cases.push([name, body]);

// ── install ─────────────────────────────────────────────────────────────────────
test('GIVEN four block files WHEN emit THEN six files, filled slots, a clean validate, `current` in setup-status and a skill that our validator passes', async () => {
  const p = project({ 'CLAUDE.md': '# P\n' });
  const emit = await p.run('emit', { ...blocks(p), FOCUS_EMPHASIS: 'pins & \\1 {MEMORY_DIR}\nfirst' });
  const body = p.read(SKILL), validate = await p.run('validate'), status = await p.run('status');
  const setups = await exec('node', [STATUS, '--project', p.root, 'memory-sync-setup'], p.root, { ...p.env, CLAUDE_CONFIG_DIR: p.home });
  const skill = await exec('sh', [VALIDATE, p.at(MS)], p.root, p.env);
  return [
    [emit.code, OWNED.map(p.has), Object.values(BLOCKS).map((b) => body.includes(`\n${b}\n`)), body.includes('pins & \\1 {MEMORY_DIR} first'),
      OWNED.slice(1).map((f) => p.read(f) === shipped(f.split('/').pop())), validate, lines(status.out, /^(DRIFT|NOTE|VERDICT)/), / (\w+) \| [\d.]+ \| [\d.]+ \|/.exec(setups.out)?.[1],
      skill.code, / 0 failed, 0 warned/.test(skill.out)],
    [0, OWNED.map(() => true), [true, true, true, true], true, [true, true, true, true, true], { code: 0, out: '✅ validate PASSED\n' }, ['VERDICT=IN SYNC'], 'current', 0, true]];
});
test('GIVEN shell syntax and a quote in the scalars WHEN the install fence of SKILL.md runs THEN the text lands as it is and nothing in it runs', async () => {
  const p = project({ 'CLAUDE.md': '# P\n' }), text = "pins of `touch PWNED` and $(touch PWNED) first, the owner's limit $5";
  const fence = /```bash\n(B=\$\(mktemp -d\) &&[\s\S]*?)\n```/.exec(readFileSync(join(DIR, 'SKILL.md'), 'utf8'))[1]
    .replaceAll('${CLAUDE_SKILL_DIR}', DIR).replaceAll('${CLAUDE_PROJECT_DIR}', p.root).replace(/((?:LANGUAGE_POLICY|FOCUS_EMPHASIS)=.)\.\.\./g, (_, key) => key + text.replaceAll("'", "'\\''"));
  const emit = await exec('bash', ['-c', fence], p.root, p.env);
  return [[emit.code, lines(emit.out, /^ {2}(LANGUAGE|FOCUS)/), p.has('PWNED')], [0, [`  LANGUAGE_POLICY = ${text}`, `  FOCUS_EMPHASIS = ${text}`], false]];
});
test('GIVEN the memory dir given as a path and texts that end in a full stop WHEN emit THEN the committed skill holds neither the path nor two stops', async () => {
  const p = project({ 'CLAUDE.md': '# P\n' }), dir = join(p.home, '.claude/projects', p.root.replace(/\//g, '-'), 'memory');
  mkdirSync(dir, { recursive: true });
  const emit = await p.run('emit', { ...blocks(p), MEMORY_DIR: dir, LANGUAGE_POLICY: 'English only.', FOCUS_EMPHASIS: 'rulings first.' }), body = p.read(SKILL);
  return [[emit.code, body.includes(dir), lines(body, /the memory dir \(/).map((l) => /the memory dir \(.*?\)/.exec(l)[0]), lines(body, /^(Standing emphasis|- Language):/).map((l) => l.split('. ')[0]), (await p.run('validate')).code],
    [0, false, ['the memory dir (in scope: the `MEMORY=` row of Phase 1)'], ['Standing emphasis: rulings first', '- Language: English only'], 0]];
});
test('GIVEN no file for one block WHEN emit and validate THEN both name the open slot', async () => {
  const p = project({ 'CLAUDE.md': '# P\n' });
  const emit = await p.run('emit', blocks(p, ['FACT_CATALOGUE'])), validate = await p.run('validate');
  return [[lines(emit.out, /^OPEN/).map((l) => l.replace(/\d+/, 'N')), validate.code, lines(validate.out, /^\d+:/).map((l) => l.replace(/\d+/, 'N'))],
    [['OPEN:  N:{FACT_CATALOGUE}'], 1, ['N:{FACT_CATALOGUE}']]];
});
for (const [what, prepare, file, says] of [
  ['a live install', () => {}, SKILL, /use upgrade, it keeps the project's edits/],
  ['a parked install', (p) => p.run('disable'), PARKED, /disabled, not missing/],
]) test(`GIVEN ${what} with an edit WHEN emit THEN it refuses and no byte moves`, async () => {
  const p = await install();
  await prepare(p);
  p.edit(file, (s) => `${s}HAND EDIT\n`);
  const before = p.read(file), emit = await p.run('emit', blocks(p));
  return [[emit.code, says.test(emit.out), p.read(file) === before], [1, true, true]];
});
test('GIVEN an install that lost SKILL.md and has one edited reference WHEN emit THEN it completes and keeps the edit', async () => {
  const p = await install();
  rmSync(p.at(SKILL)); rmSync(p.at(VERIFY)); p.edit(OWNED[1], (s) => `${s}mine\n`); p.write(`${MS}/notes.md`, 'n\n');
  const status = await p.run('status'), emit = await p.run('emit', blocks(p));
  return [[lines(status.out, /^LEFT/), emit.code, OWNED.map(p.has), p.read(OWNED[1]).endsWith('mine\n'), p.read(`${MS}/notes.md`), (await p.run('validate')).code],
    [[`LEFT=${NAMES.join(' ')} (install completes it and keeps edited files)`], 0, OWNED.map(() => true), true, 'n\n', 0]];
});

// ── project folder: nearest install from the session folder up to the Git top ─────
test('GIVEN installs in web/, api/ and at the repo top WHEN a session runs below them THEN the nearest one is the project and a removal leaves the state of the others', async () => {
  const p = project({ 'web/deep/x': '', 'api/CLAUDE.md': '# A\n', 'lib/x': '' }, { git: true });
  const from = (dir, mode) => p.run(mode, { ...blocks(p), CLAUDE_PROJECT_DIR: p.at(dir) }, p.at(dir));
  const seen = async (dir) => lines((await from(dir, 'status')).out, /^(TARGET|INSTALLED)/);
  const states = () => readdirSync(p.at('.git')).filter((f) => f.startsWith('memory-sync')).sort();
  for (const dir of ['web', 'api']) { await from(dir, 'emit'); await exec('bash', ['-c', MARK], p.at(dir), p.env); }
  const none = await seen('lib');
  await from('.', 'emit');
  const found = [await seen('web/deep'), await seen('lib')], again = await from('lib', 'emit'), parked = await from('lib', 'disable'), still = await seen('lib'), before = states();
  const removed = await from('web/deep', 'uninstall');
  return [[none, found, again.code, [parked.code, still], before, removed.code, p.has(`web/${SKILL}`), states()],
    [[`TARGET=${p.at('lib')}`, 'INSTALLED=no'], [[`TARGET=${p.at('web')}`, 'INSTALLED=yes'], [`TARGET=${p.root}`, 'INSTALLED=yes']], 1, [0, [`TARGET=${p.root}`, 'INSTALLED=parked']],
      ['api', 'web'].flatMap((d) => [`memory-sync@${d}.state`, `memory-sync@${d}.state.files`]), 0, false, ['memory-sync@api.state', 'memory-sync@api.state.files']]];
});

// ── upgrade restores nothing the owner removed ──────────────────────────────────
const setSum = (name, text) => (s) => s.replace(new RegExp(`${name}:\\d+`), `${name}:${crc(text)}`);
// A `cksum` that answers with the recorded sum of a released text for its stand-in.
const OLD_SUM = join(BASE, 'old-sum');
mkdirSync(OLD_SUM);
writeFileSync(join(OLD_SUM, 'cksum'), `#!/bin/sh\nt=$(cat)\n[ "$t" != 'text of 6.16.1' ] || { echo '2864546515 9'; exit; }\nprintf '%s\\n' "$t" | ${execFileSync('sh', ['-c', 'command -v cksum'], { encoding: 'utf8' }).trim()}\n`, { mode: 0o755 });
const uncite = (name) => (s) => s.replaceAll(name, 'gone');
const REF = (n) => (n === 'verify.sh' ? VERIFY : `${MS}/references/${n}`);
const KEPT = (n) => `REF KEPT: ${REF(n)} (edited here; compare: diff -u ${join(REFS, n)} ${REF(n)})`;
for (const [state, name, prepare, row, after] of [
  ['untouched', 'memory-guide.md', () => {}, (n) => `REF OK: ${REF(n)}`, shipped],
  ['only our stamp line is older', 'agent-audit.md', (p, n) => p.edit(REF(n), (s) => s.replace(/ version=\S+/, ' version=1.0.0')), (n) => `REF UPDATED: ${REF(n)}`, shipped],
  ['an older shipped text nobody edited', 'hard-sync.md', (p, n) => { p.write(REF(n), 'old\n'); p.edit(SKILL, setSum(n, 'old\n')); }, (n) => `REF UPDATED: ${REF(n)}`, shipped],
  ['edited here', 'prompting-guide.md', (p, n) => p.write(REF(n), 'mine\n'), KEPT, () => 'mine\n'],
  ['edited, no checksum on record', 'prompting-guide.md', (p, n) => { p.write(REF(n), 'mine\n'); p.edit(SKILL, (s) => s.replace(/^refs_cksum.*\n/m, '')); }, KEPT, () => 'mine\n'],
  ['the text of 6.16.1 nobody edited, no checksum on record', 'memory-guide.md', (p, n) => { p.write(REF(n), 'text of 6.16.1\n'); p.edit(SKILL, (s) => s.replace(/^refs_cksum.*\n/m, '')); p.env.PATH = `${OLD_SUM}:${p.env.PATH}`; },
    (n) => `REF UPDATED: ${REF(n)}`, shipped],
  ['missing, SKILL.md names it', 'hard-sync.md', (p, n) => rmSync(p.at(REF(n))), (n) => `REF RESTORED: ${REF(n)}`, shipped],
  ['missing, SKILL.md no longer names it', 'hard-sync.md', (p, n) => { rmSync(p.at(REF(n))); p.edit(SKILL, uncite(n)); }, (n) => `REF DROPPED: ${REF(n)} (removed here)`, () => '(ABSENT)'],
  ['a script that differs', 'verify.sh', (p, n) => p.write(REF(n), 'old\n'), (n) => `REF UPDATED: ${REF(n)}`, shipped],
  ['no script and no mention of it', 'verify.sh', (p, n) => { rmSync(p.at(REF(n))); p.edit(SKILL, uncite(n)); }, (n) => `REF DROPPED: ${REF(n)} (this skill does not use it)`, () => '(ABSENT)'],
]) test(`GIVEN ${name}: ${state} WHEN restamp THEN one matching row, the file as the row says, validate passes`, async () => {
  const p = await install();
  await prepare(p, name);
  const restamp = await p.run('restamp');
  return [[restamp.code, lines(restamp.out, new RegExp(`^REF .*/${name.replace('.', '\\.')}( |$)`)), p.read(REF(name)), (await p.run('validate')).code], [0, [row(name)], after(name), 0]];
});

const OLD_BODY = 'Read references/memory-guide.md\n\n---\nversion: stays\nlast line without newline';
const old = (extra = '') => `---\nname: memory-sync\ndoc_type: user\nversion: "6.10.0"\ncontent_version: "1.0.0"\ngenerated_by: "brewdoc:memory-sync-setup"\n${extra}---\n${OLD_BODY}`;
test('GIVEN an old install WHEN section is inserted and restamp runs THEN only stamp keys and the section with its closing text are new, and the gap is offered once', async () => {
  const p = project({ [SKILL]: old('disable-model-invocation: true\n'), [`${MS}/references/memory-guide.md`]: 'cut by the owner\n' });
  const template = shipped('SKILL.md.template'), from = template.indexOf('<!-- BEGIN one-writer -->'), end = template.indexOf('<!-- END one-writer -->');
  const first = await p.run('status'), section = await p.run('section one-writer');
  p.edit(SKILL, (s) => `${s}\n${section.out}no newline at the end`);
  const offered = await p.run('status'), restamp = await p.run('restamp'), body = p.read(SKILL), head = body.split('\n---\n')[0];
  p.edit(SKILL, (s) => s.split('\n<!-- BEGIN one-writer -->')[0]);
  const removed = await p.run('status');
  const gap = (s) => lines(s.out, /^(CONTRACT_MISSING|NOTE)/);
  return [
    [gap(first), section.out === `${template.slice(from, template.indexOf('\n## ', end)).trimEnd()}\n`, section.out.slice(section.out.indexOf('<!-- END')).includes('LOST-CHECK'), gap(offered), restamp.code, body.slice(head.length + 5),
      head.split('\n').map((l) => l.split(':')[0]), head.includes('\ndoc_type: user\n'), p.has(VERIFY), OWNED.slice(2, 5).map(p.has), gap(removed), lines(removed.out, /^VERDICT/)],
    [['CONTRACT_MISSING=one-writer'], true, true, [], 0, `${OLD_BODY}\n${section.out}no newline at the end`,
      ['---', 'name', 'disable-model-invocation', 'doc_type', 'version', 'content_version', 'generated_by', 'last_updated', 'surface_files', 'refs_cksum'], true, false, [false, false, false],
      ['NOTE=no one-writer section here: two batches can each delete their copy of one fact'], ['VERDICT=IN SYNC']]];
});
test("GIVEN an install with the memory dir as a path of another machine WHEN status, the named lines are replaced, validate THEN our three lines are asked for and the owner's stay", async () => {
  const p = await install(), old = '/Users/x/.claude/projects/-Users-x-repo/memory', note = `Never open \`${old}/old.md\`; \`${old}\` is backed up.`;
  p.edit(SKILL, (s) => `${s}\n${note}\nthe session memory dir\n\`${old}\` and every per-agent store.\nMemory dir: \`${old}\` (\`none\` = its batch dropped).\n\`\`\`bash\nfind "$HOME${old.slice(8)}" -name '*.md'\n\`\`\`\n`);
  const at = (text) => p.read(SKILL).split('\n').findIndex((l) => l.startsWith(text)) + 1, named = [at(`\`${old}`), at('Memory dir:'), at('find "$HOME')].join(' ');
  const status = await p.run('status'), validate = await p.run('validate');
  p.edit(SKILL, (s) => s.split('\n').map((l, i) => (named.split(' ').includes(`${i + 1}`) ? l.replace(`$HOME${old.slice(8)}`, '$MEMORY_DIR').replace(`\`${old}\``, "(of the session's profile)") : l)).join('\n'));
  return [[lines(status.out, /^DRIFT/), validate.code, lines(validate.out, /^❌/).map((l) => /lines [\d ]+/.exec(l)?.[0]), (await p.run('validate')).code, lines((await p.run('status')).out, /^(DRIFT|VERDICT)/), p.read(SKILL).includes(`\n${note}\n`)],
    [[`DRIFT=the memory dir is a path of one machine and profile, lines ${named}`], 1, [`lines ${named}`], 0, ['VERDICT=IN SYNC'], true]];
});
test('GIVEN an install stamped by a newer plugin WHEN status and validate THEN neither asks for a step back', async () => {
  const p = await install();
  p.edit(SKILL, (s) => s.replace(/^content_version: .*/m, 'content_version: "99.10.0"'));
  const status = await p.run('status'), validate = await p.run('validate');
  return [[lines(status.out, /^(DRIFT|VERDICT)/), validate.code], [['VERDICT=IN SYNC'], 0]];
});
test("GIVEN the project's own skill under our name WHEN any mode runs THEN status says so and nothing changes", async () => {
  const own = '---\nname: memory-sync\n---\nours\n', p = project({ [SKILL]: own, [`${MS}/references/theirs.md`]: 'x\n' });
  const status = await p.run('status'), codes = [];
  for (const m of ['emit', 'restamp', 'validate', 'disable', 'uninstall', 'purge']) codes.push((await p.run(m)).code);
  return [[lines(status.out, /^(INSTALLED|VERDICT)/), codes, p.read(SKILL), p.read(`${MS}/references/theirs.md`), OWNED.slice(1).filter(p.has)],
    [['INSTALLED=own', `VERDICT=OWN SKILL, ${SKILL} was not written by this setup`], [1, 1, 1, 1, 1, 1], own, 'x\n', []]];
});
test('GIVEN a project below the repo top WHEN an owned and a foreign file change between the upgrade fences THEN only the foreign one is OUTSIDE', async () => {
  const p = project({ 'sub/CLAUDE.md': '# S\n' }, { git: true }), sub = p.at('sub');
  const env = { ...p.env, CLAUDE_PROJECT_DIR: sub };
  await exec('bash', [GEN, 'emit'], sub, env);
  const upgrade = readFileSync(join(DIR, 'SKILL.md'), 'utf8').split('\n## upgrade\n')[1].split('\n## ')[0];
  const fences = [...upgrade.matchAll(/```bash\n([\s\S]*?)\n *```/g)].map((m) => m[1].trim().replaceAll('${CLAUDE_SKILL_DIR}', DIR).replaceAll('<the TARGET path>', sub));
  const snap = await exec('bash', ['-c', fences[0]], p.root, env);
  p.edit(`sub/${SKILL}`, (s) => `${s}x\n`); p.write('outside.txt', 'z\n');
  const check = await exec('bash', ['-c', fences[1]], p.root, env);
  return [[fences.length, snap.code, check.code, lines(check.out, /^OUTSIDE/)], [2, 0, 1, ['OUTSIDE outside.txt']]];
});

// ── parking and removal ─────────────────────────────────────────────────────────
test('GIVEN an edited install WHEN disable, status, restamp, enable THEN the text only changes its name', async () => {
  const p = await install();
  p.edit(SKILL, (s) => `${s}HAND EDIT\n`);
  const before = p.read(SKILL), off = await p.run('disable'), parked = [p.read(PARKED) === before, p.has(SKILL)];
  const status = await p.run('status'), restamp = await p.run('restamp'), on = await p.run('enable'), again = await p.run('enable');
  p.write(PARKED, 'second copy\n');
  const both = await p.run('disable');
  return [[off.code, parked, lines(status.out, /^(INSTALLED|VERDICT)/), restamp.code, /run 'generate.sh enable' first, then restamp/.test(restamp.out), on.code, again.out, both.code, p.read(SKILL) === before, p.read(PARKED)],
    [0, [true, false], ['INSTALLED=parked', 'VERDICT=PARKED - IN SYNC'], 1, true, 0, '✅ already enabled\n', 1, true, 'second copy\n']];
});
// The state comes from the installed verify.sh itself, so a new state file there turns this red.
const MARK = `RUN=$(printf 'printf "root\\\\tCLAUDE.md\\\\t\\\\n"\\n' | bash ${VERIFY} inventory full | sed -n 's/^RUN=//p'); bash ${VERIFY} mark "$RUN" full`;
for (const [mode, git, kept] of [['uninstall', true, true], ['uninstall', false, true], ['purge', true, false]]) {
  test(`GIVEN an install ${git ? 'in' : 'outside'} Git with an added file and a last-sync state WHEN ${mode} THEN our files and state go, the added file ${kept ? 'stays and is listed' : 'goes too'}`, async () => {
    const p = await install({ 'CLAUDE.md': '# P\n' }, { git }), note = `${MS}/notes.md`;
    const states = (dir) => (p.has(dir) ? readdirSync(p.at(dir)).filter((f) => /sync[.-]state/.test(f)).sort() : []);
    const mark = await exec('bash', ['-c', MARK], p.root, p.env), where = git ? '.git' : MS, name = git ? 'memory-sync.state' : '.sync-state';
    p.write(note, 'n\n');
    const before = states(where), r = await p.run(mode);
    return [[mark.code, before, r.code, OWNED.filter(p.has), states(where), p.has(note), lines(r.out, /^KEPT/)],
      [0, [name, `${name}.files`], 0, [], [], kept, kept ? [`KEPT:    ${note}`] : []]];
  });
}

// ── scan and the surface count ──────────────────────────────────────────────────
const counts = (n) => `${n.reduce((a, b) => a + b, 0)} files: ${n[0]} root, ${n[1]} nested CLAUDE.md, ${n[2]} AGENTS.md, ${n[3]} rules, ${n[4]} conventions, ${n[5]} agents, ${n[6]} skill files`;
for (const [name, opts, files, want] of [
  ['nested rules and agents, no vendored copy', {}, ['CLAUDE.md', '.claude/rules/a.md', '.claude/rules/x/y/b c.md', '.claude/rules/x/r.txt', '.claude/rules/node_modules/c.md', '.claude/agents/review/e.md', '.claude/convention/r.md',
    '.claude/convention/deep/o.md', '.claude/skills/build/SKILL.md', '.claude/skills/build/node_modules/m/README.md'], [1, 0, 0, 2, 1, 1, 1]],
  ['report snapshots and worktree checkouts', {}, ['CLAUDE.md', 'app/CLAUDE.md', '.claude/reports/r/CLAUDE.md', '.codex/reports/r/AGENTS.md', '.claude/worktrees/f/app/CLAUDE.md'], [1, 1, 0, 0, 0, 0, 0]],
  ['copies in git-ignored folders', { git: true, ignore: 'runtime/\n' }, ['CLAUDE.md', 'AGENTS.md', 'app/CLAUDE.md', 'runtime/g/CLAUDE.md', 'runtime/AGENTS.md'], [1, 1, 1, 0, 0, 0, 0]],
  ['CLAUDE.md ignored by its own name', { git: true, ignore: 'CLAUDE.md\n' }, ['CLAUDE.md', 'app/CLAUDE.md', 'lib/deep/CLAUDE.md'], [1, 2, 0, 0, 0, 0, 0]],
]) test(`GIVEN ${name} WHEN scan, emit and status THEN all count the same files`, async () => {
  const p = project(Object.fromEntries(files.map((f) => [f, '# m\n'])), opts);
  if (opts.ignore) p.write('.gitignore', opts.ignore);
  const scan = await p.run('scan');
  await p.run('emit', { ...blocks(p), SURFACE_COUNTS: '78 files by hand' });
  const status = await p.run('status');
  return [[lines(scan.out, /^SURFACE_COUNTS=/), lines(p.read(SKILL), /^surface_files:/), lines(status.out, /^(SURFACE|DRIFT)/)],
    [[`SURFACE_COUNTS=${counts(want)}`], [`surface_files: "${counts(want)}"`], [`SURFACE_STAMPED=${counts(want)}`, `SURFACE_NOW=${counts(want)}`]]];
});
test('GIVEN every `paths:` form, a link, a dangling link, vendor markers and an agent store WHEN scan THEN one exact row each', async () => {
  const p = project({
    '.claude/rules/a-block.md': '---\npaths:\n  - "src/a/**"\n  - "src/b/**"\n---\n# B\n', '.claude/rules/b-flush.md': '---\npaths:\n- src/c/**\n\n  # note\n- src/d/**\ndescription: x\n---\n# F\n',
    '.claude/rules/c-flow.md': '---\npaths: ["src/e/**"]\n---\n# F', '.claude/rules/d-body.md': '# Body\n\npaths: not/this\n',
    'app/.claude/agent-memory/dev/MEMORY.md': 'x\n', 'AGENTS.md': '<!-- BEGIN x -->\ntext\n<!-- END x -->\n\n', '.claude/agents/sub/dev.md': '---\nname: dev\ndescription: "Writes code"\n---\nname: no\n',
    '.claude/agents/ed.md': '---\nname: ed\ntools: Read, Edit\ndescription: Edits\n---\n', '.claude/agents/ro.md': '---\nname: ro\ntools:\n  - Read\n  - NotebookEdit\ndescription: Looks\n---\n',
  });
  symlinkSync('../../AGENTS.md', p.at('.claude/rules/e-link.md')); symlinkSync('nowhere', p.at('.claude/rules/f-gone.md')); symlinkSync('../AGENTS.md', p.at('app/AGENTS.md'));
  const scan = await p.run('scan');
  return [[scan.code, lines(scan.out, /^(LINK [./]|\.\/|\.claude\/)/)], [0, [
    './AGENTS.md :: VENDOR-MARKED (whole file between the markers of another tool)', 'LINK ./app/AGENTS.md -> ../AGENTS.md',
    '.claude/rules/a-block.md :: 6 lines :: ["src/a/**", "src/b/**"]', '.claude/rules/b-flush.md :: 9 lines :: [src/c/**, src/d/**]', '.claude/rules/c-flow.md :: 4 lines :: ["src/e/**"]',
    '.claude/rules/d-body.md :: 3 lines :: (no paths:)', 'LINK .claude/rules/e-link.md -> ../../AGENTS.md', 'LINK .claude/rules/f-gone.md -> nowhere (dangling)', '.claude/agents/ed.md :: ed :: Edits', '.claude/agents/ro.md :: ro (read-only) :: Looks', '.claude/agents/sub/dev.md :: dev :: Writes code', './app/.claude/agent-memory/dev']]];
});

// ── derived values ──────────────────────────────────────────────────────────────
const setting = (dir) => JSON.stringify({ autoMemoryDirectory: dir }, null, 1);
const slug = (path, re) => path.replace(re, '-');
for (const [name, prepare, want] of [
  ['a profile setting only, with ~', (p, cfg) => writeFileSync(join(cfg, 'settings.json'), setting('~/mem')), (p) => join(p.home, 'mem')],
  ['local, project and profile settings', (p, cfg) => { writeFileSync(join(cfg, 'settings.json'), setting('/u')); p.write('.claude/settings.json', setting('/p')); p.write('.claude/settings.local.json', setting('/l')); }, () => '/l'],
  ['a folder that replaces / only', (p, cfg) => mkdirSync(join(cfg, 'projects', slug(p.root, /\//g), 'memory'), { recursive: true }), (p, cfg) => join(cfg, 'projects', slug(p.root, /\//g), 'memory')],
  ['a folder that replaces every other character', (p, cfg) => mkdirSync(join(cfg, 'projects', slug(p.at('a.b_c d'), /[^A-Za-z0-9]/g), 'memory'), { recursive: true }),
    (p, cfg) => join(cfg, 'projects', slug(p.at('a.b_c d'), /[^A-Za-z0-9]/g), 'memory'), 'a.b_c d'],
  ['a linked worktree', (p, cfg) => { p.git('commit', '-q', '--allow-empty', '-m', 'x'); p.git('worktree', 'add', '-q', '../wt'); mkdirSync(join(cfg, 'projects', slug(p.root, /\//g), 'memory'), { recursive: true }); },
    (p, cfg) => join(cfg, 'projects', slug(p.root, /\//g), 'memory'), '../wt'],
  ['memory in another profile only', (p) => mkdirSync(join(p.home, '.claude/projects', slug(p.root, /\//g), 'memory'), { recursive: true }), () => 'none'],
]) test(`GIVEN ${name} WHEN scan under a profile THEN MEMORY_DIR is that folder`, async () => {
  const p = project({ 'a.b_c d/CLAUDE.md': '# x\n' }, { git: name.includes('worktree') }), cfg = join(p.home, 'profile');
  mkdirSync(cfg);
  prepare(p, cfg);
  const where = name.includes('worktree') ? p.at('../wt') : name.includes('every other') ? p.at('a.b_c d') : p.root;
  const scan = await p.run('scan', { CLAUDE_CONFIG_DIR: cfg, CLAUDE_PROJECT_DIR: where });
  return [lines(scan.out, /^MEMORY_DIR=/), [`MEMORY_DIR=${want(p, cfg)}`]];
});
test('GIVEN remotes and branches WHEN emit THEN the branch is derived or asked for, never guessed', async () => {
  const p = project({ 'CLAUDE.md': '# P\n' }, { git: true }), seen = [];
  const branch = async (more) => { const r = await p.run('emit', { ...blocks(p), ...more }); await p.run('uninstall'); return [r.code, lines(r.out, /DEFAULT_BRANCH/).map((l) => l.trim())]; };
  seen.push(await branch());
  p.git('commit', '-q', '--allow-empty', '-m', 'x'); p.git('branch', 'dev');
  seen.push(await branch(), await branch({ DEFAULT_BRANCH: 'dev' }));
  p.git('remote', 'add', 'up', '/nowhere'); p.git('symbolic-ref', 'refs/remotes/up/HEAD', 'refs/remotes/up/staging');
  seen.push(await branch());
  return [seen, [[0, ['DEFAULT_BRANCH = trunk']], [1, ['❌ FAILED: several branches and no remote HEAD: ask for the default branch, export DEFAULT_BRANCH=<name>']], [0, ['DEFAULT_BRANCH = dev']], [0, ['DEFAULT_BRANCH = staging']]]];
});
test('GIVEN a run by hand below a project, a profile and nothing WHEN status THEN the project is found and the others are refused', async () => {
  const p = project({ 'repo/pkg/src/x': '', 'repo/pkg/.claude/x': '', 'plain/.claude/x': '', 'plain/a/x': '', 'none/x': '' });
  mkdirSync(p.at('repo/.git')); mkdirSync(join(p.home, '.claude')); mkdirSync(join(p.home, 'notes'));
  const from = async (cwd, more) => { const r = await p.run('status', { CLAUDE_PROJECT_DIR: '', ...more }, cwd); return [r.code, r.out.split('\n')[0]]; };
  return [[await from(p.at('repo/pkg/src')), await from(p.at('plain/a')), (await from(p.at('none')))[0], (await from(join(p.home, 'notes')))[0], await from(p.root, { CLAUDE_PROJECT_DIR: p.home })],
    [[0, `TARGET=${p.at('repo')}`], [0, `TARGET=${p.at('plain')}`], 1, 1, [1, `❌ FAILED: ${p.home} holds a Claude profile, it is not a project`]]];
});

// ── a crashed tool never reads as a result ──────────────────────────────────────
const AWK = execFileSync('sh', ['-c', 'command -v awk'], { encoding: 'utf8' }).trim();
const BIN = join(BASE, 'bin');
mkdirSync(BIN);
writeFileSync(join(BIN, 'awk'), `#!/bin/sh\ncase "$*" in *"$AWK_CRASH"*) exit 2 ;; esac\nexec ${AWK} "$@"\n`);
chmodSync(join(BIN, 'awk'), 0o755);
for (const [mode, program] of [['scan', 'inlist'], ['scan', 'VENDOR-MARKED'], ['status', 'nested CLAUDE.md'], ['status', 'index($0, k ":")'],
  ['validate', 'index($0, k ":")'], ['restamp', 'print NR; exit'], ['emit', 'MEMORY_SYNC_BLOCKS']]) {
  test(`GIVEN awk dies on the program with \`${program}\` WHEN ${mode} THEN rc 1 naming awk, no verdict, SKILL.md as before`, async () => {
    const attempt = async (crash) => {
      const files = { 'CLAUDE.md': '# P\n', 'AGENTS.md': '# A\n', '.claude/rules/r.md': '# R\n' };
      const p = mode === 'emit' ? project(files) : await install(files), before = p.read(SKILL);
      const r = await p.run(mode, { ...blocks(p), PATH: `${BIN}:${p.env.PATH}`, AWK_CRASH: crash });
      return [r.code, /❌ FAILED: awk cannot/.test(r.out), /PASSED|VERDICT|SURFACE_COUNTS|WROTE: \S+SKILL|STAMPED/.test(r.out), p.read(SKILL) === before];
    };
    const [control, crashed] = [await attempt('no such program'), await attempt(program)];
    return [[control.slice(0, 3), crashed], [[0, false, true], [1, true, false, true]]];
  });
}

// ── run: independent cases, eight at a time ─────────────────────────────────────
let failed = 0;
const queue = cases.map((c, i) => [i, ...c]), report = [];
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let c = queue.shift(); c; c = queue.shift()) {
    const [i, name, body] = c;
    const [actual, expected] = (await body().catch((e) => [String(e.stack), 'no exception'])).map((x) => JSON.stringify(x));
    if (actual !== expected) failed++;
    report[i] = actual === expected ? `  ok   ${name}` : `  FAIL ${name}\n       expected ${expected}\n       actual   ${actual}`;
  }
}));
console.log(report.join('\n'));
rmSync(BASE, { recursive: true, force: true });
console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'}  passed=${cases.length - failed} failed=${failed}`);
process.exit(failed === 0 ? 0 : 1);
