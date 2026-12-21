#!/usr/bin/env node
// run-parallel.sh: exit code and result table, a freed slot is refilled while an older job still runs, a killed job counts as failed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = process.env.RUN_PARALLEL ?? join(dirname(fileURLToPath(import.meta.url)), '../../../.github/scripts/run-parallel.sh');
// `first` ends only after `last` has run: with two slots that needs the second slot to be refilled while `first` runs.
const JOBS = {
  first: 'i=0; until [ -e done ]; do i=$((i + 1)); [ "$i" -lt 150 ] || exit 9; sleep 0.2; done',
  last: ': > done',
  killed: 'kill -9 "$PPID"',
};
const CASES = [
  ['five jobs on two slots, the first waits for the last', 'sh first\ntrue\ntrue\ntrue\nsh last\n', 0, ['0 sh first', '0 true', '0 true', '0 true', '0 sh last']],
  ['a failing job, a comment and no final newline', 'true\n# note\n\nfalse\nX=1 true', 1, ['0 true', '1 false', '0 X=1 true']],
  ['a job that kills its own shell', 'true\nsh killed\n', 1, ['0 true', '1 sh killed']],
  ['no command', '# note\n', 1, []],
];

for (const [name, input, rc, table] of CASES) {
  const cwd = mkdtempSync(join(tmpdir(), 'run-parallel-'));
  try {
    for (const [file, text] of Object.entries(JOBS)) writeFileSync(join(cwd, file), text);
    const run = spawnSync('bash', [SCRIPT], { cwd, input, encoding: 'utf8', env: { ...process.env, JOBS: '2' } });
    assert.deepEqual({ rc: run.status, table: [...run.stdout.matchAll(/^ *\d+s rc=(\d+)  (.*)$/gm)].map((m) => `${m[1]} ${m[2]}`) }, { rc, table },
      `GIVEN ${name} WHEN run-parallel.sh runs THEN rc and result table are exact\n${run.stdout}${run.stderr}`);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
console.log(`suite-run-parallel: ${CASES.length} cases passed`);
