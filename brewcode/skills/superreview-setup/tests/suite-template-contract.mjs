#!/usr/bin/env node
// What the emitted review must keep whatever its wording: size, one priority map, tools, spawn keys, agent limits.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const SKILL = 'references/SKILL.md.template', GUARD = 'references/intent-guard.md.template';
const EMITTED = [SKILL, 'references/agent-prompt.md', 'references/scope.md.template', 'references/validator.md', 'references/report-template.md', GUARD];
const front = (path) => read(path).split('\n---\n')[0];
const count = (path, re) => (read(path).match(re) ?? []).length;
const matching = (files, re, text = read) => files.filter((path) => re.test(text(path)));

const CASES = [
  ['SKILL.md loads on every run and stays below 20,000 bytes', Math.max(20000, Buffer.byteLength(read(SKILL))), 20000,
    'move text that only EXTENDED needs into a reference'],
  ['the priority map stands in one file', matching(EMITTED, /^\|\s*P0\s*\|\s*[a-z]/m), ['references/validator.md'], 'a second map contradicts the first one sooner or later'],
  ['no Glob or Grep next to Bash', matching(['SKILL.md', ...EMITTED], /^(tools|allowed-tools):.*\b(Glob|Grep)\b/m, front), [], 'macOS and Linux builds do not have them'],
  ['gates run in the background, only the validator gets an effort, the session model stays', {
    background: count(SKILL, /run_in_background: true/g), effort: count(SKILL, /effort="[a-z]+"/g), model: count(SKILL, /^model:|\bmodel="/gm),
  }, { background: 1, effort: 1, model: 0 }, 'gates must not delay the agents'],
  ['intent-guard can only read, and stops', ['name: intent-guard', 'tools: Read, Bash', 'maxTurns: 20'].filter((line) => !front(GUARD).split('\n').includes(line)), [], 'missing frontmatter lines'],
];

let failed = 0;
for (const [name, actual, expected, message] of CASES) {
  const ok = isDeepStrictEqual(actual, expected);
  if (!ok) failed++;
  console.log(ok ? `  ok   ${name}` : `  FAIL ${name} (${message})\n       expected ${JSON.stringify(expected)}\n       actual   ${JSON.stringify(actual)}`);
}
console.log(`\n${failed ? 'FAIL' : 'PASS'}  passed=${CASES.length - failed} failed=${failed}`);
process.exitCode = failed ? 1 : 0;
