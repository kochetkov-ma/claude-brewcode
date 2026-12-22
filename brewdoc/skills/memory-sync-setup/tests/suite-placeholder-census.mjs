#!/usr/bin/env node
// Every {SLOT} of the emitted template has one filler: a scalar or a block at install, or the emitted skill at run time.
// MEMORY_SYNC_SKILL_DIR=<path> checks another copy.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = process.env.MEMORY_SYNC_SKILL_DIR || join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(DIR, p), 'utf8');
const slots = (text) => [...new Set([...text.matchAll(/(?<!\$)\{([A-Z_]+)\}/g)].map((m) => m[1]))].sort();
const keys = (name) => (new RegExp(`^${name}="([^"]*)"`, 'm').exec(read('scripts/generate.sh'))?.[1] ?? '').split(' ').sort();

// The emitted skill fills these on each run; a new or misspelled slot fails until somebody lists it here.
const RUNTIME = ['BATCH', 'BROKEN_REFS', 'DATE', 'DEPTH', 'FACTS', 'FACT_ROWS', 'FILE_LIST', 'FOCUS', 'INVARIANT_ROWS', 'K', 'LEVEL', 'M', 'N', 'ONE_WRITER_LINE', 'REACH', 'SCOPE'];
const template = read('references/SKILL.md.template'), scalars = keys('SCALAR_KEYS'), blocks = keys('BLOCK_KEYS');
const seen = slots(template), byCopy = ['memory-guide', 'agent-audit', 'hard-sync', 'prompting-guide'].flatMap((n) => slots(read(`references/${n}.md`)));

const actual = {
  scalar: seen.filter((s) => scalars.includes(s)), block: seen.filter((s) => blocks.includes(s)),
  runtime: seen.filter((s) => RUNTIME.includes(s)), unknown: seen.filter((s) => ![...scalars, ...blocks, ...RUNTIME].includes(s)),
  blocksOnTheirOwnLine: blocks.filter((b) => template.split('\n').includes(`{${b}}`)), blocksNamedInSkill: blocks.filter((b) => read('SKILL.md').includes(b)),
  setupSlotsInCopiedFiles: byCopy.filter((s) => [...scalars, ...blocks].includes(s)),
};
const expected = { scalar: scalars, block: blocks, runtime: RUNTIME, unknown: [], blocksOnTheirOwnLine: blocks, blocksNamedInSkill: blocks, setupSlotsInCopiedFiles: [] };
const ok = JSON.stringify(actual) === JSON.stringify(expected);
console.log(`${ok ? 'PASS' : 'FAIL'}  GIVEN the template WHEN its slots are sorted by filler THEN each has exactly one`);
if (!ok) console.log(`  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`);
process.exit(ok ? 0 : 1);
