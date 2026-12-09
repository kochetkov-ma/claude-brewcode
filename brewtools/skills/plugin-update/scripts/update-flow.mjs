#!/usr/bin/env node
// plugin-update facts: which installed claude-brewcode rows to update, then JSON facts + release-note slices for the report.
// Usage: update-flow.mjs plan <dir> | report <dir>; exit 0 ok, 1 degraded (`error` set, JSON still printed), 2 usage.
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCOPES = ['user', 'managed', 'project', 'local'];
const HEADING = /^(#{1,6}\s|---\s*$)/;
const REF = join(dirname(fileURLToPath(import.meta.url)), '..', 'references', 'update-flow.md');
const USAGE = 'usage: update-flow.mjs plan <dir> | report <dir>';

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
const scopeRank = s => (SCOPES.includes(s) ? SCOPES.indexOf(s) : SCOPES.length);
const keyOf = r => `${r.id}\u0000${r.scope}\u0000${r.projectPath ?? ''}`;
const byPlace = (a, b) => scopeRank(a.scope) - scopeRank(b.scope) || String(a.projectPath ?? '').localeCompare(String(b.projectPath ?? ''));
const placed = r => ['project', 'local'].includes(r.scope);
const orphaned = r => placed(r) && !isDir(r.projectPath);

/** Parses the single json fence of references/update-flow.md section 3: `{market, notesUrl, caps}`. */
export function loadData(text = readFileSync(REF, 'utf8')) {
  const m = text.replace(/\r\n?/g, '\n').match(/^```json\n([\s\S]*?)\n```$/m);
  if (!m) throw new Error('update-flow.md: no json data block');
  return JSON.parse(m[1]);
}

// `claude plugin list --json` array -> rows; anything else -> null (inventory unknown).
function rowsOf(value) {
  if (!Array.isArray(value)) return null;
  return value.filter(r => r && typeof r.id === 'string').map(r => ({
    id: r.id, version: typeof r.version === 'string' ? r.version : 'unknown', scope: r.scope || 'user', projectPath: r.projectPath || null }));
}

/** Marketplace clone: catalog in order, latest per plugin (its plugin.json, else the catalog version), notes, autoUpdate. */
export function marketplace(env, market) {
  const root = env.CLAUDE_CODE_PLUGIN_CACHE_DIR || join(env.CLAUDE_CONFIG_DIR || join(env.HOME || homedir(), '.claude'), 'plugins');
  const entry = (json(read(join(root, 'known_marketplaces.json'))) || {})[market];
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
  return { loc, catalog, notes: join(loc, 'RELEASE-NOTES.md'), autoUpdate: entry.autoUpdate === true };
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

/** Every `## vX.Y.Z` section parsed: {version, bullets, requirement, migration, removed, fallback}; file order. */
export function parseNotes(text) {
  const sections = [];
  let cur = null;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const h = line.match(/^## v(\d+\.\d+\.\d+)(?:\s|$)/);
    if (h) { cur = { version: h[1], lines: [] }; sections.push(cur); } else if (line.startsWith('## ')) cur = null; else if (cur) cur.lines.push(line);
  }
  return sections.map(parseSection);
}

/** Notes for versions in (from, to], newest first; bullets capped per version and in total, migration and removed never.
 *  A block bullet repeated as a migration bullet of its version shows once, as the migration. */
export function releaseNotes(text, from, to, caps = { perVersion: 5, total: 40 }) {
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

// Uninstall per install place: project/local run from projectPath (created first when gone).
export const uninstallOf = r => (placed(r) && r.projectPath
  ? `(${orphaned(r) ? `mkdir -p "${r.projectPath}" && ` : ''}cd "${r.projectPath}" && claude plugin uninstall ${r.id} --scope ${r.scope})`
  : `claude plugin uninstall ${r.id}${r.scope && r.scope !== 'user' ? ` --scope ${r.scope}` : ''}`);

function context(dir, env, data) {
  const mk = marketplace(env, data.market);
  const catalog = mk ? mk.catalog : null;
  const latest = name => catalog?.find(p => p.name === name)?.latest ?? null;
  const ours = rows => rows && rows.filter(r => split(r.id)[1] === data.market);
  // Catalog unreadable -> nothing is "gone": every own row stays in play.
  const live = r => !catalog || catalog.some(p => p.name === split(r.id)[0]);
  const rank = r => (catalog ? catalog.findIndex(p => p.name === split(r.id)[0]) : 0);
  const order = (a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id) || byPlace(a, b);
  return { mk, catalog, latest, ours, live, order, before: ours(rowsOf(json(read(join(dir, 'before.json'))))) };
}

function plan(dir, env, data) {
  const cx = context(dir, env, data);
  const out = {
    update: (cx.before || []).filter(cx.live).sort(cx.order)
      .map(r => ({ id: r.id, scope: r.scope, projectPath: r.projectPath, before: r.version, latest: cx.latest(split(r.id)[0]), orphan: orphaned(r) }))
      .filter(u => u.latest === null || !atLeast(u.before, u.latest)),
    catalog: cx.catalog ? 'ok' : 'unreadable',
  };
  if (!cx.before) out.error = 'no-inventory';
  return { text: `${JSON.stringify(out)}\n`, rc: out.error ? 1 : 0 };
}

function status(br, ar, latest, afterRead) {
  if (orphaned(br || ar)) return 'orphan';
  if (!afterRead) return latest !== null && atLeast(br.version, latest) ? 'current' : 'unknown';
  if (!ar) return 'failed';
  if (latest !== null && !atLeast(ar.version, latest)) return 'failed';
  if (br && ar.version !== br.version) return 'updated';
  return latest === null ? 'unknown' : 'current';
}

function report(dir, env, cwd, data) {
  const cx = context(dir, env, data);
  const empty = { rows: [], changes: [], gone: [], available: [], next: { reload: false, setupUpgrade: null },
    autoUpdate: cx.mk ? cx.mk.autoUpdate : null, notesUrl: data.notesUrl };
  if (!cx.before) return { text: `${JSON.stringify({ ...empty, error: 'no-inventory' })}\n`, rc: 1 };
  const after = cx.ours(rowsOf(json(read(join(dir, 'after.json')))));
  const snap = after || cx.before;
  const places = [...new Map([...cx.before, ...(after || [])].map(r => [keyOf(r), r])).values()].filter(cx.live).sort(cx.order);
  const rows = places.map(p => {
    const br = cx.before.find(r => keyOf(r) === keyOf(p)), ar = after?.find(r => keyOf(r) === keyOf(p));
    const name = split(p.id)[0], latest = cx.latest(name), st = status(br, ar, latest, !!after);
    return { name, scope: p.scope, projectPath: p.projectPath, before: br ? br.version : null,
      after: after ? (ar ? ar.version : null) : (br ? br.version : null), latest, status: st, ...(st === 'orphan' ? { command: uninstallOf(p) } : {}) };
  });
  const text = read(cx.mk?.notes);
  const groups = new Map();
  for (const r of rows.filter(x => x.status === 'updated' && known(x.before) && known(x.after))) {
    const k = `${known(r.before)}>${known(r.after)}`;
    if (!groups.has(k)) groups.set(k, { from: known(r.before), to: known(r.after), names: [] });
    if (!groups.get(k).names.includes(r.name)) groups.get(k).names.push(r.name);
  }
  const changes = [...groups.values()].sort((a, b) => cmp(b.to, a.to) || cmp(a.from, b.from))
    .map(g => ({ ...g, ...releaseNotes(text, g.from, g.to, data.caps) }));
  const installed = new Set(snap.map(r => split(r.id)[0]));
  const gone = !cx.catalog ? [] : [...new Set(snap.filter(r => !cx.live(r)).map(r => split(r.id)[0]))].sort()
    .map(name => ({ name, commands: snap.filter(r => split(r.id)[0] === name).sort(byPlace).map(uninstallOf) }));
  const available = (cx.catalog || []).filter(p => !installed.has(p.name))
    .map(p => ({ name: p.name, description: p.description, command: `claude plugin install ${p.name}@${data.market}` }));
  const code = snap.filter(r => split(r.id)[0] === 'brewcode').map(r => known(r.version)).filter(Boolean).sort(cmp).at(-1) ?? null;
  let setupUpgrade = null;
  if (installed.has('brewcode') && isDir(join(cwd, '.claude'))) {
    const here = real(cwd);
    const others = [...new Set(snap.filter(r => split(r.id)[0] === 'brewcode' && placed(r) && isDir(r.projectPath) && real(r.projectPath) !== here)
      .map(r => r.projectPath))].sort();
    setupUpgrade = { version: code, others };
  }
  const out = { ...empty, rows, changes, gone, available,
    next: { reload: !after || rows.some(r => r.status === 'updated'), setupUpgrade } };
  if (!after) out.error = 'after-unreadable';
  else if (!cx.catalog) out.error = 'no-catalog';
  return { text: `${JSON.stringify(out)}\n`, rc: out.error ? 1 : 0 };
}

function main(argv, env, cwd) {
  const [cmd, ...rest] = argv;
  const usage = msg => ({ text: '', err: `update-flow.mjs: ${msg}\n${USAGE}\n`, rc: 2 });
  if (!['plan', 'report'].includes(cmd)) return usage(cmd ? `unknown command: ${cmd}` : 'no command');
  if (rest.length !== 1 || !isDir(rest[0])) return usage(`${cmd} needs one existing <dir>`);
  let data;
  try { data = loadData(); } catch (e) { return { text: `${JSON.stringify({ error: 'no-data' })}\n`, err: `${e.message}\n`, rc: 1 }; }
  return cmd === 'plan' ? plan(rest[0], env, data) : report(rest[0], env, cwd, data);
}

/** Run only when executed directly; importing (tests) must not run the CLI. Doubt -> run. */
function invokedDirectly() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return true;
  }
}

if (invokedDirectly()) {
  const r = main(process.argv.slice(2), process.env, process.cwd());
  if (r.err) process.stderr.write(r.err);
  process.stdout.write(r.text);
  process.exitCode = r.rc;
}
