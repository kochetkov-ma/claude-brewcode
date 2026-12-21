# Hook Authoring Templates & Checklist Reference

Two templates that run as written, rules for failure and missing state, tests, checklist. Version floor, tags, abbreviations: top of `hooks-events.md`.

## Templates

Decide first, print once at the end: `{}` printed before a decision makes two objects and the decision is lost. Logs go to stderr. Exception: a command WorktreeCreate hook prints no JSON, only the absolute worktree path.

### Bash Hook Template

```bash
#!/bin/bash
# PreToolUse, matcher Bash: refuses destructive commands. Needs jq.
set -euo pipefail
INPUT=$(cat)
DECISION='{}'   # no verdict, which is not an approval
if ! COMMAND=$(printf '%s' "$INPUT" | jq -er '
  select(.hook_event_name == "PreToolUse" and .tool_name == "Bash") |
  .tool_input.command | select(type == "string")'); then
  printf '%s\n' 'Invalid PreToolUse Bash input; refusing the call' >&2
  exit 2        # hard gate: bad input or a missing jq is not an approval
elif [[ $COMMAND =~ rm[[:space:]]+-rf ]]; then
  DECISION=$(jq -n --arg reason 'Destructive command blocked by hook' \
    '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:$reason}}')
fi
printf '%s\n' "$DECISION"   # the only write to stdout
```

### JS Hook Template

```javascript
#!/usr/bin/env node
// PreToolUse, matcher Bash: refuses destructive commands. Runs as .mjs and as .js.
const deny = (reason) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse',
  permissionDecision: 'deny', permissionDecisionReason: reason } });

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function output(result) { console.log(JSON.stringify(result)); }

// The only place that chooses a verdict; `{}` = no verdict, which is not an approval.
function decide(input) {
  if (input.hook_event_name !== 'PreToolUse' || input.tool_name !== 'Bash'
      || typeof input.tool_input?.command !== 'string') {
    throw new Error('Invalid PreToolUse Bash input');
  }
  return /rm\s+-rf/.test(input.tool_input.command) ? deny('Destructive command blocked by hook') : {};
}

async function main() {
  try {
    output(decide(await readStdin()));
  } catch (error) {
    console.error(`Hook error: ${error.message}`);
    output(deny(`Hook validation failed: ${error.message}`));   // advisory hook: output({})
  }
}
main();
```

The regex only demonstrates a verdict. Shell policy belongs to permission rules and the sandbox.

### Other events and verdicts

Change three places: the event check, the payload, and the refusal of bad input (exit 2, or the block shape of that event). Each payload is valid jq (`jq -n --arg reason "..." '<payload>'`) and valid JS (`return <payload>;`). Input fields: `hooks-events.md`; what an event may return: `hooks-io-contract.md`.

| Verdict | Payload |
|---------|---------|
| add context, on every event that takes `additionalContext` | `{hookSpecificOutput:{hookEventName:"PreToolUse",additionalContext:$text}}` |
| Stop, SubagentStop, POT: block | `{decision:"block",reason:$reason}` |
| PreModelSwitch: gate | `{hookSpecificOutput:{hookEventName:"PreModelSwitch",permissionDecision:"ask",permissionDecisionReason:$reason}}` |
| PermissionDenied: retry | `{hookSpecificOutput:{hookEventName:"PermissionDenied",retry:true}}` |
| PTU: change input, JS only (jq: `updatedInput:(.tool_input + {command:$command})` on `$INPUT`) | `{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"allow",updatedInput:{...input.tool_input,command:$command}}}` |

- `allow` approves the changed call without a prompt, `ask` shows it. In auto mode `allow` from a hook in a skill, command or agent is ignored (2.1.345+), `deny` holds, `allow` + `updatedInput` still answers `AskUserQuestion`/`ExitPlanMode`: approval hooks belong in settings or a plugin.
- Stop and SubagentStop start with the loop guard, before the event check. Bash, after `INPUT`: `if jq -e '.stop_hook_active == true' <<<"$INPUT" >/dev/null; then printf '{}\n'; exit 0; fi`. JS, first line of `decide`: `if (input.stop_hook_active) return {};`
- Context for every subagent: SubagentStart with `additionalContext`, it adds up across hooks; never `updatedInput` on the `Agent` call, where one rewrite silently replaces another. Log of tool calls: PostToolUse (successes only) plus PostToolUseFailure, `async:true`.

## Best Practices

### Fail-Safe Design

- Advisory hook: on an error print `{}` and exit 0. Hard gate: deny or block with the error text as reason, because `{}` there is a silent pass.
- Hard gate: also set `onFailure:"block"`. A registered but missing script then blocks every matching call, subagents and the Bash that would repair it included: install the script before the registration, remove the registration before the script.
- Without it a mistyped path, a timeout or the exit 1 of `set -e` lets the call through. Watch the first run for the notice `<hook name> hook failed`.

### Missing state or server

A hook whose state file, config or MCP server is missing says so once per session. Silence looks like health: one install lost its state on a fresh clone and ran about 50,000 times without a word.

- The hook set has a `SessionStart` hook (matcher `startup`): it checks and returns `{"systemMessage":"<name>: off, <what> is missing. Run <command>."}`; the per-call hooks stay at `{}`.
- It has none: the per-call hook reports when `mkdir "${TMPDIR:-/tmp}/<name>-<session_id>"` succeeds (atomic, once per session), on an event that shows `systemMessage`.
- Turned off by the user: silent. Hard gate: deny instead. Always exit 0 for the notice.
- Keep registration and state on the same side of git: both tracked or both local.

## Test

Fire every path by hand: `printf '%s' '<input JSON>' | ./hook.sh; echo "rc=$?"`. In a session `claude --debug` (log `~/.claude/debug/<session-id>.txt`), `--debug-file <path>` or `/debug` writes one `Hooks:` line per command hook with command, outcome and duration, the proof that it fired (Notification, SessionEnd, PreCompact: `completed with status`, no duration). `claude --safe-mode` (`CLAUDE_CODE_SAFE_MODE=1`) turns customizations off, not managed hooks.

| Symptom | Check |
|---------|-------|
| never fires | `/hooks`: listed under the right event? Matchers are case-sensitive. A skill's hooks appear after its first use. Trust, reload, limits: `hooks-types-config.md` |
| matcher unclear | `CLAUDE_CODE_DEBUG_LOG_LEVEL=verbose` logs matcher counts |
| JSON ignored | debug log: `Hook output does not start with {` = read as plain text (a shell profile printed first); `Hook JSON output had unrecognized keys` = field at the wrong level |

## Validation Checklist

1. Event, type, matcher, location and output channel fit the goal; FileChanged names literal files.
2. Missing and null input fields are handled.
3. Every path test-fired: one JSON object, or exit 2 with stderr only.
4. Error path: advisory `{}`; hard gate denies, `onFailure:"block"` is set, the script was installed first.
5. Missing state or server is reported once per session.
6. Stop/SubagentStop: loop guard.
7. Shebang and `chmod +x`; `bash -n` or `node --check` passes; exec form (`args`) when the command names a path placeholder.
8. `if` narrows a tool hook where it can: one rule, one tool.
9. A blocking hook answers in under 1 s; injected context stays under 10,000 characters.
10. UserPromptSubmit that matches user text returns early on synthetic prompts (`hooks-events.md`, Subagent report).
11. A PTU allow-list or `*` guard lets `SubagentHandback` and an agent hook's own calls (`agent_id` `hook-agent-...`) through.
