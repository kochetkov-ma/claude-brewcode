// Plans the move of a board from kit 7 and older (status folders, specs/) to one folder per task; writes nothing itself.
// Paths are relative to features/. The answer after a killed run equals the first one: it looks at both layouts.
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, posix } from 'node:path';

const STATUSES = ['backlog', 'todo', 'progress', 'closed'];
export const FOLDERS = [...STATUSES, 'specs'];
// Kit files that are gone, and what a link to them leads to now.
export const GONE = { 'TASK_TEMPLATE.md': 'templates/task.md', 'prune.mjs': 'tasks.mjs', 'backlog/README.md': 'TRACKER.md', 'specs/SPEC_TEMPLATE.md': 'templates/spec.md', 'specs/DESIGN_TEMPLATE.md': 'templates/spec.md' };
// Lists and session notes that the script answers now; only their copies stay.
const NOTES = ['PROGRESS.md', 'INDEX.md', 'task-graph.md', 'ANTI-DRIFT.md'], METHOD = 'METHODOLOGY.md';
// `{`: a list such as features/{todo,closed}/.
export const OLD_NAMES = [...FOLDERS, '{', ...Object.keys(GONE), ...NOTES, METHOD];
const ROOTS = ['tasks', 'archive'], LAYOUT = ['board.md', 'TRACKER.md', 'tasks.mjs', '.kit.json', '.gitignore', '.DS_Store', 'templates', 'tasks', 'commons', 'archive'];

const ID = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/, HEAD = /^---\r?\n((?:.*\r?\n)*?)---[ \t]*(?:\r?\n|$)/, DAY = /^\d{4}-\d\d-\d\d/;
const LEVELS = { none: 'none', '--': 'none', short: 'short', full: 'full', 'design-only': 'full' };
export const ifThere = (fn) => { try { return fn(); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
export const ls = (dir) => ifThere(() => readdirSync(dir, { withFileTypes: true })) ?? [];
export const walk = (dir, rel) => ls(join(dir, rel)).flatMap((e) => { const p = posix.join(rel, e.name); return e.isDirectory() ? walk(dir, p) : [p]; });
export const some = (items, max = 10) => `${items.slice(0, max).join(', ')}${items.length > max ? `, +${items.length - max} more` : ''}`;
export const cell = (value) => String(value).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim() || '--';
// A file in another encoding keeps its bytes: latin1 maps each of them to one character and back.
const encodingOf = (raw) => (Buffer.from(raw.toString()).equals(raw) ? 'utf8' : 'latin1');
const stem = (path) => basename(path, '.md');
const slug = (name) => `T-${name.normalize('NFKD').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
const dir1 = (path) => path.split('/')[0];

// Also with the new block in it: any writing command adds one to the old board.md that a stopped upgrade or a merge left.
const withoutBlock = (text) => text.replace(/<!-- tasks:begin[^]*?<!-- tasks:end -->(?:\r?\n)?/, '');
export const isOldBoard = (text) => text !== null && (!text.includes('<!-- tasks:begin') || /^## (?:progress|todo|closed)\b[^#|]*\n\|\s*id\s*\|/im.test(withoutBlock(text)));

// Kit 7 wrote METHODOLOGY.md once and did not record it. Nobody has edited it if every line is one the kit wrote from these vars.
function isKitMethod(text, vars) {
  const rows = (vars?.methods ?? []).map((m) => `| ${[m.domain, m.instructions, m.review, m.checks].map(cell).join(' | ')} |`);
  const kit = ['', '| Domain | Instructions | Review | Checks |', '|---|---|---|---|', 'How work in each domain is reviewed and checked. A task takes its row at the start of work. Only commands that were run once; a missing check is written as a gap.', ...rows];
  return text !== null && text.replace(HEAD, '').split(/\r?\n/).every((l) => kit.includes(l) || /^(?:# .* task methodology|\| [A-Z0-9]+ \| -- \| -- \| missing \|)$/.test(l));
}

// Files of the old kit itself: they go, and an edited or unrecorded one is saved first by the caller. `vars`: of the old record.
export function retired(dir, vars) {
  const method = isKitMethod(ifThere(() => readFileSync(join(dir, METHOD), 'utf8')), vars) ? [METHOD] : [];
  return [...Object.keys(GONE), ...NOTES, ...method, ...FOLDERS.map((d) => `${d}/.gitkeep`)].filter((p) => existsSync(join(dir, p)));
}
const inOldPlaces = (dir) => [...FOLDERS.flatMap((d) => walk(dir, d)), ...[METHOD, ...Object.keys(GONE), ...NOTES].filter((p) => !p.includes('/') && existsSync(join(dir, p)))];
// A capital or `-` and a digit after the id belong to the id of another task.
const belongs = (name, id) => name.startsWith(id) && /^(?:$|\/|[._](?!\p{Lu})|-(?![\p{Lu}\d]))/u.test(name.slice(id.length));

// Git follows files that moved: a merge can put a new task and its documents into the folder of another one, tasks/<A>/<B>.md.
// Each task file comes last: while it is there, a killed run finds the rest again.
const strays = (dir, wanted) => ROOTS.flatMap((root) => ls(join(dir, root)).filter((e) => e.isDirectory() && existsSync(join(dir, root, e.name, `${e.name}.md`))).flatMap(({ name: at }) => {
  const ids = ls(join(dir, root, at)).filter((e) => e.isFile() && e.name.endsWith('.md') && e.name !== `${at}.md`).map((e) => stem(e.name)).filter((id) => ID.test(id) && wanted(id) && field(HEAD.exec(readFileSync(join(dir, root, at, `${id}.md`), 'utf8'))?.[1] ?? '', 'id') === id);
  return walk(dir, `${root}/${at}`).filter((p) => ids.some((id) => belongs(p.split('/').slice(2).join('/'), id))).sort((a, b) => ids.includes(stem(a)) - ids.includes(stem(b)));
}));
export const oldFiles = (dir) => [...inOldPlaces(dir), ...strays(dir, (id) => !ROOTS.some((root) => existsSync(join(dir, root, id, `${id}.md`))))];
// What lies in features/ and is not part of any kit.
export const notOurs = (dir) => ls(dir).map((e) => e.name + (e.isDirectory() ? '/' : '')).filter((n) => ![...LAYOUT, ...OLD_NAMES].includes(n.replace(/\/$/, '')) && !n.endsWith('.tmp'));

// ---- texts

// The value of a frontmatter key, without quotes and without the comments of the old template.
function field(head, key) {
  const raw = new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(head)?.[1].trim();
  return /^(["']).*\1/.test(raw ?? '') ? /^(["'])(.*?)\1/.exec(raw)[2] : raw?.replace(/(?:^|\s+)#.*$/, '');
}

function taskText(text, { id, status, name }, isEpic) {
  const found = HEAD.exec(text), eol = /\r\n/.test(found?.[0] ?? '') ? '\r\n' : '\n', head = found?.[1] ?? '', lines = head.split(/\r?\n/).slice(0, -1);
  const get = (key) => field(head, key), at = (key) => lines.findIndex((l) => l.startsWith(`${key}:`));
  const put = (key, value, from = key) => { const i = at(from); if (i < 0) lines.push(`${key}: ${value}`); else lines[i] = `${key}: ${value}`.trimEnd(); };
  put('id', id);
  if (!get('title')) put('title', JSON.stringify(/^#+[ \t]+(.*\S)/m.exec(text)?.[1] ?? name.replace(/[-_]+/g, ' ')));
  put('status', status);
  for (const key of ['priority', 'owner', 'created', 'closed']) if (at(key) >= 0 && /\s#/.test(lines[at(key)])) put(key, get(key));
  if (at('spec') >= 0) put('spec', LEVELS[get('spec') || 'none'] ?? 'short');
  if (at('epic') < 0 && !id.startsWith('EPIC-') && isEpic(get('parent'))) put('epic', get('parent'), 'parent');
  const day = DAY.exec(get('updated') ?? '')?.[0];
  if (status === 'closed' && day && !get('closed')) put('closed', day, at('closed') < 0 ? 'updated' : 'closed');
  if (at('updated') >= 0) lines.splice(at('updated'), 1);
  return `---${eol}${lines.join(eol)}${eol}---${eol}${found ? text.slice(found[0].length) : eol + text}`;
}

// Rows of the Progress, Todo, Backlog and Closed tables; the other tables of a board list no tasks.
function rowsOf(board) {
  const rows = [];
  let status = null, head = [];
  for (const line of board.split(/\r?\n/)) {
    if (/^#/.test(line)) status = /^#+\s*(progress|todo|backlog|closed)\b/i.exec(line)?.[1].toLowerCase() ?? null;
    if (!status || !/^\s*\|/.test(line)) continue;
    const cells = line.split(/(?<!\\)\|/).slice(1).map((c) => c.trim().replace(/\\\|/g, '|')), id = /^[[`*~\s]*([A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+)/.exec(cells[0])?.[1];
    const cell = (name) => { const v = cells[head.findIndex((h) => h.startsWith(name))] ?? ''; return /^-*$/.test(v) ? '' : v; };
    if (/^id$/i.test(cells[0])) head = cells.map((c) => c.toLowerCase());
    else if (id) rows.push({ id, status, line: line.trim(), title: cell('title'), priority: /^P\d$/.exec(cell('prio'))?.[0], owner: cell('owner'), note: cell('closed in') });
  }
  return rows;
}
const rowText = (r) => ['---', `id: ${r.id}`, `title: ${JSON.stringify(r.title || r.id)}`, `status: ${r.status}`,
  ...['priority', 'owner', 'note'].filter((k) => r[k]).map((k) => `${k}: ${JSON.stringify(r[k])}`), '---', '', '## Context', '', 'The old board had no file for this task, only this row:', '', `> ${r.line}`, ''].join('\n');

// The user's own text of an old board, before and after its tables, without the introductions and the counts the kit wrote. `left`: lines between the tables.
function proseOf(board, template) {
  const parts = board.replace(/\r\n/g, '\n').replace(HEAD, '').split(/^(?=## )/m), isTable = (p) => /^## (?:progress|todo|backlog|closed|feature specs)\b/i.test(p);
  const clean = (part) => part.replace(/^[-*> \t]*counts:.*\n?/gim, '').replace(/^- \*\*(?:Live|Focus):\*\* (?:--|\(set on first close\))\n?/gm, '')
    .split(/\n{2,}/).filter((p) => p.trim() && !p.includes('TASK_TEMPLATE.md') && !template.split(/\n{2,}/).includes(p.trim())).join('\n\n').trim();
  // A heading whose text is all gone goes too.
  const join = (some) => some.filter((p) => !isTable(p)).map(clean).filter((p) => p && !/^## .*$/.test(p)).join('\n\n');
  const first = parts.findIndex(isTable), split = first < 0 ? parts.length : first, before = join(parts.slice(0, split));
  return { title: /^# .*$/m.exec(before)?.[0], before: before.replace(/^# .*\n*/m, '').trim(), after: join(parts.slice(split)),
    left: parts.filter(isTable).flatMap((p) => p.split('\n').slice(1)).filter((l) => l.trim() && !/^\s*\||^[-*> `]*(?:\d+`? (?:items?|files?)\b|counts:)/i.test(l)).map((l) => l.trim()) };
}

// ---- links

const PLACE = '[\\p{L}\\p{N}_./-]*[\\p{L}\\p{N}_-]/?';
// A link target in <> or quotes may hold spaces; a whole URL matches without a group and stays.
const TOKEN = new RegExp(`(\\]\\(\\s*<?|^[ \\t]*\\[[^\\]\\n]+\\]:[ \\t]*<?|\\b(?:src|href)=["'])((?<=<)[^<>\\n#?]+|(?<=["'])[^"'\\n#?]+|[^)\\s>"'#?]+)|\\b\\w+://[^\\s<>()"'\`]+|(\\.claude/features/${PLACE}|(?<![\\p{L}\\p{N}_./-])(?:(?:\\.\\.?/)*(?:${FOLDERS.join('|')})/${PLACE}|[A-Z][A-Z0-9]*-[\\p{L}\\p{N}_-]+\\.[\\p{L}\\p{N}_.-]*[\\p{L}\\p{N}]))`, 'gmu');
// DEEP: a made-up place, so that paths may leave features/ without meeting the root of the disk.
const HOME = '.claude/features/', DEEP = '/1/2/3/4/5/6/7/8/9';

// Rewrites links and plain mentions of old paths in a Markdown text that moves from one place to another.
function rebase(text, from, to, { where, there, isTaskFile, count }) {
  const near = posix.dirname(from), now = posix.dirname(to), rel = (p) => posix.relative(posix.join(DEEP, now), posix.join(DEEP, p)) || '.';
  const link = (raw) => {
    let path;
    try { path = decodeURI(raw); } catch { return null; }
    if (/^(?:[a-z][\w+.-]*:|\/)/i.test(path)) return null;
    const old = posix.join(near, path).replace(/\/$/, ''), next = where(old, true) ?? (/^\.\.?\//.test(path) || there(old) ? old : null);
    if (next === null || posix.join(now, path).replace(/\/$/, '') === next) return next && raw;
    const out = rel(next) + (path.endsWith('/') ? '/' : '');
    return raw === path ? out : encodeURI(out);
  };
  const mention = (raw) => {
    const slash = raw.endsWith('/') ? '/' : '', give = (path, form, sure) => { const next = where(posix.normalize(path).replace(/\/$/, ''), sure); return next && form(next) + slash; };
    if (raw.startsWith(HOME)) return give(raw.slice(HOME.length), (p) => HOME + p, true);
    if (raw.startsWith('.')) return give(posix.join(near, raw), rel, true);
    if (FOLDERS.includes(dir1(raw))) return give(raw, (p) => p);
    return isTaskFile(raw) ? null : give(`specs/${raw}`, (p) => (posix.dirname(p) === now ? basename(p) : p));
  };
  return text.replace(TOKEN, (all, open, target, plain) => {
    const next = target ? link(target) ?? mention(target) : plain && mention(plain);
    if (!next || next === (plain ?? target)) return all;
    count.links++;
    return (open ?? '') + next;
  });
}

// ---- the plan

// `kit`: folder of the copies; `template`: the new board.md; `vars`: of the old record; `ignored`: did Git ignore this file; `skip`: strays that stay.
// Returns what to write, what to delete after it, and what to say.
export function planMove(dir, { kit, template, vars, ignored, skip = [] }) {
  const there = (path) => existsSync(join(dir, path)), read = (path) => ifThere(() => readFileSync(join(dir, path))), board = read('board.md')?.toString() ?? null;
  const olds = [...inOldPlaces(dir), ...strays(dir, (id) => !skip.includes(id))], gone = new Set(retired(dir, vars)), old = isOldBoard(board) ? withoutBlock(board) : null;
  const linked = olds.find((p) => lstatSync(join(dir, p)).isSymbolicLink());
  if (linked) throw new Error(`features/${linked} is a symlink; replace it by its file or remove it, then upgrade`);
  if (!olds.length && old === null) return null;

  const sources = olds.filter((p) => !gone.has(p) && basename(p) !== '.DS_Store');
  const isStray = (p) => ROOTS.includes(dir1(p)), nameIn = (p) => p.split('/').slice(isStray(p) ? 2 : 1).join('/');
  const isTask = (p) => p.endsWith('.md') && (isStray(p) ? ID.test(nameIn(p).slice(0, -3)) : STATUSES.includes(dir1(p)) && basename(p) !== 'README.md' && (p.split('/').length === 2 || ID.test(stem(p))));
  const stay = (root) => ls(join(dir, root)).filter((e) => e.isDirectory() && there(`${root}/${e.name}/${e.name}.md`)).map((e) => e.name);
  const live = new Set(stay('tasks')), archived = new Set(stay('archive').filter((id) => !live.has(id)));
  const home = (id) => `${archived.has(id) ? 'archive' : 'tasks'}/${id}`, titleOf = (text) => field(HEAD.exec(text)?.[1] ?? '', 'title');

  // Of two files with one id the one updated last comes first and gets the name.
  const tasks = sources.filter(isTask).map((path) => {
    const raw = read(path), encoding = encodingOf(raw), text = raw.toString(encoding).replace(/^\uFEFF/, ''), head = HEAD.exec(text)?.[1] ?? '', name = stem(path), status = !isStray(path) ? dir1(path) : [field(head, 'status')].find((s) => STATUSES.includes(s)) ?? 'todo';
    return { path, text, encoding, status, name, id: status !== 'backlog' || ID.test(name) ? name : null, own: field(head, 'id'), day: field(head, 'updated') ?? '' };
  }).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : STATUSES.indexOf(b.status) - STATUSES.indexOf(a.status)));
  const ids = new Set(tasks.map((t) => t.id).filter(Boolean)), named = new Map();
  for (const t of tasks.filter((x) => !x.id)) {
    const title = titleOf(taskText(t.text, { id: 'X', status: 'backlog', name: t.name }, () => false));
    const fits = (id) => { const other = read(`${home(id)}/${id}.md`); return !ids.has(id) && (other === null || titleOf(other.toString()) === title); };
    for (let n = 1; !t.id; n++) t.id = [...(ID.test(t.own ?? '') && n === 1 ? [t.own] : []), `${slug(t.name).replace(/^T-$/, 'T-IDEA')}${n > 1 ? `-${n}` : ''}`].find(fits) ?? null;
    ids.add(t.id);
    named.set(t.path, t.id);
  }
  const unfiled = (old === null ? [] : rowsOf(old)).filter((r, i, all) => !ids.has(r.id) && !live.has(r.id) && !archived.has(r.id) && all.findIndex((x) => x.id === r.id) === i), rows = unfiled.filter((r) => r.status !== 'backlog');
  const known = [...new Set([...ids, ...rows.map((r) => r.id), ...live, ...archived])].sort((a, b) => b.length - a.length), knows = new Set(known);

  const strip = (name, id) => { const tail = name.slice(id.length); return !belongs(name, id) ? name : tail === '.md' ? 'spec.md' : /[./]/.test(tail.slice(1)) ? tail.slice(1) : name; };
  // Without an owner, a task that has a file or a row, a document goes to commons/. Twice stripped: specs/<ID>/<ID>-spec.md.
  // What the kit's own .gitignore would hide gets another name, unless Git ignored it before.
  const place = (path, keep = ignored(path)) => {
    const name = path === METHOD ? path : nameIn(path), id = known.find((x) => belongs(name, x)), to = id ? `${home(id)}/${strip(strip(name, id), id)}` : `commons/${name}`;
    return keep ? to : to.replace(/^((?:tasks|archive)\/[^/]+\/)local(?=\/)/i, '$1shared').replace(/\.tmp(?=\/|$)/gi, '.temp');
  };
  const moved = new Map(tasks.map((t) => [t.path, `${home(t.id)}/${t.id}.md`])), specs = sources.filter((p) => !moved.has(p));
  for (const p of specs) { moved.set(p, place(p)); if (moved.get(p) !== place(p, true)) named.set(p, moved.get(p)); }
  const places = new Set([...moved.values()].flatMap((p) => p.split('/').map((_, i, all) => all.slice(0, i + 1).join('/'))));

  // Where an old path leads now, also when an earlier run or another branch has moved it already.
  // `sure`: the text means features/ for certain, so a document of a task that is still to be written gets its new place too.
  const where = (path, sure) => {
    if (moved.has(path) || GONE[path]) return moved.get(path) ?? GONE[path];
    if (FOLDERS.includes(path)) return 'tasks';
    const copy = `${kit}/features/${path}`;
    if ([...NOTES, METHOD].includes(path) && (gone.has(path) || there(copy))) return copy;
    if (!FOLDERS.includes(dir1(path)) && path !== METHOD) return null;
    const id = [stem(path), slug(stem(path))].find((x) => knows.has(x));
    if (id && STATUSES.includes(dir1(path)) && path.split('/').length === 2) return `${home(id)}/${id}.md`;
    const next = place(path);
    return [next, posix.dirname(place(`${path}/x`))].find((p) => places.has(p) || there(p)) ?? (sure && !next.startsWith('commons/') ? next : null);
  };
  const count = { links: 0 }, context = { where, there, count, isTaskFile: (name) => knows.has(stem(name)) }, isMd = (p) => /\.md$/i.test(p);

  const writes = new Map(), taken = new Map(), beside = [], moves = [];
  const settle = (path, to, data) => {
    for (let n = 0; ; n++) {
      const name = n ? `${to}.old${n > 1 ? `-${n}` : ''}` : to, key = name.toLowerCase(), other = taken.get(key) ?? read(name);
      if (other && !other.equals(data)) continue;
      if (!other) writes.set(name, { data, mode: path && lstatSync(join(dir, path)).mode });
      taken.set(key, data);
      if (path) moves.push([path, name]);
      return n && beside.push([path, name, to]);
    }
  };
  const epic = (id) => /^EPIC-/.test(id ?? '') && knows.has(id);
  for (const t of tasks) {
    const to = `${home(t.id)}/${t.id}.md`, data = Buffer.from(rebase(taskText(t.text, t, epic), t.path, to, context), t.encoding);
    // The same text there: a killed run. Another one: a task of its own and a copy the user keeps here.
    if (isStray(t.path) && read(to)?.equals(data) === false) return planMove(dir, { kit, template, vars, ignored, skip: [...skip, t.id] });
    settle(t.path, to, data);
  }
  for (const r of rows) { const to = `tasks/${r.id}/${r.id}.md`; settle(null, to, Buffer.from(rebase(rowText(r), 'board.md', to, context))); }
  const rebased = (from, to) => { const raw = read(from), encoding = encodingOf(raw); return isMd(from) ? Buffer.from(rebase(raw.toString(encoding), from, to, context), encoding) : raw; };
  for (const p of specs) settle(p, moved.get(p), rebased(p, moved.get(p)));
  const twin = [...writes.keys()].flatMap((p) => p.split('/').map((_, i, all) => all.slice(0, i).join('/'))).find((p) => taken.has(p.toLowerCase()));
  if (twin) throw new Error(`a file and a folder would both become features/${twin}: ${some(moves.filter(([, to]) => `${to}/`.toLowerCase().startsWith(`${twin}/`.toLowerCase())).map(([p]) => `features/${p}`), 5)}. Rename one, then upgrade`);

  // Files that stay where they are still name files that move.
  const others = walk(dir, '.').filter((p) => isMd(p) && !olds.includes(p) && !lstatSync(join(dir, p)).isSymbolicLink() && !['board.md', 'TRACKER.md'].includes(p) && !/^(?:archive|templates)\/|^tasks\/[^/]+\/local\//.test(p));
  for (const p of others) { const data = rebased(p, p); if (!data.equals(read(p))) writes.set(p, { data, mode: lstatSync(join(dir, p)).mode }); }

  let boardText = null, left = [];
  if (old !== null) {
    const { title, before, after, left: lines } = proseOf(old, template), at = template.indexOf('<!-- tasks:begin'), links = (text) => rebase(text, 'board.md', 'board.md', context);
    boardText = [title ? template.slice(0, at).replace(/^# .*$/m, () => title).trimEnd() : template.slice(0, at).trimEnd(), links(before), template.slice(at).trimEnd(), links(after)].filter(Boolean).join('\n\n') + '\n';
    left = [...lines, ...unfiled.filter((r) => r.status === 'backlog').map((r) => r.line)].map((l) => JSON.stringify(l.slice(0, 60)));
  }

  const statusOf = (path) => field(HEAD.exec(read(path)?.toString() ?? writes.get(path)?.data.toString() ?? '')?.[1] ?? '', 'status');
  const lone = specs.filter((p) => moved.get(p).startsWith('commons/'));
  const timers = tasks.filter((t) => ['todo', 'progress'].includes(t.status) && /\bCron(?:Create|List|Delete)\b|anti-drift|session timer/i.test(t.text)).map((t) => t.id);
  const own = notOurs(dir);
  const lines = [
    [tasks.length, `move    ${tasks.length} task files (${STATUSES.map((s) => `${s} ${tasks.filter((t) => t.status === s).length}`).join(', ')}) -> tasks/<ID>/<ID>.md`],
    [specs.length - lone.length, `move    ${specs.length - lone.length} other files -> the folder of their task`],
    [named.size, `name    ${some([...named].map(([p, id]) => `${p} -> ${id}`))}`],
    [rows.length, `row     tasks made from board rows without a file: ${some(rows.map((r) => `${r.id} (${r.status})`))}`],
    [left.length, `text    ${left.length} lines between the old tables of board.md stay only in its copy: ${some(left, 3)}`],
    [lone.length, `commons ${some(lone.map((p) => `${p} -> ${moved.get(p)}`))}`],
    ...beside.map(([p, name, to]) => [1, `beside  ${p}${STATUSES.includes(dir1(p)) ? ` (${dir1(p)})` : ''} -> ${name}: ${to}${statusOf(to) ? ` (${statusOf(to)})` : ''} is there already`]),
    [count.links, `links   ${count.links} old paths rewritten`],
    [own.length, `stays   not part of the kit: ${some(own)}`],
    [timers.length, `timers  ${timers.length} open tasks name a session timer, which the kit no longer starts; one line in commons/${METHOD} brings it back for all: ${some(timers, 5)}`],
  ];
  return { writes, moves, deletes: olds, board: boardText, lines: lines.filter(([any]) => any).map(([, line]) => line) };
}
