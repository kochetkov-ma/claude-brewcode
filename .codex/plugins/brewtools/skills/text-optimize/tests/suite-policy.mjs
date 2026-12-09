#!/usr/bin/env node
// Native policy pins: marker-block rule, Phase 2 native role, TOML worker rule, no retired max encodings.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const skill = readFileSync(join(here, '../SKILL.md'), 'utf8');
const agent = readFileSync(join(here, '../../../agents/text-optimizer.toml'), 'utf8').split('\n');
const refs = readdirSync(join(here, '../references')).filter((f) => f.endsWith('.md')).sort();
const ENCODINGS = ['[DICT:', 'IMP=', 'CRIT=', 'max-compression.md', 'Max Mode Pipeline'];

// GIVEN the skill Iron Rules WHEN a marker block is in a target THEN the rule keeps it whole and names its owner.
assert.deepEqual(skill.split('\n').filter(l => l.startsWith('| Owned blocks |')), [
  "| Owned blocks | A block delimited by another tool's begin/end markers (e.g. \`<!-- BEGIN brewcode:semble -->\` .. \`<!-- END brewcode:semble -->\`) is owned by that setup, whose upgrade re-creates it: never compress, move, dedup or delete it, both marker lines included; report it as \`managed by <setup>\` |",
], 'THEN Iron Rules carry the marker-block preservation row verbatim');

// GIVEN Phase 2 WHEN the draft worker is spawned THEN it carries the native text-optimizer role and its TOML.
assert.deepEqual(skill.match(/Assigned role: [\w-]+/g), ['Assigned role: text-optimizer', 'Assigned role: general-purpose'],
  'THEN the draft worker is text-optimizer and the read-only verifier stays general-purpose');
assert.equal(skill.includes('WORKER: Read <plugin-root>/agents/text-optimizer.toml developer_instructions whole'), true,
  'THEN the worker brief loads the native text-optimizer.toml');

// GIVEN the native agent WHEN it optimizes a file THEN its preserve list carries the marker-block rule verbatim.
const at = agent.findIndex(l => l.startsWith("A block between another tool's begin/end markers"));
assert.deepEqual(agent.slice(at, at + 2), [
  "A block between another tool's begin/end markers (e.g. \`<!-- BEGIN brewcode:semble -->\`) stays",
  'byte-identical, marker lines included; report it as \`managed by <setup>\`.',
], 'THEN text-optimizer.toml states the marker-block rule verbatim');

// GIVEN max retired to deep WHEN SKILL.md and references are searched THEN no max encoding remains.
assert.deepEqual([['SKILL.md', skill], ...refs.map((f) => [f, readFileSync(join(here, '../references', f), 'utf8')])]
  .flatMap(([f, t]) => ENCODINGS.filter((e) => t.includes(e)).map((e) => `${f}: ${e}`)), [],
  'THEN SKILL.md and references carry no retired max encoding');
console.log('suite-policy: PASS');
