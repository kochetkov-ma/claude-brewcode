#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// What `setup-status apply` has to do, and the instructions of one setup with its paths filled in.
// Usage: apply.mjs plan [--here] | text <setup> <mode> [<word>...] | skip <setup> <why> | mode (hook)   rc 0 | 1 nothing may run | 2 usage
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { foldersAbove, noteSkip, run as teamRun } from '../../teams-setup/scripts/team.mjs';
import { isProfile, pluginRoot, report, ROSTER, SKIP } from './setup-status.mjs';

// Run order: each one reads what those before it wrote (a new board takes over the agents of the team); the time limit comes last, it would cut the agents of the others.
const ORDER = ['semble-setup', 'convention-setup', 'teams-setup', 'task-board-setup', 'superreview-setup', 'memory-sync-setup', 'freshness-setup', 'agent-deadline-setup'];
const WRITES_AGENTS = ['teams-setup', 'superreview-setup'];
// Where the board keeps things, as `slots.md` of superreview-setup says it; folders up to 7.x are gone after an upgrade.
const TIERS = "TRACKER_LABEL='.claude/features board (read-only)' SPEC_LOCATION='.claude/features/tasks/*/spec*.md, .claude/features/tasks/*/design.md' PLAN_LOCATION='.claude/features/**'";
const OLD_PLACES = /\.claude\/features\/\{?(?:backlog|todo|progress|closed|specs)\b/;
const SELF = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
// Minutes and US dollars at API prices, [fast, standard, max], measured with 21 to 221 and with 300 to 700 files (`max` with 700 is a guess).
// Only for `install`: an `upgrade` of these two is one script call (9 s and 7 s with 3,085 files) and costs what every other step does.
const COST = { small: { 'convention-setup': [[2, 0.2], [3, 0.7], [10, 4.2]], 'teams-setup': [[2, 0.4], [4, 1], [8, 2]] },
  large: { 'convention-setup': [[4, 1.2], [5, 3], [10, 5]], 'teams-setup': [[4, 0.7], [29, 14], [45, 25]] } };
const rootOf = (plugin, project, config) => pluginRoot(plugin, { project, plugins: process.env.CLAUDE_CODE_PLUGIN_CACHE_DIR || join(config ?? join(homedir(), '.claude'), 'plugins'), self: SELF });
const versionOf = (root) => JSON.parse(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8')).version;

// Empty without a repository or a commit. Any other failure stops the plan: it would bring back what the owner removed.
function git(project, ...args) {
  const r = spawnSync('git', args, { cwd: project, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, LC_ALL: 'C' } });
  if (r.status === 0) return r.stdout.trim();
  if ((!existsSync(join(project, '.git')) && !foldersAbove(project).length) || /does not have any commits yet/.test(r.stderr)) return '';
  throw new Error(`git ${args[0]} failed: ${r.error?.message ?? r.stderr.trim().split('\n')[0]}`);
}
// A path that Git once held and that is gone was removed by somebody.
const removed = (project, anchor) => git(project, 'log', '-1', '--format=%h %cs', '--', `:(glob).claude/${anchor}`);

function plan({ project, config, here }) {
  const stop = (why) => ({ text: `STOP ${why}`, rc: 1 });
  const root = (plugin) => rootOf(plugin, project, config);
  if (isProfile(project, homedir(), config)) return stop(`${project} is your home or profile folder, not a project`);
  const top = foldersAbove(project).at(-1);
  if (!here && !(existsSync(join(project, '.claude')) && readdirSync(join(project, '.claude')).some((f) => f !== 'settings.local.json'))) { // Claude Code writes that one itself
    if (top) return stop(`this is a subfolder without setups of its own: start Claude Code in ${top}. Really only for ${project}: add "only this folder" to the prompt`);
    if (!existsSync(join(project, '.git')) && !existsSync(join(project, '.claude'))) return stop(`${project} is no Git repository and has no .claude folder. If it is the right folder, add "this folder" to the prompt`);
  }
  const [mine, installed] = [SELF, root('brewcode')].map(versionOf);
  if (mine !== installed) return stop(`this session runs brewcode ${mine}, installed is ${installed}: /reload-plugins, then apply again`);
  const { rows, text: said, rc } = report({ project, config });
  if (rc) return stop(said);

  const lines = [], ok = [], board = rows.find((r) => r.setup === 'task-board-setup');
  // An upgrade moves the folders of the board and takes nothing from the team: first, so that new agents name the new ones.
  const order = / upgrade$/.test(board.run) ? ORDER.filter((s) => s !== board.setup).toSpliced(ORDER.indexOf('teams-setup'), 0, board.setup) : ORDER;
  for (const skill of order) {
    const s = ROSTER.find((x) => x.skill === skill);
    for (const r of rows.filter((x) => x.setup.split(' ')[0] === skill)) {
      const [, mode = 'install'] = /^\S+ (.+)$/.exec(r.run) ?? [];
      const old = r.state !== 'n/a' && versionOf(root(s.plugin)) !== mine;
      // A mode on the line = the prompt may still ask for it; an older plugin has a text that does not know `auto`.
      const skip = (why) => lines.push(`SKIP ${skill}${r.run && r.state !== 'n/a' && !old ? ` ${mode}` : ''} | ${r.state}: ${why}`);
      const gone = r.state === 'missing' && !r.kept && removed(project, s.anchor);
      // Missing agents are an unfinished install, or the owner's edit: Git held them, also parked, and this very setup (`mode-install.md` asks the same).
      const lost = s.team && r.state === 'broken' ? teamRun(['verify', r.setup.split(' ')[1]], { root: project }).out.flatMap((l) => /^FAIL (\S+): no file$/.exec(l)?.[1] ?? []).map((id) => `agents/${id}.md`) : s.needs && r.found === `${s.needs} is missing` ? [s.needs] : [];
      if (r.state === 'current') ok.push(r.setup);
      else if (r.state === 'n/a') skip(`${r.found}, ${r.run}`);
      else if (['modified', 'custom', 'disabled'].includes(r.state)) skip(`${r.found || 'switched off'}; the owner's choice`);
      else if (!r.run) skip(r.found);
      else if (/^status\b/.test(mode)) skip(`${r.found}; only the owner can decide`);
      else if (/^enable\b/.test(mode)) skip(`${r.found}; only the owner knows whether on or off is right`);
      else if (old) skip(`${s.plugin} is ${versionOf(root(s.plugin))}, brewcode ${mine}: /brewtools:plugin-update, /reload-plugins, then apply again`);
      else if (r.kept) skip(r.found);
      else if (lost.length && lost.every((path) => removed(project, `${path}*`)) && git(project, 'ls-tree', '--name-only', 'HEAD', '--', `.claude/${s.anchor.replace('*', r.setup.split(' ')[1])}`)) skip(`${r.found}, deleted in Git${s.team ? ': delete the row in team.md too' : ''}`);
      else if (gone) skip(`it was in Git and is gone, last commit ${gone}; name it to install it`);
      else lines.push(`RUN ${skill} ${mode} | ${r.state}${r.found && `: ${r.found}`}`);
    }
  }
  const run = (skill) => lines.findIndex((l) => l.startsWith(`RUN ${skill} `));
  const last = Math.max(...WRITES_AGENTS.map(run));
  if (lines[run('semble-setup')]?.startsWith('RUN semble-setup install') && last >= 0) lines.splice(last + 1, 0, 'RUN semble-setup install | again: search tools for the agents written in between');
  else if (last >= 0 && (ok.includes('semble-setup') || run('semble-setup') >= 0)) lines.push('NOTE agents written in this run may lack the search tools: `/brewcode:semble-setup install` adds them to every agent, also where the owner took them out');
  const comes = run(board.setup) >= 0, there = ['current', 'modified'].includes(board.state), guard = join(project, '.claude/agents/intent-guard.md');
  // Every setup leaves an existing guard as it is, so only the owner hears of a wrong one.
  const known = (comes || there) && existsSync(guard) ? readFileSync(guard, 'utf8') : '';
  if (/generated_by\W+brewcode:superreview/.test(known) && (!known.includes('.claude/features') || OLD_PLACES.test(known))) lines.push(`NOTE .claude/agents/intent-guard.md names ${OLD_PLACES.test(known) ? 'old folders of the task board' : 'no task board'}: if a board with .claude/features/tasks/ stands after this run and the run did not correct the file, change the table in its section 1 to ${TIERS}`);
  if (git(project, 'rev-parse', '--is-shallow-repository') === 'true') lines.push('NOTE short history: a setup that somebody removed earlier may come back');
  const files = git(project, 'ls-files'), size = COST[files.split('\n').length > 300 ? 'large' : 'small'];
  const price = (skill, mode) => (mode === 'install' && size[skill] ? ['fast', 'standard', 'max'].map((n, i) => `${n} ${size[skill][i][0]} min ${size[skill][i][1]} USD`).join(', ') : '1 min 0.2 USD');
  const todo = lines.filter((l) => l.startsWith('RUN ')).map((l) => `${l} | ${price(...l.split(' ').slice(1, 3))}`);
  const setups = new Set(todo.map((l) => l.split(' ')[1])).size;
  return { rc: 0, board: comes && / install$/.test(board.run) ? 'comes later in this run; without it, if the prompt leaves it out, ignore this line' : there ? 'is installed' : '', text: [`${basename(project)}: ${todo.length ? `${setups} setups in ${todo.length} steps${files ? '' : ', size unknown without files in Git'}` : 'NOTHING TO DO'}${ok.length ? `, current: ${ok.join(', ')}` : ''}`,
    ...todo, ...lines.filter((l) => !l.startsWith('RUN ')), ...said.split('\n').filter((l) => l.startsWith('REMOVED '))].join('\n') };
}

export function text(skill, words, { project, config, fact = '' }) {
  const { plugin } = ROSTER.find((x) => x.skill === skill);
  const root = rootOf(plugin, project, config);
  const dir = join(root, 'skills', skill), args = words.join(' ');
  const values = { ARGUMENTS: args, '{CLAUDE_SKILL_DIR}': dir, '{CLAUDE_PROJECT_DIR}': project, '{CLAUDE_PLUGIN_ROOT}': root };
  const body = readFileSync(join(dir, 'SKILL.md'), 'utf8').replace(/^---\n[^]*?\n---\n/, '');
  return `The user started: /${plugin}:${skill} ${args}\nFolder of this skill, also where a reference says \${CLAUDE_SKILL_DIR}: ${dir}\n${fact}${body.replace(/\$(ARGUMENTS|\{CLAUDE_(?:SKILL_DIR|PROJECT_DIR|PLUGIN_ROOT)\})/g, (_, key) => values[key])}`;
}

function main([command, ...args]) {
  const config = process.env.CLAUDE_CONFIG_DIR || undefined, at = args.indexOf('--project');
  const project = resolve(at < 0 ? process.cwd() : args.splice(at, 2)[1]);
  const known = ROSTER.some((s) => s.skill === args[0]);
  // Hook of the skill: on Sonnet and Haiku nothing else in the context names bypassPermissions (2.1.355).
  if (command === 'mode') {
    const { permission_mode: mode = 'unknown' } = JSON.parse(readFileSync(0, 'utf8'));
    return { rc: 0, text: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: `PERMISSION-MODE ${mode}` } }) };
  }
  if (command === 'plan') return plan({ project, config, here: args.includes('--here') });
  if (command === 'text' && known && args.length > 1) {
    mkdirSync(join(project, '.claude'), { recursive: true }); // not in `plan`, which runs before the permission mode is known
    const board = args[0] === 'teams-setup' && plan({ project, config, here: true }).board;
    const fact = board ? `FACT the task board ${board}: requests, specs and plans live there, one folder per task, .claude/features/tasks/<ID>/. Agents name no other folder of it. For intent-guard, beside other trackers you find: ${TIERS}\n` : '';
    return { rc: 0, text: text(args[0], args.slice(1), { project, config, fact }) };
  }
  if (command === 'skip' && known && args.length > 1) {
    const why = args.slice(1).join(' ').replace(/\s+/g, ' ');
    noteSkip(project, args[0], why);
    return { rc: 0, text: `NOTED in .claude/${SKIP}: ${args[0]} ${why}` };
  }
  return { rc: 2, text: 'usage: apply.mjs plan [--here] | text <setup> <mode> [<word>...] | skip <setup> <why>, each with --project <dir>' };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let done;
  try { done = main(process.argv.slice(2)); } catch (e) { done = { text: `STOP ${e.message}`, rc: 1 }; }
  console.log(done.text);
  process.exitCode = done.rc;
}
