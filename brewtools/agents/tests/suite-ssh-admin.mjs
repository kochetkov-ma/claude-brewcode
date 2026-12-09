#!/usr/bin/env node
// ssh-admin.md + its references: credential shapes, host-key rules, banned idioms, envelope ids.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const agentText = readFileSync(join(PLUGIN, 'agents/ssh-admin.md'), 'utf8');
const FILES = {
  'agents/ssh-admin.md': agentText,
  'references/docker-auth-flow.md': readFileSync(join(PLUGIN, 'references/docker-auth-flow.md'), 'utf8'),
  'references/ssh-best-practices.md': readFileSync(join(PLUGIN, 'references/ssh-best-practices.md'), 'utf8'),
};

let passed = 0;
let failed = 0;
const results = [];
function check(name, actual, expected, message) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) { passed++; results.push(`  PASS  ${name}  (${message})`); }
  else { failed++; results.push(`  FAIL  ${name}  (${message} | actual=${a} expected=${e})`); }
}

// Lines inside ```bash fences only: prose mentioning `docker login` is not a command.
function bashLines(text) {
  const out = [];
  let inFence = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) { inFence = line.startsWith('```bash'); continue; }
    if (inFence) out.push(line);
  }
  return out;
}
// Inline code spans outside fences (table cells), `\\|` unescaped: the agents' login rows live there.
function spanLines(text) {
  const out = [];
  let inFence = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) { inFence = !inFence; continue; }
    if (!inFence) for (const m of line.matchAll(/`([^`]+)`/g)) out.push(m[1].replaceAll('\\|', '|'));
  }
  return out;
}
const AGENT_SPANS = Object.fromEntries(['ssh-admin', 'deploy-admin'].map((n) => [`agents/${n}.md`, spanLines(readFileSync(join(PLUGIN, `agents/${n}.md`), 'utf8'))]));
const spans = (pred) => Object.entries(AGENT_SPANS).flatMap(([name, ls]) => ls.filter(pred).map((l) => `${name}: ${l.trim()}`));
const fenced = (pred) => Object.entries(FILES).flatMap(([name, text]) => bashLines(text).filter(pred).map((l) => `${name}: ${l.trim()}`));

// ── 1. every cited plugin reference exists ────────────────────────────────
{
  const cited = [...agentText.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^`\s]+)/g)].map((m) => m[1]);
  check('refs.cited', cited, ['references/ssh-best-practices.md'], 'the agent cites exactly the moved plugin-root reference');
  check('refs.exist', cited.filter((rel) => !existsSync(join(PLUGIN, rel))), [], 'every cited reference resolves under the plugin root');
}

// ── 2. no credential reaches a command line or an echo ────────────────────
{
  const SENTINEL = 'SENTINEL-TOKEN-D0NTLEAK-4Q7';
  const VARS = ['GHCR_TOKEN', 'GITHUB_TOKEN', 'DOCKER_TOKEN', 'GH_TOKEN', 'DH_TOKEN', 'REG_TOKEN', 'FRESH_TOKEN', 'TOKEN'];
  const sub = (line) => VARS.reduce((acc, v) => acc.split(`"$${v}"`).join(SENTINEL).split(`$${v}`).join(SENTINEL), line);
  const ALLOWED = new RegExp(`^\\s*printf '%s' ${SENTINEL} \\| .*--password-stdin`);
  check('sentinel.no-argv-or-echo-leak', fenced((l) => sub(l).includes(SENTINEL) && !ALLOWED.test(sub(l))), [],
    'every token reference in a bash block is a stdin-only printf pipe');
  check('login.count', fenced((l) => l.includes('docker login')).length, 7, 'the fenced bash blocks hold exactly 7 docker login commands');
  check('login.all-password-stdin', fenced((l) => l.includes('docker login') && !l.includes('--password-stdin')), [],
    'every fenced docker login reads the secret from stdin');
  check('login.no-p-flag', fenced((l) => l.includes('docker login') && / -p \S/.test(l)), [], 'no docker login passes a password with -p');
  const loginSpans = spans((l) => /docker login \S/.test(l)); // bare `docker login` is a class name, not a command
  check('login.spans.count', loginSpans.length, 5, 'the agents carry exactly 5 docker login table rows');
  check('login.spans.no-leak', spans((l) => sub(l).includes(SENTINEL) && !ALLOWED.test(sub(l))), [],
    'every token reference in an agent table row is a stdin-only printf pipe');
  check('login.spans.password-stdin', loginSpans.filter((l) => !l.includes('--password-stdin') || / -p \S/.test(l)), [],
    'every agent docker login row reads the secret from stdin');
  check('auq.auth-flow-not-an-option', FILES['references/docker-auth-flow.md'].split('or AskUserQuestion').length - 1, 0,
    'docker-auth-flow.md never lists AskUserQuestion as a token source');
}

// ── 3. BT-F12: no blind keyscan, fingerprints verified instead ────────────
{
  check('keyscan.no-blind-append', fenced((l) => l.includes('ssh-keyscan') && l.includes('>> ~/.ssh/known_hosts')), [],
    'no ssh-keyscan output is appended straight into known_hosts');
  check('keyscan.no-silenced-scan', fenced((l) => l.includes('ssh-keyscan') && l.includes('2>/dev/null')), [],
    'no ssh-keyscan hides its errors with 2>/dev/null');
  check('keyscan.fingerprint-count', FILES['references/ssh-best-practices.md'].split('ssh-keygen -lf').length - 1, 3,
    'ssh-best-practices covers fingerprint setup, rotation and the console recipe');
  check('keyscan.no-strict-off', Object.entries(FILES).flatMap(([name, text]) => text.split('\n')
    .filter((l) => l.includes('StrictHostKeyChecking=no') && !l.includes('Never') && !l.includes('| `no` |')).map((l) => `${name}: ${l.trim()}`)), [],
  'StrictHostKeyChecking=no appears only as a prohibition');
}

// ── 4. BT-F08 banned idioms and envelope ids ──────────────────────────────
{
  const banned = [
    { re: /git add -A/, paired: /banned|git add -- / },
    { re: /git push --tags/, paired: /banned|git push origin refs\/tags\// },
  ];
  check('f08.banned', agentText.split('\n').filter((l) => banned.some((b) => b.re.test(l) && !b.paired.test(l))), [],
    '`git add -A` / `git push --tags` appear only next to the replacement idiom or the word banned');
  const lines = agentText.split('\n');
  check('envelope.ids', [lines.filter((l) => l === '### A1').length, lines.filter((l) => l.trim() === '1.').length], [1, 0],
    'envelopes are numbered `### A1`, matching the `APPROVED: A1 A3` round-trip');
  check('envelope.fields', ['COMMAND:', 'HOST:', 'EFFECT:', 'ROLLBACK:', 'EVIDENCE:', 'PRECONDITION:'].filter((f) => !agentText.includes(f)), [],
    'all six envelope fields are specified');
}

console.log(results.join('\n'));
console.log(`\nsuite-ssh-admin: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
