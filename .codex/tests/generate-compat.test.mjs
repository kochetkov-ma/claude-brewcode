#!/usr/bin/env node
// The generator on a scratch copy of the text skills: a refusal names file and rule, and neither it nor --check writes.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PATCHES, RULES } from '../scripts/generate-compat.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const SCRIPT = '.codex/scripts/generate-compat.mjs';
const SKILL = 'brewtools/skills/text-optimize/SKILL.md';
const COPY = 'brewtools/.codex/skills/text-optimize/SKILL.md';
const ANCHOR = PATCHES['text-optimize/SKILL.md'][0][0];
const IDLE = RULES[0][0];
const USAGE = `Usage: node ${SCRIPT} [--check]\n`;
const edit = (root, rel, change) => writeFileSync(join(root, rel), change(readFileSync(join(root, rel), 'utf8')));
const sources = (root) => readdirSync(join(root, 'brewtools/skills'), { recursive: true }).filter((rel) => rel.endsWith('.md'));

// [name, change of a tree that is in step, arguments, rc, stderr]
const CASES = [
  ['nothing changed but a Finder file WHEN checked THEN rc 0', (root) => writeFileSync(join(root, 'brewtools/skills/text-human/.DS_Store'), ''), ['--check'], 0, ''],
  ['a sentence of PATCHES reworded WHEN run THEN it is named', (root) => edit(root, SKILL, (text) => text.replace(ANCHOR, '')), [], 1,
    `generate-compat: ${SKILL}: PATCHES entry must match once, matched 0 times: ${JSON.stringify(ANCHOR)}\n`],
  ['a rule without a match WHEN run THEN it is named', (root) => { for (const rel of sources(root)) edit(root, `brewtools/skills/${rel}`, (text) => text.replaceAll(IDLE, '.')); }, [], 1,
    `generate-compat: RULES entry matches nothing, delete it: ${JSON.stringify(IDLE)}\n`],
  ['a new Claude-only call WHEN run THEN its line is named', (root) => edit(root, SKILL, (text) => text.replace('\n## ', '\nRun Task(x).\n\n## ')), [], 1,
    `generate-compat: ${SKILL}: DENY token "Task(" left in: Run Task(x).\n`],
  ['a new kind of source file WHEN run THEN it is named', (root) => writeFileSync(join(root, 'brewtools/skills/text-human/notes.txt'), ''), [], 1,
    'generate-compat: brewtools/skills/text-human/notes.txt: render() does not say what Codex gets of this file\n'],
  ['an edited copy and an extra file WHEN checked THEN both are named', (root) => { edit(root, COPY, (text) => `${text}x`); writeFileSync(join(root, 'brewtools/.codex/old.md'), ''); }, ['--check'], 1,
    `Codex copy differs: brewtools/.codex/old.md\nCodex copy differs: ${COPY}\n`],
  ['an edited copy WHEN --help is given THEN usage', (root) => edit(root, COPY, (text) => `${text}x`), ['--help'], 2, USAGE],
  ['an edited copy WHEN a second argument is given THEN usage', (root) => edit(root, COPY, (text) => `${text}x`), ['--check', 'x'], 2, USAGE],
];

function scratch(t) {
  const root = mkdtempSync(join(tmpdir(), 'generate-compat-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const rel of [SCRIPT, 'brewtools/skills/text-human', 'brewtools/skills/text-optimize']) cpSync(join(REPO, rel), join(root, rel), { recursive: true });
  return root;
}
const run = (root, args) => spawnSync(process.execPath, [join(root, SCRIPT), ...args], { encoding: 'utf8' });
const copies = (root) => readdirSync(join(root, 'brewtools/.codex'), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name)).sort().map((file) => [file, readFileSync(file, 'utf8')]);

for (const [name, change, args, status, stderr] of CASES) {
  test(`GIVEN ${name}, nothing written`, (t) => {
    const root = scratch(t);
    assert.equal(run(root, []).status, 0, 'the unchanged sources must generate');
    change(root);
    const before = copies(root);
    const result = run(root, args);
    assert.deepEqual({ status: result.status, stderr: result.stderr, copies: copies(root) }, { status, stderr, copies: before }, 'rc, message and untouched copies');
  });
}

test('GIVEN an edited copy and an extra file WHEN run THEN the copies are as generated again', (t) => {
  const root = scratch(t);
  run(root, []);
  const before = copies(root);
  edit(root, COPY, (text) => `${text}x`);
  writeFileSync(join(root, 'brewtools/.codex/old.md'), '');
  assert.deepEqual([run(root, []).stdout, copies(root)], [`generate-compat: ${before.length} files, 2 changed\n`, before], 'summary and copies');
});
