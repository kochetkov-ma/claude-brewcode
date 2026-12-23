// Shared by the publish suites: async children, one private workspace per test, a recording fake curl. No network.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const skillDir = join(dirname(fileURLToPath(import.meta.url)), '..');
export const repo = join(skillDir, '../../..');
export const scripts = join(skillDir, 'scripts');
export const runner = join(scripts, 'brewpage-run.sh');
export const lib = join(scripts, 'brewpage-lib.sh');
// Shipped User-Agent: ClaudeCode/<brewdoc plugin version> (+https://brewpage.app).
export const UA = `ClaudeCode/${JSON.parse(readFileSync(join(repo, 'brewdoc/.claude-plugin/plugin.json'), 'utf8')).version} (+https://brewpage.app)`;
export const TOKEN = 'A'.repeat(32);
export const LIMIT_ARGS = ['--connect-timeout', '10', '--max-time', '300'];
export const STATUS_ARGS = ['-w', '\nBP_HTTP_STATUS:%{http_code} %{time_appconnect}'];
// Independent tests of one suite overlap; every test owns its workspace.
export const PARALLEL = { concurrency: 4 };
// Hang guard only: no assertion depends on how long a child takes.
const HANG_MS = 600000;

const base = realpathSync(mkdtempSync(join(tmpdir(), 'publish-suite-')));
process.on('exit', () => rmSync(base, { recursive: true, force: true }));
export const folder = name => mkdtempSync(join(base, name + '-'));
// Children never see the user's Git ignore rules, profile or project.
Object.assign(process.env, { HOME: folder('home'), XDG_CONFIG_HOME: folder('config') });
delete process.env.CLAUDE_PROJECT_DIR;

/** spawnSync's result shape without blocking the other tests. A child killed by the hang guard rejects: a kill is no verdict. */
export function exec(command, args, { input, ...options } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { timeout: HANG_MS, killSignal: 'SIGKILL', ...options });
    const out = { stdout: [], stderr: [] };
    for (const name of ['stdout', 'stderr']) child[name].on('data', chunk => out[name].push(chunk));
    child.on('error', reject);
    child.stdin.on('error', () => {}); // a child that never reads its input is a valid case
    child.stdin.end(input);
    // On 'exit', not 'close': a grandchild may keep the pipes open. Nothing else calls child.kill.
    child.on('exit', () => {
      if (!child.killed) return;
      child.stdout.destroy(); child.stderr.destroy();
      reject(new Error(`killed by the hang guard, no verdict: ${command} ${args.join(' ')}`));
    });
    child.on('close', (status, signal) => resolve({ status, signal,
      stdout: Buffer.concat(out.stdout).toString('utf8'), stderr: Buffer.concat(out.stderr).toString('utf8') }));
  });
}

/** Results in row order, at most `size` rows at a time. */
export async function pool(rows, work, size = 4) {
  const results = [], queue = [...rows.entries()];
  await Promise.all(Array.from({ length: size }, async () => { for (let next; (next = queue.shift());) results[next[0]] = await work(next[1], next[0]); }));
  return results;
}

export function writeTree(dir, files) {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
}
export function executable(dir, name, source) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), source, { mode: 0o755 });
}

/** Full server receipt for one publication; `extra` overrides any field. */
export const receipt = (extra = {}, kind = 'html', ns = 'my', id = 'Fixture123') => ({
  link: `https://brewpage.app/${ns}/${id}`, ownerLink: `https://brewpage.app/api/${kind}/${ns}/${id}`, id, namespace: ns, ownerToken: TOKEN, ...extra });

const CURL = `#!/usr/bin/env node
const fs = require('node:fs'), args = process.argv.slice(2);
const headers = args.filter((arg, i) => args[i - 1] === '-H' && arg.startsWith('@')).map(arg => [fs.readFileSync(arg.slice(1), 'utf8'), fs.statSync(arg.slice(1)).mode & 0o777]);
const payload = args.includes('-d') ? fs.readFileSync(args[args.indexOf('-d') + 1].slice(1), 'utf8') : null;
const form = args.find(arg => /^(file|archive)=@/.test(arg));
const upload = form ? fs.readFileSync(JSON.parse(form.slice(form.indexOf('@') + 1)), 'base64') : null;
fs.appendFileSync(process.env.CURL_LOG, JSON.stringify({ args, headers, payload, upload }) + '\\n');
process.stdout.write(process.env.CURL_RESPONSE + (args.includes('-w') ? '\\nBP_HTTP_STATUS:' + (process.env.CURL_HTTP_STATUS || '201') : ''));
`;

/** One project with its own TMPDIR, HOME and curl. `env` stays editable between calls. */
export function workspace({ curl = CURL } = {}) {
  const home = folder('workspace');
  const at = name => join(home, name);
  for (const name of ['project', 'tmp', 'home']) mkdirSync(at(name));
  executable(at('bin'), 'curl', curl);
  const env = { ...process.env, CLAUDE_PROJECT_DIR: at('project'), TMPDIR: at('tmp'), HOME: at('home'), XDG_CONFIG_HOME: at('home'),
    PATH: at('bin') + ':' + process.env.PATH, LIB: lib, CURL_LOG: at('curl.jsonl'), CURL_RESPONSE: JSON.stringify(receipt()) };
  const start = (command, args, extra) => exec(command, args, { cwd: at('project'), env: { ...env, ...extra } });
  return {
    at, env, project: at('project'), tmp: at('tmp'), history: join(at('project'), '.claude/brewpage-history.md'),
    run: (...args) => start('bash', [runner, ...args]),
    // `code` runs with the library path in $LIB; test values travel as `extra` env, never inside the text.
    shell: (code, extra) => start('bash', ['-c', code], extra),
    command: ({ code, slots }, extra) => start('bash', ['-c', code], { ...slots, ...extra }),
    // Requests as curl saw them, run dir names normalized.
    calls: () => existsSync(env.CURL_LOG) ? readFileSync(env.CURL_LOG, 'utf8').trim().split('\n').map(JSON.parse)
      .map(call => ({ ...call, args: call.args.map(arg => arg.replace(/brewpage\.[A-Za-z0-9]{6}/, 'brewpage.RUN')) })) : [],
    runs: () => readdirSync(at('tmp'), { recursive: true }).sort(),
  };
}

const INSTRUCTIONS = ['SKILL.md', 'references/publishing.md', 'references/rest-runner.md', 'references/ownership.md', 'references/reconcile.md'];
/** Entry and recipes of one copy in reading order. */
export const instructions = dir => INSTRUCTIONS.map(file => join(dir, file)).filter(path => existsSync(path)).map(path => readFileSync(path, 'utf8')).join('\n');
/** Shipped commands of one copy in reading order, `{runner}` bound to the path marker its SKILL.md names. */
export function commands(dir) {
  const text = instructions(dir);
  const marker = text.match(/```text\n"([^\n"]+)\/scripts\/brewpage-run\.sh"\n```/)?.[1];
  assert.ok(marker, 'GIVEN SKILL.md names the installed runner path');
  return [...text.matchAll(/```bash\n([\s\S]*?)```/g)].map(match => match[1].trimEnd().replace('{runner}', `"${marker}/scripts/brewpage-run.sh"`));
}

const PATH_SLOTS = { path: 'SLOT_PATH', password_file: 'SLOT_PASSWORD_FILE' };
/** The one shipped command holding `marker`, slots filled as a model does: single-quoted, `'` -> `'\''`; paths as env refs. */
export function fill(marker, values, dir = skillDir) {
  const found = commands(dir).filter(command => command.includes(marker));
  assert.equal(found.length, 1, 'GIVEN exactly one shipped command contains ' + marker);
  const slots = { SLOT_SKILL_DIR: dir };
  const code = Object.entries(values).reduce((text, [key, value]) => {
    if (!(key in PATH_SLOTS)) return text.replaceAll(`{${key}}`, value.replaceAll("'", "'\\''"));
    slots[PATH_SLOTS[key]] = value;
    return text.replaceAll(`{${key}}`, `'"$${PATH_SLOTS[key]}"'`);
  }, found[0].replace(/^bash "\S+?(?=\/scripts\/)/, 'bash "$SLOT_SKILL_DIR'));
  return { code, slots };
}
export const TEXT = "--text '{content}'";
export const PATH = " publish {type} --ns '{ns}' --ttl '{days}' --entry '{entry}'";
export const RUN = "--password-file '{password_file}' --run '{run_id}'";
export const publishSlots = extra => ({ type: 'html', ns: 'my', days: '15', delivery_mode: '', password_file: '', ...extra });
