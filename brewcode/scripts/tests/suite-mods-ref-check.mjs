// Offline suite for scripts/mods-ref-check.mjs and the mods references. Run: node --test <this file>.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REFS = join(PLUGIN, 'references');
const WORK = mkdtempSync(join(tmpdir(), 'mods-ref-check-'));
after(() => rmSync(WORK, { recursive: true, force: true }));

const read = (...parts) => readFileSync(join(...parts), 'utf8');
const run = (args) => {
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  return { rc: r.status, out: r.stdout, err: r.stderr };
};

const TYPES = '// Written by Claude Code 9.9.9.\ntype A =\n  { a: 1 };\nconst b =\t`x` | 2;\n';
const ROW_A = '| type | A | `type A = { a: 1 };` |';
const ROW_B = '| noun | $.b | `` const b = `x` \\| 2; `` |';
const HEAD = '# Index\n\n> verified_on: 9.9.9 | note\n\n| kind | symbol | fragment |\n|---|---|---|\n';
const INDEX = `${HEAD}${ROW_A}\n${ROW_B}\n`;
const crlf = (s) => `\uFEFF${s.replaceAll('\n', '\r\n')}`;
const CLEAN = 'CLEAN 2/2 (verified_on 9.9.9)\nVERSION types 9.9.9 references 9.9.9';
const malformed = 'ERROR index table header or separator malformed in <refs>/mods-symbols.md';

// name, types and index (null = no file), rc, stdout after `mods-ref-check: `
const CASES = [
  ['every fragment present', TYPES, INDEX, 0, CLEAN],
  ['CRLF and BOM in both files', crlf(TYPES), crlf(INDEX), 0, CLEAN],
  ['one fragment gone', TYPES.replace('a: 1', 'a: 2'), INDEX, 1, 'DRIFT 1/2\nDRIFT type A type A = { a: 1 };\nVERSION types 9.9.9 references 9.9.9'],
  ['types of another build', TYPES.replace('9.9.9', '9.9.10'), INDEX, 0, 'CLEAN 2/2 (verified_on 9.9.9)\nVERSION types 9.9.10 references 9.9.9 MISMATCH'],
  ['no types file', null, INDEX, 2, 'ERROR cannot read types file <types>: ENOENT'],
  ['no build on line 1 of the types', `\n${TYPES}`, INDEX, 2, 'ERROR types file empty or not a Claude Code types file'],
  ['no index file', TYPES, null, 2, 'ERROR cannot read index file <refs>/mods-symbols.md: ENOENT'],
  ['no verified_on', TYPES, INDEX.replace('verified_on', 'verified'), 2, 'ERROR no verified_on in <refs>/mods-symbols.md'],
  ['a renamed header', TYPES, INDEX.replace('symbol', 'name'), 2, malformed],
  ['no rows', TYPES, HEAD, 2, malformed],
  ['an unbackticked fragment', TYPES, `${INDEX}| type | C | type A = |\n`, 2, 'ERROR malformed index row: | type | C | type A = |'],
  ['an unknown kind', TYPES, `${INDEX}| widget | C | \`type A = {\` |\n`, 2, 'ERROR malformed index row: | widget | C | `type A = {` |'],
  ['a 7-character fragment', TYPES, `${INDEX}| type | C | \`type A=\` |\n`, 2, 'ERROR malformed index row: | type | C | `type A=` |'],
  ['a duplicate row', TYPES, `${INDEX}${ROW_A}\n`, 2, 'ERROR duplicate index row: type A'],
];

const SCRIPT = join(PLUGIN, 'scripts', 'mods-ref-check.mjs');
for (const [i, [name, types, index, rc, out]] of CASES.entries()) {
  test(`GIVEN ${name} WHEN checked THEN rc ${rc} and exact output`, () => {
    const refs = join(WORK, String(i));
    const typesPath = join(refs, 'types.d.ts');
    mkdirSync(refs);
    for (const [path, text] of [[typesPath, types], [join(refs, 'mods-symbols.md'), index]].filter(([, t]) => t !== null)) writeFileSync(path, text);
    const want = `mods-ref-check: ${out}\n`.replace('<types>', typesPath).replace('<refs>', refs);
    assert.deepEqual(run([SCRIPT, typesPath, refs]), { rc, out: want, err: '' }, name);
  });
}

test('GIVEN one argument WHEN run THEN rc 2 and the usage line', () => {
  const out = 'mods-ref-check: ERROR usage: mods-ref-check.mjs <types.d.ts> <refs dir>\n';
  assert.deepEqual(run([SCRIPT, REFS]), { rc: 2, out, err: '' }, 'usage');
});

const AGENT = read(PLUGIN, 'agents', 'mod-creator.md');
const SYMBOLS = read(REFS, 'mods-symbols.md');
const VERSION = /^> verified_on: ([0-9.]+) /m.exec(SYMBOLS)[1];

test('GIVEN the check command in mod-creator.md WHEN run on types built from the shipped index THEN CLEAN', () => {
  const [, command] = /`node (\S+\/scripts\/mods-ref-check\.mjs <TF> \S+\/references)`/.exec(AGENT);
  const fragments = [...SYMBOLS.matchAll(/^\| \w+ \| .+? \| `+ ?(.+?) ?`+ \|$/gm)].map((m) => m[1].replaceAll('\\|', '|'));
  const types = join(WORK, 'shipped.d.ts');
  writeFileSync(types, `// Written by Claude Code ${VERSION}.\n${fragments.join('\n')}\n`);
  const args = command.split(' ').map((a) => a.replace('${CLAUDE_PLUGIN_ROOT}', () => PLUGIN).replace('<TF>', () => types));
  const n = fragments.length;
  const out = `mods-ref-check: CLEAN ${n}/${n} (verified_on ${VERSION})\nVERSION types ${VERSION} references ${VERSION}\n`;
  assert.deepEqual(run(args), { rc: 0, out, err: '' }, 'agent command output');
});

test('GIVEN each `mods-x.md` "Heading" pointer WHEN looked up THEN the heading exists', () => {
  const docs = Object.fromEntries(readdirSync(REFS).filter((f) => /^mods-.+\.md$/.test(f)).map((f) => [f, read(REFS, f)]));
  const planted = '`mods-api.md` "No such heading"';
  const broken = Object.entries({ ...docs, 'mod-creator.md': AGENT, planted }).flatMap(([from, text]) =>
    [...text.matchAll(/`(mods-\w+\.md)` "([^"]+)"/g)]
      .filter(([, file, heading]) => !docs[file]?.split('\n').some((l) => /^#+ (.+)$/.exec(l)?.[1] === heading))
      .map(([pointer]) => `${from}: ${pointer}`));
  assert.deepEqual(broken, [`planted: ${planted}`], 'only the planted pointer is broken');
});

test('GIVEN the shipped index WHEN compared with CI THEN verified_on is the pinned Claude Code build', () => {
  const pin = /^ *CLAUDE_CODE_VERSION: ([0-9.]+)$/m.exec(read(PLUGIN, '..', '.github', 'workflows', 'validate.yml'))[1];
  assert.equal(VERSION, pin, 'verified_on and CLAUDE_CODE_VERSION');
});
