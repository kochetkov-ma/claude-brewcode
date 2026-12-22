#!/usr/bin/env node
// What machines read in SKILL.md: frontmatter, shell fences, paths and the sentence the Codex generator replaces.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'SKILL.md'), 'utf8');
const [, FM, BODY] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(SKILL);
const all = (re) => [...BODY.matchAll(re)].map((m) => m[1]);

const CASES = [
  ['frontmatter', FM.split('\n'), [
    'name: text-human',
    'description: "Rewrites AI-sounding, robotic or salesy text so it reads human, adding no facts: README/docs, commit/PR text, comments, articles, reddit/slack posts; RU/EN. Use when text sounds like ChatGPT/AI, marketing or unnatural. Triggers: humanize, sound natural, less marketing-y, очеловечь, как нейросеть."',
    'user-invocable: true',
    'disable-model-invocation: false',
    'argument-hint: "[prompt] [text, file, folder or commit] [auto] [--typos|--no-typos]"',
    'license: MIT',
  ], 'GIVEN the frontmatter WHEN read THEN the description is the one `eval.sh trigger` tested and no allowed-tools makes a call by Claude ask'],
  ['shell fences', all(/```bash\n([\s\S]*?)```/g).map((f) => f.trim()), ["git status --porcelain --ignored -- '<path>' && git ls-files -s -- '<path>'"],
    'GIVEN the bash fences WHEN listed THEN only the read-only check before a file write is there, and it also shows ignored files, links and files of a nested repository'],
  ['plugin files', all(/(\$\{CLAUDE_[A-Z_]+\}[\w./-]*)/g), [],
    'GIVEN no tool grant WHEN paths are listed THEN none leads to another plugin file: reading it would ask in default mode'],
  ['generator anchor', BODY.split('Fired by Claude mid-task (`Skill` tool), `args` is the prompt').length - 1, 1,
    'GIVEN the sentence the Codex generator replaces WHEN counted THEN it stands exactly once'],
];

let failed = 0;
for (const [name, actual, expected, message] of CASES) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(ok ? `  PASS  ${name}  (${message})`
    : `  FAIL  ${name}  (${message} | actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)})`);
}
console.log(`suite-invariants.mjs: ${CASES.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
