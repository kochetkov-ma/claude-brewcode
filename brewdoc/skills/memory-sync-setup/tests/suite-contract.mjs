#!/usr/bin/env node
// The texts and the scripts name the same modes, words, rows and files, in both directions.
// MEMORY_SYNC_SKILL_DIR=<path> checks another copy.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = process.env.MEMORY_SYNC_SKILL_DIR || join(HERE, '..');
const read = (p) => readFileSync(join(DIR, p), 'utf8');
const setup = read('SKILL.md'), convert = read('references/convert.md'), skill = read('references/SKILL.md.template');
const generate = read('scripts/generate.sh'), verify = read('references/verify.sh');
const uniq = (list) => [...new Set(list)].sort();
const all = (text, re) => uniq([...text.matchAll(re)].map((m) => m[1]));
const ticks = (text) => [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
// Labels of the `case "$MODE" in` block at the end of a script.
const modesOf = (script) => {
  const block = script.slice(script.lastIndexOf('case "$MODE" in'));
  return uniq([...block.matchAll(/^ {2}([a-z][a-z| -]*)\)/gm)].flatMap((m) => m[1].split('|').map((s) => s.trim())));
};
// Rows a script prints: first word in capitals of an echo, a printf or an awk print.
const rowsOf = (script) => uniq([...all(script, /(?:echo|printf|print)(?: --)? ?['"]([A-Z][A-Z-]+)(?=[ \t=\\%"'$])/g), ...all(script, /s\/\^\/([A-Z]+)/g)]);
const named = (rows, text) => rows.filter((r) => !new RegExp(`(^|[^A-Z-])${r}([^A-Z-]|$)`, 'm').test(text));

const SETUP_MODES = ['status', 'install', 'upgrade', 'enable', 'disable', 'uninstall', 'purge'];
const table = setup.split('\n').filter((l) => /^\| `/.test(l) && /\| (no|yes|yes, destructive) \|$/.test(l)).flatMap((l) => ticks(l.split('|')[1]));
const hint = /^argument-hint: .*\[(status[^\]]*)\]/m.exec(setup)?.[1].split('|');
const wordTable = skill.split('\n').filter((l) => /^\| .* \| .* \| .* \|$/.test(l) && !/^\| (Row|The prompt says) /.test(l)).map((l) => l.split('|')[3]);
const startWords = uniq([...wordTable.flatMap(ticks).map((w) => w.replace(/=.*/, '=')), ...all(skill, /`V start ([a-z]+=?)/g)]);
const startBlock = verify.slice(verify.indexOf('do_start()'), verify.indexOf("die \"start does not know"));
const scriptWords = uniq([...startBlock.matchAll(/(?:^|;;|\bin) *([a-z][a-z|=*]*)\)/gm)].flatMap((m) => m[1].split('|')).map((w) => w.replace('*', '')));
const kindsText = uniq(ticks(/^- Kinds: .*$/m.exec(skill)?.[0] ?? '').flatMap((s) => s.split(' ')).filter((k) => k !== 'mark'));
const kindsScript = uniq([...all(verify, /\bout\("([a-z0-9-]+)", (?:"(?:edit|check|ask)"|r ~)/g), ...all(verify, /printf '(import)\\t/g), ...all(verify, /s\|\.\*\|(memory)\$/g), ...all(verify, /print "(doc)\\t/g)]);
const guides = readdirSync(join(DIR, 'references')).filter((f) => f.endsWith('.md') && f !== 'convert.md');
const emitted = [skill, ...guides.map((f) => read(`references/${f}`))].join('\n');

const cases = [
  ['the modes of the setup', 'hint, table and contract agree', { hint, table }, { hint: SETUP_MODES, table: SETUP_MODES }],
  ['every call of generate.sh in the texts', 'the script has the mode, and no mode is unnamed',
    all(setup + convert, /generate\.sh ([a-z]+)/g), modesOf(generate)],
  ['every call of verify.sh in the emitted skill', 'the script has the mode; list and memory-dir belong to the setup',
    uniq([...all(skill, /(?:verify\.sh"|`V) ([a-z]+)/g), 'list', 'memory-dir']), modesOf(verify)],
  ['the words for start', 'the script takes exactly these', startWords, scriptWords],
  ['the kinds a prompt can limit', 'the script knows exactly these', kindsText, kindsScript],
  ['the rows of verify.sh', 'the emitted skill explains each', named(rowsOf(verify), skill), []],
  ['the rows in the texts of the setup', 'generate.sh prints each',
    named(all(setup + convert, /`([A-Z][A-Z-]{2,})(?:[= ][^`]*)?`/g).filter((r) => !/^(CLAUDE|CONTRIBUTING|CONVENTIONS)$/.test(r)), generate), []],
  ['the rows in the emitted skill', 'the script prints each',
    named(all(skill, /`([A-Z][A-Z-]{2,})(?: [^`]*)?`/g).filter((r) => r !== 'RUN'), verify), []],
  ['the guides', 'each is named in the emitted texts, and no other is', guides.sort(), all(emitted, /`(?:references\/)?((?:writer|checker|docs-guide|memory-guide|agent-audit|hard-sync|prompting-guide)\.md)`/g).concat(all(skill, /references\/(writer|checker)\.md and follow/g).map((g) => `${g}.md`)).filter((g, i, a) => a.indexOf(g) === i).sort()],
  ['the setup files the texts name', 'each exists', all(setup, /\$\{CLAUDE_SKILL_DIR\}\/([a-z/.-]+\.(?:md|sh))/g).filter((f) => !existsSync(join(DIR, f))), []],
];
let failed = 0;
for (const [given, then, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? 'PASS' : 'FAIL'}  GIVEN ${given} WHEN texts and scripts are compared THEN ${then}`);
  if (!ok) { failed += 1; console.log(`  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`); }
}
process.exit(failed ? 1 : 0);
