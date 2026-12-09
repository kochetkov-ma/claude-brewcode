#!/usr/bin/env node
// Text contracts across SKILL.md, the emitted template, agent-audit.md and the docs page: mode keywords, audit schema.
// MEMORY_SYNC_SKILL_DIR=<path> / MEMORY_SYNC_DOCS=<mdx path> target another copy (pre-fix falsification).
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = process.env.MEMORY_SYNC_SKILL_DIR || join(HERE, '..');
const DOCS = process.env.MEMORY_SYNC_DOCS || join(HERE, '../../../../web/docs/src/content/docs/brewdoc/skills/memory-sync-setup.mdx');

let passed = 0, failed = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { passed++; console.log(`  ok   ${name}`); return; }
  failed++;
  console.log(`  FAIL ${name}\n       expected ${JSON.stringify(expected)}\n       actual   ${JSON.stringify(actual)}`);
}
const read = p => (existsSync(p) ? readFileSync(p, 'utf8') : '(ABSENT)');
const skill = read(join(DIR, 'SKILL.md'));
const template = read(join(DIR, 'references/SKILL.md.template'));
const audit = read(join(DIR, 'references/agent-audit.md'));
const docs = read(DOCS);
const ticks = s => [...s.matchAll(/`([^`]+)`/g)].map(m => m[1]);

// ── 1. a removed alias is never also a live mode keyword or a trigger ─────────
const modes = skill.split('\n## Modes')[1] ?? '';
const keywords = modes.split('\n').filter(l => /^\| `[a-z]+` \|/.test(l))
  .flatMap(l => l.split('|').slice(2, 4).join(',').split(',')).map(w => w.trim()).filter(w => /^[a-z]+$/.test(w));
const removedLine = s => (s.match(/Removed aliases:? ([^:.]+)[:.]/) ?? [, ''])[1];
const removed = ticks(removedLine(modes));
const triggers = (skill.match(/Triggers: ([^"]+)"/) ?? [, ''])[1].split(',').flatMap(t => t.trim().split(/\s+/));
check('GIVEN the Modes table WHEN removed aliases meet live keywords THEN no alias is both',
  { removed, both: removed.filter(a => keywords.includes(a)) },
  { removed: ['init', 'on', 'off', 'reset', 'create', 'cleanup'], both: [] });
check('GIVEN the description triggers WHEN matched against removed aliases THEN none is used',
  triggers.filter(t => removed.includes(t)), []);
check('GIVEN the docs page WHEN it lists removed aliases THEN the list equals SKILL.md', ticks(removedLine(docs)), removed);

// ── 2. the audit reporting shape is part of the batch DONE schema and re-checked ─
const auditKeys = [...((audit.split('## Reporting shape')[1] ?? '').matchAll(/"(audit_[a-z]+)"/g))].map(m => m[1]);
const done = (template.split('DONE - return JSON')[1] ?? '').split('```')[0];
const verify = (template.split('## memory-sync VERIFY')[1] ?? '').split('```')[0];
check('GIVEN agent-audit.md reporting keys WHEN looked up in the DONE schema and VERIFY checks THEN both carry them',
  auditKeys.map(k => [k, done.includes(`"${k}"`)]).concat([['check l', /^l\. Re-run each `audit_fixed`/m.test(verify)]]),
  [['audit_fixed', true], ['audit_reported', true], ['check l', true]]);

// ── 3. Phase 1 never captures a path from a command it does not check ─────────
const phase1 = (template.split('## Phase 1')[1] ?? '').split('## Phase 2')[0];
check('GIVEN the Phase 1 inventory WHEN read THEN it runs verify.sh inventory and captures no RUN path in shell',
  { inventory: /verify\.sh inventory <<'ENUM'/.test(phase1), captured: (phase1.match(/RUN=\$\(/g) ?? []).length },
  { inventory: true, captured: 0 });

console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'}  passed=${passed} failed=${failed}`);
process.exit(failed === 0 ? 0 : 1);
