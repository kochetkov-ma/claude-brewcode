#!/usr/bin/env node
// Template contract suite: size budget + single-source rules of the emitted superreview (focus order, priority map, depth fork).
// Reads the shipped templates only; no generator run, no network.
import { readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const REFS = join(SKILL_SRC, 'references');
const read = rel => readFileSync(join(SKILL_SRC, rel), 'utf8');
const EMITTED = ['references/SKILL.md.template', 'references/agent-prompt.md', 'references/scope.md.template',
  'references/validator.md', 'references/report-template.md', 'references/intent-guard.md.template'];
const TEMPLATE = read('references/SKILL.md.template');
const GENERATOR = read('SKILL.md');
const IG = read('references/intent-guard.md.template');
const frontmatter = text => text.split('\n---\n')[0];
const filesMatching = re => EMITTED.filter(rel => re.test(read(rel)));
const BUDGET = 35000;
const templateBytes = statSync(join(REFS, 'SKILL.md.template')).size;

const CASES = [
  ['emitted SKILL.md stays within the size budget', templateBytes <= BUDGET, true,
    `SKILL.md.template is ${templateBytes} B, budget ${BUDGET} B: move EXTENDED-only text to a reference`],
  ['EXTENDED-only prompts live in references, not in SKILL.md', {
    template: ['Reverse-validate EVERY candidate', '## 2. Priority map', '**A. Diff side', 'SCOPE pass A'].map(m => TEMPLATE.includes(m)),
    homes: [read('references/validator.md').includes('Reverse-validate EVERY candidate'),
      read('references/scope.md.template').includes('**A. Diff side')],
  }, { template: [false, false, false, false], homes: [true, true] }, 'QUICK must not load the validator or scope-pass prompts'],
  ['focus order is ranked only by {FOCUS_TABLE}', filesMatching(/\b1[.)]?\s+(functional\s+)?correctness/i), [],
    'a second ranked focus list contradicts the generated table'],
  ['priority map has one home', filesMatching(/^(\| P0 \| [a-z]|\s*- P0 =)/m), ['references/validator.md'],
    'report, summary and prompts point at validator.md section 2'],
  ['depth fork is defined once, without per-phase skip banners', {
    table: TEMPLATE.includes('## Steps by depth — the ONE place the QUICK/EXTENDED fork is defined'),
    banners: TEMPLATE.match(/SKIP this (entire )?phase|`EXTENDED` from here|`QUICK` -> SKIP/g) ?? [],
  }, { table: true, banners: [] }, 'per-phase QUICK banners drift from the step table'],
  ['no Glob/Grep next to Bash in a tools line', ['SKILL.md', ...EMITTED].filter(rel =>
    /^(tools|allowed-tools):.*\b(Glob|Grep)\b/m.test(frontmatter(read(rel)))), [],
  'Glob, Grep, Bash == Bash on macOS/Linux: the two are silently dropped'],
  ['emitted skill pins no model; no spawn_agent payload routes model or effort', {
    model: /^model:/m.test(frontmatter(TEMPLATE)),
    routed: TEMPLATE.match(/^spawn_agent\(.*"(model|effort|reasoning_effort)"/gm) ?? [],
    effortProse: filesMatching(/effort: "high"/),
    backgroundGates: TEMPLATE.match(/background (Bash|gate)|run in background/g) ?? [],
  }, { model: false, routed: [], effortProse: [], backgroundGates: [] },
  'native roles carry their own routing; gates run as one foreground call'],
  ['gates run in parallel with the agents', {
    background: TEMPLATE.includes('execution=foreground'),
    serial: TEMPLATE.includes('BEFORE the fan-out'),
  }, { background: true, serial: false }, 'gates must not delay the fan-out'],
  ['one scope pass, one intent output', {
    scopePasses: TEMPLATE.match(/spawn_agent\(\{"task_name":"scope_agent_[ab]_\d+"/g) ?? [],
    igReturn: IG.includes('Verdict first, <=30 lines'),
    igSecondCopy: IG.includes('Then a numbered list'),
    igTools: read('references/intent-guard.toml.template').includes('Never implement and never mutate project files.'),
    igTurns: /^maxTurns: 20$/m.test(IG),
  }, {
    scopePasses: ['spawn_agent({"task_name":"scope_agent_a_2"'],
    igReturn: true, igSecondCopy: false, igTools: true, igTurns: true,
  }, 'merged scope pass; intent-guard returns verdict + JSON once'],
  ['generator never reads the emit templates whole', {
    readsAll: /Read the emit templates this generator ships/.test(GENERATOR),
    locatesByRg: GENERATOR.includes("rg -n '\\{(DOMAIN_AGENTS_TABLE|"),
  }, { readsAll: false, locatesByRg: true }, 'emit is sed-only; Phase 3 locates placeholders by rg'],
];

let passed = 0, failed = 0;
for (const [name, actual, expected, message] of CASES) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) { passed++; console.log(`  ok   ${name}`); continue; }
  failed++;
  console.log(`  FAIL ${name} (${message})\n       expected ${JSON.stringify(expected)}\n       actual   ${JSON.stringify(actual)}`);
}
console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'}  passed=${passed} failed=${failed}`);
process.exit(failed === 0 ? 0 : 1);
