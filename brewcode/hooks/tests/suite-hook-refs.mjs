#!/usr/bin/env node
// Hook references and hook-creator: event roster, matcher values, handler types; templates and root lookup run as printed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFileSync(join(PLUGIN, path), 'utf8');
const events = read('references/hooks-events.md');
const types = read('references/hooks-types-config.md');
const env = read('references/hooks-env.md');
const templates = read('references/hooks-templates.md');
const creator = read('agents/hook-creator.md');

// Text from `heading` to the next heading of the same or a higher level.
function section(text, heading) {
  const lines = text.split('\n');
  const from = lines.indexOf(heading);
  assert.notEqual(from, -1, `heading "${heading}" must exist`);
  const level = heading.indexOf(' ');
  let fenced = false;
  const to = lines.findIndex((line, i) => {
    if (line.startsWith('```')) fenced = !fenced;
    return i > from && !fenced && /^#+ /.test(line) && line.indexOf(' ') <= level;
  });
  return lines.slice(from, to < 0 ? undefined : to).join('\n');
}
const rows = (text) => text.split('\n').filter((l) => /^\| [^-]/.test(l)).slice(1)
  .map((l) => l.split(/(?<!\\)\|/).slice(1, -1).map((cell) => cell.trim()));
const ticks = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
function fence(text, lang) {
  const found = [...text.matchAll(new RegExp(`^\`\`\`${lang}\\n([\\s\\S]*?)^\`\`\``, 'gm'))].map((m) => m[1]);
  assert.equal(found.length, 1, `exactly one ${lang} fence`);
  return found[0];
}
function sandbox(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'bc-hook-refs-')));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return base;
}
function runHook(t, name, source, input, env = process.env) {
  const file = join(sandbox(t), name);
  writeFileSync(file, source);
  chmodSync(file, 0o755);
  const { status, stdout, stderr } = spawnSync(file, [], { input, env, encoding: 'utf8' });
  return { rc: status, out: stdout, err: stderr };
}

const EVENTS = ['ConfigChange', 'CwdChanged', 'DirectoryAdded', 'Elicitation', 'ElicitationResult', 'FileChanged',
  'InstructionsLoaded', 'Interrupt', 'MessageDisplay', 'Notification', 'PermissionDenied', 'PermissionRequest', 'PostCompact',
  'PostModelSwitch', 'PostToolBatch', 'PostToolUse', 'PostToolUseFailure', 'PreCompact', 'PreModelSwitch', 'PreSkillShellCommand',
  'PreToolUse', 'SessionEnd', 'SessionStart', 'Setup', 'Stop', 'StopFailure', 'SubagentStart', 'SubagentStop', 'TaskCompleted',
  'TaskCreated', 'TeammateIdle', 'UserPromptExpansion', 'UserPromptSubmit', 'WorktreeCreate', 'WorktreeRemove'];
const MATCHERS = {
  SessionStart: ['clear', 'compact', 'fork', 'resume', 'startup'],
  StopFailure: ['account_on_hold', 'authentication_failed', 'billing_error', 'cloud_credential_error', 'invalid_request',
    'max_output_tokens', 'model_not_found', 'oauth_org_not_allowed', 'rate_limit', 'server_error', 'unknown'],
  Notification: ['agent_completed', 'agent_needs_input', 'auth_storage_failure', 'auth_success', 'elicitation_complete',
    'elicitation_dialog', 'elicitation_response', 'elicitation_url_dialog', 'idle_prompt', 'permission_prompt',
    'plugin_notification', 'quota_auto_resume_disabled', 'quota_auto_resume_fired', 'quota_auto_resume_stale'],
  Interrupt: ['session', 'system', 'user'],
};

test('GIVEN the events table WHEN read THEN roster, matcher values and every printed count agree', () => {
  const abbreviations = Object.fromEntries([...events.split('\n').find((l) => l.startsWith('PTU PreToolUse'))
    .matchAll(/([A-Z]{2,3}) ([A-Z][A-Za-z]+)/g)].map((m) => [m[1], m[2]]));
  const table = rows(section(events, '## All 35 Hook Events').split('\n### ')[0]);
  const byName = Object.fromEntries(table.map(([, name, , matcher]) => [abbreviations[name] ?? name, ticks(matcher).sort()]));
  assert.deepEqual(table.map(([n]) => Number(n)), EVENTS.map((_, i) => i + 1), 'rows are numbered 1..35 without a gap');
  assert.deepEqual(Object.keys(byName).sort(), EVENTS, 'the table lists every event once');
  assert.deepEqual(Object.fromEntries(Object.keys(MATCHERS).map((name) => [name, byName[name]])), MATCHERS, 'matcher values');
  assert.deepEqual([...new Set([...creator.matchAll(/\b(\d+)(?: hook)? events\b/g)].map((m) => Number(m[1])))], [table.length],
    'every event count in hook-creator equals the table');
});

test('GIVEN the handler types and the pointers WHEN read THEN creator and references agree', () => {
  const listed = rows(section(types, '## Hook Types').split('\n>')[0]).flatMap(([type]) => ticks(type));
  assert.deepEqual(listed, ['command', 'http', 'mcp_tool', 'prompt', 'agent'], 'five handler types');
  assert.deepEqual(creator.match(/^> Ref ver: (\S+) \| \d+ hook events \| (\d+) hook types \((.+)\)\.$/m)?.slice(1),
    [events.match(/checked on ([\d.]+\d)/)[1], String(listed.length), listed.join(', ')], 'the creator header states version and types');
  const missing = [
    [events, '### Common input'], [events, '### Subagent report and synthetic prompts'], [events, '## Async Hooks'],
    [events, '## Matcher Patterns'], [read('references/hooks-io-contract.md'), '### Failed hook: `onFailure`'],
    [types, '### Type support by event'], [types, '### Policy switches'], [types, '### Conditional `if` field'],
    [env, '### Path tokens'], [env, '### Protected paths'], [env, '### Canonical project-root resolution'],
    [templates, '### Missing state or server'], [templates, '## Test'], [templates, '## Validation Checklist'],
  ].filter(([text, heading]) => !text.split('\n').includes(heading)).map(([, heading]) => heading);
  assert.deepEqual(missing, [], 'headings that other files point to');
});

const BASH = fence(section(templates, '### Bash Hook Template'), 'bash');
const JS = fence(section(templates, '### JS Hook Template'), 'javascript');
const call = (command, tool = 'Bash') => JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { command } });
const denied = (reason) => `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } })}\n`;
const BLOCKED = 'Destructive command blocked by hook';
const INVALID = 'Invalid PreToolUse Bash input';

test('GIVEN the two templates as printed WHEN fired THEN allow, deny and bad input are exact', async (t) => {
  for (const [name, input, verdict] of [
    ['a harmless command', call('pwd'), 'pass'],
    ['an empty command', call(''), 'pass'],
    ['a destructive command', call('cd /x && rm  -rf y'), 'deny'],
    ['malformed JSON', '{malformed', 'refuse'],
    ['empty stdin', '', 'refuse'],
    ['a second object behind a harmless one', call('pwd') + call('rm -rf /x'), 'refuse'],
    ['null', 'null', 'refuse'],
    ['another tool', call('pwd', 'Read'), 'refuse'],
    ['no command', call(undefined), 'refuse'],
  ]) await t.test(`GIVEN ${name} WHEN fired THEN ${verdict}`, (t) => {
    const bash = runHook(t, 'hook.sh', BASH, input);
    const js = runHook(t, 'hook.mjs', JS, input);
    const out = { pass: '{}\n', deny: denied(BLOCKED), refuse: '' }[verdict];
    assert.deepEqual({ rc: bash.rc, out: bash.out && `${JSON.stringify(JSON.parse(bash.out))}\n`, refused: bash.err.includes(INVALID) },
      { rc: verdict === 'refuse' ? 2 : 0, out, refused: verdict === 'refuse' }, `bash: ${bash.err}`);
    const reason = js.err.replace(/^Hook error: /, '').trimEnd();
    assert.deepEqual({ rc: js.rc, out: js.out, failed: reason !== '' },
      { rc: 0, out: verdict === 'refuse' ? denied(`Hook validation failed: ${reason}`) : out, failed: verdict === 'refuse' }, `js: ${js.err}`);
  });
});

test('GIVEN the Stop and SubagentStop gate as printed WHEN fired THEN a bad report is held and every loop ends', async (t) => {
  const part = section(templates, '### Stop and SubagentStop Gate');
  const gates = { 'hook.sh': fence(part, 'bash'), 'hook.mjs': fence(part, 'javascript') };
  const bin = sandbox(t);   // a PATH without jq
  for (const tool of ['cat', 'rm']) symlinkSync(`/bin/${tool}`, join(bin, tool));
  const input = (stop_hook_active, last_assistant_message) => JSON.stringify({ session_id: 's', agent_id: 'a', stop_hook_active, last_assistant_message });
  const GOOD = 'VERDICT: ok', first = input(false, 'bad'), bad = input(true, 'bad'), good = input(true, GOOD);
  const main = (active, text) => JSON.stringify({ session_id: 's', stop_hook_active: active, last_assistant_message: text });   // Stop: no agent_id
  const broken = ['', '{malformed', 'null', first + first], noJq = () => ({ PATH: bin });
  const ownCheck = (source) => source.replace(/^REPORT=.*\n/m, '').replace('[[ $REPORT == *VERDICT:* ]]', 'false');   // reads no field
  for (const [name, inputs, verdicts, { files = Object.keys(gates), vars = () => ({}), edit = (source) => source } = {}] of [
    ['a report that stays bad', [first, bad, bad, bad, bad], ['block', 'block', 'block', 'gave up', 'block']],
    ['closing text, then a bad report after the nudge', [input(false, 'closing'), bad, good], ['block', 'block', 'pass']],
    ['closing text that passes, then a bad report after the nudge', [input(false, GOOD), bad, good], ['pass', 'block', 'pass']],
    ['a good report', [input(false, GOOD)], ['pass']],
    ['a resumed subagent', [first, good, first, bad, bad, bad], ['block', 'pass', 'block', 'block', 'block', 'gave up']],
    ['a subagent that ends without text', [input(false), good], ['block', 'pass']],
    ['a main session that ends without text', [main(false), main(true), main(true), main(true)], ['block', 'block', 'block', 'gave up']],
    ['broken input', broken, broken.map(() => 'off')],
    ['no temp folder', [first, bad, good], ['off', 'off', 'pass'], { vars: (dir) => ({ TMPDIR: join(dir, 'gone') }) }],
    ['no jq', [first, good], ['off', 'off'], { files: ['hook.sh'], vars: noJq }],
    ['a check that reads no field, no jq', [main(false, 'x'), main(true, 'x')], ['off', 'off'], { files: ['hook.sh'], vars: noJq, edit: ownCheck }],
  ]) for (const file of files) await t.test(`GIVEN ${name} WHEN ${file} runs THEN ${verdicts.join(', ')}`, (t) => {
    const TMPDIR = sandbox(t);
    const fired = inputs.map((text) => runHook(t, file, edit(gates[file]), text, { ...process.env, TMPDIR, ...vars(TMPDIR) }));
    const say = { '{}': 'pass', '{"decision":"block","reason":"The report needs a line VERDICT:"}': 'block', '{"systemMessage":"<hook>: gave up after 3 blocks"}': 'gave up' };
    const verdict = (out) => { const json = JSON.stringify(JSON.parse(out)); return say[json] ?? json.replace(/^\{"systemMessage":"<hook>: off, (?:[^"\\]|\\.)+"\}$/, 'off'); };
    assert.deepEqual({ fired: fired.map(({ rc, out }) => [rc, verdict(out)]), left: readdirSync(TMPDIR).length },
      { fired: verdicts.map((v) => [0, v]), left: verdicts.at(-1) === 'block' ? 1 : 0 }, `verdicts, and a counter only behind a block; stderr: ${fired.map(({ err }) => err).join('')}`);
  });
});

test('GIVEN the payload table WHEN each row runs in jq and in JS THEN both build the same object', () => {
  const input = { tool_input: { command: 'old', timeout: 5 } };
  const table = rows(section(templates, '### Other events and verdicts'));
  const built = table.map(([verdict, cell]) => {
    const [payload] = ticks(cell);
    const jqForm = verdict.match(/`(updatedInput:\(.+?\))`/)?.[1];
    const filter = jqForm ? payload.replace(/updatedInput:\{.+?\}/, jqForm) : payload;
    const jq = spawnSync('jq', ['-c', '--arg', 'reason', 'r', '--arg', 'text', 't', '--arg', 'command', 'new', filter],
      { input: JSON.stringify(input), encoding: 'utf8' });
    assert.equal(jq.status, 0, `${verdict}: ${jq.stderr}`);
    const js = new Function('input', '$reason', '$text', '$command', `return ${payload}`)(input, 'r', 't', 'new');
    assert.deepEqual(JSON.parse(jq.stdout), js, verdict);
    return js.hookSpecificOutput?.hookEventName ?? js.decision;
  });
  assert.deepEqual(built, ['PreToolUse', 'block', 'PreModelSwitch', 'PermissionDenied', 'PreToolUse'], 'one payload per verdict');
});

test('GIVEN both root lookups as printed WHEN run on every layout THEN node, sh, bash and zsh agree', async (t) => {
  const base = sandbox(t);
  const part = section(env, '### Canonical project-root resolution');
  for (const dir of ['repo/.git', 'repo/pkg/.claude', 'repo/pkg/src', 'plain/.claude', 'plain/a/b', 'none/x', 'wt/z',
    'home/.git', 'home/.claude', 'home/proj/.claude', 'home/proj/s', 'home/notes', 'other/.claude', 'other/w']) mkdirSync(join(base, dir), { recursive: true });
  writeFileSync(join(base, 'wt/.git'), 'gitdir: elsewhere\n');   // a worktree has a file here
  const layouts = [   // cwd, root, rc of the sh form, CLAUDE_PROJECT_DIR, CLAUDE_CONFIG_DIR
    ['repo/pkg/src', 'repo', 0], ['plain/a/b', 'plain', 0], ['none/x', 'none/x', 1],
    ['home/proj/s', 'home/proj', 0], ['home/notes', 'home/notes', 1], ['wt/z', 'wt', 0],
    ['repo/pkg/src', 'plain', 0, 'plain'], ['repo/pkg', 'repo', 0, 'gone'], ['other/w', 'other/w', 1, '', 'other/.claude'],
  ].map(([cwd, root, rc, project, config]) => ({ cwd: join(base, cwd), root: join(base, root), rc,
    vars: { HOME: join(base, 'home'), CLAUDE_PROJECT_DIR: project ? join(base, project) : '', CLAUDE_CONFIG_DIR: config ? join(base, config) : '' } }));

  await t.test('GIVEN the JS form WHEN run THEN every root is exact', () => {
    writeFileSync(join(base, 'root.mjs'), `${fence(part, 'js')}
for (const { cwd, vars } of ${JSON.stringify(layouts)}) { Object.assign(process.env, vars); process.chdir(cwd); console.log(projectRoot()); }`);
    const r = spawnSync(process.execPath, [join(base, 'root.mjs')], { encoding: 'utf8' });
    assert.deepEqual({ out: r.stdout.trim().split('\n'), err: r.stderr }, { out: layouts.map(({ root }) => root), err: '' }, 'node');
  });
  const script = `set -eu\n${fence(part, 'sh')}${layouts.map(({ cwd, vars }) =>
    `(cd '${cwd}'; ${Object.entries(vars).map(([k, v]) => `export ${k}='${v}'`).join('; ')}; r=$(claude_project_root) && rc=0 || rc=$?; echo "$rc $r")`).join('\n')}\n`;
  for (const shell of [['sh'], ['bash'], ['zsh', '-f']]) await t.test(`GIVEN the sh form WHEN ${shell[0]} runs it THEN root and rc are exact`, (t) => {
    const r = spawnSync(shell[0], [...shell.slice(1), '-c', script], { encoding: 'utf8' });
    if (r.error?.code === 'ENOENT') return t.skip(`${shell[0]} is not installed`);
    assert.deepEqual({ out: r.stdout.trim().split('\n'), err: r.stderr }, { out: layouts.map(({ rc, root }) => `${rc} ${root}`), err: '' }, shell[0]);
  });
});
