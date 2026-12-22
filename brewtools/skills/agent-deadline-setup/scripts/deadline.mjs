#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// deadline.mjs <status|install|upgrade|enable|disable|uninstall|purge> --root <dir> [--minutes N] [--profile] [--apply]
// Without --apply a mode only prints its plan. rc 0 done, 1 refused or failed, 2 usage.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';

const MODES = ['status', 'install', 'upgrade', 'enable', 'disable', 'uninstall', 'purge'];
const USAGE = `usage: deadline.mjs <${MODES.join('|')}> --root <dir> [--minutes 1-600] [--profile] [--apply]`;
const ID = 'brewtools:agent-deadline-setup';
const SETTINGS = 'settings.json', LOCAL = 'settings.local.json', CONFIG = 'agent-deadline.json';
// `.*`: the guard must see `SubagentHandback` to let it pass. Timeouts are seconds; without one it is 600.
// No `onFailure`: a lost script must not block every tool call.
const HOOKS = [
  { script: 'agent-deadline-guard.mjs', event: 'PreToolUse', matcher: '.*', timeout: 5 },
  { script: 'agent-deadline-cleanup.mjs', event: 'SubagentStop', matcher: undefined, timeout: 3 },
];
// sha256, 16 digits, of `bodyOf` of every released hook text but today's. Any other text was edited in the project.
const RELEASED = ['10ef15ca5a200142', '2b529783cc5a4c7f', 'f7a0b1944953794b'];

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
const real = (path) => { try { return realpathSync(path); } catch { return path; } };
const refuse = (message) => { throw new Error(message); };
const asset = (script) => readFileSync(fileURLToPath(new URL(`../assets/${script}`, import.meta.url)), 'utf8');

// Copied from hooks-env.md, "Canonical project-root resolution"; board.mjs of task-board-setup holds the same copy.
function isProfileParent(dir) {
  const real = (p) => { try { return realpathSync(p); } catch { return ''; } };
  const p = real(dir), home = process.env.HOME, cfg = process.env.CLAUDE_CONFIG_DIR;
  return Boolean(p) && ((Boolean(home) && real(home) === p) || (Boolean(cfg) && real(cfg) === join(p, '.claude')));
}

// The nearest folder above, up to the Git top, that holds our hook. A session started here does not read its settings.json.
function installedAbove(root) {
  const dirs = [];
  for (let dir = root; !existsSync(join(dir, '.git')); dirs.push(dir)) {
    if (dirname(dir) === dir) return undefined;
    dir = dirname(dir);
  }
  return dirs.find((dir) => !isProfileParent(dir) && existsSync(join(dir, '.claude/hooks', HOOKS[0].script)));
}

// ── files ──
function readObject(path) {
  const text = read(path) ?? '';
  if (!text.trim()) return { text, json: null };
  let json;
  try { json = JSON.parse(text); } catch (error) { refuse(`${path} is not valid JSON (${error.message}): fix it first`); }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) refuse(`${path} is not a JSON object: fix it first`);
  return { text, json };
}
const jsonText = (json, before) => `${JSON.stringify(json, null, /^\{\r?\n([ \t]+)/.exec(before)?.[1] ?? 2)}\n`;

function put(path, text) {
  const target = real(path), temp = `${target}.${process.pid}.tmp`;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(temp, text);
  if (existsSync(target)) chmodSync(temp, statSync(target).mode);
  renameSync(temp, target);
  if (!readFileSync(target).equals(Buffer.from(text))) refuse(`${path} does not hold what was written`);
}

// ── settings.json ──
const words = (handler) => [handler?.command, handler?.args].flat().filter((word) => typeof word === 'string');
const runs = (handler, script) => words(handler).some((word) => (word.match(/[\w-]+\.mjs/g) ?? []).includes(script));
const starts = (hooks, script) => flat(hooks).some(({ handler }) => runs(handler, script));
const isOurs = (handler) => HOOKS.some(({ script }) => runs(handler, script));

// First word is not node: the project's own launcher starts the script. Kept as it is, never doubled.
function isWrapped(handler) {
  if (typeof handler.command !== 'string') return false;
  const [, a, b, c] = /^\s*(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(handler.command) ?? [];
  return !/^node(\.exe)?$/i.test((a ?? b ?? c ?? '').split(/[\\/]/).pop());
}

const flat = (hooks) => Object.entries(hooks ?? {}).flatMap(([event, groups]) => [groups].flat()
  .flatMap((group) => [group?.hooks ?? []].flat().map((handler) => ({ event, matcher: group.matcher, handler }))));
// One such entry under PreToolUse and Claude Code loads nothing from the whole file, our hooks included. '' = no such entry.
function malformed(json) {
  const at = [json?.hooks?.PreToolUse ?? []].flat().findIndex((group) => !Array.isArray(group?.hooks) || !['string', 'undefined'].includes(typeof group.matcher));
  return at < 0 ? '' : `hooks.PreToolUse[${at}] needs a "hooks" list and, if any, a text "matcher"; until then Claude Code loads nothing from this file`;
}
const entryOf = ({ script, timeout }, { profile, dir }) => ({
  type: 'command', command: 'node', args: [profile ? join(dir, 'hooks', script) : `\${CLAUDE_PROJECT_DIR}/.claude/hooks/${script}`], timeout,
});

// A handler that somebody moved to settings.local.json works too: it counts, and no second one is written.
function wiring(json, local, scope) {
  const states = HOOKS.map((hook) => {
    const mine = flat(json?.hooks).filter(({ handler }) => runs(handler, hook.script));
    if (!mine.length) return starts(local?.hooks, hook.script) ? 'local' : 'no';
    if (mine.every(({ handler }) => isWrapped(handler))) return 'custom';
    return isDeepStrictEqual(mine, [{ event: hook.event, matcher: hook.matcher, handler: entryOf(hook, scope) }]) ? 'yes' : 'legacy';
  });
  return ['legacy', 'no', 'custom', 'local', 'yes'].find((state) => states.includes(state));
}

// The hooks without the handlers `drop` picks; a group or event that this empties goes with them.
const strip = (hooks, drop) => Object.fromEntries(Object.entries(hooks).flatMap(([event, groups]) => {
  if (!Array.isArray(groups) || !groups.length) return [[event, groups]];
  const left = groups.flatMap((group) => {
    if (!Array.isArray(group?.hooks) || !group.hooks.some(drop)) return [group];
    const kept = group.hooks.filter((handler) => !drop(handler));
    return kept.length ? [{ ...group, hooks: kept }] : [];
  });
  return left.length ? [[event, left]] : [];
}));

function wire(json, local, scope) {
  const hooks = strip(json?.hooks ?? {}, (handler) => isOurs(handler) && !isWrapped(handler));
  for (const hook of HOOKS) {
    if (starts(hooks, hook.script) || (!starts(json?.hooks, hook.script) && starts(local?.hooks, hook.script))) continue;
    const { event, matcher } = hook;
    hooks[event] = [...(hooks[event] ?? []), { ...(matcher && { matcher }), hooks: [entryOf(hook, scope)] }];
  }
  return { ...json, hooks };
}

// ── hook files ──
// Stamps and the license header are no content: installs up to 6.16 lack the header.
const bodyOf = (text) => text.split(/\r?\n/).filter((line) => line.trim() && !/^\/\/ (brewcode-meta:|SPDX-License-Identifier:|Copyright \(c\))/.test(line));

// An edited hook with today's version line, else `setup-status` offers `upgrade` for it for ever; '' = no need.
const STAMP = /^\/\/ brewcode-meta:.*$/m, version = (text) => /content_version=([\d.]+)/.exec(STAMP.exec(text)?.[0])?.[1] ?? '';
function restamp(have, want) {
  // U+FFFD: not UTF-8, writing it back would change the user's bytes.
  if (version(have).localeCompare(version(want), 'en', { numeric: true }) >= 0 || have.includes('\uFFFD')) return '';
  const [line] = STAMP.exec(want);
  return STAMP.test(have) ? have.replace(STAMP, () => line) : have.replace(/^(?:#!.*(\r?\n))?/, (first, eol = '\n') => first + line + eol);
}

function hookFile(dir, script) {
  const have = read(join(dir, 'hooks', script)), want = asset(script);
  if (have === null) return { script, want, state: 'missing' };
  const [old, next] = [have, want].map(bodyOf);
  const lines = old.filter((line) => !next.includes(line)).length + next.filter((line) => !old.includes(line)).length;
  if (isDeepStrictEqual(old, next)) return { script, want, state: 'current' };
  const digest = createHash('sha256').update(old.join('\n')).digest('hex').slice(0, 16);
  return RELEASED.includes(digest) ? { script, want, lines, state: 'stale' } : { script, lines, state: 'edited', stamped: restamp(have, want) };
}

// ── plan: every check happens here, so a refusal leaves the project as it was ──
function plan(mode, scope, minutes) {
  const { dir, show } = scope, at = (name) => join(dir, name), steps = [], kept = [];
  const step = (verb, path, run, note = '') => steps.push({ path, run, line: `${verb} ${show(path)}${note && ` (${note})`}` });
  const write = (verb, path, text, note) => step(verb, path, () => put(path, text), note);
  const remove = (path, note) => { if (existsSync(path)) step('delete', path, () => rmSync(path), note); };
  const files = HOOKS.map(({ script }) => hookFile(dir, script));

  if (mode === 'uninstall' || mode === 'purge') {
    for (const path of [SETTINGS, LOCAL].map(at)) {
      const { text, json } = readObject(path), count = flat(json?.hooks).filter(({ handler }) => isOurs(handler)).length;
      if (!count) continue;
      const { hooks, ...rest } = json, left = strip(hooks, isOurs);
      const next = Object.keys(left).length ? { ...json, hooks: left } : rest;
      if (Object.keys(next).length) write('strip', path, jsonText(next, text), `${count} hook entries`);
      else if (lstatSync(path).isSymbolicLink()) write('strip', path, '{}\n', `${count} hook entries`);
      else remove(path);
    }
    for (const { script, lines, state } of files) {
      const path = at(`hooks/${script}`), note = state === 'edited' ? `edited here, ${lines} lines differ` : '';
      if (note && mode === 'uninstall') steps.push({ line: `rename ${show(path)} to ${show(path)}.bak.<epoch> (${note})`, run: () => renameSync(path, `${path}.bak.${Math.floor(Date.now() / 1000)}`) });
      else remove(path, note);
    }
    if (mode === 'purge') remove(at(CONFIG));
    return { steps, kept };
  }

  const { text, json: config } = readObject(at(CONFIG));
  if (!config && mode !== 'install') refuse(`there is no ${show(at(CONFIG))}: run install <minutes>`);
  const save = (next) => write('write', at(CONFIG), jsonText(next, text));
  if (mode === 'enable' || mode === 'disable') {
    const enabled = mode === 'enable';
    if ((config.enabled === true) !== enabled) save({ ...config, enabled });
    return { steps, kept };
  }
  const next = Object.assign({ enabled: true, defaultMinutes: 0, byAgentType: {} }, config, { defaultMinutes: minutes });

  const [settings, { json: local }] = [SETTINGS, LOCAL].map((name) => {
    const found = readObject(at(name)), why = malformed(found.json);
    return why ? refuse(`${show(at(name))}: ${why}`) : found;
  });
  const wired = wiring(settings.json, local, scope);
  if (mode === 'upgrade' && wired === 'no' && files.every(({ state }) => state === 'missing')) refuse('only the config is left here: run install <minutes>');
  for (const { script, want, lines, state, stamped } of files) {
    const path = at(`hooks/${script}`);
    if (state === 'missing') write('copy', path, want);
    if (state === 'stale') write('replace', path, want, `${lines} lines differ`);
    if (stamped) write('stamp', path, stamped, 'only its version line');
    if (state === 'edited') kept.push(`${show(path)} (edited here, ${lines} lines differ): to take the shipped file delete it and run upgrade`);
  }
  if (wired === 'no' || wired === 'legacy') {
    write('write', at(SETTINGS), jsonText(wire(settings.json, local, scope), settings.text), 'both hooks registered once');
  }
  if (mode === 'install' && !isDeepStrictEqual(config, next)) save(next); // last: a config alone means uninstalled
  return { steps, kept, lost: wired === 'local' ? [] : ignored(scope) };
}

// Setups somebody removed: `setup-status apply` leaves them alone. An install takes the line out again.
// latin1 keeps every byte of the other lines; a list that cannot be read throws and stays.
function noteRemoval(path, gone) {
  const old = existsSync(path) ? readFileSync(path, 'latin1') : '';
  const left = old.replace(/^[ \t]*agent-deadline-setup(?:[ \t].*)?(\r?\n|$)/gm, '');
  const next = gone ? `${left}${left && !left.endsWith('\n') ? '\n' : ''}agent-deadline-setup removed ${new Date().toISOString().slice(0, 10)}\n` : left;
  if (next === old) return;
  if (next) put(path, Buffer.from(next, 'latin1')); else rmSync(path);
}

function change(mode, scope, minutes, apply) {
  const { steps, kept, lost = [] } = plan(mode, scope, minutes);
  if (apply && steps.length) {
    // First of all: a removal that stops half way is meant all the same. The config left by `uninstall` says enough.
    if (!scope.profile && (['install', 'purge'].includes(mode) || !existsSync(join(scope.dir, CONFIG)))) {
      try { noteRemoval(join(scope.dir, 'setup-skip.txt'), mode !== 'install'); } catch (error) { console.log(`WARN .claude/setup-skip.txt: ${error.message}; its line for agent-deadline-setup is not changed, edit it by hand`); }
    }
    let done = 0;
    for (const { line, run } of steps) {
      try { run(); } catch (error) { throw Object.assign(error, { partly: `${done} of ${steps.length} steps done, run status` }); }
      console.log(`DID ${line}`);
      done += 1;
    }
    if (['uninstall', 'purge'].includes(mode)) try { rmdirSync(join(scope.dir, 'hooks')); } catch { /* not empty */ }
  } else steps.forEach(({ line }) => console.log(`WILL ${line}`));
  kept.forEach((line) => console.log(`KEEP ${line}`));
  if (!steps.length) console.log('nothing to change');
  warn(lost);
}

// ── status ──
// Files a clone will miss although it gets the registration in settings.json.
function ignored({ root, profile }) {
  const names = [SETTINGS, CONFIG, ...HOOKS.map(({ script }) => `hooks/${script}`)].map((name) => `.claude/${name}`);
  const git = profile ? {} : spawnSync('git', ['-C', root, 'check-ignore', ...names], { encoding: 'utf8' });
  const found = git.status === 0 ? git.stdout.split('\n').filter(Boolean) : [];
  return found.includes(names[0]) ? [] : found;
}
function warn(names) {
  if (names.length) console.log(`WARN git ignores ${names.join(', ')} but not .claude/settings.json: clones get the hook without it. Fix: git add -f ${names.join(' ')}`);
}

// Prints one line per scope and returns the next step; null = a profile without any install.
function status(scope) {
  const { dir, profile, show } = scope, look = (name) => { try { return readObject(join(dir, name)).json; } catch { return undefined; } };
  const settings = look(SETTINGS), local = look(LOCAL), config = look(CONFIG);
  const [bad, why] = [[SETTINGS, settings], [LOCAL, local]].map(([name, json]) => [name, json === undefined ? 'it is not a JSON object' : malformed(json)]).find(([, text]) => text) ?? [];
  const found = HOOKS.map(({ script }) => hookFile(dir, script)), files = found.map(({ state }) => state);
  const hooks = ['missing', 'stale', 'edited', 'current'].find((state) => files.includes(state));
  const wired = bad ? 'invalid' : wiring(settings, local, scope), lost = wired === 'local' ? [] : ignored(scope);
  const nothing = config === null && files.every((state) => state === 'missing') && ['no', 'invalid'].includes(wired);
  if (profile && nothing) return null;
  const minutes = config && (config.defaultMinutes > 0 ? config.defaultMinutes : 20);
  const state = config === undefined ? 'invalid' : !config ? 'missing' : lost.includes(`.claude/${CONFIG}`) ? 'git-ignored' : 'ok';
  console.log(`scope=${profile ? 'profile' : 'project'} hooks=${hooks} wired=${wired} config=${state} enabled=${config ? config.enabled === true : '-'} minutes=${minutes ?? '-'}`);
  const above = nothing && installedAbove(scope.root);
  if (above) console.log(`ABOVE=${above}`);
  warn(lost);
  if (profile) return `/${ID} uninstall, and say "machine-wide" (an old machine-wide install, it still works)`;
  if (wired === 'invalid') return `fix ${show(join(dir, bad))}: ${why}`;
  if (state === 'invalid') return `fix or delete ${show(join(dir, CONFIG))}: it is not a JSON object`;
  if (!config || (hooks === 'missing' && wired === 'no')) return `/${ID} install ${minutes ?? '<minutes>'}`;
  if (['missing', 'stale'].includes(hooks) || ['no', 'legacy'].includes(wired) || found.some(({ stamped }) => stamped)) return `/${ID} upgrade`;
  return config.enabled === true ? 'nothing to do' : `/${ID} enable`;
}

function main() {
  const usage = (message) => { console.log(`ERROR ${message}\n${USAGE}`); return 2; };
  const text = { type: 'string' }, flag = { type: 'boolean' };
  let args;
  try { args = parseArgs({ allowPositionals: true, options: { root: text, minutes: text, profile: flag, apply: flag } }); } catch (error) { return usage(error.message); }
  const { values: { root: given, minutes, profile, apply }, positionals: [mode, ...more] } = args;
  if (!MODES.includes(mode) || more.length) return usage(`one mode expected, got "${args.positionals.join(' ')}"`);
  if (!given) return usage('--root <dir> is missing');
  if (mode === 'install' ? !/^[1-9]\d*$/.test(minutes ?? '') || Number(minutes) > 600 : minutes !== undefined) return usage('install needs --minutes 1-600, no other mode takes it');

  try {
    const home = resolve(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')), root = resolve(given);
    const machine = { profile: true, dir: home, show: (path) => path };
    const project = { root, dir: join(root, '.claude'), show: (path) => (path.startsWith(root) ? relative(root, path) : path) };
    if (profile && !['status', 'uninstall', 'purge'].includes(mode)) refuse('a machine-wide limit is no longer offered: install it in each project');
    if (!profile) {
      if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) refuse(`${root} is not a folder`);
      if (isProfileParent(root)) refuse(`${project.dir} is a Claude Code profile, not a project; --profile removes an old machine-wide install`);
    }
    console.log(profile ? `profile=${home}` : `project=${root}`);
    if (mode !== 'status') {
      change(mode, profile ? machine : project, Number(minutes), apply);
      return 0;
    }
    const next = profile ? null : status(project), old = status(machine);
    if (next) console.log(`next: ${next}`);
    if (old) console.log(`next, machine-wide: ${old}`);
    if (profile && !old) console.log('nothing installed there');
    return 0;
  } catch (error) {
    console.log(`FAIL ${error.message}. ${error.partly ?? 'Nothing written'}`);
    return 1;
  }
}
process.exitCode = main();
