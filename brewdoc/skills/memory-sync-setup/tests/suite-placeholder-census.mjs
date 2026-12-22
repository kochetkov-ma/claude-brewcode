#!/usr/bin/env node
// Every shipped file is copied byte for byte: generate.sh knows each one, none holds a slot, each says who wrote it.
// MEMORY_SYNC_SKILL_DIR=<path> checks another copy.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = process.env.MEMORY_SYNC_SKILL_DIR || join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(DIR, p), 'utf8');
const list = (name) => new RegExp(`^${name}="([^"]*)"`, 'm').exec(read('scripts/generate.sh'))?.[1].replace('$OLD_NAMES', () => list('OLD_NAMES')) ?? '';
const copied = list('FILE_NAMES').split(' ').map((n) => n.replace('SKILL.md', 'SKILL.md.template')).sort();
const ONLY_SETUP = ['convert.md'];
const STAMP = /^<!-- brewcode-meta: version=\d+\.\d+\.\d+ content_version=\d+\.\d+\.\d+ generated_by=brewdoc:memory-sync-setup -->$/gm;

const actual = {
  copied,
  // `{NAME}` and `{{NAME}}`, but no `${VAR}` of the shell or of Claude Code.
  slots: copied.flatMap((f) => [...read(`references/${f}`).matchAll(/(?<!\$)\{\{?[A-Z][A-Z_]+\}\}?/g)].map((m) => `${f}: ${m[0]}`)),
  stamps: Object.fromEntries(copied.filter((f) => f !== 'verify.sh').map((f) => [f, read(`references/${f}`).split('\n').slice(0, 40).join('\n').match(STAMP)?.length ?? 0])),
  theLine: [...(read('scripts/generate.sh') + read('references/verify.sh')).matchAll(/^LINE='(.*)'$/gm)].map((m) => m[1]),
};
const expected = {
  copied: readdirSync(join(DIR, 'references')).filter((f) => !ONLY_SETUP.includes(f)).sort(),
  slots: [],
  stamps: Object.fromEntries(copied.filter((f) => f !== 'verify.sh').map((f) => [f, 1])),
  theLine: ['After every finished large task run `/memory-sync`.'],
};
const ok = JSON.stringify(actual) === JSON.stringify(expected);
console.log(`${ok ? 'PASS' : 'FAIL'}  GIVEN the folder references/ WHEN compared with the list in generate.sh THEN each file is copied, without a slot, with one stamp, and the line for CLAUDE.md stands once`);
if (!ok) console.log(`  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`);
process.exit(ok ? 0 : 1);
