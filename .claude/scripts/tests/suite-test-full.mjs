#!/usr/bin/env node
// test-full.sh: which commands a full run starts, on a small repo and on this one; what its last line certifies.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SCRIPT = '.claude/scripts/test-full.sh';
const root = mkdtempSync(join(tmpdir(), 'test-full-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));
const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const run = (cwd, cmd, ...args) => { const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8' }); return { rc: r.status, lines: r.stdout.split('\n').filter(Boolean) }; };

// GIVEN tracked, new, deleted and foreign test files WHEN the list is printed THEN each suite on disk stands there once, after the gates
{
    const repo = join(root, 'repo');
    const suites = {
        'a/tests/run.sh': 'bash a/tests/run.sh', 'a/tests/suite-x.mjs': null, 'a/tests/y.test.mjs': 'node a/tests/y.test.mjs', // a runner runs the suite-*.mjs beside it
        'b/lone.test.mjs': 'node b/lone.test.mjs', 'b/tests/suite-z.mjs': 'node b/tests/suite-z.mjs', '.codex/tests/p.test.py': 'python3 -B .codex/tests/p.test.py',
        'a/tests/fixtures/tests/run.sh': null, 'web/w.test.mjs': null, '.github/scripts/tests/g.test.mjs': null, 'gone/tests/run.sh': null, 'new/tests/run.sh': 'bash new/tests/run.sh',
    };
    const put = file => { mkdirSync(dirname(join(repo, file)), { recursive: true }); writeFileSync(join(repo, file), ''); };
    for (const file of Object.keys(suites)) if (!file.startsWith('new/')) put(file);
    mkdirSync(join(repo, 'brewmod-m'));
    mkdirSync(join(repo, '.claude/scripts'), { recursive: true });
    cpSync(join(REPO, SCRIPT), join(repo, SCRIPT));
    run(repo, 'git', 'init', '-q');
    run(repo, 'git', 'add', '-A');
    put('new/tests/run.sh');
    rmSync(join(repo, 'gone'), { recursive: true });
    const { rc, lines } = run(repo, 'bash', SCRIPT, 'list');
    rmSync(join(repo, '.git'), { recursive: true });
    const gates = lines.findIndex(line => line.startsWith('claude plugin test'));
    assert.deepEqual({ rc, found: lines.slice(gates).sort(), noGit: run(repo, 'bash', SCRIPT, 'list').rc },
        { rc: 0, found: ['claude plugin test ./brewmod-m/', ...Object.values(suites).filter(Boolean)].sort(), noGit: 1 }, 'a suite is found by its file name; no Git answer is a failure, not an empty list');
}

// GIVEN this repo WHEN the list is printed THEN no line repeats and every path it names exists
{
    const { rc, lines } = run(REPO, 'bash', SCRIPT, 'list');
    const paths = lines.flatMap(line => line.split(' ').filter(word => word.includes('/')));
    assert.deepEqual({ rc, repeated: lines.filter((line, i) => lines.indexOf(line) !== i), gone: paths.filter(path => !existsSync(join(REPO, path))) }, { rc: 0, repeated: [], gone: [] },
        'a gate typed by hand must still exist');
}

// GIVEN a small repo with stub tools WHEN one suite passes, fails, leaves a file or commits THEN the last line is GREEN and clean only for the tree it names
{
    const repo = join(root, 'footer');
    const put = (file, text = '', mode = 0o644) => { mkdirSync(dirname(join(repo, file)), { recursive: true }); writeFileSync(join(repo, file), text, { mode }); };
    const copy = file => { mkdirSync(dirname(join(repo, file)), { recursive: true }); cpSync(join(REPO, file), join(repo, file)); };
    const git = (...args) => { const r = run(repo, 'git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args); assert.equal(r.rc, 0, `git ${args[0]}`); return r.lines[0]; };
    [SCRIPT, '.claude/scripts/requirements-test.txt', '.github/scripts/run-parallel.sh', '.github/workflows/validate.yml'].forEach(copy);
    ['.claude/scripts/check-skill-fences.sh', '.github/scripts/validate-release.sh', 'brewmod-placeholders/tests/check-defaults.mjs', 'brewmod-placeholders/tests/inject-parity.mjs', 'web/docs/scripts/check-csp.mjs', 'web/docs/scripts/x.test.mjs'].forEach(file => put(file));
    ['claude', 'jq', 'npm', 'shellcheck', 'zip', 'zsh'].forEach(tool => put(`bin/${tool}`, '#!/bin/sh\n', 0o755));
    git('init', '-q');
    const venv = `cache/claude-brewcode/test-venv-${git('hash-object', '.claude/scripts/requirements-test.txt').slice(0, 12)}`; // a ready venv: no network
    put(`${venv}/.ok`);
    put(`${venv}/bin/python`, '#!/bin/sh\n', 0o755);
    put('.gitignore', 'cache/\n.claude/reports/\n');
    put('.claude/reports/old/tests/run.sh'); // never collected, so it must not read as dirty
    const suites = {
        passes: '', fails: 'process.exit(1);',
        commits: "import { execFileSync } from 'node:child_process';\nexecFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'peer']);\n",
        'leaves a file': "import { writeFileSync } from 'node:fs';\nwriteFileSync('left.txt', '');\n",
    };
    const seen = {};
    for (const [name, body] of Object.entries(suites)) {
        put('a/b.test.mjs', body);
        git('add', '-A');
        git('commit', '-q', '--allow-empty', '-m', name);
        const sha = git('rev-parse', 'HEAD');
        const r = spawnSync('bash', [SCRIPT], { cwd: repo, encoding: 'utf8', env: { ...env, PATH: `${repo}/bin:${env.PATH}`, XDG_CACHE_HOME: join(repo, 'cache') } });
        seen[name] = [r.status, r.stdout.trimEnd().split('\n').at(-1).replace(sha, '<sha>').replace(/ \d+s$/, '')];
    }
    assert.deepEqual(seen, {
        passes: [0, 'FULL SUITE GREEN sha=<sha> dirty=no'], fails: [1, 'FULL SUITE RED sha=<sha> dirty=no'],
        commits: [0, 'FULL SUITE GREEN sha=<sha> dirty=yes'], 'leaves a file': [0, 'FULL SUITE GREEN sha=<sha> dirty=yes'],
    }, 'the PR quotes this line as its merge gate: a commit or an edit during the run must show in it');
}

// GIVEN a stub docker that prints recorded logs WHEN `security` runs THEN only a full read without findings passes, whatever the tool returns
{
    const repo = join(root, 'security');
    for (const dir of ['bin', '.claude/scripts']) mkdirSync(join(repo, dir), { recursive: true });
    cpSync(join(REPO, SCRIPT), join(repo, SCRIPT));
    writeFileSync(join(repo, 'bin/docker'), '#!/bin/sh\ncase "$*" in *--entrypoint*) exit "$SEES_RC" ;; *gitleaks*) cat gitleaks.log >&2; exit "$GITLEAKS_RC" ;; *semgrep*) cat semgrep.log >&2 ;; esac\n', { mode: 0o755 });
    assert.equal(run(repo, 'git', 'init', '-q').rc, 0, 'git init');
    const line = (color, level, text) => `\x1b[90m2:42PM\x1b[0m \x1b[${color}m${level}\x1b[0m ${text}\n`;
    const info = text => line(32, 'INF', `\x1b[1m${text}\x1b[0m`);
    const gitError = line(31, 'ERR', '\x1b[1m[git] error: unable to open loose object e443552: Permission denied\x1b[0m') + line(31, 'ERR', '\x1b[36merror=\x1b[0m\x1b[31m\x1b[1m"stderr is not empty"\x1b[0m\x1b[0m');
    const [broken, none] = ['gitleaks or git reported an error, so the history was not read in full', 'gitleaks scanned no commits'];
    const [scanned, empty] = ['Ran 121 rules on 693 files: 0 findings.\n', 'Ran 121 rules on 0 files: 0 findings.\n'];
    const cases = {
        healthy: [0, info('Unknown SCM platform. Use --platform to include links in findings.') + info('863 commits scanned.') + info('no leaks found'), [0, '']],
        'broken read': [0, gitError + info('1 commits scanned.') + info('no leaks found'), [1, broken]],
        'nothing read': [0, info('0 commits scanned.') + info('no leaks found'), [1, none]],
        'leak found': [2, info('863 commits scanned.') + line(33, 'WRN', '\x1b[1mleaks found: 1\x1b[0m'), [1, '']],
        'no targets': [0, info('863 commits scanned.'), [1, 'semgrep scanned no files'], empty],
        'unshared folder': [0, info('863 commits scanned.'), [1, `Docker cannot read ${realpathSync(repo)} or ${realpathSync(repo)}/.git: run from a checkout in a folder its VM shares (Colima: $HOME)`], scanned, 1],
    };
    const seen = {};
    for (const [name, [rc, log, , semgrep = scanned, sees = 0]] of Object.entries(cases)) {
        writeFileSync(join(repo, 'gitleaks.log'), log);
        writeFileSync(join(repo, 'semgrep.log'), semgrep);
        const r = spawnSync('bash', [SCRIPT, 'security'], { cwd: repo, encoding: 'utf8', env: { ...env, PATH: `${repo}/bin:${env.PATH}`, GITLEAKS_RC: String(rc), SEES_RC: String(sees) } });
        seen[name] = [r.status, r.stderr.trimEnd()];
    }
    assert.deepEqual(seen, Object.fromEntries(Object.entries(cases).map(([name, [, , want]]) => [name, want])), 'a scan that broke must never read as a clean one');
}

console.log('suite-test-full: all assertions passed');
