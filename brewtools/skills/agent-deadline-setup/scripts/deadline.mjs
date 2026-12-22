#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// deadline.mjs <status|install|upgrade|enable|disable|uninstall|purge> [--root <dir>] [--minutes N] [--profile] [--apply]
// Without --apply a mode only prints its plan. rc 0 done, 1 refused or failed, 2 usage.
import { spawnSync } from 'node:child_process';
import { accessSync, chmodSync, constants, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';

const MODES = ['status', 'install', 'upgrade', 'enable', 'disable', 'uninstall', 'purge'];
const USAGE = `usage: deadline.mjs <${MODES.join('|')}> [--root <dir>] [--minutes 1-600] [--profile] [--apply]`;
const ID = 'brewtools:agent-deadline-setup';
const SETTINGS = 'settings.json', CONFIG = 'agent-deadline.json';
// `.*`: the guard must see `SubagentHandback` to let it pass. Timeouts are seconds; without one it is 600.
// No `onFailure`: a lost script must not block every tool call.
const HOOKS = [
  { script: 'agent-deadline-guard.mjs', event: 'PreToolUse', matcher: '.*', timeout: 5 },
  { script: 'agent-deadline-cleanup.mjs', event: 'SubagentStop', matcher: undefined, timeout: 3 },
];
const DAY_MS = 24 * 60 * 60 * 1000;

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
const real = (path) => { try { return realpathSync(path); } catch { return path; } };
const refuse = (message) => { throw new Error(message); };
const asset = (script) => readFileSync(fileURLToPath(new URL(`../assets/${script}`, import.meta.url)), 'utf8');
const stampOf = (text) => /content_version=(\d+\.\d+\.\d+)/.exec(text)?.[1] ?? '';

// Both copied from hooks-env.md, "Canonical project-root resolution".
function isProfileParent(dir) {
  const real = (p) => { try { return realpathSync(p); } catch { return ''; } };
  const p = real(dir), home = process.env.HOME, cfg = process.env.CLAUDE_CONFIG_DIR;
  return Boolean(p) && ((Boolean(home) && real(home) === p) || (Boolean(cfg) && real(cfg) === join(p, '.claude')));
}
function projectRoot(cwd) {
  const env = process.env.CLAUDE_PROJECT_DIR;
  if (env && existsSync(env)) return resolve(env);
  const start = resolve(cwd || process.cwd());
  let claude = '';
  for (let dir = start; ; dir = dirname(dir)) {
    const git = existsSync(join(dir, '.git'));
    if ((git || (!claude && existsSync(join(dir, '.claude')))) && !isProfileParent(dir)) {
      if (git) return dir;
      claude = dir;
    }
    if (dirname(dir) === dir) return claude || start;
  }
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
  if (readFileSync(target, 'utf8') !== text) refuse(`${path} does not hold what was written`);
}

// The `mkdir` lock every setup skill takes around settings.json; one older than 30 s is a dead installer's.
function lock(path) {
  const held = `${path}.lock`;
  mkdirSync(dirname(path), { recursive: true });
  for (let i = 0; i < 50; i++) {
    try { mkdirSync(held); return () => rmSync(held, { recursive: true, force: true }); } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try { if (Date.now() - statSync(held).mtimeMs > 30000) rmdirSync(held); } catch { /* just released */ }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
  return refuse(`${held} is held by another installer`);
}

// ── settings.json ──
const words = (handler) => [handler?.command, handler?.args].flat().filter((word) => typeof word === 'string');
const runs = (handler, script) => words(handler).some((word) => (word.match(/[\w-]+\.mjs/g) ?? []).includes(script));
const isOurs = (handler) => HOOKS.some(({ script }) => runs(handler, script));

// First word is not node: the project's own launcher starts the script. Kept as it is, never doubled.
function isWrapped(handler) {
  if (typeof handler.command !== 'string') return false;
  const [, a, b, c] = /^\s*(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(handler.command) ?? [];
  return !/^node(\.exe)?$/i.test((a ?? b ?? c ?? '').split(/[\\/]/).pop());
}

const flat = (hooks) => Object.entries(hooks ?? {}).flatMap(([event, groups]) => [groups].flat()
  .flatMap((group) => [group?.hooks ?? []].flat().map((handler) => ({ event, matcher: group.matcher, handler }))));
const entryOf = ({ script, timeout }, { profile, dir }) => ({
  type: 'command', command: 'node', args: [profile ? join(dir, 'hooks', script) : `\${CLAUDE_PROJECT_DIR}/.claude/hooks/${script}`], timeout,
});

function wiring(json, scope) {
  const states = HOOKS.map((hook) => {
    const mine = flat(json?.hooks).filter(({ handler }) => runs(handler, hook.script));
    if (!mine.length) return 'no';
    if (mine.every(({ handler }) => isWrapped(handler))) return 'custom';
    return isDeepStrictEqual(mine, [{ event: hook.event, matcher: hook.matcher, handler: entryOf(hook, scope) }]) ? 'yes' : 'legacy';
  });
  return ['legacy', 'no', 'custom', 'yes'].find((state) => states.includes(state));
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

function wire(json, scope) {
  const hooks = strip(json?.hooks ?? {}, (handler) => isOurs(handler) && !isWrapped(handler));
  for (const hook of HOOKS) {
    if (flat(hooks).some(({ handler }) => runs(handler, hook.script))) continue;
    const { event, matcher } = hook;
    hooks[event] = [...(hooks[event] ?? []), { ...(matcher && { matcher }), hooks: [entryOf(hook, scope)] }];
  }
  return { ...json, hooks };
}

// ── hook files, config, state ──
// Stamps and the license header are no content: installs up to 6.16 lack the header.
const bodyOf = (text) => text.split(/\r?\n/).filter((line) => line.trim() && !/^\/\/ (brewcode-meta:|SPDX-License-Identifier:|Copyright \(c\))/.test(line));

function hookFile(dir, script) {
  const have = read(join(dir, 'hooks', script)), want = asset(script);
  if (have === null) return { script, want, state: 'missing' };
  const [old, next] = [have, want].map(bodyOf);
  const lines = old.filter((line) => !next.includes(line)).length + next.filter((line) => !old.includes(line)).length;
  if (isDeepStrictEqual(old, next)) return { script, want, state: 'current' };
  // Same or newer stamp but another text = the project changed it.
  const newer = stampOf(have).localeCompare(stampOf(want), 'en', { numeric: true }) >= 0;
  return { script, want, lines, state: newer ? 'edited' : 'stale' };
}

function stamped(config) {
  const { version, content_version, generated_by, last_updated, doc_type, ...keys } = config;
  const plugin = JSON.parse(readFileSync(fileURLToPath(new URL('../../../.claude-plugin/plugin.json', import.meta.url)), 'utf8'));
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return { ...keys, version: plugin.version, content_version: stampOf(asset(HOOKS[0].script)), generated_by: ID, last_updated: today };
}
const sameConfig = (a, b) => isDeepStrictEqual({ ...a, version: 0, last_updated: 0 }, { ...b, version: 0, last_updated: 0 });

// State files that name this config, plus any left untouched for a day (the hooks' own prune age).
function stateFiles(config) {
  const root = join(tmpdir(), 'brewtools-agent-deadline'), name = join(real(dirname(config)), CONFIG);
  const ownFolder = (path) => { const stat = lstatSync(path); return stat.isDirectory() && stat.uid === (process.getuid?.() ?? stat.uid); };
  const names = (path) => { try { return JSON.parse(readFileSync(path, 'utf8'))?.config === name; } catch { return false; } };
  const mine = (path) => { const stat = lstatSync(path); return stat.isFile() && (names(path) || Date.now() - stat.mtimeMs > DAY_MS); };
  const inside = (dir) => readdirSync(dir).map((entry) => join(dir, entry));
  try {
    return { root, files: ownFolder(root) ? inside(root).filter(ownFolder).flatMap(inside).filter(mine) : [] };
  } catch { return { root, files: [] }; }
}

// ── plan: every check happens here, so a refusal leaves the project as it was ──
function plan(mode, scope, minutes) {
  const { dir, show } = scope, at = (name) => join(dir, name), steps = [], kept = [];
  const step = (verb, path, run, note = '') => steps.push({ path, run, line: `${verb} ${show(path)}${note && ` (${note})`}` });
  const write = (verb, path, text, note) => step(verb, path, () => put(path, text), note);
  const remove = (path) => { if (existsSync(path)) step('delete', path, () => rmSync(path)); };

  if (mode === 'uninstall' || mode === 'purge') {
    const { text, json } = readObject(at(SETTINGS));
    const count = flat(json?.hooks).filter(({ handler }) => isOurs(handler)).length;
    if (count) {
      const { hooks, ...rest } = json, left = strip(hooks, isOurs);
      const next = Object.keys(left).length ? { ...json, hooks: left } : rest;
      if (Object.keys(next).length) write('strip', at(SETTINGS), jsonText(next, text), `${count} hook entries`);
      else remove(at(SETTINGS));
    }
    HOOKS.forEach(({ script }) => remove(at(`hooks/${script}`)));
    if (mode === 'purge') remove(at(CONFIG));
    const { root, files } = stateFiles(at(CONFIG));
    if (files.length) {
      step('delete', root, () => {
        files.forEach((file) => rmSync(file, { force: true }));
        [...new Set(files.map(dirname)), root].forEach((folder) => { try { rmdirSync(folder); } catch { /* others use it */ } });
      }, `${files.length} state files`);
    }
    return { steps, kept };
  }

  const { text, json: config } = readObject(at(CONFIG));
  if (!config && mode !== 'install') refuse(`there is no ${show(at(CONFIG))}: run install <minutes>`);
  const save = (next) => write('write', at(CONFIG), jsonText(next, text));
  if (mode === 'enable' || mode === 'disable') {
    const enabled = mode === 'enable';
    if ((config.enabled === true) !== enabled) save(stamped({ ...config, enabled }));
    return { steps, kept };
  }
  const fresh = { enabled: true, defaultMinutes: minutes, byAgentType: {} };
  const next = stamped(mode === 'upgrade' ? config : { ...fresh, ...config, defaultMinutes: minutes });
  if (!config || !sameConfig(config, next)) save(next);

  const settings = readObject(at(SETTINGS)), wired = wiring(settings.json, scope);
  const files = HOOKS.map(({ script }) => hookFile(dir, script));
  if (mode === 'upgrade' && wired === 'no' && files.every(({ state }) => state === 'missing')) refuse('only the config is left here: run install <minutes>');
  for (const { script, want, lines, state } of files) {
    const path = at(`hooks/${script}`);
    if (state === 'missing') write('copy', path, want);
    if (state === 'stale') write('replace', path, want, `${lines} lines differ`);
    if (state === 'edited') kept.push(`${show(path)} (edited here, ${lines} lines differ): to take the shipped file delete it and run upgrade`);
  }
  if (wired === 'no' || wired === 'legacy') {
    write('write', at(SETTINGS), jsonText(wire(settings.json, scope), settings.text), 'both hooks registered once');
  }
  return { steps, kept };
}

// The nearest existing path must be writable, for every step, before the first one runs.
function checkWritable({ path }) {
  for (let at of [path, dirname(path)]) {
    while (!existsSync(at)) at = dirname(at);
    accessSync(at, constants.W_OK);
  }
}

function change(mode, scope, minutes, apply) {
  let { steps, kept } = plan(mode, scope, minutes);
  if (apply && steps.length) {
    const unlock = lock(join(scope.dir, SETTINGS));
    let done = 0;
    try {
      ({ steps, kept } = plan(mode, scope, minutes)); // another installer may have written meanwhile
      steps.forEach(checkWritable);
      for (const { line, run } of steps) {
        try { run(); } catch (error) { throw Object.assign(error, { partly: `${done} of ${steps.length} steps done, run status` }); }
        console.log(`DID ${line}`);
        done += 1;
      }
    } finally { unlock(); }
    const emptied = { uninstall: ['hooks'], purge: scope.profile ? ['hooks'] : ['hooks', '.'] }[mode] ?? [];
    emptied.forEach((name) => { try { rmdirSync(join(scope.dir, name)); } catch { /* not empty */ } });
  } else steps.forEach(({ line }) => console.log(`WILL ${line}`));
  kept.forEach((line) => console.log(`KEEP ${line}`));
  if (!steps.length) console.log('nothing to change');
  if (mode === 'install' || mode === 'upgrade') warn(ignored(scope));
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
  const settings = look(SETTINGS), config = look(CONFIG), lost = ignored(scope);
  const files = HOOKS.map(({ script }) => hookFile(dir, script).state);
  const hooks = ['missing', 'stale', 'edited', 'current'].find((state) => files.includes(state));
  const wired = settings === undefined ? 'invalid' : wiring(settings, scope);
  if (profile && config === null && files.every((state) => state === 'missing') && ['no', 'invalid'].includes(wired)) return null;
  const minutes = config && (config.defaultMinutes > 0 ? config.defaultMinutes : 20);
  const state = config === undefined ? 'invalid' : !config ? 'missing' : lost.includes(`.claude/${CONFIG}`) ? 'git-ignored' : 'ok';
  console.log(`scope=${profile ? 'profile' : 'project'} hooks=${hooks} wired=${wired} config=${state} enabled=${config ? config.enabled === true : '-'} minutes=${minutes ?? '-'}`);
  warn(lost);
  if (profile) return `/${ID} uninstall, and say "machine-wide" (an old machine-wide install, it still works)`;
  if (wired === 'invalid') return `fix ${show(join(dir, SETTINGS))}: it is not a JSON object`;
  if (state === 'invalid') return `fix or delete ${show(join(dir, CONFIG))}: it is not a JSON object`;
  if (!config || (hooks === 'missing' && wired === 'no')) return `/${ID} install ${minutes ?? '<minutes>'}`;
  if (['missing', 'stale'].includes(hooks) || ['no', 'legacy'].includes(wired)) return `/${ID} upgrade`;
  return config.enabled === true ? 'nothing to do' : `/${ID} enable`;
}

function main() {
  const usage = (message) => { console.log(`ERROR ${message}\n${USAGE}`); return 2; };
  const text = { type: 'string' }, flag = { type: 'boolean' };
  let args;
  try { args = parseArgs({ allowPositionals: true, options: { root: text, minutes: text, profile: flag, apply: flag } }); } catch (error) { return usage(error.message); }
  const { values: { root: given, minutes, profile, apply }, positionals: [mode, ...more] } = args;
  if (!MODES.includes(mode) || more.length) return usage(`one mode expected, got "${args.positionals.join(' ')}"`);
  if (mode === 'install' ? !/^[1-9]\d*$/.test(minutes ?? '') || Number(minutes) > 600 : minutes !== undefined) return usage('install needs --minutes 1-600, no other mode takes it');

  try {
    const home = resolve(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')), root = given ? resolve(given) : projectRoot();
    const machine = { profile: true, dir: home, show: (path) => path };
    const project = { root, dir: join(root, '.claude'), show: (path) => (path.startsWith(root) ? relative(root, path) : path) };
    if (profile && !['status', 'uninstall', 'purge'].includes(mode)) refuse('a machine-wide limit is no longer offered: install it in each project');
    if (!profile) {
      if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) refuse(`${root} is not a folder`);
      if (isProfileParent(root)) refuse(`${project.dir} is a Claude Code profile, not a project; --profile removes an old machine-wide install`);
      if (!given && mode !== 'status' && !['.git', '.claude'].some((name) => existsSync(join(root, name)))) refuse(`no project found above ${root}: pass --root <dir>`);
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
