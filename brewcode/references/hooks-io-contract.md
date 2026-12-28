# Hook I/O Contract Reference

What each event can return, exit codes, failure rules, schemas. Abbreviations, tags and input fields: `hooks-events.md`. `prompt` and `agent` hooks return `{ok, reason}` instead: `hooks-types-config.md`.

## Message Routing Matrix

Read this before choosing an output: a wrong channel is ignored without an error (`--debug`: `Hook JSON output had unrecognized keys`).

- Top level: `decision` (only `"block"`; omit it to allow), `reason`, `continue`, `stopReason`, `systemMessage`, `terminalSequence`.
- Everything else, PR's `decision` object included, goes inside `hookSpecificOutput` together with `hookEventName`. AC at the top level is ignored.
- Column "Exit 2": effect; who gets stderr.

| Event | AC reaches Claude | Decision and own fields | Exit 2 | Ignored |
|---|---|---|---|---|
| SS | yes, before the first prompt; plain stdout too | none; SS section | nothing; user | decisions |
| Setup | no | none, only env-file writes persist | nothing; ignored | all JSON |
| UserPromptSubmit | yes, beside the prompt; plain stdout too | `decision:"block"`: only the user sees `reason`; `suppressOriginalPrompt:true` keeps the prompt out of that message, not out of transcript and history; `sessionTitle` | blocks; user | `updatedInput`: a prompt cannot be rewritten |
| UserPromptExpansion | yes, beside the expanded prompt; plain stdout too | `decision:"block"`: the command does not expand, `reason` to the user | blocks; user | - |
| PTU | yes, next to the tool result | `permissionDecision` allow/deny/ask/defer, `updatedInput`: PTU section. Top-level `decision` `approve`/`block` still maps to allow/deny (deprecated) | blocks; Claude | `updatedToolOutput` |
| PR | no | `decision.behavior` allow/deny, `decision.message` to Claude: PR section | no decision; discarded | `ok:false` of a `prompt` hook |
| PermissionDenied | no | `retry:true`: Claude may repeat the call, only if the user asked for it (changelog 2.1.331); the denial stands. Not after a no-verdict denial | nothing; ignored | top-level `retry`, `prompt`/`agent` output |
| POT | yes | the tool already ran: `decision:"block"` puts `reason` next to the result; `updatedToolOutput` replaces what Claude sees, side effects stand; `classifierContext` | nothing; Claude | - |
| PostToolUseFailure | yes, beside the error | `decision:"block"`: `reason` is feedback | nothing; Claude | - |
| PostToolBatch | yes, once before the next model call | `decision:"block"` or `continue:false` stops the loop; the user sees the reason, it stays in the conversation | same | - |
| PreSkillShellCommand | no | block only, by `permissionDecision:"deny"` or `decision:"block"`: the command does not run, the skill loads, Claude reads `[not run: blocked by hook: <reason>]`; `ask`, `defer`, `updatedInput` = deny; `continue:false` fails the skill load (`Operation stopped by hook: <stopReason>`) | blocks; Claude (Remote Control: debug log only) | `allow` approves nothing |
| Stop, SubagentStop | yes, and the turn goes on (`Stop hook feedback`). On Stop it counts as a block for `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` and makes `stop_hook_active` true; the terminal shows the whole text behind `Stop hook says:`, with `decision:"block"` behind `Stop hook reported a problem` (2.1.358, probe) | `decision:"block"`: the turn goes on, Claude or the SA reads `reason`; auto mode: Subagent report in `hooks-events.md` | goes on; Claude or the SA | - |
| SubagentStart | yes, into the SA, not the parent | none | nothing; user, in the SA's transcript | decisions |
| TeammateIdle | no | `decision:"block"`: works on with `reason`; `continue:false`: goes idle even if another hook blocks | works on; Claude | - |
| TaskCompleted | no | `decision:"block"`: the task stays open, Claude reads `reason`; `continue:false` at the end of a teammate's turn: idle, task open | task stays open; Claude | `continue:false` on `TaskUpdate` |
| TaskCreated | no | `decision:"block"`: the task is deleted, Claude reads `reason` | same; Claude | `continue:false` |
| PreCompact | no | stdout of an exit-0 hook goes word for word into the summary instructions, `{}` and other output JSON too (10,000 chars, cut with a marker): print nothing when there is nothing to add; exit 2 or `decision:"block"` blocks compaction | blocks; user (manual) | `systemMessage`, `continue` |
| PreModelSwitch | no | `permissionDecision` allow/deny/ask or `decision:"block"`; `deny` > `ask` > `allow`; `ask` only in an interactive `/model`, elsewhere a refusal; a timeout blocks; `systemMessage` always shown | blocks; user | `defer`, `updatedInput` |
| PostModelSwitch | yes, with the next request; plain stdout too | none | nothing; user | decisions |
| ConfigChange | no | `decision:"block"` skips the reload, the file stays changed; not for `policy_settings` | same; debug log | `reason`, `systemMessage`, `continue` |
| CwdChanged, FileChanged | no | `watchPaths` (absolute, `[]` clears) replaces the dynamic watch list; `systemMessage` = brief terminal notice | nothing; user | `continue` |
| DirectoryAdded | no; `systemMessage` does on `slash_command`: Claude answers it at once (`register_repo_root`: debug log) | none | nothing; debug log | `continue` |
| WorktreeCreate | no | the path: Exit codes | any non-zero fails the creation | `systemMessage`, `continue` |
| WorktreeRemove | no | exit code only | any non-zero fails the removal while the directory exists | all JSON |
| Elicitation, ElicitationResult | no | `action` accept/decline/cancel with `content`, on exit 0 only; `decision:"block"` = decline and beats `action`; one hook's decline beats another's accept or cancel | declines; nobody | `reason`, `systemMessage`, `continue` |
| MD | no | `displayContent` replaces the text on screen; transcript and Claude keep the original | original shown; ignored | `systemMessage`, `continue` |
| PCD, SessionEnd | no | none | nothing; user | everything except `terminalSequence` |
| Notification, InstructionsLoaded, StopFailure, Interrupt | no | none | nothing; ignored | everything except `terminalSequence` |

### stdout parsing (not async)

- One JSON object with only whitespace around it, on one or several lines: JSON output.
- Not starting with `{`, or not ending with `}`: plain text. A line that a shell profile echoes before the JSON lands here (`--debug`: `Hook output does not start with {`).
- Several lines that are each valid JSON: plain text, but a parse failure when one of them is an output object that sets a field.
- Any other `{...}` that is not valid JSON: parse failure = non-blocking error.

Plain stdout reaches Claude on SS, UserPromptSubmit, UserPromptExpansion and PostModelSwitch, and the summary on PreCompact; elsewhere only the debug log. Claude never sees stderr of an exit-0 hook.

### Universal fields

| Field | Effect |
|---|---|
| `continue` (default `true`) | `false` ends Claude's turn after the hook (in a subagent: only that subagent). It does not block a PTU call: return `deny` too. On Stop/SubagentStop it beats exit 2 |
| `stopReason` | shown to the user with `continue:false`; stays in the conversation |
| `suppressOutput` | no effect |
| `systemMessage` | warning to the user, not to Claude; on SubagentStop only in that agent's own view (probe); exceptions: matrix, async hooks |
| `terminalSequence` | Claude Code writes it to the terminal: OSC `0`/`1`/`2`/`9`/`99`/`777` and BEL only, anything else drops the field. Interactive, not async only. Hooks have no `/dev/tty`: use this field |

### Injected text (AC)

All hooks' values are delivered, each as a system reminder where the hook fired. `--resume` replays saved text (stale timestamps, SHAs); SS runs again.

Write facts ("This repo uses `bun test`"), not commands: text that looks like an out-of-band system instruction can trip Claude's prompt-injection defence and is shown to the user instead. A `<system-reminder>` tag in hook output is escaped: never write one. Static instructions belong in CLAUDE.md.

`additionalContext`, `systemMessage`, `initialUserMessage` and plain stdout are capped at 10,000 chars each. Overflow goes to a session file; Claude gets its path and up to 2,000 chars of preview and is not told to read it. `reason` is not in the documented list.

### Exit codes

| stdout \ exit | 0 | 2 | other (1, 127, ...) |
|---|---|---|---|
| schema-valid JSON | success, fields apply | blocks, even with `allow`, except `continue:false` on Stop/SubagentStop | success, the fields decide (`onFailure:"block"`: failure) |
| unparseable or schema-invalid JSON | non-blocking error | blocks, stderr = reason | non-blocking error |
| plain text or nothing | success | blocks, stderr = reason (the reason of a JSON block wins) | non-blocking error |

`exit 1` without valid JSON never enforces: use `exit 2`. A non-blocking error lets the action go on under a `<hook name> hook failed` notice; a block reads `PreToolUse:Bash hook error: ...`.

| Exception | Rule |
|---|---|
| WorktreeCreate | command: the path is the last non-empty stdout line, everything else goes to stderr; a relative path resolves against the directory the hook ran in. HTTP: `worktreePath`. No path fails the creation |
| missing script | Stop, SubagentStop, TaskCompleted, TeammateIdle, a plugin's UserPromptSubmit: exit 2 with blank stdout and stderr containing `No such file` or `can't open` (any case) counts as a missing script = non-blocking. Block with JSON `decision:"block"` and exit 0 |
| timeout | `command`/`http`/`mcp_tool`: cancelled, output discarded, no decision (PTU goes on to the permission flow). Blocks on PreModelSwitch, and for an Agent SDK callback on PTU and UserPromptSubmit |
| matching fails, or the tool input cannot be serialized (PTU, PR) | the call is blocked (changelog) |
| background child | print the decision first, then start the child with `>/dev/null 2>&1 &`. After an `allow`, an unredirected child blocks the call (`refusing to honor the suspect capture`) |
| `http` | 2xx with empty body = pass; 2xx with a JSON object = output; any other body, status or connection failure = non-blocking error |

### Failed hook: `onFailure`

Default `"continue"`: a hook that fails, cannot start or times out lets the action through. `"block"` (`command`, `http`, `mcp_tool` 2.1.328+): the failure does what exit 2 does on that event; on PR it denies.

| Case | Rule |
|---|---|
| counts as failure | exit code other than 0 or 2 (even with `allow` JSON), crash, missing script or binary, timeout, unparseable or schema-invalid JSON; HTTP: non-2xx, connection failure, non-JSON body |
| not a failure | plain-text stdout, `{not json` without a closing `}` included |
| `mcp_tool`, server or session lost | the action goes ahead unless `"block"` is set (probe 2.1.340-2.1.354, stdio exit, HTTP 404, dropped socket). The call is retried once, so the tool may run twice: make it idempotent |
| `mcp_tool` answer | `isError:true` or not connected = failure; with `"block"` any non-empty answer other than `{}` or a hook output object is a failure too; an answer too large to read refuses the call on PTU, elsewhere non-blocking |
| no effect | Stop, SubagentStop, TaskCompleted, TeammateIdle; `async`/`asyncRewake` hooks |
| Windows without Git Bash | a shell-form PTU, PR or PreSkillShellCommand command hook with `onFailure` unset fails closed (any exit but 0 or 2 blocks). Fix: Git for Windows or `CLAUDE_CODE_GIT_BASH_PATH`; `"continue"`; or `"block"` with `"shell":"powershell"` |

## Output Schemas

| Purpose | JSON |
|---|---|
| inject context (on PTU without a decision: `allow` would approve the call) | `{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"..."}}` |
| block, or feedback on POT | `{"decision":"block","reason":"Lint failed; fix before continuing."}` |
| UserPromptSubmit, block without showing the prompt | `{"decision":"block","reason":"...","hookSpecificOutput":{"hookEventName":"UserPromptSubmit","suppressOriginalPrompt":true}}` |
| PTU, deny | `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"..."}}` |
| POT, replace the result | `{"hookSpecificOutput":{"hookEventName":"PostToolUse","updatedToolOutput":{"stdout":"[redacted]","stderr":"","interrupted":false,"isImage":false}}}` |
| PreModelSwitch, ask | `{"hookSpecificOutput":{"hookEventName":"PreModelSwitch","permissionDecision":"ask","permissionDecisionReason":"Continue?"}}` |
| WorktreeCreate, HTTP | `{"hookSpecificOutput":{"hookEventName":"WorktreeCreate","worktreePath":"/path/to/worktree"}}` |
| Elicitation | `{"hookSpecificOutput":{"hookEventName":"Elicitation","action":"accept","content":{"field_name":"value"}}}` |
| terminal notification | `{"terminalSequence":"\u001b]777;notify;Claude Code;Needs input\u0007"}` |
| no verdict | `{}` |

- `updatedToolOutput`: for a built-in tool the value must match the tool's output shape, or Claude gets the original; for an MCP tool it is a string or an array of content blocks (`updatedMCPToolOutput`: older MCP-only form). Managed hook: an unusable value is an error (changelog 2.1.334), a failed call stays failed (changelog 2.1.354).
- After a user message interrupts the call, POT hooks get at most 10 s; `Esc` cancels them.
- `classifierContext`: a note for the auto-mode classifier only, at most 2,000 chars per call over all hooks, dropped on read-only lookups.
- ElicitationResult: `content` replaces the user's whole `content` and is ignored without `action`.

### PTU: decision details

| Item | Rule |
|---|---|
| several hooks | `deny` > `defer` > `ask` > `allow` |
| `allow` | deny and ask rules still apply. Never approves actions no mode auto-approves, network-path reads, MCP tools marked `requiresUserInteraction`, or connector tools the organization set to `ask`. Plan mode: no effect on a call that is not read-only (its `updatedInput` still applies), except `ExitPlanMode`. In auto mode `allow` from a hook in a skill, command or agent is ignored (2.1.345+), `deny` holds, `allow` + `updatedInput` still answers `AskUserQuestion`/`ExitPlanMode`: approval hooks belong in settings or a plugin |
| `deny`, exit 2 | hold in every mode, `bypassPermissions` and `dontAsk` included, and beat allow rules. Exception: with no managed settings, `managed-mcp.json` or Team/Enterprise login, a user's mod (`tool.check`) can approve the blocked call |
| `ask` | prompts even in auto mode; there the classifier can still deny a call that Claude Code's own checks flag too (protected path, unsandboxed retry); label `[settings]`, `[plugin:<name>]` or `[skill]`. `-p` with nobody to answer: denied |
| `permissionDecisionReason` | `deny`: to Claude; `ask`: to the user (denied in `-p`: to Claude); `allow`, `defer`: debug log |
| `updatedInput` | replaces the whole input: spread the original. Unknown keys are dropped, input the tool rejects denies the call (changelog); permission rules run on the new input; ignored on `defer`. Several rewrites are not merged and none is sure to win: only one hook may own it (for a SA's prompt use SubagentStart AC, which adds up). Return it with `allow` or `ask`. Without a decision auto mode may refuse the call (`a hook changed this call's input after auto mode reviewed it`); Claude sends the changed call again and the hook's second rewrite is dropped |
| `defer` | `-p` only (interactive: normal permission flow). Several deferred calls in one reply (2.1.349+): the first stays pending, the others are refused and Claude makes them again, so the hook runs twice for them and must tolerate it; after a non-streaming retry none is pending. Result `stop_reason:"tool_deferred"` + `deferred_tool_use` {`id`,`name`,`input`}; `claude -p --resume <id>` fires PTU again; tool gone: `tool_deferred_unavailable`; no timeout. Resume in plan mode needs `--permission-prompt-tool`; other modes are not restored |

`AskUserQuestion` and `ExitPlanMode` need `allow` together with `updatedInput`. To answer a question keep `questions` and add `answers` (question text: label, several labels joined with commas):

```js
output({hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'allow',
  updatedInput:{...input.tool_input, answers:{'Which database?':'PostgreSQL'}}}});
```

### SS: context and session fields

```json
{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"Context for Claude","sessionTitle":"My session title","reloadSkills":true,"watchPaths":["/abs/.envrc"]},"systemMessage":"Shown to the user only"}
```

`reloadSkills:true` rescans skill and command folders after the hooks, so a skill the hook installed works in this session. `sessionTitle` applies on `startup`, `resume`, `fork`; input `session_title` = an existing custom title. `initialUserMessage` creates the first turn in `-p`, which AC cannot.

### PR: allow or deny

```json
{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow","updatedInput":{"command":"npm test"},"updatedPermissions":[{"type":"addRules","rules":[{"toolName":"Bash","ruleContent":"npm *"}],"behavior":"allow","destination":"session"}]}}}
```

- `deny` takes `message` (for Claude) and `interrupt:true` (ends the turn). `ask` and `defer` do not exist here.
- `allow` never overrides a deny rule. It does answer the prompt of an ask rule and, in a terminal, of a PTU hook's `ask`: beside such a hook only `deny` is a stop. It has the auto-mode limit above. Only `allow` takes `updatedInput` (whole input, checked against the rules again) and `updatedPermissions`.
- Runs in `-p` too (not under `dontAsk`): a call that nothing approves is denied. A PTU `ask` is refused there and the PR hook does not run. Runs beside `--permission-prompt-tool`/`canUseTool`: the first decision wins.
- `updatedPermissions` entry = `type`, its fields, `destination` (`session`, `localSettings`, `projectSettings`, `userSettings`). `addRules`/`replaceRules`/`removeRules`: `rules` [{`toolName`,`ruleContent`?}], `behavior` allow/deny/ask. `setMode`: `mode`, a `permission_mode` value; `bypassPermissions` only when available at launch, never saved. `addDirectories`/`removeDirectories`: `directories`. Input `permission_suggestions` can be echoed.
