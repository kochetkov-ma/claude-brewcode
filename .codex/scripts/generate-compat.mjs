#!/usr/bin/env node
// generate-compat.mjs [--check]: writes brewtools/.codex/, the Codex copies of the two text skills and their worker; --check only compares.
// Exit: 0 written or equal | 1 refused with file and rule (nothing written), or --check found a difference | 2 usage.
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SOURCE = 'brewtools/skills';
const TARGET = 'brewtools/.codex';
const WORKER = 'text-optimize/agents/text-optimizer.md';
const SKILLS = {
  'text-human': ['Text Human', 'Rewrites AI-sounding text so that it reads human'],
  'text-optimize': ['Text Optimize', 'Cuts the tokens of prompts and docs, keeps every fact'],
};

const TOOLS = 'Read and Bash mean shell commands, Edit and Write mean `apply_patch`, Agent means `spawn_agent`, WebFetch means web access.';
const RUNTIME = `## Codex runtime

This section wins over the text below.

- \`<skill-directory>\` is the folder of this file, \`<arguments>\` the user's request. Put the real values in before you run a command, a path with spaces in quotes.
- ${TOOLS}
- Where the text starts workers, it asks for subagents: one \`spawn_agent\` call per brief, with the whole brief as the message, \`fork_turns\` "none" and no \`agent_type\`; leave out parameters the tool does not have. Then call \`wait_agent\` until every worker has reported, and only then go on or finish. No \`spawn_agent\` here: follow the briefs yourself, one after the other, and say so in the report.
- A question goes to the main chat and waits for a real answer: silence, elapsed time and tool errors are not approval. Approval already given for the same scope stays valid.

`;

// [from, to] for every copied text, in this order. A rule that matches nothing in the whole run stops the run.
export const RULES = [
  ['${CLAUDE_SKILL_DIR}', '<skill-directory>'],
  ['$ARGUMENTS', '<arguments>'],
  [/`?CLAUDE\.md`?, (?=`?AGENTS\.md)/g, ''],
  ['CLAUDE.md', 'AGENTS.md'],
  ['.claude/{rules,agents,skills}/', '{.codex/rules,.codex/skills,.agents/skills}/'],
  ['/brewtools:text-', '$brewtools:text-'],
  ['`AskUserQuestion` call', 'main-chat question'],
  ['(`-p`, subagent)', '(`codex exec`, subagent)'],
  ['Fired by Claude mid-task (`Skill` tool), `args` is the prompt', 'Started by Codex mid-task, the request is the prompt'],
  ['started by Claude', 'started by Codex'],
  [/^Agent\(subagent_type: "[^"]*", model: "[^"]*", description: "([\w-]+): [^"]*", run_in_background: false, prompt: "\n([\s\S]*?)(?:\nagent-router: skip)?"\)$/gm,
    (_, name, brief) => `spawn_agent(task_name: "${name.replaceAll('-', '_')}_{i}", message: "\n${brief}")`],
];

// file -> [from, to]: what is true in Claude Code only. Each `from` must match exactly once, else the run stops.
export const PATCHES = {
  'text-human/SKILL.md': [
    ['one `sonnet` agent per 5 files, all in one message, described as `humanize: 2/3 <first path>`', 'one `spawn_agent` call per 5 files, all in one message'],
    ['A worker\'s report normally comes later as a notification (`Agent "humanize: 2/3 {path}" finished`), not in the `Agent` result. Reports missing -> end the turn with `Waiting: {k} of {n} reported.`; one batch can notify twice',
      'Call `wait_agent` until every batch has reported; one batch can report twice'],
  ],
  'text-optimize/SKILL.md': [
    [' The `allowed-tools` rule pre-approves exactly that shape; any other prompts.', ''],
    ['An `Agent` result that already holds the report -> go on in the same turn. Normally it says `Async agent launched successfully` and the report comes later as a notification, one per worker, in any order.',
      'Stay in this turn and call `wait_agent`: the reports come one per worker, in any order.'],
    ['end the turn with `Waiting: {k} of {n} reported. RUN_DIR: {RUN_DIR}`. Do not poll, sleep or read drafts.', 'call `wait_agent` again. Do not read drafts.'],
    ['A notification names its batch: `Agent "text-optimizer: 2/3 {rel}" finished`. One batch can notify twice, so count batches. Still missing -> the same line again, end the turn.',
      'One batch can report twice, so count batches.'],
    ['The approval of guard calls ends with the turn that started the skill, so the user may be asked. Refused -> stop', 'A guard call is refused -> stop'],
    // Here Read is a shell command, so `cat` is the way to read.
    ['Read with the Read tool, never `cat`: first ', 'Read '],
    ['read-only: Read tool, never `cat`; Bash one plain command. Read', 'read-only. Read'],
  ],
  [WORKER]: [
    ['Read with the Read tool, never with `cat`. Bash only as one plain command with literal paths: `wc -c FILE`', 'Run plain commands with literal paths: `cat FILE`, `wc -c FILE`'],
    [' A variable, loop or script waits for an approval that nobody gives.', ''],
  ],
};

// What no Codex copy may hold. A hit needs a rule, a patch or other words in the source; there is no list of exceptions.
const DENY = /\bClaude\b|CLAUDE|\.claude\b|\bclaude (?:-p|plugin|mcp)\b|`-p`|\/brew(?:code|doc|tools):|AskUserQuestion|\b(?:Agent|Skill|Task)\(|subagent_type|run_in_background|allowed-tools|\$ARGUMENTS|\b(?:[Ss]onnet|[Hh]aiku|[Oo]pus|[Ff]able)\b|Async agent|\bend the turn\b|\bnotif(?:y|ication)/g;

const show = (from) => JSON.stringify(String(from).slice(0, 120));
const count = (text, from) => (typeof from === 'string' ? text.split(from).length - 1 : [...text.matchAll(from)].length);
// A dot file such as .DS_Store is never part of a skill.
const files = (root, dir) => readdirSync(join(root, dir), { withFileTypes: true, recursive: true })
  .filter((entry) => !entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => relative(root, join(entry.parentPath, entry.name)));

// Path -> { data, exec } of every Codex file; throws with all problems at once and never writes.
export function render(root = ROOT) {
  const out = new Map();
  const errors = [];
  const idle = new Set(RULES);
  const unused = new Set(Object.keys(PATCHES));
  const put = (path, data, exec = false) => out.set(`${TARGET}/${path}`, { data: Buffer.from(data), exec });
  const source = (rel) => {
    const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(readFileSync(join(root, SOURCE, rel), 'utf8')) ?? [];
    if (!body) throw new Error(`${SOURCE}/${rel}: no frontmatter or no text`);
    return { head, body: body.trim() };
  };
  const native = (rel, text) => {
    unused.delete(rel);
    for (const [from, to] of PATCHES[rel] ?? []) {
      const found = count(text, from);
      if (found !== 1) errors.push(`${SOURCE}/${rel}: PATCHES entry must match once, matched ${found} times: ${show(from)}`);
      text = text.replaceAll(from, () => to);
    }
    for (const rule of RULES) {
      const [from, to] = rule;
      if (count(text, from)) idle.delete(rule);
      text = text.replaceAll(from, typeof to === 'string' ? () => to : to);
    }
    for (const line of text.split('\n')) for (const [token] of line.matchAll(DENY)) errors.push(`${SOURCE}/${rel}: DENY token ${show(token)} left in: ${line.slice(0, 200)}`);
    return `${text}\n`;
  };

  for (const [skill, [title, short]] of Object.entries(SKILLS)) {
    for (const file of files(root, `${SOURCE}/${skill}`)) {
      const rel = relative(SOURCE, file);
      const part = relative(skill, rel);
      // README.md is for people and is not loaded; tests/ would test the same script bytes twice.
      if (part === 'SKILL.md' || part === 'README.md' || part.startsWith('tests/') || rel === WORKER) continue;
      if (part === 'LICENSE' || part.startsWith('scripts/')) put(`skills/${rel}`, readFileSync(join(root, file)), Boolean(statSync(join(root, file)).mode & 0o100));
      else errors.push(`${file}: render() does not say what Codex gets of this file`);
    }
    const rel = `${skill}/SKILL.md`;
    const { head, body } = source(rel);
    const [description] = /^description: ".*"$/m.exec(head) ?? [];
    if (!description) errors.push(`${SOURCE}/${rel}: no one-line description in double quotes`);
    // Notes holds Claude Code permissions only.
    const [intro, ...sections] = body.split(/^(?=## )/m).filter((section) => !section.startsWith('## Notes\n'));
    put(`skills/${rel}`, native(rel, `---\nname: ${skill}\n${description}\n---\n\n${intro}${RUNTIME}${sections.join('').trim()}`));
    put(`skills/${skill}/agents/openai.yaml`, `interface:\n  display_name: "${title}"\n  short_description: "${short}"\n  default_prompt: "Use $brewtools:${skill} for this task."\npolicy:\n  allow_implicit_invocation: ${!/^disable-model-invocation: true$/m.test(head)}\n`);
  }

  // Beside the skill, so that a link or a copy of the skill folder alone still finds it; as TOML for ~/.codex/agents.
  const worker = native(WORKER, `${TOOLS}\n\n${source(WORKER).body}`);
  if (worker.includes("'''")) errors.push(`${SOURCE}/${WORKER}: ''' ends the TOML string`);
  put(`skills/${WORKER}`, worker);
  put('agents/text-optimizer.toml', `name = "text-optimizer"\ndescription = "Worker of the text-optimize skill: edits its drafts. Not for direct use."\ndeveloper_instructions = '''\n${worker}'''\n`);

  for (const [from] of idle) errors.push(`RULES entry matches nothing, delete it: ${show(from)}`);
  for (const rel of unused) errors.push(`${SOURCE}/${rel}: named in PATCHES, but not copied`);
  if (errors.length) throw new Error(errors.join('\ngenerate-compat: '));
  return out;
}

function main(args) {
  if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
    process.stderr.write('Usage: node .codex/scripts/generate-compat.mjs [--check]\n');
    return 2;
  }
  const out = render();
  const onDisk = existsSync(join(ROOT, TARGET)) ? files(ROOT, TARGET) : [];
  const wrong = [...new Set([...out.keys(), ...onDisk])].sort().filter((path) => {
    const want = out.get(path);
    const file = join(ROOT, path);
    return !want || !existsSync(file) || !readFileSync(file).equals(want.data) || Boolean(statSync(file).mode & 0o100) !== want.exec;
  });
  if (args.length) {
    for (const path of wrong) process.stderr.write(`Codex copy differs: ${path}\n`);
    if (wrong.length) return 1;
  }
  for (const path of wrong) {
    const want = out.get(path);
    const file = join(ROOT, path);
    if (!want) { rmSync(file); continue; }
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, want.data);
    chmodSync(file, want.exec ? 0o755 : 0o644);
  }
  process.stdout.write(`generate-compat: ${out.size} files, ${wrong.length} changed\n`);
  return 0;
}

// realpath: started through a linked path, a plain comparison would skip main and end with rc 0.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (error) {
    process.stderr.write(`generate-compat: ${error.message}\n`);
    process.exitCode = 1;
  }
}
