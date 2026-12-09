#!/usr/bin/env node
// Slips + lexical repetition contract: register gating matrix, flags, protected-span ban, idempotence anchors.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const HP = read('reference/human-patterns.md');

const results = [];
let failed = 0;
function check(name, actual, expected, message) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  results.push(ok ? `  PASS  ${name}  (${message})`
    : `  FAIL  ${name}  (${message} | actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)})`);
}

// GIVEN the Slips gating table WHEN each row is reduced to ON/OFF per column THEN the register matrix is exact.
const section = HP.split('## Slips')[1].split('\n## ')[0];
const gating = Object.fromEntries(section.split('\n').filter((l) => /^\| (social|article|docs|mixed)[ ,]/.test(l))
  .map((l) => l.split('|').slice(1, 5).map((c) => c.trim()))
  .map(([reg, ...cols]) => [reg.split(/[ ,]/)[0], cols.map((c) => c.replace(/ .*/, ''))]));
check('gating.matrix', gating, {
  social: ['ON', 'ON', 'OFF'],
  article: ['OFF', 'ON', 'OFF'],
  docs: ['OFF', 'OFF', 'OFF'],
  mixed: ['OFF', 'per', 'OFF'],
}, 'GIVEN register x [default, --typos, --no-typos] WHEN parsed THEN social on by default, article only forced, docs/commit/code never, mixed per file');

const SPANS = ['URL', 'email', 'code', 'path', 'command', 'flag', 'number', 'unit', 'version', 'identifier',
  'quote', 'ticket id', 'proper or product name'];
const never = section.split('Never: ')[1].split(';')[0].replace(/\s+/g, ' ');
check('spans.banned', SPANS.filter((s) => !never.includes(s)), [],
  'GIVEN every protected-span kind of SKILL.md invariant 2 WHEN the Slips "Never" clause is read THEN each kind is banned');

const ANCHORS = [
  ['hint-flags', 'SKILL.md', /^argument-hint: "\[prompt\] \[path\|commit\|folder\|text\] \[--typos\|--no-typos\] \[custom instructions\]"$/m, true],
  ['contract-flags-ru', 'SKILL.md', /`--typos` \/ `--no-typos`[\s\S]{0,80}«с опечатками», «без опечаток»; the last one wins/, true],
  ['card-forbidden', 'SKILL.md', /docs, commit\/PR, code, API docs never, whatever the flag/, true],
  ['card-budget', 'SKILL.md', /none under 25\s+words of output \(count them\), 25-150 words -> 1, 151-250 -> 2, more -> 3/, true],
  ['card-repetition', 'SKILL.md', /One name per thing, every prose register/, true],
  ['report-slips', 'SKILL.md', /\[; \+N slips \(<word>: <kind>, \.\.\.\)\]/, true],
  ['plan-slips', 'SKILL.md', /SCOPE:.*slips on\|off/, true],
  ['old-never-typos', 'SKILL.md', /Never typos/, false],
  ['stop-first', 'SKILL.md', /Trigger check first:[\s\S]{0,300}A generic ask[\s\S]{0,140}never bypasses this/, true],
  ['scan-existing', 'SKILL.md', /every slip already there[\s\S]{0,120}never fixed;\s+at budget add none/, true],
  ['unit-in-range', 'SKILL.md', /a number keeps its unit, even\s+in a range/, true],
  ['idempotent', 'reference/human-patterns.md', /a re-run counts\s+the slips already there, so it adds nothing new/, true],
  ['old-guard', 'reference/human-patterns.md', /NEVER inject typos/, false],
  ['api-still-banned', 'reference/human-patterns.md', /GUARD \(strongest\): NEVER inject[^\n]*typos/, true],
  ['elevar-row', 'reference/ai-patterns.md', /\| Elegant variation: one referent named 3\+ different ways/, true],
  ['social-default-on', 'reference/flows/social.md', /default ON here, `--no-typos` turns them off/, true],
  ['article-forced-only', 'reference/flows/article.md', /slips stay OFF unless the prompt\s+says `--typos`/, true],
  ['mixed-brief', 'reference/flows/mixed.md', /slips <ON\|OFF> per file/, true],
  ['ru-slips', 'reference/ru-patterns.md', /never in docs, commits or comments/, true],
];
check('anchors', ANCHORS.map(([n, f, re]) => [n, re.test(read(f))]), ANCHORS.map(([n, , , want]) => [n, want]),
  'GIVEN the slips/repetition anchor table WHEN each regex runs on its file THEN every row matches its expected presence');

console.log('suite-slips.mjs (text-human slips + repetition contract)');
for (const line of results) console.log(line);
console.log(`  ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
