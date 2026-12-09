#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const STATUS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MD = readFileSync(join(STATUS_DIR, 'references/update-flow.md'), 'utf8');

test('GIVEN the §4 RESULT grammar WHEN matching setup result lines THEN the four outcomes with scope/team parse and the pre-fix forms do not', () => {
  const re = new RegExp(MD.slice(MD.indexOf('## 4. Plans and the RESULT grammar')).match(/```text\n(\^RESULT .*)\n```/)[1]);
  const lines = ['RESULT ok brewtools:agent-deadline-setup scope=global cv=6.5.0->6.9.0 pending=0 note="thresholds kept"',
    'RESULT partial brewtools:task-board-setup cv=6.5.6->6.5.6 pending=2 note="2 PATCH rows declined"',
    'RESULT skipped brewcode:teams-setup team=payments cv=?->? pending=0 note="not-upgrade"',
    'RESULT failed brewdoc:memory-sync-setup cv=6.6.0->? pending=1 note="validate failed"',
    'RESULT skipped not-upgrade', 'RESULT skipped <reason>', 'RESULT ok brewcode:semble-setup scope=team cv=1.0.0->1.0.1 pending=0 note="x"',
    'RESULT done brewcode:x cv=?->? pending=0 note="x"', 'RESULT ok brewcode:x cv=1.0.0->1.0.1 pending=0 note="x" trailing'];
  assert.deepEqual(lines.map(l => re.test(l)), [true, true, true, true, false, false, false, false, false],
    'the runner parses exactly one grammar; the spec 7.1 forms without <id> are rejected');
});

test('GIVEN the trimmed update-flow.md WHEN its level-2 headings are listed THEN only the §4 and §6 anchors remain, in order', () => {
  assert.deepEqual(MD.split('\n').filter(l => l.startsWith('## ')), ['## 4. Plans and the RESULT grammar', '## 6. Unattended block'],
    'the plugin-update sections live in brewtools now; §4 and §6 stay byte-exact for the lockstep tests');
});

test('GIVEN §4 WHEN reading the plan row fields THEN they equal upgrade-plan.mjs header fields, drift included', () => {
  const doc = MD.match(/plan row: `\{([^}]*)\}`/)?.[1].split(', ');
  const script = readFileSync(join(STATUS_DIR, 'scripts/upgrade-plan.mjs'), 'utf8').match(/stdin JSON \[\{([^}]*)\}\]/)?.[1].split(', ');
  assert.deepEqual(doc, script, 'rv9 F9: §4 omitted drift, which Phase 3b sends on drifted disabled rows');
});
