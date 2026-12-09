#!/usr/bin/env node
// Rule anchors: invariants, routes and rule-file reads stay present; named rule files exist on disk.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REF = join(ROOT, 'reference');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const ALL = ['SKILL.md', ...readdirSync(REF).filter((f) => f.endsWith('.md')).map((f) => `reference/${f}`),
  ...readdirSync(join(REF, 'flows')).map((f) => `reference/flows/${f}`)];

const results = [];
let failed = 0;
function check(name, actual, expected, message) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  results.push(ok ? `  PASS  ${name}  (${message})`
    : `  FAIL  ${name}  (${message} | actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)})`);
}

const ANCHORS = [
  ['no-new-content', 'SKILL.md', /\*\*No new content\.\*\*[\s\S]{0,400}never\s+add/, true],
  ['protected-spans', 'SKILL.md', /URLs, emails, inline and fenced code, file paths, CLI\s+commands and flags, numbers with their units, versions/, true],
  ['stop-rule', 'SKILL.md', /\*\*Stop rule \(idempotence\)\.\*\*[\s\S]{0,600}second run on\s+this skill's own output therefore makes zero edits/, true],
  ['commit-message-route', 'SKILL.md', /git log -1 --format=%B <hash>/, true],
  ['hash-verified', 'SKILL.md', /git rev-parse --verify --quiet <tok>\^\{commit\}/, true],
  ['plan-top-of-final-reply', 'SKILL.md', /\*\*PLAN on top of the final reply\.\*\*[\s\S]{0,200}write\s+runs above the report/, true],
  ['plan-before-edit-gone', 'SKILL.md', /before\s+your first Write\/Edit\/Agent call/, false],
  ['fast-path', 'SKILL.md', /## Fast path[\s\S]*Rule card \(summary of `ai-patterns\.md`[\s\S]*## Phase 0 -- Resolve, read, plan \(full path\)/, true],
  ['report-compact', 'SKILL.md', /the PLAN block, the rewritten text or suggestions\s+\(printed runs\), then 1-3 short lines/, true],
  ['guard-0', 'reference/human-patterns.md', /^0\. NO NEW CONTENT/m, true],
  ['unicode-table-ru', 'reference/ai-patterns.md', /## 7\. Unicode by context[\s\S]*\| RU prose \|/, true],
  ['ru-keeps-guillemets', 'reference/ru-patterns.md', /Keep `—` \(тире\), `«»`/, true],
  ['no-ascii-normalize-docs', 'reference/flows/docs.md', /normalize unicode to ASCII/, false],
  ['no-partial-param', 'reference/java.md', /\| All @param/, false],
];

// GIVEN each anchor row WHEN its file is matched THEN the rule is present (or the bad rule absent).
check('anchors', ANCHORS.map(([n, f, re]) => [n, re.test(read(f))]), ANCHORS.map(([n, , , want]) => [n, want]),
  'GIVEN the invariant/route anchor table WHEN each regex runs on its file THEN every row matches its expected presence');

// GIVEN the Flow table and all rule text WHEN named rule files are resolved THEN each exists, no @reference mention left.
const table = read('SKILL.md').split('\n').filter((l) => /^\| (code|docs|social|article|mixed) \|/.test(l));
const named = [...new Set(table.flatMap((l) => [...l.split('|')[5].matchAll(/`([\w/-]+\.md)`/g)].map((m) => m[1])))].sort();
check('rule-files', [named.length, named.filter((f) => !existsSync(join(REF, f))), ALL.filter((f) => read(f).includes('@reference/'))],
  [7, [], []], 'GIVEN the Flow table Read column WHEN its files resolve under reference/ THEN 7 distinct files exist and no file uses @reference/ mentions');

console.log('suite-invariants.mjs (text-human rule anchors)');
for (const line of results) console.log(line);
console.log(`  ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
