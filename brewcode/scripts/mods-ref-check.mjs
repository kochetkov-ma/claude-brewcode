#!/usr/bin/env node
// Usage: mods-ref-check.mjs <types.d.ts> <refs dir>, reads <refs dir>/mods-symbols.md; rc 0 clean, 1 drift, 2 error.
// Stdout: verdict (CLEAN n/n | DRIFT k/n | ERROR reason), DRIFT rows, last `VERSION types X references Y[ MISMATCH]` (rc unchanged by it).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const KINDS = new Set(['event', 'noun', 'type', 'field', 'option']);
const HEADER = /^\|\s*kind\s*\|\s*symbol\s*\|\s*fragment\s*\|$/;
const SEPARATOR = /^\|[\s:|-]+\|$/;
// The fragment is one single- or double-backtick span; `\|` in it is a pipe.
const ROW = /^\|\s*(\w+)\s*\|\s*(.+?)\s*\|\s*(?:``\s?(.+?)\s?``|`([^`]+)`)\s*\|$/;
const MIN_FRAGMENT = 8;

const collapse = (s) => s.replace(/\s+/g, ' ');
class CheckError extends Error {}

function readText(path, what) {
  try {
    return readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  } catch (err) {
    throw new CheckError(`cannot read ${what} ${path}: ${err.code ?? err.message}`);
  }
}

function readIndex(path) {
  const doc = readText(path, 'index file');
  const version = /^> verified_on: ([0-9]+(?:\.[0-9]+)*)/m.exec(doc)?.[1];
  if (!version) throw new CheckError(`no verified_on in ${path}`);
  const lines = doc.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('|'));
  if (lines.length < 3 || !HEADER.test(lines[0]) || !SEPARATOR.test(lines[1])) {
    throw new CheckError(`index table header or separator malformed in ${path}`);
  }
  const seen = new Set();
  const rows = lines.slice(2).map((line) => {
    const m = ROW.exec(line);
    const fragment = m && collapse((m[3] ?? m[4]).replaceAll('\\|', '|')).trim();
    if (!m || !KINDS.has(m[1]) || fragment.length < MIN_FRAGMENT) throw new CheckError(`malformed index row: ${line}`);
    const name = `${m[1]} ${m[2]}`;
    if (seen.has(name)) throw new CheckError(`duplicate index row: ${name}`);
    seen.add(name);
    return { name, fragment };
  });
  return { version, rows };
}

function main(argv) {
  if (argv.length !== 2) throw new CheckError('usage: mods-ref-check.mjs <types.d.ts> <refs dir>');
  const raw = readText(argv[0], 'types file');
  const build = /^\/\/ Written by Claude Code ([0-9]+(?:\.[0-9]+)*)/.exec(raw)?.[1];
  if (!build) throw new CheckError('types file empty or not a Claude Code types file');
  const types = collapse(raw);
  const { version, rows } = readIndex(join(argv[1], 'mods-symbols.md'));
  const n = rows.length;
  const missing = rows.filter((r) => !types.includes(r.fragment));
  console.log([
    missing.length ? `mods-ref-check: DRIFT ${missing.length}/${n}` : `mods-ref-check: CLEAN ${n}/${n} (verified_on ${version})`,
    ...missing.map((r) => `DRIFT ${r.name} ${r.fragment}`),
    `VERSION types ${build} references ${version}${build === version ? '' : ' MISMATCH'}`,
  ].join('\n'));
  return missing.length ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  const reason = err instanceof CheckError ? err.message : `unexpected ${err?.name ?? 'error'}: ${err?.message ?? err}`;
  console.log(`mods-ref-check: ERROR ${reason.split('\n')[0]}`);
  process.exitCode = 2;
}
