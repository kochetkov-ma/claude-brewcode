#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// Read-only report on the brewcode setups of one project: no writes, no child process.
// Usage: setup-status.mjs [--project <dir>] [--todo] [<plugin>|<setup>]...   rc 0 report | 1 not checked | 2 usage
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { foldersAbove, run as teamRun, teamsIn } from '../../teams-setup/scripts/team.mjs';

const MARKET = 'claude-brewcode';
const PLUGINS = ['brewcode', 'brewdoc', 'brewtools'];
const SELF = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const md = (dir, ...names) => names.map((n) => `${dir}/${n}.md`);
const MS = 'skills/memory-sync', SR = 'skills/superreview', BOARD = 'skills/task-board/SKILL.md', CONVENTION = 'rules/convention.md';

// One object = one setup, in run order; project paths are relative to .claude/, assets to the skill folder. `files` must exist,
// `park` = what `disable` renames, `copies` = byte copies, `keeps` = left by `uninstall`, `fix` = mode that repairs an install, `lost` = the mode for one lost file.
export const ROSTER = [
  { plugin: 'brewcode', skill: 'semble-setup', anchor: 'rules/semble-first.md', park: ['rules/semble-first.md'],
    copies: { 'rules/semble-first.md': 'assets/semble-first.md.template' },
    flag: ['semble/state.json', 'opt-out'], mcp: 'semble_code', fix: 'upgrade' }, // flag: installs up to 6.16.1
  // The rule is optional: CLAUDE.md or AGENTS.md may load the documents instead. Unstamped documents are the project's own.
  { plugin: 'brewcode', skill: 'convention-setup', anchor: 'convention/reference-patterns.md', park: [CONVENTION],
    files: md('convention', 'reference-patterns', 'testing-conventions', 'project-architecture'), loader: '.claude/convention/' },
  { plugin: 'brewcode', skill: 'teams-setup', anchor: 'teams/*/team.md', team: true, fix: 'status' },
  { plugin: 'brewtools', skill: 'agent-deadline-setup', anchor: 'hooks/agent-deadline-guard.mjs',
    copies: { 'hooks/agent-deadline-guard.mjs': 'assets/agent-deadline-guard.mjs', 'hooks/agent-deadline-cleanup.mjs': 'assets/agent-deadline-cleanup.mjs' },
    hooks: ['PreToolUse agent-deadline-guard.mjs', 'SubagentStop agent-deadline-cleanup.mjs'], flag: ['agent-deadline.json', 'opt-in'] },
  // `cited`: only a file that the live SKILL.md names is required; the others were removed on purpose or came with a later release.
  { plugin: 'brewcode', skill: 'superreview-setup', anchor: `${SR}/SKILL.md`, park: [`${SR}/SKILL.md`], cited: true,
    files: [...md(`${SR}/references`, 'agent-prompt', 'report-template', 'scope', 'validator'), `${SR}/scripts/review.sh`], fix: 'upgrade', lost: { [`${SR}/SKILL.md`]: 'upgrade' } },
  // `record` replaces the stamps of the single files. No `board.md` = an install that never ended, `install` finishes it; `upgrade` repairs the rest.
  // `files` holds only what every board ever had: `tasks.mjs` in it would make each board from before that script read as broken.
  { plugin: 'brewtools', skill: 'task-board-setup', anchor: BOARD, record: 'features/.kit.json',
    park: ['agents/task-tracker.md', BOARD, 'skills/task-spec/SKILL.md', 'rules/tasks.md'],
    files: ['features/board.md', 'features/TRACKER.md', 'agents/task-tracker.md', 'rules/tasks.md'], keeps: ['features/board.md', 'features/TRACKER.md'], fix: 'upgrade',
    lost: { [BOARD]: 'upgrade', 'features/board.md': 'install' } },
  { plugin: 'brewdoc', skill: 'memory-sync-setup', anchor: `${MS}/SKILL.md`, park: [`${MS}/SKILL.md`], cited: true, fix: 'upgrade',
    copies: { ...Object.fromEntries(['memory-guide', 'agent-audit', 'prompting-guide', 'hard-sync'].map((n) => [`${MS}/references/${n}.md`, `references/${n}.md`])),
      [`${MS}/scripts/verify.sh`]: 'references/verify.sh' } },
];

// Setups that no longer ship: a line follows the table while a path or a handler of theirs is left.
export const RETIRED = [
  { skill: 'agent-router-setup', paths: ['hooks/agent-router.mjs'],
    say: 'An installed hook keeps working as before. To take it out, delete every handler that contains `agent-router` from `.claude/settings.json`, then the files `.claude/hooks/agent-router.mjs` and `.claude/brewtools/agent-router.json`.' },
  { skill: 'docsync-setup', paths: ['docsync', ...['track', 'watch', 'gate'].map((n) => `hooks/docsync-${n}.mjs`)],
    say: 'To take it out, delete the `docsync-*.mjs` handlers from `.claude/settings.json`, then the files `.claude/hooks/docsync-*.mjs` and the folder `.claude/docsync/`. Stale docs are now listed by `/memory-sync full`.' },
];

const ICONS = { broken: '🔴', stale: '🔵', modified: '⚪', custom: '⚪', disabled: '⚪', current: '🟢', missing: '⚪', 'n/a': '⚪' };
const USAGE = 'usage: setup-status.mjs [--project <dir>] [--todo] [<plugin>|<setup>]...';
const read = (path) => { try { return readFileSync(path, 'utf8'); } catch { return null; } };
const json = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; } };
const names = (dir) => { try { return readdirSync(dir).sort(); } catch { return []; } };
const real = (path) => { try { return realpathSync(path); } catch { return path; } };
const list = (value) => [value ?? []].flat();
const label = (path) => path.split('/').slice(path.endsWith('/SKILL.md') ? -2 : -1).join('/');
const few = (items, max, sep) => items.slice(0, max).join(sep) + (items.length > max ? ` +${items.length - max}` : '');
const V = /^\d+\.\d+\.\d+$/;
const cmp = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };

const isProfile = (dir, home, config) => Boolean((home && real(home) === real(dir)) || (config && real(config) === join(real(dir), '.claude')));
const isPlugin = (dir) => typeof dir === 'string' && existsSync(join(dir, '.claude-plugin/plugin.json'));
const versionOf = (root) => root && (json(join(root, '.claude-plugin/plugin.json'))?.version ?? basename(root));

// Install for this project: local > project > user record; no readable record -> newest cache dir. A script outside the cache
// (`--plugin-dir`, a checkout) is the brewcode in use, and the folders beside it stand in for plugins that are not installed.
export function pluginRoot(plugin, { project, plugins, self }) {
  const cached = basename(dirname(self)) === 'brewcode' && basename(dirname(dirname(self))) === MARKET;
  const own = plugin === 'brewcode' ? self : cached ? null : join(self, '..', plugin);
  if (plugin === 'brewcode' && !cached) return self;
  const cache = join(plugins, 'cache', MARKET, plugin), db = json(join(plugins, 'installed_plugins.json'));
  let found;
  if (db) {
    const rows = list(db.plugins?.[`${plugin}@${MARKET}`]), here = [project, real(project)];
    const row = ['local', 'project', 'user'].map((s) => rows.find((r) => (r?.scope ?? 'user') === s && (s === 'user' || here.includes(r.projectPath)))).find(Boolean);
    found = row && [row.installPath, join(cache, String(row.version))].find(isPlugin);
  } else if (plugin !== 'brewcode') {
    const dirs = names(cache).filter((d) => V.test(d) && !existsSync(join(cache, d, '.orphaned_at'))).sort(cmp);
    found = dirs.length && join(cache, dirs.at(-1));
  }
  return found || (isPlugin(own) ? own : null);
}

// content_version from frontmatter, a header table, a `brewcode-meta:` line or JSON; null = unstamped.
export function stampOf(text) {
  const head = (text ?? '').replace(/\r/g, '').split('\n').slice(0, 40).join('\n');
  return [/^content_version:[ \t]*"?([^\s"]+)/m, /^\|[ \t]*Content version[ \t]*\|[ \t]*`?([^|`\n]*?)`?[ \t]*\|/mi,
    /brewcode-meta:.*?[ \t]content_version=(\S+?)(?=-->|\s|$)/m, /"content_version"\s*:\s*"([^"]*)"/].map((re) => re.exec(head)?.[1]).find(Boolean) ?? null;
}

// Mirrors strip_meta_for_diff in .claude/scripts/bump-version.sh: a new stamp or license marker is no content change.
export function stripMeta(text) {
  const lines = text.replace(/\r/g, '').split('\n'), end = lines[0] === '---' ? lines.indexOf('---', 1) : -1, out = [];
  let popped = false;
  lines.forEach((line, i) => {
    if (i > 0 && i < end && /^(license: MIT$|(version|content_version|generated_by|last_updated): ")/.test(line)) return;
    if (/brewcode-meta: version=\d+\.\d+\.\d+ content_version=/.test(line)) return;
    if (/^(<!-- Copyright \(c\) \d{4}(-\d{4})? Maksim Kochetkov, https:\/\/github\.com\/kochetkov-ma\/claude-brewcode\. SPDX-License-Identifier: MIT -->|\/\/ SPDX-License-Identifier: MIT|\/\/ Copyright \(c\) \d{4}(-\d{4})? Maksim Kochetkov)$/.test(line)) {
      if (!popped && out.at(-1) === '') { out.pop(); popped = true; }
      return;
    }
    out.push(line);
    popped = false;
  });
  return out.join('\n').replace(/\n+$/, '');
}

// Project handlers that start a script; `custom` = the project's own launcher runs it (first word is not node).
function handlers(settings) {
  return settings.flatMap((s) => Object.entries(s.hooks ?? {})).flatMap(([event, groups]) => list(groups).flatMap((g) => list(g?.hooks)).flatMap((h) => {
    const [, a, b, c] = /^\s*(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(h?.command ?? '') ?? [];
    const custom = !/^node(\.exe)?$/i.test((a ?? b ?? c ?? '').split(/[\\/]/).pop());
    return ([h?.command, ...list(h?.args)].join(' ').match(/[\w-]+\.mjs/g) ?? []).map((script) => ({ event, script, custom }));
  }));
}

const holds = (dir, s) => (s.team ? teamsIn(dir).length > 0 : ['', '.disabled'].some((end) => existsSync(join(dir, '.claude', s.anchor + end)))
  || Boolean(s.mcp && json(join(dir, '.mcp.json'))?.mcpServers?.[s.mcp]));

function inspect(s, ctx) {
  const at = (p) => join(ctx.project, '.claude', p);
  const live = (p) => existsSync(at(p)), parked = (p) => existsSync(at(`${p}.disabled`)), here = (p) => live(p) || parked(p);
  const text = (p) => read(at(p)) ?? read(at(`${p}.disabled`));
  const stampedBy = new RegExp(`generated[ _]by\\W{1,8}${s.plugin}:${s.skill.replace('-setup', '(-setup)?')}\\b`, 'i');
  const ours = (p) => stampedBy.test((text(p) ?? '').slice(0, 4000));
  const { copies = {}, files = [], park = [], keeps = [], fix = 'install' } = s;
  const root = ctx.roots[s.plugin], dir = join(root ?? '', 'skills', s.skill), all = [...new Set([s.anchor, ...files, ...Object.keys(copies), ...park])];
  const run = (mode, name = '') => `/${s.plugin}:${s.skill} ${mode}${name}`;
  const row = (state, found, command = '', more = {}) => ({ setup: s.skill, state, installed: '-', plugin: '-', found, run: command, ...more });
  if (!root) return [row('n/a', `plugin ${s.plugin} is not installed for this project`, `claude plugin install ${s.plugin}@${MARKET}`, { installed: stampOf(text(s.anchor)) ?? '-' })];

  const mine = ctx.handlers.filter((h) => s.hooks?.some((x) => x.endsWith(` ${h.script}`)));
  const skillStamp = stampOf(read(join(dir, 'SKILL.md')));
  if (s.team) {
    const teams = names(at('teams')).filter((t) => /^\w[\w-]*$/.test(t) && live(`teams/${t}/team.md`));
    if (teams.length) return teams.map((t) => judge(`teams/${t}/team.md`, ` ${t}`));
  // Unstamped files are the project's own unless a registered hook runs them; semble's `upgrade` stamps any rule, so that one always counts.
  } else if (here(s.anchor) && (s.mcp || mine.length || all.some(ours) || (s.record && here(s.record)))) return [judge(s.anchor)];

  const left = all.filter(here), stamped = left.filter((p) => ours(p) && !keeps.includes(p)).map(label);
  if (stamped.length) return [row('broken', `incomplete, only ${stamped.join(', ')} left`, run([...keeps, ...left].every(live) ? s.lost?.[s.anchor] ?? 'install' : 'status'))];
  if (mine.length) return [row('broken', `settings run ${[...new Set(mine.map((h) => h.script))].join(', ')}, the file is missing`, run('install'))];
  const found = left.map(label).join(', ');
  if (keeps.some(ours) || (left.length && s.record && here(s.record))) return [row('missing', `uninstalled, your data is kept: ${found}`, run(keeps.every(live) ? 'upgrade' : 'status'))];
  return [row('missing', found && `own files at the same paths: ${found}`, found ? '' : run('install'))];

  function judge(anchor, name = '') {
    const bad = [], behind = [], edited = [], gone = [], record = s.record && text(s.record);
    const asset = copies[anchor] && stampOf(read(join(dir, copies[anchor])));
    const seen = stampOf(record || text(anchor)), source = asset || skillStamp, custom = mine.some((h) => h.custom);
    const older = (stamp) => !V.test(stamp ?? '') || (V.test(source ?? '') && cmp(stamp, source) < 0);
    const damage = (what, mode = fix) => bad.push({ what, mode }); // mode '' = only the user can repair it
    let off = false;
    for (const p of s.team ? [anchor] : all) {
      const body = text(p), stamp = stampOf(body), file = label(p);
      if (live(p) && parked(p)) damage(`${p} exists live and as .disabled, delete one`, '');
      if (body === null) {
        const cite = p in copies ? basename(p) : p.slice(dirname(anchor).length + 1); // as the generators look for it
        if ((p in copies || files.includes(p)) && (!s.cited || text(anchor).includes(cite))) gone.push(p);
      } else if (stamp && /[{}<>]/.test(stamp)) damage(`${p} has the unfilled stamp ${stamp}`);
      else if (p in copies) {
        const want = read(join(dir, copies[p])), base = stampOf(want);
        if (want === null) damage(`cannot compare ${file}: plugin ${s.plugin} has no ${copies[p]}, update it`, '');
        else if (stripMeta(body) !== stripMeta(want)) {
          // An upgrade that keeps an edited reference moves only the stamp of the skill that cites it.
          if (base && ((s.cited && !older(seen)) || (V.test(stamp ?? '') && cmp(stamp, base) >= 0))) edited.push(file);
          else behind.push(`${file} ${stamp ?? (base ? 'unstamped' : 'differs')}`);
        }
      } else if (record) continue;
      else if (stamp ? older(stamp) : p === anchor) behind.push(`${file} ${stamp ?? 'unstamped'}`);
    }
    if (!V.test(source ?? '')) damage(`cannot compare: plugin ${s.plugin} states no content_version`, '');
    if (record && older(seen)) behind.push(`${label(s.record)} ${seen ?? 'unstamped'}`);
    // `upgrade` records `user` for a kit file whose own text the project keeps, and for one the user deleted.
    if (record) edited.push(...Object.entries(json(at(s.record))?.files ?? {}).filter(([p, hash]) => hash === 'user' && here(p)).map(([p]) => label(p)));
    // Absent from an older install = that release did not have it yet (every board had both files); from a current one = damage.
    if (older(seen) && !s.record) behind.push(...gone.map((p) => `${label(p)} absent`));
    else gone.forEach((p) => damage(`${p} is missing`, s.lost?.[p]));

    if (s.mcp && !ctx.mcp.has(s.mcp)) damage(`MCP server ${s.mcp} is neither in .mcp.json nor in this profile`);
    if (s.hooks) ctx.ignored.forEach((f) => damage(`Claude Code ignores .claude/${f}, a PreToolUse entry in it is malformed`, 'status'));
    if (s.hooks && !mine.length) damage('no hook registered in the project settings');
    const wired = s.hooks?.filter((x) => mine.some((h) => `${h.event} ${h.script}` === x)).length;
    if (mine.length && !custom && wired < s.hooks.length) behind.push(`${wired} of ${s.hooks.length} hooks registered`);
    if (s.flag) {
      const [path, kind] = s.flag, config = json(at(path));
      if (kind === 'opt-in') {
        if (config && typeof config === 'object' && !Array.isArray(config)) off = config.enabled !== true;
        else damage(`.claude/${path} is ${live(path) ? 'not a JSON object' : 'missing'}, the hook does nothing`, live(path) ? 'status' : fix);
      } else if (!ctx.tracked.has(s.mcp)) off = config?.enabled === false;
      else if (live(path)) behind.push(`old ${path}`); // the server in .mcp.json replaced this switch
    }
    if (s.mcp && ctx.rejected.has(s.mcp)) off = true;
    if (s.team) {
      const { out: said } = teamRun(['verify', name.trim()], { root: ctx.project }), half = said.find((l) => l.startsWith('PARKED '));
      said.filter((l) => l.startsWith('FAIL ')).forEach((l) => damage(l.slice(5)));
      if (half) damage(`only a part of the agents is .disabled: ${half.slice(7)}`, 'enable');
      off = said.at(-1) === 'DISABLED';
    } else {
      const parts = park.filter(here), asleep = parts.filter((p) => !live(p));
      if (asleep.length && asleep.length === parts.length) off = true;
      else if (asleep.length) damage(`${asleep.length} of ${parts.length} entry files are .disabled`, 'enable');
    }

    const drift = [behind.length && `behind: ${few(behind, 3, ', ')}`, edited.length && `edited here: ${few(edited, 3, ', ')}`].filter(Boolean).join('; ');
    const out = (state, found, mode) => row(state, found, mode && run(mode, name), { setup: s.skill + name, installed: seen ?? '-', plugin: source ?? '-' });
    if (off) return out('disabled', drift, 'enable');
    if (s.mcp && ctx.mcp.has(s.mcp) && ctx.muted.has(s.mcp)) return out('disabled', [`${s.mcp} is turned off in /mcp`, drift].filter(Boolean).join('; '));
    // `uninstall` leaves exactly this.
    if (s.loader && !bad.length && !park.some(here) && !ctx.memory.includes(s.loader)) return out('missing', `your documents are kept, nothing loads them: no ${CONVENTION}, no ${s.loader} in CLAUDE.md or AGENTS.md`, 'install');
    const modes = [...new Set(bad.map((b) => b.mode))];
    if (bad.length) return out('broken', few(bad.map((b) => b.what), 2, '; '), custom ? '' : modes.length > 1 ? 'status' : modes[0]);
    if (custom) return out('custom', `own launcher${drift && `; ${drift}`}`);
    if (behind.length) return out('stale', drift, 'upgrade');
    return out(edited.length ? 'modified' : 'current', drift);
  }
}

export function report({ project, config, home = homedir(), self = SELF, filter = [], todo = false, env = process.env }) {
  const odd = filter.find((x) => !ROSTER.some((s) => x === s.plugin || x === s.skill));
  if (odd !== undefined) return { rows: [], text: `ERROR unknown name ${odd}; ${USAGE}`, rc: 2 };
  const profile = config ?? join(home, '.claude'), settings = [], ignored = [];
  try { readdirSync(project); } catch (e) { return { rows: [], text: `ERROR project folder not readable: ${e.message}`, rc: 1 }; }
  for (const f of ['settings.json', 'settings.local.json'].map((n) => join(project, '.claude', n)).filter(existsSync)) {
    try { settings.push(JSON.parse(readFileSync(f, 'utf8')) ?? {}); } catch (e) { return { rows: [], text: `ERROR ${f}: ${e.message.replace(/\s+/g, ' ')}`, rc: 1 }; }
    // One such entry and Claude Code loads nothing from the whole file; the installer (deadline.mjs, `malformed`) says so too.
    if (list(settings.at(-1).hooks?.PreToolUse).some((g) => !Array.isArray(g?.hooks) || !['string', 'undefined'].includes(typeof g.matcher))) ignored.push(basename(f));
  }
  const plugins = env.CLAUDE_CODE_PLUGIN_CACHE_DIR || join(profile, 'plugins');
  const roots = Object.fromEntries(PLUGINS.map((p) => [p, pluginRoot(p, { project, plugins, self })]));
  const user = json(join(config ?? home, '.claude.json')) ?? {};
  const local = [user.projects?.[project], user.projects?.[real(project)]], shared = json(join(project, '.mcp.json'));
  const named = (key, ...from) => new Set(from.flatMap((x) => list(x?.[key]).flatMap((v) => (typeof v === 'string' ? v : Object.keys(v)))));
  const ctx = { project, roots, ignored, handlers: handlers(settings), mcp: named('mcpServers', user, ...local, shared), tracked: named('mcpServers', shared),
    rejected: named('disabledMcpjsonServers', ...settings), muted: named('disabledMcpServers', ...local),
    memory: ['CLAUDE.md', '.claude/CLAUDE.md', 'AGENTS.md'].map((f) => read(join(project, f)) ?? '').join('\n') };

  const rows = ROSTER.filter((s) => !filter.length || filter.includes(s.plugin) || filter.includes(s.skill)).flatMap((s) => inspect(s, ctx));
  const above = foldersAbove(project).filter((d) => !isProfile(d, home, config)), notes = new Map();
  for (const r of rows.filter((x) => x.state === 'missing')) {
    const dir = above.find((d) => holds(d, ROSTER.find((s) => s.skill === r.setup)));
    if (!dir) continue;
    const limit = r.setup === 'agent-deadline-setup' ? ' From this folder the subagent time limit does not run.' : '';
    notes.set(dir, (notes.get(dir) ?? `NOTE setups are installed in ${dir}: start Claude Code there to manage them.`) + limit);
    Object.assign(r, { run: '', found: [r.found, 'installed in a folder above'].filter(Boolean).join('; ') });
  }
  const shown = todo ? rows.filter((r) => r.state === 'broken' || r.state === 'stale') : rows;
  const [loaded, installed] = [self, roots.brewcode].map(versionOf);
  const text = [`${PLUGINS.map((p) => `${p} ${versionOf(roots[p]) ?? 'n/a'}`).join(', ')} | ${project}`];
  if (loaded !== installed) text.push(`This session runs brewcode ${loaded}, installed is ${installed}: run /reload-plugins first.`);
  if (shown.length) text.push('', '| Setup | State | Installed | Plugin | Found | Run |', '|---|---|---|---|---|---|',
    ...shown.map((r) => `| ${r.setup} | ${ICONS[r.state]} ${r.state} | ${r.installed} | ${r.plugin} | ${r.found} | ${r.run && `\`${r.run}\``} |`), '');
  else text.push('No setup here needs work.');
  text.push(...notes.values());
  for (const r of RETIRED) {
    const left = r.paths.some((p) => existsSync(join(project, '.claude', p)) || ctx.handlers.some((h) => p.endsWith(`/${h.script}`)));
    if (left) text.push(`REMOVED ${r.skill}, still installed here: ${r.say}`);
  }
  const TOOLS = 'CLAUDE_CODE_ENABLE_TODO_TOOLS', board = rows.find((r) => r.setup === 'task-board-setup');
  if (board && !['missing', 'n/a'].includes(board.state) && ![env, ...[...settings, json(join(profile, 'settings.json'))].map((x) => x?.env)].some((x) => Object.keys(x ?? {}).includes(TOOLS))) {
    text.push(`Note: Opus and Sonnet 5.x get no Task tools; "${TOOLS}": "1" in settings env turns them on.`);
  }
  text.push(`SETUPS ${Object.keys(ICONS).map((k) => `${k}=${rows.filter((r) => r.state === k).length}`).join(' ')}`);
  return { rows: shown, text: text.join('\n'), rc: 0 };
}

// Root for runs by hand: nearest folder above with .git, else with .claude, never a profile (HOME or the config dir's parent).
function projectRoot() {
  const { CLAUDE_PROJECT_DIR: dir, HOME: home, CLAUDE_CONFIG_DIR: config } = process.env, start = resolve(process.cwd());
  if (dir && existsSync(dir)) return dir;
  let claude = '';
  for (let d = start; ; d = dirname(d)) {
    if (!isProfile(d, home, config)) {
      if (existsSync(join(d, '.git'))) return d;
      if (!claude && existsSync(join(d, '.claude'))) claude = d;
    }
    if (dirname(d) === d) return claude || start;
  }
}

function main(args) {
  const opts = { filter: [], todo: false, config: process.env.CLAUDE_CONFIG_DIR || undefined };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--todo') opts.todo = true;
    else if (args[i] === '--project' && args[i + 1]) opts.project = args[++i];
    else if (args[i].startsWith('-')) return { text: `ERROR bad argument ${args[i]}; ${USAGE}`, rc: 2 };
    else opts.filter.push(args[i]);
  }
  return report({ ...opts, project: resolve(opts.project ?? projectRoot()) });
}

if (process.argv[1] && real(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { text, rc } = main(process.argv.slice(2));
  console.log(text);
  process.exitCode = rc;
}
