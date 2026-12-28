#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// Stop: after a long working turn hands files whose `update_every` has run out to the session; the rules stand in freshness.md.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, fstatSync, lstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NOTE = 'Freshness sync, set up by the user.';
const SYNCED = '🟢 Main task finished. 🔵 Freshness sync: ';
const NOT_TOUCHED = '🔵 Freshness: due, not touched: ';
const RUN_SKILL = '🔵 Freshness: due, run /';
const LONG_TURN = 20, BIG_CALL = 7, BRAKE_DAYS = 3, MAX_FILES = 20, DEFAULT_PERIOD = 14;
const TYPED = ['human', 'plugin', 'auto-continuation'];
const COMMIT = /\bgit\b[^\n;&|]*\scommit\b/;

// Shared with freshness-setup: places, fields, dates and skills are read in one way.
export const MEMORY = ['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md', 'AGENTS.override.md', 'REVIEW.md'];
// Read directly, because an ignore file may hide them from git grep.
export const KNOWN_FILES = [...MEMORY, '.claude/CLAUDE.md', '.claude/loop.md'];
export const KNOWN_FOLDERS = [
  ...['agents', 'skills', 'commands', 'rules', 'convention', 'teams', 'output-styles'].map((name) => `.claude/${name}`),
  '.codex/rules', '.codex/skills', '.agents/rules', '.agents/skills',
];

const attempt = (work, otherwise) => { try { return work(); } catch { return otherwise; } };
export const profile = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
export const localDay = (date) => new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// The fields in the frontmatter of a text; undefined = the file takes no part.
export function readFields(text) {
  const head = (/^\uFEFF?---\r?\n([^]*?)\r?\n---/.exec(text) || [])[1] || '';
  const field = (key) => {
    const hit = new RegExp(`^${key}:[ \\t]*(?:"([^"\\r\\n]*)"|'([^'\\r\\n]*)'|([^#\\r\\n]*))`, 'm').exec(head);
    return hit ? (hit[1] || hit[2] || hit[3] || '').trim() : undefined;
  };
  const every = field('update_every'), raw = field('update_mode') || 'auto', skill = (/^skill: *([\w:.-]+)$/.exec(raw) || [])[1];
  if (every === undefined) return undefined;
  return {
    days: /^\d+ *d?$/.test(every) ? parseInt(every, 10) : DEFAULT_PERIOD, date: field('last_updated') || '', compress: field('update_compress'),
    raw, skill, mode: skill ? `skill:${skill}` : ['auto', 'ask'].includes(raw) ? raw : 'notify',
  };
}
// Days past the period; a date that is unreadable or later than tomorrow = Infinity.
export function overdue({ date, days }) {
  const age = Math.round((Date.parse(localDay(new Date())) - Date.parse((/^\d{4}-\d\d-\d\d/.exec(date) || [])[0])) / 864e5);
  return Number.isNaN(age) || age < -1 ? Infinity : age - days;
}

// '' = Claude can start the skill or command, else why only the user can; one of a plugin counts as there.
export function skillGap(root, name) {
  if (name.includes(':')) return '';
  const text = [join(root, '.claude'), profile()].flatMap((base) => [join(base, 'skills', name, 'SKILL.md'), join(base, 'commands', `${name}.md`)])
    .map((file) => attempt(() => readFileSync(file, 'utf8'), '')).find(Boolean);
  if (!text) return 'is not here';
  return /^---\r?\n(?:(?!---).*\n)*?disable-model-invocation: *["']?true/.test(text) ? 'can only be started by you' : '';
}

const git = (cwd, ...args) => spawnSync('git', ['--no-optional-locks', ...args], { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });
// Names behind `-z`; `nothing` = the exit code that only says "no hit".
function gitNames(nothing, cwd, ...args) {
  const { status, stdout, stderr } = git(cwd, ...args);
  if (status !== 0 && status !== nothing) throw Error(stderr);
  return stdout.split('\0').filter(Boolean);
}

// Git top above a folder; undefined outside Git or when the folder is gone.
function checkout(dir) {
  const { status, stdout } = git(dir, 'rev-parse', '--show-toplevel', '--absolute-git-dir', '--git-common-dir', '--show-prefix');
  if (status !== 0) return undefined;
  const [top, own, shared, prefix] = stdout.split('\n');
  const common = realpathSync(resolve(dir, shared));
  return { top, common, prefix, linked: realpathSync(own) !== common };
}

// Switched off here or in the main checkout: `disable` there does not reach a linked worktree.
function instruction(root, common) {
  if ([root, dirname(common)].some((top) => existsSync(join(top, '.claude/freshness.md.disabled')))) return undefined;
  const memory = join(profile(), 'CLAUDE.md'), global = dirname(attempt(() => realpathSync(memory), memory));
  return [join(root, '.claude/freshness.md'), join(global, 'freshness.md')].find((path) => existsSync(path));
}

function* linesBackwards(path) {
  const fd = openSync(path, 'r');
  try {
    let end = fstatSync(fd).size, rest = Buffer.alloc(0);
    while (end > 0) {
      const part = Buffer.alloc(Math.min(1 << 20, end));
      end -= part.length;
      readSync(fd, part, 0, part.length, end);
      const block = Buffer.concat([part, rest]), cut = end ? block.indexOf(10) : -1;
      if (end && cut < 0) { rest = block; continue; }
      rest = block.subarray(0, cut + 1);
      yield* block.subarray(cut + 1).toString('utf8').split('\n').reverse();
    }
  } finally { closeSync(fd); }
}

// What this hook wrote into the transcript earlier: its note to Claude or its line for the user, else ''.
function ownText({ type, attachment }) {
  if (type !== 'attachment' || !attachment || !/^hook_(additional_context|system_message)$/.test(attachment.type)) return '';
  const text = [attachment.content].flat().join('\n');
  return [NOTE, SYNCED, NOT_TOUCHED, RUN_SKILL].some((mark) => text.includes(mark)) ? text : '';
}
const parse = (line) => attempt(() => JSON.parse(line), {});

// Long working turn, counted back to the last typed prompt, and nothing handed over in it yet.
function isLongTurn(transcript) {
  let calls = 0, work = false;
  for (const line of linesBackwards(transcript)) {
    if (!/"tool_use"|"origin"|Freshness/.test(line)) continue;
    const record = parse(line);
    if (ownText(record)) return false;
    if (record.isSidechain) continue;
    if (record.type === 'user' && record.origin && TYPED.includes(record.origin.kind)) break;
    if (record.type !== 'assistant') continue;
    for (const { type, name, input } of record.message.content) {
      if (type !== 'tool_use') continue;
      const big = name === 'Agent' || COMMIT.test((input && input.command) || '');
      calls += big ? BIG_CALL : 1;
      work = work || big || /^(Edit|Write|NotebookEdit)$/.test(name);
    }
  }
  return work && calls >= LONG_TURN;
}

function saidBefore(transcript) {
  const texts = [];
  for (const line of linesBackwards(transcript)) if (line.includes('Freshness')) texts.push(ownText(parse(line)));
  return `${texts.join('\n')}\n`;
}
// Whole paths as the lists below write them.
const named = (said, path) => [': ', ', ', ' for '].some((before) => ['\n', ', ', ' (standard)', ' (none)'].some((behind) => said.includes(before + path + behind)));

// Missing, a link (second name or outside the project) or a repository of its own.
const foreign = (path) => attempt(() => lstatSync(path).isSymbolicLink() || existsSync(join(path, '.git')), true);
function markdownBelow(folder) {
  return foreign(folder) ? [] : attempt(() => readdirSync(folder, { withFileTypes: true }), []).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : markdownBelow(join(folder, entry.name));
    return entry.isFile() && entry.name.endsWith('.md') ? [join(folder, entry.name)] : [];
  });
}

// Paths from the Git top, only below `prefix`, the folder the session started in.
function candidates(root, prefix) {
  const base = join(root, prefix);
  const tracked = gitNames(1, base, 'grep', '--no-color', '--no-recurse-submodules', '--full-name', '-z', '-lE', '^update_every:', '--', '*.md');
  // macOS may store a name decomposed, Git names it composed.
  const ours = (path) => !foreign(join(base, path.split('/')[0]));
  const found = KNOWN_FOLDERS.filter(ours).flatMap((folder) => markdownBelow(join(base, folder))).map((path) => path.slice(join(root, '/').length))
    .map((path) => (process.platform === 'darwin' ? path.normalize('NFC') : path));
  // A control character in a name would write its own lines into the text for Claude.
  return [...new Set([...tracked, ...KNOWN_FILES.filter(ours).map((file) => prefix + file), ...found])].filter((path) => !/[\p{Cc}\u2028\u2029]/u.test(path));
}

function dueSoon(root, path) {
  const file = join(root, path), fields = readFields(attempt(() => (lstatSync(file).isFile() ? readFileSync(file, 'utf8') : ''), '')), over = fields && overdue(fields);
  // Not on the day of its date, however short the period.
  return fields && over >= -BRAKE_DAYS && over > -fields.days ? [{ ...fields, path, over }] : [];
}

// A tracked file waits until its changes are committed; an untracked one would be lost with a linked worktree.
function withoutOpenChanges(root, files, linked) {
  if (!files.length) return files;
  const paths = files.map((file) => file.path);
  const tracked = new Set(gitNames(0, root, '--literal-pathspecs', 'ls-files', '-z', '--', ...paths));
  const changed = new Set(gitNames(0, root, '--literal-pathspecs', 'status', '--porcelain', '-z', '--no-renames', '--untracked-files=no', '--', ...paths).map((row) => row.slice(3)));
  return files.filter(({ path }) => (tracked.has(path) ? !changed.has(path) : !linked));
}

const mostOverdueFirst = (a, b) => (a.over === b.over ? (a.path < b.path ? -1 : 1) : b.over - a.over);
// One file past the brake releases all that are due soon.
const release = (files) => (files.some((file) => file.over >= BRAKE_DAYS) ? files.slice(0, MAX_FILES) : []);
const list = (files, withMark) => files.map((file) => file.path + (withMark && /^(standard|none)$/.test(file.compress) ? ` (${file.compress})` : '')).join(', ');

function answer(input) {
  const asks = /[?？]/.test((input.last_assistant_message || '').slice(-300));
  const waits = (input.background_tasks || []).some(({ type, status }) => status === 'running' && ['subagent', 'workflow', 'teammate'].includes(type));
  if (input.agent_id || !['auto', 'bypassPermissions'].includes(input.permission_mode) || asks || waits) return undefined;
  const start = checkout(process.env.CLAUDE_PROJECT_DIR);
  if (!start) return undefined;
  const here = attempt(() => checkout(input.cwd), undefined);
  const { top: root, linked } = here && here.common === start.common ? here : start;
  const guide = instruction(root, start.common);
  if (!guide || !isLongTurn(input.transcript_path)) return undefined;

  const soon = candidates(root, start.prefix).flatMap((path) => dueSoon(root, path));
  const ready = withoutOpenChanges(root, soon, linked), said = ready.length ? saidBefore(input.transcript_path) : '';
  // Once per session: a declined question, or a file whose date nobody can set, does not come back.
  const files = ready.filter(({ path }) => !named(said, path)).sort(mostOverdueFirst)
    .map((file) => ({ ...file, group: !file.skill ? file.mode : skillGap(root, file.skill) ? 'tell' : 'skill' }));
  const of = (all, group) => all.filter((file) => file.group === group);
  const bySkill = (all) => [...new Set(all.map((file) => file.skill))].map((skill) => [skill, all.filter((file) => file.skill === skill)]);
  const sync = release(files.filter(({ group }) => ['auto', 'ask', 'skill'].includes(group)));
  const lines = release(files.filter(({ group }) => ['notify', 'tell'].includes(group)));

  const systemMessage = [
    ...(sync.length ? [SYNCED + list(sync)] : []),
    ...(of(lines, 'notify').length ? [NOT_TOUCHED + list(of(lines, 'notify'))] : []),
    ...bySkill(of(lines, 'tell')).map(([skill, due]) => `${RUN_SKILL}${skill} for ${list(due)}`),
  ].join('\n');
  if (!sync.length) return systemMessage ? { systemMessage } : undefined;
  const additionalContext = [
    `${NOTE} Follow the section Sync of ${guide} now. Files below ${root}:`,
    ...['auto', 'ask'].filter((group) => of(sync, group).length).map((group) => `${group}: ${list(of(sync, group), true)}`),
    ...bySkill(of(sync, 'skill')).map(([skill, due]) => `skill ${skill}: ${list(due, true)}`),
  ].join('\n');
  return { systemMessage, hookSpecificOutput: { hookEventName: 'Stop', additionalContext } };
}

const isMain = attempt(() => realpathSync(process.argv[1]) === fileURLToPath(import.meta.url), false);
const result = isMain && attempt(() => answer(JSON.parse(readFileSync(0, 'utf8'))), undefined);
if (result) console.log(JSON.stringify(result));
