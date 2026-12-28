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
import { KNOWN_FILES, KNOWN_FOLDERS, localDay as day, MEMORY, overdue, profile, readFields, skillGap } from '../../../hooks/freshness.mjs';
import { globalText, isProfile } from '../../setup-status/scripts/setup-status.mjs';
import { noteSkip } from '../../teams-setup/scripts/team.mjs';

const MODES = ['status', 'install', 'upgrade', 'enable', 'disable', 'uninstall'];
const USAGE = `usage: freshness.mjs <${MODES.join('|')}> --root <dir> [--scope project|global] [--apply]
  install: [--how auto|recommended|ask|notify|skill:<name>] [--line project|local] [--files <path|folder/>,..] [--never <path|folder/>,..]
           --change [--files ..] [--how ..] [--days 5-14]   new values for files that have the fields`;
const ID = 'freshness-setup', TEXT = '.claude/freshness.md', OFF = '.disabled';
const ASSET = fileURLToPath(new URL('../references/freshness.md', import.meta.url));
// Hashes of the outgoing parts of references/freshness.md, added when one changes; any other part was edited in the project.
export const RELEASED = { text: [], days: [], never: [] };
export const LINE = (path) => `Before you create or edit an agent, skill, rule, another instruction file or a file with \`update_every\`, read ${path} once per session and follow it.`;
const HOMES = ['CLAUDE.md', '.claude/CLAUDE.md', 'AGENTS.md', '.claude/AGENTS.md'], LOCAL = 'CLAUDE.local.md';

const refuse = (message) => { throw new Error(message); };
const read = (path) => (existsSync(path) ? readFileSync(path) : null);
const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
const few = (items, max = 8) => items.slice(0, max).join(', ') + (items.length > max ? ` and ${items.length - max} more` : '');
// Like Map.groupBy, which Node 20 lacks.
const groupBy = (items, key) => { const groups = new Map(); for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]); return groups; };
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function git(cwd, args, bad = [0], input = '') {
  const env = { ...process.env, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[key];
  const r = spawnSync('git', args, { cwd, env, input, maxBuffer: 2 ** 29 });
  if (r.error || !bad.includes(r.status)) refuse(`git ${args.find((a) => !a.startsWith('-'))} failed: ${r.error?.message ?? r.stderr.toString().trim().split('\n')[0]}`);
  return r.stdout.toString();
}

// The old text or the new one, never half of it; file mode and a link stay.
function put(path, text) {
  const target = existsSync(path) ? realpathSync(path) : path, temp = `${target}.${process.pid}.tmp`;
  mkdirSync(dirname(target), { recursive: true });
  try {
    writeFileSync(temp, text);
    if (existsSync(target)) chmodSync(temp, statSync(target).mode);
    renameSync(temp, target);
  } catch (error) { rmSync(temp, { force: true }); throw error; }
}
// Only over the bytes that were read before; false = somebody changed the file in between.
const putOver = (path, was, text) => Boolean(read(path)?.equals(was)) && (put(path, text), true);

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
  if ([lines[0], lines[end]].some((line) => /[ \t]/.test(line))) return { bad: 'a line --- of its frontmatter has spaces at its end' };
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

// Adds the missing fields under `name`, else as the last ones. Values that stand there stay.
export function withFields(file, fields) {
  const add = fields.filter(([key]) => !file.keys?.has(key)).map(([key, value]) => `${key}: ${value}${file.eol}`);
  if (!add.length) return null;
  if (!file.head) return `${file.bom}---${file.eol}${add.join('')}---${file.eol}${/^(\r?\n|$)/.test(file.rest) ? '' : file.eol}${file.rest}`;
  let at = file.head.findIndex((line) => /^name[ \t]*:/.test(line)) + 1 || file.head.length;
  while (/^ +\S/.test(file.head[at] ?? '')) at += 1;
  return file.bom + file.open + file.head.toSpliced(at, 0, ...add).join('') + file.rest;
}
// The text with a key that the user named, under `update_every` if it is new; null = the key goes with all its lines.
const reset = (text, key, value) => {
  const file = parse(Buffer.from(text)), line = value === null ? [] : [`${key}: ${value}${file.eol}`], head = [...file.head];
  const at = head.findIndex((old) => old.startsWith(`${key}:`)), more = (i) => { const next = head.slice(i).find((old) => old.trim()); return next !== undefined && /^([ \t]|-|[\]}])/.test(next); };
  let end = at + 1;
  while (at >= 0 && end < head.length && more(end)) end += 1;
  if (at >= 0) head.splice(at, end - at, ...line); else head.splice(head.findIndex((old) => old.startsWith('update_every:')) + 1, 0, ...line);
  return file.bom + file.open + head.join('') + file.rest;
};

// The text without our fields; a block that would hold only `last_updated` goes, with the empty line below it.
const strip = (text) => {
  const next = OURS.slice(1).reduce((now, key) => reset(now, key, null), text), file = parse(Buffer.from(next));
  return file.head.every((line) => !line.trim() || line.startsWith('last_updated:')) ? file.bom + file.rest.replace(/^---(\r?\n){0,2}/, '') : next;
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
// Paths of a row; the folders behind "outside" are no paths of it.
const tokens = (cell) => [...cell.replace(/\boutside( and|,)?(( and|,)? `[^`]+`)+/g, '').matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const WORDS = { agent: /\bagents\b/, skill: /\bskills\b/, command: /\bcommands\b/, style: /\boutput styles\b/, rule: /\brules\b/, convention: /\bconvention documents\b/, linked: /\blinks? to\b/, other: /\bother documentation\b/ };

// Days for a file by the installed table: the longest path that names it, else the row of its kind. Text = why it gets no fields.
function daysOf(rows, path, kind, asked) {
  const named = rows.filter(([cell]) => !WORDS.other.test(cell)).flatMap((row) => tokens(row[0]).filter((t) => pattern(t).test(path)).map((t) => [t.length, row])).sort((a, b) => b[0] - a[0])[0]?.[1];
  const row = named ?? rows.find(([cell]) => WORDS[kind]?.test(cell.replace(/`[^`]*`/g, '')));
  if (!row) return 'its kind has no row in the table of freshness.md';
  if (!(kind === 'other' && asked) && row[2] && !/^always/i.test(row[2])) return `the table of freshness.md says "${row[2]}"`;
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
const madeBy = (text) => start(text, 40).map((line) => /generated_by\W{1,4}(brew(?:code|doc|tools):[\w-]+)/.exec(line)?.[1]).find(Boolean) ?? '';
// Files of a setup; the agents of a team, their refs and the three convention documents hold the project's own knowledge.
const isKit = (path, by) => Boolean(by) && !(/:teams(-setup)?$/.test(by) && ['agent', 'refs'].includes(kindOf(path))) && !(/:convention(-setup)?$/.test(by) && kindOf(path) === 'convention');
const isGenerated = (text) => start(text, 10).some((line) => !/generated_by/.test(line) && ((/^\s*<!--/.test(line) && /generated|do not edit/i.test(line))
  || /^[\s>*_#/]*(this (file|document|page) (is|was) (auto-?|automatically )?generated|(auto-?|automatically )?generated (by|from|with|file)|(auto-?|automatically )?generated\b.*\b(do not|don't|never)\b.*\bedit|do not edit)/i.test(line)));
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
// Folders that a product ships: `plugins` hold a manifest, `skills` a SKILL.md outside the folders of the tools.
function shippedFolders(paths) {
  const of = (rx) => new Set(paths.filter((path) => rx.test(path)).map((path) => path.replace(rx, '') || '.'));
  const plugins = of(/(^|\/)(\.(claude|codex)-plugin\/plugin\.json|gemini-extension\.json)$/);
  // A manifest in the root: only the folders that a host loads. Files that it names are found like in every JSON file.
  if (plugins.delete('.')) ['agents', 'commands', 'output-styles', 'skills'].forEach((folder) => plugins.add(folder));
  return { plugins, skills: of(/(^|\/)SKILL\.md$/) };
}
// The project's own instructions beside a SKILL.md in the root are not shipped.
const isBelow = (folders, path) => path.split('/').some((_, i, parts) => folders.has(parts.slice(0, i).join('/') || '.') && (i > 0 || !kindOf(path)));
const inTool = (path) => /(^|\/)\.(claude|codex|agents)\//.test(path);
const isDocs = (path) => /(^|\/)(docs?|documentation)\//i.test(path);
const DATE = /(^|\D)(19|20)\d\d([-_.]?)(0[1-9]|1[0-2])\3(0[1-9]|[12]\d|3[01])(\D|$)/;
const OURS = ['last_updated', 'update_every', 'update_mode', 'update_compress', 'update_protocol'];
const CLASSES = [
  [/\bsetup copies\b/, 'belong to a setup, its upgrade renews them', (f) => isKit(f.path, madeBy(f.text)) || isCopied(f.text)],
  [/\bscript generates\b/, 'generated, the next run overwrites them', (f) => isGenerated(f.text)],
  [/\bscript generates\b/, 'installed by skills-lock.json, its next update overwrites them', (f, { locked }) => locked(/(?:^|\/)\.(?:claude|codex|agents)\/skills\/([^/]+)\//.exec(f.path)?.[1])],
  [/\bplugin ships\b/, 'shipped by a plugin', (f, { shipped }) => isBelow(shipped.plugins, f.path)],
  [/\bskills outside\b/, 'part of a skill that this project ships', (f, { shipped }) => !inTool(f.path) && isBelow(shipped.skills, f.path)],
  [/\bREADME\b/, 'public texts, people see the frontmatter', (f) => !kindOf(f.path) && (/^readme([-_.]|$)/i.test(basename(f.path)) || /^(SECURITY|CONTRIBUTING|CONTRIBUTORS|GOVERNANCE|CODE_OF_CONDUCT|SUPPORT|MAINTAINERS|AUTHORS|PRIVACY)([-_.]|$)/.test(basename(f.path)))],
  [/\bpublished pages\b/, 'published pages and posts, a build or people see their header', (f, { top }) => !kindOf(f.path) && (/(^|\/)(_?posts?|blogs?|articles?)\//i.test(f.path) || isPage(top, f.path, f))],
  [/\bchangelogs\b/, 'changelogs', (f) => !kindOf(f.path) && /^(changelog|changes|history)([-_.]|$)/i.test(basename(f.path))],
  [/\brelease notes\b/, 'release notes', (f) => !kindOf(f.path) && /^(releases?\.|release[-_. ]?notes)/i.test(basename(f.path))],
  [/\brecords\b/, 'records, letters, reports: true for their day', (f) => (kindOf(f.path) ? f.kind !== 'memory' && DATE.test(basename(f.path)) : DATE.test(f.path) || /(^|\/)(archived?|_archive|reports?|research|incidents|adrs?|decisions|letters?)\/|(^|[/_-])(letter|report)s?\.md$/i.test(f.path))],
  [/\bfrontmatter of another tool\b/, 'their frontmatter belongs to another tool', (f) => !kindOf(f.path) && !inTool(f.path) && [...(f.keys?.keys() ?? [])].some((key) => !OURS.includes(key))],
];
function neverOf(rows, f, facts) {
  for (const [cell, why = ''] of rows) {
    const hit = tokens(cell).find((t) => pattern(t).test(f.path) && t !== '.claude-plugin/');
    if (hit) return `under Never: \`${hit}\`${why && `, ${why}`}`;
    const kind = CLASSES.find(([words, , test]) => words.test(cell) && test(f, facts));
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

// Lines of a workflow that only watch for changes: an item of a path filter, the arguments of a Git comparison.
const WATCHED = /^\s*- *["']?[\w./-]+\.md["']?\s*$|^.*(\bgit diff\b|\$\(changed ).*$/gm;
// Files whose exact bytes or name something else relies on: path -> why. One search for all of them per question.
function reliedOn(top, files, never) {
  const out = new Map(), row = (words) => never.some(([cell]) => words.test(cell));
  const holders = (patterns, ...where) => (patterns.length ? git(top, ['grep', '-IlzF', '-f', '-', '--', ...where], [0, 1], patterns.join('\n')) : '').split('\0').filter(Boolean).map((path) => [path, readFileSync(join(top, path), 'utf8')]);
  if (row(/\bchecksum\b/)) {
    const sums = files.map((f) => [f.path, createHash('sha256').update(f.bytes).digest('hex')]);
    for (const [holder, text] of holders(sums.map(([, sum]) => sum), '.')) for (const [path, sum] of sums) if (path !== holder && text.includes(sum)) out.set(path, `${holder} holds their checksum`);
  }
  if (row(/\bpublished pages\b/)) {
    const documents = new Set(files.filter((f) => !kindOf(f.path)).map((f) => f.path)), workflows = ['.github/workflows', '.gitlab-ci.yml', '.circleci'];
    for (const [holder, text] of holders([...new Set([...documents].map((path) => basename(path)))], ...workflows, '*.json', ':(exclude,glob)**/.claude/**', ':(exclude,glob)**/.codex/**', ':(exclude,glob)**/.agents/**')) {
      const names = holder.endsWith('.json') ? [...text.matchAll(/"([^"\\\n]+\.md)"/gi)].map((m) => m[1]) : text.replace(/(^|\s)#.*$/gm, '').replace(WATCHED, '').match(/[\w./-]+\.md\b/gi) ?? [];
      for (const name of names) for (const path of [join(name), join(dirname(holder), name)]) if (documents.has(path)) out.set(path, `${holder} publishes or checks them`);
    }
  }
  return out;
}

// Every file that takes part or could: { path, kind, state: has | new | out, why, days, date, mode }. `ask` = patterns the user named.
const MANY = 100;
function survey(top, instruction, ask = [], extra = []) {
  const { days, never } = split(instruction), rows = { days: cells(days), never: [...extra.map((t) => [`\`${t}\``, 'left out by the user']), ...cells(never)] };
  const listed = git(top, ['ls-files', '-z']).split('\0').filter(Boolean), tracked = new Set(listed.filter((path) => path.endsWith('.md'))), nfc = new Set([...tracked].map((p) => p.normalize()));
  const locks = listed.filter((path) => basename(path) === 'skills-lock.json').map((path) => read(join(top, path))?.toString() ?? '');
  const facts = { top, shipped: shippedFolders(listed.filter((path) => basename(path) !== 'SKILL.md' || !inTool(path))), locked: (name) => Boolean(name) && locks.some((text) => text.includes(`"${name}"`)) };
  const all = [...tracked, ...[...KNOWN_FILES, ...KNOWN_FOLDERS].flatMap((path) => walk(top, path)).filter((p) => !nfc.has(p.normalize()))].filter((p) => lstatSync(join(top, p), { throwIfNoEntry: false }));
  const isAsked = (path) => ask.some((rx) => rx.test(path));
  const look = (path, kind) => {
    const f = { path, kind, state: 'out', why: '' }, out = (why) => Object.assign(f, { why }), document = ['linked', 'other'].includes(kind);
    if (isLink(top, path)) return out('links, their targets count');
    const bytes = readFileSync(join(top, path));
    Object.assign(f, { bytes, text: bytes.toString('utf8') }, parse(bytes));
    const seen = readFields(f.text), has = Boolean(seen), no = neverOf(rows.never, f, facts);
    f.source = !no && !f.bad;
    if (has && !no) return Object.assign(f, { state: 'has', ...seen });
    if (no) return Object.assign(f, { why: no, clash: seen });
    if (kind === 'part') return out('skill files other than SKILL.md and references/');
    if ((document ? /(^|\/)(tests?|__tests__|fixtures?|test-?data)\//i : /(^|\/)(fixtures?|test-?data)\//i).test(path)) return out('tests and fixtures');
    if (document && /(^|\/)(vendor|third[-_]party)\/|(^|\/)(licen[cs]e|copying|notice)\b/i.test(path)) return out('licenses and texts of others');
    // What is copied from: a folder above, a name that ends so, in a skill only below references/.
    const from = `/${inTool(path) ? `${path.replace(/(^|\/)\.(claude|codex|agents)\/.*$/, '$1')}${/\/references\/(.*)$/.exec(path)?.[1] ?? ''}` : path}`;
    if (/[/_-]templates?\/|[/._-](template|example|sample)s?\.md$/i.test(from)) return out('templates, the header would land in every copy');
    if (f.bad) return out(f.bad);
    if (f.keys?.has('update_every')) return out('its update_every is spelled in a way the hook does not read');
    if (kind === 'agent' && !f.keys?.has('name')) return out('no agent for Claude Code without a name in the frontmatter');
    if (document && !isAsked(path) && path.includes('/') && !isDocs(path)) return out('linked, but outside the root and the documentation folders: name them to add them');
    const limit = daysOf(rows.days, path, kind, isAsked(path));
    return typeof limit === 'string' ? out(limit) : Object.assign(f, { state: 'new', days: limit, compress: document && !inTool(path) ? 'standard' : undefined });
  };
  const files = all.filter((p) => kindOf(p)).map((p) => look(p, kindOf(p))), known = new Map(files.map((f) => [f.path, f]));
  const add = (path, kind) => { if (!known.has(path)) { known.set(path, look(path, kind)); files.push(known.get(path)); } };
  for (const f of files.filter((x) => x.source)) for (const targets of linksOf(f.path, f.text)) { const hit = targets.find((t) => tracked.has(t)); if (hit && hit !== TEXT) add(hit, 'linked'); }
  for (const path of all) if ((isAsked(path) || isDocs(path)) && path !== TEXT) add(path, 'other');
  // A document with the field was asked for once, wherever it stands.
  for (const path of git(top, ['grep', '-lzE', '^update_every:', '--', '*.md'], [0, 1]).split('\0').filter(Boolean)) if (!known.has(path) && !isLink(top, path) && readFields(readFileSync(join(top, path), 'utf8'))) add(path, 'other');
  const isNew = (f) => f.state === 'new', leave = (some, why) => some.forEach((f) => Object.assign(f, { state: 'out', why: typeof why === 'string' ? why : why(f) }));
  const relied = reliedOn(top, files.filter(isNew), rows.never);
  leave(files.filter((f) => isNew(f) && relied.has(f.path)), (f) => relied.get(f.path));
  const unlinked = files.filter((f) => f.kind === 'other' && isDocs(f.path) && f.state !== 'out');
  if (unlinked.length > MANY) leave(unlinked.filter((f) => isNew(f) && !isAsked(f.path)), `${unlinked.length} documents that nothing links to, more than ${MANY}: name files or a folder to add them`);
  const fresh = files.filter(isNew), born = commits(top, fresh.map((f) => f.path));
  for (const f of fresh) Object.assign(f, { date: field(f, 'last_updated') || born.get(f.path) || day(statSync(join(top, f.path)).mtime) });
  if (fresh.length && born.size) {
    const once = new Set(git(top, ['--literal-pathspecs', 'log', '--no-renames', '-Supdate_every:', '--format=', '--name-only', '-z', '--', ...fresh.map((f) => f.path)]).split('\0').map((p) => p.trim()).filter(Boolean));
    leave(fresh.filter((f) => once.has(f.path) && !isAsked(f.path)), 'somebody took the field out earlier; name the file to add it again');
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
  const all = groupBy(files, (f) => folderOf(f.path)), rows = groupBy(files.filter((f) => f.state === 'has'), (f) => [folderOf(f.path), f.mode, f.days].join('\0'));
  // A nested CLAUDE.md in every other folder would give a row each: from six on they share one.
  const alike = groupBy([...rows].filter(([, some]) => some.length === 1 && some[0].kind === 'memory' && !/^\.(claude|codex|agents)\//.test(some[0].path)), ([key, [f]]) => [basename(f.path), ...key.split('\0').slice(1)].join('\0'));
  const shared = [...alike].filter(([, list]) => list.length > 5), gone = new Set(shared.flatMap(([, list]) => list.map(([key]) => key)));
  const merged = shared.map(([key, list]) => { const [name, mode, days] = key.split('\0'); return `| ${list.length} folders: ${few(list.map(([k]) => k.split('\0')[0]))} | their ${name} | ${mode} | ${days} |`; });
  return ['| Folder | Files | Mode | Days |', '|---|---|---|---|', ...merged, ...[...rows].filter(([key]) => !gone.has(key)).map(([key, some]) => {
    const [folder, mode, days] = key.split('\0'), names = (list) => few(list.map((f) => f.path.slice(folder === './' ? 0 : folder.length)), 12), total = all.get(folder), rest = total.filter((f) => !some.includes(f));
    const what = !rest.length ? (total.length === 1 ? names(some) : `all ${total.length} files`) : rest.length < some.length && some.length > 5 ? `${some.length} of ${total.length}, without ${names(rest)}` : `${some.length} of ${total.length}: ${names(some)}`;
    return `| ${folder} | ${what} | ${mode} | ${days} |`;
  })];
}
function report(top, files) {
  const has = files.filter((f) => f.state === 'has'), lines = has.length ? ['', ...table(files), ''] : ['No file has the fields.'];
  const why = groupBy(files.filter((f) => f.state === 'out'), (f) => f.why);
  if (why.size) lines.push('Left out:', ...[...why].map(([reason, list]) => `- ${few(list.map((f) => f.path))} (${reason})`));
  if (has.length) lines.push(`Overdue now: ${count(has.filter((f) => overdue(f) >= 0).length, 'file')}. A check comes at the end of a long task in auto mode when a file is 3 days over; files with uncommitted changes wait.`);
  for (const f of files.filter((x) => x.clash)) lines.push(`OPEN ${f.path} has the fields, but stands under Never: ${f.clash.mode === 'notify' || (f.clash.skill && skillGap(top, f.clash.skill)) ? `no check takes them out, because Claude is never told to check it (${f.clash.mode}). Take the fields or the row out` : 'the next check takes them out. Not wanted? Take the row out'}`);
  const by = (key, some) => [...groupBy(has.filter(some), key)].map(([value, list]) => [value, few(list.map((f) => f.path))]), fix = '--change --files <them> --how auto';
  for (const [skill, paths] of by((f) => f.skill, (f) => f.skill && skillGap(top, f.skill))) lines.push(`OPEN skill:${skill} ${skillGap(top, skill)}: Claude checks nothing, one line tells you what is due: ${paths}. ${fix}`);
  for (const [raw, paths] of by((f) => f.raw, (f) => f.raw && f.mode === 'notify' && f.raw !== 'notify')) lines.push(`OPEN update_mode "${raw}" is unknown and counts as notify: ${paths}. ${fix}`);
  for (const [, paths] of by(() => '', (f) => overdue(f) === Infinity)) lines.push(`OPEN no readable last_updated, counts as overdue: ${paths}`);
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
  if (o.change ? !o.how && !o.days : o.days !== undefined) return usage('--change needs --how or --days; --days needs --change');
  if (o.days !== undefined && !(/^\d+$/.test(o.days) && Number(o.days) >= 5 && Number(o.days) <= 14)) return usage('--days is 5 to 14; another number only by hand, in update_every of the file');
  try { return run(mode, { ...o, files: listed(o.files), never: listed(o.never) }); } catch (error) { console.log(`FAIL ${error.message}`); return 1; }
}

function run(mode, o) {
  const given = resolve(o.root), config = profile();
  if (!statSync(given, { throwIfNoEntry: false })?.isDirectory()) refuse(`${given} is not a folder`);
  const top = git(given, ['rev-parse', '--show-toplevel'], [0, 128]).replace(/\r?\n$/, '') || refuse(`${given} is in no Git repository: the check at the end of a turn needs one, nothing written`);
  if (isProfile(top, homedir(), config)) refuse(`${top} is a home or profile folder, not a project`);
  const at = (path) => join(top, path), asset = readFileSync(ASSET, 'utf8'), globalPath = globalText(config), short = (path) => (path.startsWith(`${homedir()}${sep}`) ? `~${path.slice(homedir().length)}` : path);
  // Two names of one file, CLAUDE.md as a link to AGENTS.md for example, are one home.
  const single = (paths) => paths.filter((path, i) => !existsSync(path) || paths.findIndex((p) => existsSync(p) && realpathSync(p) === realpathSync(path)) === i);
  const place = (path, line, homes) => ({ path, line, homes: single(homes), live: existsSync(path), parked: existsSync(path + OFF) });
  const project = place(at(TEXT), LINE(`\`${TEXT}\``), [...HOMES, LOCAL].map(at)), world = place(globalPath, LINE(`the project's \`${TEXT}\`, else \`${short(globalPath)}\`,`), [join(config, 'CLAUDE.md')]);
  const empty = project.parked && !statSync(project.path + OFF).size, here = project.live || (project.parked && !empty);
  // With the global install a plain run only adds fields; only a named place installs the project too.
  const fieldsOnly = mode === 'install' && !o.scope && !o.line && !here && world.live;
  const scope = o.scope ?? (fieldsOnly || (!here && world.live && ['status', 'upgrade'].includes(mode)) ? 'global' : 'project'), place1 = scope === 'global' ? world : project;
  const show = (path) => (path.startsWith(top + sep) ? relative(top, path) : short(path)), say = (...lines) => lines.forEach((line) => console.log(line));
  const steps = [], step = (line, act) => steps.push({ line, act }), linesOf = (p) => p.homes.map((h) => [h, whose(h, p.line)]).filter(([, who]) => who);
  const isClean = (path) => { const r = spawnSync('git', ['cat-file', '--filters', `HEAD:./${relative(top, path)}`], { cwd: top, maxBuffer: 2 ** 27 }); return r.status === 0 && r.stdout.equals(readFileSync(path)); };
  say(`project=${top}${realpathSync(given) === realpathSync(top) ? '' : ` (started in ${relative(realpathSync(top), realpathSync(given))}, it counts for the whole repository)`}`);
  // Runs the steps; one that fails names what was already changed. A step that returns false did nothing.
  const finish = () => {
    const done = [], show1 = () => done.filter((s) => s.line && !s.quiet).forEach((s) => say(`${o.apply ? 'DID' : 'WILL'} ${s.line}`));
    for (const s of steps) {
      try { if (!o.apply || s.act() !== false) done.push(s); } catch (error) {
        refuse(`${error.message} (${s.line || s.what}). ${done.length ? `Changed before that: ${few(done.map((d) => d.line).filter(Boolean), 200)}` : 'Nothing was changed before that'}. Remove the cause and run the same call again`);
      }
    }
    if (!steps.some((s) => s.line)) say('nothing to change');
    show1();
    return done;
  };
  const renewed = (path, was, next) => putOver(path, was, next) || refuse(`${show(path)} changed while this ran`);
  // The text that counts here: the project's own, else the global one, else the shipped one.
  const text = readFileSync(here && scope === 'project' ? (project.live ? project.path : project.path + OFF) : world.live ? world.path : ASSET, 'utf8');

  if (mode === 'status') {
    [project, world].forEach((p, i) => {
      const file = p.live ? p.path : p.path + OFF, homes = linesOf(p);
      const state = p.parked ? (i === 0 && empty ? 'switched off here' : 'disabled') : p.live ? 'installed' : 'none';
      const behind = p.live && newer(cv(split(asset).stamp), cv(split(readFileSync(file, 'utf8')).stamp)) ? ', behind: upgrade' : '';
      say(`${i ? 'global' : 'project'}: ${state}${behind}${state === 'none' ? '' : `, line ${homes.map(([h, who]) => `${who === 'ours' ? 'in' : 'in your words in'} ${show(h)}`).join(' and ') || 'nowhere'}`}`);
    });
    const files = survey(top, text), fresh = files.filter((f) => f.state === 'new');
    say(...report(top, files));
    if (fresh.length) say(`Without fields: ${count(fresh.length, 'file')}: ${few(fresh.map((f) => f.path))}`);
    say(`next: ${!here && !world.live ? (empty ? 'nothing, it is switched off' : 'install') : project.parked ? 'enable' : fresh.length ? 'install, for the files without fields' : 'nothing to do'}`);
    return 0;
  }
  if (mode === 'upgrade') {
    const file = [place1.path, place1.path + OFF].find((p) => existsSync(p) && statSync(p).size) ?? refuse(`not installed: no ${show(place1.path)}`), bytes = readFileSync(file), old = bytes.toString('utf8');
    const { text: next, kept } = renew(old, asset);
    if (next !== old) step(`renew ${show(file)}`, () => renewed(file, bytes, next));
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
    const lines = linesOf(place1), file = [place1.path, place1.path + OFF].filter((p) => existsSync(p) && statSync(p).size);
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
  if (fieldsOnly && empty) refuse('it is switched off in this project: run enable first');
  if (scope === 'global' && world.parked) refuse(`the global install is disabled: run enable --scope global first`);
  const never = o.never.map((t) => (/[`|\n]/.test(t) ? refuse(`"${t}" is no path`) : t)).filter((t) => !cells(split(text).never).some(([cell]) => tokens(cell).includes(t)));
  if (o.never.length && fieldsOnly) refuse(`only the global install is here: add its row with --scope global, or install this project first with --scope project`);
  const asked = o.files.map(pattern), files = survey(top, text, asked, never), taken = (f) => !asked.length || asked.some((rx) => rx.test(f.path));
  for (const [i, t] of o.files.entries()) if (!files.some((f) => asked[i].test(f.path))) say(`NO-FILE ${t}: no Markdown file that Git tracks or Claude Code loads`);
  const sync = !o.apply || o.how === 'recommended' ? syncFiles(top) : 'none', how = o.how ?? 'auto', name = how.startsWith('skill:') && how.slice(6);
  if (o.how === 'recommended' && typeof sync === 'string') refuse(`/memory-sync cannot take files here (${sync})`);
  if (name && skillGap(top, name)) refuse(`skill ${name} ${skillGap(top, name)}`);
  const fresh = o.change ? [] : files.filter((f) => f.state === 'new' && taken(f)), left = files.filter((f) => f.state === 'new' && !fresh.includes(f));
  const edits = [], edit = (f, next, line) => {
    const old = { ...f }, e = { f, line };
    Object.assign(f, readFields(next) ?? {}, line.startsWith('take') ? { clash: false } : { state: 'has' });
    steps.push({ line: `${line} ${f.path}`, quiet: line.startsWith('add'), act: () => putOver(at(f.path), old.bytes, next) || (Object.assign(f, old, { late: true }), false) });
    edits.push(e);
  };
  for (const f of files.filter((x) => x.clash && !x.bad && never.some((t) => pattern(t).test(x.path)))) edit(f, strip(f.text), 'take the fields out of');
  const wish = (f) => (o.how === 'recommended' ? (sync.has(f.path) ? 'skill:memory-sync' : 'auto') : how);
  for (const f of o.change ? files.filter((x) => x.state === 'has' && !x.bad && taken(x)) : []) {
    let next = f.text;
    if (o.how) next = reset(next, 'update_mode', wish(f) === 'auto' ? null : wish(f));
    if (o.days) next = reset(next, 'update_every', `${o.days}d`);
    if (next !== f.text) edit(f, next, 'change');
  }
  for (const f of fresh) {
    const readUntil = f.kind === 'convention' && /:convention(-setup)?$/.test(madeBy(f.text)) && field(f, 'last_updated');
    edit(f, withFields(f, [['last_updated', `"${f.date}"`], ['update_every', `${f.days}d`], ...(wish(f) === 'auto' ? [] : [['update_mode', wish(f)]]), ...(f.compress ? [['update_compress', f.compress]] : []),
      ...(readUntil ? [['code_read', `"${readUntil}"`]] : [])]), 'add the fields to');
  }
  const open = [], wrote = [], first = !place1.live, homes = linesOf(place1);
  const home = scope === 'global' ? place1.homes[0] : o.line === 'local' ? at(LOCAL) : HOMES.map(at).find((h) => existsSync(h));
  // Once installed, a line that is gone was taken out by somebody; only a named place brings it back.
  if (!homes.length && (first || o.line)) {
    if (!home) open.push('no CLAUDE.md or AGENTS.md: new files get no fields by themselves. Create one, then run install --line project');
    else if (scope === 'project' && existsSync(home) && !realpathSync(home).startsWith(realpathSync(top) + sep)) open.push(`${show(home)} is a link out of the project: the rule line was not added`);
    else { step(`add the rule line to ${show(home)}`, () => lineIn(home, place1.line)); if (scope === 'project') wrote.push(`${show(home)} (rule line)`); }
  } else if (!homes.length) open.push('the rule line was taken out and stays out: --line project or local brings it back');
  const before = first ? null : readFileSync(place1.path);
  let mine = before?.toString('utf8') ?? asset;
  if (never.length) {
    const parts = split(mine).parts.find((p) => p.part === 'never') ?? refuse(`${show(place1.path)} has no table under Never`), last = parts.lines.at(-1), eol = /\r\n/.test(mine) ? '\r\n' : '\n';
    mine = mine.replace(last, () => [last, ...never.map((t) => `| \`${t}\` | left out by the user |`)].join(eol));
  }
  if (scope === 'project' && empty) step(`delete the empty ${TEXT}${OFF}`, () => rmSync(project.path + OFF));
  // Last of all: without this file the hook is silent, so half an install does nothing.
  if (first || never.length) { step(`write ${show(place1.path)}`, () => (first ? put(place1.path, mine) : renewed(place1.path, before, mine))); if (scope === 'project') wrote.push(TEXT); }
  if (steps.length && existsSync(at('.claude/setup-skip.txt'))) steps.push({ line: '', what: 'update .claude/setup-skip.txt', act: () => noteSkip(top, ID) });
  if (!o.apply) {
    const kinds = [...groupBy(fresh, (f) => f.kind)].map(([kind, list]) => (kind === 'memory' ? few(list.map((f) => f.path), 4) : count(list.length, KINDS[kind])));
    say(`NEW ${count(fresh.length, 'file')}${kinds.length ? `: ${kinds.join(', ')}` : ''}`, `MEMORY-SYNC ${typeof sync === 'string' ? sync : `takes ${(fresh.length ? fresh : files.filter((f) => f.state === 'has')).filter((f) => sync.has(f.path)).length} of ${fresh.length ? 'them' : 'the files that have the fields'}`}`);
  }
  const done = finish(), added = done.filter((s) => s.quiet).length, late = edits.filter(({ f }) => f.late), changed = edits.length - late.length;
  if (added) say(`${o.apply ? 'ADDED' : 'WILL ADD'} the fields to ${count(added, 'file')}`);
  say(...report(top, files));
  if (left.length) say(`Without fields: ${count(left.length, 'file')}: ${few(left.map((f) => f.path))}`);
  if (late.length) open.push(`${few(late.map(({ f }) => f.path))}: changed while this ran, left alone. Run it again`);
  if (o.apply && (changed || wrote.length)) open.push(`run the project's own checks of its instruction files, then commit ${[changed && count(changed, 'file'), ...wrote].filter(Boolean).join(', ')}`);
  if (o.apply && scope === 'project' && existsSync(project.path) && git(top, ['check-ignore', '--no-index', TEXT], [0, 1])) open.push(`Git ignores ${TEXT}: git add -f ${TEXT}, else a clone has the fields but nobody checks them`);
  open.forEach((line) => say(`OPEN ${line}`));
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
