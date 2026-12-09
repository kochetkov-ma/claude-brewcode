#!/usr/bin/env node
// update-flow.mjs facts against a fixture marketplace clone: plan, report, release-note slices, real-notes lint.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { cmp, loadData, parseNotes, releaseNotes } from '../scripts/update-flow.mjs';

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(SKILL_DIR, 'scripts', 'update-flow.mjs');
const REPO = join(SKILL_DIR, '..', '..', '..');
const ID = n => `${n}@claude-brewcode`;
const NOTES_URL = 'https://github.com/kochetkov-ma/claude-brewcode/blob/main/RELEASE-NOTES.md';
const NOTES = `# Release Notes

## v6.10.0 (2026-12-01)

**What changed for you**

❗ **Newest requirement:** needs 2.1.340.

- n1
- n2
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
  - m1 detail
- m2

## v6.9.0 (2026-10-01)

**What changed for you**

- excluded lower bound
`;

function put(file, body) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body));
}

// Clone at 6.10.0: plugin.json beats the catalog version; newplug has a git source; delta has no version at all.
function fixture(t, { catalog = true } = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'plugin-update-flow-')));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const fx = { base, market: join(base, 'market'), proj: join(base, 'proj'), other: join(base, 'other'), gone: join(base, 'gone'), dir: join(base, 'run') };
  if (catalog) {
    put(join(fx.market, '.claude-plugin', 'marketplace.json'), { name: 'claude-brewcode', plugins: [
      { name: 'brewcode', source: './brewcode', version: '1.0.0', description: 'authoring' },
      { name: 'gamma', source: './gamma', version: '6.10.0', description: 'gamma tools' },
      { name: 'brewtools', source: './brewtools', version: '6.10.0', description: 'utilities' },
      { name: 'newplug', source: { source: 'github', repo: 'x/y' }, version: '6.10.0', description: 'brand new' },
      { name: 'delta', source: './delta', description: 'no version' },
    ] });
  }
  for (const n of ['brewcode', 'gamma', 'brewtools']) put(join(fx.market, n, '.claude-plugin', 'plugin.json'), { name: n, version: '6.10.0' });
  put(join(fx.market, 'RELEASE-NOTES.md'), NOTES);
  put(join(base, 'profile', 'plugins', 'known_marketplaces.json'), { 'claude-brewcode': { installLocation: fx.market, autoUpdate: false } });
  for (const d of [join(fx.proj, '.claude'), fx.other, fx.dir]) mkdirSync(d, { recursive: true });
  put(join(fx.dir, 'before.json'), [
    { id: ID('brewcode'), version: '6.10.0', scope: 'user' },
    { id: ID('brewcode'), version: '6.9.0', scope: 'project', projectPath: fx.proj },
    { id: ID('brewcode'), version: '6.10.0', scope: 'project', projectPath: fx.other },
    { id: ID('brewcode'), version: '6.9.0', scope: 'local', projectPath: fx.gone },
    { id: ID('gamma'), version: '6.9.0', scope: 'user' },
    { id: ID('brewtools'), version: '6.9.6', scope: 'user' },
    { id: ID('delta'), version: '1.0.0', scope: 'user' },
    { id: ID('oldplug'), version: '6.9.0', scope: 'user' },
    { id: ID('oldplug'), version: '6.9.0', scope: 'project', projectPath: fx.gone },
    { id: 'other@mkt', version: '1.0.0', scope: 'user' },
    { id: 'scratch@inline', version: 'unknown', scope: 'session' },
  ]);
  return fx;
}

function run(fx, args, cwd = fx.proj) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: fx.base, CLAUDE_CONFIG_DIR: join(fx.base, 'profile') } });
  return { rc: r.status, json: r.stdout ? JSON.parse(r.stdout) : null, stdout: r.stdout };
}

const upd = (fx, id, scope, projectPath, before, latest, orphan = false) => ({ id: ID(id), scope, projectPath, before, latest, orphan });

test('GIVEN before snapshots and clones WHEN `plan` runs THEN only behind or unknown live own rows are updated, in catalog order', t => {
  const fx = fixture(t), bare = fixture(t, { catalog: false }), empty = fixture(t);
  put(join(empty.dir, 'before.json'), 'not json');
  assert.deepEqual([fx, bare, empty].map(f => run(f, ['plan', f.dir])).map(r => ({ rc: r.rc, json: r.json })), [
    { rc: 0, json: { catalog: 'ok', update: [
      upd(fx, 'brewcode', 'project', fx.proj, '6.9.0', '6.10.0'), upd(fx, 'brewcode', 'local', fx.gone, '6.9.0', '6.10.0', true),
      upd(fx, 'gamma', 'user', null, '6.9.0', '6.10.0'), upd(fx, 'brewtools', 'user', null, '6.9.6', '6.10.0'),
      upd(fx, 'delta', 'user', null, '1.0.0', null)] } },
    { rc: 0, json: { catalog: 'unreadable', update: [
      upd(bare, 'brewcode', 'user', null, '6.10.0', null), upd(bare, 'brewcode', 'project', bare.other, '6.10.0', null),
      upd(bare, 'brewcode', 'project', bare.proj, '6.9.0', null), upd(bare, 'brewcode', 'local', bare.gone, '6.9.0', null, true),
      upd(bare, 'brewtools', 'user', null, '6.9.6', null), upd(bare, 'delta', 'user', null, '1.0.0', null),
      upd(bare, 'gamma', 'user', null, '6.9.0', null), upd(bare, 'oldplug', 'user', null, '6.9.0', null),
      upd(bare, 'oldplug', 'project', bare.gone, '6.9.0', null, true)] } },
    { rc: 1, json: { update: [], catalog: 'ok', error: 'no-inventory' } },
  ], 'gone, foreign and @inline rows never update; 6.9.6 < 6.10.0; unreadable catalog -> every own row; no inventory -> rc 1');
});

test('GIVEN updates with failures and a row gone after WHEN `report` runs THEN rows, grouped note slices, gone, available and next steps are facts', t => {
  const fx = fixture(t);
  put(join(fx.dir, 'after.json'), [
    { id: ID('brewcode'), version: '6.9.0', scope: 'project', projectPath: fx.proj },
    { id: ID('brewcode'), version: '6.10.0', scope: 'project', projectPath: fx.other },
    { id: ID('brewcode'), version: '6.9.0', scope: 'local', projectPath: fx.gone },
    { id: ID('gamma'), version: '6.10.0', scope: 'user' },
    { id: ID('brewtools'), version: '6.10.0', scope: 'user' },
    { id: ID('delta'), version: '1.0.0', scope: 'user' },
    { id: ID('oldplug'), version: '6.9.0', scope: 'user' },
    { id: ID('oldplug'), version: '6.9.0', scope: 'project', projectPath: fx.gone },
  ]);
  const row = (name, scope, projectPath, before, after, latest, status) => ({ name, scope, projectPath, before, after, latest, status });
  const v610 = { version: '6.10.0', bullets: ['n1', 'n2', 'n3', 'n4', 'n5'] };
  const slice = { requirement: '**Newest requirement:** needs 2.1.340.', migration: [{ version: '6.10.0', text: 'Run the migration.' }],
    removed: [{ version: '6.10.0', text: 'The oldplug plugin.' }], hidden: 1, missing: false };
  const r = run(fx, ['report', fx.dir]);
  assert.deepEqual({ rc: r.rc, json: r.json }, { rc: 0, json: {
    rows: [
      row('brewcode', 'user', null, '6.10.0', null, '6.10.0', 'failed'),
      row('brewcode', 'project', fx.other, '6.10.0', '6.10.0', '6.10.0', 'current'),
      row('brewcode', 'project', fx.proj, '6.9.0', '6.9.0', '6.10.0', 'failed'),
      { ...row('brewcode', 'local', fx.gone, '6.9.0', '6.9.0', '6.10.0', 'orphan'),
        command: `(mkdir -p "${fx.gone}" && cd "${fx.gone}" && claude plugin uninstall brewcode@claude-brewcode --scope local)` },
      row('gamma', 'user', null, '6.9.0', '6.10.0', '6.10.0', 'updated'),
      row('brewtools', 'user', null, '6.9.6', '6.10.0', '6.10.0', 'updated'),
      row('delta', 'user', null, '1.0.0', '1.0.0', null, 'unknown'),
    ],
    changes: [
      { from: '6.9.0', to: '6.10.0', names: ['gamma'], ...slice, versions: [v610, { version: '6.9.6', bullets: ['m1 - m1 detail', 'm2'] }] },
      { from: '6.9.6', to: '6.10.0', names: ['brewtools'], ...slice, versions: [v610] },
    ],
    gone: [{ name: 'oldplug', commands: ['claude plugin uninstall oldplug@claude-brewcode',
      `(mkdir -p "${fx.gone}" && cd "${fx.gone}" && claude plugin uninstall oldplug@claude-brewcode --scope project)`] }],
    available: [{ name: 'newplug', description: 'brand new', command: 'claude plugin install newplug@claude-brewcode' }],
    next: { reload: true, setupUpgrade: { version: '6.10.0', others: [fx.other] } },
    autoUpdate: false, notesUrl: NOTES_URL,
  } }, 'a row missing after or still behind fails; an orphan carries its removal command; only the newest requirement is kept; a sub-bullet joins its bullet; the migration bullet shows once; caps 5 hide n6');
});

test('GIVEN a degraded run WHEN `report` runs THEN the error names it and nothing is guessed', t => {
  const unread = fixture(t), bare = fixture(t, { catalog: false }), none = fixture(t);
  put(join(unread.dir, 'after.json'), 'garbage');
  put(join(bare.dir, 'after.json'), readFileSync(join(bare.dir, 'before.json'), 'utf8'));
  put(join(none.dir, 'before.json'), '{}');
  const pick = r => ({ rc: r.rc, error: r.json.error, statuses: r.json.rows.map(x => x.status), gone: r.json.gone.length,
    available: r.json.available.length, reload: r.json.next.reload });
  assert.deepEqual([run(unread, ['report', unread.dir]), run(bare, ['report', bare.dir]), run(none, ['report', none.dir])].map(pick), [
    { rc: 1, error: 'after-unreadable', statuses: ['current', 'current', 'unknown', 'orphan', 'unknown', 'unknown', 'unknown'], gone: 1, available: 1, reload: true },
    { rc: 1, error: 'no-catalog', statuses: ['unknown', 'unknown', 'unknown', 'orphan', 'unknown', 'unknown', 'unknown', 'unknown', 'orphan'], gone: 0, available: 0, reload: false },
    { rc: 1, error: 'no-inventory', statuses: [], gone: 0, available: 0, reload: false },
  ], 'an unreadable after list keeps reload; an unreadable catalog claims no gone or available plugin');
});

test('GIVEN release-note edge cases WHEN slicing THEN missing, empty ranges, caps and CRLF behave as documented', () => {
  const crlf = NOTES.replace(/\n/g, '\r\n');
  const pick = n => ({ versions: n.versions.map(v => `${v.version}:${v.bullets.length}`), hidden: n.hidden, missing: n.missing });
  assert.deepEqual({
    stale: pick(releaseNotes(NOTES, '6.9.0', '6.11.0')),
    none: pick(releaseNotes(null, '6.9.0', '6.10.0')),
    empty: pick(releaseNotes(NOTES, '6.10.0', '6.10.0')),
    unknown: pick(releaseNotes(NOTES, 'unknown', '6.10.0')),
    capped: pick(releaseNotes(crlf, '6.9.0', '6.10.0', { perVersion: 3, total: 4 })),
    data: loadData(readFileSync(join(SKILL_DIR, 'references', 'update-flow.md'), 'utf8').replace(/\n/g, '\r\n')),
  }, {
    stale: { versions: ['6.10.0:5', '6.9.6:2'], hidden: 1, missing: true },
    none: { versions: [], hidden: 0, missing: true },
    empty: { versions: [], hidden: 0, missing: false },
    unknown: { versions: [], hidden: 0, missing: false },
    capped: { versions: ['6.10.0:3', '6.9.6:1'], hidden: 4, missing: false },
    data: { market: 'claude-brewcode', notesUrl: NOTES_URL, caps: { perVersion: 5, total: 40 } },
  }, 'a clone older than the target is flagged missing; CRLF notes and data parse');
});

test('GIVEN the real RELEASE-NOTES.md WHEN linting every version from 6.7.0 up THEN each has a 2-5 bullet block and exact labels', () => {
  const text = readFileSync(join(REPO, 'RELEASE-NOTES.md'), 'utf8');
  const recent = text.slice(0, text.search(/^## v6\.6\.\d+/m));
  const all = parseNotes(text).filter(s => cmp(s.version, '6.7.0') !== -1);
  const pinned = ['6.9.6', '6.9.5', '6.9.4', '6.9.3', '6.9.2', '6.9.1', '6.9.0', '6.8.0', '6.7.1', '6.7.0'];
  assert.deepEqual({
    violations: all.filter(v => v.fallback || ![2, 3, 4, 5].includes(v.bullets.length)).map(v => v.version),
    counts: Object.fromEntries(all.filter(v => pinned.includes(v.version)).map(v => [v.version, v.bullets.length])),
    migration680: all.find(v => v.version === '6.8.0').migration.length,
    labels: recent.split('\n').filter(l => /^\*\*(Removed|Migration)/i.test(l.trim()) && !['**Removed**', '**Migration:**'].includes(l.trim())),
  }, {
    violations: [],
    counts: { '6.9.6': 5, '6.9.5': 4, '6.9.4': 4, '6.9.3': 4, '6.9.2': 5, '6.9.1': 5, '6.9.0': 5, '6.8.0': 4, '6.7.1': 4, '6.7.0': 5 },
    migration680: 5,
    labels: [],
  }, 'every release from 6.7.0 needs a What-changed block of 2-5 bullets and the exact Removed/Migration labels the slicer reads');
});

test('GIVEN bad invocations WHEN the CLI runs THEN each exits 2 with nothing on stdout', t => {
  const fx = fixture(t);
  const cases = [[], ['nope'], ['plan'], ['plan', join(fx.base, 'missing')], ['plan', fx.dir, fx.dir], ['report'], ['report', fx.dir, 'extra'], ['latest']];
  assert.deepEqual(cases.map(a => { const r = run(fx, a); return { rc: r.rc, stdout: r.stdout }; }), cases.map(() => ({ rc: 2, stdout: '' })),
    'usage errors never print JSON a caller could mistake for facts');
});
