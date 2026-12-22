// The script under "## Template" of bash-expert.md does what its header says.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const BASE = mkdtempSync(join(tmpdir(), 'bash-expert-tpl-'));
after(() => rmSync(BASE, { recursive: true, force: true }));

const USAGE = 'Usage: script.sh [--dry-run] <target>\n';
// arguments, exit code, stdout, stderr, leftover temp dirs
const ROWS = [
  [['--help'], 0, USAGE, '', []],
  [[], 2, '', USAGE, []],
  [['--dry-run'], 2, '', USAGE, []],
  [['--dry-run', 'x'], 0, 'would process: x\n', '', []],
  [['x'], 0, 'processed: x\n', '', []],
];

test('GIVEN the printed template WHEN run with each argument row THEN exit code, streams and temp cleanup match its header', () => {
  const agent = readFileSync(join(import.meta.dirname, '..', 'bash-expert.md'), 'utf8');
  const section = agent.split(/^(?=## )/m).find((part) => part.startsWith('## Template\n')) ?? '';
  const fences = [...section.matchAll(/^```bash\n([\s\S]*?)^```$/gm)].map((m) => m[1]);
  writeFileSync(join(BASE, 'script.sh'), fences[0] ?? '');
  // macOS mktemp ignores TMPDIR: a shim puts each temp dir into the row's folder.
  mkdirSync(join(BASE, 'bin'));
  writeFileSync(join(BASE, 'bin', 'mktemp'), '#!/bin/sh\nexec /usr/bin/mktemp -d "$ROW_TMP/t.XXXXXX"\n', { mode: 0o755 });
  const rows = ROWS.map(([args]) => {
    const tmp = mkdtempSync(join(BASE, 'tmp-'));
    const env = { PATH: `${join(BASE, 'bin')}:${process.env.PATH}`, ROW_TMP: tmp };
    const r = spawnSync('/bin/bash', [join(BASE, 'script.sh'), ...args], { encoding: 'utf8', env });
    return [args, r.status, r.stdout, r.stderr, readdirSync(tmp)];
  });
  assert.deepEqual({ fences: fences.length, rows }, { fences: 1, rows: ROWS }, 'template');
});
