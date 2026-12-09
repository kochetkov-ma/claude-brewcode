#!/usr/bin/env node
// Update step: project/local rows run from projectPath (SKILL and update-commands.md); orphans run nothing.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = readFileSync(join(ROOT, 'SKILL.md'), 'utf8');
const STEP3 = SKILL.slice(SKILL.indexOf('## Step 3'), SKILL.indexOf('## Step 4'));
const COMMANDS = readFileSync(join(ROOT, 'references', 'update-commands.md'), 'utf8');
const ID = 'brewcode@claude-brewcode';
const STUB = `#!/usr/bin/env node
const fs = require('fs');
fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ cwd: fs.realpathSync(process.cwd()), args: process.argv.slice(2) }) + '\\n');
`;

const base = realpathSync(mkdtempSync(join(tmpdir(), 'plugin-update-phase4-')));
process.on('exit', () => rmSync(base, { recursive: true, force: true }));
const [project, session, bin] = ['proj', 'session', 'bin'].map(d => join(base, d));
for (const d of [project, session, bin]) mkdirSync(d);
writeFileSync(join(bin, 'claude'), STUB);
chmodSync(join(bin, 'claude'), 0o755);

function runLine(text, n) {
  const log = join(base, `stub-${n}.log`), script = join(base, `fence-${n}.sh`);
  writeFileSync(script, text.replaceAll('<id>', ID).replaceAll('<scope>', 'project').replaceAll('<projectPath>', project));
  spawnSync('/bin/bash', [script], { cwd: session, encoding: 'utf8', env: { PATH: `${bin}:${process.env.PATH}`, STUB_LOG: log } });
  return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [];
}

// GIVEN the SKILL project fence and the reference chain line WHEN run from the session cwd THEN claude runs in projectPath; orphans run nothing.
const call = [{ cwd: project, args: ['plugin', 'update', ID, '--scope', 'project'] }];
assert.deepEqual({
  skill: [...STEP3.matchAll(/```bash\n([\s\S]*?)```/g)].map(m => m[1]).filter(f => f.includes('"<projectPath>"')).map(runLine),
  reference: COMMANDS.split('\n').filter(l => l.startsWith('(cd "<projectPath>"')).map((l, n) => runLine(l, `ref-${n}`)),
  orphan: STEP3.split('\n').filter(l => l.startsWith('`orphan: true`')),
}, {
  skill: [call],
  reference: [call],
  orphan: ['`orphan: true` (the `projectPath` directory is gone): run nothing for that row. Always pass the row\'s `--scope`.'],
}, 'project/local updates never run from the session cwd; an orphan row runs no command');
console.log('suite-phase4: PASS');
