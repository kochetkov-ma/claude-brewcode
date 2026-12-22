#!/usr/bin/env node
// Retention of closed tasks for the board in this folder; written by brewtools:task-board-setup. Rules: TRACKER.md 6.
// Prints what the same command with --apply deletes. Kept: files not committed, named by path in a document or by id in an open task, specs of a kept record.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, realpathSync, rmdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = 'usage: node prune.mjs [--keep <n>|all] [--assets] [--apply]';
const OPEN = ['backlog', 'todo', 'progress'];
// They only list tasks, so a mention there keeps nothing.
const LISTS = ['board.md', 'task-graph.md', 'INDEX.md', 'PROGRESS.md'];
const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C' };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[k];

function git(dir, ...args) {
  const r = spawnSync('git', ['-C', dir, ...args], { env, encoding: 'utf8', maxBuffer: 2 ** 29 });
  // git grep: rc 1 = no match; an unreadable file is only an `error:` line with rc 0 or 1.
  const ok = r.status === 0 || (r.status === 1 && args[0] === 'grep');
  if (r.error || !ok || /^(error|fatal):/m.test(r.stderr)) throw new Error(`git ${args[0]} failed: ${r.error?.message ?? r.stderr.trim()}`);
  return r.stdout;
}

const ls = (dir) => { try { return readdirSync(dir, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
const walk = (dir, rel) => ls(join(dir, rel)).flatMap((e) => (e.isDirectory() ? walk(dir, `${rel}/${e.name}`) : [{ path: `${rel}/${e.name}`, link: !e.isFile() }]));
const isMd = (path) => /\.md$/i.test(path);

// Files below dir that are committed and unchanged since, relative to dir. `H` = tracked without skip-worktree or assume-unchanged.
export function committed(dir) {
  const prefix = git(dir, 'rev-parse', '--show-prefix').replace(/\n$/, '');
  const dirty = new Set(git(dir, 'status', '--porcelain', '-z', '--no-renames', '--untracked-files=no', '--', '.').split('\0').map((l) => l.slice(3)));
  const tracked = git(dir, 'ls-files', '-z', '-v', '--full-name').split('\0').filter((l) => l.startsWith('H ')).map((l) => l.slice(2));
  return new Set(tracked.filter((p) => !dirty.has(p)).map((p) => p.slice(prefix.length)));
}

function updatedOf(text) {
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  const day = /^updated:\s*["']?(\d{4}-\d\d-\d\d)/m.exec(head)?.[1];
  return day && !Number.isNaN(Date.parse(day)) ? day : null;
}

function keepClosed(dir) {
  try { return JSON.parse(readFileSync(join(dir, '.kit.json'), 'utf8')).keepClosed; } catch { return 'all'; }
}

// A mention ends at the first character outside this set (space, bracket), so names are cut there before they are compared.
const cut = (name) => /^[\p{L}\p{N}\p{M}_./-]*/u.exec(name)[0].replace(/[./]+$/, '');

// Answers which living document names a candidate: the file, a folder above it, or a pattern such as `specs/<ID>-*`.
// Only the part from the entry on counts: relative links and links to the task's former folder name it too.
function references(dir, closedEntries, candidates) {
  const [top, prefix] = git(dir, 'rev-parse', '--show-toplevel', '--show-prefix').split('\n');
  const entries = new Set(candidates.map((f) => cut(f.path.split('/')[1])));
  const paths = new Map(), patterns = new Map();
  const add = (map, key, file) => { if (!map.has(key)) map.set(key, file); };
  // Fixed strings only: a regular expression costs git grep 100 times the CPU, 50 s in a 3 GB repository.
  const found = git(top, 'grep', '-IzlF', '--untracked', '--no-color', ...['closed/', 'specs/', ...[...entries].map((e) => e.replace(/\.md$/, ''))].flatMap((s) => ['-e', s])).split('\0').filter(Boolean);
  // git grep skips ignored files; a global ignore of .claude/ must not hide an open task of this board.
  const board = walk(dir, '.').filter((f) => !f.link && isMd(f.path)).map((f) => prefix + posix.normalize(f.path));
  for (const file of new Set([...found, ...board])) {
    if (file.startsWith(prefix)) {
      const own = file.slice(prefix.length), [folder, entry] = own.split('/');
      if (LISTS.includes(own) || folder === 'closed' || (folder === 'specs' && closedEntries.has(entry))) continue;
    }
    const text = readFileSync(join(top, file), 'utf8').replace(/(?:%[0-9a-f]{2})+/gi, (m) => { try { return decodeURIComponent(m); } catch { return m; } });
    for (const [token] of text.matchAll(/[\p{L}\p{N}\p{M}_./-]+[*{]?/gu)) {
      if (!/[./]/.test(token)) continue;
      const name = posix.normalize(token.replace(/[*{]$/, '')), parts = name.replace(/[./]+$/, '').split('/');
      const start = /[*{]$/.test(token) && /(?:closed|specs)\/(.+)/.exec(name)?.[1];
      if (start) add(patterns, start, file);
      const at = parts.findIndex((p) => entries.has(p) || entries.has(`${p}.md`)), key = parts.slice(at).join('/');
      if (at < 0 || !(/[./]/.test(parts.join('/')) || name.endsWith('/'))) continue;
      add(paths, key, file);
      if (!name.endsWith('/') && (parts[at - 1] === 'closed' || !entries.has(key))) add(paths, `${key}.md`, file);
    }
  }
  return ({ path, id }) => {
    const own = path.slice(path.indexOf('/') + 1);
    for (let p = cut(own); p !== '.'; p = posix.dirname(p)) if (paths.has(p)) return paths.get(p);
    for (const [start, file] of patterns) if (own.startsWith(start) && start.startsWith(id)) return file;
    return null;
  };
}

export function plan(dir, { keep: wanted = keepClosed(dir) } = {}) {
  const keep = Number.isInteger(wanted) && wanted >= 0 ? wanted : 'all';
  const read = (path) => readFileSync(join(dir, path), 'utf8');
  const stems = (folder) => ls(join(dir, folder)).map((e) => e.name).filter((n) => n.endsWith('.md') && n !== 'README.md').map((n) => n.slice(0, -3));
  const rowId = (line) => /^\s*\|[\s[`*]*([A-Z][A-Za-z0-9-]+)/.exec(line)?.[1];

  const open = new Set(OPEN.flatMap(stems));
  const closed = new Set(stems('closed').filter((id) => !open.has(id) && cut(id)));
  const ids = [...new Set([...open, ...closed, ...read('board.md').split('\n').map(rowId).filter(Boolean)])].sort((a, b) => b.length - a.length);
  // A capital after the id belongs to another task, one without a file or a row: no owner, so its entry is never touched.
  const owner = (name) => ids.find((id) => name === id || (name.startsWith(id) && /^[-._](?!\p{Lu})/u.test(name.slice(id.length))));
  const dated = [...closed].map((id) => ({ id, day: updatedOf(read(`closed/${id}.md`)) })).filter((t) => t.day)
    .sort((a, b) => (a.day === b.day ? (a.id < b.id ? -1 : 1) : a.day < b.day ? 1 : -1));
  const old = new Set(keep === 'all' ? [] : dated.slice(keep).map((t) => t.id));

  const entries = ls(join(dir, 'specs')).map((e) => ({ name: e.name, id: owner(e.name),
    files: e.isDirectory() ? walk(dir, `specs/${e.name}`) : [{ path: `specs/${e.name}`, link: !e.isFile() }] }));
  const size = (f) => (f.link ? 0 : statSync(join(dir, f.path)).size);
  const large = entries.map((e) => ({ path: `specs/${e.name}`, size: e.files.reduce((n, f) => n + size(f), 0) })).filter((e) => e.size > 2 ** 20);
  const mine = entries.filter((e) => closed.has(e.id));
  const candidates = [
    ...ls(join(dir, 'closed')).filter((e) => old.has(e.name.slice(0, -3))).map((e) => ({ path: `closed/${e.name}`, link: !e.isFile(), id: e.name.slice(0, -3), list: 'old' })),
    ...mine.flatMap((e) => e.files.map((f) => ({ ...f, id: e.id, list: isMd(f.path) ? 'old' : 'assets' }))).filter((f) => f.list === 'assets' || old.has(f.id)),
  ];

  const out = { keep, closed: closed.size, old: [], assets: [], kept: [], rows: [], large };
  if (!candidates.length) return out;
  const openTexts = OPEN.flatMap((d) => walk(dir, d)).filter((f) => !f.link).map((f) => [f.path, read(f.path)]);
  const openNaming = (id) => {
    const re = new RegExp(`(^|[^A-Za-z0-9-])${id.replace(/[^\w-]/g, '\\$&')}($|[^A-Za-z0-9-])`);
    return openTexts.find(([, text]) => re.test(text))?.[0];
  };
  const namedBy = references(dir, new Set(mine.map((e) => e.name)), candidates);
  const by = new Map(candidates.map((f) => [f, namedBy(f) ?? (f.path.startsWith('closed/') ? openNaming(f.id) : null)]));
  // Last, right before a deletion: nothing slow may stand between this answer and the unlink.
  const safe = committed(dir), stays = new Set();
  // Records come first: one that stays keeps its Markdown specs, else it would point to files that are gone.
  for (const f of candidates) {
    const why = f.link ? 'symlink' : !safe.has(f.path) ? 'not committed' : by.get(f) ? `named by ${by.get(f)}` : f.list === 'old' && stays.has(f.id) ? `closed/${f.id}.md stays` : null;
    if (why && f.path.startsWith('closed/')) stays.add(f.id);
    if (why) out.kept.push({ path: f.path, list: f.list, why });
    else out[f.list].push({ path: f.path, id: f.id, size: size(f) });
  }
  const gone = new Set(out.old.filter((f) => f.path.startsWith('closed/')).map((f) => f.id));
  for (const list of LISTS.filter((l) => ls(dir).some((e) => e.name === l)))
    read(list).split('\n').forEach((line, i) => { if (gone.has(rowId(line))) out.rows.push(`${list}:${i + 1} ${rowId(line)}`); });
  return out;
}

export const total = (files) => `${files.length} files, ${(files.reduce((n, f) => n + f.size, 0) / 2 ** 20).toFixed(1)} MB`;

function main(dir, argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--keep' && /^(\d+|all)$/.test(argv[i + 1] ?? '')) { o.keep = argv[++i]; if (o.keep !== 'all') o.keep = Number(o.keep); }
    else if (argv[i] === '--assets') o.assets = true;
    else if (argv[i] === '--apply') o.apply = true;
    else { console.error(USAGE); return 2; }
  }
  const p = plan(dir, o), files = [...p.old, ...(o.assets ? p.assets : [])];
  for (const f of files) console.log(`DELETE ${f.path} ${Math.ceil(f.size / 1024)} KB`);
  for (const f of p.kept) if (f.list === 'old' || o.assets) console.log(`KEEP ${f.path} ${f.why}`);
  for (const r of p.rows) console.log(`ROW ${r}`);
  for (const e of p.large) console.log(`LARGE ${e.path} ${(e.size / 2 ** 20).toFixed(1)} MB`);
  console.log(`OLD ${total(p.old)} (closed: ${p.closed}, newest kept: ${p.keep})`);
  console.log(`ASSETS ${total(p.assets)}${o.assets ? '' : ' (listed and deleted only with --assets)'}`);
  if (!o.apply) { console.log('Dry run, nothing deleted.'); return 0; }
  for (const f of files) {
    unlinkSync(join(dir, f.path));
    for (let d = dirname(f.path); d.includes('/'); d = dirname(d)) { try { rmdirSync(join(dir, d)); } catch { break; } }
  }
  console.log(`Deleted ${total(files)}. Commit .claude/features with the close.`);
  return 0;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && realpathSync(process.argv[1]) === self) {
  try { process.exitCode = main(dirname(self), process.argv.slice(2)); } catch (e) { console.error(`ERROR ${e.message}`); process.exitCode = 1; }
}
