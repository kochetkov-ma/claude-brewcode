#!/usr/bin/env node
// Emitted scripts/verify.sh (source references/verify.sh): what enters a context, the record per file, edits that lose something.
// VERIFY_SH=<path> runs another copy (falsification); every case = its own folder.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, copyFileSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync, symlinkSync, appendFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir, availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const VERIFY = process.env.VERIFY_SH || join(HERE, '..', 'references', 'verify.sh');
const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'memory-sync-verify-')));
const RUNS = join(BASE, 'tmp');
// The host's git config (a global ignore of CLAUDE.md, for one) and live profile never reach a fixture.
const ENV = { ...process.env, TMPDIR: RUNS, TZ: 'UTC', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', CLAUDE_CONFIG_DIR: join(BASE, 'cfg') };
const TODAY = new Date().toISOString().slice(0, 10);
// One date for the whole run: commits and the script's `date +%F` cannot cross midnight.
const BIN = join(BASE, 'date-bin'), which = c => spawnSync('sh', ['-c', `command -v ${c}`], { encoding: 'utf8' }).stdout.trim(), REAL_DATE = which('date');
mkdirSync(RUNS); mkdirSync(BIN);
writeFileSync(join(BIN, 'date'), `#!/bin/sh\n[ "$*" != +%F ] || { echo ${TODAY}; exit; }\nexec ${REAL_DATE} "$@"\n`, { mode: 0o755 });
Object.assign(ENV, { PATH: `${BIN}:${process.env.PATH}`, GIT_COMMITTER_DATE: `${TODAY}T00:00:00Z` });

const write = (p, body) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body); };
const edit = (root, files) => Object.entries(files).forEach(([p, body]) => (body === null ? rmSync(join(root, p)) : write(join(root, p), body)));
const exec = (cmd, args, cwd, input = '', env = {}) => new Promise((done, fail) => {
  const p = spawn(cmd, args, { cwd, env: { ...ENV, ...env } }), out = [[], []];
  [p.stdout, p.stderr].forEach((s, i) => s.on('data', d => out[i].push(d)));
  p.on('error', fail); p.stdin.on('error', () => {}); p.stdin.end(input);
  p.on('close', code => done({ code, text: out.map(b => Buffer.concat(b).toString()).join('') }));
});
const git = async (root, ...args) => { const r = await exec('git', args, root); if (r.code) throw new Error(`git ${args.join(' ')}: ${r.text}`); };
const commit = async root => { await git(root, 'add', '-A'); await git(root, 'commit', '-qm', 'c'); };
const v = async (cwd, args, input, env, script = VERIFY) => {
  const r = await exec('bash', [script, ...args], cwd, input, env), lines = r.text.split('\n').filter(Boolean);
  return { code: r.code, run: lines.find(l => l.startsWith('RUN='))?.slice(4) ?? 'NO-RUN', lines: lines.filter(l => !l.startsWith('RUN=')).map(l => l.replaceAll(BASE, '<BASE>').replace(/^(CHANGED\t)[0-9a-f]{12}\t/, '$1<HEAD>\t')) };
};
// The script where an install puts it.
const place = root => { const to = join(root, '.claude/skills/memory-sync/scripts/verify.sh'); mkdirSync(dirname(to), { recursive: true }); copyFileSync(VERIFY, to); return to; };
const rc = r => [r.code, r.lines];
// Every case works in its own folder, so all run side by side; the report keeps the order of the file.
const cases = [];
const test = (name, want, body) => cases.push({ name, want, body, id: cases.length });
const CARD = '.claude/skills/memory-sync/references/project.md';
const own = (policy = 'context only', rows = '') => ({ '.claude/skills/memory-sync/SKILL.md': 'x\n', [CARD]: `Документация: —\nDocumentation: ${policy}\n${rows && `## Files\n| Files | Treatment | Owner | Why |\n|---|---|---|---|\n${rows}`}` });
async function repo(id, files, name = 'repo') {
  const root = join(BASE, `${id}`, name);
  mkdirSync(root, { recursive: true });
  await git(root, 'init', '-q', '-b', 'main'); await git(root, 'config', 'user.email', 't@t'); await git(root, 'config', 'user.name', 't');
  edit(root, files); await commit(root);
  return root;
}
const tsv = text => text.trim().split('\n').map(l => l.trim().split('~').map(c => c.trim()).join('\t'));

// ── 1. list: everything that enters a context, and by what treatment ──────────
const TREE = {
  'CLAUDE.md': '# Проект — demo 🚀\nSee @docs/hop1.md, @docs/dead.md and @модуль/заметка.md\nNot `@docs/span.md`\n```\n@docs/fence.md\n```\n@README.md @~/personal.md @data.csv @types/node\n',
  'docs/hop1.md': '@hop2.md\n', 'docs/hop2.md': '@hop3.md\n', 'docs/hop3.md': '@hop4.md\n', 'docs/hop4.md': '@hop5.md\n', 'docs/hop5.md': 'too far\n',
  'docs/span.md': 'x\n', 'docs/fence.md': 'x\n', 'модуль/заметка.md': 'x\n', 'data.csv': 'x\n', 'README.md': 'x\n',
  '.claude/CLAUDE.md': 'x\n', 'CLAUDE.local.md': 'x\n', 'AGENTS.md': 'x\n', 'REVIEW.md': 'x\n', '.mcp.json': '{}\n', 'модуль/CLAUDE.md': 'x\n', 'модуль/.claude/rules/r.md': 'x\n', 'build/CLAUDE.md': 'x\n',
  '.github/workflows/ai.yml': 'steps:\n  - prompt: go\n', '.github/workflows/build.yml': 'steps: []\n',
  '.claude/rules/r.md': 'x\n', '.claude/rules/deep/s.md': 'x\n', '.claude/rules/tool.md': '<!-- BEGIN tool -->\nx\n<!-- END tool -->\n',
  '.claude/skills/build/SKILL.md': '@docs/for-skill.md\n', '.claude/skills/build/run.sh': 'x\n', 'docs/for-skill.md': 'x\n',
  '.claude/skills/superreview/SKILL.md': '<!-- brewcode-meta: generated_by=brewcode:superreview-setup -->\nx\n',
  '.claude/commands/c.md': 'x\n', '.claude/agents/a.md': 'x\n', '.claude/output-styles/o.md': 'x\n', '.claude/convention/c.md': 'x\n', '.claude/teams/t/team.md': 'x\n',
  '.claude/loop.md': 'x\n', '.claude/e2e/rules.md': 'x\n', '.claude/e2e/scenarios/s.md': 'x\n', '.claude/settings.json': '{}\n', '.claude/workflows/w.js': 'x\n', '.claude/hooks/h.sh': 'x\n',
  '.claude/features/area/TRACKER.md': 'x\n', '.claude/features/area/TASK-1.md': 'x\n', '.claude/features/templates/task.md': 'x\n', '.claude/features/archive/KIT-1/TRACKER.md': 'x\n', '.claude/agent-memory/a/MEMORY.md': 'x\n',
  '.claude/brewpage-history.md': 'x\n', '.claude/own/a.md': 'x\n', '.claude/own/b.md': 'x\n', '.claude/reports/r.md': 'x\n', 'node_modules/p/CLAUDE.md': 'x\n',
  'web/AGENTS.override.md': 'x\n', '.claude/freshness.md': 'x\n', '.codex/rules/r.md': 'x\n', '.codex/skills/build/SKILL.md': 'x\n', '.agents/rules/r.md': 'x\n',
  'shared/linked.md': 'x\n', '.codex/theirs.md': 'x\n', '.gitignore': 'copy/\n.claude/agent-memory-local/\n',
};
// kind ~ treatment ~ path ~ reason ~ owner
const LISTED = tsv(`
  rule ~ edit ~ .agents/rules/r.md ~ ~
  claude-md ~ edit ~ .claude/CLAUDE.md ~ ~
  agent-memory ~ edit ~ .claude/agent-memory/a/MEMORY.md ~ ~
  agent ~ edit ~ .claude/agents/a.md ~ ~ writer
  command ~ edit ~ .claude/commands/c.md ~ ~ writer
  convention ~ edit ~ .claude/convention/c.md ~ ~
  e2e ~ edit ~ .claude/e2e/rules.md ~ ~
  board ~ check ~ .claude/features/area/TRACKER.md ~ rules of the task board ~
  board ~ check ~ .claude/features/templates/task.md ~ rules of the task board ~
  prompt ~ check ~ .claude/freshness.md ~ kit of brewcode:freshness-setup ~
  hook ~ check ~ .claude/hooks/h.sh ~ code, the text it sends is checked ~
  prompt ~ edit ~ .claude/loop.md ~ ~
  rule ~ edit ~ .claude/rules/deep/s.md ~ ~
  rule ~ check ~ .claude/rules/other.md ~ link ~
  rule ~ edit ~ .claude/rules/r.md ~ ~
  rule ~ check ~ .claude/rules/tool.md ~ another tool writes it ~
  settings ~ check ~ .claude/settings.json ~ configuration ~
  skill ~ edit ~ .claude/skills/build/SKILL.md ~ ~
  own ~ edit ~ ${CARD} ~ ~
  skill ~ check ~ .claude/skills/superreview/SKILL.md ~ kit of brewcode:superreview-setup ~
  team ~ edit ~ .claude/teams/t/team.md ~ ~
  workflow ~ check ~ .claude/workflows/w.js ~ code, its prompts are text ~
  rule ~ edit ~ .codex/rules/r.md ~ ~
  skill ~ edit ~ .codex/skills/build/SKILL.md ~ ~
  ci ~ check ~ .github/workflows/ai.yml ~ CI code ~
  mcp ~ check ~ .mcp.json ~ configuration ~
  agents-md ~ edit ~ AGENTS.md ~ ~
  local ~ edit ~ CLAUDE.local.md ~ ~
  claude-md ~ edit ~ CLAUDE.md ~ ~
  review ~ edit ~ REVIEW.md ~ ~
  claude-md ~ edit ~ build/CLAUDE.md ~ ~
  agents-md ~ edit ~ web/AGENTS.override.md ~ ~
  rule ~ edit ~ модуль/.claude/rules/r.md ~ ~
  claude-md ~ edit ~ модуль/CLAUDE.md ~ ~
  import ~ edit ~ shared/linked.md ~ linked by .claude/rules/folder/linked.md ~
  import ~ edit ~ docs/hop1.md ~ imported by CLAUDE.md:2 ~
  import ~ edit ~ модуль/заметка.md ~ imported by CLAUDE.md:2 ~
  import ~ people ~ README.md ~ imported by CLAUDE.md:7 ~
  import ~ check ~ data.csv ~ no Markdown, imported by CLAUDE.md:7 ~
  import ~ edit ~ docs/for-skill.md ~ imported by .claude/skills/build/SKILL.md:1 ~
  import ~ edit ~ docs/hop2.md ~ imported by docs/hop1.md:1 ~
  import ~ edit ~ docs/hop3.md ~ imported by docs/hop2.md:1 ~
  import ~ edit ~ docs/hop4.md ~ imported by docs/hop3.md:1 ~
  agent-memory ~ out ~ .claude/agent-memory-local/a/MEMORY.md ~ private memory, not in Git
  code ~ out ~ .claude/skills/build/run.sh ~ code of a skill
  import ~ out ~ HOME/personal.md ~ outside the project, imported by CLAUDE.md:7
  rule ~ out ~ .claude/rules/folder/linked.md +1 ~ link, its target counts
  secret ~ out ~ .claude/brewpage-history.md ~ holds owner keys
  state ~ out ~ .claude/e2e/scenarios/s.md +2 ~ task state
  style ~ out ~ .claude/output-styles/o.md ~ nobody uses it
  UNKNOWN ~ .claude/own ~ 2 files
  LINK ~ .claude/rules/dead.md
  BROKEN ~ CLAUDE.md:2 ~ @docs/dead.md
  copy ~ out ~ copy/ ~ Git ignores this folder: copies`).map(l => l.replace('HOME/', '~/'));
test('GIVEN one tree with every kind of text, copies, links, four import hops and own rows WHEN list THEN each file with its treatment and reason, nothing left behind',
  [0, LISTED, []], async id => {
    const root = await repo(id, { ...TREE, ...own('context only', '| `.claude/output-styles/**` | out | - | nobody uses it |\n| `.claude/agents/?.md`, `kind=command` | edit | writer | |\n') }), tmp = join(BASE, `${id}/tmp`);
    edit(root, { 'copy/CLAUDE.md': 'x\n', '.claude/agent-memory-local/a/MEMORY.md': 'x\n', '../personal.md': 'x\n' }); mkdirSync(tmp);
    for (const [to, at] of [['../../shared', 'folder'], ['../../shared/linked.md', 'one.md'], ['gone.md', 'dead.md'], ['../../.codex/theirs.md', 'other.md'], ['../../.codex/skills/build', '../../.agents/skills/build']]) { mkdirSync(join(root, '.agents/skills'), { recursive: true }); symlinkSync(to, join(root, '.claude/rules', at)); }
    return [...rc(await v(root, ['list'], '', { HOME: dirname(root), TMPDIR: tmp })), readdirSync(tmp)];
  });
test('GIVEN documents of each class WHEN list docs THEN class and reason, no file of another tool, no deleted one', [0, tsv(`
  own ~ edit ~ ${CARD} ~ ~
  claude-md ~ edit ~ CLAUDE.md ~ ~
  doc ~ people ~ README.md ~ ~
  doc ~ model ~ docs/план.md ~ ~
  doc ~ model ~ pkg/notes.md ~ no class yet ~
  doc ~ people ~ site/p.mdx ~ ~
  doc ~ out ~ CHANGELOG.md ~ license or history
  doc ~ out ~ docs/archive/o.md ~ archive, report, vendored or decision record
  doc ~ out ~ docs/made.md ~ generated
  NOTE line 6: \`nope/**\` matches no file`)], async id => {
  const root = await repo(id, { ...own('included', '| `pkg/*.md`, `pkg/notes.md`, `nope/**`, `kind=memory` | model | - | |\n'), 'CLAUDE.md': 'x\n', 'README.md': 'x\n', 'docs/план.md': 'x\n', 'docs/made.md': '<!-- generated by x -->\n', 'CHANGELOG.md': 'x\n', 'docs/archive/o.md': 'x\n',
    'pkg/notes.md': 'x\n', 'site/p.mdx': 'x\n', 'GEMINI.md': 'x\n', '.codex/x.md': 'x\n', 'docs/deleted.md': 'x\n' });
  edit(root, { 'docs/deleted.md': null });
  return rc(await v(root, ['list', 'docs']));
});

// ── 2. start and mark: what a run takes, what the next one still finds ────────
const PROJECT = policy => ({ ...own(policy), 'CLAUDE.md': 'Проект — demo 🚀, limit 5 MB\n', '.claude/rules/a.md': 'uses `src/x.ts`\n', '.claude/rules/b.md': 'uses `модуль/y.ts`\n',
  'docs/x.md': 'about `src/x.ts`\n', 'docs/z.md': 'plain\n', 'src/x.ts': 'x\n', 'модуль/y.ts': 'y\n' });
const A = '.claude/rules/a.md', B = '.claude/rules/b.md', C = 'CLAUDE.md', X = 'docs/x.md', Z = 'docs/z.md', Y = 'модуль/y.ts', NEVER = 'never read', BY_X = 'names src/x.ts';
const row = (p, why) => `  ${p}\t${p === CARD ? 2 : 1} lines\t${p.startsWith('docs/') ? 'model' : 'edit'}\t${why}`;
const self = (...f) => [`SELF ${f.length} files, ${f.reduce((s, [p]) => s + (p === CARD ? 2 : 1), 0)} lines`, ...f.map(x => row(...x))], unit = (...f) => ['UNIT 1 general-purpose', ...f.map(x => row(...x))];
const marked = (done, open = 0) => `MARKED\t${done} in sync\t${open} not read yet or open`, stale = `STALE-DOC\t${X}\t${BY_X}`;
const NEW = 'NO-RECORD first sync of this repository on this machine', DONE = 'IN-SYNC nothing to do', LIFTED = 'POLICY context only, lifted for this run', DOCS = 'POLICY docs', unread = k => `${DONE}; ${k} documents were never read: full`;
const changed = (...f) => `CHANGED\t<HEAD>\t${f.length} files\t${f.join(', ')}`, CX = changed('src/x.ts');
const others = k => `${DONE} in these limits, ${k} other files are due`, ALL4 = [A, B, CARD, C].map(p => [p, NEVER]), FIRST = [NEW, ...self(...ALL4), marked(4)], DOCS2 = [[X, NEVER], [Z, NEVER]];
// A step = a change (function) or [words, { terms, at, mark: open files | false }]; the result = rc and rows of each start, then its mark.
async function play(root, steps) {
  const seen = [];
  let first; // the run whose diff was looked at, for `seen=`
  for (const s of steps) {
    if (typeof s === 'function') { await s(root); continue; }
    const [words, o = {}] = s, cwd = o.at ? join(dirname(root), o.at) : root;
    if (/^seen/.test(words)) first ??= (await v(cwd, ['start'])).run;
    const r = await v(cwd, ['start', ...words.replace('seen', () => `seen=${first}`).split(' ').filter(Boolean), ...(o.files ?? []).map(f => `file=${f}`)], o.terms);
    first = o.keep ? r.run : undefined;
    const end = r.code !== 0 || o.keep || o.mark === false ? [] : (await v(cwd, ['mark', r.run, ...(o.mark ?? [])])).lines;
    seen.push([r.code, ...r.lines.filter(l => l !== 'POLICY context'), ...end]);
  }
  return seen;
}
const put = files => root => edit(root, files), look = { mark: false }, src = put({ 'src/x.ts': '2\n' });
for (const c of [
  { name: 'a first run, a repeat, a source changed and synced before its commit', steps: [[''], ['', look], src, [''], ['', look], commit, ['', look]],
    want: [FIRST, [DONE], [stale, CX, ...self([A, BY_X]), marked(1)], [DONE], [DONE]] },
  { name: 'a source renamed and one deleted, nothing committed', steps: [[''], r => git(r, 'mv', 'src/x.ts', 'src/new.ts'), put({ [Y]: null }), [''], ['', look]],
    want: [FIRST, [stale, changed('src/new.ts', 'src/x.ts', Y), ...self([A, BY_X], [B, `names ${Y}`]), `BROKEN\t${A}:1\tsrc/x.ts`, `BROKEN\t${B}:1\t${Y}`, marked(2)], [DONE]] },
  { name: 'a linked worktree and a clone', steps: [[''], async r => { await git(r, 'worktree', 'add', '-q', '--detach', '../wt'); await git(r, 'clone', '-q', r, '../clone'); },
    ['', { at: 'wt', mark: false }], ['named', { at: 'clone', terms: '5 MB\n', mark: false }], ['', { at: 'clone', mark: false }]],
    want: [FIRST, [DONE], [NEW, ...self([C, 'names 5 MB'])], FIRST.slice(0, -1)] },
  { name: 'a file that stays open, and a rule changed', steps: [[''], src, put({ [B]: 'other\n' }), ['', { mark: [`./${A}`] }], ['', look]],
    want: [FIRST, [stale, CX, ...self([A, BY_X], [B, 'changed']), marked(1, 1)], self([A, NEVER])] },
  { name: 'limits by kind', steps: [[''], put({ [C]: 'new\n', [B]: 'other\n' }), ['only=rule'], ['only=rule', look], ['out=claude-md', look], ['', look]],
    want: [FIRST, [...self([B, 'changed']), marked(1, 1)], [others(1)], [others(1)], self([C, 'changed'])] },
  { name: 'a named run beside commits of others', steps: [[''], src, commit, put({ [Y]: '2\n' }), commit, ['named', { terms: `${Y}\n` }], [''], ['', look]],
    want: [FIRST, [...self([B, `names ${Y}`]), marked(1)], [stale, changed('src/x.ts', Y), ...self([A, BY_X], [B, `names ${Y}`]), marked(2)], [DONE]] },
  { name: 'a named run on a file that another commit changed too', steps: [[''], put({ 'src/limit.ts': '8\n' }), commit, put({ 'src/limit.ts': '9\n' }), ['named', { terms: 'src/limit.ts\n' }], commit, ['', look]],
    want: [FIRST, [DONE, marked(0)], [changed('src/limit.ts')]] },
  { name: 'a commit between the look at the diff and the run after it', steps: [[''], src, commit, ['', { keep: true }], put({ 'src/limit.ts': '8\n' }), commit, ['seen', { terms: '5 MB\n' }], ['', look]],
    want: [FIRST, [stale, CX, ...self([A, BY_X])], [stale, ...self([A, BY_X], [C, 'names 5 MB']), marked(2)], [changed('src/limit.ts')]] },
  { name: 'a value in the code of a skill, a task and an own script', steps: [put({ '.claude/skills/s/c.json': '1\n', '.claude/features/T-1.md': 'x\n', '.claude/bin/x.sh': '1\n' }), commit, [''], put({ '.claude/skills/s/c.json': '2\n', '.claude/features/T-1.md': 'y\n', '.claude/bin/x.sh': '2\n' }), commit, ['', look]],
    want: [FIRST, [changed('.claude/bin/x.sh', '.claude/skills/s/c.json')]] },
  { name: 'a value synced before its commit and then thrown away', steps: [[''], src, [''], r => git(r, 'checkout', '-q', '--', 'src/x.ts'), ['', look]],
    want: [FIRST, [stale, CX, ...self([A, BY_X]), marked(1)], [stale, CX, ...self([A, BY_X])]] },
  { name: 'a value that only a named run saw, then thrown away', steps: [[''], src, ['named', { terms: '5 MB\n' }], r => git(r, 'checkout', '-q', '--', 'src/x.ts'), ['', look]],
    want: [FIRST, [stale, ...self([A, BY_X], [C, 'names 5 MB']), marked(2)], [stale, CX, ...self([A, BY_X])]] },
  { name: 'old values of one and two characters', steps: [put({ [B]: '15s, 13 tries\n', [C]: '5s, 3 tries\n' }), commit, [''], ['named', { terms: '5s\n', mark: false }], ['named', { terms: '3\n', mark: false }]],
    want: [FIRST, self([C, 'names 5s']), self([C, 'names 3'])] },
  { name: 'a rule that the worktree synced last does not have', steps: [r => git(r, 'worktree', 'add', '-q', '-b', 'w', '../wt'), put({ [B]: null, '.claude/rules/new.md': 'limit 5 MB\n' }), commit, [''],
    async r => { const wt = join(dirname(r), 'wt'); edit(wt, { 'src/limit.ts': '8\n', [B]: null }); await commit(wt); }, ['', { at: 'wt' }], r => git(r, 'merge', '-q', '-m', 'm', 'w'), ['', look]],
    want: [[NEW, ...self([A, NEVER], ['.claude/rules/new.md', NEVER], [CARD, NEVER], [C, NEVER]), marked(4)], [changed('.claude/rules/new.md', 'src/limit.ts'), marked(0)], self(['.claude/rules/new.md', 'changed'])] },
  { name: 'a named run on files nobody read whole', steps: [['named', { terms: '5 MB\n' }], ['', { terms: '5 MB\n', mark: false }]], want: [[NEW, ...self([C, 'names 5 MB']), marked(0, 4)], self(...ALL4)] },
  { name: 'a source back at the bytes that an older sync saw', steps: [src, [''], commit, put({ 'src/x.ts': '3\n' }), commit, [''], src, commit, ['', look]],
    want: [[NEW, stale, ...FIRST.slice(1)], [stale, CX, ...self([A, BY_X]), marked(1)], [stale, CX, ...self([A, BY_X])]] },
  { name: 'full where documents stay out, then one run with them', steps: [['full'], src, ['full', look], ['docs'], ['full docs', look]],
    want: [[NEW, ...unit(...ALL4), marked(4)], [stale, CX, ...unit([A, BY_X])], [LIFTED, CX, ...unit([A, BY_X], ...DOCS2), marked(3)], [LIFTED, DONE]] },
  { name: 'documents included, one run without them', policy: 'included', steps: [['full'], ['full', look], src, ['context'], commit, ['full', look]],
    want: [[DOCS, NEW, ...unit(...ALL4, ...DOCS2), marked(6)], [DOCS, DONE], [stale, CX, ...self([A, BY_X]), marked(1)], [DOCS, ...unit([X, NEVER])]] },
  { name: 'documents included and never read', policy: 'included', steps: [[''], ['', look]], want: [[DOCS, ...FIRST], [DOCS, unread(2)]] },
  { name: 'a changed document that a sync saw and did not take', steps: [put({ [Z]: 'changed\n' }), [''], ['full docs', look]], want: [FIRST, [LIFTED, ...unit(...DOCS2)]] },
  { name: 'a value that a commit changed in a file nobody names', steps: [[''], put({ 'src/limit.ts': '8\n' }), commit, ['', look], ['seen', { terms: '5 MB\n' }], ['', look]],
    want: [FIRST, [changed('src/limit.ts')], [...self([C, 'names 5 MB']), marked(1)], [DONE]] },
  { name: 'one kind read again with a word for all', steps: [[''], ['all only=rule'], ['', look], ['named hard', look], ['hard named', look]],
    want: [FIRST, [...unit([A, 'all'], [B, 'all']), marked(2)], [DONE], unit(...ALL4.map(([p]) => [p, 'all'])), unit(...ALL4.map(([p]) => [p, 'all']))] },
  { name: 'one kind read again after a commit that others name', steps: [[''], src, commit, ['seen all only=claude-md'], ['', look]],
    want: [FIRST, [stale, ...unit([C, 'all']), marked(1, 1)], [stale, CX, ...self([A, BY_X])]] },
  { name: 'two files named in a project in sync', steps: [[''], ['all', { files: [B, C] }], ['', look], ['', { files: [X, 'docs/no.md'], mark: false }]],
    want: [FIRST, [...unit([B, 'all'], [C, 'all']), marked(2)], [DONE], ['SKIP\tdocs/no.md\tno such file or no instruction text', ...self([X, NEVER])]] },
  { name: 'a changed CLAUDE.md that a rule mentions', steps: [put({ [B]: 'see CLAUDE.md\n' }), commit, [''], put({ [C]: 'new\n' }), ['', look]], want: [FIRST, self([C, 'changed'])] },
  { name: 'a commit that touched no fact', steps: [[''], put({ 'src/new.ts': '8\n', '.claude/skills/memory-sync/SKILL.md': 'new\n' }), commit, [''], ['', look]], want: [FIRST, [changed('src/new.ts'), marked(0)], [DONE]] },
]) test(`GIVEN ${c.name} WHEN start and mark THEN exactly the files that are due`, c.want.map(w => [0, ...w]), async id => play(await repo(id, PROJECT(c.policy)), c.steps));

const KINDS = 'claude-md agents-md local rule skill command agent style convention team prompt review e2e own import memory agent-memory settings hook workflow mcp ci board doc';
test('GIVEN words and kinds nobody knows WHEN start THEN rc 2 with the kinds, never IN-SYNC',
  [[2, "❌ FAILED: start does not know 'quick'"], ...['rules', 'agents'].map(k => [2, `❌ FAILED: no kind '${k}', the kinds are: ${KINDS} `])],
  async id => play(await repo(id, PROJECT()), [['quick'], ['only=rules'], ['out=rule,agents']]));

// One unit of two files at a time, a term that stays in the text, every word that starts a run.
const D = ['c', 'd', 'e', 'f'].map(x => `.claude/rules/${x}.md`), more = (u, k) => `MORE ${u} units, ${k} files: after mark start again without all, hard, seen= and terms`, by = (why, ...f) => f.map(p => `${p} ${why}`);
const FULL_WAVES = [[...by(NEVER, A, B), more(2, 4)], [...by(NEVER, CARD, C), more(1, 2)], by(NEVER, X, Z), [DONE]];
const last = (why, ...f) => [`SELF ${f.length} files, ${f.length + f.includes(CARD)} lines`, ...by(why, ...f)];
for (const [words, policy, want] of [
  ['', 'included', [[...by(BY_X, A), ...by('changed', D[0]), more(3, 4)], last('changed', ...D.slice(1)), [unread(1)]]],
  ['full', 'included', FULL_WAVES], ['docs', 'context only', FULL_WAVES], ['seen docs', 'context only', FULL_WAVES],
  ['all', 'included', [[...by('all', A, B), more(2, 3)], last(NEVER, CARD, C), [unread(2)]]],
  ['hard', 'context only', [[...by('all', A, B), more(1, 2)], last(NEVER, CARD, C), [DONE]]],
]) test(`GIVEN more files than one wave holds and '${words}' (${policy}) WHEN start goes on after each mark as MORE says THEN every file once, then IN-SYNC`, want, async id => {
  const root = await repo(id, PROJECT(policy)), seen = [];
  if (words === '') { await v(root, ['mark', (await v(root, ['start', 'full'])).run]); edit(root, Object.fromEntries(D.map(p => [p, 'src\n']))); }
  let args = words.split(' ').filter(Boolean);
  if (args[0] === 'seen') args[0] = `seen=${(await v(root, ['start'])).run}`;
  for (let i = 0, terms = 'src/x.ts\n'; i < 9 && !seen.at(-1)?.[0].startsWith(DONE); i++, terms = '') {
    const r = await v(root, ['start', ...args], terms, { MEMORY_SYNC_WAVE: '1', MEMORY_SYNC_UNIT_FILES: '2' });
    seen.push(r.lines.filter(l => /^( |MORE|IN-SYNC|SELF)/.test(l)).map(l => l.trim().split('\t').filter((_, k) => k === 0 || k === 3).join(' ')));
    // The words that the MORE row tells to leave out.
    const gone = /^MORE .* without (.*) and terms$/m.exec(r.lines.join('\n'))?.[1].split(', ') ?? [];
    args = args.filter(a => !gone.some(g => a.startsWith(g)));
    await v(root, ['mark', r.run]);
  }
  return seen;
});
// The older commit stays the measure of a run on a part, so only the printed names say what is left.
const G = ".claude/rules/it's g.md";
for (const words of [['only=rule'], ['out=claude-md,own'], ['named'], ['all', ...[A, ...D, G].map(p => `file=${p}`)]]) test(`GIVEN a synced project, a source moved since and more rules than one wave holds WHEN start '${words[0]}' ${words.length} goes on with the words that MORE prints THEN every file once`,
  [[...by(words[0] === 'all' ? 'all' : BY_X, A, D[0]), `MORE 2 units, 4 files: after mark start again with only ${D.slice(1).map(p => `file=${p}`).join(' ')} 'file=.claude/rules/it'\\''s g.md'`], last(NEVER, ...D.slice(1), G)], async id => {
    const root = await repo(id, { ...PROJECT(), ...Object.fromEntries([...D, G].map(p => [p, 'uses `src/x.ts`\n'])) }), seen = [];
    await v(root, ['mark', (await v(root, ['start'], '', { MEMORY_SYNC_WAVE: '9' })).run]); await src(root); await commit(root);
    for (let args = words, i = 0; args && i < 4; i++) {
      const r = await v(root, ['start', ...args], i ? '' : 'src/x.ts\n', { MEMORY_SYNC_WAVE: '1', MEMORY_SYNC_UNIT_FILES: '2' });
      seen.push(r.lines.filter(l => /^( |MORE|IN-SYNC|SELF)/.test(l)).map(l => l.trim().split('\t').filter((_, k) => k === 0 || k === 3).join(' ')));
      const left = r.lines.find(l => l.startsWith('MORE'))?.split('start again with only ')[1];
      args = left && (await exec('bash', ['-c', `printf '%s\\n' ${left}`], root)).text.trim().split('\n');
      await v(root, ['mark', r.run]);
    }
    return seen;
  });
test('GIVEN a CLAUDE.md that is a link WHEN start names it THEN its target is taken', [0, ['POLICY context', NEW, ...unit(['AGENTS.md', 'all'])]], async id => {
  const root = await repo(id, { ...own(), 'AGENTS.md': 'x\n' }); symlinkSync('AGENTS.md', join(root, C));
  return rc(await v(root, ['start', 'all', `file=${C}`]));
});
test('GIVEN skills of a lock file, ignored ones, generated files and a rule about such files WHEN list THEN only what belongs to the project is edited', [0, tsv(`
  skill ~ check ~ .agents/skills/pdf/SKILL.md ~ installed, skills-lock.json ~
  rule ~ edit ~ .claude/rules/about.md ~ ~
  rule ~ check ~ .claude/rules/made.md ~ generated ~
  skill ~ check ~ .claude/skills/got/SKILL.md ~ link ~
  skill ~ check ~ .claude/skills/got/more.md ~ link ~
  own ~ edit ~ ${CARD} ~ ~
  skill ~ check ~ .codex/skills/b/SKILL.md ~ generated ~
  skill ~ edit ~ .codex/skills/own/SKILL.md ~ ~
  skill ~ out ~ .agents/skills/got/SKILL.md +1 ~ Git ignores it
  skill ~ out ~ .claude/skills/pdf/SKILL.md ~ link, its target counts`)], async id => {
  const root = await repo(id, { ...own(), '.gitignore': '.agents/skills/got/\n', 'skills-lock.json': '{ "version": 1, "skills": {\n  "pdf": { "source": "own" }\n} }\n', '.agents/skills/pdf/SKILL.md': 'x\n', '.codex/skills/own/SKILL.md': 'x\n',
    '.codex/skills/b/SKILL.md': '---\nname: b\n---\n<!-- GENERATED from .claude/skills/b, do not edit -->\nx\n', '.claude/rules/made.md': '> This file was automatically generated by make.\nx\n', '.claude/rules/about.md': '# Generated files\nDo not edit them; the generated client comes from `make api`.\n' });
  edit(root, { '.agents/skills/got/SKILL.md': 'x\n', '.agents/skills/got/more.md': 'x\n' }); mkdirSync(join(root, '.claude/skills'), { recursive: true });
  for (const s of ['pdf', 'got']) symlinkSync(`../../.agents/skills/${s}`, join(root, '.claude/skills', s));
  return rc(await v(root, ['list']));
});
test('GIVEN no Git and a shell in src/ WHEN the installed script starts and marks THEN it takes its own project and leaves nothing in src/',
  [[0, ['ROOT=<BASE>/ID/plain', 'POLICY context', NEW, ...self([CARD, NEVER], [C, NEVER])]], ['x.ts']], async id => {
    const root = join(BASE, `${id}/plain`), src = join(root, 'src');
    edit(root, { ...own(), 'CLAUDE.md': 'x\n', 'src/x.ts': 'x\n' });
    const r = await v(src, ['start'], '', {}, place(root));
    await v(src, ['mark', r.run], '', {}, place(root));
    return [[r.code, r.lines.map(l => l.replace(`<BASE>/${id}/`, '<BASE>/ID/'))], readdirSync(src)];
  });
test('GIVEN a shell in another worktree and in its folder WHEN the script of the main checkout starts and marks THEN it works on the worktree, a changed value there is found',
  [[0, stale, CX, ...self([A, BY_X])], [0, 'ROOT=<BASE>/ID/wt', stale, CX, ...self([A, BY_X])], [0, DONE]], async id => {
    const root = await repo(id, PROJECT()), wt = join(BASE, `${id}/wt`), script = place(root), run = async (cwd, ...args) => v(cwd, args, '', {}, script);
    await commit(root); await run(root, 'mark', (await run(root, 'start')).run);
    await git(root, 'worktree', 'add', '-q', '-b', 'w', wt); await src(wt); await commit(wt);
    return Promise.all([wt, join(wt, 'src'), root].map(async cwd => { const r = await run(cwd, 'start'); return [r.code, ...r.lines.filter(l => l !== 'POLICY context').map(l => l.replace(`<BASE>/${id}/`, '<BASE>/ID/'))]; }));
  });
test('GIVEN a worktree without .claude/ and a file that project.md leaves out WHEN the script of the main checkout starts there THEN the row counts',
  [0, ['POLICY context', NEW, ...self([C, 'names 4000'])]], async id => {
    const root = await repo(id, { ...own('context only', '| `lib/CLAUDE.md` | out | - | vendor |\n'), '.gitignore': '.claude/\n', 'CLAUDE.md': 'port 4000\n', 'lib/CLAUDE.md': 'port 4000\n' }), wt = join(BASE, `${id}/wt`), script = place(root);
    await git(root, 'worktree', 'add', '-q', '--detach', wt);
    return rc(await v(wt, ['start', 'named'], '4000\n', {}, script));
  });
test('GIVEN a worktree without the project folder WHEN the script of the main checkout starts there THEN rc 2 with the reason, no file of the main checkout',
  [2, ['❌ FAILED: this worktree does not have the project folder <BASE>/ID/wt/apps/: nothing to sync here']], async id => {
    const root = await repo(id, { 'README.md': 'x\n' }), wt = join(BASE, `${id}/wt`);
    await git(root, 'worktree', 'add', '-q', '-b', 'w', wt); edit(join(root, 'apps'), PROJECT()); await commit(root);
    const r = await v(wt, ['start'], '', {}, place(join(root, 'apps')));
    return [r.code, r.lines.map(l => l.replace(`<BASE>/${id}/`, '<BASE>/ID/'))];
  });
for (const [what, files, links, want] of [
  ['rules to texts without a treatment of their own, one left out by project.md', { '.claude/shared/d.md': 'x\n', '.claude/plans/p.md': 'x\n', '.claude/shared/no.md': 'x\n' }, { 'rules/d.md': '../shared/d.md', 'rules/p.md': '../plans/p.md', 'rules/no.md': '../shared/no.md' }, tsv(`
    own ~ edit ~ ${CARD} ~ ~
    import ~ edit ~ .claude/plans/p.md ~ linked by .claude/rules/p.md ~
    import ~ edit ~ .claude/shared/d.md ~ linked by .claude/rules/d.md ~
    import ~ out ~ .claude/shared/no.md ~ vendor
    rule ~ out ~ .claude/rules/d.md +2 ~ link, its target counts`)],
  ['a folder that no pattern knows', { 'notes/a.md': 'x\n', 'notes/b.md': 'x\n' }, { notes: '../notes' }, tsv(`
    own ~ edit ~ ${CARD} ~ ~
    UNKNOWN ~ .claude/notes ~ 2 files`)],
]) test(`GIVEN links below .claude/ from ${what} WHEN list THEN what Claude loads is taken, the rest is named once`, [0, want], async id => {
  const root = await repo(id, { ...own('context only', '| `.claude/shared/no.md` | out | - | vendor |\n'), ...files });
  mkdirSync(join(root, '.claude/rules'), { recursive: true });
  for (const [at, to] of Object.entries(links)) symlinkSync(to, join(root, '.claude', at));
  return rc(await v(root, ['list']));
});
test('GIVEN links below .claude/ to plans, tasks, the board and a file of keys WHEN list THEN only what the link itself would allow is edited', [0, tsv(`
  board ~ check ~ .claude/features/TRACKER.md ~ link ~
  own ~ edit ~ ${CARD} ~ ~
  import ~ edit ~ shared/SKILL.md ~ linked by .claude/skills/s/SKILL.md ~
  secret ~ out ~ .claude/brewpage-history.md ~ holds owner keys
  skill ~ out ~ .claude/skills/s/SKILL.md ~ link, its target counts
  state ~ out ~ .claude/features/T-1.md +1 ~ task state`)], async id => {
  const root = await repo(id, { ...own(), 'plans/p.md': 'x\n', 'board/T-1.md': 'x\n', 'board/TRACKER.md': 'x\n', 'keys.md': 'x\n', 'shared/SKILL.md': 'x\n' });
  for (const [to, at] of [['../plans', 'plans'], ['../board', 'features'], ['../keys.md', 'brewpage-history.md'], ['../../shared', 'skills/s']]) symlinkSync(to, join(root, '.claude', at));
  return rc(await v(root, ['list']));
});
test('GIVEN no Git WHEN start twice THEN the record lies in the skill folder and the end says what stays unseen',
  [[[0, NEW, ...self([CARD, NEVER], [C, NEVER]), marked(2)], [0, `${DONE}; without Git a change in the code is not seen`]], true], async id => {
    const root = join(BASE, `${id}`);
    edit(root, { ...own(), 'CLAUDE.md': 'x\n', 'dist/CLAUDE.md': 'x\n' });
    return [await play(root, [[''], ['', look]]), existsSync(join(root, '.claude/skills/memory-sync/.sync-state'))];
  });
const SAME = ['TOTAL\tinstructions\t5 -> 5', 'FINAL\tfacts=3\tlost=0'];
test('GIVEN a project below the repo top and a shell below the project WHEN start, final, mark THEN paths from the project, only the foreign edit named, a record of its own',
  [`ROOT=<BASE>/ID/repo/модуль/app`, ['POLICY context', ...FIRST.slice(0, -1)], [0, SAME], [1, ['OUTSIDE\t../../CLAUDE.md', ...SAME]], ['memory-sync@модуль@app.tsv']], async id => {
    const root = await repo(id, { ...Object.fromEntries(Object.entries(PROJECT()).map(([p, b]) => [`модуль/app/${p}`, b])), 'CLAUDE.md': 'x\n', 'модуль/app/web/i.ts': 'x\n' }), app = join(root, 'модуль/app');
    const first = await v(join(app, 'web'), ['start'], '', {}, place(app)), [where, ...rows] = first.lines;
    edit(app, { 'CLAUDE.md': 'limit 5 MB\n' });
    const mine = await v(app, ['final', first.run]);
    edit(root, { 'CLAUDE.md': 'y\n' });
    const foreign = await v(app, ['final', first.run]);
    await v(app, ['mark', first.run]);
    return [where.replace(`<BASE>/${id}/`, '<BASE>/ID/'), rows, rc(mine), rc(foreign), readdirSync(join(root, '.git')).filter(f => f.startsWith('memory-sync'))];
  });

// ── 3. check: one edited file ─────────────────────────────────────────────────
const FM = body => `---\nlast_updated: 2000-01-01\n---\n${body}`, FMT = body => FM(body).replace('2000-01-01', TODAY);
const fail = (...m) => [1, m.map(x => `FAIL\tr=1.md\t${x}`)];
const CHECKS = [
  ['a shorter file with today stamp', FM('а — б 🚀\nb\nc\n'), FMT('а — б 🚀 b\nc\n'), [0, ['OK\tr=1.md\t6->5']]],
  ['an untouched file', 'a\n', 'a\n', [0, ['SAME\tr=1.md']]],
  ['a deleted file', 'a\n', null, [0, ['GONE\tr=1.md']]],
  ['a file that grew', 'a\n', 'a\nb\n', [1, ['GROW\tr=1.md\t1->2']]],
  ['a frontmatter without its end', FM('a\n'), `---\nlast_updated: ${TODAY}\na\n`, fail('frontmatter open/close broken')],
  ['an edit that leaves the date', FM('a\nb\n'), FM('a\n'), [0, ['OK\tr=1.md\t5->4']]],
  ['a lost [DICT:] header', '[DICT: A=b]\nx\n', 'x\n', fail('[DICT:] header lost')],
  ['reordered ids', '| 1 | a |\n| 2 | b |\n', '| 2 | b |\n| 1 | a |\n', fail('id-order 2 before 1 (line 2)')],
  ['a renumbered row', '| 1 | a |\n| 2 | b |\n', '| 1 | b |\n', fail('renumbered 2 -> 1 (line 1)')],
  ['numbers that never rose, the middle row gone', '| 500 | a |\n| 100 | b |\n| 50 | c |\n', '| 500 | a |\n| 50 | c |\n', [0, ['OK\tr=1.md\t3->2']]],
  ['two rows of the same text, another line gone', '| 1 | да |\n| 2 | да |\nx\n', '| 1 | да |\n| 2 | да |\n', [0, ['OK\tr=1.md\t3->2']]],
  ['a list line glued to the one above', '- Run tests. Lint: x.\n- Port 4200.\n', '- Run tests.- Port 4200.\n', fail('line 1 holds two lines of the old text')],
  ['a plain line glued to the one above', 'Запусти тесты. Lint: x.\nПорт — 4200.\n', 'Запусти тесты.Порт — 4200.\n', fail('line 1 holds two lines of the old text')],
  ['two plain lines merged with a space', 'Run tests.\nThe port is 4200.\n', 'Run tests. The port is 4200.\n', [0, ['OK\tr=1.md\t2->1']]],
  ['a secret in a file that was empty', '', 'api_key = "abcdefghijklmnop"\n', [1, ['GROW\tr=1.md\t0->1', 'FAIL\tr=1.md\tline 1: secret-shaped value added (not printed)']]],
];
for (const [name, before, after, want] of CHECKS) test(`GIVEN ${name} WHEN check THEN its row and rc`, want, async id => {
  const root = await repo(id, { ...own(), 'CLAUDE.md': '@r=1.md\n', 'r=1.md': before }), { run } = await v(root, ['start']);
  edit(root, { 'r=1.md': after });
  return rc(await v(root, ['check', run, './r=1.md']));
});
test('GIVEN the /memory-sync line cut and a file outside the run WHEN check THEN both fail', [1, ['FAIL\tCLAUDE.md\tthe /memory-sync line is gone', 'FAIL\tno.md\tnot taken by this run']], async id => {
  const root = await repo(id, { ...own(), 'CLAUDE.md': 'x\nAfter every finished large task run `/memory-sync`.\n' }), { run } = await v(root, ['start']);
  edit(root, { 'CLAUDE.md': 'x\n' });
  return rc(await v(root, ['check', run, 'CLAUDE.md', 'no.md']));
});

const FRESH = 'Before you create or edit an agent, skill, rule or `AGENTS.md`, read ', ONCE = ' once per session and follow it.\n';
for (const [name, line, after] of [['cut', FRESH + '`.claude/freshness.md`' + ONCE, ''], ['shortened', FRESH + "the project's `.claude/freshness.md`, else `~/.claude/freshness.md`," + ONCE, 'Before you edit a rule, read `.claude/freshness.md`.\n']])
  test(`GIVEN the line of freshness-setup ${name} WHEN check THEN it fails`, [1, ['FAIL\tAGENTS.md\tthe line about freshness.md is gone or changed']], async id => {
    const root = await repo(id, { ...own(), 'AGENTS.md': `x\n${line}` }), { run } = await v(root, ['start']);
    edit(root, { 'AGENTS.md': `x\n${after}` });
    return rc(await v(root, ['check', run, 'AGENTS.md']));
  });

// ── 4. final: facts, copies, foreign edits, language ──────────────────────────
const RULE = '.claude/rules/имя.md', rule = text => `---\nlast_updated: ${TODAY}\n---\nUploads: Max ${text}\n`, MAIN = 'Limit 5 MB, port 4000, see [docs](docs/x.md).\nDo not run `old.sh`, only `new.sh`.\n';
const TEXT = { 'CLAUDE.md': MAIN, [RULE]: '---\nlast_updated: 2000-01-01\n---\nUploads: Max 5 MB, 15 MB total\n', 'docs/x.md': 'Max 5 MB\n', 'docs/old/CHANGELOG.md': 'Max 5 MB\n', 'src/x.ts': 'x\n', '.claude/settings.json': '{}\n' };
const to8 = { 'CLAUDE.md': MAIN.replace('5 MB', '8 MB') }, total = (b, a) => `TOTAL\tinstructions\t${b} -> ${a}`, end = lost => `FINAL\tfacts=7\tlost=${lost}`, DOC = 'COPY-DOC\t5 MB\tdocs/x.md:1\tMax 5 MB';
for (const [name, files, old, want] of [
  ['nothing changed', {}, [], [0, [total(9, 9), end(0)]]],
  ['one copy corrected, one left, a document stale', to8, ['5 mb'], [1, [total(9, 9), `COPY\t5 mb\t${RULE}:4\tUploads: Max 5 MB, 15 MB total`, DOC.replace('5 MB', '5 mb'), end(0)]]],
  ['an old word that now ends or begins a longer one', { 'CLAUDE.md': MAIN.replace('`new.sh`', '`new.sh`, `/healthz`, `npm run dev:all`, rerun') }, ['/health', 'npm run dev', 'run dev:al', 'new.sh'],
    [1, [total(9, 9), 'COPY\tnew.sh\tCLAUDE.md:2\tDo not run `old.sh`, only `new.sh`, `/healthz`, `npm run dev:all`, rerun.', end(0)]]],
  ['every copy corrected and 15 MB beside it', { ...to8, [RULE]: rule('8 MB, 15 MB total') }, ['5 MB'], [0, [total(9, 9), DOC, end(0)]]],
  ['5 MB that became 15 MB and nobody named it', { 'CLAUDE.md': MAIN.replace('5 MB', '15 MB'), [RULE]: rule('15 MB total') }, [], [1, [total(9, 9), 'LOST\t5 MB\tCLAUDE.md:1', `LOST\t5 MB\t${RULE}:4`, end(2)]]],
  ['a number, a link, a name and limiting words gone', { 'CLAUDE.md': 'Limit 5 MB, port 40001, see docs.\nRun `new.sh`.\n' }, [],
    [1, [total(9, 9), 'LOST\told.sh\tCLAUDE.md:2', 'LOST\tdocs/x.md\tCLAUDE.md:1', 'LOST\t4000\tCLAUDE.md:1', 'LOST\tlimits (not, only, unless ...) 2 -> 0\tCLAUDE.md', end(4)]]],
  ["do not written as don't", { 'CLAUDE.md': MAIN.replace('Do not', "Don't") }, [], [0, [total(9, 9), end(0)]]],
  ['a fact moved to another instruction file', { 'CLAUDE.md': MAIN.replace(', port 4000', ''), [RULE]: rule('5 MB, 15 MB total, port 4000') }, [], [0, [total(9, 9), end(0)]]],
  ['foreign files edited, deleted and new', { 'src/x.ts': null, '.claude/settings.json': '{ }\n', 'модуль/new.ts': 'x\n', '.claude/skills/memory-sync/SKILL.md': 'y\n' }, [],
    [1, [...['.claude/settings.json', '.claude/skills/memory-sync/SKILL.md', 'src/x.ts', 'модуль/new.ts'].map(p => `OUTSIDE\t${p}`), total(9, 9), end(0)]]],
  ['instructions longer than before', { 'CLAUDE.md': `${MAIN}one more line\n` }, [], [1, [total(9, 10), end(0)]]],
  ['Russian added to an English file', { [RULE]: rule('5 MB, 15 MB total — синхронизируй это, пожалуйста, скорее') }, [], [0, [total(9, 9), `LANG\t${RULE}:4\tсинхронизируй это, пожалуйста,`, end(0)]]],
]) test(`GIVEN ${name} WHEN final THEN exactly these rows`, [want[0], [...want[1]].sort()], async id => {
  const root = await repo(id, { ...own(), ...TEXT }), { run } = await v(root, ['start', 'all']);
  edit(root, files);
  const r = await v(root, ['final', run, ...old]);
  return [r.code, r.lines.sort()];
});
test('GIVEN a fact cut from a rule that a copy for another tool still holds WHEN final THEN it is lost, the same cut from one of two such copies is not',
  [[1, [total(8, 7), 'LOST\t45 s\t.claude/rules/r.md:2', 'FINAL\tfacts=3\tlost=1']], [0, [total(8, 7), 'FINAL\tfacts=3\tlost=0']]], async id => {
    const copies = ['.claude/rules/r.md', '.codex/rules/r.md', '.agents/rules/r.md'], seen = [];
    for (const cut of copies.slice(0, 2)) {
      const root = await repo(id, { ...own(), ...Object.fromEntries(copies.map(p => [p, 'x\nwait 45 s\n'])) }, cut.slice(1, 4)), { run } = await v(root, ['start', 'all']);
      edit(root, { [cut]: 'x\n' }); seen.push(rc(await v(root, ['final', run])));
    }
    return seen;
  });
test('GIVEN a fact cut from a rule for another tool WHEN final THEN CLAUDE.md does not keep it, AGENTS.md does, also as a link to CLAUDE.md',
  [[1, ['LOST\t45 s\t.codex/rules/r.md:2', 'FINAL\tfacts=2\tlost=1']], [0, ['FINAL\tfacts=2\tlost=0']], [0, ['FINAL\tfacts=2\tlost=0']]], async id => {
    const seen = [], cut = '.codex/rules/r.md';
    for (const [name, home, link] of [['claude', 'CLAUDE.md'], ['agents', 'AGENTS.md'], ['link', 'CLAUDE.md', 'AGENTS.md']]) {
      const root = await repo(id, { ...own(), [home]: 'wait 45 s\n', [cut]: 'x\nwait 45 s\n' }, name);
      if (link) { symlinkSync(home, join(root, link)); await commit(root); }
      const { run } = await v(root, ['start', 'all']); edit(root, { [cut]: 'x\n' });
      const r = await v(root, ['final', run]); seen.push([r.code, r.lines.filter(l => !l.startsWith('TOTAL'))]);
    }
    return seen;
  });
const AGENT = '.claude/agents/a.md', S = '.claude/rules/s.md', LIMITED = { 'CLAUDE.md': 'x\n', [S]: 'port 4000\ny\n', '.claude/rules/t.md': 'x\ny\n', [AGENT]: 'limit 5 MB\nx\n' };
const grown = { [AGENT]: 'x\ny\nz\n' }, moved = to => ({ [S]: 'y\n', [to]: `port 4000\n${LIMITED[to].split('\n')[1]}\n` }), out = p => `OUTSIDE\t${p}`, facts = (n, lost) => `FINAL\tfacts=${n}\tlost=${lost}`;
for (const [name, words, files, want] of [
  ['only=rule and an agent edited', 'all only=rule', grown, [1, [out(AGENT), total(4, 4), facts(1, 0)]]],
  ['out=agent and an agent edited', 'all out=agent', grown, [1, [out(AGENT), total(7, 7), facts(1, 0)]]],
  ['a named run with only=rule and an agent edited', 'named only=rule', grown, [1, [out(AGENT), total(2, 2), facts(1, 0)]]],
  ['only=rule and project.md edited', 'all only=rule', { [CARD]: 'x\n' }, [1, [out(CARD), total(4, 4), facts(1, 0)]]],
  ['only=rule and a rule edited', 'all only=rule', { [S]: 'port 4000\n' }, [0, [total(4, 3), facts(1, 0)]]],
  ['only=rule and a fact moved to a rule that was not due', 'named only=rule', moved('.claude/rules/t.md'), [0, [total(2, 1), facts(1, 0)]]],
  ['only=rule and a fact moved to an agent', 'named only=rule', moved(AGENT), [1, [out(AGENT), total(2, 1), facts(1, 0)]]],
  ['no limit and an agent and project.md edited that were not due', 'named', { ...grown, [CARD]: 'x\n' }, [0, [total(2, 2), facts(1, 0)]]],
  ['no limit and an agent edited', 'all', grown, [1, [total(9, 10), `LOST\t5 MB\t${AGENT}:1`, facts(2, 1)]]],
]) test(`GIVEN ${name} WHEN final THEN an edit outside the limit is named, no other`, want, async id => {
  const root = await repo(id, { ...own(), ...LIMITED }), { run } = await v(root, ['start', ...words.split(' ')], 'port 4000\n');
  edit(root, files);
  return rc(await v(root, ['final', run]));
});
// й as two characters, as unzip writes it: Git on macOS joins them if precomposeunicode is true, on Linux never.
for (const joins of ['true', 'false']) test(`GIVEN file names with a decomposed letter and precomposeunicode ${joins} WHEN edited, final, mark, start THEN they are the run's own files`,
  [[0, [total(11, 7), 'FINAL\tfacts=0\tlost=0']], ['POLICY context', DONE]], async id => {
    const root = await repo(id, own()), names = ['.claude/rules/a="b" й.md', '.claude/rules/🚀/й.md', '.claude/rules/й/🚀 й.md', 'docs/й.md'].map(n => n.normalize('NFD')), all = body => Object.fromEntries(names.map(n => [n, body]));
    await git(root, 'config', 'core.precomposeunicode', joins); edit(root, { ...all('x\ny\n'), 'CLAUDE.md': `@${names[3]}\n` }); await commit(root);
    const { run } = await v(root, ['start', 'all']);
    edit(root, all('x\n'));
    const last = await v(root, ['final', run]);
    await v(root, ['mark', run]);
    return [rc(last), (await v(root, ['start'])).lines];
  });
test('GIVEN a Russian document that lost what CLAUDE.md still says WHEN final THEN LOST all the same and no language row',
  [1, [total(3, 3), 'TOTAL\tdocuments\t1 -> 1', 'LOST\ta.sh\tdocs/план.md:1', 'LOST\t4000\tdocs/план.md:1', 'LOST\tlimits (not, only, unless ...) 1 -> 0\tdocs/план.md', 'FINAL\tfacts=4\tlost=3']], async id => {
    const root = await repo(id, { ...own('included'), 'CLAUDE.md': 'port 4000 `a.sh`\n', 'docs/план.md': 'Порт 4000, не трогать `a.sh`\n' }), { run } = await v(root, ['start', 'full']);
    edit(root, { 'docs/план.md': 'Порт, это трогать\n' });
    return rc(await v(root, ['final', run]));
  });

test('GIVEN one edited file that HEAD holds, one that Git ignores and one edited before the run WHEN mark THEN the old text of the last two stays, all else of the run goes',
  [['MARKED\t4 in sync\t0 not read yet or open', 'OLD-TEXT\t<RUN>/old/.claude/rules/r.md', 'OLD-TEXT\t<RUN>/old/AGENTS.md'], ['old'], 'порт 4000\n', 'mine\n'], async id => {
    const root = await repo(id, { ...own(), 'CLAUDE.md': 'x\n', 'AGENTS.md': 'x\n', '.gitignore': '.claude/rules/\n' });
    edit(root, { '.claude/rules/r.md': 'порт 4000\n', 'AGENTS.md': 'mine\n' });
    const { run } = await v(root, ['start']);
    edit(root, { '.claude/rules/r.md': 'порт\n', 'AGENTS.md': 'new\n', 'CLAUDE.md': 'new\n' });
    const short = run.replace(BASE, '<BASE>'), r = await v(root, ['mark', run]), old = p => readFileSync(join(run, 'old', p), 'utf8');
    return [r.lines.map(l => l.replace(short, '<RUN>')), readdirSync(run), old('.claude/rules/r.md'), old('AGENTS.md')];
  });
// The date = day on which the whole file was compared: `update_every` alone asks for it, else an edit does as before.
const dated = (d, q = '"') => `last_updated: ${q}${d}${q}\n`, doc = (head, body = 'port 4000\n') => `---\n${head}---\n${body}`, OLD = '2000-01-01', EVERY = 'update_every: 7d\n';
for (const [name, words, before, edited, after] of [
  ['with update_every and nothing wrong', 'all', doc(dated(OLD) + EVERY), null, doc(dated(TODAY) + EVERY)],
  ['with update_every, Windows line ends and no end of the last line', 'all', doc(dated(OLD, '') + EVERY, 'x').replaceAll('\n', '\r\n'), null, doc(dated(TODAY, '') + EVERY, 'x').replaceAll('\n', '\r\n')],
  ['with update_every and no date', 'all', doc(`name: r\n${EVERY}`), null, doc(`name: r\n${dated(TODAY)}${EVERY}`)],
  ['with a date only, read for one term and edited', 'named', doc(dated(OLD)), doc(dated(OLD), 'port 1\n'), doc(dated(OLD), 'port 1\n')],
  ['with update_every that stays open', 'open', doc(dated(OLD) + EVERY), null, doc(dated(OLD) + EVERY)],
  ['with a date only and nothing wrong', 'all', doc(dated(OLD)), null, doc(dated(OLD))],
  ['with a date only and edited', 'all', doc(dated(OLD)), doc(dated(OLD), 'port 1\n'), doc(dated(TODAY), 'port 1\n')],
  ['with update_every in its text only', 'all', `x\n---\n${EVERY}---\n`, null, `x\n---\n${EVERY}---\n`],
]) test(`GIVEN a rule ${name} WHEN mark (${words}) THEN its date tells when it was compared whole, and it is in sync`, [after, words === 'open' ? [`  ${S}`] : [DONE]], async id => {
  const root = await repo(id, { ...own(), 'CLAUDE.md': 'x\n', [S]: before });
  if (words === 'named') await v(root, ['mark', (await v(root, ['start'])).run]);
  const { run } = await v(root, ['start', words === 'open' ? 'all' : words], 'port 4000\n');
  if (edited) edit(root, { [S]: edited });
  await v(root, ['mark', run, ...(words === 'open' ? [S] : [])]);
  return [readFileSync(join(root, S), 'utf8'), (await v(root, ['start'])).lines.filter(l => /^(IN-SYNC| )/.test(l)).map(l => l.split('\t')[0])];
});
test('GIVEN a record of an older release and a new one WHEN only the date moves, then the text THEN the old record still counts, the date asks for nothing, the text does',
  [[DONE], [DONE], [`  ${S}`]], async id => {
    const root = await repo(id, { ...own(), [S]: doc(dated(OLD) + EVERY) }), record = join(root, '.git/memory-sync.tsv'), seen = [];
    const next = async () => { const r = await v(root, ['start']); seen.push(r.lines.filter(l => /^(IN-SYNC| )/.test(l)).map(l => l.split('\t')[0])); await v(root, ['mark', r.run]); };
    await v(root, ['mark', (await v(root, ['start'])).run]); await commit(root);
    // Older releases recorded the bytes of the whole file.
    const [crc, size] = (await exec('cksum', [S], root)).text.split(' ');
    writeFileSync(record, readFileSync(record, 'utf8').split('\n').map(l => (l.endsWith(`\t${S}`) ? l.replace(/^[^\t]*/, `${crc}:${size}`) : l)).join('\n'));
    await next(); await v(root, ['mark', (await v(root, ['start', 'all'])).run]);
    edit(root, { [S]: doc(dated('2001-01-01') + EVERY) }); await commit(root); await next();
    edit(root, { [S]: doc(dated('2001-01-01') + EVERY, 'port 1\n') }); await commit(root); await next();
    return seen;
  });
test('GIVEN a submodule that stays changed WHEN start and mark, twice THEN its folder is named and the project gets in sync', [['NOTE changes inside api are not followed', DONE], ['NOTE changes inside api are not followed', DONE]], async id => {
  const lib = await repo(id, { 'f.txt': 'x\n' }, 'lib'), root = await repo(id, { ...own(), 'CLAUDE.md': 'the api of our library\n' }), seen = [];
  await git(root, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', lib, 'api'); await commit(root);
  await v(root, ['mark', (await v(root, ['start'])).run]);
  edit(root, { 'api/f.txt': 'y\n' });
  for (let i = 0; i < 2; i++) { const r = await v(root, ['start']); seen.push(r.lines.slice(1)); await v(root, ['mark', r.run]); }
  return seen;
});

// ── 5. private memory: a folder of the profile, never in Git ──────────────────
test('GIVEN a project path outside ASCII and a fact moved into a new memory file WHEN start, check, final THEN folder found, frontmatter not counted, new file counted, nothing lost',
  [['<MEM>', '<MEM>'], ['POLICY context', NEW, 'UNIT 1 general-purpose', `  ${CARD}\t6 lines\tedit\tnever read`, row(C, NEVER), `  <MEM>/MEMORY.md\t1 lines\tedit\t${NEVER}`, `  <MEM>/a.md\t5 lines\tedit\t${NEVER}`],
    [0, ['OK\t<MEM>/a.md\t2->1']], [0, [total(10, 10), 'FINAL\tfacts=3\tlost=0']], [1, [total(10, 11), 'FINAL\tfacts=3\tlost=0']]], async id => {
    const root = await repo(id, { ...own('context only', '| `kind=memory` | edit | - | agreed |\n'), 'CLAUDE.md': 'x\n' }, 'мой проект 🚀'), linked = join(dirname(root), 'linked');
    const memory = join(BASE, 'cfg/projects', root.replace(/[^A-Za-z0-9]/g, '-'), 'memory'), short = x => JSON.parse(JSON.stringify(x).replaceAll(memory.replace(BASE, '<BASE>'), '<MEM>'));
    edit(memory, { 'MEMORY.md': '- [a](a.md)\n', 'a.md': '---\nname: a\n---\nport 4000\nsecond\n' });
    await git(root, 'worktree', 'add', '-q', '--detach', linked);
    const dirs = [...(await v(root, ['memory-dir'])).lines, ...(await v(linked, ['memory-dir'])).lines], first = await v(root, ['start']);
    edit(memory, { 'a.md': '---\nname: a\nmetadata:\n  node_type: memory\n  modified: x\n---\n\nsecond\n', 'new.md': 'port 4000\n' });
    const one = await v(root, ['check', first.run, join(memory, 'a.md')]), moved = await v(root, ['final', first.run]);
    edit(memory, { 'new.md': 'port 4000\ngrown\n' });
    return short([dirs, first.lines, rc(one), rc(moved), rc(await v(root, ['final', first.run]))]);
  });
for (const [name, where, body, want] of [
  ['a value on the next line', '.claude/settings.json', '{ "autoMemoryDirectory":\n  "/заметки/x" }\n', '/заметки/x'],
  ['a home path', '.claude/settings.local.json', '{"autoMemoryDirectory": "~/mem"}\n', '/home/me/mem'],
  ['no memory', 'x', 'x\n', 'none'],
]) test(`GIVEN ${name} WHEN memory-dir THEN the folder or none`, [0, [want]], async id => rc(await v(await repo(id, { [where]: body }), ['memory-dir'], '', { HOME: '/home/me' })));

// ── 6. findings beside the work: dead references, dead links, an index too long ──
test('GIVEN live and dead references of every form WHEN start THEN only the dead ones', [0, tsv(`
  LINK ~ .claude/rules/dead.md
  LINK ~ .claude/top.md
  LINK ~ <CFG>/rules/dead.md
  BROKEN ~ CLAUDE.md:1 ~ src/gone.ts
  BROKEN ~ CLAUDE.md:2 ~ docs/gone.md
  BROKEN ~ CLAUDE.md:2 ~ gone.md
  BROKEN ~ CLAUDE.md:1 ~ @docs/gone.md
  OVER ~ .claude/agent-memory/a/MEMORY.md ~ 201/402`)], async id => {
  const root = await repo(id, { ...own(), 'src/x.ts': 'x\n', 'docs/a.md': 'x\n', '.claude/agent-memory/a/MEMORY.md': 'x\n'.repeat(201), '.claude/rules/r.md': 'x\n', '.claude/freshness.md': '`.claude/scheduled/`\n',
    'CLAUDE.md': '`src/x.ts::Клaсс.метод` `src/x.ts:3` `@docs/a.md` `src/gone.ts::f` @docs/gone.md\n[a](docs/a.md#x) [b](docs/gone.md#x) [c](https://x.y/z.md) [d](my%20file.md) [e](gone.md)\n`/var/log/x.log` `/api/v1/x.json` `SKILL.md` `a/*.md` `~/x/y.md`\n```\n`src/in-fence.ts`\n```\n' });
  const cfg = join(BASE, `${id}/cfg`); mkdirSync(join(cfg, 'rules'), { recursive: true });
  for (const at of [join(root, '.claude/top.md'), join(root, '.claude/rules/dead.md'), join(cfg, 'rules/dead.md')]) symlinkSync('gone.md', at);
  const r = await v(root, ['start'], '', { CLAUDE_CONFIG_DIR: cfg });
  return [r.code, r.lines.filter(l => /^(BROKEN|LINK|OVER|UNKNOWN)/.test(l)).map(l => l.replace(`<BASE>/${id}/cfg`, '<CFG>'))];
});
test('GIVEN paths written from inside a module, ignored ones and dead ones WHEN start THEN only the dead ones, a link counts from its own file only', [0, tsv(`
  BROKEN ~ CLAUDE.md:1 ~ src/gone.ts
  BROKEN ~ CLAUDE.md:2 ~ app.ts
  BROKEN ~ web/.claude/rules/m.md:1 ~ ../none.json`)], async id => {
  const root = await repo(id, { ...own(), 'web/src/app.ts': 'x\n', 'web/package.json': 'x\n', '.gitignore': '/reports/\n*.log\n', '.claude/freshness.md.disabled': 'x\n', 'web/.claude/rules/m.md': '`src/app.ts` `../package.json` `../none.json`\n',
    'CLAUDE.md': '`src/app.ts` `web/src/` `src/` `reports/out.json` `x/y.log` `src/gone.ts`\n[a](app.ts) [b](web/src/app.ts) `.claude/freshness.md`\n' });
  const r = await v(root, ['start']);
  return [r.code, r.lines.filter(l => /^BROKEN/.test(l))];
});
test('GIVEN documents older and newer than what they cite WHEN start full in a context-only project THEN the older one is named',
  [0, [`STALE-DOC\tdocs/old.md\tolder than 2 cited files, newest src/é.ts ${TODAY}`]], async id => {
    const root = await repo(id, { ...own(), 'CLAUDE.md': 'x\n', 'docs/old.md': '---\nlast_updated: 2001-01-01\n---\n`src/é.ts:3` `src/x.ts`\n', 'docs/new.md': '---\nlast_updated: 2999-01-01\n---\n`src/x.ts`\n', 'src/é.ts': 'x\n', 'src/x.ts': 'x\n' });
    const r = await v(root, ['start', 'full']);
    return [r.code, r.lines.filter(l => l.startsWith('STALE-DOC'))];
  });
test('GIVEN a list longer than a pipe buffer WHEN an early file is imported and stays open THEN it is listed once and mark accepts it', [1, [0, [marked(303, 1)]]], async id => {
  const long = k => `.claude/rules/${'длинное-имя-'.repeat(8)}${k}.md`, files = Object.fromEntries(Array.from({ length: 302 }, (_, k) => [long(k), 'x\n']));
  const root = await repo(id, { ...own(), 'CLAUDE.md': `@${long(0)}\n`, ...files }), r = await v(root, ['start'], '', { MEMORY_SYNC_WAVE: '99' });
  return [r.lines.filter(l => l.startsWith(`  ${long(0)}\t`)).length, rc(await v(root, ['mark', r.run, long(0)]))];
});

// ── 7. a wrong call or a crashed tool never reads as a pass ───────────────────
const small = id => repo(id, { ...own(), 'CLAUDE.md': 'x\n', '.claude/rules/a.md': 'x\n', 'docs/a.md': 'x\n' });
for (const [name, args, want] of [
  ['a relative RUN', () => ['check', 'rel', 'CLAUDE.md'], "RUN must be the folder that start printed: 'rel'"],
  ['no RUN', () => ['mark'], "RUN must be the folder that start printed: ''"],
  ['check without files', run => ['check', run], 'check takes the files of a unit'],
  ['mark with a file outside the run', run => ['mark', run, 'no.md'], "mark: 'no.md' was not taken by this run"],
]) test(`GIVEN ${name} WHEN called THEN rc 2 and the reason`, [2, [`❌ FAILED: ${want}`]], async id => { const root = await small(id); return rc(await v(root, args((await v(root, ['start'])).run))); });
for (const [name, tool, when, mode, want] of [
  ['find that dies silently', 'find', 'true', 'start', 'find cannot list the project'],
  ['cksum', 'cksum', 'true', 'start', 'cannot checksum the files'],
  ['the awk that reads the files', 'awk', 'case "$*" in *getline*term*) true ;; *) false ;; esac', 'start', 'awk cannot search the files'],
  ['the awk that looks for lost facts', 'awk', 'case "$*" in *LOST*) true ;; *) false ;; esac', 'final', 'lost-fact scan failed (rc 7)'],
  ['the awk that counts lines', 'awk', '[ "$1" = "END { print NR }" ] && [ "$#" = 1 ]', 'final', 'cannot count the lines'],
]) test(`GIVEN a crash of ${name} WHEN ${mode} THEN rc 2 with the reason and no end row`, [2, [`❌ FAILED: ${want}`], []], async id => {
  const root = await small(id), { run } = await v(root, ['start']), bin = join(BASE, `${id}/bin`);
  mkdirSync(bin); writeFileSync(join(bin, tool), `#!/bin/sh\n${when} && exit 7\nexec ${which(tool)} "$@"\n`, { mode: 0o755 });
  const r = await v(root, mode === 'start' ? [mode] : [mode, run], '', { PATH: `${bin}:${ENV.PATH}` });
  return [r.code, r.lines.filter(l => l.startsWith('❌')).slice(0, 1).map(l => l.replace(/ of <.*/, '')), r.lines.filter(l => /^(IN-SYNC|SELF|UNIT|FINAL)/.test(l))];
});
test('GIVEN folders that are no RUN and one that is WHEN start seen THEN only the RUN goes', [[0, true], [0, true], [0, false]], async id => {
  const root = await small(id), { run } = await v(root, ['start']), victim = join(BASE, `${id}/victim`), seen = [];
  cpSync(run, victim, { recursive: true });
  // In turn: the second path leads through RUN, which the third call deletes.
  for (const p of [victim, `${run}/../../${id}/victim`, run]) seen.push([(await v(root, ['start', `seen=${p}`])).code, existsSync(p)]);
  return seen;
});

const only = process.env.ONLY, chosen = cases.filter(c => !only || c.name.includes(only)), results = [];
let next = 0;
await Promise.all(Array.from({ length: Math.max(2, availableParallelism()) }, async () => {
  while (next < chosen.length) { const c = chosen[next++]; results[c.id] = await c.body(c.id).catch(e => `threw ${e.stack}`); }
}));
const show = x => JSON.stringify(x, null, 1);
let failed = 0;
for (const { name, want, id } of chosen) {
  const ok = show(results[id]) === show(want);
  if (!ok) failed++;
  console.log(ok ? `  ok   ${name}` : `  FAIL ${name}\n       expected ${show(want)}\n       actual   ${show(results[id])}`);
}
rmSync(BASE, { recursive: true, force: true });
console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'}  passed=${chosen.length - failed} failed=${failed}`);
process.exit(failed === 0 ? 0 : 1);
