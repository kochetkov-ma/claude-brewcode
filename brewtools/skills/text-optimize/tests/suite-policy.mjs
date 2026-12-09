#!/usr/bin/env node
// Policy pins over SKILL.md, the skill-local worker and references: one row per file, must/must-not substrings.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = join(HERE, '..');
const WORKER_REL = 'agents/text-optimizer.md';
const read = (rel) => readFileSync(join(SKILL_DIR, rel), 'utf8');
const REFS = readdirSync(join(SKILL_DIR, 'references')).filter((f) => f.endsWith('.md')).sort();

const OWNED_ROW = "| Owned blocks | A block delimited by another tool's begin/end markers (e.g. `<!-- BEGIN brewcode:semble -->` .. `<!-- END brewcode:semble -->`) is owned by that setup, whose upgrade re-creates it: never compress, move, dedup or delete it, both marker lines included; report it as `managed by <setup>` |";
const WORKER_MARKER = "A block between another tool's begin/end markers (e.g. `<!-- BEGIN brewcode:semble -->`) stays\nbyte-identical, marker lines included; report it as `managed by <setup>`.";
const ENCODINGS = ['[DICT:', 'IMP=', 'CRIT=', 'max-compression.md', 'Max Mode Pipeline'];
const DEEP = 'deep-compression.md';
// Owner rulings for deep: strong-only marks, strict lines, dates, cross-file load condition, RU->EN opt-in.
const DEEP_RULES = ['`strong-only`', '`removed-default`', '`stale-date`', 'Condition factoring', 'key: value',
  'one rule per line, never fused', 'the modal word stays exactly as written', '"Never X; Y."',
  'always in the same consumer\'s context', 'new id only in the canonical file', '`--to-en`',
  'Quoted Russian strings stay verbatim', 'measured on this file'];

// [file, mustContain[], mustNotContain[]]
const ROWS = [
  ['SKILL.md', [
    OWNED_ROW,
    'Phase 0: Preconditions + Snapshot',
    'Fired by Claude mid-task (`Skill` tool), `args` is the prompt',
    ' The `allowed-tools` rule pre-approves exactly that shape; any other prompts.',
    `WORKER: Read \${CLAUDE_SKILL_DIR}/${WORKER_REL} whole and follow it; unreadable -> stop, return \`❌ worker prompt not loaded\`.`,
    'TOOLS: Read, Write, Edit, Bash only; no Agent, Skill or WebFetch.',
    'SKILL_DIR=${CLAUDE_SKILL_DIR}',
    'agent-router: skip")',
    'max retired -> deep',
    '`removed-default`',
    'V.2',
    '`verbatim`, `strict`, `normal`',
    'light retired -> medium',
    'ack it only when the verifier labels that date `stale-date`',
    '`--to-en` is a separate deep-only opt-in',
    'No hit -> `standard`',
    ...REFS.filter((f) => f !== 'rules-review.md').map((f) => `references/${f}`),
    'references/rules-review.md',
  ], [...ENCODINGS, 'subagent_type: "text-optimizer"', 'brewtools:text-optimizer', 'never a `general-purpose` subagent',
    'DICT header', 'Atomic fact-lines', '`!=` editing', '| Light |', 'haiku', '`light`']],
  [WORKER_REL, [
    WORKER_MARKER,
    'return `❌ no RUN_DIR in brief — Phase 0 snapshot missing`',
    'Worker prompt for `/brewtools:text-optimize` Phase 2; loaded by Read, not a registered agent.',
    'RUN_DIR/draft/REL',
    'Never run `text-guard.sh`',
    ...REFS.map((f) => `SKILL_DIR/references/${f}`),
  ], [...ENCODINGS, '${', 'checkpoint', 'Max mode', '3-4x', '2-3x', 'DICT', 'Light:', '`light`']],
  ...REFS.filter((f) => f !== DEEP).map((f) => [`references/${f}`, [], [...ENCODINGS, '`light`']]),
  [`references/${DEEP}`, DEEP_RULES, [...ENCODINGS, '`light`', 'full sentences, so']],
];

let passed = 0;
let failed = 0;
const results = [];
function check(name, actual, expected, message) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++; else failed++;
  results.push(ok ? `  PASS  ${name}  (${message})`
    : `  FAIL  ${name}  (${message} | actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)})`);
}

for (const [file, must, mustNot] of ROWS) {
  const text = read(file);
  check(`${file}.contains`, must.filter((s) => !text.includes(s)), [],
    `GIVEN ${file} WHEN its pinned phrases are searched THEN every one is present`);
  check(`${file}.excludes`, mustNot.filter((s) => text.includes(s)), [],
    `GIVEN ${file} WHEN retired max/encoding phrases are searched THEN none remains`);
}

// Emphasis words outside inline code and fences; at most one true invariant per file (C.7).
const CAPS = /\b(MUST|NEVER|ALWAYS|CRITICAL|IMPORTANT|REQUIRED|MANDATORY|STOP|DO NOT|NOT)\b/g;
const caps = (t) => (t.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '').match(CAPS) || []).length <= 1;
check('caps.emphasis', ['SKILL.md', WORKER_REL].map((f) => [f, caps(read(f))]),
  [['SKILL.md', true], [WORKER_REL, true]],
  'GIVEN SKILL.md and the worker WHEN all-caps emphasis is counted outside code THEN each has 1 or fewer');

const workerFm = read(WORKER_REL).split('\n---\n')[0].split('\n').slice(1).map((l) => l.split(':')[0]);
check('worker.frontmatter', workerFm, ['doc_type', 'version', 'content_version', 'generated_by', 'last_updated'],
  'GIVEN the skill-local worker WHEN its frontmatter keys are listed THEN only the bump-version stamp keys remain');
check('worker.notRegistered', existsSync(join(SKILL_DIR, '../../agents/text-optimizer.md')), false,
  'GIVEN the worker moved into the skill WHEN the plugin agents dir is checked THEN no registered text-optimizer remains');
check('skill.notesLast', /\n## Notes\n\n- Permissions: model-invocable[^#]*$/.test(read('SKILL.md')), true,
  'GIVEN the Codex generator anchor WHEN SKILL.md ends THEN ## Notes with the Permissions line is the last section');

console.log('suite-policy.mjs (text-optimize policy pins)');
for (const line of results) console.log(line);
console.log(`  ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
