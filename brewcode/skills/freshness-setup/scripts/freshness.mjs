#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// Finds the files Claude reads, gives them the freshness fields, keeps freshness.md and the rule line. Without --apply it only prints its plan.
// rc 0 done, 1 refused or failed, 2 usage.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { globalText, isProfile } from '../../setup-status/scripts/setup-status.mjs';
import { noteSkip } from '../../teams-setup/scripts/team.mjs';

const MODES = ['status', 'install', 'upgrade', 'enable', 'disable', 'uninstall'];
const USAGE = `usage: freshness.mjs <${MODES.join('|')}> --root <dir> [--scope project|global] [--apply]
  install: [--how auto|recommended|ask|notify|skill:<name>] [--line project|local] [--files <path|folder/>,..] [--never <path|folder/>,..]
           --change --files .. [--how ..] [--days 1-365]   new values for files that have the fields`;
const ID = 'freshness-setup', TEXT = '.claude/freshness.md', OFF = '.disabled';
const ASSET = fileURLToPath(new URL('../references/freshness.md', import.meta.url));
// Hashes of the outgoing parts of references/freshness.md, added when one changes; any other part was edited in the project.
export const RELEASED = { text: [], days: [], never: [] };
export const LINE = (path) => `Before you create or edit an agent, skill, command, rule, output style, convention document, \`CLAUDE.md\`, \`CLAUDE.local.md\`, \`AGENTS.md\`, \`AGENTS.override.md\`, \`REVIEW.md\` or a file with \`update_every\` in its frontmatter, read ${path} once per session and follow it.`;
const HOMES = ['CLAUDE.md', '.claude/CLAUDE.md', 'AGENTS.md', '.claude/AGENTS.md'], LOCAL = 'CLAUDE.local.md';
const MEMORY = ['CLAUDE.md', LOCAL, 'AGENTS.md', 'AGENTS.override.md', 'REVIEW.md'];
// Read from the disk, because an ignore file may hide them; the Stop hook reads the same places.
const KNOWN = [...MEMORY, '.claude/CLAUDE.md', '.claude/loop.md',
  ...['agents', 'skills', 'commands', 'rules', 'convention', 'teams', 'output-styles'].map((d) => `.claude/${d}`), ...['.codex', '.agents'].flatMap((d) => [`${d}/rules`, `${d}/skills`])];

const refuse = (message) => { throw new Error(message); };
const read = (path) => (existsSync(path) ? readFileSync(path) : null);
const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
const day = (date) => date.toLocaleDateString('sv');
const few = (items, max = 8) => items.slice(0, max).join(', ') + (items.length > max ? ` and ${items.length - max} more` : '');
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function git(cwd, args, bad = [0]) {
  const env = { ...process.env, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[key];
  const r = spawnSync('git', args, { cwd, env, maxBuffer: 2 ** 29 });
  if (r.error || !bad.includes(r.status)) refuse(`git ${args.find((a) => !a.startsWith('-'))} failed: ${r.error?.message ?? r.stderr.toString().trim().split('\n')[0]}`);
  return r.stdout.toString();
}

// The old text or the new one, never half of it; file mode and a link stay.
function put(path, text) {
  const target = existsSync(path) ? realpathSync(path) : path, temp = `${target}.${process.pid}.tmp`;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(temp, text);
  if (existsSync(target)) chmodSync(temp, statSync(target).mode);
  renameSync(temp, target);
}

// ── frontmatter ──
// { bad } = left alone, else the parts of the file; `head` null = no frontmatter.
export function parse(bytes) {
  const whole = bytes.toString('utf8');
  if (!Buffer.from(whole).equals(bytes)) return { bad: 'not UTF-8' };
  const bom = whole.startsWith('\uFEFF') ? '\uFEFF' : '', body = whole.slice(bom.length), eol = /^[^\n]*\r\n/.test(body) ? '\r\n' : '\n';
  if (/^(\+\+\+|;;;)[ \t]*\r?$/m.exec(body)?.index === 0 || /^(?:\s|<!--[^]*?-->)+---[ \t]*\r?\n[\w-]+:[^]*?\n---/.test(body)) return { bad: 'its frontmatter is not YAML from line 1' };
  const lines = body.split(/(?<=\n)/), fence = (line) => /^---[ \t]*\r?\n?$/.test(line);
  if (!fence(lines[0] ?? '')) return { bom, eol, head: null, rest: body };
  const end = lines.findIndex((line, i) => i > 0 && fence(line));
  if (end < 0) return { bad: 'its frontmatter is not closed' };
  const head = lines.slice(1, end), keys = [];
  for (const line of head) {
    const [, key, value] = /^([\w.$-]+|"[^"]+"|'[^']+')[ \t]*:(?:[ \t]+(.*?))?\s*$/.exec(line) ?? [];
    if (key) keys.push([key.replace(/^(["'])(.*)\1$/, '$2'), value ?? '']);
    else if (/^( +\S|-([ \t]|\s*$)|[\]}])/.test(line) && keys.length) keys.at(-1)[1] += `\n${line.trim()}`;
    else if (!/^\s*(#.*)?\s*$/.test(line)) return { bad: 'its frontmatter is not YAML' };
  }
  if (new Set(keys.map(([key]) => key)).size < keys.length) return { bad: 'a key stands twice in its frontmatter' };
  const open = ([, v]) => (/^"/.test(v) && !/^"(?:[^"\\]|\\[^])*"\s*(#.*)?$/.test(v)) || (/^'/.test(v) && !/^'(?:[^']|'')*'\s*(#.*)?$/.test(v)) || (/^\[/.test(v) && !v.includes(']')) || (/^\{/.test(v) && !v.includes('}'));
  if (keys.some(open)) return { bad: 'a quote or bracket in its frontmatter is not closed' };
  return { bom, eol, head, keys: new Map(keys), open: lines[0], rest: lines.slice(end).join('') };
}
const field = (file, key) => file.keys?.get(key)?.replace(/^(["'])(.*)\1.*$/, '$2').replace(/\s+#.*$/, '');

// What the Stop hook reads (readFields in brewcode/hooks/freshness.mjs), also in a header that parse() refuses; null = takes no part.
function hookView(text) {
  const head = /^\uFEFF?---\r?\n([^]*?)\r?\n---/.exec(text)?.[1] ?? '';
  const value = (key) => { const hit = new RegExp(`^${key}:[ \\t]*(?:"([^"\\r\\n]*)"|'([^'\\r\\n]*)'|([^#\\r\\n]*))`, 'm').exec(head); return hit && (hit[1] || hit[2] || hit[3] || '').trim(); };
  const every = value('update_every'), raw = value('update_mode') || 'auto', skill = /^skill: *([\w:.-]+)$/.exec(raw)?.[1];
  if (every === null) return null;
  return { days: /^\d+ *d?$/.test(every) ? parseInt(every, 10) : 14, date: value('last_updated') ?? '', raw, skill, mode: skill ? `skill:${skill}` : ['auto', 'ask'].includes(raw) ? raw : 'notify' };
}
// Adds the missing fields under `name`, else as the first ones. Values that stand there stay.
export function withFields(file, fields) {
  const add = fields.filter(([key]) => !file.keys?.has(key)).map(([key, value]) => `${key}: ${value}${file.eol}`);
  if (!add.length) return null;
  if (!file.head) return `${file.bom}---${file.eol}${add.join('')}---${file.eol}${/^(\r?\n|$)/.test(file.rest) ? '' : file.eol}${file.rest}`;
  let at = file.head.findIndex((line) => /^name[ \t]*:/.test(line)) + 1;
  while (at && /^ +\S/.test(file.head[at] ?? '')) at += 1;
  return file.bom + file.open + file.head.toSpliced(at, 0, ...add).join('') + file.rest;
}
// Sets a key that the user named; null = the line goes.
const reset = (file, key, value) => {
  const head = file.head.filter((line) => !line.startsWith(`${key}:`) || value !== null).map((line) => (line.startsWith(`${key}:`) ? `${key}: ${value}${file.eol}` : line));
  if (value !== null && !file.keys.has(key)) head.splice(head.findIndex((line) => line.startsWith('update_every:')) + 1, 0, `${key}: ${value}${file.eol}`);
  return file.bom + file.open + head.join('') + file.rest;
};

// ── freshness.md: our text and the two tables of the owner ──
const STAMP = /^<!-- brewcode-meta: .*generated_by=brewcode:freshness-setup.*-->$/;
export function split(text) {
  const parts = [{ part: 'text', lines: [] }];
  let stamp = '', never = false;
  for (const line of text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n')) {
    if (!stamp && STAMP.test(line)) { stamp = line; continue; }
    never ||= /^## Never\b/.test(line);
    const want = never ? 'never' : 'days', last = parts.at(-1), table = line.startsWith('|');
    if (table && last.part === want) last.lines.push(line);
    else if (table && !parts.some((p) => p.part === want)) parts.push({ part: want, lines: [line] });
    else if (last.part === 'text') last.lines.push(line);
    else parts.push({ part: 'text', lines: [line] });
  }
  const of = (part) => parts.filter((p) => p.part === part).map((p) => p.lines.join('\n')).join('\n\0\n');
  return { parts, stamp, text: of('text'), days: of('days'), never: of('never') };
}
const cv = (stamp) => /content_version=([\d.]+)/.exec(stamp)?.[1] ?? '';
const newer = (a, b) => a.localeCompare(b, 'en', { numeric: true }) > 0;

// Today's text with the parts that the owner changed.
export function renew(have, want, released = RELEASED) {
  const [old, next] = [have, want].map(split), kept = [];
  if (newer(cv(old.stamp), cv(next.stamp))) refuse(`${TEXT} comes from a newer brewcode: update the plugin first`);
  const ours = (part) => old[part] === next[part] || released[part].includes(sha(old[part])) || (kept.push(part), false);
  const base = ours('text') ? next : old, tables = Object.fromEntries(['days', 'never'].map((part) => [part, old[part] && !ours(part) ? old[part] : next[part]]));
  const lines = [next.stamp, ...base.parts.flatMap((p) => (p.part === 'text' ? p.lines : tables[p.part].split('\n')))];
  return { text: lines.join(/\r\n/.test(have) ? '\r\n' : '\n'), kept };
}

const cells = (table) => table.split('\n').slice(2).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim())).filter((row) => row.length > 1);
// `x.md` = that name anywhere, `docs/` = that folder anywhere, a leading / = from the root; * stays in a folder, ** crosses folders.
const pattern = (token) => {
  const text = token.replace(/^\.\//, '').replace(/^\//, ''), rx = text.split(/(\*\*\/?|\*)/).map((s) => (s === '*' ? '[^/]*' : s.startsWith('**') ? '.*' : s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))).join('');
  return new RegExp(`${/^\//.test(token) ? '^' : '(^|/)'}${rx}${text.endsWith('/') ? '' : '(/|$)'}`, 'i');
};
const tokens = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const WORDS = { agent: /\bagents\b/, skill: /\bskills\b/, command: /\bcommands\b/, style: /\boutput styles\b/, rule: /\brules\b/, convention: /\bconvention documents\b/, linked: /\blinks? to\b/, other: /\bother documentation\b/ };

// Days for a file by the installed table: the longest path that names it, else the row of its kind. Text = why it gets no fields.
function daysOf(rows, path, kind) {
  const named = rows.flatMap((row) => tokens(row[0]).filter((t) => pattern(t).test(path)).map((t) => [t.length, row])).sort((a, b) => b[0] - a[0])[0]?.[1];
  const row = named ?? rows.find(([cell]) => WORDS[kind]?.test(cell.replace(/`[^`]*`/g, '')));
  if (!row) return 'its kind has no row in the table of freshness.md';
  if (kind !== 'other' && row[2] && !/^always/i.test(row[2])) return `the table of freshness.md says "${row[2]}"`;
  return Number(/\d+/.exec(row[1])?.[0]) || `its row in freshness.md has no number of days`;
}

// ── what a file is ──
function kindOf(path) {
  const base = basename(path), [, tool, r] = /^(?:.*\/)?\.(claude|codex|agents)\/(.*)$/.exec(path) ?? [];
  if (r === undefined || r === base) return MEMORY.includes(base) ? 'memory' : r === 'loop.md' && tool === 'claude' ? 'loop' : '';
  if (/^skills\//.test(r)) return /(^|\/)SKILL\.md$|\/references\//.test(r) ? 'skill' : 'part';
  if (/^rules\//.test(r)) return 'rule';
  if (tool === 'claude' && /^teams\//.test(r)) return /^teams\/[^/]+\/(refs\/|team\.md$)/.test(r) ? 'refs' : '';
  return (tool === 'claude' && { agents: 'agent', commands: 'command', 'output-styles': 'style', convention: 'convention' }[r.split('/')[0]]) || (MEMORY.includes(base) ? 'memory' : '');
}
const KINDS = { agent: 'agent', skill: 'skill file', command: 'command', style: 'output style', loop: 'loop file', memory: 'CLAUDE.md or the like', rule: 'rule', convention: 'convention document', refs: 'team detail', linked: 'linked document', other: 'other document' };

const start = (text, n) => text.split('\n').slice(0, n);
// Files of a setup; the agents of a team and the three convention documents hold the project's own knowledge.
function isKit(path, text) {
  const by = start(text, 40).map((line) => /generated_by\W{1,4}(brew(?:code|doc|tools):[\w-]+)/.exec(line)?.[1]).find(Boolean) ?? '';
  return Boolean(by) && !(/:teams(-setup)?$/.test(by) && kindOf(path) === 'agent') && !(/:convention(-setup)?$/.test(by) && kindOf(path) === 'convention');
}
const isGenerated = (text) => start(text, 10).some((line) => !/generated_by/.test(line) && ((/^\s*<!--/.test(line) && /generated|do not edit/i.test(line))
  || /^[\s>*_#/]*(this (file|document|page) (is|was) (auto-?|automatically )?generated|(auto-?|automatically )?generated (by|from|with|file)|do not edit)/i.test(line)));
const isCopied = (text) => /^\s*<!-- BEGIN[^]*END[^\n]*-->\s*$/.test(text);

// The content folder of a site generator, else '' ; a header key that only a site reads counts too.
const SITES = [[/^astro\.config\./, ['src/']], [/^docusaurus\.config\./, ['docs/', 'blog/', 'src/', 'i18n/', 'versioned_docs/']], [/^mkdocs\.ya?ml$/, ['docs/']], [/^(hugo|book)\.toml$/, ['content/', 'src/']],
  [/^(next|nuxt|gatsby|svelte)[.-]config\./, ['app/', 'pages/', 'content/', 'src/']], [/^(_config\.yml|\.vitepress|\.vuepress|\.nojekyll|_sidebar\.md|antora\.yml|\.eleventy\.js|eleventy\.config\..*|quartz\.config\.ts)$/, ['']]];
function isPage(top, path, file) {
  if (['layout', 'permalink', 'slug', 'sidebar_position', 'sidebar_label', 'sidebar'].some((key) => file.keys?.has(key))) return true;
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    const below = dir === '.' ? path : path.slice(dir.length + 1), names = readdirSync(join(top, dir));
    if (SITES.some(([name, folders]) => names.some((n) => name.test(n)) && folders.some((f) => below.startsWith(f) && (f || dir !== '.')))) return true;
    if (dir === '.') return false;
  }
}
// Below a plugin folder; the project's own instructions beside a plugin at the root are not shipped.
function isShipped(top, path) {
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    if (existsSync(join(top, dir, '.claude-plugin/plugin.json')) && !(dir === '.' && kindOf(path))) return true;
    if (dir === '.') return false;
  }
}
const CLASSES = [
  [/\bsetup copies\b/, 'belong to a setup, its upgrade renews them', (f) => isKit(f.path, f.text) || isCopied(f.text)],
  [/\bscript generates\b/, 'generated, the next run overwrites them', (f) => isGenerated(f.text)],
  [/\bplugin ships\b/, 'shipped by a plugin', (f, top) => isShipped(top, f.path)],
  [/\bpublished pages\b/, 'published pages, a build checks their header', (f, top) => !kindOf(f.path) && isPage(top, f.path, f)],
  [/\bchangelogs\b/, 'changelogs', (f) => !kindOf(f.path) && /^(changelog|changes|history)([-_.]|$)/i.test(basename(f.path))],
  [/\brelease notes\b/, 'release notes', (f) => !kindOf(f.path) && /^(releases?\.|release[-_. ]?notes)/i.test(basename(f.path))],
];
function neverOf(rows, f, top) {
  for (const [cell, why = ''] of rows) {
    const hit = tokens(cell).find((t) => pattern(t).test(f.path) && t !== '.claude-plugin/');
    if (hit) return `under Never: \`${hit}\`${why && `, ${why}`}`;
    const kind = CLASSES.find(([words, , test]) => words.test(cell) && test(f, top));
    if (kind) return kind[1];
  }
  return '';
}

// Markdown files that this text links to, imports with @path or names in backticks; [as written from its folder, from the root].
function linksOf(path, text) {
  const plain = text.replace(/^[ \t]*(```|~~~)[^]*?^[ \t]*\1[^\n]*$/gm, ''), prose = plain.replace(/`[^`\n]*`/g, ' ');
  const found = [...prose.matchAll(/\]\(\s*<?([^)>\s]+)/g), ...prose.matchAll(/^\[[^\]]+\]:\s*<?([^>\s]+)/gm), ...prose.matchAll(/(?:^|[\s(])@([^\s),;]+)/gm), ...plain.matchAll(/`@?([^`\s]+\.md)(?:[#:][^`\s]*)?`/g)].map((m) => m[1]);
  return found.map((t) => { try { return decodeURI(t); } catch { return t; } }).map((t) => t.replace(/[#?].*$/, '').replace(/[.,;:]+$/, '')).filter((t) => /\.md$/i.test(t) && !/^([a-z][\w+.-]*:|[~/])|[*{}<>$]/i.test(t))
    .map((t) => [join(dirname(path), t), join(t)]);
}

// ── the project ──
const walk = (top, path) => {
  const at = lstatSync(join(top, path), { throwIfNoEntry: false });
  if (!at) return [];
  if (!at.isDirectory()) return at.isSymbolicLink() || path.endsWith('.md') ? [path] : [];
  return readdirSync(join(top, path)).sort().flatMap((name) => walk(top, `${path}/${name}`));
};
const isLink = (top, path) => path.split('/').some((_, i, parts) => lstatSync(join(top, ...parts.slice(0, i + 1)), { throwIfNoEntry: false })?.isSymbolicLink());

// Every file that takes part or could: { path, kind, state: has | new | out, why, days, date, mode }. `ask` = patterns the user named.
function survey(top, instruction, ask = [], extra = []) {
  const { days, never } = split(instruction), rows = { days: cells(days), never: [...extra.map((t) => [`\`${t}\``, 'left out by the user']), ...cells(never)] };
  const tracked = new Set(git(top, ['ls-files', '-z', '--', '*.md']).split('\0').filter(Boolean)), nfc = new Set([...tracked].map((p) => p.normalize()));
  const all = [...tracked, ...KNOWN.flatMap((path) => walk(top, path)).filter((p) => !nfc.has(p.normalize()))].filter((p) => lstatSync(join(top, p), { throwIfNoEntry: false }));
  const look = (path, kind) => {
    const f = { path, kind, state: 'out', why: '' }, out = (why) => Object.assign(f, { why });
    if (isLink(top, path)) return out('links, their targets count');
    const bytes = readFileSync(join(top, path));
    Object.assign(f, { text: bytes.toString('utf8') }, parse(bytes));
    const seen = hookView(f.text), has = Boolean(seen), no = neverOf(rows.never, f, top);
    f.source = !no && !f.bad;
    if (has && !no) return Object.assign(f, { state: 'has', ...seen });
    if (no) return Object.assign(f, { why: no, clash: has });
    if (kind === 'part') return out('skill files other than SKILL.md and references/');
    if ((kind === 'linked' ? /(^|\/)(tests?|__tests__|fixtures?|test-?data)\//i : /(^|\/)(fixtures?|test-?data)\//i).test(path)) return out('tests and fixtures');
    if (kind === 'linked' && /(^|\/)(archived?|_archive|reports?|research|incidents|adrs?|decisions|vendor|third[-_]party)\/|\d{4}-\d\d-\d\d|(^|\/)(licen[cs]e|copying|notice)\b/i.test(path)) return out('records, reports and licenses: true for their day');
    if (kind === 'linked' && /(^|\/)(templates?|\.github)\/|[/._-](template|example|sample)s?[._-][^/]*$/i.test(`/${path}`)) return out('templates, the header would land in every copy');
    if (f.bad) return out(f.bad);
    if (f.keys?.has('update_every')) return out('its update_every is spelled in a way the hook does not read');
    if (kind === 'agent' && !f.keys?.has('name')) return out('no agent for Claude Code without a name in the frontmatter');
    const limit = daysOf(rows.days, path, kind);
    return typeof limit === 'string' ? out(limit) : Object.assign(f, { state: 'new', days: limit, compress: ['linked', 'other'].includes(kind) && !/(^|\/)\.(claude|codex|agents)\//.test(path) ? 'standard' : undefined });
  };
  const files = all.filter((p) => kindOf(p)).map((p) => look(p, kindOf(p))), known = new Map(files.map((f) => [f.path, f]));
  const add = (path, kind) => { if (!known.has(path)) { known.set(path, look(path, kind)); files.push(known.get(path)); } };
  for (const f of files.filter((x) => x.source)) for (const targets of linksOf(f.path, f.text)) { const hit = targets.find((t) => tracked.has(t)); if (hit && hit !== TEXT) add(hit, 'linked'); }
  for (const path of tracked) if (ask.some((rx) => rx.test(path)) && path !== TEXT) add(path, 'other');
  // A document with the field was asked for once, linked or not.
  for (const path of git(top, ['grep', '-lzE', '^update_every:', '--', '*.md'], [0, 1]).split('\0').filter(Boolean)) if (!known.has(path) && !isLink(top, path) && hookView(readFileSync(join(top, path), 'utf8'))) add(path, 'other');
  const fresh = files.filter((f) => f.state === 'new'), born = commits(top, fresh.map((f) => f.path));
  for (const f of fresh) Object.assign(f, { date: field(f, 'last_updated') || born.get(f.path) || day(statSync(join(top, f.path)).mtime) });
  if (fresh.length && born.size) {
    const once = new Set(git(top, ['--literal-pathspecs', 'log', '-Supdate_every:', '--format=', '--name-only', '-z', '--', ...fresh.map((f) => f.path)]).split('\0').map((p) => p.trim()).filter(Boolean));
    for (const f of fresh) if (once.has(f.path) && !ask.some((rx) => rx.test(f.path))) Object.assign(f, { state: 'out', why: 'somebody took the field out earlier; name the file to add it again' });
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : 1));
}
// Path -> day of its last commit.
function commits(top, paths) {
  const at = new Map();
  if (!paths.length || !git(top, ['rev-parse', '--verify', '-q', 'HEAD'], [0, 1])) return at;
  let date = '';
  for (const part of git(top, ['--literal-pathspecs', 'log', '--format=%x01%cs', '--name-only', '-z', '--', ...paths]).split('\0').map((p) => p.trim())) {
    if (part.startsWith('\u0001')) date = part.slice(1); else if (part && !at.has(part)) at.set(part, date);
  }
  return at;
}

// Files that /memory-sync edits; text = why it cannot take any.
function syncFiles(top) {
  const at = (path) => join(top, '.claude/skills/memory-sync', path), script = at('scripts/verify.sh');
  if (!existsSync(at('SKILL.md')) || !existsSync(script)) return 'none';
  if (!/^\s*file=\*\)/m.test(readFileSync(script, 'utf8'))) return 'old: run /brewdoc:memory-sync-setup upgrade first, this one takes no single files';
  const r = spawnSync('bash', [script, 'list'], { cwd: top, encoding: 'utf8', maxBuffer: 2 ** 27 });
  if (r.status !== 0) return `failed: ${r.stderr.trim().split('\n')[0]}`;
  return new Set(r.stdout.split('\n').map((line) => line.split('\t')).filter(([, treatment]) => treatment === 'edit').map(([, , path]) => path));
}
// Like isUserOnly of the hook: '' = Claude can start it, else why only a line for the user comes.
function skillGap(top, name) {
  if (name.includes(':')) return '';
  const path = [join(top, '.claude'), process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')].flatMap((dir) => [`skills/${name}/SKILL.md`, `commands/${name}.md`].map((p) => join(dir, p))).find((p) => existsSync(p));
  if (!path) return 'is not here';
  return /^---\r?\n(?:(?!---).*\n)*?disable-model-invocation: *["']?true/.test(readFileSync(path, 'utf8')) ? 'can only be started by you' : '';
}

// ── the rule line ──
const bytesOf = (line) => Buffer.from(line).toString('latin1'); // files are handled as latin1: every foreign byte stays
const whose = (path, line) => {
  const lines = read(path)?.toString('latin1').split(/\r?\n/) ?? [];
  return lines.includes(bytesOf(line)) ? 'ours' : lines.some((l) => l.includes('freshness.md')) ? 'yours' : '';
};
function lineIn(path, line) {
  const old = read(path)?.toString('latin1') ?? '', eol = /^[^\n]*\r\n/.test(old) ? '\r\n' : '\n', text = bytesOf(line);
  // No newline at the end of the file: none behind the line either, so that taking it out gives the same bytes back.
  put(path, Buffer.from(!old ? text + eol : old.endsWith('\n') ? `${old}${eol}${text}${eol}` : `${old}${eol}${eol}${text}`, 'latin1'));
}
function lineOut(path, line) {
  const parts = read(path).toString('latin1').split(/(?<=\n)/), at = parts.findIndex((l) => l.replace(/\r?\n$/, '') === bytesOf(line)), blank = (l) => l === undefined || /^\r?\n$/.test(l);
  const from = at > 0 && blank(parts[at - 1]) && blank(parts[at + 1]) ? at - 1 : at, end = !parts[at].endsWith('\n');
  const left = parts.toSpliced(from, at - from + 1).join('');
  put(path, Buffer.from(end ? left.replace(/\r?\n$/, '') : left, 'latin1'));
}

// ── report ──
function folderOf(path) {
  return /^(?:.*\/)?\.(?:claude|codex|agents)\/(?:[^/]+\/)?/.exec(path)?.[0] ?? (dirname(path) === '.' ? './' : `${dirname(path)}/`);
}
function table(files) {
  const rows = new Map(), all = Map.groupBy(files, (f) => folderOf(f.path));
  for (const f of files.filter((x) => x.state === 'has')) {
    const key = [folderOf(f.path), f.mode, f.days].join('\0');
    rows.set(key, [...(rows.get(key) ?? []), f]);
  }
  // A nested CLAUDE.md in every other folder would give a row each: from six on they share one.
  const alike = Map.groupBy([...rows].filter(([, some]) => some.length === 1 && some[0].kind === 'memory' && !/^\.(claude|codex|agents)\//.test(some[0].path)), ([key, [f]]) => [basename(f.path), ...key.split('\0').slice(1)].join('\0'));
  const shared = [...alike].filter(([, list]) => list.length > 5), gone = new Set(shared.flatMap(([, list]) => list.map(([key]) => key)));
  const merged = shared.map(([key, list]) => { const [name, mode, days] = key.split('\0'); return `| ${list.length} folders: ${few(list.map(([k]) => k.split('\0')[0]))} | their ${name} | ${mode} | ${days} |`; });
  return ['| Folder | Files | Mode | Days |', '|---|---|---|---|', ...merged, ...[...rows].filter(([key]) => !gone.has(key)).map(([key, some]) => {
    const [folder, mode, days] = key.split('\0'), names = (list) => few(list.map((f) => f.path.slice(folder === './' ? 0 : folder.length)), 12), total = all.get(folder), rest = total.filter((f) => !some.includes(f));
    const what = !rest.length ? (total.length === 1 ? names(some) : `all ${total.length} files`) : rest.length < some.length && some.length > 5 ? `${some.length} of ${total.length}, without ${names(rest)}` : `${some.length} of ${total.length}: ${names(some)}`;
    return `| ${folder} | ${what} | ${mode} | ${days} |`;
  })];
}
// Whole days past the period, no readable date = Infinity, as in the hook.
const over = (f) => { const age = Math.round((Date.parse(day(new Date())) - Date.parse(/^\d{4}-\d\d-\d\d/.exec(f.date)?.[0])) / 864e5); return Number.isNaN(age) ? Infinity : age - f.days; };
function report(top, files) {
  const has = files.filter((f) => f.state === 'has'), lines = has.length ? ['', ...table(files), ''] : ['No file has the fields.'];
  const why = Map.groupBy(files.filter((f) => f.state === 'out'), (f) => f.why);
  if (why.size) lines.push('Left out:', ...[...why].map(([reason, list]) => `- ${few(list.map((f) => f.path))} (${reason})`));
  if (has.length) lines.push(`Overdue now: ${count(has.filter((f) => over(f) >= 0).length, 'file')}. A check comes at the end of a long task in auto mode when a file is 3 days over; files with uncommitted changes wait.`);
  for (const f of files.filter((x) => x.clash)) lines.push(`OPEN ${f.path} has the field, but stands under Never: the hook takes it. Take the field or the row out`);
  const by = (key, some) => [...Map.groupBy(has.filter(some), key)].map(([value, list]) => [value, few(list.map((f) => f.path))]), fix = '--change --files <them> --how auto';
  for (const [skill, paths] of by((f) => f.skill, (f) => f.skill && skillGap(top, f.skill))) lines.push(`OPEN skill:${skill} ${skillGap(top, skill)}: Claude checks nothing, one line tells you what is due: ${paths}. ${fix}`);
  for (const [raw, paths] of by((f) => f.raw, (f) => f.raw && f.mode === 'notify' && f.raw !== 'notify')) lines.push(`OPEN update_mode "${raw}" is unknown and counts as notify: ${paths}. ${fix}`);
  for (const [, paths] of by(() => '', (f) => over(f) === Infinity)) lines.push(`OPEN no readable last_updated, counts as overdue: ${paths}`);
  for (const f of has.filter((x) => x.bad)) lines.push(`OPEN ${f.path}: ${f.bad}. The hook takes it all the same, this setup leaves it alone`);
  return lines;
}

// ── modes ──
function main() {
  const usage = (message) => { console.log(`ERROR ${message}\n${USAGE}`); return 2; }, text = { type: 'string' }, flag = { type: 'boolean' };
  let args;
  try { args = parseArgs({ allowPositionals: true, options: { root: text, scope: text, how: text, line: text, files: text, never: text, days: text, change: flag, apply: flag } }); } catch (error) { return usage(error.message); }
  const { values: o, positionals: [mode, ...more] } = args, listed = (value) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!MODES.includes(mode) || more.length) return usage(`one mode expected, got "${args.positionals.join(' ')}"`);
  if (!o.root) return usage('--root <dir> is missing');
  if (mode !== 'install' && ['how', 'line', 'files', 'never', 'days', 'change'].some((key) => o[key] !== undefined)) return usage('only install takes --how, --line, --files, --never, --days, --change');
  if (o.scope && !['project', 'global'].includes(o.scope)) return usage('--scope is project or global');
  if (o.line && !['project', 'local'].includes(o.line)) return usage('--line is project or local');
  if (o.how && !/^(auto|recommended|ask|notify|skill:[\w:.-]+)$/.test(o.how)) return usage(`unknown --how ${o.how}`);
  if (o.change ? !o.files || (!o.how && !o.days) || o.how === 'recommended' : o.days !== undefined) return usage('--change needs --files and --how or --days; --days needs --change');
  if (o.days !== undefined && !(/^\d+$/.test(o.days) && Number(o.days) > 0 && Number(o.days) < 366)) return usage('--days is 1 to 365');
  try { return run(mode, { ...o, files: listed(o.files), never: listed(o.never) }); } catch (error) { console.log(`FAIL ${error.message}`); return 1; }
}

function run(mode, o) {
  const given = resolve(o.root), config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
  if (!statSync(given, { throwIfNoEntry: false })?.isDirectory()) refuse(`${given} is not a folder`);
  const top = git(given, ['rev-parse', '--show-toplevel'], [0, 128]).replace(/\r?\n$/, '') || refuse(`${given} is in no Git repository: the check at the end of a turn needs one, nothing written`);
  if (isProfile(top, homedir(), config)) refuse(`${top} is a home or profile folder, not a project`);
  const at = (path) => join(top, path), asset = readFileSync(ASSET, 'utf8'), globalPath = globalText(config), short = (path) => (path.startsWith(`${homedir()}${sep}`) ? `~${path.slice(homedir().length)}` : path);
  const place = (path, line, homes) => ({ path, line, homes, live: existsSync(path), parked: existsSync(path + OFF) });
  const project = place(at(TEXT), LINE(`\`${TEXT}\``), [...HOMES, LOCAL].map(at)), world = place(globalPath, LINE(`the project's \`${TEXT}\`, else \`${short(globalPath)}\`,`), [join(config, 'CLAUDE.md')]);
  const empty = project.parked && !statSync(project.path + OFF).size, here = project.live || (project.parked && !empty);
  const scope = o.scope ?? (here || !world.live || !['status', 'upgrade'].includes(mode) ? 'project' : 'global'), place1 = scope === 'global' ? world : project;
  const show = (path) => (path.startsWith(top + sep) ? relative(top, path) : short(path)), say = (...lines) => lines.forEach((line) => console.log(line));
  const steps = [], step = (line, act) => steps.push({ line, act });
  const isClean = (path) => { const r = spawnSync('git', ['cat-file', '--filters', `HEAD:./${relative(top, path)}`], { cwd: top, maxBuffer: 2 ** 27 }); return r.status === 0 && r.stdout.equals(readFileSync(path)); };
  say(`project=${top}${realpathSync(given) === realpathSync(top) ? '' : ` (started in ${relative(realpathSync(top), realpathSync(given))}, it counts for the whole repository)`}`);
  const states = () => [project, world].forEach((p, i) => {
    const file = p.live ? p.path : p.path + OFF, homes = p.homes.map((h) => [h, whose(h, p.line)]).filter(([, who]) => who);
    const state = p.parked ? (i === 0 && empty ? 'switched off here' : 'disabled') : p.live ? 'installed' : 'none';
    const behind = p.live && newer(cv(split(asset).stamp), cv(split(readFileSync(file, 'utf8')).stamp)) ? ', behind: upgrade' : '';
    say(`${i ? 'global' : 'project'}: ${state}${behind}${state === 'none' ? '' : `, line ${homes.map(([h, who]) => `${who === 'ours' ? 'in' : 'in your words in'} ${show(h)}`).join(' and ') || 'nowhere'}`}`);
  });
  const finish = () => {
    for (const { line, act } of steps) { if (o.apply) act(); say(`${o.apply ? 'DID' : 'WILL'} ${line}`); }
    if (!steps.length) say('nothing to change');
  };
  // The text that counts here: the project's own, else the global one, else the shipped one.
  const text = readFileSync(here && scope === 'project' ? (project.live ? project.path : project.path + OFF) : world.live ? world.path : ASSET, 'utf8');

  if (mode === 'status') {
    states();
    const files = survey(top, text), fresh = files.filter((f) => f.state === 'new');
    say(...report(top, files));
    if (fresh.length) say(`Without fields: ${count(fresh.length, 'file')}: ${few(fresh.map((f) => f.path))}`);
    say(`next: ${!here && !world.live ? (empty ? 'nothing, it is switched off' : 'install') : project.parked ? 'enable' : fresh.length ? 'install, for the files without fields' : 'nothing to do'}`);
    return 0;
  }
  if (mode === 'upgrade') {
    const file = [place1.path, place1.path + OFF].find((p) => existsSync(p) && statSync(p).size) ?? refuse(`not installed: no ${show(place1.path)}`), old = readFileSync(file, 'utf8');
    const { text: next, kept } = renew(old, asset);
    if (next !== old) step(`renew ${show(file)}`, () => put(file, next));
    finish();
    const names = { text: 'its text was edited here and stays; ours: ' + ASSET, days: 'the table of days is yours', never: 'the list under Never is yours' };
    kept.forEach((part) => say(`KEPT ${show(file)}: ${names[part]}`));
    return 0;
  }
  if (mode === 'enable' || mode === 'disable') {
    const { path, live, parked } = place1, on = mode === 'enable', none = scope === 'project' && empty;
    if (live && parked && !none) refuse(`${show(path)} and ${show(path + OFF)} both exist: delete the one you do not want`);
    if (on && none) step(`delete the empty ${show(path + OFF)}`, () => rmSync(path + OFF));
    else if (on ? parked : live) step(`rename ${show(on ? path + OFF : path)} to ${basename(on ? path : path + OFF)}`, () => renameSync(on ? path + OFF : path, on ? path : path + OFF));
    else if (!on && scope === 'project' && !parked && world.live) step(`write an empty ${show(path + OFF)}: the global install stays off in this project`, () => put(path + OFF, ''));
    else if (!live && !parked) refuse(`not installed: no ${show(path)}`);
    finish();
    return 0;
  }
  if (mode === 'uninstall') {
    const lines = place1.homes.map((h) => [h, whose(h, place1.line)]).filter(([, who]) => who), file = [place1.path, place1.path + OFF].filter((p) => existsSync(p) && statSync(p).size);
    if (!file.length && !lines.some(([, who]) => who === 'ours')) refuse(`not installed: no ${show(place1.path)}${world.live && scope === 'project' ? '. The global install works here: "disable" switches it off in this project, --scope global removes it' : ''}`);
    if (scope === 'project') step('note the removal in .claude/setup-skip.txt', () => noteSkip(top, ID, `removed ${day(new Date())}`));
    for (const [home, who] of lines) if (who === 'ours') step(`take the line out of ${show(home)}`, () => lineOut(home, place1.line));
    for (const path of file) {
      const { kept } = renew(readFileSync(path, 'utf8').replace(STAMP, ''), asset), bak = `${path}.bak.${Math.floor(Date.now() / 1000)}`;
      if (kept.length && !(scope === 'project' && isClean(path))) step(`rename ${show(path)} to ${basename(path)}.bak.<epoch>, edited here and not in Git`, () => renameSync(path, bak));
      else step(`delete ${show(path)}${kept.length ? ', edited here, Git holds it' : ''}`, () => rmSync(path));
    }
    if (scope === 'project' && world.live) step(`write an empty ${TEXT}${OFF}: the global install stays off in this project`, () => put(project.path + OFF, ''));
    finish();
    lines.filter(([, who]) => who === 'yours').forEach(([home]) => say(`KEPT ${show(home)}: a line in your words names freshness.md`));
    say('The fields in the files stay and do nothing without freshness.md.');
    return 0;
  }

  // install
  if (project.parked && !empty) refuse(`it is disabled, not missing: run enable first`);
  if (scope === 'global' && world.parked) refuse(`the global install is disabled: run enable --scope global first`);
  const never = o.never.map((t) => (/[`|\n]/.test(t) ? refuse(`"${t}" is no path`) : t)).filter((t) => !cells(split(text).never).some(([cell]) => tokens(cell).includes(t)));
  if (o.never.length && !here && scope === 'project' && world.live) refuse(`only the global install is here: add its row with --scope global, or install this project first`);
  const asked = o.files.map(pattern), files = survey(top, text, asked, never), taken = (f) => !asked.length || asked.some((rx) => rx.test(f.path));
  for (const [i, t] of o.files.entries()) if (!files.some((f) => asked[i].test(f.path))) say(`NO-FILE ${t}: no Markdown file that Git tracks or Claude Code loads`);
  const sync = !o.apply || o.how === 'recommended' ? syncFiles(top) : 'none', how = o.how ?? 'auto', name = how.startsWith('skill:') && how.slice(6);
  if (o.how === 'recommended' && typeof sync === 'string') refuse(`/memory-sync cannot take files here (${sync})`);
  if (name && skillGap(top, name)) refuse(`skill ${name} ${skillGap(top, name)}`);
  const fresh = o.change ? [] : files.filter((f) => f.state === 'new' && taken(f)), left = files.filter((f) => f.state === 'new' && !fresh.includes(f));
  const edits = [], edit = (f, next, line) => { edits.push(f); steps.push({ line: `${line} ${f.path}`, quiet: line.startsWith('add'), act: () => put(at(f.path), next) }); };
  for (const f of files.filter((x) => x.clash && !x.bad && never.some((t) => pattern(t).test(x.path)))) {
    const next = ['update_every', 'update_mode', 'update_compress', 'update_protocol'].reduce((file, key) => parse(Buffer.from(reset(file, key, null))), f);
    edit(f, `${next.bom}${next.open}${next.head.join('')}${next.rest}`, 'take the fields out of');
    f.clash = false;
  }
  if (o.change) {
    for (const f of files.filter((x) => x.state === 'has' && !x.bad && taken(x))) {
      let next = f;
      if (o.how) next = parse(Buffer.from(reset(next, 'update_mode', how === 'auto' ? null : how)));
      if (o.days) next = parse(Buffer.from(reset(next, 'update_every', `${o.days}d`)));
      const whole = `${next.bom}${next.open}${next.head.join('')}${next.rest}`;
      if (whole !== f.text) edit(f, whole, 'change');
      Object.assign(f, o.how ? { mode: how, raw: how, skill: name || undefined } : {}, { days: o.days ? Number(o.days) : f.days });
    }
  }
  for (const f of fresh) {
    f.mode = o.how === 'recommended' ? (sync.has(f.path) ? 'skill:memory-sync' : 'auto') : how;
    f.skill = f.mode.startsWith('skill:') ? f.mode.slice(6) : undefined;
    const next = withFields(f, [['last_updated', `"${f.date}"`], ['update_every', `${f.days}d`], ...(f.mode === 'auto' ? [] : [['update_mode', f.mode]]), ...(f.compress ? [['update_compress', f.compress]] : []),
      ...(f.kind === 'convention' && isKitOf(f, 'convention') && field(f, 'last_updated') ? [['code_read', `"${field(f, 'last_updated')}"`]] : [])]);
    edit(f, next, 'add the fields to');
    f.state = 'has';
  }
  const open = [], wrote = [], first = !place1.live, homes = place1.homes.map((h) => [h, whose(h, place1.line)]).filter(([, who]) => who);
  const home = scope === 'global' ? place1.homes[0] : o.line === 'local' ? at(LOCAL) : HOMES.map(at).find((h) => existsSync(h));
  // Once installed, a line that is gone was taken out by somebody; only a named place brings it back.
  if (!homes.length && (first || o.line)) {
    if (!home) open.push('no CLAUDE.md or AGENTS.md: new files get no fields by themselves. Create one, then run install --line project');
    else if (scope === 'project' && existsSync(home) && !realpathSync(home).startsWith(realpathSync(top) + sep)) open.push(`${show(home)} is a link out of the project: the rule line was not added`);
    else { step(`add the rule line to ${show(home)}`, () => lineIn(home, place1.line)); if (scope === 'project') wrote.push(`${show(home)} (rule line)`); }
  } else if (!homes.length) open.push('the rule line was taken out and stays out: --line project or local brings it back');
  let mine = first ? asset : readFileSync(place1.path, 'utf8');
  if (never.length) {
    const parts = split(mine).parts.find((p) => p.part === 'never') ?? refuse(`${show(place1.path)} has no table under Never`), last = parts.lines.at(-1), eol = /\r\n/.test(mine) ? '\r\n' : '\n';
    mine = mine.replace(last, () => [last, ...never.map((t) => `| \`${t}\` | left out by the user |`)].join(eol));
  }
  if (scope === 'project' && empty) step(`delete the empty ${TEXT}${OFF}`, () => rmSync(project.path + OFF));
  // Last of all: without this file the hook is silent, so half an install does nothing.
  if (first || never.length) { step(`write ${show(place1.path)}`, () => put(place1.path, mine)); if (scope === 'project') wrote.push(TEXT); }
  if (steps.length && existsSync(at('.claude/setup-skip.txt'))) steps.push({ line: '', act: () => noteSkip(top, ID) });
  if (!o.apply) {
    const kinds = [...Map.groupBy(fresh, (f) => f.kind)].map(([kind, list]) => (kind === 'memory' ? few(list.map((f) => f.path), 4) : count(list.length, KINDS[kind])));
    say(`NEW ${count(fresh.length, 'file')}${kinds.length ? `: ${kinds.join(', ')}` : ''}`, `MEMORY-SYNC ${typeof sync === 'string' ? sync : `takes ${fresh.filter((f) => sync.has(f.path)).length} of them`}`);
  }
  const some = steps.some((s) => s.line);
  if (o.apply) steps.forEach((s) => s.act());
  if (!some) say('nothing to change');
  steps.filter((s) => s.line && !s.quiet).forEach((s) => say(`${o.apply ? 'DID' : 'WILL'} ${s.line}`));
  if (fresh.length) say(`${o.apply ? 'ADDED' : 'WILL ADD'} the fields to ${count(fresh.length, 'file')}`);
  say(...report(top, files));
  if (left.length) say(`Without fields: ${count(left.length, 'file')}: ${few(left.map((f) => f.path))}`);
  if (o.apply && (edits.length || wrote.length)) open.push(`commit ${[edits.length && count(edits.length, 'file'), ...wrote].filter(Boolean).join(', ')}`);
  if (o.apply && scope === 'project' && existsSync(project.path) && git(top, ['check-ignore', '--no-index', TEXT], [0, 1])) open.push(`Git ignores ${TEXT}: git add -f ${TEXT}, else a clone has the fields but nobody checks them`);
  open.forEach((line) => say(`OPEN ${line}`));
  return 0;
}
const isKitOf = (f, word) => start(f.text, 40).some((line) => new RegExp(`generated_by\\W{1,4}brewcode:${word}(-setup)?\\b`).test(line));

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
