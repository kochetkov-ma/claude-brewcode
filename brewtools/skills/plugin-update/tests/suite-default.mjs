#!/usr/bin/env node
// SKILL.md contract: frontmatter, single mode, PLAN first, step order, the only mutating commands, and the owner's three
// requirements pinned verbatim: no question of any kind, report in the user's language, never install/uninstall.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'SKILL.md'), 'utf8');
const FRONT = SKILL.slice(4, SKILL.indexOf('\n---\n', 4)).split('\n');
const SECTIONS = SKILL.split(/^(?=## )/m).map(s => ({ head: s.split('\n')[0], body: s }));
const CLI = /claude plugin (?:list|update|install|uninstall|prune|enable|disable|marketplace (?:add|update|remove))/g;
const LINES = SKILL.split('\n');
const pin = re => LINES.filter(l => re.test(l));
const FENCES = SECTIONS.flatMap(s => [...s.body.matchAll(/```bash\n([\s\S]*?)```/g)].map(m => [s.head, (m[1].match(/"✅ (.+?) OK"/) || [])[1]]));

// GIVEN SKILL.md WHEN its frontmatter, headings, fences and commands are read THEN the autonomous single-mode contract holds.
assert.deepEqual({
  keys: FRONT.map(l => l.split(':')[0]),
  hint: FRONT.find(l => l.startsWith('argument-hint:')),
  tools: FRONT.find(l => l.startsWith('allowed-tools:')),
  opening: SECTIONS[0].body.split('\n').filter(l => l.startsWith('**First output:**')),
  mode: SKILL.split('\n').filter(l => l.startsWith('1. Mode:')),
  ask: SKILL.match(/AskUserQuestion/g),
  contract: SKILL.slice(SKILL.indexOf('2. Scope:'), SKILL.indexOf('\n\nPrint once')),
  firstRule: (SKILL.match(/^- Never install[\s\S]*?(?=\n- )/m) || [])[0],
  questionLines: pin(/\b(ask|confirm|question|approv|permission|wait for|reply|answer|choose|proceed)/i),
  languageLines: pin(/language|english|russian/i),
  mutateLines: pin(/\b(un)?install\b|\bprune\b|\b(enable|disable)\b/i),
  heads: SECTIONS.slice(1).map(s => s.head),
  planReminders: SKILL.split('PLAN block').length - 1,
  planErrors: ['no-inventory', 'no-data'].map(code => (SECTIONS.find(s => s.head.startsWith('## Step 2')).body.replace(/\n/g, ' ')
    .match(new RegExp(`"error":"${code}"\\}?\` [^>]*-> ([^.]+)\\.`)) || [])[1]),
  fences: FENCES,
  fenced: SECTIONS.flatMap(s => [...s.body.matchAll(/```bash\n([\s\S]*?)```/g)].flatMap(m => m[1].match(CLI) || [])),
}, {
  keys: ['name', 'description', 'user-invocable', 'disable-model-invocation', 'argument-hint', 'allowed-tools', 'model', 'license'],
  hint: 'argument-hint: "[prompt]"',
  tools: 'allowed-tools: [Read, Bash]',
  opening: ['**First output:** the PLAN block below, as plain text, before any tool call.'],
  mode: ['1. Mode: single — `update`.'],
  ask: null,
  contract: "2. Scope: always every installed claude-brewcode plugin, every scope; the prompt never narrows or widens it. The\n" +
    "   prompt only sets the report language: the prompt's language; empty prompt -> the language of the user's recent\n" +
    "   messages in this session; none -> English.\n" +
    '3. Ask: never. No question in any run (owner ruling: updating is automatic); an open point goes into the report.',
  firstRule: '- Never install, uninstall, prune, enable or disable anything: the only mutating commands are\n' +
    '  `claude plugin marketplace update claude-brewcode` and `claude plugin update`. Install and uninstall commands\n' +
    "  appear only as text in the report's last section, for the user to run.",
  questionLines: [
    'description: Updates every installed claude-brewcode plugin in one run without asking; reports versions befo' +
      're -> after, what changed from the release notes, what else is in the marketplace and what left it. Triggers - update plugins, update brewcode, обнови плагины.',
    '> Updates every installed claude-brewcode plugin at its own scope, with no question at any point, then writes one',
    '3. Ask: never. No question in any run (owner ruling: updating is automatic); an open point goes into the report.',
  ],
  languageLines: [
    "> report in the user's language: versions before -> after, what changed, next steps, and the install and uninstall",
    "   prompt only sets the report language: the prompt's language; empty prompt -> the language of the user's recent",
    '   messages in this session; none -> English.',
    'Print once, before the first tool call (labels literal, values in the report language, INPUT verbatim). A block only',
    'SCOPE:  every installed claude-brewcode plugin, every scope; report language: <language>',
    'RESULT: <updated plugins, a report in <language>, the next steps>',
    'Then your final message is the report, in the report language, these sections in this order (skip an empty one):',
  ],
  mutateLines: [
    'disable-model-invocation: true',
    "> report in the user's language: versions before -> after, what changed, next steps, and the install and uninstall",
    '- Never install, uninstall, prune, enable or disable anything: the only mutating commands are',
    '  `claude plugin marketplace update claude-brewcode` and `claude plugin update`. Install and uninstall commands',
    '   `updated` 🟢, `current` ⚪, `unknown` ⚪ latest unknown, `failed` 🔴 with `latest`, `orphan` ⚪ orphan install.',
    '   `autoUpdate === false` -> one line: `/plugin` -> Marketplaces -> claude-brewcode -> Enable auto-update.',
  ],
  heads: ['## Prompt contract', '## Critical Rules', '## Step 1 — Inventory', '## Step 2 — Refresh and Plan', '## Step 3 — Update',
    '## Step 4 — After Snapshot', '## Step 5 — Facts', '## Step 6 — Report'],
  planReminders: 1,
  planErrors: ['skip to Step 5',
    'run the Step 6 removal fence, then report its stderr line and "reinstall brewtools"; nothing was updated'],
  fences: [
    ['## Step 1 — Inventory', 'list'],
    ['## Step 2 — Refresh and Plan', 'marketplace update'], ['## Step 2 — Refresh and Plan', 'plan'],
    ['## Step 3 — Update', 'update <id>'], ['## Step 3 — Update', 'update <id> (<scope> <projectPath>)'],
    ['## Step 4 — After Snapshot', 'list'], ['## Step 5 — Facts', 'report'], ['## Step 6 — Report', 'scratch removed'],
  ],
  fenced: ['claude plugin list', 'claude plugin marketplace update', 'claude plugin update', 'claude plugin update', 'claude plugin list'],
}, 'no question of any kind; one PLAN reminder; every plan error has its action; the report follows the user language; fences only list, refresh and update; install/uninstall live only in report text');
console.log('suite-default: PASS');
