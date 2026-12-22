#!/usr/bin/env node
// Updates every installed claude-brewcode plugin at its own scope, then prints one JSON line of facts for the report.
// Usage: update.mjs [--project <dir>]; exit 0 ok, 1 `error` set (JSON still printed), 2 usage. Never installs or uninstalls.
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MARKET = 'claude-brewcode';
const NOTES_URL = 'https://github.com/kochetkov-ma/claude-brewcode/blob/main/RELEASE-NOTES.md';
const CAPS = { perVersion: 5, total: 40 };
const SCOPES = ['user', 'managed', 'project', 'local'];
const HEADING = /^(#{1,6}\s|---\s*$)/;
const USAGE = 'usage: update.mjs [--project <dir>]';

function ver(v) {
  const m = typeof v === 'string' ? v.trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/) : null;
  return m ? [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)] : null;
}

// -1/0/1, or null when either side is not a version ("unknown").
export function cmp(a, b) {
  const x = ver(a), y = ver(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

const known = v => (ver(v) ? v.trim().replace(/^v/, '') : null);
const atLeast = (a, b) => [0, 1].includes(cmp(a, b));
const isDir = p => { try { return typeof p === 'string' && statSync(p).isDirectory(); } catch { return false; } };
const real = p => { try { return realpathSync(p); } catch { return p; } };
function read(file) { try { return file ? readFileSync(file, 'utf8') : null; } catch { return null; } }
function json(text) { try { return JSON.parse(text); } catch { return null; } }
function split(id) { const at = id.lastIndexOf('@'); return at < 0 ? [id, ''] : [id.slice(0, at), id.slice(at + 1)]; }
const nameOf = r => split(r.id)[0];
const scopeRank = s => (SCOPES.includes(s) ? SCOPES.indexOf(s) : SCOPES.length);
const keyOf = r => `${r.id}\u0000${r.scope}\u0000${r.projectPath ?? ''}`;
const byPlace = (a, b) => scopeRank(a.scope) - scopeRank(b.scope) || String(a.projectPath ?? '').localeCompare(String(b.projectPath ?? ''));
const placed = r => ['project', 'local'].includes(r.scope);
const orphaned = r => placed(r) && !isDir(r.projectPath);

// `claude plugin list --json` array -> own rows; anything else -> null (inventory unknown).
function rowsOf(value) {
  if (!Array.isArray(value)) return null;
  return value.filter(r => r && typeof r.id === 'string' && split(r.id)[1] === MARKET).map(r => ({ id: r.id,
    version: typeof r.version === 'string' ? r.version : 'unknown', scope: r.scope || 'user', projectPath: r.projectPath || null, installPath: r.installPath || null }));
}

// Marketplace clone: catalog in order, latest per plugin (its plugin.json, else the catalog version), notes, autoUpdate.
function marketplace(env) {
  const root = env.CLAUDE_CODE_PLUGIN_CACHE_DIR || join(env.CLAUDE_CONFIG_DIR || join(env.HOME || homedir(), '.claude'), 'plugins');
  const entry = (json(read(join(root, 'known_marketplaces.json'))) || {})[MARKET];
  const loc = entry && typeof entry.installLocation === 'string' ? entry.installLocation : null;
  if (!isDir(loc)) return null;
  const listed = json(read(join(loc, '.claude-plugin', 'marketplace.json')));
  const catalog = listed && Array.isArray(listed.plugins)
    ? listed.plugins.filter(p => p && typeof p.name === 'string').map(p => {
      const src = typeof p.source === 'string' ? join(loc, p.source) : null;
      const own = src ? (json(read(join(src, '.claude-plugin', 'plugin.json'))) || {}).version : null;
      return { name: p.name, description: typeof p.description === 'string' ? p.description : '', latest: known(own) ?? known(p.version) };
    })
    : null;
  return { catalog, notes: join(loc, 'RELEASE-NOTES.md'), autoUpdate: entry.autoUpdate === true };
}

// Bullets after a bold label: an indented line after a bullet (sub-bullet, wrap) joins that bullet;
// stop at the first other non-empty non-bullet line after a bullet, or a heading.
function bulletsAfter(lines, start) {
  const bullets = [];
  let requirement = null;
  if (start < 0) return { bullets, requirement };
  for (const line of lines.slice(start + 1)) {
    if (HEADING.test(line)) break;
    if (line.startsWith('- ')) { bullets.push(line.slice(2).trim()); continue; }
    if (!line.trim()) continue;
    if (bullets.length && /^\s/.test(line)) { bullets[bullets.length - 1] += ` ${line.trim()}`; continue; }
    if (bullets.length) break;
    if (requirement === null && line.startsWith('❗')) requirement = line.replace(/^❗\s*/, '').trim();
  }
  return { bullets, requirement };
}

const label = (lines, text) => lines.findIndex(l => l.trim() === text);

function parseSection({ version, lines }) {
  const migration = bulletsAfter(lines, label(lines, '**Migration:**')).bullets;
  const removed = bulletsAfter(lines, label(lines, '**Removed**')).bullets;
  const block = label(lines, '**What changed for you**');
  if (block >= 0) return { version, ...bulletsAfter(lines, block), migration, removed, fallback: false };
  const end = lines.findIndex(l => HEADING.test(l));
  const plain = lines.slice(0, end < 0 ? lines.length : end).find(l => l.trim() && !/^[\s>#\-*|!`<]/.test(l));
  return { version, bullets: plain ? [plain.trim()] : [], requirement: null, migration, removed, fallback: true };
}

// Every `## vX.Y.Z` section parsed: {version, bullets, requirement, migration, removed, fallback}; file order.
export function parseNotes(text) {
  const sections = [];
  let cur = null;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const h = line.match(/^## v(\d+\.\d+\.\d+)(?:\s|$)/);
    if (h) { cur = { version: h[1], lines: [] }; sections.push(cur); } else if (line.startsWith('## ')) cur = null; else if (cur) cur.lines.push(line);
  }
  return sections.map(parseSection);
}

// Notes for versions in (from, to], newest first; bullets capped per version and in total, migration and removed never.
// A block bullet repeated as a migration bullet of its version shows once, as the migration.
export function releaseNotes(text, from, to, caps = CAPS) {
  const empty = { requirement: null, migration: [], removed: [], versions: [], hidden: 0, missing: false };
  const c = cmp(from, to);
  if (c === null || c >= 0) return empty;
  if (typeof text !== 'string') return { ...empty, missing: true };
  const sections = parseNotes(text);
  const range = sections.filter(s => cmp(s.version, from) === 1 && cmp(s.version, to) !== 1).sort((a, b) => cmp(b.version, a.version));
  if (!range.length) return { ...empty, missing: true };
  let left = caps.total, hidden = 0;
  const versions = range.map(s => {
    const own = s.bullets.filter(b => !s.migration.includes(b));
    const bullets = own.slice(0, Math.max(0, Math.min(caps.perVersion, left)));
    left -= bullets.length;
    hidden += own.length - bullets.length;
    return { version: s.version, bullets };
  });
  return {
    requirement: range.find(s => s.requirement)?.requirement ?? null,
    migration: range.flatMap(s => s.migration.map(t => ({ version: s.version, text: t }))),
    removed: range.flatMap(s => s.removed.map(t => ({ version: s.version, text: t }))),
    // No section at or above `to`: the clone is older than the target; `versions` keeps what it has.
    versions, hidden, missing: !sections.some(s => cmp(s.version, to) !== -1),
  };
}

// The CLI finds a project or local install by its working directory (created first when it is gone).
const inPlace = (r, command) => (placed(r) && r.projectPath
  ? `(${orphaned(r) ? `mkdir -p "${r.projectPath}" && ` : ''}cd "${r.projectPath}" && ${command})` : command);
const uninstallOf = r => inPlace(r, `claude plugin uninstall ${r.id}${r.scope === 'user' ? '' : ` --scope ${r.scope}`}`);

// Catalog unreadable -> nothing is "gone": every own row stays in play.
const live = mk => r => !mk?.catalog || mk.catalog.some(p => p.name === nameOf(r));
const latestOf = (mk, name) => mk?.catalog?.find(p => p.name === name)?.latest ?? null;
function order(mk) {
  const rank = r => (mk?.catalog ? mk.catalog.findIndex(p => p.name === nameOf(r)) : 0);
  return (a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id) || byPlace(a, b);
}

// Rows to update: live, not orphaned, below the latest version or with an unknown one.
function plan(before, mk) {
  return before.filter(live(mk)).filter(r => !orphaned(r)).sort(order(mk))
    .filter(r => { const latest = latestOf(mk, nameOf(r)); return latest === null || !atLeast(r.version, latest); });
}

function status(br, ar, latest, afterRead) {
  if (orphaned(br || ar)) return 'orphan';
  if (!afterRead) return latest !== null && atLeast(br.version, latest) ? 'current' : 'unknown';
  if (!ar) return 'failed';
  if (latest !== null && !atLeast(ar.version, latest)) return 'failed';
  if (br && ar.version !== br.version) return 'updated';
  return latest === null ? 'unknown' : 'current';
}

function report(before, after, mk, project) {
  const snap = after || before;
  const places = [...new Map([...before, ...(after || [])].map(r => [keyOf(r), r])).values()].filter(live(mk)).sort(order(mk));
  const rows = places.map(p => {
    const br = before.find(r => keyOf(r) === keyOf(p)), ar = after?.find(r => keyOf(r) === keyOf(p));
    const latest = latestOf(mk, nameOf(p)), st = status(br, ar, latest, !!after);
    return { name: nameOf(p), scope: p.scope, projectPath: p.projectPath, before: br ? br.version : null,
      after: after ? (ar ? ar.version : null) : br.version, latest, status: st, ...(st === 'orphan' ? { command: uninstallOf(p) } : {}) };
  });
  const text = read(mk?.notes);
  const groups = new Map();
  for (const r of rows.filter(x => x.status === 'updated' && known(x.before) && known(x.after))) {
    const k = `${known(r.before)}>${known(r.after)}`;
    if (!groups.has(k)) groups.set(k, { from: known(r.before), to: known(r.after), names: [] });
    if (!groups.get(k).names.includes(r.name)) groups.get(k).names.push(r.name);
  }
  const installed = new Set(snap.map(nameOf));
  const gone = snap.filter(r => !live(mk)(r)).sort(byPlace);
  return {
    rows,
    changes: [...groups.values()].sort((a, b) => cmp(b.to, a.to) || cmp(a.from, b.from)).map(g => ({ ...g, ...releaseNotes(text, g.from, g.to) })),
    // `uninstall` knows no managed scope: such a plugin is listed without a command.
    gone: [...new Set(gone.map(nameOf))].sort()
      .map(name => ({ name, commands: gone.filter(r => nameOf(r) === name && r.scope !== 'managed').map(uninstallOf) })),
    available: (mk?.catalog || []).filter(p => !installed.has(p.name))
      .map(p => ({ name: p.name, description: p.description, command: `claude plugin install ${p.name}@${MARKET}` })),
    reload: !after || rows.some(r => r.status === 'updated'),
    otherProjects: [...new Set(snap.filter(r => nameOf(r) === 'brewcode' && placed(r) && isDir(r.projectPath) && real(r.projectPath) !== real(project))
      .map(r => r.projectPath))].sort(),
  };
}

// Table of this project's setups from the freshly installed brewcode; null = not installed here, no `.claude/`, or no answer.
function setupStatus(rows, project, env) {
  const own = rows.filter(r => nameOf(r) === 'brewcode' && (!placed(r) || real(r.projectPath) === real(project))).sort(byPlace).at(-1);
  if (!own?.installPath || !isDir(join(project, '.claude'))) return null;
  const script = join(own.installPath, 'skills', 'setup-status', 'scripts', 'setup-status.mjs');
  const r = spawnSync(process.execPath, [script, '--project', project, '--todo'], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const text = (r.stdout || '').trim();
  return r.status !== null && text ? { rc: r.status, text } : null;
}

function update(project, env) {
  const failed = [], warnings = [];
  // stdout, or null after a failure; stderr of a command that worked is a warning, kept once.
  const claude = (args, row = {}) => {
    const r = spawnSync('claude', ['plugin', ...args], { cwd: placed(row) ? row.projectPath : project, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const err = (r.stderr || '').trim();
    if (r.status === 0) { if (err && !warnings.includes(err)) warnings.push(err); return r.stdout; }
    failed.push({ command: inPlace(row, `claude plugin ${args.join(' ')}`), error: (err || r.error?.message || (r.stdout || '').trim() || `exit ${r.status ?? r.signal}`).slice(0, 500) });
    return null;
  };
  const list = () => rowsOf(json(claude(['list', '--json'])));
  const facts = { rows: [], changes: [], gone: [], available: [], reload: false, otherProjects: [] };
  const done = (more, mk, error) => ({ ...facts, ...more, failed, warnings, autoUpdate: mk ? mk.autoUpdate : null, notesUrl: NOTES_URL, ...(error ? { error } : {}) });

  const before = list();
  if (!before) return done({ setupStatus: null }, null, 'no-inventory');
  claude(['marketplace', 'update', MARKET]);
  const mk = marketplace(env);
  for (const r of plan(before, mk)) claude(['update', r.id, '--scope', r.scope], r);
  const after = list();
  return done({ ...report(before, after, mk, project), setupStatus: setupStatus(after || before, project, env) }, mk,
    !after ? 'after-unreadable' : !mk?.catalog ? 'no-catalog' : null);
}

function main(argv, env) {
  const project = argv.length ? argv[1] && resolve(argv[1]) : process.cwd();
  if (argv.length && (argv.length !== 2 || argv[0] !== '--project' || !isDir(project))) {
    process.stderr.write(`update.mjs: bad arguments: ${argv.join(' ')}\n${USAGE}\n`);
    return 2;
  }
  const out = update(project, env);
  process.stdout.write(`${JSON.stringify(out)}\n`);
  return out.error ? 1 : 0;
}

// Importing (tests) must not run the CLI.
if (process.argv[1] && real(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2), process.env);
