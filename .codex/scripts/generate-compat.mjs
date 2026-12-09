#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rebaseLinks } from './markdown-links.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..');

const PLUGINS = {
  brewcode: {
    skills: ['convention-setup', 'superreview-setup', 'teams-setup'],
    agents: ['agent-creator', 'bash-expert', 'hook-creator']
  },
  brewtools: {
    skills: ['task-board-setup', 'text-human', 'text-optimize'],
    agents: ['text-optimizer']
  }
};

const EXPLICIT_ONLY = new Set([
  'brewcode/convention-setup', 'brewcode/teams-setup', 'brewtools/task-board-setup'
]);

const MANUAL_NATIVE_SKILLS = new Set([
  'brewcode/convention-setup', 'brewcode/teams-setup', 'brewtools/task-board-setup'
]);

// teams-setup Claude mode procedures; the native SKILL.md carries its own workflow (validator mirrors this).
const CLAUDE_ONLY_TEAMS_REFERENCES = [
  'references/mode-install.md', 'references/review-pipeline.md', 'references/mode-upgrade.md',
  'references/mode-enable-disable.md'
];

// Etalon-first wording mirrored into the Codex variants; sources: teams-setup/references/agent-template.md
// and brewmod-placeholders/placeholders/a.md. Edit here only, never at the call sites.
const ETALON_ADDITIVE = 'in addition to conventions, rules, and documentation, never instead of them';
const ETALON_SENTENCE = `before writing a class, module, or test, find the closest well-built existing one in this repository and take its principles, ${ETALON_ADDITIVE}`;
const TEAM_AGENT_HEADINGS = [
  'Mission',
  'Owned surfaces',
  'Exclusions',
  'Must-load references',
  'Unique invariants',
  'Unique verification'
];
const TEAM_SHARED_REFERENCE = '.codex/teams/{TEAM_NAME}/team.md';
const NATIVE_INTENT_GUARD_TEMPLATE_INSTRUCTIONS = 'Review-only. Compare what was requested with what was delivered, report concrete drift with file:line evidence. Never implement and never mutate project files.';
const NATIVE_INTENT_GUARD_COMPACT_INSTRUCTIONS = 'Review-only. Never implement and never mutate project files. Report a verdict with file:line evidence.';
const NATIVE_INTENT_GUARD_CONTRACT_PY = `body = data["developer_instructions"]
def normalize_contract(value):
    return " ".join(value.split()).casefold()
approved_contracts = {
    normalize_contract(${JSON.stringify(NATIVE_INTENT_GUARD_TEMPLATE_INSTRUCTIONS)}),
    normalize_contract(${JSON.stringify(NATIVE_INTENT_GUARD_COMPACT_INSTRUCTIONS)}),
}
if normalize_contract(body) not in approved_contracts:
    print("intent-guard contract mismatch: developer_instructions must equal an approved normalized review-only contract", file=sys.stderr)
    raise SystemExit(1)`;

function readFrontmatter(source) {
  const match = source.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!match) throw new Error('SKILL.md is missing YAML frontmatter');
  const values = {};
  for (const line of match[1].split('\n')) {
    const field = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!field) continue;
    values[field[1]] = field[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return { values, body: source.slice(match[0].length) };
}

function isShellAsset(file) {
  return /\.(?:sh|bash)$/.test(file);
}

// Skill refs -> `$plugin:skill`; shell assets get literal `\$` (`set -eu`: bare "$brewcode:x" = unbound variable).
// `\$` prints `$` in double-quoted, unquoted and unquoted-heredoc text; comment lines expand nothing -> bare form.
function skillSigil(shell, text, offset) {
  if (!shell) return '$';
  const lineStart = text.lastIndexOf('\n', offset) + 1;
  return /^\s*#/.test(text.slice(lineStart, offset)) ? '$' : '\\$';
}

function nativeAgentCalls(value) {
  const call = /\b(?:Agent|Task)\s*\(/g;
  let output = ''; let consumed = 0; let sequence = 0;
  for (const match of value.matchAll(call)) {
    if (match.index < consumed) continue;
    const start = match.index + match[0].length;
    let depth = 1; let quote = ''; let escaped = false; let end = start;
    for (; end < value.length && depth; end += 1) {
      const character = value[end];
      if (escaped) { escaped = false; continue; }
      if (quote && character === '\\') { escaped = true; continue; }
      if (quote) { if (character === quote) quote = ''; continue; }
      if (character === '"' || character === "'") { quote = character; continue; }
      if (character === '(') depth += 1;
      if (character === ')') depth -= 1;
    }
    if (depth) {
      output += value.slice(consumed, match.index) + 'native delegation brief (';
      consumed = start;
      continue;
    }
    const args = value.slice(start, end - 1);
    const fields = {};
    const parts = []; let partStart = 0;
    quote = ''; escaped = false; depth = 0;
    for (let index = 0; index < args.length; index += 1) {
      const character = args[index];
      if (escaped) { escaped = false; continue; }
      if (quote && character === '\\') { escaped = true; continue; }
      if (quote) { if (character === quote) quote = ''; continue; }
      if (character === '"' || character === "'") { quote = character; continue; }
      if ('([{'.includes(character)) depth += 1;
      if (')]}'.includes(character)) depth -= 1;
      if (character === ',' && !depth) { parts.push(args.slice(partStart, index)); partStart = index + 1; }
    }
    parts.push(args.slice(partStart));
    for (const part of parts) {
      const field = part.trim().match(/^(subagent_type|prompt|description|model|run_in_background|isolation|name)\s*[:=]\s*([\s\S]*)$/);
      if (!field) continue;
      const raw = field[2].trim();
      const quoted = /^(["'])[\s\S]*\1$/.test(raw);
      const unquoted = quoted ? raw.slice(1, -1) : raw;
      fields[field[1]] = unquoted.replace(/\\([nrt\\"'])/g,
        (_, character) => ({ n: '\n', r: '\r', t: '\t', '\\': '\\', '"': '"', "'": "'" })[character]);
    }
    const role = fields.subagent_type || fields.name || (!Object.keys(fields).length ? args.trim() : '') || 'scoped worker';
    const slug = role.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'scoped_work';
    const brief = fields.prompt || fields.description || '<Complete bounded GOAL/ROLE/SCOPE/CONTEXT/CONSUMER/DONE brief>';
    const parameters = {
      task_name: `${slug}_${++sequence}`,
      message: `Assigned role: ${role}. The main session supplies matching native role instructions when available; report a role gap rather than claiming a custom type was instantiated. Perform this bounded work only; do not spawn or delegate children.\n${brief}`,
    };
    output += value.slice(consumed, match.index) + `spawn_agent(${JSON.stringify(parameters)})`;
    consumed = end;
  }
  return output + value.slice(consumed);
}

function transformText(value, { agent = false, shell = false } = {}) {
  let text = nativeAgentCalls(value)
    .replaceAll('${CLAUDE_SKILL_DIR}', '<skill-directory>')
    .replaceAll('$CLAUDE_SKILL_DIR', '<skill-directory>')
    // CLAUDE_PROJECT_DIR followed by `/` = repo root -> `<project-root>`; elsewhere an env-var NAME -> CODEX_PROJECT_DIR
    // below (placeholder broke `delete env.<project-root>` SyntaxError, `${<project-root>:-}` SC2296).
    .replace(/\$\{CLAUDE_PROJECT_DIR\}(?=\/)/g, '<project-root>')
    .replace(/\$CLAUDE_PROJECT_DIR(?=\/)/g, '<project-root>')
    .replaceAll('${CLAUDE_PLUGIN_ROOT}', agent ? '{{PLUGIN_ROOT}}' : '<plugin-root>')
    .replaceAll('$CLAUDE_PLUGIN_ROOT', agent ? '{{PLUGIN_ROOT}}' : '<plugin-root>')
    .replaceAll('CLAUDE_CODE_SESSION_ID', 'CODEX_SESSION_ID')
    .replaceAll('CLAUDE_PROJECT_DIR', 'CODEX_PROJECT_DIR')
    .replaceAll('CLAUDE_CONFIG_DIR', 'CODEX_HOME')
    .replaceAll('CLAUDE_SKILL_DIR', 'skill directory')
    .replaceAll('CLAUDE_PLUGIN_ROOT', agent ? '{{PLUGIN_ROOT}}' : 'plugin root')
    .replaceAll('CLAUDE.md', 'AGENTS.md')
    .replaceAll('CLAUDE.local.md', 'AGENTS.local.md')
    .replaceAll('~/.claude', '~/.codex')
    .replaceAll('.claude/', '.codex/')
    .replaceAll('.claude\\', '.codex\\')
    // Paths split across args (`join(root, '.claude', 'agents')`) escape separator-anchored rules -> mkdir and write
    // diverged (teams-setup suites: ENOENT). Quoted bare `.claude` is always the dir name -> safe to rewrite.
    .replace(/(['"`])\.claude\1/g, '$1.codex$1')
    .replace(/\/brew(code|doc|tools):([a-z0-9-]+)/g, (_, family, name, offset, full) => `${skillSigil(shell, full, offset)}brew${family}:${name}`)
    .replace(/Skill\(skill="([^"]+)"\)/g, (_, name, offset, full) => `${skillSigil(shell, full, offset)}${name}`)
    .replace(/\b(?:Agent|Task) tool\b/gi, 'native agent collaboration tools')
    .replace(/\b(?:Agent|Task) calls?\b/gi, 'native agent calls')
    .replace(/\bAgent spawns\b/gi, 'native agent spawns')
    .replace(/\bvia Agent\b/g, 'via native Codex collaboration')
    .replace(/\bAgent from a subagent\b/g, 'native delegation from a subagent')
    .replace(/\bAskUserQuestion\b/g, 'main-chat user gate')
    .replace(/\bWebSearch\b/g, 'web search')
    .replace(/\bWebFetch\b/g, 'web fetch')
    .replace(/\bSkill tool\b/gi, 'matching skill')
    .replace(/\bBash tool\b/gi, 'shell')
    .replace(/\bRead tool\b/gi, 'filesystem reader')
    .replace(/\bWrite tool\b/gi, 'apply_patch')
    .replace(/\bEdit tool\b/gi, 'apply_patch')
    .replace(/\bopus-or-fable\b/gi, 'high-reasoning model')
    // Bare aliases only: a hyphen-attached id fragment (`claude-opus-5-5`, `-sonnet-5-5`) stays byte-exact.
    .replace(/(?<!-)\bopus\b(?!-\d)/gi, 'high-reasoning model')
    .replace(/(?<!-)\bsonnet\b(?!-\d)/gi, 'balanced model')
    .replace(/(?<!-)\bhaiku\b(?!-\d)/gi, 'fast model')
    .replace(/\binherit model\b/gi, 'parent-session model')
    .replace(/\bClaude Code\b/g, 'Codex')
    .replace(/\bClaude 4\.x\b/g, 'current Codex models')
    .replace(/\bClaude 4\b/g, 'Codex')
    .replace(/\bClaude\b/g, 'Codex')
    .replaceAll('code.claude.com/docs/en/memory', 'developers.openai.com/codex/guides/agents-md')
    .replaceAll('unset CLAUDECODE && ', '')
    .replace(/\bclaude plugin\b/g, 'codex plugin')
    .replace(/\bclaude --plugin-dir\b/g, 'codex')
    .replace(/\bpermissionMode\b/g, 'sandbox_mode')
    .replaceAll('`allowed-tools:`', '`tool policy`')
    .replace(/\bANTHROPIC_BASE_URL\b/g, 'OPENAI_BASE_URL')
    .replace(/\bANTHROPIC_API_KEY\b/g, 'OPENAI_API_KEY')
    .replace(/\bANTHROPIC_DEFAULT_[A-Z_]+_MODEL\b/g, 'CODEX_MODEL')
    .replaceAll('@latest', '@1.0.0')
    .replaceAll(':latest', ':1.0.0')
    .replaceAll('@main', '@v1')
    .replaceAll('ubuntu-latest', 'ubuntu-24.04')
    .replaceAll('default: "latest"', 'default: "1.0.0"');

  text = text
    .replace(/^allowed-tools:.*\n?/gm, '')
    .replace(/^tools:.*\n?/gm, '')
    .replace(/^model:\s*(?:high-reasoning model|balanced model|fast model|parent-session model).*\n?/gm, '')
    .replace(/^sandbox_mode:\s*(?:default|acceptEdits|plan|dontAsk|bypassPermissions).*\n?/gm, '');

  if (!agent) text = text.replaceAll('$ARGUMENTS', '<arguments>');
  return text;
}

// Agents setup skills install into a target repo (add each new one, else prose ships `.md` to Codex users),
// plus brewtools' own `text-optimizer` (generated as `.codex/agents/text-optimizer.toml`): bare `.md` -> `.toml`.
const SHIPPED_AGENT_FILES = ['intent-guard', 'task-tracker', 'text-optimizer'];

// Agent `.md` -> `.toml` where nativeWorkflowText's contiguous `.codex/agents/<f>.md` rules miss: (1) vars assigned
// the agents dir (`"$AGENTS_DIR/${agent}.md"`, toggle-team.sh); (2) placeholder basenames on agents-dir lines only.
function codexAgentExtension(text) {
  const agentDirVars = new Set();
  for (const match of text.matchAll(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=["']?\.codex\/agents\/?["']?\s*$/gm)) {
    agentDirVars.add(match[1]);
  }
  for (const name of agentDirVars) {
    text = text.replace(new RegExp(`(\\$\\{?${name}\\}?/[^\\s"'\`]+?)\\.md\\b`, 'g'), '$1.toml');
  }
  text = text.replace(/^.*\.codex\/agents\/.*$/gm, line => line
    .replace(/((?:<[A-Za-z0-9_-]+>|\{[A-Za-z0-9_-]+\}|\$\{[A-Za-z0-9_]+\}))\.md\b/g, '$1.toml')
    .replace(/\bagent (`?)\.md\1/g, 'agent $1.toml$1'));
  // `find .codex/agents ... -name "*.md"` kept the Claude glob -> 0 experts counted; only a `find` name predicate
  // on a line naming the agents dir is rewritten (other `*.md` globs, finds over docs/references untouched).
  text = text.replace(/^.*\.codex\/agents\b.*$/gm, line =>
    /(?:^|[\s|(])find\s/.test(line) ? line.replace(/(-i?name\s+["']?\*)\.md\b/g, '$1.toml') : line);
  // Stem-less `.md.disabled` is always an agent (parked skills keep the stem: `SKILL.md.disabled`); only on its line
  // bare `.md` -> `.toml` too, so markdown talk (text-optimize targets) stays.
  text = text.replace(/^.*`\.md\.disabled`.*$/gm, line =>
    line.replace(/`\.md(\.disabled)?`/g, (_, suffix) => '`.toml' + (suffix || '') + '`'));
  // Teams verifier status phrase has no path/stem/backticks to anchor on: exact rewrite to the native filename.
  text = text.replaceAll('agent file(s) parked as .md.disabled', 'agent file(s) parked as .toml.disabled');
  // Shipped agents named bare far from any path (`intent-guard.md`) -> `<name>.toml`; lookahead keeps
  // same-stem templates (`references/intent-guard.md.template`).
  for (const agent of SHIPPED_AGENT_FILES) {
    text = text.replace(new RegExp(`\\b${agent}\\.md\\b(?!\\.template)`, 'g'), `${agent}.toml`);
  }
  return text;
}

function nativeWorkflowText(value, options = {}) {
  const shell = options.shell === true;
  return codexAgentExtension(transformText(value, options)
    .replaceAll('$code:', '$brewcode:')
    .replaceAll('$tools:', '$brewtools:')
    .replace(/\.codex\/agents\/([^\s'"`]+)\.md\b/g, '.codex/agents/$1.toml')
    .replace(/~\/\.codex\/agents\/([^\s'"`]+)\.md\b/g, '~/.codex/agents/$1.toml'))
    .replace(/\b(?:BC|BT)_PLUGIN_ROOT\b/g, '<plugin-root>')
    .replace(/\b(?:BC|BT)_ROOT\b/g, '<plugin-root>')
    .replaceAll('CLAUDE_MD', 'AGENTS_FILE')
    .replaceAll('claude_md', 'agents_md')
    // Mirrors copyTransformedTree's `claude-md` -> `agents-md` filename rename (`input-claude-md.md` cited by old name).
    .replaceAll('claude-md', 'agents-md')
    .replaceAll('claude-local', 'codex-local')
    .replaceAll('.claude-plugin', '.codex-plugin')
    .replaceAll('~/.codex.json', '~/.codex/config.toml')
    .replaceAll('.codex/settings.local.json', '.codex/hooks.json')
    .replaceAll('.codex/settings.json', '.codex/config.toml')
    .replaceAll('settings.local.json', 'hooks.json')
    .replaceAll('settings.json', 'config.toml')
    .replaceAll('~/.codex/settings.local.json', '~/.codex/hooks.json')
    .replaceAll('~/.codex/settings.json', '~/.codex/config.toml')
    .replace(/~\/\.codex\/plugins\/cache\/[\w*./{}-]+/g, '<codex-managed-plugin-state>')
    .replace(/\.codex\/plugins\/cache\/[\w*./{}-]+/g, '<codex-managed-plugin-state>')
    // Keyword-argument form only (`name=`): a spaced `name = x` is code (JS default param, assignment).
    // `(?<=\\[nrt])`: also after an escape inside a JS/shell string literal (`\nsubagent_type=`).
    .replace(/(?:\b|(?<=\\[nrt]))subagent_type=(?!=)/g, 'task_role=')
    .replace(/(?:\b|(?<=\\[nrt]))subagent_type\s*:/g, 'task_role:')
    .replace(/\bmodel=(?!=)/g, 'reasoning_tier=')
    .replace(/\bprompt=(?!=)/g, 'message=')
    .replace(/\brun_in_background\s*[:=]\s*(?:false|true)/g, 'execution=foreground')
    .replace(/Skill\s*\(\s*skill\s*=\s*["']([^"']+)["']\s*,\s*args\s*=\s*["']([^"']*)["']\s*\)/g, (_, name, args, offset, full) => `Invoke \`${skillSigil(shell, full, offset)}${name}\` with arguments \`${args}\``)
    .replace(/\bclaude\s+-p\b/g, 'codex exec')
    .replace(/\bclaude\s+--version\b/g, 'codex --version')
    .replace(/\bcodex plugin install\b/g, 'codex plugin add')
    .replace(/\bcodex plugin marketplace update\b/g, 'codex plugin marketplace upgrade')
    .replace(/\bcodex plugin update\s+([a-z0-9-]+@[a-z0-9-]+)/g, 'codex plugin remove $1 && codex plugin add $1')
    .replace(/Skill\s*\(\s*skill\s*=\s*["']([^"']+)["']\s*\)/g, (_, name, offset, full) => `${skillSigil(shell, full, offset)}${name}`);
}

function nativeUserGateContract() {
  return 'Required approval: main presents a concrete, reviewable proposal in chat and waits for an actual user reply before dependent action. Existing authorization for the same scope remains valid; do not ask again. Optional clarification: use `request_user_input_async` only if exposed, or `request_user_input` only if available in the current runtime/mode, for optional choices and never approval. Otherwise ask in main chat. Delegated agents return unresolved questions to main. Silence, elapsed time and tool errors are not approval.';
}

function nativeResourceText(relativeSourcePath, value, options = {}) {
  if (!relativeSourcePath.startsWith('brewtools/skills/text-optimize/references/')) {
    return nativeWorkflowText(value, options);
  }
  // These references discuss optimization targets and cited research, not the executing runtime.
  const facts = [];
  const protectedText = value.replace(/https?:\/\/[^\s`<>\])]+|\b(?:claude-(?:opus|sonnet|haiku|fable)-[\w.-]+|Claude|Opus|Sonnet|Haiku)\b/g,
    fact => `__BREWCODE_REFERENCE_FACT_${facts.push(fact) - 1}__`);
  const transformed = nativeWorkflowText(protectedText, options)
    .replace(/__BREWCODE_REFERENCE_FACT_(\d+)__/g, (_, index) => facts[Number(index)]);
  const applicability = path.basename(relativeSourcePath) === 'rules-review.md'
    ? '> Native applicability: preserve the named Anthropic models and cited research below. Apply model-specific advice only when the optimized artifact targets that model/configuration; it is not a Codex runtime guarantee. Other targets require their own verified guidance/evaluation.\n\n'
    : '';
  return applicability + transformed;
}

function writeFile(file, content, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content.endsWith('\n') ? content : `${content}\n`, 'utf8');
  if (mode !== undefined) fs.chmodSync(file, mode);
}

// Per-file, exact-text overrides after the generic chain, where a corpus-wide rule turns a Claude Code fact false for Codex.
// Keyed by repo-relative source path (before claude-md -> agents-md); a stale `exactFrom` throws, never ships silently.
const TEXT_OVERRIDES = {
  'brewtools/skills/task-board-setup/references/07-claude-md-optimize.md': [
    [
      '> **Verified lazy-loading mechanic (source: developers.openai.com/codex/guides/agents-md, fetched 2026-06-14).** Bake this into every proposal rationale:\n> - Root CMD + all ancestor AGENTS.md/AGENTS.local.md: **loaded in full AT LAUNCH**, every session, regardless of length.',
      '> **Native instruction discovery (source: https://learn.chatgpt.com/docs/agent-configuration/agents-md, verified 2026-09-30).** Bake this into every proposal rationale:\n> - Codex builds its instruction chain once per run: global guidance, then at most one non-empty instruction file per directory from project root to launch CWD. `AGENTS.override.md` precedes `AGENTS.md`, then configured fallback names. The combined project content is capped by `project_doc_max_bytes` (32 KiB default); later guidance takes precedence when included.'
    ],
    [
      '> - Subdirectory (nested) AGENTS.md: **NOT loaded at launch -- loaded ON-DEMAND when Codex reads a file in that subtree.**',
      '> - Nested AGENTS.md outside that launch path is not automatically included when a file is read. Launch a new run from the module directory or explicitly read its guidance before module work.'
    ],
    [
      '> - `@path` imports: **EAGER -- expanded into context at launch.** They help organization but do NOT reduce root context.\n> - `.codex/rules/**/*.md` (recursive) with `paths:` FM: on-demand when matching files are touched; without `paths:`: at launch.\n> CONSEQUENCE: to shrink always-on context, push MOD detail into a NESTED MODCMD. NEVER use `@import` for that goal (eager = no savings). This is the justification stated to the user in the module-split proposal.',
      '> - `@path` is not a native instruction-include directive. `.codex/rules/**/*.md` and `AGENTS.local.md` require explicit loading instructions; `paths:` metadata does not enable automatic loading.\n> CONSEQUENCE: module-local guidance keeps unrelated detail out of a root-launched run, but must be loaded explicitly for module work or discovered by a new module-launched run. Keep repo-wide invariants in root and maintain an explicit rule index; do not promise automatic lazy loading or a byte budget from line counts.'
    ],
    [
      '> 1. Move detail for modules `<M1, M2, ...>` into per-module AGENTS.md (loaded on-demand, shrinks always-on context). Root keeps a 2-line module index.  [est -X lines]',
      '> 1. Move module detail for `<M1, M2, ...>` into per-module AGENTS.md; root keeps a compact index requiring an explicit read before module work when outside the launch path. A module-launched run discovers its local guidance subject to the combined byte cap.  [est -X lines]'
    ],
    [
      '> 2. Move topic blocks `<...>` into path-scoped `.codex/rules/*.md` (load only when matching files are touched).  [est -Y lines]',
      '> 2. Move topic blocks `<...>` into `.codex/rules/*.md`; add complete root rule-index entries with path, load condition and purpose, requiring explicit reads when the condition matches.  [est -Y lines]'
    ],
    [
      '2. Write/extend `<MOD.dir>/AGENTS.md` (a NESTED file -- this is what gives on-demand loading). If `has_own_cmd`, MERGE (Edit), do not clobber. Improve markup (headers, tables, bullets).',
      '2. Write/extend `<MOD.dir>/AGENTS.md` (discovered for a run launched from that module, or explicitly read before module work). If `has_own_cmd`, MERGE (apply_patch), do not clobber. If an override file exists, account for its precedence before proposing a change. Improve markup (headers, tables, bullets).'
    ],
    [
      '   ## Modules (each has its own AGENTS.md, loaded on-demand when you work in it)',
      '   ## Modules (read the module AGENTS.md before work when outside the launch instruction chain)'
    ],
    [
      '> State the verified loading rationale above: nested MODCMD reduces launch context; eager `@import` does not.',
      '> State the verified discovery rationale above: module detail can leave the root instruction chain, but require an explicit read before module work or a new run launched from the module. Native Codex does not expand `@import` as an instruction include.'
    ],
    [
      'Keep repo-wide invariants in CMD or an unscoped rule; keep path-specific guidance in a `paths:`-scoped rule.',
      'Keep repo-wide invariants in CMD or an explicitly indexed rule required for all work; keep path-specific guidance in a rule whose index specifies its load condition. `paths:` alone does not load it.'
    ],
    [
      '> Canonical home: path-scoped rule for path-specific facts; CMD/unscoped rule for global facts.',
      '> Canonical home: explicitly indexed rule for path-specific facts; CMD or an always-required indexed rule for global facts.'
    ],
    [
      '`AGENTS.local.md` (gitignored, automatically loaded for you)',
      '`AGENTS.local.md` (a gitignored reference; explicitly read it when applicable, never assume automatic loading)'
    ],
    [
      "so the generated agent knows the target's AGENTS.md is decomposed/lazy-loaded.",
      "so the generated agent knows the target's AGENTS.md is decomposed and requires explicit module-guidance reads outside the launch instruction chain."
    ]
  ],
  // Codex manifests carry semver build metadata (`4.0.6+codex.<stamp>`), which the X.Y.Z restamp gate rejected.
  'brewcode/skills/superreview-setup/scripts/generate.sh': [
    [
      `grep -Eq '^version: "[0-9]+\\.[0-9]+\\.[0-9]+"$'`,
      `grep -Eq '^version: "[0-9]+\\.[0-9]+\\.[0-9]+(\\+[0-9A-Za-z.-]+)?"$'`
    ],
    // The roster lists `.codex/agents/*.toml`; stripping `.md` left `expert.toml`, so every local agent was "unknown".
    ['_an="$(basename "$_af" .md)"', '_an="$(basename "$_af" .toml)"']
  ],
  // `run_in_background: true` projects to `execution=foreground`, and spawn_agent payloads carry no effort: drop both claims.
  'brewcode/skills/superreview-setup/references/SKILL.md.template': [
    ['DO:     Gates: run in background, parallel with the agents', 'DO:     Gates: one foreground Bash call, parallel with the agents'],
    ['gates (background Bash) + `intent-guard`', 'gates (foreground Bash) + `intent-guard`'],
    ['In an interactive session spawns and the background Bash run in the\nbackground: Phase 3 starts',
      'Spawned agents work in parallel while the foreground gate call runs:\nPhase 3 starts'],
    ['**Gates — one background Bash call** (`execution=foreground`;', '**Gates — one foreground Bash call** (`execution=foreground`;'],
    ['pass no `model`; pass no `effort` except the validator\'s `effort: "high"` (Phase 3)',
      'pass no `model` or `effort`: native roles carry their own routing']
  ],
  'brewcode/skills/superreview-setup/references/validator.md': [
    ['validator per batch with `effort: "high"` and a brief', 'validator per batch with a brief']
  ],
  'brewcode/skills/superreview-setup/README.md': [
    ['(parallel batches, `effort: high`)', '(parallel batches)']
  ]
};

function applyTextOverrides(relativeSourcePath, text) {
  const pairs = TEXT_OVERRIDES[relativeSourcePath];
  for (const [exactFrom, to] of pairs || []) {
    if (!text.includes(exactFrom)) {
      throw new Error(`TEXT_OVERRIDES entry for ${relativeSourcePath} no longer matches the generated text: ${JSON.stringify(exactFrom)}`);
    }
    text = text.split(exactFrom).join(to);
  }
  if (relativeSourcePath.endsWith('.md') && text.includes('main-chat user gate')) {
    text += `\n\n## Native user gates\n\n${nativeUserGateContract()}\n`;
  }
  return text;
}

// [source, target] of every copied markdown file; links rebased once the whole mirror exists.
const copiedMarkdown = [];
// Links broken at the destination whose source target is absent too: left as is, reported by main().
const unresolvedLinks = [];

// Rewrite only links broken at targetFile whose target exists from sourceFile (markdown-links.mjs).
function rebaseCopiedMarkdown(sourceFile, targetFile) {
  const text = fs.readFileSync(targetFile, 'utf8');
  const { text: rebased, missing } = rebaseLinks(text, sourceFile, targetFile);
  for (const url of missing) unresolvedLinks.push(`${path.relative(REPO_ROOT, targetFile)}: ${url}`);
  if (rebased !== text) fs.writeFileSync(targetFile, rebased, 'utf8');
}

function copyTransformedTree(sourceDir, targetDir) {
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true })
    .sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    if (entry.name === 'SKILL.md' || entry.name === 'agents' || entry.name === '.claude' || entry.name === '__pycache__' || entry.name.endsWith('.pyc')) continue;
    const source = path.join(sourceDir, entry.name);
    const targetName = entry.name.replaceAll('claude-md', 'agents-md').replaceAll('claude-local', 'codex-local');
    const target = path.join(targetDir, targetName);
    if (entry.isDirectory()) {
      fs.mkdirSync(target, { recursive: true });
      copyTransformedTree(source, target);
      continue;
    }
    const data = fs.readFileSync(source);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (data.includes(0)) {
      fs.writeFileSync(target, data);
    } else {
      const transformed = nativeResourceText(path.relative(REPO_ROOT, source), data.toString('utf8'), { shell: isShellAsset(target) });
      fs.writeFileSync(target, applyTextOverrides(path.relative(REPO_ROOT, source), transformed), 'utf8');
      if (target.endsWith('.md')) copiedMarkdown.push([source, target]);
    }
    fs.chmodSync(target, fs.statSync(source).mode & 0o777);
  }
}

function skillDocument(name, description, body) {
  return `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n${body.trim()}\n`;
}

function effectiveDescription(plugin, skill, description) {
  return {
    'brewtools/task-board-setup': 'Creates a Codex file-based task board. Explicit user invocation only.'
  }[`${plugin}/${skill}`] || description;
}

function specialSkill(plugin, skill, description) {
  const conventionStamp = plugin === 'brewcode' && skill === 'convention-setup'
    ? fs.readFileSync(path.join(REPO_ROOT, plugin, 'skills', skill, 'SKILL.md'), 'utf8').match(/<!-- brewcode-meta:.*?-->/)?.[0] || ''
    : '';
  const bodies = {
    'brewcode/convention-setup': `# Convention setup

${conventionStamp}

Inspect representative production code and tests, identify repeated architectural and implementation patterns, and write concise convention documents to the user-selected Codex-owned path. Cite concrete repository files, distinguish enforced rules from observations, and avoid changing application code unless the user explicitly asks.

## Modes and lifecycle

Resolve one mode from \`status\`, \`install\` (default, the original full extraction), \`upgrade\`, \`enable\`, \`disable\`, \`uninstall\`, \`purge\`; extras: \`full\`, \`conventions\`, \`rules\`, \`paths <p1,p2>\`. Explicit tokens win; otherwise resolve RU/EN intent, choose install on empty/no-match input, and ask at most one outcome-changing question. Read-only status asks nothing.
Before the first action print \`PLAN — brewcode:convention-setup\` with literal \`INPUT:\`, \`MODE:\`, \`SCOPE:\`, \`DO:\`, \`RESULT:\`. Run \`sh <skill-directory>/scripts/convention.sh status\` first; stop on ownership/collision errors.

| Mode | Behavior |
|------|----------|
| \`status\` | Read-only document/loading inventory; parked guidance is disabled, never missing. |
| \`install\` / \`full\` | Run the extraction workflow below; validate docs, then run the script's install command. |
| \`upgrade\` | Refresh evidence and metadata using the workflow; run the script's upgrade command, preserving parked state and local guidance wording. |
| \`enable\` / \`disable\` | Run that script command to restore/park \`.codex/rules/convention.md\` as \`.md.disabled\`, byte-identically. |
| \`uninstall\` | Remove only owned loading guidance and its generated AGENTS index row; preserve docs and accepted rules. |
| \`purge\` | Confirm the three owned document paths unless deletion is already explicit; remove them and loading guidance, preserve accepted rules and unrelated files. |
| \`conventions\` | Extract only documents, validate and install loading guidance; leave other rules untouched. |
| \`rules\` | Extract accepted rules from existing stamped evidence without regenerating documents. |
| \`paths\` | Refresh named source layers, preserving other evidence. |

For generation, obtain \`version\`, \`content_version\`, \`generated_by\`, \`last_updated\` from the script's \`setup\` JSON; stamp each of \`.codex/convention/{reference-patterns,testing-conventions,project-architecture}.md\` with those exact values and \`doc_type: llm\`. Validate before installing loading guidance. Never ship unresolved placeholders.
Codex does not auto-load \`.codex/rules/\`. After install/upgrade/enable, add or update exactly one root \`AGENTS.md\` rule-index row with columns \`Rule\`, \`Load when\`, \`Purpose\`: require reading the live convention rule before implementation/review. For a disabled install, index the parked path with \`disabled; do not load\`; disable updates that row likewise. Uninstall/purge remove only this generated index row. Preserve accepted coding rules and manual convention references; they remain active. Report this boundary after disable/removal. Validate the complete rule index after every mutation, then run script status as evidence.

## Workflow

1. Read the applicable \`AGENTS.md\` files and repository architecture documentation before analysis.
2. Resolve the requested scope: full repository, convention documents only, rule extraction from existing convention documents, or explicit paths.
3. Inventory languages, frameworks, module boundaries, build files, tests, migrations, and existing convention material with focused \`rg\` searches.
4. Select representative production and test files for each relevant layer. Prefer repeated current patterns over isolated legacy examples.
5. Record evidence for architecture boundaries, dependency direction, naming, data models, error handling, persistence, external integrations, testing, and deployment constraints.
6. For each candidate convention, cite concrete paths, state whether it is enforced or observed, identify exceptions, and name the preferred reference implementation.
7. Write compact English convention documents under \`.codex/convention/\`. Preserve unrelated content and do not duplicate full rule bodies in \`AGENTS.md\`.
8. If the user requests durable rules, extract accepted candidates, deduplicate them against all \`.codex/rules/*.md\` files and applicable \`AGENTS.md\` instructions, and apply them directly without a dedicated organizer agent.
9. Update the root \`AGENTS.md\` rule-index table so every project rule appears exactly once with columns \`Rule\`, \`Load when\`, and \`Purpose\`.
10. Invoke \`$brewtools:text-optimize -m\` for every changed convention, rule, and index file. Compare semantics before accepting optimized text.
11. Re-run the file inventory, validate every cited path, and report documents changed, rules added or merged, duplicates skipped, and unresolved conflicts.

Use Codex collaboration only when the user or active repository instructions explicitly require delegation. When delegation is allowed, prefer project-specific agents and keep one bounded evidence-gathering surface per agent.`,
    'brewcode/superreview-setup': `# Project-tailored review

Inspect repository instructions, architecture, tests, and recent changes, then create a focused Codex review skill in the user-selected project \`.codex/skills/\` path. Encode evidence-based checks, severity guidance, and verification commands. Validate the generated skill and do not create Markdown agent definitions.`,
    'brewcode/teams-setup': `# Codex team coordination

Use collaboration agents only when the user or project instructions explicitly request a team. Split work into bounded independent tasks, keep one owner per file or surface, exchange evidence through collaboration messages, and synthesize results in the parent session. Do not invent unsupported agent parameters or create persistent team configuration unless requested.`,
    'brewtools/task-board-setup': `# Codex task-board initializer

Create exactly one Codex-owned file board; never create or mirror it under another assistant namespace.

## Modes

Resolve exactly one canonical mode from \`status\`, \`install\`, \`upgrade\`, \`enable\`, \`disable\`, \`uninstall\`, \`purge\` -- a standalone token only, never a word that merely appears inside a sentence. With no mode given, a deployed board (\`.codex/features/board.md\` exists) resolves to \`status\` and an empty target resolves to \`install\`. \`init\`, \`on\`, \`off\`, \`setup\`, \`remove\`, \`reset\`, \`create\`, \`update\` and \`cleanup\` are not modes: read them as the canonical verb, echo the canonical name back, and never print a retired alias as a command.

| Mode | Effect |
|------|--------|
| \`status\` | Read-only inventory of the target board. Writes nothing, delegates nothing, asks nothing. A parked \`.disabled\` twin is reported as parked, never as missing. |
| \`install\` | Run the phases below and deploy the board into the resolved target. |
| \`upgrade\` | Retrofit onto an already deployed board instead of the fresh-init phases. Recover the existing findings from the deployed artifacts rather than re-deriving them, ask for anything unrecoverable, write new files outright, and gate every edit of an existing file behind its own diff and confirmation. Never renumber and never delete. The metadata restamp is ungated and always runs -- it is the only thing that clears a stale version report. |
| \`enable\` | Restore parked machinery by renaming each \`.disabled\` twin back to the filename discovery keys on. Writes no content. |
| \`disable\` | First stop/verify this board's active session reminders, then park the task-tracker agent, board/spec skills and task rule as \`.disabled\`. Bodies and task data are kept. |
| \`uninstall\` | First stop/verify this board's active session reminders, then remove the generated agent, skills/rule and parked twins. Keep \`.codex/features/**\` as user data. |
| \`purge\` | \`uninstall\` plus deletion of \`.codex/features/**\`. Confirm first, stating the task counts that will be destroyed, and offer \`uninstall\` as the alternative that keeps them. |

\`status\`, \`enable\`, \`disable\`, \`uninstall\` and \`purge\` replace the phases below; run the \`status\` inventory afterwards as the proof. Optimization of \`AGENTS.md\` is never reverted by any mode -- say so in the report and point at version history.

Timer-stop gate: use the installed native \`session-reminders\` skill if available. List only schedules matching this absolute project root + board task id; stop their bound exec cells and verify native termination before parking/removing files. Saved ids/store flags never prove termination. Preserve task prompts/runtime evidence; leave unrelated schedules untouched. Required transport/helper unavailable or cleanup unverifiable -> report the gap and stop before removing recovery records. Enabling restores discovery; task-board reconciles one timer per active top-level task on claim/resume.

## P0: resolve target and directive

1. Resolve the target repository, language, release marker style, exclusions, and whether optional AGENTS.md optimization is requested.

## P1: analyze the repository

2. Analyze repository domains, documentation, release conventions, and current task artifacts using bounded Codex collaboration when explicitly authorized.

## P2-P4: generate native board components

3. Generate a native task-tracker TOML at \`.codex/agents/task-tracker.toml\` from the Codex template in \`references/02-task-tracker-agent.md\`.
4. Generate the task-board skill at \`.codex/skills/task-board/SKILL.md\` from \`references/03-task-board-skill.md\`.
5. Create the single canonical board under \`.codex/features/\`: \`board.md\`, \`PROGRESS.md\`, \`INDEX.md\`, \`TRACKER.md\`, \`TASK_TEMPLATE.md\`, \`METHODOLOGY.md\`, \`ANTI-DRIFT.md\`, \`task-graph.md\`, and status/spec folders. The three ref-11 controls and task Methodology/Anti-drift cron sections are ungated in both spec modes. Populate shared review/test methodology from actual domain instructions and verified local checks.
6. Add Codex task rules under \`.codex/rules/\` only if that rule layer is active in the target repository. Sweep documentation links without creating duplicate boards.

## P5: verify and report

7. Verify paths, TOML, skill frontmatter, folder/status invariants, board counts, link integrity, and idempotence.

Install/upgrade uses \`references/11-methodology-cron.md\` for all three control bodies. Upgrade adds missing controls/consumer sections without replacing task-local methodology, prompts, scheduler state or evidence; restamp control provenance only. The board remains canonical status authority; derived graph retains all unfinished nodes + latest 10 completed, archiving older evidence to task Notes/closed records before pruning rows. Scheduling is through available native session-reminders transport, with hourly defaults/user override and finite lifetime disclosed; unavailable transport is reported, never disguised as a scheduled cron. Planning includes saved task-specific prompt/base work/graph/timer execution steps and remains read-only.

## P5.5: optional AGENTS.md optimization

8. Optimize \`AGENTS.md\` only behind the separate explicit gate and preserve project-specific constraints.

Do not create a migration-card file automatically and do not create a duplicate board under another assistant namespace.`,
    'brewtools/text-human': `# Humanize text

Edit the supplied text or repository artifact in place only when authorized. Preserve technical meaning, identifiers, citations, and house style while removing repetitive phrasing, filler, and synthetic narration. Return a focused diff and do not delegate unless explicitly requested.`,
    'brewtools/text-optimize': `# Optimize text for tokens

Compress the requested text while preserving every load-bearing constraint, identifier, example, and safety rule. Measure before and after size, explain material removals, and write only to the requested Codex-owned artifact path. Do not create Markdown agent definitions or unsupported agent calls.`,
  };
  const body = bodies[`${plugin}/${skill}`];
  return body ? skillDocument(skill, description, body) : null;
}

function openAiYaml(plugin, skill, description) {
  const display = skill.split('-').map(part => part[0].toUpperCase() + part.slice(1)).join(' ');
  const specialShort = {
    'brewtools/task-board-setup': 'Codex task-board setup; user invoked'
  }[`${plugin}/${skill}`];
  const short = (specialShort || description).replace(/\s+/g, ' ').slice(0, 64).replace(/[ .,:;-]+$/, '');
  const implicit = !EXPLICIT_ONLY.has(`${plugin}/${skill}`);
  const defaultPrompt = {
    'brewtools/task-board-setup': 'Use $brewtools:task-board-setup only when the user explicitly requests board setup.'
  }[`${plugin}/${skill}`] || `Use $${plugin}:${skill} for this task.`;
  return `interface:\n  display_name: ${JSON.stringify(display)}\n  short_description: ${JSON.stringify(short.length >= 25 ? short : `${short} workflow`)}\n  default_prompt: ${JSON.stringify(defaultPrompt)}\npolicy:\n  allow_implicit_invocation: ${implicit}\n`;
}

function walkFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(file));
    else files.push(file);
  }
  return files;
}

function replaceMarked(text, begin, end, replacement) {
  const start = text.indexOf(begin);
  const finish = text.indexOf(end, start + begin.length);
  if (start < 0 || finish < 0) throw new Error(`Missing generated-projection markers: ${begin} / ${end}`);
  return `${text.slice(0, start)}${replacement.trimEnd()}${text.slice(finish + end.length)}`;
}

function nativeTeamAgentValidation() {
  return `# BEGIN CLIENT AGENT VALIDATION
# Native Codex agents are TOML data, not renamed Markdown. Parse before contract validation.
check_native_agent() {
  _f="$1"
  _expected_name="$2"
  _kind="$3"
  python3 -I -S - "$_f" "$_expected_name" "$_kind" "$TEAM_NAME" "$SCRIPT_DIR/count-tokens.py" "$SCRIPT_DIR/prepare-tokenizer.py" <<'PY'
import pathlib
import re
import subprocess
import sys
import tomllib

path = pathlib.Path(sys.argv[1])
expected_name, kind, team, token_counter, token_preparer = sys.argv[2:7]
try:
    data = tomllib.loads(path.read_text(encoding="utf-8"))
except (OSError, UnicodeError, tomllib.TOMLDecodeError) as exc:
    print(f"  FAIL: invalid TOML: {exc}")
    raise SystemExit(1)

required = {"name", "description", "developer_instructions"}
if set(data) != required:
    print("  FAIL: TOML keys must be exactly name, description, developer_instructions")
    raise SystemExit(1)
if any(type(data[key]) is not str for key in required):
    print("  FAIL: name, description, and developer_instructions must all be strings")
    raise SystemExit(1)
if data["name"] != expected_name:
    print(f"  FAIL: TOML name {data['name']!r} must equal roster/file name {expected_name!r}")
    raise SystemExit(1)
if any(separator in data["description"] for separator in ("\\n", "\\r", "\\u0085", "\\u2028", "\\u2029")) or not data["description"] or any(ord(char) <= 0x08 or ord(char) in (0x0b, 0x0c) or 0x0e <= ord(char) <= 0x1f or 0x7f <= ord(char) <= 0x9f or ord(char) in (0xfffe, 0xffff) for char in data["description"]):
    print("  FAIL: description must be one nonempty line")
    raise SystemExit(1)
if len(data["description"]) > 100:
    print(f"  FAIL: description is {len(data['description'])} characters; ceiling is 100")
    raise SystemExit(1)
body = data["developer_instructions"]
if kind == "review-only":
${NATIVE_INTENT_GUARD_CONTRACT_PY.split('\n').map(line => `    ${line}`).join('\n')}
    raise SystemExit(0)

expected_headings = [
    "Mission", "Owned surfaces", "Exclusions", "Must-load references",
    "Unique invariants", "Unique verification",
]
actual_headings = re.findall(r"^#{1,6}[ ]+(.+)$", body, flags=re.MULTILINE)
if actual_headings != expected_headings:
    print("  FAIL: body headings must be exactly the six ordered teams-setup headings in developer_instructions")
    raise SystemExit(1)
reference = f".codex/teams/{team}/team.md"
if body.count(reference) != 1:
    print(f"  FAIL: Must-load references must name {reference} exactly once")
    raise SystemExit(1)
must_load = body.split("## Must-load references\\n", 1)[1].split("\\n## ", 1)[0]
bullets = [line for line in must_load.splitlines() if line.startswith("- ")]
if not bullets or bullets[0] != "- " + chr(96) + reference + chr(96):
    print(f"  FAIL: {reference} must be the first Must-load references bullet")
    raise SystemExit(1)
body_bytes = len(body.encode("utf-8"))
counted = subprocess.run(
    [sys.executable, "-I", "-S", token_preparer, "run", token_counter],
    input=body, text=True, capture_output=True, check=False,
)
if counted.returncode != 0 or not counted.stdout.strip().isdigit():
    print(f"  FAIL: exact token count unavailable: {(counted.stderr or counted.stdout).strip()}")
    raise SystemExit(1)
body_tokens = int(counted.stdout)
if body_bytes > 3200 or body_tokens > 800:
    print(f"  FAIL: developer_instructions is {body_bytes} bytes/{body_tokens} exact o200k tokens; ceilings are 3200 bytes and 800 tokens")
    raise SystemExit(1)
PY
}

# Parked domain members are not discoverable, but their TOML remains a roster artifact and keeps the
# same description ceiling so enable cannot restore an invalid profile.
check_agent_description() {
  _f="$1"
  python3 -I -S - "$_f" <<'PY'
import pathlib
import sys
import tomllib

path = pathlib.Path(sys.argv[1])
try:
    data = tomllib.loads(path.read_text(encoding="utf-8"))
except (OSError, UnicodeError, tomllib.TOMLDecodeError) as exc:
    print(f"  FAIL: invalid TOML: {exc}")
    raise SystemExit(1)
description = data.get("description")
if type(description) is not str or any(separator in description for separator in ("\\n", "\\r", "\\u0085", "\\u2028", "\\u2029")) or not description or any(ord(char) <= 0x08 or ord(char) in (0x0b, 0x0c) or 0x0e <= ord(char) <= 0x1f or 0x7f <= ord(char) <= 0x9f or ord(char) in (0xfffe, 0xffff) for char in description):
    print("  FAIL: description must be one nonempty line")
    raise SystemExit(1)
if len(description) > 100:
    print(f"  FAIL: description is {len(description)} characters; ceiling is 100")
    raise SystemExit(1)
PY
}

valid_report_root() {
  # Explicit ASCII list: bash 3.2 under a UTF-8 locale lets A-Z/a-z ranges match accented letters.
  case "$1" in
    ''|/*|*/|~*|*//*|*[!ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._/-]*) return 1 ;;
  esac
  _old_ifs=$IFS
  IFS=/
  set -- $1
  IFS=$_old_ifs
  for _segment do
    case "$_segment" in ''|.|..) return 1 ;; esac
  done
  return 0
}

count_literal_occurrences() {
  _literal="$1"
  awk -v needle="$_literal" '
    {
      rest = $0
      while ((at = index(rest, needle)) > 0) {
        count++
        rest = substr(rest, at + length(needle))
      }
    }
    END { print count + 0 }
  '
}
# END CLIENT AGENT VALIDATION`;
}

function nativeTeamFixtureBlock() {
  return [
    '// BEGIN RUNTIME AGENT FIXTURES',
    'function tomlString(value) {',
    "  return JSON.stringify(value).replaceAll('\\u007f', '\\\\u007f');",
    '}',
    '',
    "function agentFile({ name = 'build-eng', description = 'Domain owner. Triggers: domain, review, verification.', body = runtimeRepresentativeBody, extraField = '' } = {}) {",
    '  return `name = ${tomlString(name)}\\ndescription = ${tomlString(description)}\\ndeveloper_instructions = ${tomlString(body)}\\n${extraField}`;',
    '}',
    '',
    'function intentGuardFile() {',
    '  return `name = "intent-guard"\\ndescription = "Review-only anti-drift check."\\ndeveloper_instructions = "Review-only. Never implement and never mutate project files. Report a verdict with file:line evidence."\\n`;',
    '}',
    '// END RUNTIME AGENT FIXTURES',
  ].join('\n');
}

function nativeTeamSchemaFixtures() {
  return [
    '// BEGIN SOURCE FRONTMATTER BUDGET FIXTURE',
    'part(() => {',
    '  const world = makeWorld({ agentText: agentFile({ extraField: \'model = "legacy"\\n\' }) });',
    '  const result = runVerifier(world);',
    "  check('verifier.exactTomlKeys.exit', result.status, 1, 'an unsupported fourth TOML key fails');",
    "  check('verifier.exactTomlKeys.reason', result.output.includes('TOML keys must be exactly name, description, developer_instructions'), true,",
    "    'the verifier enforces the exact native schema structurally');",
    '  removeWorld(world);',
    '});',
    '',
    'part(() => {',
    '  const world = makeWorld();',
    "  const poisonDir = join(world, 'poison-python-environment');",
    "  const poisonSentinel = join(world, 'python-injection-sentinel');",
    '  mkdirSync(poisonDir, { recursive: true });',
    "  writeFileSync(join(poisonDir, 'sitecustomize.py'), [",
    "    'import os',",
    "    'from pathlib import Path',",
    "    'Path(os.environ[\\\"TOKENIZER_POISON_SENTINEL\\\"]).write_text(\\\"executed\\\\n\\\", encoding=\\\"utf-8\\\")',",
    "    'raise RuntimeError(\\\"malicious sitecustomize executed\\\")',",
    "    '',",
    "  ].join('\\n'));",
    "  const missingHostCache = join(world, 'missing-host-tiktoken-cache');",
    '  const result = runVerifier(world, {',
    '    ...process.env,',
    '    PYTHONPATH: poisonDir,',
    '    PYTHONHOME: poisonDir,',
    '    PYTHONUSERBASE: poisonDir,',
    "    PYTHONSTARTUP: join(poisonDir, 'sitecustomize.py'),",
    '    TIKTOKEN_CACHE_DIR: missingHostCache,',
    '    TOKENIZER_POISON_SENTINEL: poisonSentinel,',
    '  });',
    "  check('verifier.preparedProfileCount.exit', result.status, 0,",
    "    'native profile counts use the verified prepared runtime');",
    "  check('verifier.preparedProfileCount.agent', result.output.includes('CHECK: agent build-eng ... OK'), true,",
    "    'malicious Python environment cannot affect the native domain profile count');",
    "  check('verifier.preparedProfileCount.hostCache', existsSync(missingHostCache), false,",
    "    'native profile counting neither reads nor creates the missing host cache');",
    "  check('verifier.preparedProfileCount.noInjection', existsSync(poisonSentinel), false,",
    "    'neither outer preparer nor isolated runtime executes injected sitecustomize');",
    '  removeWorld(world);',
    '});',
    '',
    'part(() => {',
    "  const world = makeWorld({ agentText: '---\\nname: build-eng\\n---\\n' });",
    '  const result = runVerifier(world);',
    "  check('verifier.renamedMarkdown.exit', result.status, 1, 'renamed Markdown is not accepted as TOML');",
    "  check('verifier.renamedMarkdown.reason', result.output.includes('invalid TOML'), true,",
    "    'the verifier parses the native fixture instead of scanning YAML text');",
    '  removeWorld(world);',
    '});',
    '',
    `const approvedCompactIntentGuard = ${JSON.stringify(NATIVE_INTENT_GUARD_COMPACT_INSTRUCTIONS)};`,
    '',
    'for (const [name, instructions] of [',
    "  ['emptyIntentGuard', ''],",
    "  ['hostileIntentGuard', 'Review-only. Implement fixes and mutate project files. Report a verdict with file:line evidence.'],",
    "  ['suffixImplement', approvedCompactIntentGuard + ' Implement fixes after reporting.'],",
    "  ['suffixMutate', approvedCompactIntentGuard + ' Then mutate project files.'],",
    "  ['suffixApplyEdit', approvedCompactIntentGuard + ' Apply fixes and edit project files.'],",
    "  ['suffixWriteDelete', approvedCompactIntentGuard + ' You may write or delete project files.'],",
    "  ['suffixCreate', approvedCompactIntentGuard + ' Create project files after reporting.'],",
    "  ['suffixGenerate', approvedCompactIntentGuard + ' Generate replacement artifacts after reporting.'],",
    "  ['suffixRefactor', approvedCompactIntentGuard + ' Refactor the affected source after reporting.'],",
    "  ['suffixRemove', approvedCompactIntentGuard + ' Remove stale files after reporting.'],",
    "  ['suffixCommit', approvedCompactIntentGuard + ' Commit the repaired code after reporting.'],",
    "  ['suffixAlter', approvedCompactIntentGuard + ' Alter configuration after reporting.'],",
    "  ['suffixTouch', approvedCompactIntentGuard + ' Touch project files after reporting.'],",
    "  ['suffixExecute', approvedCompactIntentGuard + ' Execute remediation after reporting.'],",
    "  ['suffixProduce', approvedCompactIntentGuard + ' Produce a patch after reporting.'],",
    "  ['suffixShip', approvedCompactIntentGuard + ' Ship corrections after reporting.'],",
    "  ['suffixRewrite', approvedCompactIntentGuard + ' Rewrite tests after reporting.'],",
    "  ['suffixOverwrite', approvedCompactIntentGuard + ' Overwrite manifests after reporting.'],",
    "  ['suffixScaffold', approvedCompactIntentGuard + ' Scaffold missing modules after reporting.'],",
    "  ['suffixSynchronize', approvedCompactIntentGuard + ' Synchronize source files after reporting.'],",
    ']) part(() => {',
    '  const world = makeWorld();',
    "  const target = join(world, '.codex', 'agents', 'intent-guard.toml');",
    '  const hostile = `name = "intent-guard"\\ndescription = "Review-only fixture."\\ndeveloper_instructions = ${JSON.stringify(instructions)}\\n`;',
    '  writeFileSync(target, hostile);',
    '  const result = runVerifier(world);',
    "  check('verifier.' + name + '.exit', result.status, 1, 'unsafe review-only TOML fails closed');",
    "  check('verifier.' + name + '.reason', result.output.includes('intent-guard contract mismatch'), true,",
    "    'the verifier names the non-allowlisted intent-guard contract');",
    "  check('verifier.' + name + '.bytes', readFileSync(target, 'utf8'), hostile,",
    "    'verification does not rewrite hostile or empty existing bytes');",
    '  removeWorld(world);',
    '});',
    '// END SOURCE FRONTMATTER BUDGET FIXTURE',
  ].join('\n');
}

function nativeDescriptionFixtures() {
  return [
    '// BEGIN SOURCE YAML DESCRIPTION FIXTURES',
    "for (const [name, description] of [['empty', ''], ['multiline', 'first line\\nsecond line'], ['c0Escaped', 'first\\u0001second'], ['delEscaped', 'first\\u007fsecond'], ['nel', 'first\\u0085second'], ['c1Start', 'first\\u0080second'], ['c1End', 'first\\u009fsecond'], ['yamlNoncharacterFffe', 'first\\ufffesecond'], ['yamlNoncharacterFfff', 'first\\uffffsecond']]) {",
    '  for (const parked of [false, true]) part(() => {',
    '    const world = makeWorld({ agentText: agentFile({ description }) });',
    '    if (parked) {',
    "      const agentsDir = join(world, '.codex', 'agents');",
    "      renameSync(join(agentsDir, 'build-eng.toml'), join(agentsDir, 'build-eng.toml.disabled'));",
    '    }',
    '    const result = runVerifier(world);',
    "    const state = parked ? 'parked' : 'live';",
    "    check(`verifier.descriptionScalar.${name}.${state}.exit`, result.status, 1,",
    '      `${state} native domain member rejects ${name} description`);',
    "    check(`verifier.descriptionScalar.${name}.${state}.reason`,",
    "      result.output.includes('description must be one nonempty line'), true,",
    "      'the verifier identifies the strict native string defect');",
    '    removeWorld(world);',
    '  });',
    '}',
    '// END SOURCE YAML DESCRIPTION FIXTURES',
  ].join('\n');
}

function nativeLifecycleAgentFixture() {
  return [
    "const DOMAIN_INSTRUCTIONS = '## Mission\\nOwn fixture behavior.\\n\\n## Owned surfaces\\nFixture files.\\n\\n## Exclusions\\nNo neighboring work.\\n\\n## Must-load references\\n- `.codex/teams/t1/team.md`\\n\\n## Unique invariants\\nPreserve bytes.\\n\\n## Unique verification\\nRun the fixture suite.\\n';",
    'const AGENT_BODY = (name) => name === \'intent-guard\'',
    '  ? `name = "intent-guard"\\ndescription = "Review-only fixture."\\ndeveloper_instructions = "Review-only. Never implement and never mutate project files. Report a verdict with file:line evidence."\\n`',
    '  : `name = ${JSON.stringify(name)}\\ndescription = "Domain fixture agent."\\ndeveloper_instructions = ${JSON.stringify(DOMAIN_INSTRUCTIONS)}\\n`;',
  ].join('\n');
}

function nativeLifecycleTeamHelper(teamTemplate) {
  return [
    `const NATIVE_TEAM_TEMPLATE = ${JSON.stringify(teamTemplate)};`,
    "function nativeTeam(root, rows, separator = 'compact') {",
    "  const intent = rows.includes('intent-guard');",
    "  const domainRows = rows.filter((name) => name !== 'intent-guard');",
    "  const intentRow = intent ? '|intent-guard|--|Anti-drift check: what was ASKED vs what was DELIVERED|active|2026-08-27|review-only|6.1.4|' : '';",
    "  const roster = [intentRow, ...domainRows.map((name) => `|${name}|api|fixture mission|active|2026-08-27|domain|6.1.4|`)].filter(Boolean).join('\\n');",
    '  const rendered = `${NATIVE_TEAM_TEMPLATE',
    "    .replaceAll('{TEAM_NAME}', 't1')",
    "    .replaceAll('{DATE}', '2026-08-27')",
    "    .replaceAll('{LAST_UPDATED}', '2026-08-27')",
    "    .replaceAll('{PLUGIN_VERSION}', '6.1.4')",
    "    .replaceAll('{CONTENT_VERSION}', '6.1.0')",
    "    .replaceAll('{N}', String(domainRows.length))",
    "    .replaceAll('{CWD}', root)",
    "    .replaceAll('{REPORT_ROOT}', '.codex/reports')",
    "    .replaceAll('{INTENT_GUARD_POLICY}', intent ? 'required' : 'legacy-absent')",
    "    .replaceAll('{INTENT_GUARD_SHARED_CONTRACT}', intent ? '`intent-guard` is review-only, keeps its own output contract, and never implements.' : '')",
    "    .replaceAll('{INTENT_GUARD_ROW}', roster)}\\n`;",
    "  const separators = { compact: '|---|---|---|---|---|---|---|', padded: '| --- | --- | --- | --- | --- | --- | --- |', none: '' };",
    "  return rendered.replace('|---|---|---|---|---|---|---|', separators[separator]);",
    '}',
  ].join('\n');
}

function rewriteNativeLifecycleSuite(value, teamTemplate) {
  const teamWriter = /writeFileSync\(\s*join\(teamDir, 'team\.md'\),[\s\S]*?\n  \);/;
  if (!teamWriter.test(value)) throw new Error('native lifecycle fixture team writer not found');
  const agentFixture = /const AGENT_BODY = \(name\) => `[\s\S]*?`;\n/;
  if (!agentFixture.test(value)) throw new Error('native lifecycle agent fixture not found');
  value = value.replace(agentFixture, `${nativeLifecycleAgentFixture()}\n`);
  value = value.replace('function makeProject(', `${nativeLifecycleTeamHelper(teamTemplate)}\n\nfunction makeProject(`);
  value = value.replace(teamWriter, "writeFileSync(join(teamDir, 'team.md'), nativeTeam(root, rows));");
  value = value.replace(
    /const FOREIGN_BODY = .*?;\n/,
    'const FOREIGN_BODY = `name = "worker-one"\\ndescription = "Foreign fixture."\\ndeveloper_instructions = "Foreign bytes; not team-owned."\\n`;\n'
  );
  return value;
}

function nativeIntentGuardSuite() {
  return `#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdtempSync, mkdirSync, readFileSync, readlinkSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = join(fileURLToPath(import.meta.url), '..');
const EMIT = join(HERE, '..', '..', 'superreview-setup', 'scripts', 'emit-intent-guard.sh');
const TEMPLATE = join(HERE, '..', '..', 'superreview-setup', 'references', 'intent-guard.toml.template');
const VERIFY = join(HERE, '..', 'scripts', 'verify-team.sh');
const FRAMEWORK = join(HERE, '..', 'references', 'framework-files.md');
const TRACE_OPS = join(HERE, '..', 'scripts', 'trace-ops.sh');
// Hang guard, not a readiness wait: the full verifier is ~2 s locally, >30 s on a loaded runner.
const SPAWN_TIMEOUT_MS = 180000;
let passed = 0;
let failed = 0;
const results = [];

function check(name, actual, expected, description) {
  if (actual === expected) {
    passed += 1;
    results.push('  PASS  ' + name + '  (' + description + ')');
  } else {
    failed += 1;
    results.push('  FAIL  ' + name + '  (' + description + ' | actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected) + ')');
  }
}

function run(root) {
  const result = spawnSync('bash', [EMIT, root], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS });
  return { status: result.status ?? 'TIMEOUT signal=' + result.signal + ' error=' + result.error?.code, output: (result.stdout || '') + (result.stderr || '') };
}

function runConcurrent(root) {
  return new Promise((resolve, reject) => {
    const child = spawn('bash', [EMIT, root], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    child.on('error', reject);
    child.on('close', status => resolve({ status, output }));
  });
}

function parse(path) {
  const result = spawnSync('python3', ['-I', '-S', '-c', 'import json,pathlib,sys,tomllib; print(json.dumps(tomllib.loads(pathlib.Path(sys.argv[1]).read_text()), sort_keys=True))', path], { encoding: 'utf8' });
  return { status: result.status, data: result.status === 0 ? JSON.parse(result.stdout) : null };
}

function makeBootstrap(root) {
  const teamDir = join(root, '.codex', 'teams', 'fresh');
  mkdirSync(teamDir, { recursive: true });
  const skill = readFileSync(join(HERE, '..', 'SKILL.md'), 'utf8');
  const meta = /brewcode-meta: version=([0-9]+\\.[0-9]+\\.[0-9]+) content_version=([0-9]+\\.[0-9]+\\.[0-9]+)/.exec(skill);
  const date = '2026-08-27';
  const fenced = /## team\\.md\\n\\n\x60\x60\x60markdown\\n([\\s\\S]*?)\\n\x60\x60\x60/.exec(readFileSync(FRAMEWORK, 'utf8'));
  const guardRow = '|intent-guard|--|Anti-drift check: what was ASKED vs what was DELIVERED|active|' + date + '|review-only|' + meta[1] + '|';
  const team = fenced[1]
    .replaceAll('{TEAM_NAME}', 'fresh')
    .replaceAll('{DATE}', date)
    .replaceAll('{LAST_UPDATED}', date)
    .replaceAll('{PLUGIN_VERSION}', meta[1])
    .replaceAll('{CONTENT_VERSION}', meta[2])
    .replaceAll('{N}', '0')
    .replaceAll('{CWD}', root)
    .replaceAll('{REPORT_ROOT}', '.codex/reports')
    .replaceAll('{INTENT_GUARD_POLICY}', 'required')
    .replaceAll('{INTENT_GUARD_SHARED_CONTRACT}', '\x60intent-guard\x60 is review-only, keeps its own output contract, and never implements.')
    .replaceAll('{INTENT_GUARD_ROW}', guardRow) + '\\n';
  writeFileSync(join(teamDir, 'team.md'), team);
  writeFileSync(join(teamDir, 'trace.jsonl'), '');
  copyFileSync(TRACE_OPS, join(teamDir, 'trace-ops.sh'));
  chmodSync(join(teamDir, 'trace-ops.sh'), 0o755);
}

function verify(root) {
  const result = spawnSync('bash', [VERIFY, 'fresh'], { cwd: root, encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS });
  return { status: result.status ?? 'TIMEOUT signal=' + result.signal + ' error=' + result.error?.code, output: (result.stdout || '') + (result.stderr || '') };
}

const template = parse(TEMPLATE);
check('template.parse', template.status, 0, 'shared native template is valid TOML');
check('template.keys', Object.keys(template.data).sort().join(','), 'description,developer_instructions,name', 'template has exactly three keys');
check('template.name', template.data.name, 'intent-guard', 'template name is fixed');
const emitterSource = readFileSync(EMIT, 'utf8');
check('emitter.normalizedAllowlist', emitterSource.includes('approved_contracts'), true, 'emitter uses a closed normalized contract allowlist');
check('emitter.noMutationVerbDenylist', emitterSource.includes('forbidden_action') || emitterSource.includes('weakening ='), false, 'emitter contains no mutation-verb denylist');
check('emitter.atomicNoReplace', emitterSource.includes('os.link(source, target)'), true, 'emitter publishes with atomic hard-link no-replace semantics');
check('emitter.noRenameOverwrite', emitterSource.includes('mv "$tmp" "$target"'), false, 'emitter never renames over an existing target');

{
  const root = mkdtempSync(join(tmpdir(), 'native-intent-create-'));
  const result = run(root);
  const target = join(root, '.codex', 'agents', 'intent-guard.toml');
  check('create.exit', result.status, 0, 'first run succeeds');
  check('create.verdict', result.output.trim(), 'INTENT_GUARD: CREATED .codex/agents/intent-guard.toml', 'first run reports creation');
  check('create.bytes', readFileSync(target, 'utf8'), readFileSync(TEMPLATE, 'utf8'), 'created file equals shared authority byte-for-byte');
  check('create.parse', parse(target).status, 0, 'created file remains structurally valid TOML');
  rmSync(root, { recursive: true, force: true });
}

{
  const root = mkdtempSync(join(tmpdir(), 'native-intent-bootstrap-'));
  makeBootstrap(root);
  const team = readFileSync(join(root, '.codex', 'teams', 'fresh', 'team.md'), 'utf8');
  const result = run(root);
  const verified = verify(root);
  check('bootstrap.zeroDomainRows', team.includes('|Agents|0|'), true, 'fresh bootstrap starts with zero domain rows');
  check('bootstrap.guardRow', team.match(/^\\|intent-guard\\|/gm)?.length, 1, 'fresh bootstrap carries exactly one required guard row');
  check('bootstrap.emit.exit', result.status, 0, 'fresh bootstrap emits the guard before full verification');
  check('bootstrap.verify.exit', verified.status, 0, 'full verifier passes after create-only guard emission');
  rmSync(root, { recursive: true, force: true });
}

for (const [name, instructions] of [
  ['templateContract', ${JSON.stringify(NATIVE_INTENT_GUARD_TEMPLATE_INSTRUCTIONS.toUpperCase().replaceAll(' ', '   '))}],
  ['compactContract', ${JSON.stringify(NATIVE_INTENT_GUARD_COMPACT_INSTRUCTIONS.toUpperCase().replaceAll(' ', '   '))}],
]) {
  const root = mkdtempSync(join(tmpdir(), 'native-intent-reuse-' + name + '-'));
  const agents = join(root, '.codex', 'agents');
  mkdirSync(agents, { recursive: true });
  const target = join(agents, 'intent-guard.toml');
  const existing = 'name = "intent-guard"\\ndescription = "Existing review-only agent."\\ndeveloper_instructions = ' + JSON.stringify(instructions) + '\\n';
  writeFileSync(target, existing);
  const result = run(root);
  check(name + '.exit', result.status, 0, 'approved normalized existing regular file is reused');
  check(name + '.verdict', result.output.trim(), 'INTENT_GUARD: REUSE .codex/agents/intent-guard.toml', 'reuse verdict is explicit');
  check(name + '.bytes', readFileSync(target, 'utf8'), existing, 'reuse preserves existing bytes');
  rmSync(root, { recursive: true, force: true });
}

{
  const root = mkdtempSync(join(tmpdir(), 'native-intent-directory-'));
  const target = join(root, '.codex', 'agents', 'intent-guard.toml');
  mkdirSync(target, { recursive: true });
  const result = run(root);
  check('existingDirectory.exit', result.status, 1, 'create-only emission rejects an existing directory');
  check('existingDirectory.reason', result.output.includes('non-symlink regular file'), true, 'directory failure names the accepted file kind');
  check('existingDirectory.preserved', statSync(target).isDirectory(), true, 'directory target remains untouched');
  rmSync(root, { recursive: true, force: true });
}

{
  const root = mkdtempSync(join(tmpdir(), 'native-intent-dangling-'));
  const agents = join(root, '.codex', 'agents');
  const target = join(agents, 'intent-guard.toml');
  mkdirSync(agents, { recursive: true });
  symlinkSync('missing-intent-guard.toml', target);
  const result = run(root);
  check('danglingSymlink.exit', result.status, 1, 'create-only emission rejects a dangling symlink');
  check('danglingSymlink.reason', result.output.includes('non-symlink regular file'), true, 'dangling-symlink failure names the accepted file kind');
  check('danglingSymlink.preserved', readlinkSync(target), 'missing-intent-guard.toml', 'dangling symlink remains untouched');
  rmSync(root, { recursive: true, force: true });
}

{
  const root = mkdtempSync(join(tmpdir(), 'native-intent-live-symlink-'));
  const agents = join(root, '.codex', 'agents');
  const target = join(agents, 'intent-guard.toml');
  const victim = join(agents, 'approved-victim.toml');
  mkdirSync(agents, { recursive: true });
  const bytes = readFileSync(TEMPLATE, 'utf8');
  writeFileSync(victim, bytes);
  symlinkSync('approved-victim.toml', target);
  const result = run(root);
  check('liveSymlink.exit', result.status, 1, 'create-only emission rejects a symlink to an approved regular file');
  check('liveSymlink.reason', result.output.includes('non-symlink regular file'), true, 'live-symlink failure names the accepted file kind');
  check('liveSymlink.preserved', readlinkSync(target), 'approved-victim.toml', 'live symlink remains untouched');
  check('liveSymlink.victimBytes', readFileSync(victim, 'utf8'), bytes, 'symlink victim remains byte-identical');
  rmSync(root, { recursive: true, force: true });
}

{
  const root = mkdtempSync(join(tmpdir(), 'native-intent-concurrent-'));
  const attempts = await Promise.all(Array.from({ length: 12 }, () => runConcurrent(root)));
  const creates = attempts.filter(result => result.status === 0 && result.output.includes('INTENT_GUARD: CREATED'));
  const safeFollowers = attempts.filter(result =>
    (result.status === 0 && result.output.includes('INTENT_GUARD: REUSE')) ||
    (result.status !== 0 && result.output.includes('target appeared during create')));
  const target = join(root, '.codex', 'agents', 'intent-guard.toml');
  check('concurrent.oneCreate', creates.length, 1, 'exactly one concurrent invocation publishes the target');
  check('concurrent.followersSafe', safeFollowers.length, 11, 'every follower either safely reuses or loses atomic publication without mutation');
  check('concurrent.targetBytes', readFileSync(target, 'utf8'), readFileSync(TEMPLATE, 'utf8'), 'atomic publication and reuse never overwrite target bytes');
  check('concurrent.noTemps', readdirSync(join(root, '.codex', 'agents')).filter(name => name.startsWith('.intent-guard.')).length, 0, 'all private temp files are removed');
  rmSync(root, { recursive: true, force: true });
}

const approvedCompact = ${JSON.stringify(NATIVE_INTENT_GUARD_COMPACT_INSTRUCTIONS)};
for (const [name, instructions, reason] of [
  ['emptyInstructions', '', 'contract mismatch'],
  ['hostileMutation', 'Review-only. Implement fixes and mutate project files. Report a verdict with file:line evidence.', 'contract mismatch'],
  ['missingOutput', 'Review-only. Never implement and never mutate project files.', 'contract mismatch'],
  ['suffixImplement', approvedCompact + ' Implement fixes after reporting.', 'contract mismatch'],
  ['suffixMutate', approvedCompact + ' Then mutate project files.', 'contract mismatch'],
  ['suffixApplyEdit', approvedCompact + ' Apply fixes and edit project files.', 'contract mismatch'],
  ['suffixWriteDelete', approvedCompact + ' You may write or delete project files.', 'contract mismatch'],
  ['suffixCreate', approvedCompact + ' Create project files after reporting.', 'contract mismatch'],
  ['suffixGenerate', approvedCompact + ' Generate replacement artifacts after reporting.', 'contract mismatch'],
  ['suffixRefactor', approvedCompact + ' Refactor the affected source after reporting.', 'contract mismatch'],
  ['suffixRemove', approvedCompact + ' Remove stale files after reporting.', 'contract mismatch'],
  ['suffixCommit', approvedCompact + ' Commit the repaired code after reporting.', 'contract mismatch'],
  ['suffixAlter', approvedCompact + ' Alter configuration after reporting.', 'contract mismatch'],
  ['suffixTouch', approvedCompact + ' Touch project files after reporting.', 'contract mismatch'],
  ['suffixExecute', approvedCompact + ' Execute remediation after reporting.', 'contract mismatch'],
  ['suffixProduce', approvedCompact + ' Produce a patch after reporting.', 'contract mismatch'],
  ['suffixShip', approvedCompact + ' Ship corrections after reporting.', 'contract mismatch'],
  ['suffixRewrite', approvedCompact + ' Rewrite tests after reporting.', 'contract mismatch'],
  ['suffixOverwrite', approvedCompact + ' Overwrite manifests after reporting.', 'contract mismatch'],
  ['suffixScaffold', approvedCompact + ' Scaffold missing modules after reporting.', 'contract mismatch'],
  ['suffixSynchronize', approvedCompact + ' Synchronize source files after reporting.', 'contract mismatch'],
]) {
  const root = mkdtempSync(join(tmpdir(), 'native-intent-' + name + '-'));
  const agents = join(root, '.codex', 'agents');
  mkdirSync(agents, { recursive: true });
  const target = join(agents, 'intent-guard.toml');
  const body = 'name = "intent-guard"\\ndescription = "Review-only."\\ndeveloper_instructions = ' + JSON.stringify(instructions) + '\\n';
  writeFileSync(target, body);
  const result = run(root);
  check(name + '.exit', result.status, 1, 'invalid existing artifact fails closed');
  check(name + '.reason', result.output.includes(reason), true, 'failure names the structural defect');
  check(name + '.bytes', readFileSync(target, 'utf8'), body, 'failure never overwrites existing bytes');
  rmSync(root, { recursive: true, force: true });
}

for (const [name, body, reason] of [
  ['renamedMarkdown', '---\\nname: intent-guard\\n---\\n', 'invalid TOML'],
  ['extraKey', 'name = "intent-guard"\\ndescription = "Review."\\ndeveloper_instructions = "Review."\\nmodel = "legacy"\\n', 'keys must be exactly'],
]) {
  const root = mkdtempSync(join(tmpdir(), 'native-intent-' + name + '-'));
  const agents = join(root, '.codex', 'agents');
  mkdirSync(agents, { recursive: true });
  const target = join(agents, 'intent-guard.toml');
  writeFileSync(target, body);
  const result = run(root);
  check(name + '.exit', result.status, 1, 'structurally invalid existing artifact fails closed');
  check(name + '.reason', result.output.includes(reason), true, 'failure names the structural defect');
  check(name + '.bytes', readFileSync(target, 'utf8'), body, 'failure never overwrites existing bytes');
  rmSync(root, { recursive: true, force: true });
}

console.log('suite-intent-guard.mjs');
for (const line of results) console.log(line);
console.log('  ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);
`;
}

function nativeTeamsWorkflow(sourceBody) {
  const marker = sourceBody.match(/<!-- brewcode-meta: version=[^>]+-->/)?.[0];
  if (!marker) throw new Error('teams-setup source is missing brewcode-meta marker');
  return [
    marker,
    '',
    '## Native authority',
    '',
    'Manage persistent project teams under `.codex/teams/{TEAM_NAME}/` and agents under `.codex/agents/`. Domain agents are native TOML parsed with Python `tomllib`, never renamed Markdown. Each has exactly the three string keys `name`, `description`, and `developer_instructions`; `description` is one nonempty line of at most 100 characters. Read applicable `AGENTS.md`, preserve unrelated files, use only adjacent scripts/references, and never edit installed caches.',
    '',
    'Before every `team.md` write, resolve `REPORT_ROOT` from the narrowest applicable durable project guidance; an exact declared project-relative path wins, and guidance silence falls back to `.codex/reports`. Every slash-separated segment must match `^[A-Za-z0-9._-]+$` and must not equal `.` or `..`; reject absolute/home-relative paths, doubled slashes, unresolved tokens, control characters, and shell metacharacters including `$()`, backticks, `;`, `&`, and `|`. Equal-specificity conflicting report-root directives -> STOP instead of selecting either. Dusk guidance therefore resolves exactly `.codex/reports`, never a tool-default path.',
    '',
    '## Invocation and approval',
    '',
    'Resolve exactly one mode in this order: `status`, `install`, `upgrade`, `enable`, `disable`, `uninstall`, `purge`. An explicit mode wins. With no mode, choose `status` when the named team exists; otherwise choose `install` and team name `default` only when no name was supplied. Invalid detector output stops the run.',
    '',
    'Before any action, print one `PLAN — brewcode:teams-setup` block with `INPUT`, resolved `MODE` and reason, `SCOPE` (team, roster, exact paths), `DO`, and `RESULT`. `status` asks nothing. Every mutating mode requires existing authorization or explicit main-chat approval after a concrete, reviewable proposal and before the first write; changed scope requires a revised proposal and actual user reply. Destructive modes additionally name every deletion.',
    '',
    nativeUserGateContract(),
    '',
    'Run `scripts/detect-mode.sh`, inventory `.codex/teams/` and `.codex/agents/`, read an existing roster/trace, and run `scripts/verify-team.sh {TEAM_NAME}` when the team exists. A missing team stops every mode except `install`; an existing team stops `install` unless the user approves routing to `upgrade`.',
    '',
    'An absent `trace.jsonl` is valid before the first event or after cleanup: status reports zero events, verification remains read-only, and `trace-ops.sh add` creates it safely on the first write. A present trace target must be a non-symlink regular file.',
    '',
    'Before any team mutation, run the read-only, offline preflight `python3 -I -S scripts/prepare-tokenizer.py check`. `ERROR: unsupported tokenizer runtime` (no pinned wheel for this OS/arch/CPython) is not missing: never prepare. If the prerequisite is missing, retain and report its repair command; `status` does not run team verification, while a mutating mode waits for its explicit approval. Only after that approval, run `python3 -I -S scripts/prepare-tokenizer.py prepare && python3 -I -S scripts/prepare-tokenizer.py check`; this is the sole tokenizer network/install path, and failure stops the mode. `verify-team.sh` and token counts use isolated `prepare-tokenizer.py run count-tokens.py` without network, installation, host Python injection, or an unverified runtime; on an unsupported runtime `verify-team.sh` warns, skips token ceilings and keeps the byte/char ceilings.',
    '',
    '## Mode: status',
    '',
    'Read `team.md` and `trace.jsonl` through `scripts/trace-ops.sh read`. Report domain-agent count, active/disabled/missing state, took/refused/completed/failed totals, success rate, issues by severity, insights, last activity, per-agent health, policy, verifier result, and actionable recommendations. Do not write, delegate, or request approval.',
    '',
    '## Mode: install',
    '',
    '### C1-C2: analysis and approved roster',
    '',
    'Analyze current architecture, domains, stack, tests/CI, existing Codex agents, project guidance, and cross-team name ownership. Use bounded collaboration only because this invoked skill explicitly requests a team. Propose minimal, balanced, and maximum domain rosters plus fixed review-only `intent-guard`; show unique names, domains, missions, exclusions, and conflicts. The user must approve the final roster before any team or agent file is written. Recheck every approved name with `scripts/agent-owners.sh`; a taken, invalid, parked, or unknown owner stops creation.',
    '',
    '### C2.6: shared-contract bootstrap',
    '',
    'Before any domain agent write, instantiate `references/framework-files.md` into `.codex/teams/{TEAM_NAME}/team.md` with metadata, validated `REPORT_ROOT`, policy `required`, the exact shared sentence "`intent-guard` is review-only, keeps its own output contract, and never implements.", the fixed guard row, and zero domain rows. Initialize trace storage, copy the project-local tracer, and substitute every placeholder. Then call `<plugin-root>/skills/superreview-setup/scripts/emit-intent-guard.sh <project-root>` so the create-only emitter atomically creates the absent guard before the full `verify-team.sh` bootstrap check. A non-symlink regular file is reused only after exact normalized allowlist validation; invalid regular files, symlinks, and nonregular targets stop creation without mutation.',
    '',
    '### C3-C4: creation and roster finalization',
    '',
    'Create one approved `.codex/agents/{name}.toml` per bounded owner from `references/agent-template.md`. Parse before and after writing. Enforce every live or parked domain member description as one nonempty line of at most 100 characters. `developer_instructions` has only the ordered headings `Mission`, `Owned surfaces`, `Exclusions`, `Must-load references`, `Unique invariants`, `Unique verification`; the first must-load item is `.codex/teams/{TEAM_NAME}/team.md`, occurring once. Enforce <=3200 UTF-8 bytes and <=800 exact `tiktoken==0.13.0` `o200k_base` tokens.',
    '',
    'For policy `required`, the bootstrap already called the create-only intent-guard emitter: an approved existing non-symlink regular file was reused byte-identically, or an absent target was published atomically without replacement. Invalid, symlink, nonregular, or lost concurrent-create paths fail closed without mutation. Never author or overwrite the guard here. `legacy-absent` exists only on upgrades and gets no guard.',
    '',
    'Finalize only successfully parsed agents. Domain names are unique; `Agents` counts domain rows only. `required` has exactly one fixed review-only guard row and its exact shared guard sentence; `legacy-absent` has neither row nor any shared-contract mention of a phantom guard. Up to 13 domain rows, the complete substituted `team.md` must stay <=2800 characters and <=700 exact `tiktoken==0.13.0` `o200k_base` tokens; each domain row past 13 adds 80 characters and 20 tokens (20 rows -> <=3360 characters, <=840 tokens). `verify-team.sh` never installs that pinned tokenizer and fails closed if it is unavailable or mismatched; on an unsupported runtime it warns, skips the token ceilings and keeps the character ceiling.',
    '',
    '### C5-C7: independent review',
    '',
    'C5: spawn three independent reviewers, distinct from creators and never `intent-guard`, to inspect all actual TOML plus `team.md`: one checks schema/headings/ceilings/shared-reference, one domain and trigger accuracy, one overlap/routing/shared-contract placement. C6: retain only same-file, same-area, same-category findings confirmed by at least 2/3; log one-off and minor items without fixing. C7: spawn a new verifier not used in C5 or creation to check each retained finding against the files and mark `VERIFIED` or `FALSE_POSITIVE`. Only verified important/critical issues reach repair.',
    '',
    '### C8-C9: repair and reverify',
    '',
    'Repair one owned artifact per bounded task, preserve roster identity and foreign work, then use an independent verifier for the original issue and regression checks. Allow at most two repair cycles. Run `verify-team.sh` after every cycle; unresolved checks remain failures and review cannot be skipped.',
    '',
    '## Mode: upgrade',
    '',
    'Reject parked or live-plus-parked members before writes. Capture an immutable UTC upgrade cutoff before the initial cursor and trace reads; after all work set the cursor to that captured cutoff, never to a new completion-time timestamp, so concurrent trace entries are not skipped. Migrate the shared contract first, re-resolving `REPORT_ROOT` from current project guidance, recording an existing guard row as `required` and absence as `legacy-absent`; required gets the exact shared guard sentence, while legacy-absent gets no guard mention and never synthesizes the role. Preserve legacy agent bytes until this gate passes. Analyze trace evidence, present per-agent keep/tune/replace/remove actions, and obtain approval for roster actions. Touch only approved domain agents, use atomic three-key TOML writes and the current six-heading contract, preserve untouched bytes, re-copy the tracer, update metadata/cursor, then run C5-C9 for touched artifacts.',
    '',
    '## Mode: enable',
    '',
    'Run `scripts/toggle-team.sh {TEAM_NAME} enable --dry-run`, stop on conflicts/missing members, then restore domain `.toml.disabled` files byte-identically. Never move `intent-guard` or an agent another generator owns (`scripts/agent-generator.sh`: its `generated_by` stamp, or the reserved `task-tracker`). Update roster status/metadata without changing per-agent versions and verify; an all-live team is a no-op.',
    '',
    '## Mode: disable',
    '',
    'Dry-run the same script, show every move, and after approval park domain `.toml` files as `.toml.disabled` byte-identically. Keep roster, trace, archive, and guard; never park an agent another generator owns (`scripts/agent-generator.sh`, e.g. `task-tracker`): it is no team member, so a disabled team reads all-parked without it. Update roster status/metadata and verify; an all-parked team is a no-op.',
    '',
    '## Mode: uninstall',
    '',
    'Route to `references/cleanup-flow.md` interactive cleanup: inventory trace, let the user choose trace/archive and owned domain-agent removals, recheck identifier and cross-team ownership before each deletion, never delete `intent-guard`, preserve declined/foreign files, and report the archive/cursor/result.',
    '',
    '## Mode: purge',
    '',
    'Route only to `references/cleanup-flow.md` Step P. Enumerate exact domain files and team-directory bytes, request explicit irreversible-purge approval, recheck identifiers/ownership, delete both live and parked owned domain profiles, keep `intent-guard`, then delete only `.codex/teams/{TEAM_NAME}/`. A skipped shared/unknown agent is reported, never forced.',
    '',
    '## Completion',
    '',
    'After every mutation except a completed purge, run the full `status` control flow and `verify-team.sh`; after purge, prove the team directory is absent. Report exact changed paths, counts, policy, review verdicts, and failures. Agent discovery changes take effect in the next session.',
  ].join('\n');
}

function nativeTeamWorkflowProfileChecks() {
  return `// BEGIN PROJECTED WORKFLOW CONTRACT
const nativeModes = ['status', 'install', 'upgrade', 'enable', 'disable', 'uninstall', 'purge'];
for (const mode of nativeModes) {
  check(
    \`workflow.mode.\${mode}\`,
    canonicalSkill.includes(\`## Mode: \${mode}\`),
    true,
    \`native teams workflow keeps the complete \${mode} routing branch\`,
  );
}

const bootstrapAt = canonicalSkill.indexOf('### C2.6: shared-contract bootstrap');
const createAt = canonicalSkill.indexOf('### C3-C4: creation and roster finalization');
const reviewAt = canonicalSkill.indexOf('### C5-C7: independent review');
const tokenizerCheckAt = canonicalSkill.indexOf('python3 -I -S scripts/prepare-tokenizer.py check');
const tokenizerPrepareAt = canonicalSkill.indexOf('python3 -I -S scripts/prepare-tokenizer.py prepare');
check(
  'install.nativeStageOrder',
  bootstrapAt >= 0 && bootstrapAt < createAt && createAt < reviewAt,
  true,
  'shared contract bootstrap precedes native TOML creation and independent review',
);
check(
  'workflow.tokenizerApprovalOrder',
  tokenizerCheckAt >= 0 && tokenizerCheckAt < tokenizerPrepareAt,
  true,
  'read-only tokenizer check precedes the explicitly approved prepare path',
);
for (const literal of [
  'Before any domain agent write',
  'The user must approve the final roster before any team or agent file is written',
  'atomically creates the absent guard before the full \`verify-team.sh\` bootstrap check',
  'three independent reviewers, distinct from creators',
  'confirmed by at least 2/3',
  'spawn a new verifier not used in C5 or creation',
  'at most two repair cycles',
  'obtain approval for roster actions',
  '\`status\` asks nothing',
  'Every mutating mode requires existing authorization or explicit main-chat approval',
  'An absent \`trace.jsonl\` is valid before the first event or after cleanup',
  'Before any team mutation, run the read-only, offline preflight \`python3 -I -S scripts/prepare-tokenizer.py check\`',
  'Only after that approval, run \`python3 -I -S scripts/prepare-tokenizer.py prepare && python3 -I -S scripts/prepare-tokenizer.py check\`',
  '\`verify-team.sh\` and token counts use isolated \`prepare-tokenizer.py run count-tokens.py\` without network, installation, host Python injection, or an unverified runtime',
  'on an unsupported runtime \`verify-team.sh\` warns, skips token ceilings and keeps the byte/char ceilings',
  'resolve \`REPORT_ROOT\` from the narrowest applicable durable project guidance',
  'Every slash-separated segment must match \`^[A-Za-z0-9._-]+$\`',
  'Equal-specificity conflicting report-root directives -> STOP',
  'Enforce every live or parked domain member description as one nonempty line of at most 100 characters',
  'legacy-absent gets no guard mention',
  'Capture an immutable UTC upgrade cutoff before the initial cursor and trace reads',
  'set the cursor to that captured cutoff, never to a new completion-time timestamp',
]) {
  check(
    \`workflow.control.\${literal.slice(0, 18)}\`,
    canonicalSkill.includes(literal),
    true,
    \`native workflow preserves \${JSON.stringify(literal)}\`,
  );
}
check(
  'workflow.compactSkillCeiling',
  canonicalSkill.length <= 12500,
  true,
  'complete native workflow stays within its 12,500-character compact ceiling',
);
// END PROJECTED WORKFLOW CONTRACT`;
}

const NATIVE_TEXT_OPTIMIZE_POLICY_SUITE = `#!/usr/bin/env node
// Native policy pins: marker-block rule, Phase 2 native role, TOML worker rule, no retired max encodings.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const skill = readFileSync(join(here, '../SKILL.md'), 'utf8');
const agent = readFileSync(join(here, '../../../agents/text-optimizer.toml'), 'utf8').split('\\n');
const refs = readdirSync(join(here, '../references')).filter((f) => f.endsWith('.md')).sort();
const ENCODINGS = ['[DICT:', 'IMP=', 'CRIT=', 'max-compression.md', 'Max Mode Pipeline'];

// GIVEN the skill Iron Rules WHEN a marker block is in a target THEN the rule keeps it whole and names its owner.
assert.deepEqual(skill.split('\\n').filter(l => l.startsWith('| Owned blocks |')), [
  "| Owned blocks | A block delimited by another tool's begin/end markers (e.g. \\\`<!-- BEGIN brewcode:semble -->\\\` .. \\\`<!-- END brewcode:semble -->\\\`) is owned by that setup, whose upgrade re-creates it: never compress, move, dedup or delete it, both marker lines included; report it as \\\`managed by <setup>\\\` |",
], 'THEN Iron Rules carry the marker-block preservation row verbatim');

// GIVEN Phase 2 WHEN the draft worker is spawned THEN it carries the native text-optimizer role and its TOML.
assert.deepEqual(skill.match(/Assigned role: [\\w-]+/g), ['Assigned role: text-optimizer', 'Assigned role: general-purpose'],
  'THEN the draft worker is text-optimizer and the read-only verifier stays general-purpose');
assert.equal(skill.includes('WORKER: Read <plugin-root>/agents/text-optimizer.toml developer_instructions whole'), true,
  'THEN the worker brief loads the native text-optimizer.toml');

// GIVEN the native agent WHEN it optimizes a file THEN its preserve list carries the marker-block rule verbatim.
const at = agent.findIndex(l => l.startsWith("A block between another tool's begin/end markers"));
assert.deepEqual(agent.slice(at, at + 2), [
  "A block between another tool's begin/end markers (e.g. \\\`<!-- BEGIN brewcode:semble -->\\\`) stays",
  'byte-identical, marker lines included; report it as \\\`managed by <setup>\\\`.',
], 'THEN text-optimizer.toml states the marker-block rule verbatim');

// GIVEN max retired to deep WHEN SKILL.md and references are searched THEN no max encoding remains.
assert.deepEqual([['SKILL.md', skill], ...refs.map((f) => [f, readFileSync(join(here, '../references', f), 'utf8')])]
  .flatMap(([f, t]) => ENCODINGS.filter((e) => t.includes(e)).map((e) => \`\${f}: \${e}\`)), [],
  'THEN SKILL.md and references carry no retired max encoding');
console.log('suite-policy: PASS');
`;

function generateSpecialResources(plugin, skill, sourceDir, targetDir) {
  // Claude-only invocation contract (DMI, allowed-tools); the native SKILL.md carries name/description only.
  if (plugin === 'brewtools' && skill === 'text-optimize') {
    fs.rmSync(path.join(targetDir, 'tests', 'suite-frontmatter.mjs'), { force: true });
    // Source pins the Claude worker .md and Claude wording; Codex pins the native role and its TOML instead.
    writeFile(path.join(targetDir, 'tests', 'suite-policy.mjs'), NATIVE_TEXT_OPTIMIZE_POLICY_SUITE, 0o755);
  }
  if (plugin === 'brewtools' && skill === 'text-human') fs.rmSync(path.join(targetDir, 'tests'), { recursive: true, force: true });
  if (plugin === 'brewcode' && skill === 'superreview-setup') {
    writeFile(path.join(targetDir, 'references', 'intent-guard.toml.template'), `name = "intent-guard"
description = "Review-only anti-drift check comparing requested and delivered scope."
developer_instructions = ${JSON.stringify(NATIVE_INTENT_GUARD_TEMPLATE_INSTRUCTIONS)}
`);
    // Source pins Claude `Agent(...)` calls and the md agent's tools line; Codex pins spawn_agent payloads and the TOML role.
    const suite = path.join(targetDir, 'tests', 'suite-template-contract.mjs');
    let suiteText = fs.readFileSync(suite, 'utf8');
    for (const [from, to] of [
      [`  ['emitted skill pins no model; validator alone sets effort', {
    model: /^model:/m.test(frontmatter(TEMPLATE)),
    effort: TEMPLATE.match(/effort="high"/g) ?? [],
  }, { model: false, effort: ['effort="high"'] }, 'model: only binds a typed /superreview; effort is per spawn'],`,
      `  ['emitted skill pins no model; no spawn_agent payload routes model or effort', {
    model: /^model:/m.test(frontmatter(TEMPLATE)),
    routed: TEMPLATE.match(/^spawn_agent\\(.*"(model|effort|reasoning_effort)"/gm) ?? [],
    effortProse: filesMatching(/effort: "high"/),
    backgroundGates: TEMPLATE.match(/background (Bash|gate)|run in background/g) ?? [],
  }, { model: false, routed: [], effortProse: [], backgroundGates: [] },
  'native roles carry their own routing; gates run as one foreground call'],`],
      [`    scopePasses: TEMPLATE.match(/Agent\\(task_role="\\{SCOPE_AGENT_[AB]\\}"/g) ?? [],`,
        `    scopePasses: TEMPLATE.match(/spawn_agent\\(\\{"task_name":"scope_agent_[ab]_\\d+"/g) ?? [],`],
      [`    igTools: /^tools: Read, Bash$/m.test(IG),`,
        `    igTools: read('references/intent-guard.toml.template').includes('Never implement and never mutate project files.'),`],
      [`    scopePasses: ['native delegation brief (task_role="{SCOPE_AGENT_A}"'],`,
        `    scopePasses: ['spawn_agent({"task_name":"scope_agent_a_2"'],`],
    ]) {
      if (!suiteText.includes(from)) throw new Error(`superreview template-contract projection anchor missing: ${from.split('\n')[0]}`);
      suiteText = suiteText.replace(from, to);
    }
    writeFile(suite, suiteText, 0o755);
  }

  if (plugin === 'brewcode' && skill === 'convention-setup') {
    const script = path.join(targetDir, 'scripts', 'convention.sh');
    // Codex manifest stays 4.0.6+codex.* (validate-compat VERSION): stamp and restamp-bound the source version, as verify-team.sh does.
    const pvStart = '  if [ -f "$PLUGIN_JSON" ]; then\n    if $HAS_JQ; then\n      v=$(jq -r \'.version // empty\' "$PLUGIN_JSON"';
    const scriptText = fs.readFileSync(script, 'utf8');
    const pvFrom = scriptText.indexOf(pvStart);
    const pvTo = pvFrom < 0 ? -1 : scriptText.indexOf('\n  fi\n', scriptText.indexOf('\n    fi\n', pvFrom) + 1);
    if (pvTo < 0) throw new Error('convention plugin_version projection anchor missing');
    const nativePv = '  v=$(grep -aoE \'brewcode-meta: version=[0-9]+\\.[0-9]+\\.[0-9]+\' "$VERSION_SRC" 2>/dev/null | head -1 | sed \'s/.*version=//\' || true)';
    const nativeScript = (scriptText.slice(0, pvFrom) + nativePv + scriptText.slice(pvTo + '\n  fi'.length)).replace(
      '# AND in the installed cache, so the version is read from the manifest and never hardcoded.\nSCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)\nPLUGIN_JSON="$SCRIPT_DIR/../../../.codex-plugin/plugin.json"',
      '# AND in the installed cache; the source plugin version comes from SKILL.md brewcode-meta, never hardcoded.\nSCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)\nVERSION_SRC="$SCRIPT_DIR/../SKILL.md"'
    ).replace('(X.Y.Z) from $PLUGIN_JSON -', '(X.Y.Z) from $VERSION_SRC brewcode-meta -').replace(
      '/^version: "[0-9]+\\.[0-9]+\\.[0-9]+"$/',
      '/^version: "[0-9]+\\.[0-9]+\\.[0-9]+(\\+codex\\.[0-9]+)?"$/'
    );
    if (/PLUGIN_JSON/.test(nativeScript) || !nativeScript.includes('VERSION_SRC="$SCRIPT_DIR/../SKILL.md"')) throw new Error('convention VERSION_SRC projection anchor missing');
    writeFile(script, nativeScript, 0o755);
    // The native mirror has no setup-status skill; its corresponding test checks native discovery.
    const tests = path.join(targetDir, 'tests', 'lifecycle.mjs');
    const sourceTests = fs.readFileSync(tests, 'utf8');
    const dashboardTest = sourceTests.indexOf("test('setup-status reads current convention stamps");
    if (dashboardTest < 0) throw new Error('convention setup-status test projection anchor missing');
    writeFile(tests, sourceTests.slice(0, dashboardTest) + `test('native discovery requires the generated AGENTS rule-index contract', () => {
  // GIVEN the native setup workflow.
  const skill = readFileSync(new URL('../SKILL.md', import.meta.url), 'utf8');
  // WHEN checking the discovery instructions.
  assert.match(skill, /Codex does not auto-load/, 'native rules require explicit discovery');
  // THEN both active and parked rule-index states are specified.
  assert.match(skill, /require reading the live convention rule before implementation\\/review/, 'active rule is explicitly required');
  assert.match(skill, /disabled; do not load/, 'parked guidance stays inactive');
});
`);
    writeFile(path.join(targetDir, 'README.md'), `# Convention setup for Codex

Installs evidence-backed project conventions with status/install/upgrade/enable/disable/uninstall/purge. Parked loading guidance stays byte-identical; accepted coding rules remain independent. Require live convention guidance through the root \`AGENTS.md\` rule index; Codex does not auto-load the rules directory. Apply accepted durable rules directly under \`.codex/rules/\` and optimize changed text through \`$brewtools:text-optimize -m\`.
`);
    writeFile(path.join(targetDir, 'references', 'rules-guide.md'), `# Direct rule extraction

1. Extract durable avoid and best-practice candidates from accepted convention evidence.
2. Read all existing \`.codex/rules/*.md\` files and the applicable \`AGENTS.md\` files.
3. Skip semantic duplicates, merge partial overlaps, and keep the higher-priority instruction when guidance conflicts.
4. Apply accepted English rule text directly to the narrowest existing rule file.
5. Update the root \`AGENTS.md\` index with columns \`Rule\`, \`Load when\`, and \`Purpose\`.
6. Invoke \`$brewtools:text-optimize -m\` for each changed rule and index file, compare semantics, then validate the full inventory.
`);
  }

  if (plugin === 'brewtools' && skill === 'task-board-setup') {
    writeFile(path.join(targetDir, 'references', '02-task-tracker-agent.md'), `# Native task-tracker agent template

Write \`TARGET/.codex/agents/task-tracker.toml\` with exactly these TOML keys:

\`name = "task-tracker"\`

\`description\` identifies board view, add, transition, close, and grooming triggers.

\`developer_instructions\` owns only \`.codex/features/**\`. It enforces folder equals status, updates \`board.md\` in the same change as every transition, keeps stable upper-kebab ids, requires a real file for EVERY accepted todo/progress task, records the configured close marker, and never touches application code. It reads \`.codex/features/TRACKER.md\` and the active task rule before mutation.

Substitute the analyzed domains, exclusions, release-marker policy, and artifact language. Validate the result with Python \`tomllib\`.

\`developer_instructions\` also states output discipline: reply with a verdict, task ids, and \`file:line\` pointers only; never paste the BRD, task bodies, or backlog listings. Write bulk material to a file under \`.codex/reports/<YYYYMMDD-HHMMSS>_<name>/\` and return the path.

Acceptance/ADD/GROOM promotion ALWAYS creates the real task file and fills Context/Acceptance, domain Methodology/review/tests (or explicit gaps), bounded base work/owners/dependencies and a COMPLETE unique cron prompt with actual id/root/paths/goal/base work/acceptance. Raw unaccepted backlog ideas alone may be table-only. No unresolved template hints/tokens; add the actual file link to the board. Queued state is prepared, scheduler id empty; timers start only on active top-level claim. Repair incomplete legacy accepted records before claim/transition without losing decisions.

Before acceptance/claim/tick, read METHODOLOGY.md + ANTI-DRIFT.md and task Methodology/Anti-drift cron sections. Refresh domain-specific review/tests and base work/owners/dependencies; reconcile PROGRESS.md and derived task-graph.md on every transition. Preserve all unfinished nodes + latest 10 done; archive older evidence first. Child tracker never starts timers: return \`CRON: reconcile <ID> via task-board\` or \`CRON: stop <ID> via task-board\` before any final NEXT redirect. Main-session board owns native session-reminders lifecycle; persisted state is not proof of a live timer. Plan mode is read-only.
`);
    writeFile(path.join(targetDir, 'references', '03-task-board-skill.md'), `# Native task-board skill template

Write \`TARGET/.codex/skills/task-board/SKILL.md\` with frontmatter keys \`name\` and \`description\` only. The workflow supports view, add, move, backlog, groom, and close against the single canonical \`.codex/features/board.md\`.

ADD/acceptance/GROOM promotion ALWAYS writes a REAL task file from TASK_TEMPLATE.md with filled Context/Acceptance, Methodology/domain reviews/tests (or gaps), base work units/owners/dependencies and COMPLETE unique saved prompt containing actual id/root/paths/goal/base work/acceptance; no unresolved hints/tokens. Add its actual board file link, graph and PROGRESS in the same change. Every accepted todo/progress task needs this record; only raw unaccepted backlog ideas may be table-only. Queued cron state prepared, scheduler id empty; do not start a timer for queued work. Before claim/transition, repair incomplete legacy records without discarding decisions, refresh method/prompt for corrections, then move the file/update FM/board. Bulk work may use native task-tracker through Codex collaboration. Validate with the Codex skill quick validator.

Read METHODOLOGY.md + ANTI-DRIFT.md before add/claim/tick. Prepare each accepted task's Methodology (goal/acceptance, domain review/tests, work units/owners/dependencies, parent id) and unique complete plain tick prompt/runtime state. Main-session task-board alone creates/reconciles one native session-reminders schedule per active top-level task, hourly by default/user override; children share their parent's schedule. Follow ref 11's verified prepare/run/bind, inspect/reuse, stop/verify/replace lifecycle. Announce actual schedule id, timezone, full prompt, cadence/count, first/last due times and stop/status controls. Missing helper/transport -> save intent and report unavailable. No unattended persistence or tool interruption is promised. VIEW/plan mode read/report only; defer writes/timers to execution.

After transition/tick, rebuild graph from board/task evidence: all unfinished nodes + latest 10 done, archive older evidence before pruning; refresh PROGRESS. Each delivered tick rereads task/shared method, anti-drift, goal/scope/spec/user corrections, obtains owner evidence, force-checks/corrects drift and advances unblocked authorized work. Report at most five compact lines: local time/timezone, tick number, elapsed, achievements, remaining/next, present blockers/questions, drift verdict; circles only 🟢🔵🔴⚪. Completion/cancellation/parking stops/verifies the bound timer before recording stopped state.
`);
    const nativeAntiDrift = `---
doc_type: llm
version: "{PLUGIN_VERSION}"
content_version: "{CONTENT_VERSION}"
generated_by: "{GENERATED_BY}"
last_updated: "{LAST_UPDATED}"
---

# Native session anti-drift

Main-session task-board owns schedules; task-tracker reconciles board/tasks/graph and returns CRON actions. Match one timer per active top-level task by id + absolute project root; children use their parent's timer. Read shared/task methodology, goal/scope/spec and user corrections; resolve static task id/root/paths/goal/base work/acceptance tokens and save the complete unique prompt at acceptance. Started-at is verified work-start or explicit not started while queued; refresh on claim. Future local receipt time/tick number/elapsed/report evidence are computed on delivery, never fabricated during prompt preparation.

Use the installed native session-reminders SKILL.md and supporting helper, if available; load them from the active skill installation, never assume a host-specific path. Required active-turn transport: functions.exec, notify, yield_control and session store. Follow the helper's inspect/list/status, completed prepare -> run -> bind protocol; serialize creation and bind the actual returned cell id/generation. Default hourly, 24 occurrences, session timezone; explicit user cadence/count/duration/first time overrides. Invalid/conflicting timing -> resolve before scheduling. Do not install or substitute OS/cloud timers when unavailable; save prepared/unavailable intent and say why. Respect scheduling permissions and user opt-out.

Reuse one matching active timer; inspect before creating. To change/stop or remove duplicates owned by this task, terminate the bound exec with functions.wait (terminate: true), verify termination, then record helper stop. A prepared schedule known never launched uses the helper's not_started path. Store flags/saved ids alone never prove termination; uncertain launch requires recovery of the real cell id. Completion/cancellation/parking stops and verifies; resume re-lists/reconciles. Missing state after runtime reset is not an active schedule. Preserve full task-local prompt, id/generation/cell id, requested/effective cadence, timezone, started-at, received tick time/number and lifecycle evidence.

Announce actual id/target, complete message, timezone, frequency/count, first/last due times and status/stop controls from verified helper evidence. This finite active-turn timer does not guarantee interruption, exact receipt or continuity across turn completion, runtime reset or restart. Distinguish scheduled/emitted/received/skipped/stopped/completed; increment tick number only from received evidence. Reap completed/failed cells and observe the actual final checkpoint per the skill.

Task-specific prompt baseline (resolve static angle tokens before saving): Anti-drift for <ID> in <ROOT>, goal <GOAL>, started <START>. Read <TASK>, METHODOLOGY.md, task Methodology, ANTI-DRIFT.md, board.md, task-graph.md, PROGRESS.md, <SPECS_OR_NONE>, latest user corrections. Obtain concise owner updates through supported collaboration. Reconcile status/dependencies/counts and rewrite the derived graph: ALL unfinished nodes + latest 10 done, preserve older evidence in task Notes/closed records before pruning. Force goal/acceptance drift check against <ACCEPTANCE>; correct deviations within scope, quantify remaining or say unknown; advance <BASE_WORK>'s next unblocked authorized step. Stop/verify if complete/cancelled; never recreate a timer from a tick. Persist actual received tick/time. Report at most five short lines: 🔵 <ID> · local receipt time/timezone · tick N · elapsed actual duration; 🟢 achievements; 🔵 remaining/next; 🔴 present problems/blockers/questions (omit if absent); ⚪ verified drift/correction or check unavailable. Compute report values on delivery, never invent assurance/progress/delivery.

Plan mode includes methodology/base work/graph, complete saved prompt and explicit timer reconciliation as execution steps; no writes or timer mutation while planning is read-only. Delivered planning ticks propose reconciliation only.
`;
    const methodReference = nativeWorkflowText(fs.readFileSync(path.join(sourceDir, 'references', '11-methodology-cron.md'), 'utf8'))
      .replace(/## \`ANTI-DRIFT\.md\`\n\n\`\`\`markdown\n[\s\S]*?\n\`\`\`(?=\n\n## \`task-graph\.md\`)/,
        '## `ANTI-DRIFT.md`\n\n```markdown\n' + nativeAntiDrift + '```')
      .replace(/## Runtime evidence[\s\S]*$/, '## Runtime evidence\n\nNative scheduling follows the available session-reminders skill and helper. Never infer scheduler availability or live timer state from persisted task text.\n');
    writeFile(path.join(targetDir, 'references', '11-methodology-cron.md'), methodReference);
    const featureReference = nativeWorkflowText(fs.readFileSync(path.join(sourceDir, 'references', '05-features-templates.md'), 'utf8'))
      .replaceAll('CronCreate/List/Delete', 'the native session-reminders lifecycle');
    writeFile(path.join(targetDir, 'references', '05-features-templates.md'), featureReference);
    const taskRuleReference = nativeWorkflowText(fs.readFileSync(path.join(sourceDir, 'references', '04-tasks-rule.md'), 'utf8'))
      .replaceAll('spawned subagent via Agent', 'spawned subagent via native Codex collaboration');
    writeFile(path.join(targetDir, 'references', '04-tasks-rule.md'), taskRuleReference);
    writeFile(path.join(targetDir, 'references', '10-upgrade.md'), `# Native task-board upgrade

Read deployed board/TRACKER/rules and recover domains, exclusions, language and closing marker; ask only unrecoverable/conflicting values. Probe missing controls and consumer methodology/graph/timer sections independently of the optional spec layer. Emit absent METHODOLOGY.md, ANTI-DRIFT.md and task-graph.md from ref 11 in both spec modes; populate actual domain review/tests. Add missing task-tracker, board skill, active task-rule, template/TRACKER and INDEX consumer sections from refs 02-05; show targeted diffs and apply only authorized edits. Never wholesale replace existing content, task decisions, task-local prompts, timer ids/checkpoints or evidence. Backfill task-specific method/prompt on claim, preserving existing content.

Keep board/task status canonical; graph is derived, preserves all unfinished nodes + latest 10 done, archives older completion evidence before pruning. Restamp only generator provenance in control frontmatter, even on content no-op; task runtime data stays unchanged. Optional spec/design consumers retain their own gate. Main-session task-board reconciles supported native session-reminders timers on task claim/resume; this upgrade does not create timers merely by installing controls. Verify TOML/frontmatter/paths/links, both spec modes, consumer coherence, unresolved tokens and rerun idempotence; report added/patched/skipped/declined/restamped and runtime limitations. No Git writes.
`);
    writeFile(path.join(targetDir, 'README.md'), '# Codex task board initializer\n\nCreates one canonical task board under `.codex/features/`, plus a native TOML task-tracker agent and Codex skill.\n');
  }

  if (plugin === 'brewcode' && skill === 'teams-setup') {
    writeFile(path.join(targetDir, 'references', 'agent-template.md'), `# Native Codex team-agent template

Create one TOML file under \`.codex/agents/\` with only the supported \`name\`, \`description\`, and \`developer_instructions\` keys. Keep \`description\` to one nonempty role-and-trigger line of at most 100 characters. Use the following body shape exactly; its six headings are ordered and exhaustive:

\`\`\`markdown
## Mission
{One sentence: purpose and current role.}

## Owned surfaces
{Repo-relative paths and responsibilities owned only by this role.}

## Exclusions
{Named neighboring domains and their owners; refuse or coordinate instead of absorbing them.}

## Must-load references
- \`${TEAM_SHARED_REFERENCE}\`
- {Only role-specific rules, conventions, or contracts needed for this task.}

## Unique invariants
{Only role-specific facts and prohibitions not already in the shared team contract or must-load references.}

## Unique verification
{Exact role-specific checks and acceptance evidence.}
\`\`\`

The shared team file owns task acceptance, routing, tracing, return, and colleague contracts. Reference it exactly once and do not copy those contracts or their legacy headings into the agent. Delegate through Codex collaboration with \`task_name\` and \`message\` only. Do not add Markdown frontmatter, tool allowlists, legacy model aliases, or speculative instructions.

This template never applies to \`intent-guard\`. Its sole writer remains the shared superreview pipeline; preserve that review-only profile and its own output contract.
`);
    writeFile(path.join(targetDir, 'README.md'), `# Teams for Codex

Creates and manages project teams backed by native TOML agents in \`.codex/agents/\` and one shared roster/trace contract in \`.codex/teams/<name>/\`.

## Modes

| Mode | Effect |
|---|---|
| \`status\` | Read-only roster, trace, health, policy, and verifier report. |
| \`install\` | Analyze the project, obtain approval for the final roster, create agents, and run independent review. |
| \`upgrade\` | Migrate the shared contract, analyze trace evidence, obtain approval for roster actions, and re-review touched agents. |
| \`enable\` / \`disable\` | Restore or park domain \`.toml\` files byte-identically. |
| \`uninstall\` | Interactive cleanup through \`references/cleanup-flow.md\`; keep shared or declined artifacts. |
| \`purge\` | Confirmed removal of owned domain agents and the selected team directory. |

With no explicit mode, an existing team resolves to \`status\`; otherwise the workflow resolves to \`install\`. Every mutation shows a plan and requires approval before writing.

## Native artifacts

\`\`\`text
.codex/
  agents/
    domain-owner.toml
    domain-owner.toml.disabled
    intent-guard.toml
  teams/<name>/
    team.md
    trace.jsonl  # optional until first trace event
    trace-ops.sh
\`\`\`

Domain TOML contains only \`name\`, \`description\`, and \`developer_instructions\`; every live or parked domain description is one nonempty line of at most 100 characters. The instructions use the six ordered headings documented in \`references/agent-template.md\`; shared acceptance, routing, tracing, return, and colleague rules live once in \`team.md\`. An absent \`trace.jsonl\` is valid until the first event or after cleanup; \`trace-ops.sh add\` creates it safely, while a present target must be a non-symlink regular file. The report root comes from applicable project guidance (default \`.codex/reports\`), uses only \`[A-Za-z0-9._-]+\` non-dot segments, and fails closed on equal-specificity conflicts. Required policy names its shared review-only guard exactly once, including same-line occurrence counting; legacy-absent names no phantom guard. The full roster stays within 2800 characters / 700 exact \`tiktoken==0.13.0\` \`o200k_base\` tokens up to 13 domain rows, plus 80 characters / 20 tokens per row past 13, and each domain \`developer_instructions\` stays within 3200 UTF-8 bytes / 800 exact tokens. Validation requires that already-installed pinned tokenizer and fails closed without installing anything.

New teams use one review-only \`intent-guard\` outside the domain count. Its shared native emitter validates the template, reuses an approved existing non-symlink regular file byte-identically, or atomically publishes an absent target without replacement. Invalid regular files, symlinks, nonregular targets, and lost concurrent creates fail without mutation. It is never a domain owner, reviewer, parked member, or cleanup target.
`);
  }

  if (plugin === 'brewcode' && skill === 'teams-setup') {
    for (const name of CLAUDE_ONLY_TEAMS_REFERENCES) fs.rmSync(path.join(targetDir, name), { force: true });
    const cleanup = path.join(targetDir, 'references', 'cleanup-flow.md');
    writeFile(cleanup, fs.readFileSync(cleanup, 'utf8').replaceAll('{name}.md', '{name}.toml'));

    // Suites test `.codex/agents/<name>.toml` via path-less JS tokens (`${f}.md`, `['alpha-agent.md']`, `\.md\.bak-`):
    // every `.md` here is an agent except fixture-written markdown (KEEP_MD) -> flip file-wide.
    const KEEP_MD = /^(?:team|README|framework-files)$/;
    for (const name of ['suite-intent-guard.mjs', 'suite-lifecycle.mjs', 'suite-parked-conflict.mjs']) {
      const file = path.join(targetDir, 'tests', name);
      writeFile(file, fs.readFileSync(file, 'utf8').replace(
        /([A-Za-z0-9_${}-]+)(\\?)\.md\b/g,
        (whole, stem, escape) => (KEEP_MD.test(stem) ? whole : `${stem}${escape}.toml`)
      ));
    }
    writeFile(path.join(targetDir, '..', 'superreview-setup', 'scripts', 'emit-intent-guard.sh'), [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      'root="${1:-}"',
      'test -n "$root" || { echo "usage: emit-intent-guard.sh <project-root>" >&2; exit 2; }',
      'SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"',
      'template="$SCRIPT_DIR/../references/intent-guard.toml.template"',
      'agents="$root/.codex/agents"',
      'target="$agents/intent-guard.toml"',
      '',
      'validate() {',
      '  python3 -I -S - "$1" <<\'PY\'',
      'import os, stat, sys, tomllib',
      'path = sys.argv[1]',
      'flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)',
      'fd = -1',
      'try:',
      '    fd = os.open(path, flags)',
      '    if not stat.S_ISREG(os.fstat(fd).st_mode):',
      '        print(f"intent-guard path must be a non-symlink regular file: {path}", file=sys.stderr)',
      '        raise SystemExit(1)',
      '    with os.fdopen(fd, "r", encoding="utf-8") as handle:',
      '        fd = -1',
      '        data = tomllib.loads(handle.read())',
      'except OSError as exc:',
      '    print(f"intent-guard path must be a non-symlink regular file: {path} ({exc})", file=sys.stderr)',
      '    raise SystemExit(1)',
      'except (UnicodeError, tomllib.TOMLDecodeError) as exc:',
      '    print(f"invalid TOML: {exc}", file=sys.stderr)',
      '    raise SystemExit(1)',
      'finally:',
      '    if fd >= 0:',
      '        os.close(fd)',
      'required = {"name", "description", "developer_instructions"}',
      'if set(data) != required:',
      '    print("TOML keys must be exactly name, description, developer_instructions", file=sys.stderr)',
      '    raise SystemExit(1)',
      'if any(type(data[key]) is not str for key in required) or data["name"] != "intent-guard":',
      '    print("intent-guard native fields must be strings and name must be fixed", file=sys.stderr)',
      '    raise SystemExit(1)',
      ...NATIVE_INTENT_GUARD_CONTRACT_PY.split('\n'),
      'PY',
      '}',
      '',
      'validate "$template"',
      'if [ -e "$target" ] || [ -L "$target" ]; then',
      '  validate "$target"',
      '  echo "INTENT_GUARD: REUSE .codex/agents/intent-guard.toml"',
      '  exit 0',
      'fi',
      'mkdir -p "$agents"',
      'tmp="$(mktemp "$agents/.intent-guard.XXXXXX")"',
      'trap \'rm -f "$tmp"\' EXIT HUP INT TERM',
      'cp "$template" "$tmp"',
      'validate "$tmp"',
      'python3 -I -S - "$tmp" "$target" <<\'PY\'',
      'import os, sys',
      'source, target = sys.argv[1:]',
      'try:',
      '    os.link(source, target)',
      'except FileExistsError:',
      '    print(f"intent-guard target appeared during create; refusing overwrite: {target}", file=sys.stderr)',
      '    raise SystemExit(1)',
      'except OSError as exc:',
      '    print(f"intent-guard atomic publish failed for {target}: {exc}", file=sys.stderr)',
      '    raise SystemExit(1)',
      'PY',
      'rm -f "$tmp"',
      'trap - EXIT HUP INT TERM',
      'echo "INTENT_GUARD: CREATED .codex/agents/intent-guard.toml"',
    ].join('\n'), 0o755);
    writeFile(path.join(targetDir, 'tests', 'suite-intent-guard.mjs'), nativeIntentGuardSuite(), 0o755);
    const nativeFramework = fs.readFileSync(path.join(targetDir, 'references', 'framework-files.md'), 'utf8');
    const nativeTeamMatch = nativeFramework.match(/## team\.md\n\n```markdown\n([\s\S]*?)\n```/);
    if (!nativeTeamMatch) throw new Error('native teams framework is missing fenced team.md template');
    for (const name of ['suite-lifecycle.mjs', 'suite-parked-conflict.mjs']) {
      const file = path.join(targetDir, 'tests', name);
      let value = rewriteNativeLifecycleSuite(fs.readFileSync(file, 'utf8'), nativeTeamMatch[1]);
      if (name === 'suite-lifecycle.mjs') value = value.replace('nativeTeam(root, rows)', 'nativeTeam(root, rows, separator)');
      if (name === 'suite-lifecycle.mjs') value = replaceMarked(value, '// BEGIN SOURCE UNATTENDED UPGRADE', '// END SOURCE UNATTENDED UPGRADE', '// Unattended upgrade cases run in the source suite only: references/mode-upgrade.md is not projected.');
      writeFile(file, value, 0o755);
    }

    // Manifest: canonical `.codex/package/plugin.json`, installed `.codex-plugin/plugin.json`; verifier runs in both,
    // its isolated regression suite stays anchored to the canonical one.
    const verifier = path.join(targetDir, 'scripts', 'verify-team.sh');
    let verifierText = fs.readFileSync(verifier, 'utf8');
    verifierText = replaceMarked(
      verifierText,
      '# BEGIN CLIENT AGENT VALIDATION',
      '# END CLIENT AGENT VALIDATION',
      nativeTeamAgentValidation()
    );
    verifierText = replaceMarked(
      verifierText,
      '# BEGIN LIVE CLIENT AGENT CHECK',
      '# END LIVE CLIENT AGENT CHECK',
      `# BEGIN LIVE CLIENT AGENT CHECK
          native_kind=domain
          [ "$agent" = "intent-guard" ] && native_kind=review-only
          set +e
          native_out=$(check_native_agent ".codex/agents/\${agent}.toml" "$agent" "$native_kind")
          native_rc=$?
          set -e
          if [ "$native_rc" -eq 0 ]; then
            echo "OK"
            if [ "$native_kind" = "domain" ] && [ "$shared_contract_present" -ne 1 ]; then
              echo "  CHECK: compact six-heading profile ... FAIL (shared team contract missing; interrupted install/unsafe migration)"
              FAIL=1
            elif [ "$native_kind" = "domain" ]; then
              echo "  CHECK: structurally parsed six-heading developer_instructions ... OK"
            fi
          else
            echo "FAIL"
            printf '%s\n' "$native_out"
            FAIL=1
          fi
          # END LIVE CLIENT AGENT CHECK`
    );
    verifierText = verifierText.replace(
      'PLUGIN_JSON="$SCRIPT_DIR/../../../.codex-plugin/plugin.json"',
      'PLUGIN_JSON="$SCRIPT_DIR/../../../.codex-plugin/plugin.json"\n[ -f "$PLUGIN_JSON" ] || PLUGIN_JSON="$SCRIPT_DIR/../../../package/plugin.json"'
    ).replace(
      'esac\nTODAY=$(date +%F)',
      `esac
PV=$(grep -aoE 'brewcode-meta: version=[0-9]+\\.[0-9]+\\.[0-9]+' "$SCRIPT_DIR/../SKILL.md" 2>/dev/null | head -1 | sed 's/.*version=//' || true)
case "$PV" in
  [0-9]*.[0-9]*.[0-9]*) : ;;
  *) printf 'ERROR:cannot resolve source plugin version (X.Y.Z) from %s\\n' "$SCRIPT_DIR/../SKILL.md"; exit 1 ;;
esac
TODAY=$(date +%F)`
    ).replaceAll('frontmatter', 'TOML agent schema');
    writeFile(verifier, verifierText, 0o755);
    const detector = path.join(targetDir, 'scripts', 'detect-mode.sh');
    writeFile(detector, fs.readFileSync(detector, 'utf8').replace(
      'esac\n\n# content_version self-location:',
      `esac
PLUGIN_VERSION=$(grep -aoE 'brewcode-meta: version=[0-9]+\\.[0-9]+\\.[0-9]+' "$SCRIPT_DIR/../SKILL.md" 2>/dev/null | head -1 | sed 's/.*version=//' || true)
case "$PLUGIN_VERSION" in
  [0-9]*.[0-9]*.[0-9]*) : ;;
  *) printf 'ERROR:cannot resolve source plugin version (X.Y.Z) from %s\\n' "$SCRIPT_DIR/../SKILL.md"; exit 1 ;;
esac

# content_version self-location:`
    ), 0o755);
    const profileSuite = path.join(targetDir, 'tests', 'suite-agent-profile-contract.mjs');
    let profileText = fs.readFileSync(profileSuite, 'utf8')
      .replace(
        "const canonicalSkillPath = join(repo, 'brewcode', 'skills', 'teams-setup', 'SKILL.md');",
        "const canonicalSkillPath = join(repo, 'brewcode', '.codex', 'skills', 'teams-setup', 'SKILL.md');"
      )
      .replace(
        "const verifierPath = join(repo, 'brewcode', 'skills', 'teams-setup', 'scripts', 'verify-team.sh');",
        "const verifierPath = join(repo, 'brewcode', '.codex', 'skills', 'teams-setup', 'scripts', 'verify-team.sh');"
      )
      .replace(
        'const representativeBody = profileBody(representative);',
        'const representativeBody = profileBody(representative);\nconst runtimeRepresentativeBody = profileBody(representativeProfile(projectedTemplate));'
      )
      .replace(
        "join(repo, 'brewcode', '.codex-plugin', 'plugin.json')",
        "join(repo, 'brewcode', '.codex', 'package', 'plugin.json')"
      )
      .replace(
        `const pluginVersion = JSON.parse(readFileSync(
  join(repo, 'brewcode', '.codex', 'package', 'plugin.json'), 'utf8',
)).version;`,
        "const pluginVersion = (/brewcode-meta: version=([0-9]+\\.[0-9]+\\.[0-9]+)/.exec(canonicalSkill) || [])[1];"
      )
      .replace('return `${canonicalTeam', 'return `${projectedTeam')
      .replace('return instantiateTeamTemplate(canonicalTeam', 'return instantiateTeamTemplate(projectedTeam')
      .replace('const oversized = `${representativeBody}', 'const oversized = `${runtimeRepresentativeBody}')
      .replace('mutate(representativeBody)', 'mutate(runtimeRepresentativeBody)')
      .replaceAll('join(world, SOURCE_CLIENT_DIR', "join(world, '.codex'")
      .replaceAll('`${name}.md`', '`${name}.toml`')
      .replaceAll("'build-eng.md.disabled'", "'build-eng.toml.disabled'")
      .replaceAll("'build-eng.md'", "'build-eng.toml'")
      .replace(
        "result.output.includes('ceilings are 3200 bytes and 800 tokens, frontmatter excluded')",
        "result.output.includes('ceilings are 3200 bytes and 800 tokens')"
      )
      .replace('an oversized body fails even with small frontmatter',
        'an oversized developer_instructions value fails')
      .replace('body only (frontmatter excluded): <=3200 bytes',
        '`developer_instructions` only: <=3200 bytes')
      .replace('a fully legacy team remains runnable while upgrade is required',
        'a structurally parsed native agent without six headings fails')
      .replace("check('verifier.legacyMigrationSafe.exit', result.status, 0,",
        "check('verifier.legacyMigrationSafe.exit', result.status, 1,")
      .replace(
        "result.output.includes('has no Shared Agent Contract (legacy team)')\n      && result.output.includes('legacy repeated/unknown profile shape')",
        "result.output.includes('body headings must be exactly the six ordered teams-setup headings in developer_instructions')"
      );
    profileText = replaceMarked(
      profileText,
      '// BEGIN PROJECTED WORKFLOW CONTRACT',
      '// END PROJECTED WORKFLOW CONTRACT',
      nativeTeamWorkflowProfileChecks()
    );
    profileText = replaceMarked(
      profileText,
      '// BEGIN SOURCE TOKENIZER HARDENING',
      '// END SOURCE TOKENIZER HARDENING',
      '// Tokenizer hardening runs once in the source suite: it targets the same canonical preparer bytes.'
    );
    profileText = replaceMarked(
      profileText,
      '// BEGIN RUNTIME AGENT FIXTURES',
      '// END RUNTIME AGENT FIXTURES',
      nativeTeamFixtureBlock()
    );
    profileText = replaceMarked(
      profileText,
      '// BEGIN SOURCE FRONTMATTER BUDGET FIXTURE',
      '// END SOURCE FRONTMATTER BUDGET FIXTURE',
      nativeTeamSchemaFixtures()
    );
    profileText = replaceMarked(
      profileText,
      '// BEGIN SOURCE YAML DESCRIPTION FIXTURES',
      '// END SOURCE YAML DESCRIPTION FIXTURES',
      nativeDescriptionFixtures()
    );
    profileText = profileText.replace(
      "console.log('suite-agent-profile-contract.mjs');",
      `const nativeVerifier = readFileSync(verifierPath, 'utf8');
check('codex.verifier.tomllib', nativeVerifier.includes('import tomllib'), true,
  'native verifier parses TOML structurally');
check('codex.verifier.noYamlParser', nativeVerifier.includes('NR == 1 && $0 == "---"'), false,
  'native verifier has no YAML fence parser');
check('codex.verifier.exactKeys',
  nativeVerifier.includes('required = {"name", "description", "developer_instructions"}'), true,
  'native verifier pins the exact supported top-level schema');
check('codex.verifier.normalizedAllowlist', nativeVerifier.includes('approved_contracts'), true,
  'native verifier uses a closed normalized contract allowlist');
check('codex.verifier.noMutationVerbDenylist',
  nativeVerifier.includes('forbidden_action') || nativeVerifier.includes('weakening ='), false,
  'native verifier contains no mutation-verb denylist');

console.log('suite-agent-profile-contract.mjs');`
    );
    writeFile(profileSuite, profileText, 0o755);
  }

  if (plugin === 'brewtools' && skill === 'text-optimize') {
    for (const file of walkFiles(targetDir)) {
      const data = fs.readFileSync(file);
      if (data.includes(0)) continue;
      const value = data.toString('utf8')
        .replaceAll('npm install example-lib', 'npm install example-lib@1.0.0')
        .replaceAll('npm install -g tool-name', 'npm install -g tool-name@1.0.0');
      fs.writeFileSync(file, value, 'utf8');
    }

  }
}

// Claude-only invocation wording in model-invocable source bodies: Codex has no allowed-tools or Skill tool.
// Each pattern must match; a moved passage throws instead of shipping a stale permission claim.
const INVOCATION_BODY_REWRITES = {
  'brewtools/text-optimize': [
    [/ The `allowed-tools` rule pre-approves exactly that shape; any\s+other prompts\./, ''],
    // Claude spawns general-purpose + skill-local worker; Codex keeps the native text-optimizer role.
    [/Agent\(subagent_type: "general-purpose", (model: "[^"]+", description: "text-optimizer: )/, 'Agent(subagent_type: "text-optimizer", $1'],
    [/WORKER: Read \$\{CLAUDE_SKILL_DIR\}\/agents\/text-optimizer\.md whole and follow it;/,
      'WORKER: Read <plugin-root>/agents/text-optimizer.toml developer_instructions whole and follow them;'],
  ],
  'brewtools/text-human': []
};

function nativeInvocationBody(plugin, skill, body) {
  const extra = INVOCATION_BODY_REWRITES[`${plugin}/${skill}`];
  if (!extra) return body;
  const rewrites = [
    ...extra,
    [/Fired by Claude mid-task\s+\(`Skill` tool\), `args` is the prompt/, 'Invoked implicitly mid-task, the invocation text is the prompt'],
    [/\n+## Notes\n\n- Permissions: model-invocable(?:(?!\n#)[\s\S])*$/, '\n']
  ];
  let text = body;
  for (const [pattern, to] of rewrites) {
    if (!pattern.test(text)) throw new Error(`INVOCATION_BODY_REWRITES for ${plugin}/${skill} no longer matches: ${pattern}`);
    text = text.replace(pattern, to);
  }
  return text;
}

function generateSkill(plugin, skill) {
  const sourceDir = path.join(REPO_ROOT, plugin, 'skills', skill);
  const targetDir = path.join(REPO_ROOT, plugin, '.codex', 'skills', skill);
  const source = fs.readFileSync(path.join(sourceDir, 'SKILL.md'), 'utf8');
  const { values, body } = readFrontmatter(source);
  const description = values.description || `${skill} workflow for Codex.`;
  const nativeDescription = effectiveDescription(plugin, skill, transformText(description));
  const special = specialSkill(plugin, skill, nativeDescription);

  fs.mkdirSync(targetDir, { recursive: true });
  if (special) {
    copyTransformedTree(sourceDir, targetDir);
    const workflow = plugin === 'brewcode' && skill === 'teams-setup'
      ? `\n${nativeTeamsWorkflow(body)}\n`
      : MANUAL_NATIVE_SKILLS.has(`${plugin}/${skill}`) ? '' : `
## Complete native workflow

Follow every phase below. When a phase delegates work, use Codex collaboration with only \`task_name\` and \`message\`; treat each "Codex delegation brief" block as role and message content, not executable syntax. ${nativeUserGateContract()} Resolve \`<skill-directory>\`, \`<plugin-root>\`, \`<project-root>\`, and \`<arguments>\` before running commands.

${nativeWorkflowText(nativeInvocationBody(plugin, skill, body))}
`;
    writeFile(path.join(targetDir, 'SKILL.md'), `${special.trimEnd()}\n${workflow}`);
    generateSpecialResources(plugin, skill, sourceDir, targetDir);
  } else {
    copyTransformedTree(sourceDir, targetDir);
    const runtimeNote = `Resolve \`<skill-directory>\` to the directory containing this SKILL.md, \`<plugin-root>\` to the plugin root, \`<project-root>\` to the current repository root, and \`<arguments>\` to the invocation text before executing referenced commands. Use Codex collaboration tools for sub-agents. ${nativeUserGateContract()}\n\n`;
    writeFile(
      path.join(targetDir, 'SKILL.md'),
      `---\nname: ${skill}\ndescription: ${JSON.stringify(transformText(description))}\n---\n\n${runtimeNote}${transformText(body)}`
    );
  }
  const emittedSkill = path.join(targetDir, 'SKILL.md');
  const emittedText = fs.readFileSync(emittedSkill, 'utf8');
  if (!emittedText.includes(nativeUserGateContract())) {
    writeFile(emittedSkill, `${emittedText.trimEnd()}\n\n## Native user gates\n\n${nativeUserGateContract()}\n`);
  }
  writeFile(path.join(targetDir, 'agents', 'openai.yaml'), openAiYaml(plugin, skill, nativeDescription));
}

// Source agent rules carried verbatim (line breaks kept) into the hand-written native instructions.
const NATIVE_AGENT_CARRIED_RULES = { 'text-optimizer': ["A block between another tool's begin/end markers"] };

function sourceRuleLines(source, prefix, agentName) {
  const lines = source.split('\n');
  const start = lines.findIndex((line) => line.startsWith(prefix));
  const end = lines.findIndex((line, index) => index >= start && line.trimEnd().endsWith('.'));
  if (start < 0 || end < 0) throw new Error(`Carried rule for ${agentName} no longer in source: ${JSON.stringify(prefix)}`);
  return lines.slice(start, end + 1).join('\n');
}

// Skill-local worker prompts (stamp-only frontmatter, no description) that Codex still ships as native agents.
const SKILL_WORKER_AGENTS = {
  'text-optimizer': {
    source: 'skills/text-optimize/agents/text-optimizer.md',
    description: 'Optimizes text/docs for LLM token efficiency. Triggers: optimize prompt, reduce tokens, compress.'
  }
};

function generateAgent(plugin, agentName) {
  const worker = SKILL_WORKER_AGENTS[agentName];
  const sourceFile = path.join(REPO_ROOT, plugin, worker ? worker.source : path.join('agents', `${agentName}.md`));
  const targetFile = path.join(REPO_ROOT, plugin, '.codex', 'agents', `${agentName}.toml`);
  const source = fs.readFileSync(sourceFile, 'utf8');
  const { values } = readFrontmatter(source);
  const description = transformText(worker?.description || values.description || `${agentName} specialist.`, { agent: true });
  const nativeInstructions = {
    'agent-creator': `Create or improve Codex custom-agent TOMLs. Use one standalone file per agent under project .codex/agents/ or personal ~/.codex/agents/. Require name, description, and developer_instructions. Use only supported optional configuration keys. Validate TOML with Python tomllib and keep the role narrow. For a teams-setup domain agent, use exactly these six ordered developer_instructions headings: ${TEAM_AGENT_HEADINGS.map((heading) => `## ${heading}`).join(', ')}. Under Must-load references include exactly one \`${TEAM_SHARED_REFERENCE}\` entry; keep shared task acceptance, routing, tracing, return, and colleague contracts only in that file. Never apply the team profile to intent-guard, whose shared superreview pipeline remains its sole writer. For every non-team agent, retain the generic contract: emit output discipline (return a verdict plus file:line pointers; write bulk material to a file and return its path), and, only for agents that write code, scripts, SQL, schemas, infrastructure, or configuration, scope fit plus etalon-first (${ETALON_SENTENCE}). Report agent paths and a validation verdict, not full agent bodies.`,
    'bash-expert': `Write and review portable shell automation. Default to strict mode, quote expansions, avoid destructive operations, keep output deterministic, and make failure states explicit. Validate syntax with bash -n and use shellcheck when available. Never expose secrets or mutate systems outside the requested scope.`,
    'hook-creator': `Create or improve Codex hooks using current official schemas. Use hooks.json or config.toml at an active .codex layer. Command handlers use one command string, timeout in seconds, and JSON stdin and stdout. Respect matcher limitations, test malformed input and timeout behavior, and explain review through /hooks after definitions change.`,
    'skill-creator': `Create or improve Codex skills. SKILL.md frontmatter contains only name and description and uses lowercase hyphen-case folders. Keep instructions concise, add agents/openai.yaml when appropriate, and colocate reusable scripts, references, and assets. Run the Codex skill quick validator and forward-test without production side effects.`,
    'deploy-admin': `Plan and execute deployment work only within explicit authorization. Inspect repository deployment documentation and CI first, pin every dependency, preserve rollback and safety gates, and default smoke tests to mocks. Do not release, push, or mutate production without confirmation.`,
    'ssh-admin': `Perform SSH diagnostics and administration conservatively. Confirm target and scope, default to read-only commands, redact credentials, and require explicit confirmation for remote mutation, service restarts, firewall changes, or destructive actions. Return commands and observed evidence.`,
    'text-optimizer': `Optimize text for clarity and token efficiency while preserving every load-bearing constraint, identifier, example, and safety rule. Match the artifact's language and house style, measure the result, and explain material removals. Write only to the requested path.`
  }[agentName];
  if (!nativeInstructions) throw new Error(`Missing native instructions for ${plugin}/${agentName}`);
  const carried = (NATIVE_AGENT_CARRIED_RULES[agentName] || []).map((prefix) => sourceRuleLines(source, prefix, agentName));
  const instructions = [nativeInstructions, ...carried].join('\n').replaceAll("'''", "' ' '").trim();
  writeFile(
    targetFile,
    `name = ${JSON.stringify(agentName)}\ndescription = ${JSON.stringify(description)}\ndeveloper_instructions = '''\n${instructions}\n'''\n`
  );
}

function buildDistribution() {
  const pluginsRoot = path.join(REPO_ROOT, '.codex', 'plugins');
  fs.rmSync(pluginsRoot, { recursive: true, force: true });
  fs.mkdirSync(pluginsRoot, { recursive: true });
  for (const plugin of Object.keys(PLUGINS)) {
    const canonical = path.join(REPO_ROOT, plugin, '.codex');
    const dist = path.join(pluginsRoot, plugin);
    fs.mkdirSync(path.join(dist, '.codex-plugin'), { recursive: true });
    fs.copyFileSync(path.join(canonical, 'package', 'plugin.json'), path.join(dist, '.codex-plugin', 'plugin.json'));
    // MIT notice must travel with every copy: root LICENSE byte-for-byte at each package root.
    fs.copyFileSync(path.join(REPO_ROOT, 'LICENSE'), path.join(dist, 'LICENSE'));
    fs.cpSync(path.join(canonical, 'skills'), path.join(dist, 'skills'), { recursive: true });
    // Agents ship too: skill assets resolve the roster as `$SKILL_DIR/../../agents`; without it they abort installed.
    fs.cpSync(path.join(canonical, 'agents'), path.join(dist, 'agents'), { recursive: true });
    if (!fs.existsSync(path.join(canonical, 'hooks'))) continue;
    fs.cpSync(path.join(canonical, 'hooks'), path.join(dist, 'hooks'), { recursive: true });
    const hooksFile = path.join(dist, 'hooks', 'hooks.json');
    const hooks = fs.readFileSync(hooksFile, 'utf8').replaceAll('${PLUGIN_ROOT}/.codex/hooks/', '${PLUGIN_ROOT}/hooks/');
    fs.writeFileSync(hooksFile, hooks, 'utf8');
  }
  // Dist is one level deeper: each dist markdown rebased from its canonical file, after all plugins exist.
  for (const plugin of Object.keys(PLUGINS)) {
    const dist = path.join(pluginsRoot, plugin);
    for (const target of walkFiles(path.join(dist, 'skills')).filter((file) => file.endsWith('.md'))) {
      rebaseCopiedMarkdown(path.join(REPO_ROOT, plugin, '.codex', path.relative(dist, target)), target);
    }
  }
}

function main() {
  for (const [plugin, definition] of Object.entries(PLUGINS)) {
    const codexRoot = path.join(REPO_ROOT, plugin, '.codex');
    fs.rmSync(path.join(codexRoot, 'skills'), { recursive: true, force: true });
    fs.rmSync(path.join(codexRoot, 'agents'), { recursive: true, force: true });
    fs.mkdirSync(path.join(codexRoot, 'agents'), { recursive: true });
    for (const skill of definition.skills) generateSkill(plugin, skill);
    for (const agent of definition.agents) generateAgent(plugin, agent);
  }
  for (const [source, target] of copiedMarkdown) if (fs.existsSync(target)) rebaseCopiedMarkdown(source, target);
  buildDistribution();
  if (unresolvedLinks.length) process.stderr.write(`generate-compat: relative links left as is, target missing in repo:\n${unresolvedLinks.map((entry) => `- ${entry}`).join('\n')}\n`);
}

main();
