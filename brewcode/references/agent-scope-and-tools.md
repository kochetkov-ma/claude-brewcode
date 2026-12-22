# Agent tools, scope, spawn options, model precedence

> verified_on: 2.1.355

## Available tools

A subagent that is not a fork inherits the built-in and MCP tools of the main conversation, then two filters narrow them. Write `tools:` for the pool the agent will really run in.

1. **Every subagent** loses `AskUserQuestion`, `CodeHost`, `EndConversation`, `EnterPlanMode`, `propose_skills`, `ScheduleWakeup`, `WaitForMcpServers` and `Workflow`, even when `tools:` lists them; also `Agent` at the depth limit, and `ExitPlanMode` unless `permissionMode` is `plan`.
2. **A background subagent, the default,** keeps every MCP tool and only these built-in ones: `Read`, `Grep`, `Glob`, `LSP`, `Bash`, `PowerShell`, `Edit`, `Write`, `NotebookEdit`, `WebFetch`, `WebSearch`, `TodoWrite`, `Skill`, `ToolSearch`, `EnterWorktree`, `ExitWorktree`, `Monitor`, `TaskStop`, `SendMessage`, `Artifact`, `ListPlugins`, `ListSkills`, `SearchPlugins`, `SearchSkills`, `REPL` (Code Mode; a `tools:` list must name it), and in auto mode `SubagentHandback`. `Agent` and `ExitPlanMode` follow filter 1 here too.

A foreground subagent keeps everything that filter 1 leaves, `ListAgents` included. An agent-teams teammate has the background pool plus `TaskCreate`, `TaskGet`, `TaskList`, `TaskUpdate`, `CronCreate`, `CronDelete`, `CronList`. A fork (`/subtask`) skips both filters and gets the main conversation's tools, history, system prompt and model; it cannot fork again, and `permissions.deny` `Agent(fork)` stops only forks.

- **Questions.** A subagent cannot ask the user: it returns the question to its caller. Only a conversation fork can; a skill with `context: fork` cannot.
- **`Glob`, `Grep`.** On macOS, Linux and WSL they exist only for an agent whose `tools:` names them and omits `Bash`; next to `Bash` both are dropped without a warning. A searching agent lists either `Bash`, or `Glob, Grep` for a read-only role. A settings allow rule or `disallowedTools: Bash` does not bring them back; naming them in `--tools` or `--allowedTools`, or a session without `Bash`, does so for the whole session.
- **`WebFetch`.** With a claude.ai login the built-in `web-fetch` subagent reads pages by default, under the `WebFetch` permission rules. The main conversation, forks and teammates then have no `WebFetch`; other subagents keep it.
- **Task tools.** A background subagent has none, nor has any agent in a session without them. A body that runs a task graph needs a fallback: keep the plan in the report file and return the order to the caller.
- **Removal is silent.** A launch is refused only when nothing in a non-empty list resolves: `would be spawned with zero tools — refusing`. A list with `Agent` alone is refused at the depth limit. An empty `tools:` list launches an agent without tools. Never list a tool that filter 1 always removes.
- **Old names.** `Task` still works as an alias in `tools:`, write `Agent`. `TaskOutput` is gone: `Read` the task's output file.

## Scope and discovery

| Priority | Location | Scope |
|---|---|---|
| 1 | `.claude/agents/` in the managed settings directory | organization |
| 2 | `--agents` JSON | session |
| 3 | `.claude/agents/` | project |
| 4 | `~/.claude/agents/` | user |
| 5 | `agents/` of a plugin | where the plugin is enabled |

For one name the higher row wins, so check for a managed agent before you call yours authoritative. A plugin agent is named `plugin:subfolder:name` and never collides. Managed `strictPluginOnlyCustomization: ["agents"]` stops user, project and `--add-dir` agents. Do not ship a default `agent` setting in a plugin: it is deprecated since 2.1.323.

`--agents` takes `{"<name>": {"description": "...", "prompt": "..."}}` plus every frontmatter field except `color` and `experimental`; with `-p` also a file path. An invalid value makes `claude` exit 1.

### Discovery: walk-up scan

Claude Code reads every `.claude/agents/` from the current directory up to the repo root, then `~/.claude/agents/` and the folders added with `--add-dir` or `/add-dir`. From 2.1.349 it also reads folders in `permissions.additionalDirectories` of `.claude/settings.local.json` (Git repo, file never tracked, folder outside the working directories, both trusted); the same key in `settings.json` loads none. Subfolders are scanned too: only `name:` identifies an agent.

- Same name on the path: the file closest to the current directory wins. Same name in one folder: one loads, which one is undefined; `/doctor` reports it.
- New and edited files count from the user's next message, not later in the running turn, also in a new `agents` folder (`-p` with stream-json input: there from the message after it) (probe). Restart only for added folders and with `--disable-slash-commands`.
- **Trap:** a session started at the repo root never sees `<module>/.claude/agents/x.md`. Put the agent into the root folder, or start in or add the module. Infer the launch directory, ask the caller when it is unknown, and say where you put the file.
- `.claude/` is a protected path: Protected paths in `hooks-env.md`.

## Agent tool call options

| Option | Notes |
|---|---|
| `subagent_type` | always pass it: without it the call falls back to `general-purpose` or fails |
| `model` | alias only; wins over the definition |
| `effort` | `low` to `max` (2.1.292); wins over the definition, survives a resume, not for forks |
| `isolation` | `worktree` (a fork may take it too), or `remote`: a cloud run, always in the background, not always available |
| `name` | address for `SendMessage`. Without agent teams it is not in the schema but works when passed; else use the agent ID. With agent teams on, a named spawn from an interactive main conversation becomes a teammate that works in main's directory, unless the call itself passes `isolation` or is a fork |
| `run_in_background` | Execution modes in `agent-context-and-execution.md` |

Agent teams are off without `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`, and `-p`/SDK runs have none. A teammate always takes `tools` and `model` from its definition; `disallowedTools`, `effort` and `autoCompactWindow` only in-process, `mcpServers` only in a split pane, `skills` never.

Deny and ask rules can match one parameter as Claude sends it, `*` allowed, an omitted one never matches: `Agent(model:opus)`, `Agent(isolation:*)`, and from 2.1.352 in settings files `mcp__github__create_pull_request(repo:acme*)`. `Agent(<name>)` in `permissions.deny` blocks one agent. An own agent named `Explore` replaces the built-in one; `CLAUDE_CODE_DISABLE_EXPLORE_PLAN_AGENTS=1` removes `Explore` and `Plan`.

## Model Precedence

1. `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`: every subagent, teammate and workflow agent runs on `CLAUDE_CODE_SUBAGENT_MODEL`, or, when that is unset, on main's model; `Explore` then keeps its own. Forks stay on main's model.
2. `model` of the `Agent` call; the `agent.spawn` hook of a mod replaces it.
3. `model:` of the definition, `inherit` included.
4. `CLAUDE_CODE_SUBAGENT_MODEL`: a default, not for `Explore` and `Plan`.
5. The model of the main conversation, or of the spawning subagent for a nested one.

`inherit` also means the spawner's model. An alias of the parent's family keeps the parent's exact version. `availableModels` can substitute a permitted model. `CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL` sets the model of workflow agents only.

## Who spawns

House rule: spawn from the main conversation. Subagents can nest (3 levels by default), but each level costs tokens and loses context. An agent lists `Agent` only when it orchestrates; no shipped agent does. `Skill` is fine for a model-invocable skill needed at run time (`mod-creator`); a user-only skill -> `Read` its files.

`claude -p` from Bash is for one bounded check: one prompt, `timeout`, the exit code read without a pipe.

Sources: [subagents](https://code.claude.com/docs/en/sub-agents), [permissions](https://code.claude.com/docs/en/permissions)
