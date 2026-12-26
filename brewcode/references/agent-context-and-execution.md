# Agent context, execution modes, limits, debugging

> verified_on: 2.1.355

`[changelog]` marks a fact whose only proof is the changelog; the rest comes from the docs or a probe.

## What a subagent inherits

| Context | Inherited | Notes |
|---|---|---|
| CLAUDE.md (user, project, local), loaded `AGENTS.md`, `.claude/rules/*.md`, `MEMORY.md` of main's auto memory | yes | not for `Explore`, `Plan`, `web-fetch` and agents with `omitClaudeMd: true` (managed policy stays, except for managed agents). A subdirectory's CLAUDE.md and matching path-scoped rules still load once the agent works there |
| Git status | snapshot at start | none outside Git, with `includeGitInstructions` off, or for `Explore` and `Plan` |
| Permissions | yes | the main conversation's mode decides: Permission Modes in `agent-frontmatter-fields.md` |
| Tools, MCP servers | filtered | the two filters in `agent-scope-and-tools.md` |
| Names of other agents | with `SendMessage` | `main` and the agents named before this one started |
| Claude Code system prompt | no | the agent's body plus environment details replace it. Headless `--append-subagent-system-prompt[-file]` adds text for every non-fork subagent |
| Conversation, invoked skills, output style | no | a fork inherits them. An agent's own `memory:` loads |
| Context window size | no | the agent's own model decides |

With `omitClaudeMd`, put the rules the task needs into the delegation prompt.

## Skills: preload or runtime

- **Preload**, `skills:` in frontmatter: the full text enters the context at startup, first 32 distinct names. For a skill the agent needs on every run.
- **Runtime**, `Skill` in `tools:`: the agent calls any project, user or plugin skill, listed or not, and pays context only then. A skill name never goes into `tools:`.

Both reach only model-invocable skills (which Brewcode skills are: `frontmatter-fields.md` Invocation). One with `disable-model-invocation: true` is skipped at preload with a debug line only (`Skill '<name>' specified in frontmatter was not found`), and the `Skill` tool refuses it: the agent reads its files with `Read`.

An agent spawned by a skill does not know the skill's directory. Pass a reference of up to 50 lines in the `Agent` prompt, a longer one by path, and only that of the chosen mode.

A plugin agent's body gets `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PLUGIN_DATA}`, `${CLAUDE_PROJECT_DIR}` and `${user_config.KEY}` filled in at load (a sensitive value becomes a placeholder). Bare `$CLAUDE_PLUGIN_ROOT` and `:-fallback` forms stay text, and the Bash tool does not have the variable. A project agent gets nothing filled in: use repo-relative paths.

## Execution modes

If the `Agent` result says `Async agent launched successfully`, the default in a terminal, end the turn and go on when every agent has reported; a skill that needs its `allowed-tools` afterwards waits inside the turn instead (`execution-model.md` Tool pre-approval). Otherwise the call waited: go on at once; the report stands in the result or, in auto mode, in the message of the agent that the result names.
`run_in_background: false` waits only in `-p`/SDK and with `CLAUDE_CODE_FORK_SUBAGENT=0`; elsewhere the key is absent and ignored. Passing it does no harm; why a skill that waits passes it in every call: `execution-model.md` Tool pre-approval.

A spawn runs in the background, except:

| Case | Mode | Note |
|---|---|---|
| an in-process teammate spawns | foreground | `background: true` in the definition is an error; `run_in_background: true` is an error or ignored |
| `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` | foreground | background commands are off too |
| a subagent spawns in `-p`, SDK, desktop, VS Code | foreground | in a terminal the child runs in the background and its spawner waits for it |

- A background subagent has the smaller tool pool. Its permission prompts appear in the main session; an answer that outlasts the call applies to the whole session.
- A resumed subagent runs in the background with the tool pool of its first run.
- The report is marked as the subagent's words: approvals in it carry no user authority. A line `[harness: subagent output matched instruction-shaped pattern(s):` warns about its text and is not an error.
- A background subagent's shell command can move to the background after 3 minutes [changelog 2.1.318], or after one when a message waits, on Bedrock, Vertex and Foundry or with telemetry off, not in `-p` [changelog 2.1.352]. An early Bash return is not completion: read the background ID.
- A `-p` run waits up to 10 minutes for background work after its last turn (`CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS`). Below 2.1.354 it could end before the report: keep long fan-outs in the foreground there [changelog].

## Limits

No wall-clock limit for a subagent exists, in frontmatter, settings or environment. One turn is one model reply with all its parallel tool calls.

| Variable (settings `env`) | Bounds | Default |
|---|---|---|
| `CLAUDE_CODE_MAX_TURNS` | turns when no limit is passed; `--max-turns` wins | none |
| `API_TIMEOUT_MS` | the wait until an API request starts to answer; a streaming reply may run longer | 10 min |
| `CLAUDE_ASYNC_AGENT_STALL_TIMEOUT_MS` | a stalled subagent; streaming resets it | 10 min |
| `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` | subagents at once | 64 (32 with 4 GB of memory or less; 20 before 2.1.349) |
| `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` | layers below main; `1` = no nesting | 3 |
| `BASH_DEFAULT_TIMEOUT_MS`, `BASH_MAX_TIMEOUT_MS` | one foreground command; at its `timeout` it moves to the background. With `run_in_background: true` a `-p` run stops it after its `timeout` (10 min, at most 2 h: `was stopped after reaching its background time limit`), a terminal session does not (2.1.355, probe) | 2 min, 10 min |

At the concurrency limit a spawn is refused with `Concurrent subagent limit reached`; from 2.1.354 Claude launches the rest as others finish. `/subtask` forks and resumed agents count but are never refused; workflow agents and teammates do not count. No cap on the total per session exists.

**`maxTurns` reached:** written files stay; since 2.1.246 the caller gets a result marked partial (`NOTE: this agent stopped at its N-turn limit`) with a `SendMessage` continuation hint. Unwritten analysis can be lost, so pair `maxTurns` with checkpoints.

## Hooks and recovery

- `PreToolUse` runs inside the subagent (`agent_id`, `agent_type` in its input) and is the only place for a time limit: warn at 80% of the budget; at 100% leave only `Read`, `Write`, `Edit`, `SubagentHandback` and `StructuredOutput`, else the report is lost. Ready-made: `/brewtools:agent-deadline-setup`.
- `SubagentStop`: exit 2 or `decision: "block"` forces continuation; `last_assistant_message` is the report in every mode from 2.1.353, except for an agent with an output schema (`PreToolUse:StructuredOutput`) [changelog 2.1.354]. Older CLI in auto mode: `PreToolUse:SubagentHandback`, `tool_input.message`. More: `hooks-events.md` "Subagent report and synthetic prompts".
- Transcript: `projects/{project}/{sessionId}/subagents/agent-{agentId}.jsonl` in the config directory.
- `SendMessage` to an ID or name resumes a finished or `TaskStop`-stopped subagent with its context. A name now held by a newer agent is refused; after a restart a name from before the last compaction needs the ID. `Explore` and `Plan` started in the foreground return no ID: give them a `name` to resume them.
- `TaskStop` stops a subagent, also one that the calling subagent started [changelog 2.1.349]. One that the user stopped with `x` refuses messages; after Ctrl+C Claude can resume it on request [changelog 2.1.349].
- `isolation: worktree` is safe for a resumed agent from 2.1.354; before, one that had changed nothing could edit the main checkout [changelog].
- API error: a foreground run returns its partial text with a note, or `Agent terminated early due to an API error`; a background run is marked failed with its last output. A report that opens with `⚠ This agent switched to <model>` finished on a fallback model.

## Debugging

- `claude --debug` writes `debug/<session-id>.txt` in the config directory: skipped files, YAML errors, unknown keys (`does not recognize or apply`), `invalid autoCompactWindow`, skipped skills and hooks.
- `claude plugin validate <plugin-dir>` exits 1 on frontmatter that does not parse. It is silent on unknown keys, bad values and a missing `name`. It also takes an `agents` folder.
- `/status` names broken and oversized agent files; `/tasks` shows the model of a running agent.

| Symptom | Cause | Fix |
|---|---|---|
| file ignored | not on the walk-up path; no `name`, or `---` not on line 1; `strictPluginOnlyCustomization` | move it to the launch folder's repo root; fix the frontmatter |
| new or edited agent not picked up | written in this turn; an added folder; `--disable-slash-commands` | it counts from the user's next message; restart for the last two |
| a declared tool is absent | a filter removed it, or `Glob`/`Grep` stand next to `Bash` | check the pool in `agent-scope-and-tools.md` |
| plugin agent has every tool and its file name as name | frontmatter did not parse | validate the plugin |
| hooks, `mcpServers` or `permissionMode` ignored | plugin agent; untrusted folder; main's mode or managed policy wins | project or user agent; trust that exact folder |
| stops early | `maxTurns` | raise it, resume from the checkpoint |

Sources: [subagents](https://code.claude.com/docs/en/sub-agents), [variables](https://code.claude.com/docs/en/env-vars)
