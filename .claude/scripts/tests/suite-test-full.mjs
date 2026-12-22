#!/usr/bin/env node
// test-full.sh list: which commands a full run starts, on a small repo and on this one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
        'a/tests/run.sh': 'bash a/tests/run.sh', 'a/tests/suite-x.mjs': null, 'a/tests/y.test.mjs': null, // the runner beside them runs these two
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

console.log('suite-test-full: all assertions passed');
