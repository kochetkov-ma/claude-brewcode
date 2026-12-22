#!/usr/bin/env node
// Copies, upgrades and removes the task board under <target>/.claude/. Every mode is a dry run until --apply.
// rc 0 ok, 1 refused or failed (nothing written), 2 usage.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { committed, plan, total } from '../templates/prune.mjs';

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = 'brewtools:task-board-setup';
const MODES = ['detect', 'status', 'install', 'upgrade', 'diff', 'enable', 'disable', 'uninstall', 'purge'];
const USAGE = `usage: node board.mjs <${MODES.join('|')}> <target> [--vars <file>] [--take <path>|all]... [--keep <n>|all] [--apply]`;
const RECORD = 'features/.kit.json';
const FOLDERS = ['backlog', 'todo', 'progress', 'closed', 'specs'];
const LEGACY = ['features/INDEX.md', 'features/ANTI-DRIFT.md', 'features/task-graph.md'];

// kind `kit`: compared and upgraded; `data`: written once. `entry` files are what Claude Code loads: they are parked and uninstalled.
const FILES = [
  { from: 'agent.md', path: 'agents/task-tracker.md', entry: true },
  { from: 'skill.md', path: 'skills/task-board/SKILL.md', entry: true },
  { from: 'task-spec.md', path: 'skills/task-spec/SKILL.md', entry: true, spec: true },
  { from: 'rule.md', path: 'rules/tasks.md', entry: true },
  ...['TRACKER.md', 'TASK_TEMPLATE.md', 'prune.mjs'].map((f) => ({ from: f, path: `features/${f}` })),
  { from: 'backlog-README.md', path: 'features/backlog/README.md' },
  ...['SPEC_TEMPLATE.md', 'DESIGN_TEMPLATE.md'].map((f) => ({ from: f, path: `features/specs/${f}`, spec: true })),
  ...['board.md', 'PROGRESS.md', 'METHODOLOGY.md'].map((f) => ({ from: f, path: `features/${f}`, data: true })),
];
const ENTRIES = FILES.filter((f) => f.entry).map((f) => f.path);
const PARKED = '.disabled';
const RESTORE = 'git checkout -- .claude/features/board.md';

const refuse = (message) => { throw new Error(message); };
const ifThere = (fn) => { try { return fn(); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const readText = (path) => ifThere(() => readFileSync(path, 'utf8'));
const list = (dir) => ifThere(() => readdirSync(dir, { withFileTypes: true })) ?? [];
const walk = (dir, rel) => list(join(dir, rel)).flatMap((e) => (e.isDirectory() ? walk(dir, `${rel}/${e.name}`) : [`${rel}/${e.name}`]));
// Copied from hooks-env.md, "Canonical project-root resolution"; deadline.mjs of agent-deadline-setup holds the same copy.
function isProfileParent(dir) {
  const real = (p) => { try { return realpathSync(p); } catch { return ''; } };
  const p = real(dir), home = process.env.HOME, cfg = process.env.CLAUDE_CONFIG_DIR;
  return Boolean(p) && ((Boolean(home) && real(home) === p) || (Boolean(cfg) && real(cfg) === join(p, '.claude')));
}
const cell = (value) => String(value).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim() || '--';

// ---- rendering

const DEFAULTS = { repoName: '', domains: [], exclusions: [], lang: 'English', closeMarker: 'date', spec: false, domainAgents: [], architectAgent: 'Plan', methods: [] };
const MARKERS = { tag: 'the release tag', sha: 'the commit SHA', date: 'the date' };
const ROWS = { domainAgents: { agent: '', domains: [], specialty: '' }, methods: { domain: '', instructions: '', review: '', checks: '' } };

function shape(value, model, where) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) refuse(`${where} must be a JSON object`);
  for (const [key, v] of Object.entries(value)) {
    if (!Object.hasOwn(model, key)) refuse(`${where}: unknown key "${key}"; known: ${Object.keys(model).join(', ')}`);
    if (typeof v !== typeof model[key] || Array.isArray(v) !== Array.isArray(model[key])) refuse(`${where}: "${key}" has the wrong type`);
    if (Array.isArray(v) && !ROWS[key] && !v.every((x) => typeof x === 'string')) refuse(`${where}: "${key}" must be a list of strings`);
  }
  return { ...model, ...value };
}

function checkVars(raw, target) {
  const vars = shape(raw, { ...DEFAULTS, repoName: basename(target) }, 'vars');
  if (!vars.domains.length) refuse('vars: "domains" is empty');
  const bad = vars.domains.find((d) => !/^[A-Z][A-Z0-9]*$/.test(d));
  if (bad !== undefined) refuse(`vars: domain "${bad}" is not [A-Z][A-Z0-9]*`);
  if (!Object.hasOwn(MARKERS, vars.closeMarker)) refuse(`vars: "closeMarker" is one of ${Object.keys(MARKERS).join(', ')}`);
  for (const key of Object.keys(ROWS)) vars[key] = vars[key].map((row, i) => shape(row, ROWS[key], `vars.${key}[${i}]`));
  return vars;
}

function versions() {
  const version = JSON.parse(readFileSync(join(SKILL_DIR, '../../.claude-plugin/plugin.json'), 'utf8')).version;
  const content = /content_version=(\d+\.\d+\.\d+)/.exec(readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8'))?.[1];
  if (!/^\d+\.\d+\.\d+$/.test(version ?? '') || !content) refuse('cannot read the plugin version or the content_version of SKILL.md');
  const now = new Date(), two = (n) => String(n).padStart(2, '0');
  return { version, content_version: content, generated_by: SKILL, last_updated: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}` };
}

function slots(vars, stamp) {
  const code = (items) => items.map((x) => `\`${x}\``).join(', ');
  const methods = vars.domains.filter((d) => !vars.methods.some((m) => m.domain === d)).map((domain) => ({ domain, instructions: '', review: '', checks: 'missing' }));
  return {
    STAMP: ['doc_type: llm', ...Object.entries(stamp).map(([k, v]) => `${k}: "${v}"`)].join('\n'),
    REPO_NAME: vars.repoName, LANG: vars.lang, TODAY: stamp.last_updated, ARCHITECTS: code([...new Set([vars.architectAgent, 'Plan'])]),
    DOMAINS: code(vars.domains), FIRST_DOMAIN: vars.domains[0], CLOSE_MARKER: MARKERS[vars.closeMarker],
    EXCLUSIONS: vars.exclusions.length ? code(vars.exclusions) : 'application code',
    DOMAIN_AGENTS: !vars.domainAgents.length ? 'No project agents: use the built-in Plan agent and say so in Evidence.'
      : ['| agent | domains | specialty |', '|---|---|---|', ...vars.domainAgents.map((a) => `| \`${a.agent}\` | ${cell(a.domains.join(', '))} | ${cell(a.specialty)} |`)].join('\n'),
    METHOD_ROWS: [...vars.methods, ...methods].map((m) => `| ${[m.domain, m.instructions, m.review, m.checks].map(cell).join(' | ')} |`).join('\n'),
  };
}

// A gate marker alone on its line goes together with the line.
function render(file, vars, stamp) {
  const source = readFileSync(join(SKILL_DIR, 'templates', file.from), 'utf8');
  let gated = '', at = 0, gate = null;
  for (const m of source.matchAll(/^<!-- (if !?spec|end) -->(?:\n|$(?![^]))|<!-- (if !?spec|end) -->/gm)) {
    const marker = m[1] ?? m[2];
    if ((marker === 'end') === (gate === null)) refuse(`template ${file.from}: unpaired <!-- ${marker} -->`);
    if (gate !== false) gated += source.slice(at, m.index);
    at = m.index + m[0].length;
    gate = marker === 'end' ? null : (marker === 'if spec') === vars.spec;
  }
  if (gate !== null) refuse(`template ${file.from}: <!-- end --> is missing`);
  const values = slots(vars, stamp);
  const text = (gated + source.slice(at)).replace(/\{\{([A-Z_]+)\}\}/g, (all, key) => values[key] ?? all);
  const left = /^.*(?:\{\{|<!-- if).*$/m.exec(text);
  if (left) refuse(`${file.path}: slot or gate left after rendering: ${left[0].trim().slice(0, 120)}`);
  return text;
}

// ---- state of an installed board

// Stamps and template dates change with every rendering, so they never count as a difference.
const bare = (text) => text.replace(/\r\n/g, '\n').replace(/^(?:(?:version|content_version|last_updated):.*|(?:created|updated): \d{4}-\d\d-\d\d)\n/gm, '');
const hash = (text) => createHash('sha256').update(bare(text)).digest('hex');
function differ(a, b) {
  const [x, y] = [a, b].map((t) => bare(t).split('\n')), [sx, sy] = [new Set(x), new Set(y)];
  return `${x.filter((l) => !sy.has(l)).length + y.filter((l) => !sx.has(l)).length} lines differ`;
}

function readRecord(root) {
  const text = readText(join(root, RECORD));
  if (text === null) return null;
  let json;
  try { json = JSON.parse(text); } catch (e) { refuse(`${RECORD} is not valid JSON (${e.message}); fix or delete it`); }
  if (json === null || typeof json !== 'object' || json.files === null || typeof json.files !== 'object') refuse(`${RECORD} is not a kit record; fix or delete it`);
  return json;
}

// One row per kit file: current, update, new, yours, removed, or legacy: a spec file still here although the layer is off.
// Without vars (old board) nothing can be `current`.
function inspect(root, record, vars, stamp) {
  const at = (path) => readText(join(root, path)) ?? (ENTRIES.includes(path) ? readText(join(root, path + PARKED)) : null);
  const uninstalled = ENTRIES.every((p) => at(p) === null);
  return FILES.filter((f) => !f.data && (!f.spec || vars?.spec || at(f.path) !== null)).map((f) => {
    const text = at(f.path), was = record?.files[f.path], next = vars && render(f, vars, stamp);
    let state;
    if (text === null) state = (record ? was === undefined : f.from === 'prune.mjs' || (f.entry && uninstalled)) ? 'new' : 'removed';
    else if (f.spec && vars && !vars.spec) state = 'legacy';
    else if (next !== null && bare(text) === bare(next)) state = 'current';
    else state = was !== undefined && was === hash(text) ? 'update' : 'yours';
    return { ...f, text, was, next, state };
  });
}

// Text a user may have written: not the kit's own output and not safe in Git. Such a file is never deleted or replaced.
function unsaved(root, paths, record, vars, stamp) {
  const own = paths.filter((path) => {
    if (path === RECORD || basename(path) === '.DS_Store') return false;
    const live = path.replace(/\.disabled$/, ''), file = FILES.find((f) => f.path === live);
    if (!file || lstatSync(join(root, path)).isSymbolicLink()) return true;
    const text = readText(join(root, path));
    return record?.files[live] !== hash(text) && !(vars && bare(text) === bare(render(file, vars, stamp)));
  });
  if (!own.length) return own;
  let safe;
  try { safe = committed(root); } catch { safe = new Set(); }
  return own.filter((path) => !safe.has(path));
}

// ---- writing

function noSymlink(root, paths) {
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 0; i <= parts.length; i++) {
      const at = join(root, ...parts.slice(0, i));
      if (ifThere(() => lstatSync(at))?.isSymbolicLink()) refuse(`${at} is a symlink; the board never writes through one`);
    }
  }
}

// All texts reach the disk as temp files before the first rename, so a full disk or a read-only folder changes nothing.
function write(root, texts) {
  const staged = [];
  try {
    for (const [path, text] of texts) {
      const file = join(root, path), temp = `${file}.${process.pid}.tmp`;
      mkdirSync(dirname(file), { recursive: true });
      staged.push([temp, file]);
      writeFileSync(temp, text, { flag: 'wx' });
    }
  } catch (e) {
    for (const [temp] of staged) rmSync(temp, { force: true });
    throw e;
  }
  for (const [temp, file] of staged) renameSync(temp, file);
}

function move(root, pairs) {
  const done = [];
  try {
    for (const [a, b] of pairs) { renameSync(join(root, a), join(root, b)); done.push([a, b]); }
  } catch (e) {
    for (const [a, b] of done.reverse()) renameSync(join(root, b), join(root, a));
    throw e;
  }
}

const recordText = (stamp, keepClosed, vars, files) => `${JSON.stringify({ ...stamp, keepClosed, vars, files }, null, 2)}\n`;
const dateless = (text) => text?.replace(/"last_updated": "[^"]*"/, '');

// ---- modes

function retention(root, keep) {
  try { return plan(join(root, 'features'), keep === undefined ? {} : { keep }); } catch (e) { return { error: e.message.split('\n')[0] }; }
}

// Entry files, live or parked. Without a board a file at a kit path counts only with our stamp: it may be the project's own.
function entriesHere(root) {
  const board = existsSync(join(root, 'features/board.md'));
  return ENTRIES.flatMap((p) => [p, p + PARKED]).filter((p) => ifThere(() => lstatSync(join(root, p))))
    .filter((p) => board || new RegExp(`^generated_by:\\s*["']?${SKILL}`, 'm').test(readText(join(root, p)) ?? ''));
}

// The nearest folder above, up to the Git top, with our agent or skills: a session started here has them too.
function installedAbove(target) {
  const dirs = [];
  for (let dir = target; !existsSync(join(dir, '.git')); dirs.push(dir)) {
    if (dirname(dir) === dir) return undefined;
    dir = dirname(dir);
  }
  return dirs.find((dir) => entriesHere(join(dir, '.claude')).length);
}

function boardState(root, rows) {
  const here = entriesHere(root), parked = here.filter((p) => p.endsWith(PARKED)).length, live = here.length - parked, board = existsSync(join(root, 'features/board.md'));
  if (!live && !parked) return board ? 'uninstalled' : 'none';
  if (live && parked) return 'mixed';
  if (!board) return 'partial';
  return parked ? 'disabled' : rows.some((r) => r.entry && r.state === 'new') ? 'partial' : 'live';
}

function install({ root, target, opts, say, stamp }) {
  if (!opts.vars) return 2;
  const vars = checkVars(opts.vars, target);
  const taken = [...FILES.flatMap((f) => (f.entry ? [f.path, f.path + PARKED] : [f.path])), RECORD].filter((p) => ifThere(() => lstatSync(join(root, p))));
  if (taken.length) refuse(`already there: ${taken.join(', ')}. A board: run upgrade (or enable). Files of your own: move them away first`);
  const files = FILES.filter((f) => vars.spec || !f.spec).map((f) => ({ ...f, text: render(f, vars, stamp) }));
  const keep = opts.keep ?? 10;
  const record = recordText(stamp, keep, vars, Object.fromEntries(files.filter((f) => !f.data).map((f) => [f.path, hash(f.text)])));
  noSymlink(root, [...files.map((f) => f.path), RECORD, ...FOLDERS.map((d) => `features/${d}`)]);
  for (const f of files) say(`copy   ${f.path}`);
  say(`write  ${RECORD} (keepClosed: ${keep})`, `mkdir  ${FOLDERS.map((d) => `features/${d}`).join(' ')}`);
  if (!opts.apply) return 0;
  write(root, [...files.map((f) => [f.path, f.text]), [RECORD, record]]);
  for (const d of FOLDERS) mkdirSync(join(root, 'features', d), { recursive: true });
  return 0;
}

function upgrade({ root, target, opts, say, stamp }) {
  if (!existsSync(join(root, 'features/board.md'))) refuse('no board here (.claude/features/board.md is missing): ' + (existsSync(join(root, RECORD)) ? `get it back with ${RESTORE}` : 'run install'));
  if (ENTRIES.some((p) => existsSync(join(root, p + PARKED)))) refuse('the board is disabled: enable first, then upgrade');
  const record = readRecord(root);
  if (!record?.vars && !opts.vars) refuse(`no ${RECORD} with vars: pass --vars <file> (domains and exclusions stand in TRACKER.md 5 and agents/task-tracker.md)`);
  const vars = checkVars({ ...record?.vars, ...opts.vars }, target);
  const rows = inspect(root, record, vars, stamp);
  const all = opts.take.includes('all'), unknown = opts.take.find((p) => p !== 'all' && !rows.some((r) => r.path === p));
  if (unknown) refuse(`--take ${unknown}: not a kit file; known: ${rows.map((r) => r.path).join(', ')}`);
  for (const r of rows) r.take = ['yours', 'removed'].includes(r.state) && (all || opts.take.includes(r.path));
  const writes = rows.filter((r) => r.take || r.state === 'update' || r.state === 'new');
  const lost = unsaved(root, writes.filter((r) => r.text !== null).map((r) => r.path), record, null, stamp);

  const note = { current: () => '', update: (r) => ` (replace, ${differ(r.text, r.next)})`, new: () => ' (add)',
    yours: (r) => ` (${r.take ? 'REPLACE your version' : 'kept'}, ${differ(r.text, r.next)})`, legacy: () => ' (the spec layer is off, stays)', removed: (r) => (r.take ? ' (add again)' : ` (stays away; --take ${r.path} adds it)`) };
  for (const r of rows) say(`${r.state.padEnd(8)}${r.path}${note[r.state](r)}`);
  for (const p of LEGACY.filter((l) => existsSync(join(root, l)))) say(`legacy  ${p} (no longer part of the kit, stays)`);
  const keep = opts.keep ?? record?.keepClosed ?? 'all';
  const files = Object.fromEntries(FILES.filter((f) => !f.data).map((f) => {
    const r = rows.find((x) => x.path === f.path);
    if (!r || r.state === 'legacy') return [f.path, record?.files[f.path]];
    return [f.path, r.state === 'current' || writes.includes(r) ? hash(r.next) : r.state === 'removed' ? r.was ?? 'user' : 'user'];
  }).filter(([, v]) => v !== undefined));
  const text = recordText(stamp, keep, vars, files), stale = dateless(text) !== dateless(readText(join(root, RECORD)));
  say(stale ? `write   ${RECORD} (keepClosed: ${keep})` : `current ${RECORD} (keepClosed: ${keep})`);
  if (!record) {
    const p = retention(root, opts.keep === 'all' || opts.keep === undefined ? 10 : opts.keep);
    say(p.error ? `closed tasks: ${p.error}` : `closed tasks: ${p.closed}; with --keep ${p.keep} prune.mjs would delete OLD ${total(p.old)}; ASSETS ${total(p.assets)} only on request`);
  }
  if (lost.length) {
    if (opts.apply) refuse(`not committed, your edits would be lost: ${lost.join(', ')}. Commit them, then take the kit version`);
    say(`BLOCKED not committed: ${lost.join(', ')}; commit before --apply`);
  }
  noSymlink(root, [...writes.map((r) => r.path), RECORD]);
  if (opts.apply) write(root, [...writes.map((r) => [r.path, r.next]), ...(stale ? [[RECORD, text]] : [])]);
  return 0;
}

function toggle({ root, mode, opts, say }) {
  const there = (p) => existsSync(join(root, p));
  if (!entriesHere(root).length) refuse('no board here: nothing to rename');
  const pairs = ENTRIES.map((p) => (mode === 'disable' ? [p, p + PARKED] : [p + PARKED, p]));
  const both = pairs.filter(([a, b]) => there(a) && there(b)).map(([a, b]) => `${a} and ${b}`);
  if (both.length) refuse(`both versions exist: ${both.join('; ')}. Delete one of each pair first`);
  const moves = pairs.filter(([a]) => there(a));
  noSymlink(root, moves.flat());
  for (const [a, b] of moves) say(`rename ${a} -> ${b}`);
  if (!moves.length) say(`already ${mode}d`);
  if (opts.apply) move(root, moves);
  return 0;
}

function remove({ root, target, mode, opts, say, stamp }) {
  const record = readRecord(root), vars = record?.vars ? checkVars(record.vars, target) : null;
  const entries = entriesHere(root);
  noSymlink(root, [...entries, ...(mode === 'purge' || record ? [RECORD] : [])]);
  const features = mode === 'purge' ? walk(root, 'features') : [];
  if (!entries.length && !features.length) refuse(`nothing to ${mode} here`);
  const own = new Set(inspect(root, record, vars, stamp).filter((r) => r.state === 'yours' || (r.state === 'legacy' && r.was !== hash(r.text))).map((r) => r.path));
  for (const p of entries) say(`delete ${p}${own.has(p.replace(/\.disabled$/, '')) ? ' (yours)' : ''}`);
  if (mode === 'purge') {
    const tasks = FOLDERS.slice(0, 4).map((d) => `${d} ${features.filter((p) => p.startsWith(`features/${d}/`) && basename(p) !== 'README.md').length}`);
    say(`delete features/ (${features.length} files; tasks: ${tasks.join(', ')})`);
    for (const p of own) if (features.includes(p)) say(`       ${p} (yours)`);
  } else if (record) say(`write  ${RECORD} (without the deleted files)`);
  const lost = unsaved(root, [...entries, ...features], record, vars, stamp);
  if (lost.length) {
    if (opts.apply) refuse(`not committed, ${lost.length} files would be lost: ${lost.join(', ')}. Commit them, or delete them by hand`);
    for (const p of lost) say(`BLOCKED ${p} is not committed`);
    say('--apply refuses until these files are committed or deleted by hand');
  }
  if (!opts.apply) return 0;
  // Every folder on the way must be writable before the first file goes.
  const folders = new Set([...entries, ...features, ...(mode === 'uninstall' && record ? [RECORD] : [])].flatMap((p) => p.split('/').map((_, i, parts) => join(root, ...parts.slice(0, i)))));
  for (const d of folders) accessSync(d, constants.W_OK);
  for (const p of [...entries, ...features]) unlinkSync(join(root, p));
  const dirs = (rel) => [...list(join(root, rel)).filter((e) => e.isDirectory()).flatMap((e) => dirs(`${rel}/${e.name}`)), rel];
  for (const d of [...ENTRIES.filter((p) => p.startsWith('skills/')).map(dirname), ...(mode === 'purge' ? dirs('features') : [])]) {
    try { rmdirSync(join(root, d)); } catch (e) { if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e; }
  }
  if (mode === 'uninstall' && record) write(root, [[RECORD, `${JSON.stringify({ ...record, files: Object.fromEntries(Object.entries(record.files).filter(([p]) => !entries.some((e) => e === p || e === p + PARKED))) }, null, 2)}\n`]]);
  return 0;
}

function diff({ root, target, opts, say, stamp }) {
  const record = readRecord(root);
  if (!record?.vars && !opts.vars) refuse(`no ${RECORD} with vars: pass --vars <file>`);
  const rows = inspect(root, record, checkVars({ ...record?.vars, ...opts.vars }, target), stamp).filter((r) => r.text !== null);
  const picked = opts.take.length && !opts.take.includes('all') ? opts.take.map((p) => rows.find((r) => r.path === p) ?? refuse(`--take ${p}: no such kit file here`)) : rows.filter((r) => r.state === 'yours');
  for (const r of picked) {
    const file = join(root, r.path), args = ['diff', '--no-index', '--no-color', '--no-ext-diff', '--', existsSync(file) ? file : file + PARKED, '-'];
    const d = spawnSync('git', args, { input: r.next, encoding: 'utf8' });
    if (d.error || d.status > 1) refuse(`git diff failed: ${d.error?.message ?? d.stderr.trim()}`);
    say(`${r.path} (- yours, + kit)`, d.stdout.replace(/^[^]*?(?=^@@)/m, '').trimEnd());
  }
  if (!picked.length) say('no kit file differs from the kit');
  return 0;
}

function status({ root, target, opts, say, stamp }) {
  const record = readRecord(root), vars = record?.vars ? checkVars(record.vars, dirname(root)) : null;
  const rows = inspect(root, record, vars, stamp), state = boardState(root, rows), command = (m) => `next: /${SKILL} ${m}`;
  const count = (s) => rows.filter((r) => r.state === s);
  let over = 0;
  if (state !== 'none') {
    const specs = walk(root, 'features/specs').map((p) => ({ size: lstatSync(join(root, p)).size }));
    say(`tasks ${FOLDERS.slice(0, 4).map((d) => `${d}=${list(join(root, 'features', d)).filter((e) => e.name.endsWith('.md') && e.name !== 'README.md').length}`).join(' ')}`, `specs ${total(specs)}`);
    const p = retention(root, opts.keep);
    over = p.old?.length ?? 0;
    say(p.error ? `retention unknown: ${p.error}` : `retention keep=${p.keep} over=${p.keep === 'all' ? 0 : Math.max(0, p.closed - p.keep)} OLD ${total(p.old)}; ASSETS ${total(p.assets)} (only with --assets)`);
    say(`kit ${record?.content_version ?? 'no record'}, plugin ${stamp.content_version}`);
    say(`files ${['current', 'update', 'new', 'yours', 'removed', 'legacy'].map((s) => `${s}=${count(s).length}`).join(' ')}`);
    for (const s of ['update', 'new', 'yours', 'removed', 'legacy']) if (count(s).length) say(`  ${s}: ${count(s).map((r) => r.path).join(', ')}`);
  }
  say(`state=${state}`);
  const above = state === 'none' && !record && installedAbove(target);
  if (above) { say(`ABOVE=${above}`); return 0; }
  const behind = !record || record.content_version !== stamp.content_version || count('update').length + count('new').length > 0;
  const boardless = !existsSync(join(root, 'features/board.md')), noRules = count('removed').some((r) => r.from === 'TRACKER.md');
  say(boardless && record ? `next: ${RESTORE}` : state === 'none' ? command('install') : state === 'mixed' || state === 'disabled' ? command('enable') : boardless ? command('uninstall')
    : noRules ? command('upgrade --take features/TRACKER.md') : ['partial', 'uninstalled'].includes(state) || behind ? command('upgrade') : over ? 'next: node .claude/features/prune.mjs' : 'next: nothing to do');
  return 0;
}

function detect({ root, target, say }) {
  const git = (...args) => { const r = spawnSync('git', ['-C', target, ...args], { encoding: 'utf8', maxBuffer: 2 ** 29 }); return r.status === 0 ? r.stdout.split(/[\0\n]/).filter(Boolean) : null; };
  const files = git('ls-files', '-z', '-co', '--exclude-standard') ?? list(target).flatMap((e) => (!e.isDirectory() ? [e.name] : e.name === 'docs' ? walk(target, 'docs') : [`${e.name}/`]));
  const some = (title, items, max) => say(`${title}: ${items.length ? items.slice(0, max).join(', ') : 'none'}${items.length > max ? `, +${items.length - max} more` : ''}`);
  const withSize = (paths) => paths.filter((p) => existsSync(join(target, p))).map((p) => `${p} (${statSync(join(target, p)).size} B)`);
  const dirs = new Map();
  for (const p of files.filter((f) => f.includes('/') && !f.startsWith('.'))) dirs.set(p.split('/')[0], (dirs.get(p.split('/')[0]) ?? 0) + 1);
  say(`target: ${target}${git('rev-parse', '--git-dir') ? '' : ' (not a Git repository: retention will refuse to run)'}`);
  some('folders', [...dirs].sort((a, b) => b[1] - a[1]).map(([d, n]) => `${d}/ (${n} files)`), 30);
  const agents = list(join(root, 'agents')).filter((e) => e.name.endsWith('.md') && e.name !== 'task-tracker.md').map((e) => {
    const head = /^---\r?\n([^]*?)\r?\n---/.exec(readText(join(root, 'agents', e.name)) ?? '')?.[1] ?? '';
    const value = (key) => (new RegExp(`^${key}:\\s*(?:[>|]-?\\s*\\n\\s*)?(.*)$`, 'm').exec(head)?.[1] ?? '').replace(/^["']|["']$/g, '');
    return `  ${value('name') || e.name.slice(0, -3)}: ${value('description').slice(0, 140)}`;
  });
  say(`agents: ${agents.length || 'none'}`, ...agents.slice(0, 30), ...(agents.length > 30 ? [`  +${agents.length - 30} more`] : []));
  some('last tags', git('tag', '--sort=-creatordate') ?? [], 5);
  some('workflows', files.filter((p) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p)).map((p) => basename(p)), 15);
  some('instructions', withSize(files.filter((p) => /(^|\/)(CLAUDE|AGENTS)\.md$/.test(p))), 12);
  some('old task documents', withSize(files.filter((p) => /^(TODO|BACKLOG|ROADMAP)\.md$/i.test(p) || /^docs\/(?:.*\/)?(todo|backlog|tasks)[^/]*$/i.test(p))), 12);
  some('board files', [...FILES.flatMap((f) => (f.entry ? [f.path, f.path + PARKED] : [f.path])), RECORD, ...LEGACY].filter((p) => existsSync(join(root, p))), 20);
  return 0;
}

// ---- command line

function parse(argv) {
  const [mode, target, ...rest] = argv, opts = { take: [] };
  if (!MODES.includes(mode) || !target || target.startsWith('--')) return null;
  for (let i = 0; i < rest.length; i++) {
    const value = rest[i + 1];
    if (rest[i] === '--apply') opts.apply = true;
    else if (rest[i] === '--keep' && /^(\d+|all)$/.test(value ?? '')) { opts.keep = value === 'all' ? 'all' : Number(value); i++; }
    else if (rest[i] === '--vars' && value) { opts.varsFile = value; i++; }
    else if (rest[i] === '--take' && value) { opts.take.push(value.replace(/^(\.\/)?(\.claude\/)?/, '')); i++; }
    else return null;
  }
  return { mode, target, opts };
}

export function run(argv) {
  const out = [], say = (...lines) => out.push(...lines), args = parse(argv);
  if (!args) return { rc: 2, out: [USAGE] };
  try {
    const { mode, opts } = args;
    if (!ifThere(() => statSync(args.target))?.isDirectory()) refuse(`${args.target} is not a directory`);
    const target = realpathSync(args.target), root = join(target, '.claude');
    if (isProfileParent(target)) refuse(`${root} is your Claude Code profile, not a project`);
    if (opts.varsFile) try { opts.vars = JSON.parse(readFileSync(opts.varsFile, 'utf8')); } catch (e) { refuse(`--vars ${opts.varsFile}: ${e.message}`); }
    const handler = { detect, status, install, upgrade, diff, enable: toggle, disable: toggle, uninstall: remove, purge: remove }[mode];
    const rc = handler({ root, target, mode, opts, say, stamp: versions() });
    if (rc === 2) return { rc, out: [USAGE] };
    if (!['detect', 'status', 'diff'].includes(mode)) say(opts.apply ? 'Done.' : `Dry run, nothing written.${out.some((l) => l.startsWith('BLOCKED')) ? '' : ' Add --apply.'}`);
    return { rc, out };
  } catch (e) {
    return { rc: 1, out: [...out, `ERROR ${e.message}`] };
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { rc, out } = run(process.argv.slice(2));
  (rc ? console.error : console.log)(out.join('\n'));
  process.exitCode = rc;
}
