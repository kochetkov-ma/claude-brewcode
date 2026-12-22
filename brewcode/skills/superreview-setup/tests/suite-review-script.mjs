#!/usr/bin/env node
// Behaviour of the emitted review.sh (scope, preflight, roster, gates, baseline, report, append) on git fixtures.
// Renders references/review.sh.template itself; `gh` is a stub, no network. Cases run in parallel, each in its own copy.
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, promisify } from 'node:util';

const REFS = join(dirname(fileURLToPath(import.meta.url)), '..', 'references');
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'review-script-')));
process.on('exit', () => rmSync(TMP, { recursive: true, force: true }));
const SKILL = '.claude/skills/superreview', FEATURES = '.claude/features', BOARD = `${FEATURES}/progress`, TASKS = `${FEATURES}/tasks`;

const SLOTS = {
  PATHSPEC: "'*.js' '*.md'", BOARD_DIRS: "'.claude/features' 'docs/tasks'", TASK_ID_RE: 'T-[0-9]+',
  PLUGIN_VERSION: '1.0.0', CONTENT_VERSION: '1.0.0', GENERATED_BY: 'x:y', LAST_UPDATED: '2026-01-01',
  GATES: `gate good . - true
gate "bad one" src - sh -c 'echo "GATE good OK"; exit 3'
gate deps . node_modules npm test
gate folder ghost - true
gate program . - no-such-program-x`,
};
const render = (slots) => readFileSync(join(REFS, 'review.sh.template'), 'utf8').replace(/\{\{([A-Z_]+)\}\}/g, (_, name) => slots[name]);

// gh stub: $GH_ISSUES lists the issues it can read, $GH_PR is the body of the branch's PR.
mkdirSync(join(TMP, 'bin'));
writeFileSync(join(TMP, 'bin/gh'), `#!/bin/sh
case $1 in
  pr) [ -n "$GH_PR" ] && { printf '{"number":7,"body":"%s"}\\n' "$GH_PR"; exit 0; }; echo "no pull requests found for branch \\"$3\\"" >&2 ;;
  issue) case " $GH_ISSUES " in *" $3 "*) printf '{"number":%s,"title":"issue"}\\n' "$3"; exit 0 ;; esac; echo 'HTTP 401: Bad credentials' >&2 ;;
esac
exit 1
`);
chmodSync(join(TMP, 'bin/gh'), 0o755);
const ENV = { PATH: `${join(TMP, 'bin')}:${process.env.PATH}`, HOME: TMP, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', LANG: process.env.LANG ?? 'en_US.UTF-8' };

const repo = (dir) => {
  const git = (...args) => execFileSync('git', args, { cwd: dir, env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const put = (path, text = `${path}\n`) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
  const commit = (subject, files = {}, author = 'Me <me@x.y>') => {
    for (const [path, text] of Object.entries(files)) put(path, text);
    git('add', '-A'); git('commit', '-qm', subject, `--author=${author}`);
  };
  return { dir, git, put, commit };
};

// The project with an installed review; .claude/ is git-ignored, so the skill never enters the file lists. `tracked` lifts that.
const BASE = join(TMP, 'base');
{
  mkdirSync(BASE);
  const { git, put } = repo(BASE);
  git('init', '-q', '-b', 'main', '.'); git('config', 'user.name', 'Me'); git('config', 'user.email', 'me@x.y');
  put(`${SKILL}/scripts/review.sh`, render(SLOTS));
  for (const name of ['agent-prompt', 'scope', 'validator', 'report-template']) put(`${SKILL}/references/${name}.md`);
  put(`${SKILL}/SKILL.md`, '## Project rules\n\n| File | What it decides |\n|---|---|\n| `.claude/rules/avoid.md` | see other.md |\n\n## Next\n\n| `later.md` | x |\n');
  put('.claude/rules/avoid.md');
  put('.claude/agents/intent-guard.md', '---\nname: intent-guard\ndescription: "x"\n---\n');
  put('.claude/agents/team/api.md', '---\nname: api-dev\ndescription: "Owns src/api"\ntools: Read\n---\nname: body\n');
  put('.claude/agents/web.md', '---\nname: web-dev\ndescription: >\n  Owns the\n  web part\ntools: Read\n---\n');
  put('.git/info/exclude', '.claude/\nsecret.js\n');
}
const ZERO = '4b825dc642cb6eb9a060e54bf8d69288fbee4904..HEAD';
const root = (r) => r.commit('root', { 'src/a.js': 'a\n' });
const history = (r) => { root(r); r.commit('second', { 'src/b.js': 'b\n' }); r.commit('third', { 'src/файл.js': 'c\n', 'notes.txt': 'n\n' }); };
const branch = (name, subject = 'work') => (r) => { root(r); r.git('checkout', '-qb', name); r.commit(subject, { 'src/new.js': 'n\n' }); };
const task = (id, text, dir = BOARD) => (r) => r.put(`${dir}/${id}.md`, text);
const slots = (edit) => (r) => r.put(`${SKILL}/scripts/review.sh`, render({ ...SLOTS, ...edit }));
// Code patterns only, .claude/ in git, one commit with a rule, a document and the installed review.
const tracked = (r) => { slots({ PATHSPEC: "'*.js'" })(r); r.put('.git/info/exclude', 'secret.js\n'); r.commit('root', { 'src/a.js': 'a\n', 'CLAUDE.md': '# x\n', 'docs/guide.md': 'g\n', 'notes.txt': 'n\n' }); };
const all = (...steps) => (r) => steps.forEach((step) => step(r));

// Output of `scope` as an object; file names and warnings in print order.
const scopeOf = (out) => {
  const lines = out.trimEnd().split('\n'), at = lines.findIndex((l) => l.startsWith('MODE ')), field = (i) => lines[at + i].replace(/^[A-Z_]+ /, '');
  return { warn: lines.slice(0, at).map((l) => l.replace(/^WARN /, '')), mode: field(0), ref: field(2), range: field(3), count: Number(field(4)), texts: Number(field(5)), files: lines.slice(at + 7).filter(Boolean) };
};
// In these fixtures every reviewed file that is no .js is a text.
const scope = (mode, ref, range, files, warn = []) => ({ warn, mode, ref, range, count: files.length, texts: files.filter((f) => !f.endsWith('.js')).length, files });
const none = (name) => `${name} holds nothing to review: ignored by git, outside the project, a submodule, a link, task board, run data or this review itself`;
const out = (n, names) => `${n} files are no part of the review, no pattern takes them: ${names}`;

const SCOPE = [
  ['clean tree -> last two commits, other file types out and named', history, [], scope('LAST_COMMITS', 'main', 'HEAD~2..HEAD', ['src/b.js', 'src/файл.js'], [out(1, 'notes.txt')])],
  ['two commits -> the last one', all(root, (r) => r.commit('second', { 'src/b.js': 'b\n' })), [], scope('LAST_COMMITS', 'main', 'HEAD^..HEAD', ['src/b.js'])],
  ['one commit -> the root commit whole', root, [], scope('LAST_COMMITS', 'main', ZERO, ['src/a.js'])],
  ['no commit yet -> every file', (r) => r.put('src/a.js'), [], scope('UNCOMMITTED', 'main', 'none', ['src/a.js'])],
  ['changed, staged and untracked files; ignored ones and earlier reports out',
    all(history, (r) => { r.put('src/a.js', '2\n'); r.put('src/s.js'); r.git('add', 'src/s.js'); r.put('src/u.js'); r.put('secret.js');
      r.put('.git/info/exclude', 'secret.js\n.claude/*\n!.claude/reports\n'); r.put('.claude/reports/1_superreview/REPORT.md'); }), [],
    scope('UNCOMMITTED', 'main', 'none', ['src/a.js', 'src/s.js', 'src/u.js'])],
  ['only a tracked file changed that no pattern takes -> it is named, older commits do not stand in for it', all(history, (r) => { r.put('secret.js'); r.put('notes.txt', '2\n'); }), [],
    scope('UNCOMMITTED', 'main', 'none', [], [out(1, 'notes.txt')])],
  ['only an untracked one -> last commits, both are named', all(history, (r) => r.put('todo.txt')), [],
    scope('LAST_COMMITS', 'main', 'HEAD~2..HEAD', ['src/b.js', 'src/файл.js'], [out(2, 'notes.txt, todo.txt')])],
  ['a changed CLAUDE.md is work to review', all(tracked, (r) => r.put('CLAUDE.md', '# y\n')), [], scope('UNCOMMITTED', 'main', 'none', ['CLAUDE.md'])],
  ['texts of every kind are in; board, reports, run data, packed templates and a change log are not',
    all(tracked, slots({ PATHSPEC: "'*.js'", BOARD_DIRS: "'../board' 'docs/board'" }), (r) => { r.commit('board elsewhere');
      for (const path of ['.claude/rules/стиль 🚀.md', '.claude/settings.json', '.mcp.json', 'docs/x.md', 'web/.claude/agents/a.md', 'web/x.mdx', 'CHANGELOG.md', 'docs/board/T-1.md', '.claude/features/tasks/T-1/T-1.md',
        'web/.claude/features/board.md', '.claude/reports/1_x/R.md', '.claude/scheduled/a.md', '.claude/scheduled_tasks.json', '.claude/agent-memory/a/MEMORY.md', '.claude/brewpage-history.md', `${SKILL}/.baseline`]) r.put(path); }), [],
    scope('UNCOMMITTED', 'main', 'none', ['.claude/rules/стиль 🚀.md', '.claude/settings.json', '.mcp.json', 'docs/x.md', 'web/.claude/agents/a.md', 'web/x.mdx'], [out(1, 'CHANGELOG.md')])],
  ['the board stays out although a pattern takes it', all(tracked, slots({}), (r) => { r.commit('patterns'); r.put('.claude/features/TRACKER.md'); r.put(`${BOARD}/T-1.md`); r.put('docs/x.md'); }), [],
    scope('UNCOMMITTED', 'main', 'none', ['docs/x.md'])],
  ['a task named by its path is no target', all(tracked, task('T-1', 'x\n')), [`${BOARD}/T-1.md`],
    scope('EXPLICIT', 'main', 'none', [], [none(`${BOARD}/T-1.md`)])],
  ...[BOARD, 'local'].map((dir) => [`the folder ${dir} says why it has nothing to review`, all(tracked, task('T-1', 'x\n'), (r) => { r.put('.git/info/exclude', 'local/\n'); r.put('local/a.js'); }), [dir],
    scope('EXPLICIT', 'main', 'none', [], [none(dir)])]),
  ['a commit that holds only this review itself says so', all(tracked, (r) => r.commit('upgrade', { [`${SKILL}/SKILL.md`]: '# new\n' })), ['HEAD'], scope('EXPLICIT', 'none', 'HEAD^..HEAD', [], [none('HEAD')])],
  ['the review does not take itself, but other kits', all(tracked, (r) => { r.put(`${SKILL}/SKILL.md`, '# y\n'); r.put('.claude/skills/task-board/SKILL.md'); }), [], scope('UNCOMMITTED', 'main', 'none', ['.claude/skills/task-board/SKILL.md'])],
  ['named, the review is a target, its packed templates are not', all(tracked, (r) => r.put(`${SKILL}/.baseline`)), [`${SKILL}/`],
    scope('EXPLICIT', 'main', 'none', [`${SKILL}/SKILL.md`, ...['agent-prompt', 'report-template', 'scope', 'validator'].map((n) => `${SKILL}/references/${n}.md`), `${SKILL}/scripts/review.sh`])],
  ['what the project excludes stays out as a text too, a pattern that only sounds like it does not', all(tracked, slots({ PATHSPEC: "'*.js' ':(exclude)vendor/**' ':!gen/**' ':(glob,exclude)**/dist/**' ':(glob)docs/exclude/**'" }), (r) => { r.commit('patterns');
    for (const path of ['vendor/CLAUDE.md', 'gen/a.md', 'web/dist/x.md', 'docs/exclude/a.md', 'docs/exclude/b.js', 'docs/x.md']) r.put(path); }), [], scope('UNCOMMITTED', 'main', 'none', ['docs/exclude/a.md', 'docs/exclude/b.js', 'docs/x.md'])],
  ['a folder of texts', tracked, ['.claude/rules'], scope('EXPLICIT', 'main', 'none', ['.claude/rules/avoid.md'])],
  ['a folder names what it leaves out, at most five', all(tracked, (r) => { for (const n of [1, 2, 3, 4, 5, 6]) r.put(`infra/${n}.tf`); r.put('infra/README.md'); }), ['infra'],
    scope('EXPLICIT', 'main', 'none', ['infra/README.md'], [out(6, 'infra/1.tf, infra/2.tf, infra/3.tf, infra/4.tf, infra/5.tf, ...')])],
  ['a branch that is not checked out: its new, changed and deleted texts', all(tracked, (r) => { r.git('checkout', '-qb', 'feat/7-x'); r.git('rm', '-q', '.claude/rules/avoid.md');
    r.commit('work', { 'docs/new.md': 'n\n', 'CLAUDE.md': '# y\n', 'src/new.js': 'n\n', 'x.tf': 'x\n' }); r.git('checkout', '-q', 'main'); }), ['feat/7-x'],
    scope('EXPLICIT', 'feat/7-x', 'main...feat/7-x', ['.claude/rules/avoid.md', 'CLAUDE.md', 'docs/new.md', 'src/new.js'], [out(1, 'x.tf')])],
  ['whole project: instruction files, no other documents', tracked, ['--all'],
    scope('FULL_PROJECT', 'main', 'none', ['.claude/agents/intent-guard.md', '.claude/agents/team/api.md', '.claude/agents/web.md', '.claude/rules/avoid.md', 'CLAUDE.md', 'src/a.js'], [out(2, 'docs/guide.md, notes.txt')])],
  ['whole project', all(history, (r) => { r.put('src/u.js'); r.put('secret.js'); }), ['--all'],
    scope('FULL_PROJECT', 'main', 'none', ['src/a.js', 'src/b.js', 'src/u.js', 'src/файл.js'], [out(1, 'notes.txt')])],
  ['folder, not its namesake', all(history, (r) => r.commit('more', { 'src/api/x.js': 'x\n', 'src/api2/y.js': 'y\n' })), ['./src/api/'],
    scope('EXPLICIT', 'main', 'none', ['src/api/x.js'])],
  ['one file', history, ['src/a.js'], scope('EXPLICIT', 'main', 'none', ['src/a.js'])],
  ['an ignored file is never reviewed', all(history, (r) => r.put('secret.js')), ['secret.js'],
    scope('EXPLICIT', 'main', 'none', [], [none('secret.js')])],
  ['the named branch, not the checked out one', all(branch('feat/7-x'), (r) => { r.git('checkout', '-q', 'main'); r.commit('on main', { 'src/m.js': 'm\n' }); }), ['feat/7-x'],
    scope('EXPLICIT', 'feat/7-x', 'main...feat/7-x', ['src/new.js'])],
  ['a branch that exists only on origin', all(branch('tmp'), (r) => { r.git('update-ref', 'refs/remotes/origin/feat/7-x', 'HEAD'); r.git('checkout', '-q', 'main'); }), ['feat/7-x'],
    scope('EXPLICIT', 'feat/7-x', 'main...origin/feat/7-x', ['src/new.js'])],
  ...[
    ['a branch cut from develop is compared with develop', 'feat/7-x', (r) => r.git('checkout', '-q', 'main'), 'develop...feat/7-x', ['src/x.js']],
    ['develop itself is compared with main', 'develop', () => {}, 'main...develop', ['src/d.js']],
    ['a branch that develop has merged is compared with main', 'feat/7-x', (r) => { r.git('checkout', '-q', 'develop'); r.git('merge', '-q', '--ff-only', 'feat/7-x'); }, 'main...feat/7-x', ['src/d.js', 'src/x.js']],
  ].map(([name, ref, then, range, files]) => [name, all(root, (r) => { r.git('checkout', '-qb', 'develop'); r.commit('on develop', { 'src/d.js': 'd\n' }); r.git('checkout', '-qb', 'feat/7-x'); r.commit('work', { 'src/x.js': 'x\n' }); }, then),
    [ref], scope('EXPLICIT', ref, range, files)]),
  ['a merge commit shows what it brought in; merged work has no branch',
    all(branch('feat/7-x'), (r) => { r.git('checkout', '-q', 'main'); r.git('merge', '-q', '--no-ff', '-m', 'merge', 'feat/7-x'); r.git('tag', 'v1'); r.git('checkout', '-qb', 'feat/8-y'); }), ['v1'],
    scope('EXPLICIT', 'none', 'v1^..v1', ['src/new.js'])],
  ['a word that names nothing is focus', history, ['auth'],
    scope('LAST_COMMITS', 'main', 'HEAD~2..HEAD', ['src/b.js', 'src/файл.js'], ["'auth' is no folder, file, branch or commit: read it as focus", out(1, 'notes.txt')])],
  ['a rule file with letters outside ASCII in its name is found, a dead one named', all(root, (r) => { r.put('.claude/rules/стиль-ts.md');
    r.put(`${SKILL}/SKILL.md`, '## Project rules\n\n| File | What it decides |\n|---|---|\n| `.claude/rules/стиль-ts.md` | x |\n| [`нет-ts.md`](.claude/rules/нет-ts.md), every `**/CLAUDE.md` | x |\n\n## Next\n'); }), [],
    scope('LAST_COMMITS', 'main', ZERO, ['src/a.js'], ['missing rule file .claude/rules/нет-ts.md', 'missing rule file нет-ts.md'])],
  ['a rule file with blanks, quotes and = in its name is found, a dead one named whole, two in one span apart', all(root, (r) => { r.put('.claude/rules/my "a=b" стиль.md'); r.put(".claude/rules/it's.md");
    r.put(`${SKILL}/SKILL.md`, '## Project rules\n\n| File | What it decides |\n|---|---|\n| `.claude/rules/my "a=b" стиль.md` | x |\n| `.claude/rules/no style.md` and `src`, .claude/rules/it\'s.md | x |\n| `.claude/rules/avoid.md, gone.md`, `my */x.md` | x |\n\n## Next\n'); }), [],
    scope('LAST_COMMITS', 'main', ZERO, ['src/a.js'], ['missing rule file .claude/rules/no style.md', 'missing rule file gone.md'])],
  ['missing parts are warnings', all(root, (r) => { r.put(`${SKILL}/references/scope.md`, ''); r.put('.claude/agents/intent-guard.md', 'no frontmatter\n'); rmSync(join(r.dir, '.claude/rules/avoid.md')); }), [],
    scope('LAST_COMMITS', 'main', ZERO, ['src/a.js'], ['missing references/scope.md: the step that reads it degrades',
      'no usable .claude/agents/intent-guard.md: intent pass not run, repair with /brewcode:superreview-setup', 'missing rule file .claude/rules/avoid.md'])],
].map(([name, given, args, want]) => [`scope: ${name}`, given, async (run) => scopeOf((await run('scope', ...args)).out), want]);

// Summary lines of `baseline` after `scope ...args`.
const BASELINE = [
  ['the task a commit cites, not a longer id', all(branch('main2', 'T-1: work'), task('T-1', '---\nid: T-1\n---\n'), task('T-10', 'x\n')), [], {},
    [`TASK ${BOARD}/T-1.md (id in a commit subject or the branch name)`, 'PR none', 'ISSUE none', 'BASELINE KNOWN (task)']],
  ['the task that records the issue of the branch', all(branch('feat/12-login'), task('login', '---\nlinks: ["#12"]\n---\n'), task('other', '---\nlinks: "#123"\n---\n')), [], { GH_ISSUES: '12' },
    [`TASK ${BOARD}/login.md (records issue 12)`, 'PR none', 'ISSUE 12 read', 'BASELINE KNOWN (task)']],
  ['the branch issue is not the one the task records', all(branch('feat/99-x', 'T-1: work'), task('T-1', '**Issue:** #12\n')), [], { GH_ISSUES: '12 99' },
    [`TASK ${BOARD}/T-1.md (id in a commit subject or the branch name)`, 'PR none', 'ISSUE 99 read', 'ISSUE 12 read', 'BASELINE UNKNOWN (issue 99 from branch not in task links)']],
  ['the task file of a workspace, not what lies beside it, nor methods and templates', all(branch('feat/12-login'),
    ...['T-1/T-1', 'T-1/spec', 'T-1/notes', 'T-1/T-1.old', 'T-1/local/T-1', '../commons/METHODOLOGY', '../templates/task'].map((path) => task(path, '**Issue:** #12\n', TASKS))), [], { GH_ISSUES: '12' },
    [`TASK ${TASKS}/T-1/T-1.md (records issue 12)`, 'PR none', 'ISSUE 12 read', 'BASELINE KNOWN (task)']],
  ['an archived task, not the files that came with it', all(branch('main2', 'T-1: work'), ...['T-1/T-1', 'T-1/spec', 'KIT-2026-12-22/T-1'].map((path) => task(path, 'x\n', `${FEATURES}/archive`))), [], {},
    [`TASK ${FEATURES}/archive/T-1/T-1.md (id in a commit subject or the branch name)`, 'PR none', 'ISSUE none', 'BASELINE KNOWN (task)']],
  ['a task beside its parent in another tracker', all(branch('feat/T-2'), task('T-1/T-2', 'x\n', 'docs/tasks')), [], {},
    ['TASK docs/tasks/T-1/T-2.md (id in a commit subject or the branch name)', 'PR none', 'ISSUE none', 'BASELINE KNOWN (task)']],
  ['an issue under any key of the frontmatter', all(branch('feat/12-login'), task('T-1/T-1', '---\nrefs: https://x.y/issues/12\n---\n', TASKS)), [], { GH_ISSUES: '12' },
    [`TASK ${TASKS}/T-1/T-1.md (records issue 12)`, 'PR none', 'ISSUE 12 read', 'BASELINE KNOWN (task)']],
  ['a link to an issue of this repository under References, not one of another or elsewhere in the body', all(branch('feat/12-login'), (r) => r.git('remote', 'add', 'origin', 'git@x.y:o/r.git'),
    task('T-1/T-1', '---\nid: T-1\n---\n## Context\nhttps://x.y/o/r/issues/77\n\n## References\n- https://x.y/o/r/issues/12\n- https://x.y/o/lib/issues/55\n\n## Later\nhttps://x.y/o/r/issues/78\n', TASKS)), [], { GH_ISSUES: '12 55 77 78' },
    [`TASK ${TASKS}/T-1/T-1.md (records issue 12)`, 'PR none', 'ISSUE 12 read', 'BASELINE KNOWN (task)']],
  ['a number in the note of a task is no issue of the task', all(branch('feat/99-x', 'T-1: work'), task('T-1/T-1', '---\nnote: after PR #77\n---\n', TASKS)), [], { GH_ISSUES: '77 99' },
    [`TASK ${TASKS}/T-1/T-1.md (id in a commit subject or the branch name)`, 'PR none', 'ISSUE 99 read', 'BASELINE KNOWN (task)']],
  ['a mention is no baseline', all(branch('feat/12-x'), task('other', 'later, see #12\n')), [], {},
    [`MENTION ${BOARD}/other.md (context only)`, 'TASK none', 'PR none', 'ISSUE 12 not reached (HTTP 401: Bad credentials)', 'BASELINE UNKNOWN (no task and no issue found)']],
  ['the issue of the branch without a task', branch('feat/12-login'), [], { GH_ISSUES: '12' },
    ['TASK none', 'PR none', 'ISSUE 12 read', 'BASELINE KNOWN (issue 12 from the branch)']],
  ['a digit elsewhere in the branch is no issue', branch('fix/oauth2-login'), [], { GH_ISSUES: '2' },
    ['TASK none', 'PR none', 'ISSUE none', 'BASELINE UNKNOWN (no task and no issue found)']],
  ['the task with the name of the branch', all(branch('feat/dark-mode'), task('T-5-dark-mode', 'x\n')), [], {},
    [`TASK ${BOARD}/T-5-dark-mode.md (its name holds the branch name)`, 'PR none', 'ISSUE none', 'BASELINE KNOWN (task)']],
  ['the same with letters outside ASCII', all(branch('feat/возвраты-денег'), task('T-1-возвраты-денег', 'x\n')), [], {},
    [`TASK ${BOARD}/T-1-возвраты-денег.md (its name holds the branch name)`, 'PR none', 'ISSUE none', 'BASELINE KNOWN (task)']],
  ['the same for a branch without a prefix, in any case', all(branch('partial-refunds'), task('T-API-PARTIAL-REFUNDS', 'x\n')), [], {},
    [`TASK ${BOARD}/T-API-PARTIAL-REFUNDS.md (its name holds the branch name)`, 'PR none', 'ISSUE none', 'BASELINE KNOWN (task)']],
  ...[
    ...['develop', 'staging', 'production'].map((name) => [`the long-lived branch ${name}`, branch(name), `T-7-${name}-portal`]),
    ['a part of a word', branch('release/product'), 'T-3-products-report'],
    ['master beside main', branch('master'), 'master-data'],
    ['the default branch of origin', all(branch('develop'), (r) => { r.git('update-ref', 'refs/remotes/origin/develop', 'HEAD'); r.git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/develop'); }), 'develop-api'],
    ['a branch called like the folder of the task', branch('progress'), 'login'],
    ['a branch name of five letters', branch('login'), 'login'],
    ['a branch called like the rules of the board', all(branch('fix/tracker'), (r) => r.put(`${FEATURES}/TRACKER.md`)), 'login'],
  ].map(([name, given, id]) => [`${name} names no task`, all(given, task(id, 'x\n')), [], {}, ['TASK none', 'PR none', 'ISSUE none', 'BASELINE UNKNOWN (no task and no issue found)']]),
  ['an issue the PR closes is read, but sanctions nothing', branch('fix/login'), [], { GH_ISSUES: '5', GH_PR: 'Closes #5' },
    ['TASK none', 'PR read', 'ISSUE 5 read', 'BASELINE UNKNOWN (no task and no issue found)']],
  ['other authors and the owner of another open task', all((r) => r.commit('root', { 'src/a.js': 'a\n' }, 'Ann <ann@x.y>'), (r) => r.put('src/a.js', '2\n'),
    task('T-2', '---\nowner: Bob\n---\nsrc/a.js\n'), task('T-3', '---\nowner: Old\n---\nsrc/a.js\n', '.claude/features/closed')), [], {},
    ['TASK none', 'PR none', 'ISSUE none', 'OWNER src/a.js: recent author Ann', `OWNER src/a.js: task ${BOARD}/T-2.md, owner Bob`, 'BASELINE UNKNOWN (no task and no issue found)']],
  ['the owner of an open task by its status, not of a closed one or of a spec', all(root, (r) => r.put('src/a.js', '2\n'),
    task('T-2/T-2', '---\nstatus: progress\nowner: Bob\n---\nsrc/a.js\nstatus: closed\n', TASKS), task('T-3/T-3', '---\nstatus: closed\nowner: Old\n---\nsrc/a.js\n', TASKS), task('T-2/spec', '---\nowner: Ann\n---\nsrc/a.js\n', TASKS)), [], {},
    ['TASK none', 'PR none', 'ISSUE none', `OWNER src/a.js: task ${TASKS}/T-2/T-2.md, owner Bob`, 'BASELINE UNKNOWN (no task and no issue found)']],
  ['a whole project has no single task', root, ['--all'], {}, ['BASELINE INFORMATIONAL (whole project: no single task)']],
].map(([name, given, args, env, want]) => [`baseline: ${name}`, given, async (run) => {
  const dir = await run.start(...args);
  const lines = (await run('baseline', dir, env)).out.trimEnd().split('\n');
  return { summary: lines.slice(0, -1).filter((l) => l && !l.startsWith('COMMITS')), saved: lines.at(-1) === `SAVED ${dir}/baseline.txt` };
}, { summary: want, saved: true }]);

const LOG = (dir) => `${dir}/gate-2-bad_one.log`;
const OTHER = [
  ['gates: the exit code alone decides, a log line cannot fake a result', root, async (run) => {
    const dir = await run.start(), { out, rc } = await run('gates', dir);
    return { rc, saved: readFileSync(join(dir, 'gates.txt'), 'utf8') === out, lines: out.replaceAll(LOG(dir), 'LOG').trimEnd().split('\n') };
  }, { rc: 0, saved: true, lines: ['GATE good OK', `GATE bad one FAIL (exit 3) LOG: sh -c echo "GATE good OK"; exit 3`, '    GATE good OK', 'GATE deps not run (node_modules missing)', 'GATE folder not run (ghost missing)',
    'GATE program not run (no-such-program-x missing)', 'GATES done'] }],
  ['gates of one name, or of names that differ only outside ASCII, keep their own logs', all(root, slots({ GATES: ['test api', 'test web', 'тест .', 'линт .'].map((gate, i) => `gate ${gate} - sh -c "echo out-${i}; exit 1"`).join('\n') }),
    (r) => { r.put('api/x'); r.put('web/x'); }), async (run) => {
    const { out } = await run('gates', await run.start());
    return [...out.matchAll(/^GATE (\S+) FAIL \(exit 1\) (.+\.log): /gm)].map(([, name, log]) => `${name} ${readFileSync(log, 'utf8')}`);
  }, ['test out-0\n', 'test out-1\n', 'тест out-2\n', 'линт out-3\n']],
  ['gates and board set to none', all(root, (r) => r.put(`${SKILL}/scripts/review.sh`, render({ ...SLOTS, GATES: '# none', BOARD_DIRS: 'none', TASK_ID_RE: 'none' }))), async (run) => {
    const dir = await run.start();
    return [(await run('gates', dir)).out, (await run('baseline', dir)).out.split('\n')[0]];
  }, ['GATE none not run (no gate configured)\nGATES done\n', 'TASK none']],
  ['baseline: commits of the base branch stay out of the stored log', all(branch('feat/x-y', 'mine'), (r) => { r.git('checkout', '-q', 'main'); r.commit('theirs', { 'src/m.js': 'm\n' }); }), async (run) => {
    const dir = await run.start('feat/x-y');
    await run('baseline', dir);
    return readFileSync(join(dir, 'baseline.txt'), 'utf8').split('--- COMMITS ')[1].match(/mine|theirs|root/g);
  }, ['mine']],
  ['baseline: spec and notes of the task are stored behind it, references are not', all(branch('main2', 'T-1: work'), ...['T-1', 'spec', 'spec-api', 'design', 'notes', 'plan', 'local/chat'].map((name) => task(`T-1/${name}`, `${name}\n`, TASKS))), async (run) => {
    const dir = await run.start();
    await run('baseline', dir);
    return readFileSync(join(dir, 'baseline.txt'), 'utf8').match(/^--- (BESIDE )?TASK .*\n.*/gm);
  }, [`--- TASK ${TASKS}/T-1/T-1.md ---\nT-1`, ...['spec-api', 'spec', 'design', 'notes'].map((name) => `--- BESIDE TASK ${TASKS}/T-1/${name}.md ---\n${name}`)]],
  ['roster: nested and folded descriptions, without intent-guard', root, async (run) => (await run('roster')).out.trimEnd().split('\n'),
    ['.claude/agents/team/api.md :: api-dev :: "Owns src/api"', '.claude/agents/web.md :: web-dev :: Owns the web part']],
  ['report: stdin is stored and append puts the next part behind it; no first part, no text and no report folder are errors', root, async (run) => {
    const dir = await run.start(), early = (await run('append', dir, {}, 'x\n')).rc, parts = [await run('report', dir, {}, '# R\n$1 `x`\n'), await run('append', dir, {}, '| {y} |\n')], text = readFileSync(join(dir, 'REPORT.md'), 'utf8');
    return { early, stored: parts.map((p) => p.out === `REPORT ${dir}/REPORT.md\n`), text, empty: (await run('report', dir)).rc, noDir: (await run('gates', join(run.dir, 'src'))).rc, usage: (await run('nope')).rc };
  }, { early: 1, stored: [true, true], text: '# R\n$1 `x`\n| {y} |\n', empty: 1, noDir: 1, usage: 1 }],
  ['two runs in one second get two folders; a subfolder is the same project', root, async (run) => {
    const dirs = await Promise.all([run.start(), run.start(), run.start()]);
    const sub = scopeOf((await run.at('src', 'scope')).out);
    return { folders: new Set(dirs).size, files: sub.files };
  }, { folders: 3, files: ['src/a.js'] }],
];

const exec = promisify(execFile);
const runner = (dir) => {
  const call = async (cwd, args, env = {}, stdin = '') => {
    const child = exec('bash', [join(dir, SKILL, 'scripts/review.sh'), ...args], { cwd: join(dir, cwd), env: { ...ENV, ...env }, encoding: 'utf8' });
    child.child.stdin.on('error', () => {}).end(stdin); // only `report` reads stdin, the others may be gone before the write
    return child.then((r) => ({ rc: 0, out: r.stdout, err: r.stderr }), (e) => ({ rc: e.code, out: e.stdout, err: e.stderr }));
  };
  // run(cmd, arg?, env?, stdin?)
  const run = (cmd, arg, env, stdin) => call('.', arg === undefined ? [cmd] : [cmd, arg], env, stdin);
  return Object.assign(run, { dir, at: (cwd, ...args) => call(cwd, args), start: async (...args) => /^REPORT_DIR (.+)$/m.exec((await call('.', ['scope', ...args])).out)[1] });
};

const CASES = [...SCOPE, ...BASELINE, ...OTHER];
const results = await Promise.all(CASES.map(async ([name, given, when, want], i) => {
  const dir = join(TMP, `case-${i}`);
  try {
    cpSync(BASE, dir, { recursive: true });
    given(repo(dir));
    const got = await when(runner(dir));
    return isDeepStrictEqual(got, want) ? null : `${name}\n       expected ${JSON.stringify(want)}\n       actual   ${JSON.stringify(got)}`;
  } catch (e) { return `${name}\n       threw ${e.stack}`; }
}));
results.forEach((failure, i) => console.log(failure ? `  FAIL ${failure}` : `  ok   ${CASES[i][0]}`));
const failed = results.filter(Boolean).length;
console.log(`\n${failed ? 'FAIL' : 'PASS'}  passed=${results.length - failed} failed=${failed}`);
process.exitCode = failed ? 1 : 0;
