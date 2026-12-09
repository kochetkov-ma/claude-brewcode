#!/usr/bin/env node
// bash-expert.md "## 6. Template" runs as its checklist promises under /bin/bash: --help, usage rc 2, --dry-run, temp dir removed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AGENT = readFileSync(join(fileURLToPath(import.meta.url), '..', '..', 'bash-expert.md'), 'utf8');
const SECTION = AGENT.slice(AGENT.indexOf('## 6. Template'), AGENT.indexOf('## 7.'));
const FENCES = [...SECTION.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]);
const BASE = mkdtempSync(join(tmpdir(), 'bash-expert-tpl-'));
const SCRIPT = join(BASE, 'script.sh');
writeFileSync(SCRIPT, FENCES[0] ?? '');
// macOS mktemp ignores TMPDIR: a PATH shim pins every `mktemp -d` into the row's own dir.
const SHIM = join(BASE, 'bin');
mkdirSync(SHIM);
writeFileSync(join(SHIM, 'mktemp'), '#!/bin/sh\nexec /usr/bin/mktemp -d "$ROW_TMP/t.XXXXXX"\n');
chmodSync(join(SHIM, 'mktemp'), 0o755);

const run = (args) => {
  const tmp = mkdtempSync(join(BASE, 'tmp-'));
  const env = { PATH: `${SHIM}:${process.env.PATH}`, ROW_TMP: tmp };
  const r = spawnSync('/bin/bash', [SCRIPT, ...args], { encoding: 'utf8', env });
  return { args, rc: r.status, out: r.stdout, err: r.stderr, leftovers: readdirSync(tmp).length };
};

const USAGE = 'Usage: script.sh [--dry-run] <target>\n';
const ROWS = [
  { args: ['--help'], rc: 0, out: USAGE, err: '', leftovers: 0 },
  { args: [], rc: 2, out: '', err: USAGE, leftovers: 0 },
  { args: ['--dry-run'], rc: 2, out: '', err: USAGE, leftovers: 0 },
  { args: ['--dry-run', 'x'], rc: 0, out: 'would process: x\n', err: '', leftovers: 0 },
  { args: ['x'], rc: 0, out: 'processed: x\n', err: '', leftovers: 0 },
];

try {
  // GIVEN the template fence WHEN syntax-checked and run per row under /bin/bash THEN rc, streams and temp cleanup match.
  const syntax = spawnSync('/bin/bash', ['-n', SCRIPT], { encoding: 'utf8' });
  assert.deepEqual(
    { fences: FENCES.length, syntax: [syntax.status, syntax.stderr], rows: ROWS.map((row) => run(row.args)) },
    { fences: 1, syntax: [0, ''], rows: ROWS },
    'bash-expert template: one fence, bash -n clean, documented exit codes 0/2, --dry-run writes nothing, trap removes its temp dir',
  );
} finally {
  rmSync(BASE, { recursive: true, force: true });
}
console.log('suite-bash-expert-template: PASS');
