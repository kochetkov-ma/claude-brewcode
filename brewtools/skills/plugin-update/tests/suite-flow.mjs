#!/usr/bin/env node
// Release-note slices of update.mjs, and the lint of the real RELEASE-NOTES.md they are cut from.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { cmp, parseNotes, releaseNotes } from '../scripts/update.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const NOTES = `# Release Notes

## v6.10.0 (2026-12-01)

**What changed for you**

❗ **Newest requirement:** needs 2.1.340.

- n1
- n2
  - n2 detail
- n3
- n4
- n5
- n6
- Run the migration.

**Removed**

- The oldplug plugin.

**Migration:**

- Run the migration.

### brewcode

- technical, never shown

---

## v6.9.6 (2026-11-01)

**What changed for you**

❗ **Update Claude Code first:** needs 2.1.301.

- m1
- m2

## v6.9.0 (2026-10-01)

**What changed for you**

- excluded lower bound
`;

test('GIVEN release notes WHEN a version range is sliced THEN bullets, caps, migration, removed and gaps are exact', () => {
  const none = { requirement: null, migration: [], removed: [], versions: [], hidden: 0, missing: false };
  const top = { requirement: '**Newest requirement:** needs 2.1.340.', migration: [{ version: '6.10.0', text: 'Run the migration.' }],
    removed: [{ version: '6.10.0', text: 'The oldplug plugin.' }], hidden: 1, missing: false };
  const n5 = { version: '6.10.0', bullets: ['n1', 'n2 - n2 detail', 'n3', 'n4', 'n5'] };
  const old = { version: '6.9.6', bullets: ['m1', 'm2'] };
  const rows = [
    ['two versions, newest first', [NOTES, '6.9.0', '6.10.0'], { ...top, versions: [n5, old] }],
    ['the lower bound is excluded', [NOTES, '6.9.6', '6.10.0'], { ...top, versions: [n5] }],
    ['notes older than the target', [NOTES, '6.9.0', '6.11.0'], { ...top, versions: [n5, old], missing: true }],
    ['CRLF and both caps', [NOTES.replace(/\n/g, '\r\n'), '6.9.0', '6.10.0', { perVersion: 3, total: 4 }],
      { ...top, versions: [{ version: '6.10.0', bullets: ['n1', 'n2 - n2 detail', 'n3'] }, { version: '6.9.6', bullets: ['m1'] }], hidden: 4 }],
    ['no notes file', [null, '6.9.0', '6.10.0'], { ...none, missing: true }],
    ['same version', [NOTES, '6.10.0', '6.10.0'], none],
    ['unknown version', [NOTES, 'unknown', '6.10.0'], none],
  ];
  assert.deepEqual(rows.map(([name, args]) => [name, releaseNotes(...args)]), rows.map(([name, , want]) => [name, want]),
    'a sub-bullet joins its bullet; a migration bullet shows once; only the newest requirement is kept; technical sections never appear');
});

test('GIVEN the real RELEASE-NOTES.md WHEN linting every version from 6.7.0 up THEN each has a 2-5 bullet block and exact labels', () => {
  const text = readFileSync(join(REPO, 'RELEASE-NOTES.md'), 'utf8');
  const recent = text.split(/^## v6\.6\.\d+/m)[0];
  const all = parseNotes(text).filter(s => cmp(s.version, '6.7.0') !== -1);
  const pinned = ['6.9.6', '6.9.5', '6.8.0', '6.7.0'];
  assert.deepEqual({
    violations: all.filter(v => v.fallback || ![2, 3, 4, 5].includes(v.bullets.length)).map(v => v.version),
    counts: Object.fromEntries(all.filter(v => pinned.includes(v.version)).map(v => [v.version, [v.bullets.length, v.migration.length]])),
    labels: recent.split('\n').filter(l => /^\*\*(Removed|Migration)/i.test(l.trim()) && !['**Removed**', '**Migration:**'].includes(l.trim())),
  }, { violations: [], counts: { '6.9.6': [5, 0], '6.9.5': [4, 0], '6.8.0': [4, 5], '6.7.0': [5, 0] }, labels: [] },
  'every release from 6.7.0 needs a What-changed block of 2-5 bullets and the exact Removed/Migration labels the slicer reads');
});
