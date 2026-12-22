#!/usr/bin/env node
// Modes and removed aliases agree in SKILL.md, generate.sh and the docs page.
// MEMORY_SYNC_SKILL_DIR=<path> / MEMORY_SYNC_DOCS=<mdx path> check other copies.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = process.env.MEMORY_SYNC_SKILL_DIR || join(HERE, '..');
const DOCS = process.env.MEMORY_SYNC_DOCS || join(HERE, '../../../../web/docs/src/content/docs/brewdoc/skills/memory-sync-setup.mdx');
const skill = readFileSync(join(DIR, 'SKILL.md'), 'utf8'), script = readFileSync(join(DIR, 'scripts/generate.sh'), 'utf8');
const ticks = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const aliases = (text) => ticks(/Removed aliases:? ([^:.]+)[:.]/.exec(text)?.[1] ?? '');
const table = skill.split('\n').filter((l) => /^\| `/.test(l) && /\| (no|yes|yes, destructive) \|$/.test(l)).flatMap((l) => ticks(l.split('|')[1]));
const hint = /^argument-hint: .*\[(status[^\]]*)\]/m.exec(skill)?.[1].split('|');
const accepted = /^ {2}(scan\|[a-z|]+)\) need_plugin/m.exec(script)?.[1].split('|') ?? [];

const removed = ['init', 'on', 'off', 'reset', 'create', 'cleanup'];
const actual = { table, hint, inScript: table.filter((m) => accepted.includes(m)), skill: aliases(skill), docs: aliases(readFileSync(DOCS, 'utf8')), live: removed.filter((a) => [...table, ...accepted].includes(a)) };
const modes = ['status', 'install', 'upgrade', 'enable', 'disable', 'uninstall', 'purge'];
// install = emit, upgrade = section + restamp.
const expected = { table: modes, hint: modes, inScript: ['status', 'enable', 'disable', 'uninstall', 'purge'], skill: removed, docs: removed, live: [] };
const ok = JSON.stringify(actual) === JSON.stringify(expected);
console.log(`${ok ? 'PASS' : 'FAIL'}  GIVEN SKILL.md, generate.sh and the docs page WHEN modes and removed aliases are read THEN they agree`);
if (!ok) console.log(`  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`);
process.exit(ok ? 0 : 1);
