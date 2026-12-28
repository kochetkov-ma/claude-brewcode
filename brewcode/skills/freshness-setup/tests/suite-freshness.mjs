// Behaviour of scripts/freshness.mjs: scratch projects, whole file trees before and after.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LINE, parse, RELEASED, renew, split, withFields } from '../scripts/freshness.mjs';

const SKILL = fileURLToPath(new URL('..', import.meta.url)), SCRIPT = join(SKILL, 'scripts/freshness.mjs'), REPO = join(SKILL, '../../..');
const TEXT = readFileSync(join(SKILL, 'references/freshness.md'), 'utf8'), GUIDE = '.claude/freshness.md', SKIP = '.claude/setup-skip.txt';
const PARALLEL = { concurrency: 8 }, BORN = '2026-01-05';
const worlds = [];
after(() => worlds.forEach((base) => rmSync(base, { recursive: true, force: true })));
const envOf = (base) => ({ PATH: `${join(base, 'bin')}:${process.env.PATH}`, HOME: join(base, 'home'), CLAUDE_CONFIG_DIR: join(base, 'cfg'), TMPDIR: base, GIT_CONFIG_GLOBAL: join(base, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_DATE: `${BORN}T12:00:00`, GIT_COMMITTER_DATE: `${BORN}T12:00:00`, GIT_AUTHOR_NAME: 't', GIT_COMMITTER_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_EMAIL: 't@example.com' });
const put = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };

// `tree` is committed, `later` comes on top uncommitted; `{ link }` = a symbolic link.
function world(tree, { later = {}, ignore = '' } = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'freshness-setup-'))), top = join(base, 'p');
  worlds.push(base);
  for (const dir of ['p', 'home', 'cfg']) mkdirSync(join(base, dir));
  put(join(base, 'ignore'), ignore);
  put(join(base, 'gitconfig'), `[core]\n\texcludesFile = ${join(base, 'ignore')}\n`);
  const git = (...args) => execFileSync('git', args, { cwd: top, env: envOf(base) });
  const write = (files) => Object.entries(files).forEach(([path, text]) => (typeof text === 'object' ? (mkdirSync(dirname(join(top, path)), { recursive: true }), symlinkSync(text.link, join(top, path))) : put(join(top, path), text)));
  git('init', '-qb', 'main');
  write(tree);
  git('add', '-Af');
  git('commit', '-qm', 'init', '--allow-empty');
  write(later);
  return { base, top, git, write };
}
const today = new Date().toLocaleDateString('sv');
function snapshot({ base, top }) {
  const files = readdirSync(base, { recursive: true }).filter((path) => !/^(home|bin|ignore|gitconfig)|^p\/\.git(\/|$)/.test(path) && !(lstatSync(join(base, path)).isDirectory()));
  return Object.fromEntries(files.sort().map((path) => {
    const full = join(base, path), text = lstatSync(full).isSymbolicLink() ? { link: readlinkSync(full) } : readFileSync(full, 'latin1').replaceAll(today, '<today>').replaceAll(base, '<base>');
    return [(path.startsWith('p/') ? relative(top, full) : path).replace(/\.bak\.\d+$/, '.bak.<epoch>'), text];
  }));
}
const run = ({ base, top }, args, root = top) => new Promise((done) => {
  execFile(process.execPath, [SCRIPT, ...(Array.isArray(args) ? args : args.split(' ')), '--root', root], { env: envOf(base), cwd: base }, (error, stdout, stderr) => done({ rc: error ? error.code : 0, out: (stdout + stderr).replaceAll(today, '<today>').replaceAll(base, '<base>').trimEnd().split('\n') }));
});
// Runs the calls in order; a word in capitals is an act of the owner. Resolves to the last output.
async function play(w, calls) {
  const acts = { COMMIT: () => { w.git('add', '-Af'); w.git('commit', '-qm', 'x'); }, OUT: () => w.write({ '.claude/rules/b.md': 'b\n' }), CUT: () => w.write({ 'CLAUDE.md': '# P\n' }), EDIT: () => w.write({ [GUIDE]: edited }), NEW: () => w.write({ '.claude/rules/c.md': 'c\n' }),
    RACE: () => { put(join(w.base, 'bin/git'), '#!/bin/sh\ncase " $* " in *" log "*) echo mine > .claude/rules/b.md ;; esac\nPATH=${PATH#*:}\nexec git "$@"\n'); chmodSync(join(w.base, 'bin/git'), 0o755); } };
  let last;
  for (const call of calls) if (acts[call]) acts[call](); else last = await run(w, call);
  return last.out;
}
const raw = (text) => (typeof text === 'string' ? Buffer.from(text).toString('latin1').replaceAll(today, '<today>') : text);
const tree = (files) => Object.fromEntries(Object.entries(files).filter(([, text]) => text !== null).map(([path, text]) => [path, raw(text)]).sort(([a], [b]) => (a < b ? -1 : 1)));

const RULE = LINE(`\`${GUIDE}\``), dated = (days, more = '', date = BORN) => `last_updated: "${date}"\nupdate_every: ${days}d\n${more}`;
const fresh = (days, body, more) => `---\n${dated(days, more)}---\n\n${body}`;

// ── auto on a project with every kind of file ──
const KIT = '---\nname: task-tracker\ngenerated_by: "brewtools:task-board-setup"\n---\nkit\n';
const MIXED = {
  // path: [text, text afterwards or 'same']
  'CLAUDE.md': ['# Проект\n\nSee [api](docs/api.md), `docs/seo.md`, @docs/imported.md, [page](site/docs/page.md), [log](CHANGELOG.md), `README.md`, [t](.github/x_template.md), [r](docs/2026-01-02-audit.md), [p](plug/ref.md), [n](notes.md), [k](kit/SKILL.md), [far](design/far.md), [post](blog/20260102.md) and [gone](docs/gone.md).\n\n```\n[no](docs/fenced.md)\n```\n',
    (text) => `${fresh(10, text)}\n${RULE}\n`],
  'sub/CLAUDE.md': ['# Sub\n', fresh(10, '# Sub\n')],
  '.claude/agents/dev.md': ['---\nname: dev\ndescription: "d"\ngenerated_by: "brewcode:teams-setup"\nlast_updated: "2026-01-02"\n---\nx\n', '---\nname: dev\nupdate_every: 10d\ndescription: "d"\ngenerated_by: "brewcode:teams-setup"\nlast_updated: "2026-01-02"\n---\nx\n'],
  '.claude/agents/own.md': ['---\nname: own\nupdate_every: 3d\nupdate_mode: ask\n---\nx\n', 'same'],
  '.claude/agents/task-tracker.md': [KIT, 'same'],
  '.claude/agents/link.md': [{ link: 'dev.md' }, 'same'],
  '.claude/agents/broken.md': ['---\nname: broken\ndescription: "no end\n---\nx\n', 'same'],
  '.claude/rules/a.md': ['---\npaths:\n  - "src/**"\n---\nx', '---\npaths:\n  - "src/**"\nlast_updated: "2026-01-05"\nupdate_every: 7d\n---\nx'],
  '.claude/rules/copy.md': ['<!-- GENERATED from b.md, never edit here -->\nx\n', 'same'],
  '.claude/convention/reference-patterns.md': ['---\ngenerated_by: "brewcode:convention-setup"\nlast_updated: "2026-01-03"\n---\nx\n', '---\ngenerated_by: "brewcode:convention-setup"\nlast_updated: "2026-01-03"\nupdate_every: 7d\ncode_read: "2026-01-03"\n---\nx\n'],
  '.claude/skills/s/SKILL.md': ['---\nname: s\n---\nSee `references/r.md`.\n', `---\nname: s\n${dated(14)}---\nSee \`references/r.md\`.\n`],
  '.claude/skills/s/references/r.md': ['r\n', fresh(14, 'r\n')],
  '.claude/skills/s/assets/form.md': ['f\n', 'same'],
  '.claude/teams/t/team.md': ['# Team\n', 'same'],
  '.claude/teams/t/refs/dev.md': ['r\n', fresh(7, 'r\n')],
  '.claude/teams/t/refs/ops.md': ['---\ngenerated_by: "brewcode:teams-setup"\nlast_updated: "2026-01-02"\n---\nr\n', '---\ngenerated_by: "brewcode:teams-setup"\nlast_updated: "2026-01-02"\nupdate_every: 7d\n---\nr\n'],
  '.codex/rules/c.md': ['c\n', fresh(7, 'c\n')],
  'docs/api.md': ['# API\n[deep](deep.md)\n', fresh(14, '# API\n[deep](deep.md)\n', 'update_compress: standard\n')],
  'docs/seo.md': ['s\n', fresh(14, 's\n', 'update_compress: standard\n')],
  'docs/imported.md': ['i\n', fresh(14, 'i\n', 'update_compress: standard\n')],
  'docs/deep.md': ['d\n', fresh(14, 'd\n', 'update_compress: standard\n')],
  'docs/fenced.md': ['f\n', fresh(14, 'f\n', 'update_compress: standard\n')],
  'docs/template-guide.md': ['g\n', fresh(14, 'g\n', 'update_compress: standard\n')],
  'docs/mail-templates/reply.md': ['g\n', 'same'],
  'docs/hub.md': ['h\n', 'same'],
  'docs/store.md': ['h\n', 'same'],
  'docs/tool.md': ['---\nowner: me\n---\nt\n', 'same'],
  'docs/SECURITY.md': ['s\n', 'same'],
  'docs/README.pt.md': ['s\n', 'same'],
  '.github/workflows/hub.yml': ['# docs/api.md\nfile: ./docs/hub.md\n', 'same'],
  'docs/ext.json': ['{"readme": "store.md", "say": "read docs/seo.md first"}', 'same'],
  'notes.md': ['n\n', fresh(14, 'n\n', 'update_compress: standard\n')],
  'kit/SKILL.md': ['---\nname: k\n---\n', 'same'],
  'kit/docs/use.md': ['u\n', 'same'],
  'design/far.md': ['f\n', 'same'],
  'blog/20260102.md': ['b\n', 'same'],
  '.agents/skills/pin/SKILL.md': ['pinned\n', 'same'],
  '.codex/pins.json': [`{"x": "${createHash('sha256').update('pinned\n').digest('hex')}"}`, 'same'],
  '.agents/skills/bought/SKILL.md': ['---\nname: bought\n---\n', 'same'],
  'skills-lock.json': ['{"skills": {"bought": {}}}', 'same'],
  '.agents/skills/made/SKILL.md': ['---\nname: made\n---\n# GENERATED. Source: x. Do not edit.\n', 'same'],
  '.claude/skills/s/references/report-template.md': ['t\n', 'same'],
  'docs/2026-01-02-audit.md': ['a\n', 'same'],
  'site/docusaurus.config.js': ['', 'same'],
  'site/docs/page.md': ['p\n', 'same'],
  'plug/.claude-plugin/plugin.json': ['{}', 'same'],
  'plug/ref.md': ['r\n', 'same'],
  'plug/CLAUDE.md': ['r\n', 'same'],
  'README.md': ['r\n', 'same'],
  'CHANGELOG.md': ['c\n', 'same'],
  '.github/x_template.md': ['t\n', 'same'],
  'tests/fixtures/CLAUDE.md': ['f\n', 'same'],
};
const MIXED_REPORT = `ADDED the fields to 17 files

| Folder | Files | Mode | Days |
|---|---|---|---|
| .claude/agents/ | 1 of 5: dev.md | auto | 10 |
| .claude/agents/ | 1 of 5: own.md | ask | 3 |
| .claude/convention/ | reference-patterns.md | auto | 7 |
| .claude/rules/ | 1 of 2: a.md | auto | 7 |
| .claude/skills/ | 2 of 4: s/SKILL.md, s/references/r.md | auto | 14 |
| .claude/teams/ | 2 of 3: t/refs/dev.md, t/refs/ops.md | auto | 7 |
| .codex/rules/ | c.md | auto | 7 |
| ./ | 2 of 5: CLAUDE.local.md, CLAUDE.md | auto | 10 |
| docs/ | 6 of 12: api.md, deep.md, fenced.md, imported.md, seo.md, template-guide.md | auto | 14 |
| ./ | 1 of 5: notes.md | auto | 14 |
| sub/ | CLAUDE.md | auto | 10 |

Left out:
- .agents/skills/bought/SKILL.md (installed by skills-lock.json, its next update overwrites them)
- .agents/skills/made/SKILL.md, .claude/rules/copy.md (generated, the next run overwrites them)
- .agents/skills/pin/SKILL.md (.codex/pins.json holds their checksum)
- .claude/agents/broken.md (a quote or bracket in its frontmatter is not closed)
- .claude/agents/link.md (links, their targets count)
- .claude/agents/task-tracker.md (belong to a setup, its upgrade renews them)
- .claude/skills/s/assets/form.md (skill files other than SKILL.md and references/)
- .claude/skills/s/references/report-template.md, .github/x_template.md, docs/mail-templates/reply.md (templates, the header would land in every copy)
- .claude/teams/t/team.md (under Never: \`.claude/teams/*/team.md\`, their upgrade renews them)
- CHANGELOG.md (changelogs)
- README.md, docs/README.pt.md, docs/SECURITY.md (public texts, people see the frontmatter)
- blog/20260102.md, site/docs/page.md (published pages and posts, a build or people see their header)
- design/far.md (linked, but outside the root and the documentation folders: name them to add them)
- docs/2026-01-02-audit.md (records, letters, reports: true for their day)
- docs/hub.md (.github/workflows/hub.yml publishes or checks them)
- docs/store.md (docs/ext.json publishes or checks them)
- docs/tool.md (their frontmatter belongs to another tool)
- kit/SKILL.md, kit/docs/use.md (part of a skill that this project ships)
- plug/CLAUDE.md, plug/ref.md (shipped by a plugin)
- tests/fixtures/CLAUDE.md (tests and fixtures)`.split('\n');

test('GIVEN a project with every kind of file, hidden by an ignore file and changed by the user WHEN auto runs twice THEN instruction files, what they link to and the documentation get the fields, nothing that others own', async () => {
  const w = world(Object.fromEntries(Object.entries(MIXED).map(([path, [text]]) => [path, text])), { later: { 'CLAUDE.local.md': `${fresh(10, 'mine\n').replace(BORN, '2026-02-01')}`, 'sub/CLAUDE.md': '# Sub\nopen change\n', [SKIP]: 'freshness-setup removed 2026-01-01\nother-setup ü\n' }, ignore: 'CLAUDE.md\nCLAUDE.local.md\n.claude/\n' });
  const plan = await run(w, 'install'), untouched = snapshot(w)['sub/CLAUDE.md'], first = await run(w, 'install --how auto --apply'), done = snapshot(w), second = await run(w, 'install --how auto --apply');
  const wanted = Object.fromEntries(Object.entries(MIXED).map(([path, [text, next]]) => [path, next === 'same' ? text : typeof next === 'function' ? next(text) : next]));
  assert.deepEqual({ new: plan.out.filter((l) => /^(NEW|MEMORY-SYNC)/.test(l)), untouched, head: first.out.slice(0, 3), report: first.out.slice(3, 3 + MIXED_REPORT.length), rc: [plan.rc, first.rc, second.rc], done, second: second.out[1], again: snapshot(w) },
    { new: ['NEW 17 files: 1 agent, 1 convention document, 2 rules, 2 skill files, 2 team details, CLAUDE.md, sub/CLAUDE.md, 4 linked documents, 3 other documents', 'MEMORY-SYNC none'], untouched: '# Sub\nopen change\n',
      head: ['project=<base>/p', 'DID add the rule line to CLAUDE.md', `DID write ${GUIDE}`], report: MIXED_REPORT, rc: [0, 0, 0],
      done: tree({ ...wanted, 'CLAUDE.local.md': fresh(10, 'mine\n').replace(BORN, '2026-02-01'), 'sub/CLAUDE.md': fresh(10, '# Sub\nopen change\n'), [SKIP]: 'other-setup ü\n', [GUIDE]: TEXT }), second: 'nothing to change', again: done }, 'plan, report and every file; the second run changes nothing');
});

// ── one file: what the fields do to its bytes ──
const F = [['last_updated', '"D"'], ['update_every', '7d']], TWO = 'last_updated: "D"\nupdate_every: 7d\n';
const HEADS = {
  'no frontmatter': ['# A\n', `---\n${TWO}---\n\n# A\n`],
  'an empty file': ['', `---\n${TWO}---\n`],
  'a blank first line': ['\n# A\n', `---\n${TWO}---\n\n# A\n`],
  'CRLF, Cyrillic, no newline at the end': ['---\r\nname: x\r\n---\r\nПривет\r\nкот', '---\r\nname: x\r\nlast_updated: "D"\r\nupdate_every: 7d\r\n---\r\nПривет\r\nкот'],
  'CRLF without frontmatter': ['a\r\nb', '---\r\nlast_updated: "D"\r\nupdate_every: 7d\r\n---\r\n\r\na\r\nb'],
  'a BOM': ['\uFEFF---\nname: x\n---\na', `\uFEFF---\nname: x\n${TWO}---\na`],
  'a BOM without frontmatter': ['\uFEFFa\n', `\uFEFF---\n${TWO}---\n\na\n`],
  'an empty frontmatter': ['---\n---\na\n', `---\n${TWO}---\na\n`],
  'a name over two lines': ['---\nname: >\n  x\nmodel: opus\n---\n', `---\nname: >\n  x\n${TWO}model: opus\n---\n`],
  'comments, lists, flow over lines and a repairable colon': ['---\n# c\ntools: [a,\n  b]\nx:\n- 1\ndescription: a: b\n---\n', `---\n# c\ntools: [a,\n  b]\nx:\n- 1\ndescription: a: b\n${TWO}---\n`],
  'a value that stands there': ['---\nupdate_every: "soon"\n---\n', '---\nupdate_every: "soon"\nlast_updated: "D"\n---\n'],
  'both values there': ['---\nupdate_every: 1d\nlast_updated: 2020-01-01\n---\n', null],
  'a rule with paths only': ['---\npaths:\n  - a\n---\n', `---\npaths:\n  - a\n${TWO}---\n`],
  'spaces behind the first line': ['--- \nname: x\n---\n', 'a line --- of its frontmatter has spaces at its end'],
  'no end': ['---\nname: x\n', 'its frontmatter is not closed'],
  'text between two rules': ['---\nJust text\n---\n', 'its frontmatter is not YAML'],
  'TOML': ['+++\na = 1\n+++\n', 'its frontmatter is not YAML from line 1'],
  'a comment before the frontmatter': ['<!-- c -->\n---\nname: x\n---\n', 'its frontmatter is not YAML from line 1'],
  'an open quote': ['---\ndescription: "a\n---\n', 'a quote or bracket in its frontmatter is not closed'],
  'a key twice': ['---\na: 1\na: 2\n---\n', 'a key stands twice in its frontmatter'],
  'a tab as indent': ['---\na:\n\t- 1\n---\n', 'its frontmatter is not YAML'],
};
test('GIVEN each form of frontmatter WHEN the fields are added THEN all other bytes stay, and a broken or foreign one is named and left', () => {
  const actual = Object.fromEntries(Object.entries(HEADS).map(([name, [text]]) => { const file = parse(Buffer.from(text)); return [name, file.bad ?? withFields(file, F)]; }));
  actual['not UTF-8'] = parse(Buffer.from([0x61, 0xff])).bad;
  assert.deepEqual(actual, { ...Object.fromEntries(Object.entries(HEADS).map(([name, [, next]]) => [name, next])), 'not UTF-8': 'not UTF-8' }, 'the text of each file afterwards, or the reason');
});

// ── options, limits and the owner's tables ──
const SMALL = { 'CLAUDE.md': '# P\n', '.claude/rules/a.md': 'a\n', '.claude/rules/b.md': 'b\n', 'docs/x.md': 'x\n', 'far/y.md': 'y\n' };
const DOC = 'update_compress: standard\n';
const DONE = { 'CLAUDE.md': `${fresh(10, '# P\n')}\n${RULE}\n`, '.claude/rules/a.md': fresh(7, 'a\n'), '.claude/rules/b.md': fresh(7, 'b\n'), 'docs/x.md': fresh(14, 'x\n', DOC), 'far/y.md': 'y\n', [GUIDE]: TEXT };
const mode = (value) => `update_mode: ${value}\n`, setup = 'install --how auto --apply';
const sync = (text) => ({ '.claude/skills/memory-sync/SKILL.md': '---\nname: memory-sync\ngenerated_by: "brewdoc:memory-sync-setup"\n---\n', '.claude/skills/memory-sync/scripts/verify.sh': text });
const LISTS = sync('case "$1" in\n  file=*) ;;\nesac\nprintf "rule\\tedit\\t.claude/rules/a.md\\t\\nrule\\tcheck\\t.claude/rules/b.md\\t\\n"\n'), OLD_SYNC = sync('exit 0\n');
const own = (from, to) => { assert.equal(TEXT.split(from).length, 2, `"${from}" stands once in freshness.md`); return TEXT.replace(from, () => to); };
const LEFT = own('they describe the past |', 'they describe the past |\n| `.claude/rules/b.md` | left out by the user |'), NEVER = own('| files that a setup copies', '| `.claude/rules/b.md` | mine |\n| files that a setup copies'), WEEKS = own('| rules | 7d |', '| `.claude/rules/b.md` | 30d | always |\n| rules | 21d |');
const WATCH = "on:\n  push:\n    paths:\n      - 'docs/a.md'\njobs:\n  x:\n    run: |\n      echo \"gates=$(changed deploy docs/b.md)\"\n      cp docs/c.md site/\n";
const ROOT = { 'gemini-extension.json': '{"contextFileName": "context.md"}', '.codex-plugin/plugin.json': '{}', 'context.md': 'x\n', 'commands/go.md': 'x\n' };
const HUNDRED = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`docs/${100 + i}.md`, 'x\n']));
const RUNS = {
  // name: [project, further options of world(), calls in this order, files that differ from DONE, a line of the last output]
  'ask, line for me alone': [SMALL, {}, ['install --how ask --line local --apply'], { 'CLAUDE.md': fresh(10, '# P\n', mode('ask')), '.claude/rules/a.md': fresh(7, 'a\n', mode('ask')), '.claude/rules/b.md': fresh(7, 'b\n', mode('ask')), 'docs/x.md': fresh(14, 'x\n', `${mode('ask')}${DOC}`), 'CLAUDE.local.md': `${RULE}\n` }, 'DID add the rule line to CLAUDE.local.md'],
  'a mode per group and a document on request': [SMALL, {}, ['install --files .claude/rules/a.md,far/ --how notify --apply', setup], { '.claude/rules/a.md': fresh(7, 'a\n', mode('notify')), 'far/y.md': fresh(14, 'y\n', `${mode('notify')}${DOC}`) }, 'ADDED the fields to 3 files'],
  'split with /memory-sync': [{ ...SMALL, ...LISTS }, {}, ['install --how recommended --apply'], { ...LISTS, '.claude/rules/a.md': fresh(7, 'a\n', mode('skill:memory-sync')) }, 'ADDED the fields to 4 files'],
  'split with a /memory-sync that does not date': [{ ...SMALL, ...OLD_SYNC }, {}, ['install --how recommended --apply'], { ...SMALL, ...OLD_SYNC, [GUIDE]: null }, 'FAIL /memory-sync cannot take files here (old: run /brewdoc:memory-sync-setup upgrade first, this one takes no single files)'],
  'days and paths of the owner': [{ ...SMALL, [GUIDE]: WEEKS }, {}, [`${setup} --line project`], { [GUIDE]: WEEKS, '.claude/rules/a.md': fresh(21, 'a\n'), '.claude/rules/b.md': fresh(30, 'b\n') }, 'DID add the rule line to CLAUDE.md'],
  'a kind the owner wants only on request': [{ ...SMALL, [GUIDE]: own('| rules | 7d | always |', '| rules | 7d | only if the user asks |') }, {}, [setup], { [GUIDE]: own('| rules | 7d | always |', '| rules | 7d | only if the user asks |'), 'CLAUDE.md': fresh(10, '# P\n'), '.claude/rules/a.md': 'a\n', '.claude/rules/b.md': 'b\n' }, '- .claude/rules/a.md, .claude/rules/b.md (the table of freshness.md says "only if the user asks")'],
  'a file under Never, asked for by name': [{ ...SMALL, [GUIDE]: NEVER }, {}, ['install --files .claude/rules/b.md --how auto --line project --apply'], { [GUIDE]: NEVER, 'CLAUDE.md': `# P\n\n${RULE}\n`, '.claude/rules/a.md': 'a\n', '.claude/rules/b.md': 'b\n', 'docs/x.md': 'x\n' }, '- .claude/rules/b.md (under Never: `.claude/rules/b.md`, mine)'],
  'left out for good, the added block goes whole, BOM and CRLF stay': [{ ...SMALL, '.claude/rules/b.md': '\uFEFFb\r\n' }, {}, [setup, 'install --never .claude/rules/b.md --apply'], { '.claude/rules/b.md': '\uFEFFb\r\n', [GUIDE]: LEFT }, 'DID take the fields out of .claude/rules/b.md'],
  'new mode and period for one file': [SMALL, {}, [setup, 'install --change --files .claude/rules/b.md --how ask --days 5 --apply'], { '.claude/rules/b.md': fresh(5, 'b\n', mode('ask')) }, 'DID change .claude/rules/b.md'],
  'new mode for all files': [SMALL, {}, [setup, 'install --change --how notify --apply'], { 'CLAUDE.md': `${fresh(10, '# P\n', mode('notify'))}\n${RULE}\n`, '.claude/rules/a.md': fresh(7, 'a\n', mode('notify')), '.claude/rules/b.md': fresh(7, 'b\n', mode('notify')), 'docs/x.md': fresh(14, 'x\n', `${mode('notify')}${DOC}`) }, 'DID change docs/x.md'],
  'left out for good, a protocol over several lines goes whole': [{ ...SMALL, '.claude/rules/b.md': '---\nupdate_every: 7d\nlast_updated: "2026-01-05"\nupdate_protocol: >\n  Commands first.\n\n  Then paths.\n\npaths:\n  - "x"\n---\nb\n' }, {}, [setup, 'install --never .claude/rules/b.md --apply'], { '.claude/rules/b.md': '---\nlast_updated: "2026-01-05"\n\npaths:\n  - "x"\n---\nb\n', [GUIDE]: LEFT }, 'DID take the fields out of .claude/rules/b.md'],
  'a file that changes while the run searches the history': [SMALL, {}, ['RACE', setup], { '.claude/rules/b.md': 'mine\n' }, 'OPEN .claude/rules/b.md: changed while this ran, left alone. Run it again'],
  'a step that fails': [{ ...SMALL, [`${SKIP}/x`]: 'x\n' }, {}, [setup], { [`${SKIP}/x`]: 'x\n' }, `FAIL EISDIR: illegal operation on a directory, read (update ${SKIP}). Changed before that: add the fields to .claude/rules/a.md, add the fields to .claude/rules/b.md, add the fields to CLAUDE.md, add the fields to docs/x.md, add the rule line to CLAUDE.md, write ${GUIDE}. Remove the cause and run the same call again`],
  'CLAUDE.md as a link to AGENTS.md, removed again': [{ 'AGENTS.md': 'a\n', 'CLAUDE.md': { link: 'AGENTS.md' } }, {}, [setup, 'uninstall --apply'], { 'AGENTS.md': fresh(10, 'a\n'), 'CLAUDE.md': { link: 'AGENTS.md' }, [GUIDE]: null, [SKIP]: 'freshness-setup removed <today>\n' }, 'DID take the line out of CLAUDE.md', true],
  'an agent and a skill file with README in the name': [{ 'CLAUDE.md': 'x\n', '.claude/agents/readme-writer.md': '---\nname: readme-writer\n---\nx\n', '.claude/skills/s/references/readme.md': 'x\n' }, {}, [setup], { 'CLAUDE.md': `${fresh(10, 'x\n')}\n${RULE}\n`, '.claude/agents/readme-writer.md': `---\nname: readme-writer\n${dated(10)}---\nx\n`, '.claude/skills/s/references/readme.md': fresh(14, 'x\n') }, 'ADDED the fields to 3 files', true],
  'documents that a workflow only watches': [{ 'CLAUDE.md': 'x\n', 'docs/a.md': 'x\n', 'docs/b.md': 'x\n', 'docs/c.md': 'x\n', '.github/workflows/w.yml': WATCH }, {}, [setup], { 'CLAUDE.md': `${fresh(10, 'x\n')}\n${RULE}\n`, 'docs/a.md': fresh(14, 'x\n', DOC), 'docs/b.md': fresh(14, 'x\n', DOC), 'docs/c.md': 'x\n', '.github/workflows/w.yml': WATCH }, '- docs/c.md (.github/workflows/w.yml publishes or checks them)', true],
  'manifests in the root ship what they name and load, not every document': [{ 'CLAUDE.md': 'x\n', ...ROOT, 'PLAN.md': 'x\n', 'docs/p.md': 'x\n' }, {}, ['install --files PLAN.md,docs/,context.md,commands/ --apply'], { 'CLAUDE.md': `x\n\n${RULE}\n`, ...ROOT, 'PLAN.md': fresh(14, 'x\n', DOC), 'docs/p.md': fresh(14, 'x\n', DOC) }, 'ADDED the fields to 2 files', true],
  'under Never, but only named': [{ 'CLAUDE.md': 'x\n', '.claude/teams/t/team.md': fresh(7, 'x\n', mode('notify')), '.claude/teams/u/team.md': fresh(7, 'x\n') }, {}, ['status'], { 'CLAUDE.md': 'x\n', '.claude/teams/t/team.md': fresh(7, 'x\n', mode('notify')), '.claude/teams/u/team.md': fresh(7, 'x\n') }, 'OPEN .claude/teams/t/team.md has the fields, but stands under Never: no check takes them out, because Claude is never told to check it (notify). Take the fields or the row out', 'bare'],
  'more than 100 documents that nothing links to': [{ 'CLAUDE.md': 'See docs/linked.md: `docs/linked.md`.\n', 'docs/linked.md': 'l\n', ...HUNDRED }, {}, [setup], { 'CLAUDE.md': `${fresh(10, 'See docs/linked.md: `docs/linked.md`.\n')}\n${RULE}\n`, 'docs/linked.md': fresh(14, 'l\n', DOC), ...HUNDRED },
    '- docs/100.md, docs/101.md, docs/102.md, docs/103.md, docs/104.md, docs/105.md, docs/106.md, docs/107.md and 93 more (101 documents that nothing links to, more than 100: name files or a folder to add them)', true],
  'field taken out in a commit': [SMALL, {}, [setup, 'COMMIT', 'OUT', 'COMMIT', setup], { '.claude/rules/b.md': 'b\n' }, '- .claude/rules/b.md (somebody took the field out earlier; name the file to add it again)'],
  'field taken out, asked for by name': [SMALL, {}, [setup, 'COMMIT', 'OUT', 'COMMIT', 'install --files .claude/rules/b.md --apply'], {}, 'ADDED the fields to 1 file'],
  'line taken out by the owner': [SMALL, {}, [setup, 'CUT', setup], { 'CLAUDE.md': fresh(10, '# P\n') }, 'OPEN the rule line was taken out and stays out: --line project or local brings it back'],
  'a line in words of the owner': [{ ...SMALL, 'CLAUDE.md': 'Follow `.claude/freshness.md`.\n' }, {}, [setup], { 'CLAUDE.md': fresh(10, 'Follow `.claude/freshness.md`.\n') }, `DID write ${GUIDE}`],
  'AGENTS.md alone': [{ 'AGENTS.md': 'a' }, {}, [setup], { 'AGENTS.md': `${fresh(10, 'a')}\n\n${RULE}` }, 'DID add the rule line to AGENTS.md', true],
  'neither CLAUDE.md nor AGENTS.md': [{ '.claude/rules/a.md': 'a\n' }, {}, [setup], { '.claude/rules/a.md': fresh(7, 'a\n') }, 'OPEN no CLAUDE.md or AGENTS.md: new files get no fields by themselves. Create one, then run install --line project', true],
  'a skill that is gone': [{ 'CLAUDE.md': fresh(10, 'x\n', mode('skill:gone')) }, {}, ['status'], { 'CLAUDE.md': fresh(10, 'x\n', mode('skill:gone')) }, 'OPEN skill:gone is not here: Claude checks nothing, one line tells you what is due: CLAUDE.md. --change --files <them> --how auto', 'bare'],
  'a project without a commit date': [{}, { later: { 'CLAUDE.md': 'x\n' } }, [setup], { 'CLAUDE.md': `---\nlast_updated: "<today>"\nupdate_every: 10d\n---\n\nx\n\n${RULE}\n` }, 'ADDED the fields to 1 file', true],
};
describe('GIVEN a project, limits and wishes WHEN install runs THEN exactly these files change and the output says it', PARALLEL, () => {
  for (const [name, [files, options, calls, wanted, line, only]] of Object.entries(RUNS)) {
    test(name, async () => {
      const w = world(files, options), out = await play(w, calls);
      assert.deepEqual({ files: snapshot(w), line: out.find((l) => l === line) }, { files: tree(only ? { ...(only === 'bare' ? {} : { [GUIDE]: TEXT }), ...wanted } : { ...DONE, ...wanted }), line }, out.join('\n'));
    });
  }
});

// ── values that nobody wrote for us: status says what the Stop hook does with them ──
const odd = (...lines) => `---\n${lines.join('\n')}\n---\nx\n`, OLDEST = 'last_updated: 2020-01-01', SKILLS = '.claude/skills';
test('GIVEN odd values in the fields WHEN status runs THEN mode, days and warnings are those of the hook', async () => {
  const w = world({
    'a/CLAUDE.md': odd(OLDEST, 'update_every: 2 weeks', 'update_mode: always'), 'b/CLAUDE.md': odd(OLDEST, 'update_every: 5 d', 'update_mode: "skill: mine"'), 'c/CLAUDE.md': odd('last_updated: soon', 'update_every: 0d'),
    'd/CLAUDE.md': odd(OLDEST, 'update_every:', 'update_mode: skill:other:check'), 'e/CLAUDE.md': odd('a: 1', 'a: 2', OLDEST, 'update_every: 9'), 'f/CLAUDE.md': odd('"update_every": 9'), 'g/CLAUDE.md': odd(`last_updated: ${today}T23:59`, 'update_every: 1d # c'),
    [`${SKILLS}/mine/SKILL.md`]: odd('name: mine', 'disable-model-invocation: true', OLDEST, 'update_every: 14d'),
  });
  assert.deepEqual((await run(w, 'status')).out.filter((l) => /^(\| [^F]|OPEN|- |Over)/.test(l)), [
    '| .claude/skills/ | mine/SKILL.md | auto | 14 |', '| a/ | CLAUDE.md | notify | 14 |', '| b/ | CLAUDE.md | skill:mine | 5 |', '| c/ | CLAUDE.md | auto | 0 |', '| d/ | CLAUDE.md | skill:other:check | 14 |', '| e/ | CLAUDE.md | auto | 9 |', '| g/ | CLAUDE.md | auto | 1 |',
    '- f/CLAUDE.md (its update_every is spelled in a way the hook does not read)',
    'Overdue now: 6 files. A check comes at the end of a long task in auto mode when a file is 3 days over; files with uncommitted changes wait.',
    'OPEN skill:mine can only be started by you: Claude checks nothing, one line tells you what is due: b/CLAUDE.md. --change --files <them> --how auto',
    'OPEN update_mode "always" is unknown and counts as notify: a/CLAUDE.md. --change --files <them> --how auto', 'OPEN no readable last_updated, counts as overdue: c/CLAUDE.md',
    'OPEN e/CLAUDE.md: a key stands twice in its frontmatter. The hook takes it all the same, this setup leaves it alone'], 'table and warnings');
});
test('GIVEN the /memory-sync of this release WHEN the files are split THEN it takes the files that it edits', async () => {
  const w = world({ ...SMALL, ...sync(readFileSync(join(REPO, 'brewdoc/skills/memory-sync-setup/references/verify.sh'), 'utf8')) });
  assert.deepEqual((await run(w, 'install')).out.filter((l) => l.startsWith('MEMORY-SYNC')), ['MEMORY-SYNC takes 3 of them'], 'CLAUDE.md and two rules');
});

// ── the other modes ──
const EMPTY = `${GUIDE}.disabled`, removed = 'freshness-setup removed <today>\n', edited = own('No commit, no build', 'No commit, a build');
const WORLD_LINE = LINE(`the project's \`${GUIDE}\`, else \`<base>/cfg/freshness.md\`,`);
const GLOBAL = { 'cfg/CLAUDE.md': `${WORLD_LINE}\n`, 'cfg/freshness.md': TEXT }, PLAIN = { ...DONE, 'CLAUDE.md': fresh(10, '# P\n') };
const LIFE = {
  // name: [calls after `install`, files that differ from DONE, last line of interest]
  'disable twice': [setup, ['disable --apply', 'disable --apply'], { [GUIDE]: null, [EMPTY]: TEXT }, 'nothing to change'],
  'disable and enable': [setup, ['disable --apply', 'enable --apply'], {}, `DID rename ${EMPTY} to freshness.md`],
  'install while disabled': [setup, ['disable --apply', setup], { [GUIDE]: null, [EMPTY]: TEXT }, 'FAIL it is disabled, not missing: run enable first'],
  'uninstall': [setup, ['uninstall --apply'], { 'CLAUDE.md': fresh(10, '# P\n'), [GUIDE]: null, [SKIP]: removed }, `DID delete ${GUIDE}`],
  'uninstall while disabled, then install': [setup, ['disable --apply', 'uninstall --apply', setup], {}, 'DID add the rule line to CLAUDE.md'],
  'uninstall of an edited text': [setup, ['EDIT', 'uninstall --apply'], { 'CLAUDE.md': fresh(10, '# P\n'), [GUIDE]: null, [`${GUIDE}.bak.<epoch>`]: edited, [SKIP]: removed }, `DID rename ${GUIDE} to freshness.md.bak.<epoch>, edited here and not in Git`],
  'uninstall of an edited text in Git': [setup, ['EDIT', 'COMMIT', 'uninstall --apply'], { 'CLAUDE.md': fresh(10, '# P\n'), [GUIDE]: null, [SKIP]: removed }, `DID delete ${GUIDE}, edited here, Git holds it`],
  'uninstall of nothing': [setup, ['uninstall --apply', 'uninstall --apply'], { 'CLAUDE.md': fresh(10, '# P\n'), [GUIDE]: null, [SKIP]: removed }, `FAIL not installed: no ${GUIDE}`],
  'upgrade of today\'s text': [setup, ['upgrade --apply'], {}, 'nothing to change'],
  'global install': ['install --how auto --scope global --apply', ['status'], { ...PLAIN, [GUIDE]: null, ...GLOBAL }, 'global: installed, line in <base>/cfg/CLAUDE.md'],
  'global, switched off here': ['install --how auto --scope global --apply', ['disable --apply'], { ...PLAIN, [GUIDE]: null, ...GLOBAL, [EMPTY]: '' }, `DID write an empty ${EMPTY}: the global install stays off in this project`],
  'global, off and on here': ['install --how auto --scope global --apply', ['disable --apply', 'enable --apply'], { ...PLAIN, [GUIDE]: null, ...GLOBAL }, `DID delete the empty ${EMPTY}`],
  'global, project install removed': ['install --how auto --scope global --apply', ['install --scope project --how auto --apply', 'uninstall --apply'], { ...PLAIN, [GUIDE]: null, ...GLOBAL, [EMPTY]: '', [SKIP]: removed }, `DID write an empty ${EMPTY}: the global install stays off in this project`],
  'global, a plain run in the project': ['install --how auto --scope global --apply', ['NEW', setup], { ...PLAIN, '.claude/rules/c.md': fresh(7, 'c\n', '').replace(BORN, '<today>'), [GUIDE]: null, ...GLOBAL }, 'ADDED the fields to 1 file'],
  'global, a plain run where it is switched off': ['install --how auto --scope global --apply', ['disable --apply', setup], { ...PLAIN, [GUIDE]: null, ...GLOBAL, [EMPTY]: '' }, 'FAIL it is switched off in this project: run enable first'],
  'global uninstall': ['install --how auto --scope global --apply', ['uninstall --scope global --apply'], { ...PLAIN, [GUIDE]: null, 'cfg/CLAUDE.md': '' }, 'DID delete <base>/cfg/freshness.md'],
};
describe('GIVEN an install WHEN it is switched, upgraded or removed THEN exactly these files change', PARALLEL, () => {
  for (const [name, [start, calls, wanted, line]] of Object.entries(LIFE)) {
    test(name, async () => {
      const w = world(SMALL), out = await play(w, [start, ...calls]);
      assert.deepEqual({ files: snapshot(w), line: out.find((l) => l === line) }, { files: tree({ ...DONE, ...wanted }), line }, out.join('\n'));
    });
  }
});

test('GIVEN profiles that link one CLAUDE.md WHEN the global install runs in a linked one THEN the instruction stands beside the real file', async () => {
  const w = world({ 'CLAUDE.md': 'x\n' });
  put(join(w.base, 'real/CLAUDE.md'), 'mine\n');
  symlinkSync('../real/CLAUDE.md', join(w.base, 'cfg/CLAUDE.md'));
  await run(w, 'install --how auto --scope global --apply');
  const { 'real/CLAUDE.md': memory, 'real/freshness.md': guide, 'cfg/CLAUDE.md': link } = snapshot(w);
  assert.deepEqual({ memory, guide, link }, { memory: `mine\n\n${WORLD_LINE.replace('/cfg/', '/real/')}\n`, guide: raw(TEXT), link: { link: '../real/CLAUDE.md' } }, 'one instruction for all profiles, the link stays');
});

// ── upgrade of the instruction ──
const OLD = TEXT.replace(/content_version=[\d.]+/, 'content_version=1.0.0'), lines = (text) => text.replace(/\n/g, '\r\n');
test('GIVEN instructions of an older release WHEN they are renewed THEN our parts become today\'s, the tables and texts of the owner stay', () => {
  const was = OLD.replace('No commit, no build', 'Old words').replace('| rules | 7d |', '| rules | 8d |'), { text, days } = split(was), sha = (part) => execFileSync('shasum', ['-a', '256'], { input: part, encoding: 'utf8' }).slice(0, 16);
  const released = { text: [sha(text)], days: [sha(days)], never: [] }, week = (t) => t.replace('| rules | 7d |', '| rules | 21d |'), mine = (t) => t.replace('No commit, no build', 'No commit, a build');
  const cases = { 'only the stamp': [OLD, TEXT, []], 'released text and table': [was, TEXT, []], 'own days, released text': [week(OLD.replace('No commit, no build', 'Old words')).replace('Old words', 'No commit, no build'), week(TEXT), ['days']],
    'own text': [mine(OLD), mine(TEXT), ['text']], 'own text without a stamp': [mine(OLD).split('\n').slice(1).join('\n'), mine(TEXT), ['text']], 'CRLF': [lines(week(OLD)), lines(week(TEXT)), ['days']], 'today\'s': [TEXT, TEXT, []] };
  const actual = Object.fromEntries(Object.entries(cases).map(([name, [have]]) => { const { text: next, kept } = renew(have, TEXT, released); return [name, [next, kept]]; }));
  assert.deepEqual(actual, Object.fromEntries(Object.entries(cases).map(([name, [, next, kept]]) => [name, [next, kept]])), 'text afterwards and what stayed');
  assert.throws(() => renew(TEXT.replace(/content_version=[\d.]+/, 'content_version=999.0.0'), TEXT), /comes from a newer brewcode/, 'a newer install is never set back');
});

test('GIVEN every released instruction WHEN its parts are looked up THEN upgrade knows each: else add the outgoing hash to RELEASED', () => {
  const git = (...args) => { const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 2 ** 27 }); return r.status === 0 ? r.stdout : ''; };
  const path = 'brewcode/skills/freshness-setup/references/freshness.md', tags = git('tag', '--list', 'v*').split('\n').filter((tag) => tag && git('cat-file', '-t', `${tag}:${path}`));
  const unknown = tags.flatMap((tag) => renew(git('show', `${tag}:${path}`).replace(/content_version=[\d.]+/, 'content_version=0.0.0'), TEXT, RELEASED).kept.map((part) => `${tag} ${part}`));
  assert.deepEqual(unknown, [], 'an unknown part reads as an edit of the owner and is never renewed');
});

// ── refusals ──
const BAD = {
  'no mode': ['', 2, 'ERROR one mode expected, got ""'],
  'unknown mode word': ['install --how sometimes', 2, 'ERROR unknown --how sometimes'],
  'days without change': ['install --days 7', 2, 'ERROR --change needs --how or --days; --days needs --change'],
  'change without a value': ['install --change', 2, 'ERROR --change needs --how or --days; --days needs --change'],
  'too few days': ['install --change --days 4', 2, 'ERROR --days is 5 to 14; another number only by hand, in update_every of the file'],
  'too many days': ['install --change --days 15', 2, 'ERROR --days is 5 to 14; another number only by hand, in update_every of the file'],
  'install option elsewhere': ['disable --how ask', 2, 'ERROR only install takes --how, --line, --files, --never, --days, --change'],
  'a skill that is not here': ['install --how skill:none --apply', 1, 'FAIL skill none is not here'],
  'disable without an install': ['disable --apply', 1, `FAIL not installed: no ${GUIDE}`],
  'upgrade without an install': ['upgrade --apply', 1, `FAIL not installed: no ${GUIDE}`],
};
test('GIVEN wrong calls and places WHEN the script runs THEN it says why and writes nothing', async () => {
  const w = world(SMALL), before = snapshot(w), said = {};
  for (const [name, [args]] of Object.entries(BAD)) { const { rc, out } = await run(w, args ? args.split(' ') : []); said[name] = [rc, out.find((l) => /^(ERROR|FAIL)/.test(l))]; }
  const none = await run(w, setup, w.base), home = await run(w, setup, (put(join(w.base, 'home/x'), ''), execFileSync('git', ['init', '-q'], { cwd: join(w.base, 'home'), env: envOf(w.base) }), join(w.base, 'home')));
  assert.deepEqual({ said, none: [none.rc, none.out], home: [home.rc, home.out], same: snapshot(w) },
    { said: Object.fromEntries(Object.entries(BAD).map(([name, [, rc, line]]) => [name, [rc, line]])), none: [1, ['FAIL <base> is in no Git repository: the check at the end of a turn needs one, nothing written']], home: [1, ['FAIL <base>/home is a home or profile folder, not a project']], same: before }, 'code, reason, no change');
});
