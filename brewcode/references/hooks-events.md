# Hook Events Reference

Facts hold on Claude Code 2.1.301+, checked on 2.1.355. A version tag marks something newer. Tags: `probe` = seen live, undocumented; `changelog` = release note only; no tag = [official docs](https://code.claude.com/docs/en/hooks).
PTU PreToolUse, POT PostToolUse, PR PermissionRequest, SS SessionStart, PCD PostCompact, MD MessageDisplay, SA subagent, AC `additionalContext`, FM frontmatter, DEF default.

## Session Lifecycle

```
Setup (only --init-only, -p --init, -p --maintenance) -> SS
UserPromptSubmit -> UserPromptExpansion (typed command)
  -> PTU -> PR (if permission is needed) -> [tool] -> POT or PostToolUseFailure
  -> PostToolBatch (once per parallel batch) -> next model call
  -> Stop, or StopFailure (API error), or Interrupt
Agent call: PTU -> POT (at launch) and SubagentStart -> [work] -> SubagentStop; a call that waits: POT last
Compaction: PreCompact -> [summary] -> SS `compact`, PCD
```

## All 35 Hook Events

`Blocking?`: can a hook stop the action. What to return: `hooks-io-contract.md`. `?` = optional. Matcher values in backticks are complete. Tool fields = `tool_name`,`tool_input`,`tool_use_id`,`mcp_server`?.

| # | Event | Blocking? | Matcher | Input fields | Since |
|---|---|---|---|---|---|
| 1 | SS | no | source: `startup`,`resume`,`clear`,`compact`,`fork` | `source`,`model`?,`agent_type`?,`session_title`?; on resume/fork after at least one response: `seconds_since_last_response`,`context_tokens`,`prompt_cache_likely_expired`,`estimated_cache_write_usd` |
| 2 | UserPromptSubmit | yes | none | `prompt`,`session_title`?,`attachments[]`? (2.1.348+: `type` `image`/`document`, `media_type`?, `file_path`? for images; `@` files are not listed) |
| 3 | PTU | yes | tool name | tool fields |
| 4 | PR | yes, not by exit 2 | tool name | tool fields without `tool_use_id`,`permission_suggestions[]`? |
| 5 | POT | no | tool name | tool fields,`tool_response`,`duration_ms`? |
| 6 | PostToolUseFailure | no | tool name | tool fields,`error`,`is_interrupt`?,`duration_ms`? |
| 7 | Notification | no | type: `permission_prompt`,`idle_prompt`,`auth_success`,`auth_storage_failure`,`elicitation_dialog`,`elicitation_url_dialog`,`elicitation_complete`,`elicitation_response`,`agent_needs_input`,`agent_completed`,`quota_auto_resume_fired`,`quota_auto_resume_stale`,`quota_auto_resume_disabled`,`plugin_notification` | `message`,`title`?,`notification_type` |
| 8 | SubagentStart | no | agent type | `agent_id`,`agent_type` |
| 9 | SubagentStop | yes | agent type | `stop_hook_active`,`agent_id`,`agent_type`,`agent_transcript_path`,`last_assistant_message`?,`background_tasks[]`?,`session_crons[]`? |
| 10 | Stop | yes | none | `stop_hook_active`,`last_assistant_message`?,`background_tasks[]`?,`session_crons[]`? |
| 11 | PreCompact | yes | trigger: `manual`,`auto` | `trigger`,`custom_instructions` (null on auto and on a bare `/compact`) |
| 12 | PCD | no | trigger: `manual`,`auto` | `trigger`,`compact_summary` |
| 13 | SessionEnd | no | reason: `clear`,`resume`,`logout`,`prompt_input_exit`,`other` | `reason` |
| 14 | TeammateIdle | yes | none | `teammate_name`,`team_name` (deprecated),`agent_id`? |
| 15 | TaskCompleted | yes | none | `task_id`,`task_subject`,`task_description`?,`teammate_name`?,`team_name`? (deprecated),`agent_id`? |
| 16 | ConfigChange | yes | source: `user_settings`,`project_settings`,`local_settings`,`policy_settings`,`skills` | `source`,`file_path`? |
| 17 | WorktreeCreate | yes | none | `name` |
| 18 | WorktreeRemove | yes | none | `worktree_path` |
| 19 | InstructionsLoaded | no | load_reason: `session_start`,`nested_traversal`,`path_glob_match`,`include`,`compact` | `file_path`,`memory_type` (`User`/`Project`/`Local`/`Managed`),`load_reason`,`globs`?,`trigger_file_path`?,`parent_file_path`? |
| 20 | Elicitation | yes | MCP server name | `mcp_server_name`,`message`,`mode`? (`form`/`url`),`url`?,`elicitation_id`?,`requested_schema`? |
| 21 | ElicitationResult | yes | MCP server name | `mcp_server_name`,`action`,`mode`?,`elicitation_id`?,`content`? |
| 22 | StopFailure | no | error type: `rate_limit`,`authentication_failed`,`oauth_org_not_allowed`,`account_on_hold`,`billing_error`,`invalid_request`,`model_not_found`,`server_error`,`max_output_tokens`,`cloud_credential_error` (Azure 2.1.317+),`unknown` | `error`,`error_details`?,`last_assistant_message`? (the API error text) |
| 23 | CwdChanged | no | none | `old_cwd`,`new_cwd` |
| 24 | FileChanged | no | file basename | `file_path`,`event` (`change`/`add`/`unlink`) |
| 25 | TaskCreated | yes | none | same as TaskCompleted |
| 26 | PermissionDenied | no | tool name | tool fields,`reason` |
| 27 | MD | no | none | `turn_id`,`message_id`,`index`,`final`,`delta` |
| 28 | Setup | no | trigger: `init`,`maintenance` | `trigger` |
| 29 | UserPromptExpansion | yes | command name | `expansion_type` (`slash_command`/`mcp_prompt`),`command_name`,`command_args`,`command_source`?,`prompt` |
| 30 | PostToolBatch | yes | none | `tool_calls[]` = `{tool_name,tool_input,tool_use_id,tool_response?}` |
| 31 | DirectoryAdded | no | source: `slash_command`,`register_repo_root` | `directory`,`source` |
| 32 | PreModelSwitch | yes | canonical model name | `from_model`,`to_model`,`requested_model` (null = default model),`source` (`command`/`picker`/`sdk`),`context_tokens`,`prompt_cache_warm`,`cache_ttl`,`estimated_cache_write_usd`,`pricing` |
| 33 | PostModelSwitch | no | canonical model name | same; `source` also `auto`,`resume` |
| 34 | PreSkillShellCommand | yes | tool: `Bash`,`PowerShell` | `tool_name`,`tool_input.command`,`tool_use_id` (names no transcript call),`command_name`,`command_source`?,`invoked_by` (`user`/`claude`/`other`) | 2.1.332 |
| 35 | Interrupt | no | source: `user`,`session`,`system` | `source`,`reason` (`stop`/`permission_denied`/`rewind`/`other`),`via`? (`terminal`/`client`) | 2.1.335 |

### Per-event notes

- **SS**: `initialUserMessage` and `sessionTitle` of a plugin that loads later are ignored.
- **Setup**: `--init-only` also runs SS `startup`, then exits.
- **UserPromptSubmit**: pasted text arrives expanded, possibly between `<pasted_content id="…">` marker lines. `/skill args` arrives as typed: a block also stops the skill's `!` commands. A skill's own FM hook first runs on the next prompt (changelog).
- **UserPromptExpansion**: a typed `/skillname` fires this, never a PTU hook on `Skill`.
- **PTU**: not fired for `@`-mentioned files (unless `CLAUDE_CODE_DISABLE_FILE_MENTIONS=1`), `EndConversation` (nor POT, PR) and a skill's `!` commands. File paths are absolute, with backslashes on Windows: normalize before comparing. Never double backslashes in a Bash command (refused since 2.1.341, changelog). `mcp_server` = `{name,source,built_in?}`: trust `source`, not the name. `built_in` (2.1.337+, type file) = a server of Desktop or VS Code itself, which may run commands: still check the name.
- **PR**: not run for a sandboxed command's network request: use Notification `permission_prompt`.
- **POT**: `tool_response` = the tool's structured output (`Write`: `{filePath,type:"create"}`; `ExitPlanMode`: `plan`,`filePath`). `filePath` can be relative, as Claude wrote it: take the path from `tool_input`.
  - `Agent`, call that waited: `status:"completed"`,`agentId`,`content`,`resolvedModel`,`modelsUsed`?,`totalTokens` and `usage` (final request only),`totalDurationMs`,`totalToolUseCount`. Default launch: `status:"async_launched"`,`agentId`,`outputFile`, no report.
  - A command moved to the background shows an empty or cut success (changelog 2.1.349, 2.1.352): empty output is not a pass; `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` avoids it and turns off all background tasks. Moved at its `timeout`: `tool_response.backgroundTaskId` is set (probe).
  - Managed hooks also run after some failed calls: `tool_response` is then the error string.
- **PostToolBatch**: `tool_response` = the text Claude sees (`Read`: numbered lines), not POT's object: never reuse a POT parser.
- **PostToolUseFailure**: only for a tool that started: not for failed validation, a denial or a cancelled tool. Key on `is_interrupt` and the first line `Exit code N` of `error`.
- **Notification**: `permission_prompt`, `elicitation_dialog`, `elicitation_url_dialog` after ~6 s without typing; `idle_prompt` ~60 s after the response, not while a background agent runs. `auth_storage_failure` replaces `auth_success` when credentials cannot be saved. `plugin_notification`: a mod's `$.ui.notify`.
- **SubagentStart**: also on SA resume and on each message to an in-process teammate.
- **SubagentStart, SubagentStop**: the built-in `web-fetch` subagent runs these hooks from managed settings only: match `WebFetch` on PTU/POT.
- **SubagentStop**: also fires for internal agents (prompt suggestions, `/btw`, compaction) with `agent_type` = the session's own agent or `""`, which a named matcher never matches. Before 2.1.311 it fired repeatedly while the SA ran (changelog): guard against repeats.
- **Stop**: after 8 blocks in a row the turn ends anyway (`CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`); any tool call resets the count. After schema-valid structured output the turn can end although the hook blocks.
- **TaskCreated**: only the `TaskCreate` tool, so never in a session without Task tools. **TaskCompleted**: `TaskUpdate`, or a teammate that ends its turn with tasks in progress.
- **PreCompact**: `auto` includes idle compaction. Blocking a recovery compaction surfaces the API error and fails the request.
- **StopFailure**: HTTP 529 arrives as `server_error`. `-p` does not wait for this hook and may kill what it detached: in CI test the exit code of `claude -p`, 1 after an API error (probe).
- **Interrupt**: an interrupt ends the main turn, `Stop` does not run. Only `terminalSequence` is read; timeout 30 s. `system` = PR hook `interrupt:true`, plugin, permission check. Not while Claude Code exits or on `Ctrl+Enter`.
- **ConfigChange**: not for server, MDM or registry policy, nor for what this session saves itself (`/model`).
- **CwdChanged**: `-p` does not wait for this hook (probe).
- **FileChanged**: the watcher starts only when a matcher or `watchPaths` (from SS, CwdChanged, FileChanged) names a file. Keep `watchPaths` narrow.
- **DirectoryAdded**: not for `--add-dir` at startup (use SS), the `/permissions` tab or nested folders.
- **WorktreeCreate**: replaces git, `.worktreeinclude` included: copy `.env` yourself. Fires for every worktree Claude Code makes itself, not for `git worktree add` in Bash (gate that with PTU); from a plugin not for `--worktree` with `--tmux`. An absolute path with `.`/`..`, or a path through a symlink inside the repo, is refused.
- **WorktreeRemove**: not run for SA and workflow worktrees: remove them yourself. Exit 0 counts as removed, so the hook deletes the directory and its branch, after its own check for uncommitted work and mounted disks: Claude Code looks for changes with git only. Without a hook only worktrees git knows go.
- **PreModelSwitch**: only for changes a user or client requests; automatic fallback and resume reach PostModelSwitch alone, a fallback chain that serves one turn neither. A target without a canonical name runs every hook: check `to_model` in the handler.
- **ElicitationResult**: skipped when an Elicitation hook answered. Also runs when the user declines or cancels, and its `action` replaces theirs: check input `action` before returning `accept`.
- **MD**: `-p`/SDK: once per message (`index` 0, `final` true). The last `delta` can be empty: end on `final`.
- **InstructionsLoaded**: also for an `AGENTS.md` read directly (2.1.346+) and after `/cd` (2.1.348+, changelog): `memory_type` `Project`, `load_reason` `session_start` or `nested_traversal`. `-p` does not wait for this hook (probe). A project inside a session's scratchpad loads no CLAUDE.md and no rules, so test instructions and this hook in a `mktemp -d` folder outside it (probe).
- **PermissionDenied**: only denials by auto mode.
- **PreSkillShellCommand**: runs after the permission check on `!` commands, also in `bypassPermissions`. Put a PTU gate's script on both events (`hookEventName` may stay `PreToolUse`). The loading skill's own FM hooks do not apply on its first load or inside a SA; for a forked skill neither its own nor its SA's do. Older CLIs run `!` commands unchecked and open a warning dialog: set the managed `requiredMinimumVersion`.

### Common input

`session_id`,`prompt_id`? (absent before the first input),`transcript_path`,`cwd`,`permission_mode`?,`hook_event_name`,`scratchpad_dir`?,`agent_id`? (SA or in-process teammate only, so it marks a SA call),`agent_type`? (also with `--agent`).

- `permission_mode`: `default`,`plan`,`acceptEdits`,`auto`,`dontAsk`,`bypassPermissions`; the mode labelled Manual arrives as `default`. Not on every event (none on SS, SubagentStart, StopFailure, PreCompact: probe).
- `model` (inside a subagent: its own) and `context_window.context_window_size` (tokens), 2.1.345+: PTU, POT, PostToolUseFailure, PostToolBatch, PR, PermissionDenied, PreSkillShellCommand, Stop, SubagentStop, StopFailure, Interrupt, InstructionsLoaded (not at session start). SS has `model` only, sometimes absent. None on UserPromptSubmit, SubagentStart, SessionEnd (probe). Switch events: `from_model`/`to_model`. Treat as optional.
- `effort.level` (`low`,`medium`,`high`,`xhigh`,`max`; also `$CLAUDE_EFFORT`): same events, only when the model supports effort.
- The transcript lags: take the final text from `last_assistant_message`.

PTU `tool_input` = the tool's own parameters: Bash/PowerShell `command`,`timeout`,`run_in_background`; Write `file_path`,`content`; Edit `file_path`,`old_string`,`new_string`,`replace_all`; Read `file_path`; Glob `pattern`,`path`; Grep `pattern`,`path`,`glob`; WebFetch `url`,`prompt`; WebSearch `query`; Agent `prompt`,`subagent_type`,`model`; AskUserQuestion `questions`,`answers`. ExitPlanMode gets `plan`,`planFilePath` injected.

`background_tasks[]` (on SubagentStop the parent session's): `id`,`type` (`shell`,`subagent`,`monitor`,`workflow`,`teammate`,`cloud session`,`MCP task`),`status`,`description`, by type `command`,`agent_type`,`server`+`tool`,`name`. `session_crons[]`: `id`,`schedule`,`recurring`,`prompt`.

### Subagent report and synthetic prompts

| Fact | Hook consequence | src |
|---|---|---|
| auto mode, non-fork subagent: the report is its `SubagentHandback` tool call, text in `tool_input.message` (PTU/POT) | 2.1.353+: gate and read it on SubagentStop as in every other mode: `last_assistant_message` = the report, `decision:"block"` holds up to `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` (8). Below 2.1.353 the block is ignored and the field holds closing text or null: gate on PTU `SubagentHandback` | probe 2.1.352/354; the docs still describe the old behaviour |
| structured output (`--json-schema`, workflow schema) | SubagentStop can neither block nor read it: PTU on `StructuredOutput` | changelog 2.1.354 |
| PTU `deny` on `SubagentHandback` | the subagent is told up to three times to send it again, then ends without a report: deny at most once per `agent_id`. `ask` does not hold the report back | docs |
| POT on `Agent` holds the report only when the call waited. Default launch: it fires at launch with `tool_response.status:"async_launched"`; the text `Async agent launched successfully` is only in Claude's result and PostToolBatch. Auto mode, call that waited: `content` is a short hand-back note | read the report on SubagentStop. The parent gets it later as a `<task-notification>` prompt | docs + probe |
| default mode, and forks even in auto mode: no `SubagentHandback` call | never branch on `permission_mode`; below 2.1.353 guard both paths | probe |
| `agent_id` stays the same on SubagentStart, PTU/POT, every SubagentStop, after a block and after a `SendMessage` resume | safe key for per-agent state | probe |
| `stop_hook_active` can be `true` after a harness nudge no hook caused | not proof that this hook already blocked: a SubagentStop gate counts its own blocks (`hooks-templates.md`) | probe |
| a PTU allow-list on matcher `.*` without `SubagentHandback` denies the report call | list it, or the subagent cannot report | probe |
| UserPromptSubmit also fires for subagent deliveries: `prompt` starts with `<task-notification>` or `<agent-message from=` | a hook that matches user text returns `{}` early on those prefixes | docs + probe |
| it also fires on scheduled tasks (`/loop`) and messages from another session; the `source` field of the type file does not arrive in `-p` (probe) | never assume a human typed `prompt` | docs |

## Async Hooks

| Behavior | Details |
|---|---|
| `"async":true` | `command` hooks only; `decision`, `permissionDecision`, `continue`, `updatedInput`, `classifierContext` have no effect: keep policy gates synchronous |
| output | the JSON alone on stdout, or on one line of its own (`jq -c`); wrong-typed fields are dropped |
| `systemMessage`, AC | both reach Claude on the next turn (an idle session waits for the next user interaction); the user sees neither |
| exit 2 | blocks nothing; from 2.1.345 its stderr reaches Claude on the next turn (`... hook ran in the background and exited with code 2, so it didn't block anything. Its stderr: ...`): never use it as a quiet exit |
| `asyncRewake:true` | background without `async`; exit 2 wakes Claude at once even when idle, with stderr (stdout when empty). Needed only for that |
| `-p` | kills unfinished async hooks at the end (`cancelled`), and often what they detached: work that must outlive the session is detached by a hook without `async`, on an event `-p` waits for (probe) |

## Matcher Patterns

- No `matcher`, `"*"` or `""`: every occurrence. Case-sensitive. Silently ignored on events marked none.
- Only letters, digits, `_`, `-`, space, `,` and `|`: an exact string, or a list of exact strings separated by `|` or `,`. Any other character makes it an unanchored JavaScript regex: `Edit.*` also matches `NotebookEdit`, `^Edit$` does not.
- `FileChanged` and `StopFailure` have a narrower exact set (letters, digits, `_`, `|`): a hyphen, space or comma makes a regex, and only `|` separates.
- `FileChanged` watches the literal names between `|` (`.envrc|.env`) in the working directory only (elsewhere: `watchPaths`), never a regex or glob, `"*"` included. A group without a matcher runs for every watched file and adds none.
- Shell inspection: `Bash|PowerShell`; Windows without Git Bash has no Bash tool.
- MCP tools: `mcp__memory__.*`; without the trailing `.*` it matches nothing. From a plugin: `mcp__plugin_<plugin-name>_<server-name>__<tool>`, so `mcp__plugin_my-plugin_db__.*`; the bare server key never matches. `if` takes the same scoped name.
- Agent types: `Explore`, `Plan`, `general-purpose`, the FM `name`; from a plugin `^my-plugin:reviewer$`. The `tool_name` of a launch is `Agent`, but a matcher that matches `Task` fires on it too: for the task tools write `TaskCreate|TaskUpdate` (probe).
- Model switches: the name matched is that of `to_model` without `[1m]`, aliases and provider IDs resolved: `.*opus.*`.
- Monitor (2.1.314+): a PTU or PR matcher for `Bash` also gets Monitor's shell commands, as a Bash call on which only deny and ask work; POT does not. A matcher that includes Monitor (`Bash|Monitor`, `.*`, none) gets Monitor's own input, where `allow` and `updatedInput` apply; `if: "Monitor(tail *)"`.
