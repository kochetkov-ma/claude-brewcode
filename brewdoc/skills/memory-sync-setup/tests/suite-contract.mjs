#!/usr/bin/env node
// Modes agree in SKILL.md and generate.sh, and SKILL.md maps every removed alias.
// MEMORY_SYNC_SKILL_DIR=<path> checks another copy.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = process.env.MEMORY_SYNC_SKILL_DIR || join(HERE, '..');
const skill = readFileSync(join(DIR, 'SKILL.md'), 'utf8'), script = readFileSync(join(DIR, 'scripts/generate.sh'), 'utf8');
const ticks = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const table = skill.split('\n').filter((l) => /^\| `/.test(l) && /\| (no|yes|yes, destructive) \|$/.test(l)).flatMap((l) => ticks(l.split('|')[1]));
const hint = /^argument-hint: .*\[(status[^\]]*)\]/m.exec(skill)?.[1].split('|');
const accepted = /^ {2}(scan\|[a-z|]+)\) need_plugin/m.exec(script)?.[1].split('|') ?? [];

const removed = ['init', 'on', 'off', 'reset', 'create', 'cleanup'];
const actual = { table, hint, inScript: table.filter((m) => accepted.includes(m)), aliases: ticks(/Removed aliases ([^:]+):/.exec(skill)?.[1] ?? ''), live: removed.filter((a) => [...table, ...accepted].includes(a)) };
const modes = ['status', 'install', 'upgrade', 'enable', 'disable', 'uninstall', 'purge'];
// install = emit, upgrade = section + restamp.
const expected = { table: modes, hint: modes, inScript: ['status', 'enable', 'disable', 'uninstall', 'purge'], aliases: removed, live: [] };
const ok = JSON.stringify(actual) === JSON.stringify(expected);
console.log(`${ok ? 'PASS' : 'FAIL'}  GIVEN SKILL.md and generate.sh WHEN modes and removed aliases are read THEN they agree`);
if (!ok) console.log(`  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`);
process.exit(ok ? 0 : 1);
