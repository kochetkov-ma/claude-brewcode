import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('../scripts/convention.sh', import.meta.url));
const run = (cwd, ...args) => spawnSync('sh', [script, ...args], { cwd, encoding: 'utf8' });
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (cwd, env, ...args) => spawnSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8', env: { ...GIT_ENV, ...env } });

function project(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'convention-scripts-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  return root;
}

const DETECT = {
  'js root + two js modules (yasna-bot shape)': [{ 'package.json': '{}', 'frontend/package.json': '{}', 'mobile/package.json': '{}' },
    { stacks: ['javascript'], primary: 'javascript', build_file: 'package.json', modules: ['frontend', 'mobile'] }],
  'java root + java module': [{ 'pom.xml': '<project/>', 'api/pom.xml': '<project/>' },
    { stacks: ['java'], primary: 'java', build_file: 'pom.xml', modules: ['api'] }],
  'no build file': [{ 'notes.txt': 'x' }, { stacks: [], primary: '', build_file: '', modules: [] }],
};

test('detect-stack exits 0 with JSON for duplicate stacks and empty repos', (t) => {
  // GIVEN repos whose modules repeat the root stack, and one with no build file.
  const actual = Object.fromEntries(Object.entries(DETECT).map(([name, [files]]) => {
    // WHEN detect-stack runs under set -eu.
    const r = run(project(t, files), 'detect-stack');
    return [name, [r.status, r.status === 0 ? JSON.parse(r.stdout) : r.stderr]];
  }));
  // THEN a repeated add_stack never kills the script.
  assert.deepEqual(actual, Object.fromEntries(Object.entries(DETECT).map(([name, [, want]]) => [name, [0, want]])), 'detect-stack rc 0 + exact stack JSON');
});

const summary = (r) => {
  assert.equal(r.status, 0, `layers rc 0: ${r.stderr}`);
  const out = JSON.parse(r.stdout);
  return {
    active: out.agents.map((a) => [a.agent, a.layers, a.files, a.changed]),
    skipped: Object.fromEntries(out.skipped.map((s) => [s.agent, s.reason])),
    lists: out.agents.map((a) => readFileSync(a.list, 'utf8').trim().split('\n').length),
  };
};

const LAYERS = {
  'unknown stack: only layers with files spawn': [{ 'src/service/user_service.rb': 'x', 'test/user_test.rb': 'x', 'README.md': 'x' }, [], {
    active: [[4, ['L6'], 1, 0], [10, ['T5'], 1, 0]],
    skipped: { 1: 'no-files', 2: 'no-files', 3: 'no-files', 5: 'no-files', 6: 'no-files', 7: 'no-files', 8: 'no-files', 9: 'no-files' },
    lists: [1, 1],
  }],
  'javascript: file matches decide, clients and migrations included': [{ 'package.json': '{}', 'src/utils/a.js': 'x', 'src/routes/b.js': 'x', 'migrations/001.sql': 'x', 'src/client/api.js': 'x' }, [], {
    active: [[1, ['L1', 'L2'], 1, 0], [2, ['L4'], 1, 0], [3, ['L5'], 1, 0], [5, ['L7'], 1, 0], [8, ['L12'], 1, 0]],
    skipped: { 4: 'no-files', 6: 'no-files', 7: 'no-files', 9: 'no-files', 10: 'no-files' },
    lists: [1, 1, 1, 1, 1],
  }],
  'python + js: python migrations reach agent 8': [{ 'package.json': '{}', 'pyproject.toml': 'x', 'app/migrations/0001.py': 'x' }, [], {
    active: [[1, ['L1', 'L2'], 2, 0], [8, ['L12'], 1, 0]],
    skipped: { 2: 'no-files', 3: 'no-files', 4: 'no-files', 5: 'no-files', 6: 'no-files', 7: 'no-files', 9: 'no-files', 10: 'no-files' },
    lists: [2, 1],
  }],
  'paths mode scans only the given paths': [{ 'src/utils/a.js': 'x', 'lib/service/s.js': 'x' }, ['--paths', 'lib'], {
    active: [[4, ['L6'], 1, 0]],
    skipped: { 1: 'no-files', 2: 'no-files', 3: 'no-files', 5: 'no-files', 6: 'no-files', 7: 'no-files', 8: 'no-files', 9: 'no-files', 10: 'no-files' },
    lists: [1],
  }],
};

test('layers builds one manifest: file matches decide, empty layers skipped, paths scoped', (t) => {
  // GIVEN repos with an unknown stack, known stacks and a paths-scoped run.
  const actual = Object.fromEntries(Object.entries(LAYERS).map(([name, [files, args]]) => [name, summary(run(project(t, files), 'layers', ...args))]));
  // THEN only agents whose active layers hold files are listed, each with its file list.
  assert.deepEqual(actual, Object.fromEntries(Object.entries(LAYERS).map(([name, [, , want]]) => [name, want])), 'per-agent manifest');
});

test('layers --since keeps only agents whose files changed after the docs date', (t) => {
  // GIVEN a git repo: a service committed in 2020, a util committed now.
  const root = project(t, { 'src/service/s.rb': 'x' });
  const old = { GIT_AUTHOR_DATE: '2020-01-01T00:00:00', GIT_COMMITTER_DATE: '2020-01-01T00:00:00' };
  const steps = [git(root, {}, 'init', '-q'), git(root, {}, 'add', '-A'), git(root, old, 'commit', '-q', '-m', 'old')];
  mkdirSync(join(root, 'src/utils'), { recursive: true });
  writeFileSync(join(root, 'src/utils/u.rb'), 'x');
  steps.push(git(root, {}, 'add', '-A'), git(root, {}, 'commit', '-q', '-m', 'new'));
  assert.deepEqual(steps.map((s) => s.status), [0, 0, 0, 0, 0], 'fixture commits');
  // WHEN layers runs with the docs' last_updated date.
  const result = summary(run(root, 'layers', '--since', '2021-01-01'));
  // THEN the unchanged service layer is skipped, the changed util layer stays.
  assert.deepEqual([result.active, result.skipped[4]], [[[2, ['L4'], 1, 1]], 'unchanged'], 'incremental upgrade re-runs changed layers only');
});

const DOCS = ['reference-patterns', 'testing-conventions', 'project-architecture'];
const stamped = (cv) => `---\ndoc_type: llm\nversion: "1.0.0"\ncontent_version: "${cv}"\ngenerated_by: "brewcode:convention-setup"\nlast_updated: "2020-01-01"\n---\n# Doc\nversion: "body stays"\n`;

test('restamp refreshes stamps only when installed content_version is within current..plugin', (t) => {
  // GIVEN the shipped content_version and plugin version.
  const meta = JSON.parse(run(project(t, {}), 'setup').stdout);
  const cases = { 'equal content version': meta.content_version, 'newer than content version (6.5.6 case)': meta.version, 'older than content version': '0.0.1' };
  const actual = Object.fromEntries(Object.entries(cases).map(([name, cv]) => {
    const files = Object.fromEntries(DOCS.map((d) => [`.claude/convention/${d}.md`, stamped(cv)]));
    files['.claude/rules/convention.md'] = stamped(cv);
    const root = project(t, files);
    // WHEN restamp runs.
    const r = run(root, 'restamp');
    const heads = Object.keys(files).map((f) => readFileSync(join(root, f), 'utf8'));
    return [name, [r.status, [...new Set(heads)].length, heads[0].includes(`content_version: "${meta.content_version}"\n`), heads[0].includes('version: "body stays"')]];
  }));
  // THEN in-range stamps move to current, out-of-range ones exit 3 untouched; body never edited.
  assert.deepEqual(actual, {
    'equal content version': [0, 1, true, true],
    'newer than content version (6.5.6 case)': [0, 1, true, true],
    'older than content version': [3, 1, false, true],
  }, 'restamp = stamp-only refresh, refuses a content upgrade');
});

// [seed files, symlinks {link: target}, dest (ROOT -> realpath of the project), stdin, expected]
const PUT = {
  'new rule file': [{}, {}, '.claude/rules/java-avoid.md', 'row\n', { status: 0, out: 'PUT .claude/rules/java-avoid.md 4 bytes', body: 'row\n' }],
  'overwrite convention doc': [{ '.claude/convention/reference-patterns.md': 'old\n' }, {}, '.claude/convention/reference-patterns.md', 'new doc\n',
    { status: 0, out: 'PUT .claude/convention/reference-patterns.md 8 bytes', body: 'new doc\n' }],
  'absolute path under the root, nested report': [{}, {}, 'ROOT/.claude/reports/20261209-000000_rules-organizer/report.md', 'cp\n',
    { status: 0, out: 'PUT .claude/reports/20261209-000000_rules-organizer/report.md 3 bytes', body: 'cp\n' }],
  'unowned .claude path': [{}, {}, '.claude/settings.json', '{}\n', { status: 2, out: '', body: 'ABSENT' }],
  'dot-dot escape': [{}, {}, '.claude/rules/../../x.md', 'x\n', { status: 2, out: '', body: 'ABSENT' }],
  'empty input keeps the file': [{ '.claude/rules/avoid.md': 'keep\n' }, {}, '.claude/rules/avoid.md', '', { status: 2, out: '', body: 'keep\n' }],
  'symlinked rules dir': [{ 'elsewhere/.keep': '' }, { '.claude/rules': 'elsewhere' }, '.claude/rules/x.md', 'x\n', { status: 2, out: '', body: 'ABSENT' }],
};

test('put writes only owned .claude/ paths from stdin, refusing escapes, symlinks and empty input', (t) => {
  for (const [name, [files, links, dest, input, want]] of Object.entries(PUT)) {
    // GIVEN a project with the row's files and links.
    const root = realpathSync(project(t, { ...files, '.claude/.keep': '' }));
    for (const [link, target] of Object.entries(links)) symlinkSync(join(root, target), join(root, link));
    const arg = dest.replace('ROOT', root);
    // WHEN put receives the row's stdin.
    const r = spawnSync('sh', [script, 'put', arg], { cwd: root, encoding: 'utf8', input });
    const file = join(root, dest.replace('ROOT/', ''));
    // THEN status, output and the resulting bytes match exactly.
    assert.deepEqual({ status: r.status, out: r.stdout.trim(), body: existsSync(file) ? readFileSync(file, 'utf8') : 'ABSENT' },
      want, `${name}: ${r.stderr}`);
  }
});

test('since reads the oldest docs date that restamp then moves to today', (t) => {
  // GIVEN current docs last updated 2020-01-01, one doc 2019-06-30.
  const meta = JSON.parse(run(project(t, {}), 'setup').stdout);
  const files = Object.fromEntries([...DOCS.map((d) => `.claude/convention/${d}.md`), '.claude/rules/convention.md'].map((f) => [f, stamped(meta.content_version)]));
  files['.claude/convention/testing-conventions.md'] = files['.claude/convention/testing-conventions.md'].replace('2020-01-01', '2019-06-30');
  const root = project(t, files);
  // WHEN since runs before and after restamp.
  const before = run(root, 'since');
  const restamp = run(root, 'restamp');
  const after = run(root, 'since');
  // THEN since gives the pre-restamp date first, today after.
  const today = new Date().toLocaleDateString('sv');
  assert.deepEqual([before.status, before.stdout, restamp.status, after.stdout], [0, 'SINCE 2019-06-30\n', 0, `SINCE ${today}\n`], `since/restamp: ${before.stderr}${restamp.stderr}`);
});

test('restamp fails when a stamp cannot be written', (t) => {
  // GIVEN current docs in a read-only .claude/convention directory.
  const meta = JSON.parse(run(project(t, {}), 'setup').stdout);
  const root = project(t, Object.fromEntries([...DOCS.map((d) => `.claude/convention/${d}.md`), '.claude/rules/convention.md'].map((f) => [f, stamped(meta.content_version)])));
  chmodSync(join(root, '.claude/convention'), 0o555);
  // WHEN restamp runs.
  const r = run(root, 'restamp');
  chmodSync(join(root, '.claude/convention'), 0o755);
  // THEN it exits 1 and prints no status JSON.
  assert.deepEqual([r.status, r.stdout], [1, ''], `restamp must surface a failed stamp: ${r.stderr}`);
});
