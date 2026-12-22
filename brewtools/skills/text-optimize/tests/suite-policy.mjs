#!/usr/bin/env node
// What a machine reads in SKILL.md and the worker prompt: frontmatter, guard calls, spawn names, stamps. No wording.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(SKILL_DIR, rel), 'utf8');
const SKILL = read('SKILL.md');
const WORKER = read('agents/text-optimizer.md');
const GUARD = read('scripts/text-guard.sh');
const RULE = 'bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh';
const frontmatter = (text) => text.split('\n---\n')[0].split('\n').slice(1);
const FM = frontmatter(SKILL);
const FENCES = [...SKILL.matchAll(/```bash\n([\s\S]*?)\n```/g)].map((m) => m[1]);
const unquoted = (cmd) => cmd.replace(/'[^']*'/g, '');
const SHELL = [...WORKER.matchAll(/`((?:awk|bash|cat|find|for|grep|sed|wc|while) [^`]*)`/g)].map((m) => m[1]);

// [name, actual, expected, message]
const ROWS = [
  ['frontmatter.keys', FM.map((l) => l.split(':')[0]),
    ['name', 'description', 'user-invocable', 'disable-model-invocation', 'argument-hint', 'allowed-tools', 'license'],
    'GIVEN SKILL.md WHEN its keys are listed THEN the house order holds, no model key, license last'],
  ['frontmatter.invocation', FM.filter((l) => /^(user-invocable|disable-model-invocation|allowed-tools):/.test(l)),
    ['user-invocable: true', 'disable-model-invocation: false',
      `allowed-tools: [Read, '${RULE.replace('bash ', 'Bash(bash ')} *)', Agent, AskUserQuestion]`],
    'GIVEN SKILL.md WHEN invocation keys are read THEN user and model may start it with one scoped Bash rule'],
  ['fences.shape', FENCES.filter((f) => !f.startsWith(`${RULE} `) || /[\n;&|$`()<>"\\]/.test(unquoted(f.slice(RULE.length)))), [],
    'GIVEN the pre-approved rule WHEN each bash fence is read THEN it is that one command, its values in single quotes'],
  ['fences.subcommands', FENCES.map((f) => f.split(' ')[2]), ['scan', 'snapshot', 'verify', 'commit', 'restore'],
    'GIVEN the bash fences WHEN their subcommands are listed THEN the flow calls the guard in this order'],
  ['fences.known', FENCES.flatMap((f) => [`${f.split(' ')[2]})`, ...(unquoted(f).match(/--[a-z-]+(?= )/g) ?? []).map((o) => `${o})`)])
    .filter((token) => !GUARD.includes(token)), [],
  'GIVEN the guard script WHEN the fences name a subcommand or option THEN the script has a branch for it'],
  ['spawns.numbered', [...SKILL.matchAll(/^Agent\(.*?description: "([^"]*)"/gm)].map((m) => m[1]),
    ['text-optimizer: {i}/{n} {first rel}', 'verify: {i}/{n} {first rel}'],
    'GIVEN completion notifications that show only the description WHEN agents are spawned THEN each batch is numbered'],
  ['worker.stamp', frontmatter(WORKER).map((l) => l.split(':')[0]),
    ['doc_type', 'version', 'content_version', 'generated_by', 'last_updated'],
    'GIVEN the worker prompt WHEN its frontmatter is listed THEN it holds the keys bump-version.sh stamps'],
  ['worker.noGuardCall', WORKER.match(/bash [^\n]*text-guard\.sh/g) ?? [], [],
    'GIVEN the worker prompt WHEN guard commands are searched THEN there is none: only the skill calls the guard'],
  ['worker.plainCommands', { programs: [...new Set(SHELL.map((c) => c.split(' ')[0]))].sort(), asks: SHELL.filter((c) => /[\n;&$()<>"\\]/.test(unquoted(c))) },
    { programs: ['grep', 'sed', 'wc'], asks: [] },
    'GIVEN the worker prompt WHEN its shell examples are read THEN each is one plain command that acceptEdits runs unasked'],
  ['skill.notesLast', /\n## Notes\n\n- Permissions: model-invocable[^#]*$/.test(SKILL), true,
    'GIVEN the Codex generator cuts the body at Notes WHEN SKILL.md ends THEN Notes is its last section'],
];

console.log('suite-policy.mjs (text-optimize machine-read contract)');
let failed = 0;
for (const [name, actual, expected, message] of ROWS) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}  (${message}${ok ? '' : ` | actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`})`);
}
console.log(`  ${ROWS.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
