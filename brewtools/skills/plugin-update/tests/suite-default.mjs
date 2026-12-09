#!/usr/bin/env node
// SKILL.md contract: frontmatter, single mode, PLAN first, no question, step order, the only mutating commands.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'SKILL.md'), 'utf8');
const FRONT = SKILL.slice(4, SKILL.indexOf('\n---\n', 4)).split('\n');
const SECTIONS = SKILL.split(/^(?=## )/m).map(s => ({ head: s.split('\n')[0], body: s }));
const CLI = /claude plugin (?:list|update|install|uninstall|prune|enable|disable|marketplace (?:add|update|remove))/g;
const FENCES = SECTIONS.flatMap(s => [...s.body.matchAll(/```bash\n([\s\S]*?)```/g)].map(m => [s.head, (m[1].match(/"✅ (.+?) OK"/) || [])[1]]));

// GIVEN SKILL.md WHEN its frontmatter, headings, fences and commands are read THEN the autonomous single-mode contract holds.
assert.deepEqual({
  keys: FRONT.map(l => l.split(':')[0]),
  hint: FRONT.find(l => l.startsWith('argument-hint:')),
  tools: FRONT.find(l => l.startsWith('allowed-tools:')),
  opening: SECTIONS[0].body.split('\n').filter(l => l.startsWith('**First output:**')),
  mode: SKILL.split('\n').filter(l => l.startsWith('1. Mode:')),
  ask: SKILL.match(/AskUserQuestion/g),
  heads: SECTIONS.slice(1).map(s => s.head),
  fences: FENCES,
  fenced: SECTIONS.flatMap(s => [...s.body.matchAll(/```bash\n([\s\S]*?)```/g)].flatMap(m => m[1].match(CLI) || [])),
}, {
  keys: ['name', 'description', 'user-invocable', 'disable-model-invocation', 'argument-hint', 'allowed-tools', 'model', 'license'],
  hint: 'argument-hint: "[prompt]"',
  tools: 'allowed-tools: [Read, Bash]',
  opening: ['**First output:** the PLAN block below, as plain text, before any tool call.'],
  mode: ['1. Mode: single — `update`.'],
  ask: null,
  heads: ['## Prompt contract', '## Critical Rules', '## Step 1 — Inventory', '## Step 2 — Refresh and Plan', '## Step 3 — Update',
    '## Step 4 — After Snapshot', '## Step 5 — Facts', '## Step 6 — Report'],
  fences: [
    ['## Step 1 — Inventory', 'scratch'], ['## Step 1 — Inventory', 'list'],
    ['## Step 2 — Refresh and Plan', 'marketplace update'], ['## Step 2 — Refresh and Plan', 'plan'],
    ['## Step 3 — Update', 'update <id>'], ['## Step 3 — Update', 'update <id> (<scope> <projectPath>)'],
    ['## Step 4 — After Snapshot', 'list'], ['## Step 5 — Facts', 'report'], ['## Step 6 — Report', 'scratch removed'],
  ],
  fenced: ['claude plugin list', 'claude plugin marketplace update', 'claude plugin update', 'claude plugin update', 'claude plugin list'],
}, 'no question anywhere; the PLAN comes first; fences only list, refresh and update; install/uninstall live only in report text');
console.log('suite-default: PASS');
