# Agent frontmatter fields

> verified_on: 2.1.355

Frontmatter stands between two `---` lines, the first one on line 1; the Markdown below it becomes the system prompt.

```markdown
---
name: api-reviewer
description: "Reviews API changes against the contract. Triggers: review api, check contract, breaking change."
model: inherit
maxTurns: 60
tools: Read, Bash
color: cyan
---

# API reviewer

Compares every changed endpoint with `docs/openapi.yaml` and reports each break as `path:line`.
```

Emit only fields of this page. An unknown key is ignored without an error; `claude --debug` names it (`does not recognize or apply`). Exception: an agent of a project carries the freshness fields `last_updated`, `update_every`, `update_mode`, `update_compress`, `update_protocol`, defined in `skills/freshness-setup/references/freshness.md`.

## Required fields

- `name`: at most 256 characters, no leading `-`, no `:`. Lowercase words with hyphens are the house convention. Hooks receive it as `agent_type`; the file name need not match. A plugin agent runs as `<plugin>:<subfolder>:<name>`. The manifest key `agents` takes `.md` paths only, replaces the scan of `agents/` and drops the subfolder from the name.
- `description`: tells Claude when to delegate. Rules: Description Budget in `agent-template.md`.

**A broken project or user file is skipped:** without a `name`, or with `---` not on line 1, it counts as documentation and nothing is logged; a bad `name`, a missing `description` or YAML that does not parse leaves a debug line.
**A broken plugin file still loads:** without a `name` it takes the file name; when its YAML does not parse, every other field is dropped too: it is listed as `Agent from <plugin> plugin` and has all tools. Run `claude plugin validate <plugin-dir>` after you write one: a tab, or an unclosed quote in a value without `: `, gives rc 1; `tools: [Read` and wrong values do not.
Frontmatter over 65536 UTF-16 units, the trailing newline included, does not load; `/status` names the file.

## Optional fields

`files` = not in `--agents` JSON. `not plugin` = a plugin agent ignores the field.

| Field | Values | Where | Notes |
|---|---|---|---|
| `model` | alias (`opus`, `sonnet`, `haiku`, `fable`), full ID or `inherit` | all | an alias follows the provider's current model, never write its version. Omitted: Model Precedence in `agent-scope-and-tools.md` |
| `effort` | `low`, `medium`, `high`, `xhigh`, `max` | all | session default `medium`, on older models `high` or `xhigh`; set it only when the role needs a fixed level |
| `maxTurns` | positive integer | all | no limit by default; at the limit the output comes back marked partial |
| `autoCompactWindow` | integer from 100000 | all | compacts this agent earlier, never later. Plain integer; a smaller value is ignored (`invalid autoCompactWindow` in the debug log). With `CLAUDE_CODE_AUTO_COMPACT_WINDOW` the lowest value wins. No effect as main session |
| `tools` | comma or YAML list | all | omitted = every tool of the pool. Resolved after `disallowedTools` |
| `disallowedTools` | comma or YAML list | all | removes whole tools: `Bash(git push *)` removes all of `Bash`. For one command use a `permissions.deny` rule |
| `skills` | comma or YAML list | all | preloads the full text of up to 32 model-invocable skills |
| `color` | Colors in `agent-template.md` | files | |
| `memory` | `user`, `project`, `local` | all | persistent folder, see below |
| `background` | `true` | all | stays in the background even when Claude wants to wait. `false` does not force the foreground. An in-process teammate cannot spawn such an agent |
| `omitClaudeMd` | boolean | all | starts without user, project and local CLAUDE.md and rules (2.1.271); managed policy stays. Ignored as main session |
| `isolation` | `worktree` | all | temporary Git worktree, see below |
| `permissionMode` | Permission Modes below | not plugin | |
| `mcpServers` | names of configured servers, or inline `{name: config}` (`stdio`, `http`, `sse`, `ws`) | not plugin | inline servers live as long as the agent and need the trust described under Hook Events |
| `hooks` | any hook event | not plugin | Hook Events below |
| `initialPrompt` | string | not plugin | first user turn when the agent runs as main session (`--agent`, `agent` setting), commands and skills in it run; the body then replaces the default system prompt |
| `experimental.cacheTtl` | `"5m"`, `"1h"` | files | prompt cache lifetime, nested under `experimental:`. `1h` pays off only for a large static prompt that is reused often |

- **Plugin agents** that need an ignored field: move the agent to `.claude/agents/` or `~/.claude/agents/`, or ship hooks in the plugin's `hooks/hooks.json` and servers in its `.mcp.json`. `permissions.allow` rules apply to the whole session.
- **`effort`, first match wins:** `CLAUDE_CODE_EFFORT_LEVEL`; `effort` of the `Agent` call; this field; the spawner's `effort` or a level set for one turn; `CLAUDE_CODE_SUBAGENT_EFFORT`; the session level when the agent runs on main's model, else that model's own default. `maxEffortLevel` caps it. Thinking has no field: it follows main.
- **MCP entries:** `mcp__github__*` in `tools` gives one server, `mcp__github` in `disallowedTools` removes one, `mcp__*` all. A server name with `__` needs its whole name, `mcp__reports__v2__*`; `mcp__reports` in `disallowedTools` removes `reports__v2` too.
- **`Agent(a, b)` in `tools`** limits the types only for a main session; in a subagent the list is ignored, so use `permissions.deny` `Agent(<name>)`.
- **`memory`** lives in `~/.claude/agent-memory/<name>/`, `.claude/agent-memory/<name>/` or `.claude/agent-memory-local/<name>/`. The prompt gets the first 200 lines or 25 KB of its `MEMORY.md`; `Read`, `Write` and `Edit` are added even to an explicit `tools` list. Without auto memory it does nothing.
- **`isolation`** costs setup and disk per spawn: use it only when several agents change the same files at once. The worktree starts from the remote default branch, so unpushed and uncommitted work is missing; with `worktree.baseRef: "head"` or without a remote it starts from the local `HEAD`, and only uncommitted work is missing. It is removed when nothing changed. Refused there: edits in the main checkout, Git aimed at it (`git -C`, `--git-dir`, `cd`) and `git update-ref`. `git branch -f` and `-D` on the user's other branches run (probe). Do not combine it with `bypassPermissions`: data loss was reported (#29110). Never write `remote`: it belongs to the `Agent` call. In frontmatter it is not rejected: 2.1.354 tries a cloud run and takes a worktree when none is available.

## Permission Modes

Values: `default` (alias `manual`), `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`, `plan`. The main conversation's mode decides:

- main in `bypassPermissions`, `acceptEdits` or `auto`: the agent runs in that mode, the field is ignored. In `auto` the classifier also reviews the final report.
- main in `plan`: the agent stays in plan mode; `dontAsk` then denies what plan mode would ask.
- main in `default` or `dontAsk`: the field applies, except `bypassPermissions`, and `auto` where auto mode is not available; both keep main's mode.

The field is neither a grant nor a limit: narrow an agent with `tools:`. `acceptEdits` accepts file edits and common file commands inside the working directories; `auto` lets a classifier review commands and protected paths; `dontAsk` denies every call that would prompt, `AskUserQuestion` included, while allowed tools still work, except MCP tools marked `requiresUserInteraction` and connector tools the organization set to `ask`; `plan` only reads.

## Hook Events

Every hook event works in agent frontmatter, only while the agent runs. `Stop` becomes `SubagentStop`; `once` is ignored; an `allow` is ignored in auto mode, so approval hooks belong in settings or a plugin's `hooks.json`. As main session the hooks run beside the settings hooks and `Stop` stays `Stop`. Orchestration hooks (`SubagentStart`, `SubagentStop`, `PreToolUse:Agent`) go to settings or `hooks.json`: house rule.

- **Trust:** hooks and inline MCP servers of a project agent need the trust dialog for the exact folder of the agent file. A trusted parent folder or a `-p` session does not count; until then the agent runs without them and only the debug log says so. `~/.claude/agents/` and `--agents` need no trust.
- **Policy:** managed `allowManagedHooksOnly` blocks all of them, `strictPluginOnlyCustomization` with `hooks` those of user, project and added agents. Managed MCP policy, `--strict-mcp-config` and `--bare` filter inline servers.
- **Path:** exec form with `args: ["${CLAUDE_PROJECT_DIR}/.claude/hooks/x.mjs"]`; a relative path starts in the current directory: after a `cd` the hook does not start and the call goes through (probe).
- **Matcher:** the `name`, or `plugin:agent` for a plugin agent. A name with `:` is an unanchored regex: write `^brewcode:agent-creator$`.

Formats: `hooks-events.md`, `hooks-types-config.md`, `hooks-io-contract.md`. Source: [subagents](https://code.claude.com/docs/en/sub-agents)
