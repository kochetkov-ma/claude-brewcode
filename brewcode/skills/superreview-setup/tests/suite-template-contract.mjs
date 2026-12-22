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
const categories = (path) => /"category": "([^"]+)"/.exec(read(path))[1].split('|');

const WAIT = /Give every `Agent` call `run_in_background: false`\. [^]*? that the result names\./;

const CASES = [
  ['SKILL.md loads on every run and stays below 20,000 bytes', Math.max(20000, Buffer.byteLength(read(SKILL))), 20000,
    'move text that only DEEP needs into a reference'],
  ['the priority map stands in one file', matching(EMITTED, /^\|\s*P0\s*\|\s*[a-z]/m), ['references/validator.md'], 'a second map contradicts the first one sooner or later'],
  ['the depths of the hint are the modes of the table, and no other name for them is left', {
    hint: /\[quick\|(\w+)\]/.exec(front(SKILL))[1].toUpperCase(), table: [...read(SKILL).matchAll(/^\| `([A-Z]+)` \|/gm)].map((m) => m[1]).slice(0, 2), old: matching(EMITTED, /EXTENDED/),
  }, { hint: 'DEEP', table: ['QUICK', 'DEEP'], old: [] }, 'one word for one thing'],
  ['no Glob or Grep next to Bash', matching(['SKILL.md', ...EMITTED], /^(tools|allowed-tools):.*\b(Glob|Grep)\b/m, front), [], 'macOS and Linux builds do not have them'],
  ['gates run in the background, only the validator gets an effort, the session model stays', {
    background: count(SKILL, /run_in_background: true/g), effort: count(SKILL, /effort="[a-z]+"/g), model: count(SKILL, /^model:|\bmodel="/gm),
  }, { background: 1, effort: 1, model: 0 }, 'gates must not delay the agents'],
  ['gates that a time limit cuts off are never green: longest limit, end marker of the script, INCOMPLETE in rule and verdict', {
    limit: count(SKILL, /`run_in_background: true` and `timeout: 7200000`/g), marker: count('references/review.sh.template', /^  echo "GATES done"$/gm),
    rule: count(SKILL, /^- The last line must be `GATES done`\. Without it .*`not run \(cut off\)`.*`INCOMPLETE`/gm), verdict: count(SKILL, /INCOMPLETE \(<reason>\)` when [^.]*the gates were cut off/g),
  }, { limit: 1, marker: 1, rule: 1, verdict: 1 }, 'half a gate log would read as a pass'],
  ['every section of agent-prompt.md that a brief sends a reviewer to exists', [...read(SKILL).matchAll(/Follow section (\d)/g)].map(([, n]) => `${n}: ${count('references/agent-prompt.md', new RegExp(`^## ${n}\\. `, 'gm'))}`), ['3: 1', '4: 1'],
    'the reviewer of tests or texts would work without its criteria'],
  ['the review waits for its agents by the rule of the setup, word for word', WAIT.exec(read('SKILL.md'))[0], WAIT.exec(read(SKILL))?.[0], 'without it a run in `-p` ends before its report'],
  ['a quick review without a request is told what to do wherever its state is named', read(SKILL).split('\n').filter((l) => l.includes('intent baseline unavailable') && !l.includes('No request at `QUICK`')), [],
    'the most frequent call would end INCOMPLETE again'],
  ['the validator knows every category a reviewer may use', categories('references/agent-prompt.md').filter((c) => !categories('references/validator.md').includes(c)), [], 'its rows would lose their category'],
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
