#!/usr/bin/env node
// Copies, upgrades and removes the task board under <target>/.claude/. Every mode is a dry run until --apply.
// rc 0 ok, 1 refused or failed (nothing written), 2 usage.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { committed, readTasks, retain, writeBoard } from '../templates/tasks.mjs';
import { cell, FOLDERS as OLD_FOLDERS, ifThere, isOldBoard, ls as list, notOurs, OLD_NAMES, oldFiles, planMove, retired, some, walk } from './migrate.mjs';

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = 'brewtools:task-board-setup';
const MODES = ['detect', 'status', 'install', 'upgrade', 'enable', 'disable', 'uninstall', 'purge'];
const USAGE = `usage: node board.mjs <${MODES.join('|')}> <target> [--vars <file>] [--apply]`;
const BOARD = 'features/board.md', RECORD = 'features/.kit.json', IGNORE = 'features/.gitignore', SPEC = 'skills/task-spec/SKILL.md', SKIP = 'setup-skip.txt';

// In the order they are written. `unit` files point to each other and are replaced together; an edited one of the others stays.
// `entry` files are what Claude Code loads: they are parked and uninstalled.
const FILES = [
  { from: 'TRACKER.md', path: 'features/TRACKER.md', unit: true },
  { from: 'tasks.mjs', path: 'features/tasks.mjs', unit: true },
  ...['task.md', 'spec.md'].map((f) => ({ from: f, path: `features/templates/${f}` })),
  { from: 'agent.md', path: 'agents/task-tracker.md', unit: true, entry: true },
  { from: 'skill.md', path: 'skills/task-board/SKILL.md', unit: true, entry: true },
  { from: 'task-spec.md', path: SPEC, unit: true, entry: true },
  { from: 'rule.md', path: 'rules/tasks.md', unit: true, entry: true },
];
const ENTRIES = FILES.filter((f) => f.entry).map((f) => f.path);
const PARKED = '.disabled';
// One line per setup that was taken out on purpose; `/brewcode:setup-status apply` skips those.
const OWN_LINE = /^[ \t]*task-board-setup(?!\S).*(?:\r?\n|$)/gm;

const refuse = (message) => { throw new Error(message); };
const readText = (path) => ifThere(() => readFileSync(path, 'utf8'));
// latin1 keeps every byte of the other lines, on the way back too.
const readSkip = (root) => ifThere(() => readFileSync(join(root, SKIP), 'latin1'));
const writeSkip = (root, text) => write(root, [[SKIP, Buffer.from(text, 'latin1')]]);
// Ready for one more line at the end.
const ended = (text) => (text && !text.endsWith('\n') ? `${text}\n` : text ?? '');
// Copied from hooks-env.md, "Canonical project-root resolution"; deadline.mjs of agent-deadline-setup holds the same copy.
function isProfileParent(dir) {
  const real = (p) => { try { return realpathSync(p); } catch { return ''; } };
  const p = real(dir), home = process.env.HOME, cfg = process.env.CLAUDE_CONFIG_DIR;
  return Boolean(p) && ((Boolean(home) && real(home) === p) || (Boolean(cfg) && real(cfg) === join(p, '.claude')));
}
const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C' };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[k];
// null: nothing found (rc 1) or no repository, for which no process starts. A Git that fails otherwise stops the run.
const gitTop = (dir) => (existsSync(join(dir, '.git')) ? dir : dirname(dir) === dir ? null : gitTop(dirname(dir)));
function git(dir, args, input) {
  if (!gitTop(dir) && !args[0].startsWith('--git-dir')) return null;
  const r = spawnSync('git', args, { cwd: dir, env, input, encoding: 'utf8', maxBuffer: 2 ** 29 });
  if (r.status !== 0 && r.status !== 1 && args[0] !== 'rev-parse') refuse(`git ${args.find((a) => !a.startsWith('--'))} failed: ${r.error?.message ?? r.stderr.trim()}`);
  return r.status === 0 ? r.stdout : null;
}
const listed = (out) => out?.split(/[\0\n]/).filter(Boolean) ?? [];

// ---- rendering

const DEFAULTS = { repoName: '', domains: [], lang: 'English', domainAgents: [] };
// Keys of older records: dropped, while any other unknown key is refused.
const RETIRED = ['spec', 'closeMarker', 'methods', 'exclusions', 'architectAgent'];
const AGENT_ROW = { agent: '', domains: [], specialty: '' };

function shape(value, model, where) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) refuse(`${where} must be a JSON object`);
  for (const [key, v] of Object.entries(value).filter(([k]) => !RETIRED.includes(k))) {
    if (!Object.hasOwn(model, key)) refuse(`${where}: unknown key "${key}"; known: ${Object.keys(model).join(', ')}`);
    if (typeof v !== typeof model[key] || Array.isArray(v) !== Array.isArray(model[key])) refuse(`${where}: "${key}" has the wrong type`);
    if (Array.isArray(v) && key !== 'domainAgents' && !v.every((x) => typeof x === 'string')) refuse(`${where}: "${key}" must be a list of strings`);
  }
  return Object.fromEntries(Object.entries(model).map(([key, v]) => [key, value[key] ?? v]));
}

// A linked worktree takes the name of its repository, so every checkout gets the same files.
function nameOf(target) {
  const common = existsSync(join(target, '.git')) ? git(target, ['rev-parse', '--path-format=absolute', '--git-common-dir'])?.trimEnd() ?? '' : '';
  return basename(basename(common) === '.git' ? dirname(common) : target);
}

function checkVars(raw, target, where = `${RECORD}: vars`) {
  const vars = shape(raw, { ...DEFAULTS, repoName: raw?.repoName === undefined ? nameOf(target) : '' }, where), bad = vars.domains.find((d) => !/^[A-Z][A-Z0-9]*$/.test(d));
  if (bad !== undefined) refuse(`${where}: domain "${bad}" is not [A-Z][A-Z0-9]*`);
  vars.domainAgents = vars.domainAgents.map((row, i) => shape(row, AGENT_ROW, `${where}.domainAgents[${i}]`));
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
  return {
    STAMP: ['doc_type: llm', ...Object.entries(stamp).map(([k, v]) => `${k}: "${v}"`)].join('\n'),
    REPO_NAME: vars.repoName, LANG: vars.lang, DOMAINS: code(vars.domains) || 'any short word in capitals',
    DOMAIN_AGENTS: !vars.domainAgents.length ? '' // `/task-spec` looks for the agents itself: a team may come later
      : ['| agent | domains | specialty |', '|---|---|---|', ...vars.domainAgents.map((a) => `| \`${a.agent}\` | ${cell(a.domains.join(', '))} | ${cell(a.specialty)} |`)].join('\n'),
  };
}

const template = (from) => readFileSync(join(SKILL_DIR, 'templates', from), 'utf8');
// The script is copied as it is; the slots left in features/templates/ are filled by `tasks.mjs add`.
function render(file, vars, stamp) {
  if (file.from.endsWith('.mjs')) return template(file.from);
  const values = slots(vars, stamp), text = template(file.from).replace(/\{\{([A-Z_]+)\}\}/g, (all, key) => values[key] ?? all);
  const left = file.path.startsWith('features/templates/') ? null : /^.*\{\{.*$/m.exec(text);
  if (left) refuse(`${file.path}: slot left after rendering: ${left[0].trim().slice(0, 120)}`);
  return text;
}

// The kit's rules go last, so they win; the lines of the user stay.
function ignoreText(root) {
  const old = readText(join(root, IGNORE)), lines = old?.split(/\r?\n/) ?? [], missing = template('gitignore').trim().split('\n').filter((l) => !lines.includes(l));
  return missing.length ? `${ended(old)}${missing.join('\n')}\n` : old;
}

// ---- state of an installed board

// Stamps change with every rendering, so they never count as a difference; the dates are those of the templates before 8.0.
const bare = (text) => text.replace(/\r\n/g, '\n').replace(/^(?:(?:version|content_version|last_updated):.*|.*brewcode-meta: version=\S+ content_version=.*|(?:created|updated): \d{4}-\d\d-\d\d)\n/gm, '');
const hash = (text) => createHash('sha256').update(bare(text)).digest('hex');
const fits = (file, text, record) => record?.files[file.path] === hash(text);

function readRecord(root) {
  const text = readText(join(root, RECORD));
  if (text === null) return null;
  let json;
  try { json = JSON.parse(text); } catch (e) { refuse(`${RECORD} is not valid JSON (${e.message}); fix or delete it`); }
  if (json === null || typeof json !== 'object' || json.files === null || typeof json.files !== 'object') refuse(`${RECORD} is not a kit record; fix or delete it`);
  return json;
}

// The limits as `tasks.mjs` reads them.
const limitsOf = ({ cap, archive }) => ({ cap: Number.isInteger(cap) && cap > 0 ? cap : 30, archive: Number.isInteger(archive) && archive >= 0 ? archive : 'all' });

// One row per kit file: current, update (kit text of an older version), new, or yours: edited, or of a kit that kept no record.
function inspect(root, record, vars, stamp) {
  const at = (path) => readText(join(root, path)) ?? (ENTRIES.includes(path) ? readText(join(root, path + PARKED)) : null);
  return FILES.map((f) => {
    const text = at(f.path), next = render(f, vars, stamp);
    return { ...f, next, text, state: text === null ? 'new' : bare(text) === bare(next) ? 'current' : fits(f, text, record) ? 'update' : 'yours' };
  });
}

// What stands here. A board.md counts only as a regular file with another trace of the kit; anything else is not ours to touch.
function look(root) {
  const at = (p) => ifThere(() => lstatSync(join(root, p))), stamped = (p) => new RegExp(`generated_by\\W{1,4}${SKILL}\\b`).test((at(p)?.isFile() ? readText(join(root, p)) : '').slice(0, 2000));
  const linked = ['features', BOARD].some((p) => at(p)?.isSymbolicLink()), board = !linked && Boolean(at(BOARD)), both = ENTRIES.flatMap((p) => [p, p + PARKED]);
  const traced = Boolean(at(RECORD)) || [BOARD, ...FILES.map((f) => f.path), ...both].some(stamped)
    || (board && ['features/TRACKER.md', 'features/TASK_TEMPLATE.md', ...both.filter((p) => !p.startsWith('rules/'))].some((p) => at(p)));
  const foreign = linked || (board && !traced);
  // Ours only with our stamp: a file at an entry path without a board, and always /task-spec, which old kits had only on request.
  return { board, traced, foreign, entries: both.filter((p) => at(p) && ((board && !foreign && !p.startsWith(SPEC)) || stamped(p))) };
}

// Of these files: those Git would take but lacks, and those it never had. A Git that fails stops the run.
function outsideGit(root, paths) {
  if (!gitTop(root)) return { lacking: [], never: paths };
  const safe = new Set([...committed(root)].map((p) => p.normalize())), open = paths.filter((p) => !safe.has(p.normalize()));
  const ignored = new Set(open.length ? listed(git(root, ['check-ignore', '-z', '--stdin'], open.join('\0'))) : []);
  return { lacking: open.filter((p) => !ignored.has(p)), never: open.filter((p) => ignored.has(p)) };
}

// Path -> rule, from what `check-ignore -v -z` says; a rule with `!` shows its path.
function rulesIn(said, prefix = '') {
  const cells = said?.split('\0') ?? [], found = new Map();
  for (let i = 0; i + 3 < cells.length; i += 4) if (!cells[i + 2].startsWith('!')) found.set(cells[i + 3].slice(prefix.length), `\`${cells[i + 2]}\` in ${cells[i]}:${cells[i + 1]}`);
  return found;
}

// Path -> rule for those of `paths` that Git ignores once the ignore files in `texts` stand there; all paths relative to target.
// Asked in a shadow of the real ignore files, so the answer comes before the first write.
function ignoredWith(target, paths, texts) {
  const top = git(target, ['rev-parse', '--show-toplevel'])?.trimEnd();
  if (!top) return new Map();
  const prefix = git(target, ['rev-parse', '--show-prefix']).trimEnd(), inner = `${prefix}.claude/features/`, shadow = mkdtempSync(join(tmpdir(), 'task-board-ignore-'));
  try {
    mkdirSync(join(shadow, inner), { recursive: true });
    inner.split('/').forEach((_, i, parts) => {
      const at = join(...parts.slice(0, i), '.gitignore'), text = texts[at.slice(prefix.length)] ?? readText(join(top, at));
      if (text !== null) writeFileSync(join(shadow, at), text);
    });
    return rulesIn(git(shadow, [`--git-dir=${git(target, ['rev-parse', '--absolute-git-dir']).trimEnd()}`, `--work-tree=${shadow}`, 'check-ignore', '--no-index', '-v', '-z', '--stdin'], paths.map((p) => prefix + p).join('\0')), prefix);
  } finally { rmSync(shadow, { recursive: true, force: true }); }
}

// The fewest lines for <target>/.gitignore that show the `hidden` paths and nothing else of .claude/; undefined: a rule elsewhere wins.
function showLines(target, hidden, texts) {
  const show = [...(hidden.has('.claude') ? ['!/.claude/', '/.claude/*'] : []), '!/.claude/features/'], old = ended(readText(join(target, '.gitignore')));
  return [show, [...show, '!/.claude/features/**']].find((lines) => !ignoredWith(target, [...hidden.keys()], { ...texts, '.gitignore': `${old}${lines.join('\n')}\n` }).size);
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

// Every folder on the way must be writable before the first change.
function writable(root, paths) {
  for (const d of new Set(paths.flatMap((p) => p.split('/').map((_, i, parts) => join(root, ...parts.slice(0, i)))))) if (existsSync(d)) accessSync(d, constants.W_OK);
}

// All texts reach the disk as temp files before the first rename, so a full disk or a read-only folder changes nothing.
// The renames keep the given order, and a temp file has one fixed name: a run after a kill overwrites it.
function write(root, texts) {
  const staged = [];
  try {
    for (const [path, data, mode = 0o644] of texts) {
      const file = join(root, path), temp = `${file}.tmp`;
      mkdirSync(dirname(file), { recursive: true });
      staged.push([temp, file]);
      writeFileSync(temp, data, { mode });
    }
  } catch (e) {
    for (const [temp] of staged) rmSync(temp, { force: true });
    throw e;
  }
  for (const [temp, file] of staged) renameSync(temp, file);
}

// Deletes files, then the folders left empty in `folders` and below.
function clear(root, files, folders) {
  // One can be gone: the temp file of a killed run, which the next write took.
  for (const p of files) ifThere(() => unlinkSync(join(root, p)));
  const all = (rel) => [...list(join(root, rel)).filter((e) => e.isDirectory()).flatMap((e) => all(`${rel}/${e.name}`)), rel];
  for (const d of folders.flatMap(all)) {
    try { rmdirSync(join(root, d)); } catch (e) { if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e; }
  }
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

const recordText = (record) => `${JSON.stringify(record, null, 2)}\n`;
const dateless = (text) => text?.replace(/"last_updated": "[^"]*"/, '');

// ---- modes

// The nearest folder above, up to the Git top, with our agent or skills: a session started here has them too.
function installedAbove(dir) {
  const up = dirname(dir);
  if (!gitTop(dir) || existsSync(join(dir, '.git'))) return null;
  return look(join(up, '.claude')).entries.length ? up : installedAbove(up);
}

function stateOf(root, record) {
  const { board, traced, foreign, entries } = look(root), parked = entries.filter((p) => p.endsWith(PARKED)).length;
  if (foreign) return 'foreign';
  if (parked && parked < entries.length) return 'mixed';
  if (parked) return 'disabled';
  // `install` refuses every parked file, also one without our stamp.
  if (!board) return !traced ? 'none' : ENTRIES.some((p) => existsSync(join(root, p + PARKED))) ? 'mixed' : 'partial';
  // `uninstall` takes the entry files out of the record first; a clone or a worktree without them still names them.
  if (!entries.length) return ENTRIES.some((p) => record?.files[p]) ? 'partial' : 'uninstalled';
  // Boards before 8.0 had the spec skill only on request.
  return ENTRIES.some((p) => !entries.includes(p) && (p !== SPEC || record?.files[p])) ? 'partial' : 'live';
}

// The first folder for copies in which none of these files has another text.
function copyFolder(root, copies, stamp) {
  for (let n = 1; ; n++) {
    const dir = `features/archive/KIT-${stamp.last_updated}${n > 1 ? `-${n}` : ''}`;
    if (copies.every(([p, data]) => { const old = ifThere(() => readFileSync(join(root, dir, p))); return old === null || old.equals(data); })) return dir;
  }
}

// Install and upgrade write in one order: copies of edited files, the kit, the entry files, the moved tasks, the record, the skip line, board.md.
// So a killed install has no board.md, a killed upgrade never lacks its entry files, and the same command finishes both.
function setup({ root, target, mode, opts, say, stamp }) {
  const here = look(root), features = join(root, 'features');
  if (here.foreign) refuse(`.claude/${BOARD} is not a board of this kit: a symlink, or no other kit file stands beside it. Nothing is touched`);
  if (mode === 'install' && here.board) refuse('already there: a board. Run upgrade');
  if (mode === 'upgrade' && !here.board) refuse(`no board here: .claude/${BOARD} is missing. Run install`);
  // Without a trace of the kit, files in its places and in its old folders belong to somebody else.
  const taken = here.traced ? [] : [...[...FILES.map((f) => f.path), RECORD].filter((p) => ifThere(() => lstatSync(join(root, p)))), ...oldFiles(features).map((p) => `features/${p}`)];
  if (taken.length) refuse(`already there: ${some(taken, 10)}. Files of your own: move them away first`);
  const parked = ENTRIES.map((p) => p + PARKED).filter((p) => existsSync(join(root, p)));
  if (parked.length) refuse(`the board is disabled (${parked.join(', ')}): enable first, then ${mode}`);

  noSymlink(root, [RECORD, BOARD, SKIP]);
  if (opts.varsFile) checkVars(opts.vars, target, 'vars');
  const record = readRecord(root), vars = checkVars({ ...record?.vars, ...opts.vars }, target), rows = inspect(root, record, vars, stamp);
  const olds = here.traced ? retired(features, record?.vars).map((p) => `features/${p}`) : [], raw = (p) => readFileSync(join(root, p)), kept = (r) => r.state === 'yours' && !r.unit;
  const edited = [...rows.filter((r) => r.state === 'yours' && r.unit).map((r) => r.path), ...olds.filter((p) => raw(p).length && record?.files[p] !== hash(raw(p).toString()))];
  if (here.board && isOldBoard(raw(BOARD).toString())) edited.push(BOARD);
  const copies = edited.map((p) => [p, raw(p)]), kit = copyFolder(root, copies, stamp);
  const fresh = template('board.md').replace('{{REPO_NAME}}', () => vars.repoName);
  // Rules of today for the files in old places; Git never names a tracked file here.
  const before = here.traced ? oldFiles(features).map((p) => `features/${p}`) : [], ignoredNow = rulesIn(before.length ? git(root, ['check-ignore', '-v', '-z', '--stdin'], before.join('\0')) : null);
  const move = here.traced ? planMove(features, { kit: kit.slice('features/'.length), template: fresh, vars: record?.vars, ignored: (p) => ignoredNow.has(`features/${p}`) }) : null;

  const ignore = ignoreText(root), tracked = existsSync(features) ? listed(git(features, ['ls-files', '-z', '--', '.'])) : [];
  // Git's view of the new places: the kit files, a task of each kind, and the files that move from a tracked place.
  const inIndex = new Set(tracked), wanted = ['board.md', 'TRACKER.md', 'tasks/T-X/T-X.md', 'archive/T-X/T-X.md', ...(move?.moves ?? []).filter(([from]) => inIndex.has(from)).map(([, to]) => to)];
  const texts = { '.claude/features/.gitignore': ignore }, hidden = ignoredWith(target, ['.claude', ...wanted.map((p) => `.claude/features/${p}`)], texts), [rule] = hidden.values();
  if (hidden.size && tracked.length) {
    const lines = showLines(target, hidden, texts), file = `${target}/.gitignore`;
    refuse(`Git tracks this board, but would ignore new and moved files in .claude/features/ by ${rule}: other checkouts would lose the tasks. Nothing is changed.\n`
      + `${lines ? `Add at the end of ${file}, the rest of .claude/ stays as it is:\n${lines.join('\n')}` : `No line in ${file} undoes only that: change the rule.`}\nnext: /${SKILL} ${mode}`);
  }

  const secret = [...copies.map(([p]) => [p, `${kit}/${p}`]), ...(move?.moves ?? []).map((pair) => pair.map((p) => `features/${p}`))].filter(([p]) => ignoredNow.has(p));
  const still = secret.length ? ignoredWith(target, secret.map(([, to]) => `.claude/${to}`), texts) : hidden, shown = secret.filter(([, to]) => !still.has(`.claude/${to}`));
  if (shown.length) refuse(`Git ignores ${shown.length} files that it would show at their new places: ${some(shown.map(([p, to]) => `${p} -> ${to}`), 5)}. Nothing is changed.\n`
    + `They are hidden by ${[...new Set(shown.map(([p]) => ignoredNow.get(p)))].join(', ')}. Add a rule for the new places to ${target}/.gitignore, or commit these files first.\nnext: /${SKILL} ${mode}`);

  const tell = (word, paths, more = '') => { if (paths.length) say(`${word.padEnd(8)}${paths.join(', ')}${more}`); }, of = (state) => rows.filter((r) => r.state === state && !kept(r)).map((r) => r.path);
  if (of('current').length) say(`current ${of('current').length} of ${rows.length} kit files`);
  tell('new', of('new'));
  tell('update', of('update'));
  tell('yours', of('yours'), `: edited, or from a kit without a record; replaced, the copies go to ${kit}/`);
  tell('kept', rows.filter(kept).map((r) => r.path), ': edited, stays');
  tell('saved', edited.filter((p) => !rows.some((r) => r.path === p)), `: old files of the kit, the copies go to ${kit}/`);
  if (move) say(...move.lines);

  // Where Git has no copy, nothing is ever deleted: 30 only for a board Git tracks, or a new one it will take.
  const inGit = tracked.length > 0 || (!here.board && gitTop(target) && !hidden.size);
  const limits = limitsOf(record ?? {});
  if (inGit && (!record || (!('archive' in record) && ![undefined, 'all'].includes(record.keepClosed)))) limits.archive = 30;
  const files = Object.fromEntries(rows.map((r) => [r.path, kept(r) ? 'user' : hash(r.next)]));
  const text = recordText({ ...stamp, ...limits, vars, files }), stale = dateless(text) !== dateless(readText(join(root, RECORD)));
  const boardText = here.board ? move?.board ?? null : fresh;
  if (stale) say(`write   ${RECORD} (cap ${limits.cap}, archive ${limits.archive})`);
  if (boardText) say(`write   ${BOARD}`);

  const kitFiles = rows.filter((r) => r.state !== 'current' && !kept(r)).map((r) => [r.path, r.next]), deletes = (move?.deletes ?? []).map((p) => `features/${p}`);
  const skipped = mode === 'install' ? readSkip(root) : null, skip = skipped?.replace(OWN_LINE, '') ?? null;
  if (skip !== skipped) say(`write   ${SKIP} (without the line of this setup)`);
  const writes = [...copies.map(([p, data]) => [`${kit}/${p}`, data]).filter(([p]) => !existsSync(join(root, p))), ...(ignore === readText(join(root, IGNORE)) ? [] : [[IGNORE, ignore]]),
    ...kitFiles, ...[...(move?.writes ?? [])].map(([p, { data, mode: bits }]) => [`features/${p}`, data, bits])];
  if (hidden.size) say(`ignored Git ignores .claude/features/ by ${rule}: no task will be in Git, a deleted one cannot come back`);
  if (move) say(...mentions(target));
  if (mode === 'upgrade') say(...reviewLine(root));
  noSymlink(root, [...writes.map(([p]) => p), ...deletes]);
  if (!opts.apply) return 0;

  writable(root, [...writes.map(([p]) => p), ...deletes, RECORD, ...(skip === skipped ? [] : [SKIP])]);
  write(root, writes);
  // Also without a move: a run killed here has left empty folders.
  clear(root, deletes, here.traced ? [...OLD_FOLDERS.map((d) => `features/${d}`), ...new Set(deletes.filter((p) => /^features\/(?:tasks|archive)\//.test(p)).map((p) => p.split('/').slice(0, 3).join('/')))] : []);
  if (stale) write(root, [[RECORD, text]]);
  if (skip !== skipped) { if (skip.trim()) writeSkip(root, skip); else unlinkSync(join(root, SKIP)); }
  if (boardText) write(root, [[BOARD, boardText]]);
  const { problem } = writeBoard(features), next = retain(features, { dryRun: true });
  if (problem) say(`PROBLEM ${problem}`);
  if (next.archived.length + next.deleted.length + next.waits.length) say(`later   nothing is archived or deleted now; the next close or check archives ${next.archived.length} closed tasks and deletes ${next.deleted.length}${next.waits.length ? `, ${next.waits.length} more once they are committed` : ''}`);
  return 0;
}

// Project files outside the board that still name the old places.
function mentions(target) {
  const own = ENTRIES.map((p) => `.claude/${p}`), find = (...where) => listed(git(target, ['grep', '-IlzF', ...OLD_NAMES.flatMap((n) => ['-e', `.claude/features/${n}`]), ...where, ':!.claude/features']));
  // `--untracked` skips what Git ignores, tracked files too; what Claude Code loads counts in any case.
  const loaded = ['agents', 'commands', 'rules', 'skills'].map((d) => `.claude/${d}`);
  const others = [...new Set([...find('--', '.'), ...find('--untracked', '--', '.'), ...find('--untracked', '--no-exclude-standard', '--', ...loaded)])].filter((p) => !own.includes(p)).sort();
  return others.length ? [`names   ${others.length} project files still name old places: ${some(others, 10)}`] : [];
}

// A review skill fits only if its script tells a task from the files beside it (this line of review.sh.template) and no text names old folders.
function reviewLine(root) {
  const old = new RegExp(`features/\\{?(?:${OLD_FOLDERS.join('|')})\\b`), review = 'skills/superreview', files = walk(root, review).map((p) => [p, readText(join(root, p))]);
  const fits = files.some(([p, text]) => p.endsWith('/scripts/review.sh') && text.includes('index(path, "/.claude/features/")')) && !files.some(([, text]) => old.test(text));
  return files.length && !fits ? [`review  .claude/${review} does not know this layout; next: /brewcode:superreview-setup upgrade "specs are now in .claude/features/tasks/*/"`] : [];
}

function toggle({ root, mode, opts, say }) {
  const there = (p) => existsSync(join(root, p));
  if (!look(root).entries.length) refuse('no board here: nothing to rename');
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
  const { entries, traced, foreign } = look(root), record = foreign ? null : readRecord(root), rows = inspect(root, record, checkVars(record?.vars ?? {}, target), stamp);
  const features = mode === 'purge' && traced && !foreign ? walk(root, 'features') : [], all = [...entries, ...features];
  if (!all.length) refuse(`nothing to ${mode} here`);
  noSymlink(root, [...entries, RECORD, SKIP]);
  const fromKit = (p) => {
    if (lstatSync(join(root, p)).isSymbolicLink()) return false;
    const text = readText(join(root, p)), file = rows.find((r) => r.path === p.replace(/\.disabled$/, ''));
    return p === RECORD || basename(p) === '.DS_Store' || (p === IGNORE && text === template('gitignore')) || Boolean(file && (bare(text) === bare(file.next) || fits(file, text, record)));
  };
  const own = all.filter((p) => !fromKit(p)), { lacking, never } = outsideGit(root, own);
  for (const p of entries) say(`delete ${p}${own.includes(p) ? ' (yours)' : ''}`);
  if (mode === 'purge') {
    say(`delete features/ (${features.length} files; tasks: ${counts(root)})`);
    if (features.length && notOurs(join(root, 'features')).length) say(`also   ${some(notOurs(join(root, 'features')))}: not part of the kit, deleted with it`);
    if (never.length) say(`final  ${never.length} files, ${Math.ceil(never.reduce((n, p) => n + lstatSync(join(root, p)).size, 0) / 1024)} KB that Git never had: no way back`);
    say(`write  ${SKIP} (removed on purpose, so no setup run brings it back)`);
  } else if (record) say(`write  ${RECORD} (without the deleted files)`);
  const lost = mode === 'purge' ? lacking : [...lacking, ...never];
  if (lost.length) {
    const way = `${mode === 'uninstall' ? 'Run upgrade first: it saves their text in features/archive/. Or commit' : 'Commit'} them, or delete them by hand`;
    if (opts.apply) refuse(`not committed, ${lost.length} files would be lost: ${some(lost, 20)}. ${way}`);
    say(`BLOCKED ${lost.length} files are not committed: ${some(lost, 20)}`, `--apply refuses until then. ${way}`);
  }
  if (!opts.apply) return 0;
  writable(root, [...all, RECORD]);
  // Both before the first file goes: the skip line remembers a killed purge, and by the record, deleted last, the next purge finds the rest.
  if (mode === 'purge') { const old = readSkip(root) ?? ''; if (!old.match(OWN_LINE)) writeSkip(root, `${ended(old)}task-board-setup removed ${stamp.last_updated}\n`); }
  if (features.length && !record) write(root, [[RECORD, recordText({ files: {} })]]);
  // First the record: a clone that lacks the entry files still names them there, an uninstalled board does not.
  if (mode === 'uninstall' && record) write(root, [[RECORD, recordText({ ...record, files: Object.fromEntries(Object.entries(record.files).filter(([p]) => !ENTRIES.includes(p))) })]]);
  clear(root, [...all.filter((p) => p !== RECORD), ...(features.length ? [RECORD] : [])], [...ENTRIES.filter((p) => p.startsWith('skills/')).map(dirname), ...(mode === 'purge' ? ['features'] : [])]);
  return 0;
}

// Tasks per status in both layouts, and what lies in the old folders.
function counts(root) {
  const features = join(root, 'features'), tasks = readTasks(features), old = (s) => list(join(features, s)).filter((e) => e.name.endsWith('.md') && e.name !== 'README.md').length;
  return [...['backlog', 'todo', 'progress', 'closed'].map((s) => `${s} ${tasks.filter((t) => !t.archived && t.status === s).length + old(s)}`), `archive ${tasks.filter((t) => t.archived).length}`].join(', ');
}

function status({ root, target, say, stamp }) {
  const { foreign } = look(root), record = foreign ? null : readRecord(root), state = stateOf(root, record), command = (m) => `next: /${SKILL} ${m}`;
  if (state === 'foreign') { say(`.claude/${BOARD} is not a board of this kit: a symlink, or no other kit file stands beside it`, 'state=foreign'); return 0; }
  const above = state === 'none' && installedAbove(target);
  if (state === 'none') { say('state=none', above ? `ABOVE=${above}` : command('install')); return 0; }

  const rows = inspect(root, record, checkVars(record?.vars ?? {}, target), stamp), of = (s) => rows.filter((r) => r.state === s), features = join(root, 'features');
  const olds = oldFiles(features).length, board = readText(join(root, BOARD)), old = olds > 0 || isOldBoard(board);
  say(`tasks ${counts(root)}`, `kit ${record?.content_version ?? 'no record'}, plugin ${stamp.content_version}${record && 'archive' in record ? `, cap ${limitsOf(record).cap}, archive ${limitsOf(record).archive}` : ''}`);
  if (old) say(`old layout: ${olds} files in status folders, beside them or in the folder of another task; upgrade moves them to tasks/<ID>/`);
  say(`files ${['current', 'update', 'new', 'yours'].map((s) => `${s}=${of(s).length}`).join(' ')}`);
  for (const s of ['update', 'new', 'yours']) if (of(s).length) say(`  ${s}: ${of(s).map((r) => r.path).join(', ')}`);
  const behind = old || record?.content_version !== stamp.content_version || of('update').length + of('new').length > 0;
  say(`state=${state}`, ['mixed', 'disabled'].includes(state) ? command('enable') : board === null ? command('install') : state !== 'live' || behind ? command('upgrade') : 'next: nothing to do');
  return 0;
}

function detect({ root, target, say }) {
  const inGit = git(target, ['rev-parse', '--git-dir']) !== null;
  const files = inGit ? listed(git(target, ['ls-files', '-z', '-co', '--exclude-standard'])) : list(target).flatMap((e) => (!e.isDirectory() ? [e.name] : e.name === 'docs' ? walk(target, 'docs') : [`${e.name}/`]));
  const show = (title, items, max) => say(`${title}: ${some(items, max) || 'none'}`);
  const withSize = (paths) => [...new Set(paths)].filter((p) => existsSync(join(target, p))).map((p) => `${p} (${statSync(join(target, p)).size} B)`);
  const dirs = new Map();
  for (const p of files.filter((f) => f.includes('/') && !f.startsWith('.'))) dirs.set(p.split('/')[0], (dirs.get(p.split('/')[0]) ?? 0) + 1);
  say(`target: ${target}${inGit ? '' : ' (not a Git repository: a deleted task cannot come back)'}`);
  show('folders', [...dirs].sort((a, b) => b[1] - a[1]).map(([d, n]) => `${d}/ (${n} files)`), 30);
  const agents = list(join(root, 'agents')).filter((e) => e.name.endsWith('.md') && e.name !== 'task-tracker.md').map((e) => {
    const head = /^---\r?\n([^]*?)\r?\n---/.exec(readText(join(root, 'agents', e.name)) ?? '')?.[1] ?? '';
    const value = (key) => (new RegExp(`^${key}:\\s*(?:[>|]-?\\s*\\n\\s*)?(.*)$`, 'm').exec(head)?.[1] ?? '').replace(/^["']|["']$/g, '');
    return `  ${value('name') || e.name.slice(0, -3)}: ${value('description').slice(0, 140)}`;
  });
  say(`agents: ${agents.length || 'none'}`, ...agents.slice(0, 30), ...(agents.length > 30 ? [`  +${agents.length - 30} more`] : []));
  // Also when Git ignores the two names, as many global ignore files do.
  show('instructions', withSize(['CLAUDE.md', 'AGENTS.md', ...files.filter((p) => /(^|\/)(CLAUDE|AGENTS)\.md$/.test(p))]), 12);
  show('old task documents', withSize(files.filter((p) => /^(TODO|BACKLOG|ROADMAP)\.md$/i.test(p) || /^docs\/(?:.*\/)?(todo|backlog|tasks)[^/]*(\/.*\.md)?$/i.test(p))), 12);
  return 0;
}

// ---- command line

function parse(argv) {
  const [mode, target, ...rest] = argv, opts = {};
  if (!MODES.includes(mode) || !target || target.startsWith('--')) return null;
  for (let i = 0; i < rest.length; i++) {
    const value = rest[i + 1];
    if (rest[i] === '--apply') opts.apply = true;
    else if (rest[i] === '--vars' && value) { opts.varsFile = value; i++; }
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
    const handler = { detect, status, install: setup, upgrade: setup, enable: toggle, disable: toggle, uninstall: remove, purge: remove }[mode];
    const rc = handler({ root, target, mode, opts, say, stamp: versions() });
    if (!['detect', 'status'].includes(mode)) say(opts.apply ? 'Done.' : `Dry run, nothing written.${out.some((l) => l.startsWith('BLOCKED')) ? '' : ' Add --apply.'}`);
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
