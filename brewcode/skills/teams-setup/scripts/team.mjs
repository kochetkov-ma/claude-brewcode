#!/usr/bin/env node
// Bookkeeping of /brewcode:teams-setup, run from the project root. Nothing is written without --apply.
// Exit code: 0 done, 1 `FAIL` lines, 2 wrong usage.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = `usage: team.mjs list | owners <agent>... | verify <team>
       team.mjs init <team> --guard required|legacy-absent --reports <dir> [--apply]  (stdin: name|domain|mission)
       team.mjs upgrade <team> [--apply] [--drop-trace]
       team.mjs enable|disable|remove <team> [--apply]; remove --undo: only what init wrote`;
const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEAMS = '.claude/teams';
const AGENTS = '.claude/agents';
const OURS = 'brewcode:teams-setup';
const GUARD = 'intent-guard';
const GUARD_ROW = `| ${GUARD} | review only | Compares what was asked with what was delivered |`;
// Agents another setup ships under a fixed name, whatever stamp the file carries.
const RESERVED = new Map([['task-tracker', 'brewtools:task-board-setup'], [GUARD, 'brewcode:superreview-setup']]);

const AGENT_ID = /^[a-z0-9][a-z0-9-]*$/;
const TEAM_ID = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
const SEPARATOR = /^\|\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|$/;
const CONTRACT = /^## Shared Agent Contract\s*$/m;
const UNFILLED = /\{(?:TEAM_NAME|PLUGIN_VERSION|LAST_UPDATED|REPORT_ROOT)\}/;

export const SHIPPED = { // every line ever shipped; append the hash of each new or changed template line, never remove one
  accept: ['6d55108323', '202faf6e03', '43ff7eeafe', '233ae2b1d6', '61c9b2f7d2', 'e09ffcf16d'],
  build: ['78b15f3b26', '34b62c67b9', 'd28099cb19', 'ad2c7c5854'],
  facts: ['4ecd354093'],
  return: ['95e79ed9c2', '0b64ae73ec', '56af26846d', '628b53f801', '92d3f7bcd7', '715a91f60e', 'ca15138c37'],
  git: ['1a3f361074'],
  guard: ['aa9115879f', '012a742d44'],
  drop: ['4ab2c9fab9', 'aa839faee6', '7af33db8a9', '19aed6b7e2', '6b72f51257', '0a8fa1d291', '94cc912378',
    'bc7c14eab7', 'aa47bc8edf', '2aa8648fff', '9b7d5ffaa9', 'a013adc783', '2f75925a27'],
};
const TOPICS = new Map(Object.entries(SHIPPED).flatMap(([topic, hashes]) => hashes.map((hash) => [hash, topic])));

// Header rows older versions wrote and nobody reads. A value of another shape is the owner's and stays.
const RETIRED = {
  Created: /^\d{4}-\d\d-\d\d$/, Agents: /^\d+$/, 'Agent defaults': /^active;[\d-]+;domain;[\d.]+$/, Project: /^\//,
};

class Stop extends Error {
  constructor(lines, rc = 1) { super(); this.lines = [lines].flat(); this.rc = rc; }
}
const stop = (lines, rc) => { throw new Stop(lines, rc); };

const today = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};
const newer = (a, b) => /^\d/.test(a) && a.localeCompare(b, 'en', { numeric: true }) > 0;
const clip = (line) => (line.trim().length > 120 ? `${line.trim().slice(0, 117)}...` : line.trim());
const lstat = (path) => fs.lstatSync(path, { throwIfNoEntry: false });
const names = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);
const read = (path) => fs.readFileSync(path, 'utf8');
const teamFile = (team) => `${TEAMS}/${team}/team.md`;
const liveFile = (id) => `${AGENTS}/${id}.md`;
const parkedFile = (id) => `${AGENTS}/${id}.md.disabled`;
const headerRow = (key) => new RegExp(`^(\\|\\s*${key}\\s*\\|\\s*)([^|]*?)(\\s*\\|[^]*)$`, 'i');
const header = (text, key) => text.split('\n').find((l) => headerRow(key).test(l))?.match(headerRow(key))[2];
const fill = (template, values) => template.replace(/\{([A-Z_]+)\}/g, (token, key) => values[key] ?? token);

const hash = (line, team) => createHash('sha256').update(line.trimEnd()
  .replaceAll(`${TEAMS}/${team}`, `${TEAMS}/{TEAM_NAME}`)
  .replace(/`[\w./-]+\/YYYYMMDD/, '`{REPORT_ROOT}/YYYYMMDD')).digest('hex').slice(0, 10);
export const topicOf = (line, team) => TOPICS.get(hash(line, team));

function versions(skill) {
  const find = (file, re) => (fs.existsSync(file) && re.exec(read(file))?.[1])
    || stop(`no version in ${file}: broken plugin install, nothing written`);
  return {
    plugin: find(join(skill, '../../.claude-plugin/plugin.json'), /"version"\s*:\s*"(\d+\.\d+\.\d+)"/),
    content: find(join(skill, 'SKILL.md'), /content_version=(\d+\.\d+\.\d+)/),
  };
}

// Unquoted or badly quoted values with which Claude Code 2.1.354 drops the agent (probed); one line that holds `: ` it repairs itself.
const isDropped = (value, oneLine) => /^(?:\[[^\]]*\]|\{[^}]*\}|true|false)$/i.test(value) || (value !== '' && !Number.isNaN(Number(value)))
  || (/^["']|^[-?] |: |:$/.test(value) && !(oneLine && value.includes(': ')));
function scalar(head, key) {
  const lines = head.split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith(`${key}:`));
  if (at < 0) return { value: '', dropped: false };
  const next = lines.findIndex((l, i) => i > at && /^\S/.test(l));
  const parts = [lines[at].slice(key.length + 1), ...lines.slice(at + 1, next < 0 ? undefined : next)].map((l) => l.trim()).filter(Boolean);
  const raw = parts.join(' ');
  if (/^[|>]/.test(raw)) return { value: raw.replace(/^\S+\s*/, ''), dropped: false };
  const quoted = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)')(?:\s+#.*)?$/.exec(raw);
  if (quoted) return { value: (quoted[1] ?? quoted[2]).trim(), dropped: false };
  const value = raw.replace(/(^|\s+)#.*$/, '').replace(/^(?:~|null)$/i, '');
  return { value, dropped: isDropped(value, parts.length < 2) };
}

export function readProfile(text) {
  const m = /^\uFEFF?---[ \t]*\r?\n([^]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  return m && {
    head: m[1], body: text.slice(m[0].length), name: scalar(m[1], 'name').value,
    description: scalar(m[1], 'description'), generatedBy: scalar(m[1], 'generated_by').value,
  };
}

// Rows of `## Agents` (or `## Domain agents`), column 1 = agent; null when there is no readable table.
function roster(text) {
  const lines = text.split('\n').map((l) => l.trim());
  let readable = false;
  const rows = [];
  for (let i = lines.findIndex((l) => /^## (?:Domain )?agents\b/i.test(l)) + 1; i > 0 && i < lines.length && !lines[i].startsWith('## '); i++) {
    if (SEPARATOR.test(lines[i])) readable = true;
    else if (readable && lines[i].startsWith('|') && !SEPARATOR.test(lines[i + 1] ?? '')) {
      const cells = lines[i].split('|').map((c) => c.trim());
      const id = cells[1].replaceAll('`', '');
      if (id) rows.push({ id, at: i, removed: cells[4] === 'removed' });
    }
  }
  return readable ? rows : null;
}

// Folders above, up to the Git top, nearest first: a session started here gets their skills and agents too, not their hooks.
export function foldersAbove(start) {
  const dirs = [];
  for (let dir = start; !fs.existsSync(join(dir, '.git')); dirs.push(dir)) {
    if (dirname(dir) === dir) return [];
    dir = dirname(dir);
  }
  return dirs;
}
// `.claude/setup-skip.txt`: setups that `setup-status apply` leaves alone. Without a reason the line goes: installed again.
export function noteSkip(root, setup, why) {
  // latin1 keeps every byte of the other lines; a list that cannot be read throws and stays.
  const file = join(root, '.claude/setup-skip.txt'), old = fs.existsSync(file) ? fs.readFileSync(file, 'latin1') : '';
  const left = old.replace(new RegExp(`^[ \\t]*${setup}(?:[ \\t].*)?(\\r?\\n|$)`, 'gm'), '');
  const next = why ? `${left}${left && !left.endsWith('\n') ? '\n' : ''}${setup} ${Buffer.from(why).toString('latin1')}\n` : left;
  if (next === old) return;
  fs.mkdirSync(dirname(file), { recursive: true });
  if (next) fs.writeFileSync(file, next, 'latin1'); else fs.rmSync(file);
}
export const teamsIn = (dir) => names(join(dir, TEAMS)).filter((team) => fs.existsSync(join(dir, teamFile(team))));

export function run(argv, { root = process.cwd(), stdin = () => '', skill = SKILL, date = today() } = {}) {
  const out = [];
  const say = (...lines) => out.push(...lines);
  const abs = (path) => join(root, path);
  const has = (path) => Boolean(lstat(abs(path)));
  const teams = () => teamsIn(root);
  const unreadable = (team) => `${teamFile(team)}: no readable "## Agents" table`;

  // The other setup that owns this agent, or ''. The live file decides, else the parked one.
  const foreign = (id) => {
    if (RESERVED.has(id)) return RESERVED.get(id);
    const file = [liveFile(id), parkedFile(id)].map(abs).find((f) => fs.existsSync(f));
    const by = (file && readProfile(read(file))?.generatedBy) || '';
    return by !== OURS && /^[a-z0-9][a-z0-9-]*:[a-z0-9][a-z0-9-]*$/.test(by) ? by : '';
  };

  const named = (team) => TEAM_ID.test(team) || stop(`"${team}" is not a team name (letters, digits, _ and -, no leading dash)`);
  const load = (team) => {
    named(team);
    if (!fs.existsSync(abs(teamFile(team)))) stop(`no team "${team}"; teams here: ${teams().join(', ') || 'none'}`);
    return read(abs(teamFile(team)));
  };

  // All rosters or none: a team we cannot read may own any agent.
  const owners = () => {
    const all = teams().map((team) => [team, roster(read(abs(teamFile(team))))]);
    const bad = all.filter(([, rows]) => !rows).map(([team]) => `${unreadable(team)}, owners unknown`);
    if (bad.length) stop(bad);
    return (id) => all.filter(([, rows]) => rows.some((r) => r.id === id && !r.removed)).map(([team]) => team);
  };

  const refuseSymlink = (team) => {
    const link = [TEAMS, `${TEAMS}/${team}`, teamFile(team)].find((p) => lstat(abs(p))?.isSymbolicLink());
    if (link) stop(`${link} is a symlink: nothing written`);
  };

  // Agents this team may move or delete; one bad id stops the command before any path is built.
  const members = (team) => {
    const rows = (roster(load(team)) ?? stop(unreadable(team))).filter((r) => !r.removed);
    refuseSymlink(team);
    const bad = rows.filter((r) => !AGENT_ID.test(r.id));
    if (bad.length) stop(bad.map((r) => `${teamFile(team)}: "${r.id}" is not an agent id, fix the row; nothing changed`));
    return [...new Set(rows.map((r) => r.id))].filter((id) => {
      if (foreign(id)) say(`KEPT ${id}: belongs to ${foreign(id)}`);
      return !foreign(id);
    });
  };

  const mentions = (pattern, skip = () => false) => [
    'AGENTS.md', 'CLAUDE.md', 'CLAUDE.local.md', '.claude/CLAUDE.md', '.claude/CLAUDE.local.md', '.gitignore',
    ...names(abs(AGENTS)).filter((f) => /\.md(\.disabled)?$/.test(f)).map((f) => `${AGENTS}/${f}`),
    ...names(abs('.claude/rules')).filter((f) => f.endsWith('.md')).map((f) => `.claude/rules/${f}`),
  ].filter((f) => fs.existsSync(abs(f)) && !skip(f)).flatMap((f) => mentionsIn(f, read(abs(f)), pattern));
  const mentionsIn = (file, text, pattern) => text.split('\n')
    .flatMap((l, i) => (pattern.test(l) ? [`MENTION ${file}:${i + 1}: ${l.trim()}`] : []));

  function check(team) {
    const file = teamFile(team);
    const text = load(team);
    const rows = roster(text);
    const cv = header(text, 'Content version') || 'none';
    if (!rows) return { line: `TEAM ${team} agents=? live=? parked=? missing=? cv=${cv}`, fail: [unreadable(team)], warn: [], live: [], parked: [] };
    const fail = [], warn = [], live = [], parked = [], missing = [], seen = new Set();

    const policy = header(text, 'Intent guard');
    const guarded = rows.some((r) => r.id === GUARD);
    if (policy === undefined) warn.push(`${file}: no "Intent guard" row, upgrade adds it`);
    else if (!['required', 'legacy-absent'].includes(policy)) fail.push(`${file}: Intent guard is "${policy}", must be required or legacy-absent`);
    else if ((policy === 'required') !== guarded) fail.push(`${file}: Intent guard is ${policy}, but the roster has ${guarded ? 'an' : 'no'} ${GUARD} row`);
    if (UNFILLED.test(text)) fail.push(`${file}: ${UNFILLED.exec(text)[0]} was never filled in`);
    const size = Buffer.byteLength(text);
    if (size > 3000) warn.push(`${file}: ${size} bytes, over 3000; every agent reads it on every task`);

    const profile = (id, path) => {
      const p = fs.existsSync(abs(path)) && readProfile(read(abs(path)));
      if (!p) { fail.push(`${id}: no frontmatter`); return; }
      const { value, dropped } = p.description;
      const token = UNFILLED.exec(p.head) ?? /<PLUGIN>|<YYYY-MM-DD>|<what it owns, in one line>|<3-6 words a user would say>/.exec(p.head) ?? /\.claude\/teams\/(?:\{TEAM_NAME\}|<team>)/.exec(p.body);
      const bytes = Buffer.byteLength(p.body);
      if (p.name !== id) fail.push(`${id}: frontmatter name is "${p.name}"`);
      if (!value) fail.push(`${id}: empty description`);
      else if (dropped) fail.push(`${id}: Claude Code does not load an agent with the description ${clip(value)}, put the text in double quotes`);
      if (value.length > 400) warn.push(`${id}: description has ${value.length} characters, over 400`);
      if (token) fail.push(`${id}: ${token[0]} was never filled in`);
      if (bytes > 5000) warn.push(`${id}: body has ${bytes} bytes, over 5000`);
      if (CONTRACT.test(text) && !/\bteam\.md\b/.test(p.head + p.body)) warn.push(`${id}: never names team.md, so it misses the shared contract`);
    };
    for (const { id, removed } of rows) {
      if (!AGENT_ID.test(id)) fail.push(`${file}: "${id}" is not an agent id`);
      else if (seen.has(id)) fail.push(`${id}: listed twice`);
      else if (removed) warn.push(`${id}: row with Status removed, counted as absent`);
      else if (id !== GUARD && foreign(id)) warn.push(`${id}: belongs to ${foreign(id)}, not a team member`);
      else {
        const files = [liveFile(id), parkedFile(id)].filter(has);
        if (!files.length) fail.push(`${id}: no file`);
        if (files.length === 2) fail.push(`${id}: ${files.join(' and ')} both exist, keep one`);
        if (id !== GUARD) {
          (!files.length ? missing : files[0] === liveFile(id) ? live : parked).push(id);
          if (files.length === 1) profile(id, files[0]);
        }
      }
      seen.add(id);
    }
    const line = `TEAM ${team} agents=${live.length + parked.length + missing.length} live=${live.length} parked=${parked.length} missing=${missing.length} cv=${cv}`;
    return { line, fail, warn, live, parked };
  }

  function upgrade(team, apply, drop) {
    const own = versions(skill);
    const file = teamFile(team);
    const text = load(team);
    refuseSymlink(team);
    if (!Buffer.from(text).equals(fs.readFileSync(abs(file)))) stop(`${file} is not UTF-8: nothing changed`);
    const eol = text.includes('\r\n') && !/[^\r]\n/.test(text) ? '\r\n' : '\n';
    const before = text.split(eol);
    const lines = [...before];
    const notes = [];

    // 1. Header table: our stamps move, retired rows with our values go, every other row stays.
    const headEnd = () => lines.findIndex((l) => l.startsWith('## '));
    let at = lines.findIndex((l) => SEPARATOR.test(l.trim()));
    if (at < 1 || at > headEnd()) stop(`${file}: no "| Field | Value |" table above the first section, nothing changed`);
    const compact = /^\|\S/.test(lines[at - 1]);
    const find = (key) => lines.findIndex((l, i) => i < headEnd() && headerRow(key).test(l));
    const value = (key) => lines[find(key)]?.match(headerRow(key))[2];
    if (newer(value('Content version') ?? '', own.content)) {
      say(`NOTHING TO DO: ${file} is at content ${value('Content version')}, this plugin ships ${own.content}`);
      return;
    }
    for (const [key, ours] of Object.entries(RETIRED)) {
      if (find(key) < 0) continue;
      if (ours.test(value(key))) lines.splice(find(key), 1);
      else notes.push(`KEEP ${clip(lines[find(key)])}`);
    }
    const policy = value('Intent guard') ?? (roster(text)?.some((r) => r.id === GUARD) ? 'required' : 'legacy-absent');
    const stamps = { Version: own.plugin, 'Content version': own.content, 'Generated by': OURS, 'Last update': date, 'Intent guard': policy };
    for (const [key, want] of Object.entries(stamps)) {
      if (find(key) < 0) lines.splice(at += 1, 0, compact ? `|${key}|${want}|` : `| ${key} | ${want} |`);
      else {
        at = find(key);
        lines[at] = lines[at].replace(headerRow(key), (_, lead, old, tail) => lead + want + tail);
      }
    }

    // 2. Contract: a line we shipped becomes today's line of the same topic, an unknown line is the owner's.
    const top = lines.findIndex((l) => CONTRACT.test(l));
    if (top < 0) notes.push('NOT ADDED contract: team.md has no "## Shared Agent Contract" section');
    else {
      const next = lines.findIndex((l, i) => i > top && l.startsWith('## '));
      const block = lines.slice(top + 1, next < 0 ? lines.length : next);
      const topics = block.map((l) => topicOf(l, team));
      const reports = /`([\w./-]+)\/YYYYMMDD/.exec(block[topics.indexOf('return')])?.[1] ?? '.claude/reports';
      const fresh = new Map(fill(read(join(skill, 'assets/team.md.template')), { REPORT_ROOT: reports }).split('\n')
        .filter((l) => l.startsWith('- ')).map((l) => [topicOf(l, team), l]).filter(([t]) => t !== 'guard' || policy === 'required'));
      const mine = block.filter((l, i) => l.trim() && !topics[i]);
      // `facts` and `git` arrived together with "- " lines: a block that has one and lacks them was trimmed.
      const bulleted = block.some((l, i) => topics[i] && l.startsWith('- '));
      const whole = !mine.length && [...fresh.keys()].every((t) => topics.includes(t) || (!bulleted && ['facts', 'git'].includes(t)));
      const used = new Set();
      const swap = (l, i) => {
        const topic = topics[i];
        // A blank line keeps an owner paragraph from joining our bullet above it.
        if (!topic) return topics[i - 1] && /^[^\s*+-]/.test(l) ? ['', l] : [l];
        if (!fresh.has(topic) || used.has(topic)) return [];
        used.add(topic);
        return [fresh.get(topic)];
      };
      lines.splice(top + 1, block.length, ...(whole ? ['', ...fresh.values(), ''] : block.flatMap(swap)));
      notes.push(...mine.map((l) => `KEEP ${clip(l)}`));
      if (!whole) notes.push(...[...fresh].filter(([t]) => !topics.includes(t)).map(([t, l]) => `NOT ADDED ${t}: ${l}`));
    }

    // Older versions wrote `disabled` into the Status cell; now the file name alone is the state.
    for (const { at: row } of roster(lines.join('\n')) ?? []) lines[row] = lines[row].replace(/^((?:\s*\|[^|]*){3}\|\s*)disabled(?=\s*\|)/, '$1');

    // 3. The trace journal of older versions: nothing writes to it, it goes only with --drop-trace.
    const result = lines.join(eol);
    const undated = (s) => s.replace(/^(\|\s*Last update\s*\|).*$/im, '$1');
    const changed = undated(result) !== undated(text);
    const journal = ['trace-ops.sh', 'trace.jsonl', 'trace.cursor', 'trace-archive.jsonl'].map((f) => `${TEAMS}/${team}/${f}`).filter(has);
    if (!changed && !(drop && journal.length)) say('NOTHING TO DO');
    if (changed) say(`CHANGE ${file}`, ...before.filter((l) => !lines.includes(l)).map((l) => `- ${l}`), ...lines.filter((l) => !before.includes(l)).map((l) => `+ ${l}`), ...notes);
    for (const f of journal) {
      const rows = f.endsWith('.jsonl') ? `${read(abs(f)).split('\n').filter(Boolean).length} rows, ` : '';
      say(`${drop ? 'DELETE' : 'JOURNAL'} ${f} (${rows}${lstat(abs(f)).size} bytes)`);
    }
    const trace = /trace-ops\.sh|trace\.jsonl|trace\.cursor|trace-archive/;
    say(...mentions(trace), ...mentionsIn(file, result, trace));
    if (!apply) return;
    if (changed) fs.writeFileSync(abs(file), result);
    if (drop) for (const f of journal) fs.rmSync(abs(f));
  }

  function toggle(team, enable, apply) {
    const moves = [], conflicts = [];
    for (const id of members(team)) {
      const [from, to] = enable ? [parkedFile(id), liveFile(id)] : [liveFile(id), parkedFile(id)];
      if (has(from) && has(to)) conflicts.push(`${id}: ${from} and ${to} both exist, keep one; nothing moved`);
      else if (has(from)) moves.push([from, to]);
      else if (!has(to)) say(`WARN ${id}: no file, only the row`);
    }
    if (conflicts.length) stop(conflicts);
    say(...(moves.length ? moves.map(([from, to]) => `MOVE ${from} -> ${to}`) : ['NOTHING TO DO']));
    if (!apply) return;
    const done = [];
    try {
      for (const [from, to] of moves) { fs.renameSync(abs(from), abs(to)); done.push([from, to]); }
    } catch (error) {
      for (const [from, to] of done) fs.renameSync(abs(to), abs(from));
      throw error;
    }
  }

  function remove(team, apply, undo) {
    const ownedBy = owners();
    const gone = [];
    for (const id of undo ? [] : members(team)) {
      const others = ownedBy(id).filter((t) => t !== team);
      if (others.length) say(`KEPT ${id}: also in team ${others.join(', ')}`);
      else gone.push(...[liveFile(id), parkedFile(id)].filter(has));
    }
    const dir = `${TEAMS}/${team}`, inFolder = names(abs(dir));
    gone.push(...inFolder.filter((f) => !undo || f === 'team.md' || (f === 'refs' && !names(abs(`${dir}/refs`)).length)).map((f) => `${dir}/${f}`));
    for (const f of gone) {
      const inside = lstat(abs(f)).isDirectory() ? ` (${fs.readdirSync(abs(f), { recursive: true }).length} entries inside)` : '';
      say(`DELETE ${f}${inside}`);
    }
    say(...mentions(new RegExp(`/teams/${team}(?![\\w-])`), (f) => gone.includes(f)));
    if (!apply) return;
    if (!undo && teams().length < 2) noteSkip(root, 'teams-setup', `removed ${date}`); // first: a list that cannot be read stops here
    for (const f of gone) fs.rmSync(abs(f), { recursive: true });
    if (!names(abs(dir)).length) fs.rmdirSync(abs(dir));
    if (!names(abs(TEAMS)).length) fs.rmdirSync(abs(TEAMS));
  }

  // Claude Code knows an agent by its `name:`, in subfolders too; the file name does not matter.
  const namesake = (id) => (has(AGENTS) ? fs.readdirSync(abs(AGENTS), { recursive: true }).sort() : []).map((f) => `${AGENTS}/${f}`)
    .find((f) => f.endsWith('.md') && fs.statSync(abs(f), { throwIfNoEntry: false })?.isFile() && readProfile(read(abs(f)))?.name === id);

  const status = (id, ownedBy) => {
    if (!AGENT_ID.test(id)) return 'INVALID';
    if (foreign(id)) return `FOREIGN ${foreign(id)}`;
    if (ownedBy(id).length) return `TEAM ${ownedBy(id).join(' ')}`;
    // A file in no roster may be the owner's own agent: never hand its name to a writer.
    const taken = has(liveFile(id)) ? liveFile(id) : namesake(id);
    if (taken) return `FOREIGN ${taken}`;
    return has(parkedFile(id)) ? 'PARKED' : 'FREE';
  };

  function init(team, apply, { guard, reports }) {
    const own = versions(skill);
    named(team);
    refuseSymlink(team);
    const ownedBy = owners();
    const fail = has(teamFile(team)) ? [`team "${team}" exists: use upgrade`] : [];
    if (!reports.split('/').every((s) => /^[A-Za-z0-9._-]+$/.test(s) && s !== '.' && s !== '..')) fail.push(`"${reports}" is not a safe report folder: relative path, segments of A-Z a-z 0-9 . _ -`);
    const rows = stdin().split('\n').filter((l) => l.trim()).map((l) => l.split('|').map((c) => c.trim()));
    if (!rows.length) fail.push('no rows on stdin, expected name|domain|mission');
    rows.forEach(([id, ...cells], i) => {
      if (cells.length !== 2 || !id || cells.includes('')) fail.push(`row ${i + 1}: expected name|domain|mission`);
      else if (rows.findIndex((r) => r[0] === id) < i) fail.push(`${id}: listed twice`);
      else if (status(id, ownedBy) !== 'FREE') fail.push(`${id}: ${status(id, ownedBy)}`);
    });
    if (fail.length) stop(fail);
    const required = guard === 'required';
    const template = read(join(skill, 'assets/team.md.template')).split('\n').filter((l) => required || topicOf(l, team) !== 'guard');
    const text = fill(template.join('\n'), {
      TEAM_NAME: team, PLUGIN_VERSION: own.plugin, CONTENT_VERSION: own.content, LAST_UPDATED: date, INTENT_GUARD_POLICY: guard, REPORT_ROOT: reports,
      ROWS: [...rows.map((cells) => `| ${cells.join(' | ')} |`), ...(required ? [GUARD_ROW] : [])].join('\n'),
    });
    say(`CREATE ${teamFile(team)} (${rows.length} agents, guard ${guard}, reports ${reports}, ${Buffer.byteLength(text)} bytes)`);
    if (!apply) return;
    noteSkip(root, 'teams-setup');
    fs.mkdirSync(abs(`${TEAMS}/${team}/refs`), { recursive: true });
    fs.writeFileSync(abs(teamFile(team)), text, { flag: 'wx' });
  }

  function dispatch() {
    const args = [], flags = {};
    for (let i = 0; i < argv.length; i++) {
      if (['--guard', '--reports'].includes(argv[i])) flags[argv[i]] = argv[i += 1];
      else if (['--apply', '--drop-trace', '--undo'].includes(argv[i])) flags[argv[i]] = true;
      else args.push(argv[i]);
    }
    const [command, ...rest] = args;
    const [team] = rest;
    const { '--apply': apply = false, '--drop-trace': drop = false, '--undo': undo = false, '--guard': guard, '--reports': reports } = flags;
    const reading = ['list', 'owners', 'verify'].includes(command);
    const count = { list: rest.length === 0, owners: rest.length > 0 }[command] ?? rest.length === 1;
    const known = reading ? !apply : ['init', 'upgrade', 'enable', 'disable', 'remove'].includes(command);
    const options = command === 'init' ? ['required', 'legacy-absent'].includes(guard) && reports : !guard && !reports;
    if (!known || !count || !options || (drop && command !== 'upgrade') || (undo && command !== 'remove') || rest.some((a) => a.startsWith('--'))) stop(USAGE, 2);

    if (command === 'list') {
      const own = versions(skill);
      const above = !teams().length && foldersAbove(root).find((dir) => teamsIn(dir).length);
      say(`PLUGIN ${own.plugin} CONTENT ${own.content}`, ...teams().map((t) => check(t).line), ...(above ? [`ABOVE=${above}`] : []));
    } else if (command === 'owners') {
      const ownedBy = owners();
      say(...rest.map((id) => `${id} ${status(id, ownedBy)}`));
    } else if (command === 'verify') {
      const { line, fail, warn, live, parked } = check(team);
      say(line, ...(live.length && parked.length ? [`PARKED ${parked.join(', ')}`] : []), ...warn.map((w) => `WARN ${w}`));
      if (fail.length) stop(fail);
      say(parked.length && !live.length ? 'DISABLED' : 'OK');
    } else {
      if (command === 'init') init(team, apply, { guard, reports });
      else if (command === 'upgrade') upgrade(team, apply, drop);
      else if (command === 'remove') remove(team, apply, undo);
      else toggle(team, command === 'enable', apply);
      if (!out.some((l) => l.startsWith('NOTHING TO DO'))) say(apply ? 'DONE' : 'DRY RUN: nothing written, add --apply');
    }
  }

  try {
    dispatch();
    return { rc: 0, out };
  } catch (error) {
    if (error instanceof Stop) return { rc: error.rc, out: [...out, ...error.lines.map((l) => (error.rc === 2 ? l : `FAIL ${l}`))] };
    if (error.code) return { rc: 1, out: [...out, `FAIL ${error.message}`] };
    throw error;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { rc, out } = run(process.argv.slice(2), { stdin: () => fs.readFileSync(0, 'utf8') });
  process.stdout.write(`${out.join('\n')}\n`);
  process.exitCode = rc;
}
