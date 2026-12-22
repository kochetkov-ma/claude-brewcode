#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// semble.mjs <status|install|upgrade|enable|disable|uninstall> [--dry-run]
// rc 0 done, 1 failed, 2 usage, 3 uvx missing and nothing written.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, chmodSync, constants, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { foldersAbove, noteSkip } from '../../teams-setup/scripts/team.mjs';

const PIN = '0.9.2';
const PYTHON = '>=3.10,<3.15';
const SPEC = `semble[mcp]==${PIN}`;
const SERVER = 'semble_code';
const TOOLS = [`mcp__${SERVER}__search`, `mcp__${SERVER}__find_related`];
const COVERS = ['*', 'mcp__*', `mcp__${SERVER}`, `mcp__${SERVER}__*`];
const ENTRY = { type: 'stdio', command: 'uvx', args: ['--python', PYTHON, '--from', SPEC, 'semble', '--content', 'code', 'docs', 'config'], alwaysLoad: true };
const MODES = ['status', 'install', 'upgrade', 'enable', 'disable', 'uninstall'];
const ON = 'enabledMcpjsonServers', OFF = 'disabledMcpjsonServers';
const MCP = '.mcp.json', SETTINGS = '.claude/settings.json', LOCAL = '.claude/settings.local.json', STATE = '.claude/semble';
const RULE = '.claude/rules/semble-first.md', PARKED = `${RULE}.disabled`, IGNORE = '.sembleignore';
const [RULE_TEMPLATE, IGNORE_TEMPLATE] = ['semble-first.md', 'sembleignore'].map((name) => fileURLToPath(new URL(`../assets/${name}.template`, import.meta.url)));
const DEADLINE = Date.now() + 540_000, EPOCH = Math.floor(Date.now() / 1000), MCP_COPY = `${MCP}.bak.${EPOCH}`;

// First 16 digits of the sha256 of every rule (7), ignore file (3) and CLAUDE.md block (3) up to 7.0.1. A template edit appends the outgoing one.
const PRIOR = `6774b885f0ec1662 2601375fc01a30f5
d218b55b788739d7 4be1e6db21e5c592
93b6576b3a8686e0 03d83530bcc4e7d8
c82e8a101d35964f 3fe888246c92ccc3
ad2e6156288f4a42 210232923e09328e
4f64162374cf259d 77f974a2910ebee8
9ab1c375e6570f65`;
// The same of every hook text of 4.5.0-6.16.1, see `hookBody`.
const OLD_HOOKS = `cc6b7e2f6bbe758b 215cf040234d2272 22f18095171a9875 7f21bf691d16f997 66c2a6c224ec3759 e831660c16199b05
4a61630b974da4ff 7501aa35ab40759c deecb08e87816c51 a74a19f761cc2980 0f7a8546c0bd01cd 56b1e0ea7d11ae59
b8685918e82698f2 6030b294c8718914 ba558cf2ef0b26ee fce1d15efa0cce59 e2a74eedfc21edb0 28b40126653808e1
d692c9b04b87df2b 776b3c5d839e435b 319791f767cda1ee e15aa171a9609db9 d0aa0e8d2f2e30f6 6d25ffc75524e647
85558d8e8cc21c84 8660d992c24a85d1 277ceb75d4aa956e 3b1870535f950b13`;
const OLD_STATE = /^(state\.json|telemetry|usage-|reminder\.json|\.(reminder-ts|prefetch-ts|deny-|dir-probe))/;
const OLD_HOOK = /(?<![\w-])semble-(session|stats|subagent|explore|reminder|prefetch)\.mjs/;
const OLD_IGNORES = /^(# brewcode:semble|\.claude\/semble\/(\.reminder-ts|\.prefetch-ts|reminder\.json)?)(\n|$)/gm;
const OLD_BLOCK = /\n?(?:\n|^)<!-- BEGIN brewcode:semble -->\n([^]*?)\n<!-- END brewcode:semble -->(?=(\n(?!\n|$))|\n|$)/;

const sha = (text) => createHash('sha256').update(text).digest('hex');
const readText = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
const readLoose = (path) => { try { return JSON.parse(readFileSync(path, 'utf8').trim()) ?? {}; } catch { return {}; } };
const BOARD_AGENT = /^generated_by:[ \t]*["']?brewtools:task-board-setup\b/m;
const lastLine = (text) => text?.trim().split('\n').pop();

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

// The nearest folder above, up to the Git top, that has the server or the rule.
const installedAbove = (root) => foldersAbove(root).find((dir) => [RULE, PARKED].some((name) => existsSync(join(dir, name))) || readLoose(join(dir, MCP)).mcpServers?.[SERVER]);

function writeText(path, text) {
  const real = existsSync(path) ? realpathSync(path) : path, temp = `${real}.${process.pid}.tmp`;
  mkdirSync(dirname(real), { recursive: true });
  if (existsSync(real)) accessSync(real, constants.W_OK);
  writeFileSync(temp, text);
  if (existsSync(real)) chmodSync(temp, statSync(real).mode);
  renameSync(temp, real);
}

const inProject = (name) => !name.startsWith('/');

// Deletes a file or folder, then the folders inside the project that this left empty.
function removePath(root, name) {
  rmSync(resolve(root, name), { recursive: true });
  try { for (let dir = dirname(name); inProject(dir) && dir !== '.'; dir = dirname(dir)) rmdirSync(join(root, dir)); } catch { /* not empty */ }
}

const isEmpty = (value) => typeof value === 'object' && value !== null && !Object.keys(value).length;
const jsonText = (json, before) => JSON.stringify(json, null, /\n([ \t]+)"/.exec(before)?.[1] ?? 2) + (!before || before.endsWith('\n') ? '\n' : '');

// Copy of a JSON value without the parts `ours` picks. A container goes too, but only if this emptied it.
function cutJson(value, ours, path = '') {
  if (typeof value !== 'object' || value === null) return value;
  const left = Object.entries(value).filter(([key, part]) => !ours(part, `${path}/${key}`))
    .map(([key, part]) => [key, cutJson(part, ours, `${path}/${key}`), isEmpty(part)]).filter(([, part, was]) => was || !isEmpty(part));
  return Array.isArray(value) ? left.map(([, part]) => part) : Object.fromEntries(left);
}

const pinOf = (entry) => (entry?.command === 'uvx' && Array.isArray(entry.args) ? entry.args.find((arg) => /^semble\[mcp\]==/.test(arg)) : undefined);
const newerPin = (arg) => (/^semble\[mcp\]==[\d.]+$/.test(arg) && arg.localeCompare(SPEC, 'en', { numeric: true }) < 0 ? SPEC : arg);
const lacking = (names) => (names.some((name) => COVERS.includes(name)) ? [] : TOOLS.filter((name) => !names.includes(name)));
const runsOldHook = (handler) => [handler?.command, handler?.args].flat().some((part) => OLD_HOOK.test(part));
const isOldHook = (part, path) => path.startsWith('/hooks/') && (runsOldHook(part) || (Array.isArray(part?.hooks) && part.hooks.length > 0 && part.hooks.every(runsOldHook)));
const isRejection = (part, path) => path.startsWith(`/${OFF}/`) && part === SERVER;
const isOurs = (part, path) => isOldHook(part, path) || isRejection(part, path) || (path.startsWith(`/${ON}/`) && part === SERVER)
  || (path === `/mcpServers/${SERVER}` && Boolean(pinOf(part))) || (path.startsWith('/permissions/allow/') && TOOLS.includes(part));

// Puts the server name into list `to` and takes it out of list `from`.
const moveName = (json, to, from) => ({ ...cutJson(json, (part, path) => path.startsWith(`/${from}/`) && part === SERVER), [to]: [...new Set([...(json[to] ?? []), SERVER])] });

const headEnd = (text) => (text.startsWith('---\n') ? text.indexOf('\n---\n', 3) : -1) + 1;
const ruleBody = (text) => text.slice(0, headEnd(text)).replace(/^(doc_type|version|content_version|generated_by|last_updated):.*\n/gm, '') + text.slice(headEnd(text));

// An edited rule gets the stamp values of the template, so that setup-status calls it modified, not stale.
const stampRule = (text, template) => [/^version:.*$/m, /^content_version:.*$/m]
  .reduce((head, key) => head.replace(key, key.exec(template)[0]), text.slice(0, headEnd(text))) + text.slice(headEnd(text));

// Stamps and the license header are no content: releases up to 6.15 lack some of them.
const hookBody = (text) => text.split(/\r?\n/).filter((line) => line.trim() && !/^\/\/ (brewcode-meta:|SPDX-License-Identifier:|Copyright \(c\))/.test(line)).join('\n');

// The ignore file without stamp and measured block, and the lines the user switched on inside that block.
function ignoreParts(text) {
  const lines = text.split('\n').filter((line) => !/^#\s*brewcode-meta:/.test(line));
  const [from, to] = ['', 'end '].map((word) => lines.indexOf(`# --- ${word}brewcode:semble measured candidates ---`));
  const block = from >= 0 && to > from ? lines.splice(from, to - from + 1) : [];
  return [`${lines.join('\n').trimEnd()}\n`, block.filter((line) => /^\s*[^#\s]/.test(line))];
}

// An agent file with the tool names added or taken out, and why it was left alone.
function editAgent(text, add) {
  const front = /^---\s*\n([^]*?\n)---\s*(\n|$)/.exec(text)?.[1];
  if (!front) return [text, /^---\s*\n/.test(text) && 'its frontmatter is not closed'];
  const [lists, denied] = ['tools', 'disallowedTools'].map((key) => front.match(new RegExp(`^${key}\\s*:[^\\n]*\\n(?:(?![A-Za-z_])[^\\n]*\\n)*`, 'gm')) ?? []);
  const named = TOOLS.filter((name) => lists.join().includes(name));
  if (denied.join().includes('semble')) return [text, 'disallowedTools names semble'];
  if (!lists.length || (add ? named.length === TOOLS.length : !named.length)) return [text];
  const [, head, dash, body, tail] = [
    /^(tools\s*:\s*(\n\s*-\s+))([^"']+?)(\s*)$/, /^(tools\s*:[ \t]*\[())([^"'\]\n]+)(\](?:\s+#.*)?\s*)$/, /^(tools\s*:[ \t]*())((?!null\b)[^\s"'[{|>&!%@`~#,][^"'\n]*?)((?:\s+#.*)?\s*)$/,
  ].map((form) => form.exec(lists[0])).find(Boolean) ?? [];
  const names = body?.split(dash || ',') ?? [''], bare = names.map((name) => name.trim());
  if (lists.length > 1 || bare.some((name) => !name || name.includes('\n'))) return [text, 'its tools list has an unusual form, edit it by hand'];
  const next = add ? [...names, ...lacking(bare).map((name) => (dash ? name : ` ${name}`))] : names.filter((_, i) => !TOOLS.includes(bare[i]));
  const from = text.indexOf(`\n${lists[0]}`) + 1;
  return next.length ? [text.slice(0, from) + head + next.join(dash || ',').trimStart() + tail + text.slice(from + lists[0].length)] : [text, 'its tools list has only the semble tools'];
}

const hasUvx = (env) => (env.PATH ?? '').split(delimiter).some((dir) => { try { accessSync(join(dir, 'uvx'), constants.X_OK); return true; } catch { return false; } });

// semble's own cache root, and the one that releases up to 6.16.1 used.
function cacheRoots(env) {
  const base = process.platform === 'darwin' ? join(env.HOME, 'Library/Caches') : env.XDG_CACHE_HOME || join(env.HOME, '.cache');
  return [env.SEMBLE_CACHE_LOCATION || join(base, 'semble'), join(base, 'semble-code')];
}

// Are the Python packages on this machine?
const hasPackages = ({ command, args, env }, cwd) => spawnSync(command, ['--offline', ...args.slice(0, args.indexOf('semble') + 1), '--version'], { cwd, env: { ...process.env, ...env }, timeout: 20_000, stdio: 'ignore' }).status === 0;

// Starts the registered command as Claude Code does and runs one real search.
function proveServer({ command, args, env }, cwd) {
  return new Promise((done) => {
    const started = Date.now(), child = spawn(command, args ?? [], { cwd, env: { ...process.env, ...env } });
    let errors = '', readyMs = 0;
    const finish = (error) => { clearTimeout(timer); child.stdin.end(); child.kill(); done({ readyMs, error }); };
    const timer = setTimeout(finish, Math.max(1, DEADLINE - started), 'no answer in time');
    const send = (id, method, params) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    child.stdin.on('error', () => { /* `close` reports it */ });
    child.on('error', (error) => finish(error.message));
    child.on('close', (rc) => finish(lastLine(errors) || `stopped with rc ${rc}`));
    child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-2000); });
    createInterface({ input: child.stdout }).on('line', (line) => {
      let message;
      try { message = JSON.parse(line); } catch { /* a log line */ }
      const { id, result, error } = message ?? {};
      if (id === 1) {
        readyMs = Date.now() - started;
        send(undefined, 'notifications/initialized');
        send(2, 'tools/call', { name: 'search', arguments: { query: 'main entry point', repo: cwd, top_k: 1 } });
      } else if (id === 2) finish(error?.message ?? (result?.isError ? result.content?.[0]?.text || 'the search failed' : ''));
    });
    send(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'semble-setup', version: '1' } });
  });
}

// What one mode does; only reads. `actions` = printed line and function, `kept` and `todo` = lines for the user.
function changes(root, env, mode) {
  const at = (name) => resolve(root, name), read = (name) => readText(at(name));
  const list = (dir) => (lstatSync(at(dir), { throwIfNoEntry: false })?.isDirectory() ? readdirSync(at(dir), { withFileTypes: true }) : []);
  const walk = (dir) => list(dir).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : e.isFile() && e.name.endsWith('.md') ? [`${dir}/${e.name}`] : []));
  const [mcp, settings, local] = [MCP, SETTINGS, LOCAL].map((name) => {
    try { return JSON.parse(read(name)?.trim() || '{}') ?? {}; } catch (error) { throw new Error(`${name}: ${error.message}`); }
  });
  const entry = mcp.mcpServers?.[SERVER], own = entry && !pinOf(entry), add = mode === 'install', gone = mode === 'uninstall';
  const actions = [], kept = [], todo = [], found = { actions, kept, todo, entry, own, settings, local };
  const isLink = (name) => Boolean(lstatSync(at(name), { throwIfNoEntry: false })?.isSymbolicLink());
  const unix = (text) => text?.replaceAll('\r\n', '\n');

  const drop = (name, what) => actions.push({ name, say: `delete ${name} (${what})`, run: () => removePath(root, name) });
  const move = (name, to) => actions.push({ name, say: `rename ${name} to ${to.replace(/\d{10}$/, '<epoch>')}`, run: () => renameSync(at(name), at(to)) });
  // A file in which only the `version` stamp or the line ends would change stays as it is.
  const put = (name, next, what) => {
    const before = read(name), [a, b] = [before, next].map((text) => unix(text)?.replace(/\bversion[=:] ?\S+/, ''));
    if (a !== b && before !== null && next !== null && !readFileSync(at(name)).equals(Buffer.from(before))) kept.push(`${name}: is not UTF-8, edit it by hand`);
    else if (a !== b && next === null) drop(name, what);
    else if (a !== b) actions.push({ name, say: `${before === null ? 'add' : gone ? 'clean' : 'update'} ${name} (${what})`, run: () => writeText(at(name), next) });
  };
  const putJson = (name, json, next, what = `${SERVER} in ${Object.keys({ ...json, ...next }).filter((key) => !isDeepStrictEqual(json[key], next[key])).join(', ')}`) => {
    const [a, b] = [json, next].map((value) => cutJson(value, (part, path) => isEmpty(part) || isOurs(part, path)));
    if (!isDeepStrictEqual(a, b)) throw new Error(`${name}: this would change lines that are not ours`);
    if (!isDeepStrictEqual(json, next)) put(name, isEmpty(next) && !isLink(name) ? null : jsonText(next, read(name)), what);
  };

  // Leftovers of 4.5.0-6.16.1. `fix` = repair the files too; `enable` and `disable` do so only on an old layout.
  const named = list('.claude/hooks').map((e) => `.claude/hooks/${e.name}`).filter((name) => OLD_HOOK.exec(name)?.[0] === name.slice(14));
  const hooks = named.filter((name) => read(name).split('\n', 10).join().includes('brewcode:semble'));
  const state = list(STATE).filter((e) => OLD_STATE.test(e.name)).map((e) => `${STATE}/${e.name}`);
  // A hook file of the user with one of our names keeps its handler.
  const spare = (pick) => (part, path) => pick(part, path) && !(path.startsWith('/hooks/') && named.some((name) => !hooks.includes(name) && JSON.stringify(part).includes(name.slice(14))));
  const [memory, ignores] = ['CLAUDE.md', '.gitignore'].map((name) => read(name) ?? '');
  const block = memory.split(' brewcode:semble -->').length === 3 && OLD_BLOCK.exec(memory), plain = block && PRIOR.includes(sha(block[1]).slice(0, 16));
  const fix = add || gone || mode === 'upgrade' || !entry || hooks.length > 0 || plain || state.length > 0 || OLD_HOOK.test(JSON.stringify([settings.hooks, local.hooks]));
  const wasOff = Boolean(settings[OFF]?.includes(SERVER)) || (!entry && readLoose(at(`${STATE}/state.json`)).enabled === false);
  const off = mode === 'disable' || (mode === 'upgrade' && wasOff);
  Object.assign(found, { off, wasOff });

  const cut = (json) => (fix ? cutJson(json, spare(gone && !own ? isOurs : isOldHook)) : json);
  let next = cut(settings);
  if (!gone) {
    next = off ? moveName(next, OFF, ON) : moveName(next, ON, OFF);
    const allow = [next.permissions?.allow ?? []].flat(), missing = lacking(allow);
    if (missing.length && add) next = { ...next, permissions: { ...next.permissions, allow: [...allow, ...missing] } };
    else if (missing.length && fix) todo.push(`${SETTINGS} does not allow the search tools, run install to add them`);
  }
  putJson(SETTINGS, settings, next);
  next = cut(local);
  putJson(LOCAL, local, add || mode === 'enable' ? cutJson(next, isRejection) : next);
  if (own) kept.push(`${MCP}: ${SERVER} is the project's own server${gone ? ', so its approval, permissions and agent tools stay' : ''}`);
  else if (gone) {
    // Like an edited rule: what the user changed in the entry is kept beside it.
    if (entry && !isDeepStrictEqual({ ...entry, args: entry.args.map(newerPin) }, ENTRY)) {
      actions.push({ name: MCP_COPY, say: `add ${MCP}.bak.<epoch> (your edited server entry)`, run: () => writeFileSync(at(MCP_COPY), jsonText({ mcpServers: { [SERVER]: entry } }), { mode: statSync(at(MCP)).mode & 0o777 }) });
    }
    putJson(MCP, mcp, cutJson(mcp, isOurs), `server ${SERVER}`);
  }
  else if (fix) {
    const server = entry ? { ...entry, args: entry.args.map(newerPin) } : ENTRY;
    putJson(MCP, mcp, { ...mcp, mcpServers: { ...mcp.mcpServers, [SERVER]: server } }, `server ${SERVER} with semble ${PIN}, shared with everyone who uses this repository`);
  }

  const [ruleTemplate, ignoreTemplate] = [RULE_TEMPLATE, IGNORE_TEMPLATE].map(readText);
  const isClean = (body, template) => body === template || PRIOR.includes(sha(body).slice(0, 16));
  const from = read(RULE) === null ? PARKED : RULE, to = off ? PARKED : mode === 'upgrade' ? from : RULE;
  for (const name of gone ? [RULE, PARKED] : [from]) {
    const text = read(name), clean = text !== null && isClean(ruleBody(unix(text)), ruleBody(ruleTemplate));
    if (text === null) {
      if (add) put(RULE, ruleTemplate, 'search rule');
      else if (fix && !gone) todo.push(`${RULE} is missing, run install to add it`);
    } else if (gone) {
      if (clean) drop(name, 'search rule');
      else move(name, `${name}.bak.${EPOCH}`);
    } else if (to !== from && ![null, text].includes(read(to))) kept.push(`${to}: differs from ${from}, which stays active; delete one of them, compare: diff ${from} ${to}`);
    else {
      if (fix && !clean) kept.push(`${to}: edited, compare: diff ${to} ${RULE_TEMPLATE}`);
      if (fix) put(from, clean ? ruleTemplate : stampRule(text, ruleTemplate), clean ? 'search rule' : 'search rule, your edits stay');
      if (to !== from) move(from, to);
    }
  }
  if (!fix) return found;

  if (read(IGNORE) !== null) {
    const [body, active] = ignoreParts(unix(read(IGNORE)));
    if (!isClean(body, ignoreParts(ignoreTemplate)[0]) || (gone && active.length)) kept.push(`${IGNORE}: edited, compare: diff ${IGNORE} ${IGNORE_TEMPLATE}`);
    else put(IGNORE, gone ? null : [ignoreTemplate, ...active.map((line) => `${line}\n`)].join(''), 'files that search skips');
  } else if (add) put(IGNORE, ignoreTemplate, 'files that search skips');
  else if (!gone) todo.push(`${IGNORE} is missing, run install to add it`);

  for (const name of hooks) {
    if (OLD_HOOKS.includes(sha(hookBody(read(name))).slice(0, 16))) drop(name, 'old hook');
    else move(name, `${name}.bak.${EPOCH}`);
  }
  for (const name of state) drop(name, 'old state');
  if (!plain && memory.includes(' brewcode:semble -->')) kept.push('CLAUDE.md: the brewcode:semble block is edited or its markers are broken');
  if (plain) put('CLAUDE.md', memory.replace(OLD_BLOCK, (all, body, tight) => (tight ? '\n' : '')).replace(/^\n+/, '') || (isLink('CLAUDE.md') ? '' : null), 'old search block');
  if (ignores.search(OLD_IGNORES) >= 0) put('.gitignore', ignores.replace(OLD_IGNORES, '').replace(/\n*$/, '\n').trimStart() || null, 'old semble lines');

  const blind = [];
  if (isLink('.claude/agents')) kept.push('.claude/agents: a symlink, its agents were not changed');
  for (const name of gone && own ? [] : walk('.claude/agents')) {
    // The task board compares its own agent with its template: no tools there, and those an older install added go.
    const board = BOARD_AGENT.test(read(name)), [text, odd] = editAgent(read(name), !gone && !board);
    if (odd) kept.push(`${name}: ${odd}`);
    if (add || gone || board) put(name, text, board ? 'without semble tools, the task board owns this file' : 'semble tools');
    else if (text !== read(name)) blind.push(name);
  }
  if (blind.length) todo.push(`these agents have no semble tools, run install to add them: ${blind.join(', ')}`);

  // Search index of this project: the old one always goes, the current one only on uninstall.
  const [cache, oldCache] = cacheRoots(env);
  for (const parent of gone ? [cache, oldCache] : cache === oldCache ? [] : [oldCache]) {
    const dir = join(parent, sha(realpathSync(root)));
    if (existsSync(dir)) drop(dir, 'search index of this project');
  }
  return found;
}

function plan(root, env, mode) {
  const asked = changes(root, env, mode === 'status' ? 'upgrade' : mode), { actions, kept, todo, entry, own, settings, local } = asked;
  const touched = (other) => changes(root, env, other).actions.map(({ name }) => name).filter(inProject).join(', ');
  const config = readLoose(join(env.CLAUDE_CONFIG_DIR || env.HOME, '.claude.json'));
  const project = config.projects?.[root], profile = { user: config.mcpServers?.[SERVER], local: project?.mcpServers?.[SERVER] };
  const inProfile = profile.local ?? profile.user, server = entry ?? inProfile;
  // `muted`: turned off in /mcp. `runs`: a rejection in the project stops only its own entry, not one in the profile.
  const rejected = local[OFF]?.includes(SERVER), stopped = asked.wasOff || rejected;
  const muted = server && [project?.disabledMcpServers].flat().includes(SERVER), runs = stopped && inProfile && !muted;
  const repair = touched('upgrade');
  // An approval left in the user's local settings, or the ignore file of an install that stopped, is no install.
  const parts = touched('uninstall').split(', ').some((name) => name && name !== IGNORE && (name !== LOCAL || repair.includes(LOCAL)));
  const [state, reason, next] = !parts ? ['absent', 'semble search is not set up in this project', 'install']
    : stopped || muted ? ['disabled', `turned off in ${asked.wasOff ? 'this project' : rejected ? LOCAL : '/mcp'}${runs ? ', but the server in your profile still runs here' : ''}`, stopped && 'enable']
      : !server || (server.command === 'uvx' && !hasUvx(env)) ? ['broken', `${server ? 'uvx' : `the MCP server ${SERVER}`} is missing`, 'upgrade']
        : repair ? ['outdated', `upgrade repairs ${repair}`, 'upgrade'] : ['ready', own ? "the project's own server" : pinOf(entry), ''];

  const status = mode === 'status', idle = state === 'absent' && !['install', 'uninstall'].includes(mode), above = state === 'absent' && installedAbove(root);
  if (idle) return { state, reason, above, actions: [], kept: [], todo: above ? [] : [`run /brewcode:semble-setup ${next}`] };
  if (status && next) todo.unshift(`run /brewcode:semble-setup ${next}`);
  for (const scope of ['user', 'local']) if (profile[scope]) todo.push(`claude mcp remove ${SERVER} -s ${scope}, once no other project uses it${runs || mode === 'uninstall' ? `; to stop it only here, turn ${SERVER} off in /mcp` : ''}`);
  // `live`: the mode ends with a running server.
  const live = ['install', 'enable'].includes(mode) || (mode === 'upgrade' && !asked.off && !rejected && !muted);
  if (live || status) {
    if (muted) todo.push(`turn ${SERVER} on in /mcp`);
    const denied = [settings, local].flatMap((json) => json.permissions?.deny ?? []).filter((name) => [...COVERS, ...TOOLS].includes(name));
    if (denied.length) todo.push(`permissions.deny blocks the search, take out: ${denied.join(', ')}`);
    const user = join(env.CLAUDE_CONFIG_DIR || join(env.HOME, '.claude'), 'settings.json');
    if ([readLoose(user)[OFF]].flat().includes(SERVER)) todo.push(`${user} turns ${SERVER} off in every project, take it out of ${OFF}`);
    for (const name of new Set([MCP, SETTINGS, RULE, IGNORE, ...actions.map((action) => action.name).filter((name) => name.endsWith('.md'))])) {
      if (spawnSync('git', ['check-ignore', '-q', '--', name], { cwd: root }).status === 0) todo.push(`${name} is ignored by git, clones will not have it: git add -f ${name}`);
    }
  }
  return { state, reason, above, actions, kept, todo, live, own, server: own ? entry : { ...ENTRY, ...entry, args: (entry ?? ENTRY).args.map(newerPin) } };
}

async function main([mode, flag, ...more]) {
  const { env } = process, print = (word, lines) => lines.forEach((line) => console.log(`${word} ${line}`));
  let suffix = ', nothing written';
  const fail = (message, rc = 1) => { print('FAIL', [message + suffix]); return rc; };
  const report = ({ state, reason, above, kept, todo }) => { print('STATE', [`${state}: ${reason}`]); if (above) console.log(`ABOVE=${above}`); print('KEPT', kept); print('TODO', todo); return 0; };
  if (!MODES.includes(mode) || ![undefined, '--dry-run'].includes(flag) || more.length) return fail(`usage: semble.mjs <${MODES.join('|')}> [--dry-run]`, 2);
  try {
    const root = projectRoot();
    if (isProfileParent(root)) return fail(`${root} is your home or profile folder, not a project`);
    if (mode !== 'status' && !existsSync(env.CLAUDE_PROJECT_DIR ?? '') && !['.git', '.claude'].some((name) => existsSync(join(root, name)))) return fail(`${root} has no .git and no .claude`);
    const first = plan(root, env, mode), { live, own, server, actions } = first;
    if (live && server.command === 'uvx' && !hasUvx(env)) return fail('uvx is missing', 3);
    const lacksPackages = () => pinOf(server) && !hasPackages(server, root);
    // What the proof run does besides searching; only Claude Code can start an entry with a variable or a URL.
    const starts = live && server.command && !JSON.stringify(server).includes('${');
    const byProof = () => [starts && own && `start the project's own server: ${[server.command].concat(server.args ?? []).join(' ')}`, starts && lacksPackages() && 'download the semble packages (about 400 MB, once per machine)'].filter(Boolean);

    if (mode === 'status') {
      if (['ready', 'outdated'].includes(first.state) && lacksPackages()) first.todo.push('packages are not downloaded yet, the first start can exceed 30 s: run upgrade');
      report(first);
      try {
        const lines = readFileSync(join(cacheRoots(env)[0], 'savings.jsonl'), 'utf8').trim().split('\n');
        print('NOTE', [`searches on this machine, all projects: ${lines.length}, last ${new Date(JSON.parse(lines.at(-1)).ts * 1000).toISOString().slice(0, 10)}`]);
      } catch { /* no search yet, or a half-written line */ }
      return 0;
    }
    if (flag) {
      print('WILL', [...actions.map((action) => action.say), ...byProof()]);
      return report(first);
    }

    // Planned anew for each write: during the search somebody else may have changed these files.
    const write = (pick = () => true) => {
      for (const { name, say, run } of changes(root, env, mode).actions.filter(pick)) {
        try { run(); } catch (error) { throw new Error(`${name}: ${error.message}`); }
        suffix = '';
        print('DID', [say]);
      }
    };
    for (const { name } of actions.filter((action) => [SETTINGS, MCP].includes(action.name))) {
      try { if (existsSync(join(root, name))) accessSync(join(root, name), constants.W_OK); } catch (error) { throw new Error(`${name}: ${error.message}`); }
    }
    // First of all: a removal or an install that stops half way is meant all the same.
    if (mode === 'install' || (mode === 'uninstall' && actions.length)) {
      try { noteSkip(root, 'semble-setup', mode === 'uninstall' && `removed ${new Date().toISOString().slice(0, 10)}`); } catch (error) { print('TODO', [`.claude/setup-skip.txt: ${error.message}; its line for semble-setup is not changed, edit it by hand`]); }
    }
    let extra = [], proof;
    if (starts) {
      if (mode === 'install') write(({ name }) => name === IGNORE);
      extra = byProof();
      proof = await proveServer(server, root);
      if (!proof.error && proof.readyMs > 25_000) proof = await proveServer(server, root);
      // The search comes before the files that register the server: one that cannot start replaces nothing.
      if (proof.error) return fail(`server: ${proof.error}${suffix ? '' : `; the server is not registered, only ${IGNORE} is written`}`);
    }
    if (actions.length) write();
    const now = plan(root, env, mode);
    if (now.actions.length) return fail(`not done: ${now.actions.map((action) => action.say).join('; ')}`);
    if (proof) {
      print('DID', extra);
      print('NOTE', [`${SERVER} answered a real search, ready after ${Math.round(proof.readyMs / 1000)} s`]);
      if (proof.readyMs > 25_000) now.todo.push('start Claude Code with MCP_TIMEOUT=60000');
    } else if (live) now.todo.push(`not checked: only Claude Code can start this ${SERVER} entry, see /mcp in a new session`);
    if (actions.some(({ name }) => name === MCP_COPY)) now.todo.push(`${MCP_COPY} holds your server entry, env included: move it out of the project or delete it, do not commit it`);
    if (actions.some(({ name }) => inProject(name))) now.todo.unshift(`start a new session in this project${live ? `; if Claude Code asks about ${SERVER}, approve it; /mcp shows the server` : ''}`);
    return report({ ...now, kept: [...new Set([...first.kept, ...now.kept])] });
  } catch (error) { return fail(error.message); }
}

process.exitCode = await main(process.argv.slice(2));
