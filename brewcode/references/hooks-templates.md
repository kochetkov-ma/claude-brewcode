# Hook Authoring Templates & Checklist Reference

Two templates and a Stop gate that run as written, rules for failure and missing state, tests, checklist. Version floor, tags, abbreviations: top of `hooks-events.md`.

## Templates

Decide first, print once at the end: `{}` printed before a decision makes two objects and the decision is lost. Logs go to stderr. Exceptions: a command WorktreeCreate hook prints no JSON, only the absolute worktree path; a PreCompact hook with nothing to add prints nothing, because `{}` would go into the summary instructions.

### Bash Hook Template

```bash
#!/bin/bash
# PreToolUse, matcher Bash: refuses destructive commands. Needs jq.
set -euo pipefail
INPUT=$(cat)
DECISION='{}'   # no verdict, which is not an approval
if ! COMMAND=$(printf '%s' "$INPUT" | jq -ser '
  select(length == 1) | .[0] |   # -s: with jq 1.6 plain -e returns 0 on empty input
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

Change three places: the event check, the payload, and the refusal of bad input (exit 2, or the block shape of that event). For a gate on Stop or SubagentStop take the next section instead. Each payload is valid jq (`jq -n --arg reason "..." '<payload>'`) and valid JS (`return <payload>;`). Input fields: `hooks-events.md`; what an event may return: `hooks-io-contract.md`.

| Verdict | Payload |
|---------|---------|
| add context, on every event that takes `additionalContext` | `{hookSpecificOutput:{hookEventName:"PreToolUse",additionalContext:$text}}` |
| Stop, SubagentStop, POT: block | `{decision:"block",reason:$reason}` |
| PreModelSwitch: gate | `{hookSpecificOutput:{hookEventName:"PreModelSwitch",permissionDecision:"ask",permissionDecisionReason:$reason}}` |
| PermissionDenied: retry | `{hookSpecificOutput:{hookEventName:"PermissionDenied",retry:true}}` |
| PTU: change input, JS only (jq: `updatedInput:(.tool_input + {command:$command})` on `$INPUT`) | `{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"allow",updatedInput:{...input.tool_input,command:$command}}}` |

- `allow` approves the changed call without a prompt, `ask` shows it. Where `allow` is ignored: `hooks-io-contract.md`, PTU: decision details.
- Context for every subagent: SubagentStart with `additionalContext`, it adds up across hooks; never `updatedInput` on the `Agent` call, where one rewrite silently replaces another. Log of tool calls: PostToolUse (successes only) plus PostToolUseFailure, `async:true`.

### Stop and SubagentStop Gate

One gate for both events, in either language. Change the check, the reason and `<hook>`, keep the rest.

```bash
#!/bin/bash
# Stop, SubagentStop: sends a report without "VERDICT:" back, at most 3 times in a row. Needs jq.
set -euo pipefail
trap 'echo "{\"systemMessage\":\"<hook>: off, no jq, bad input or no temp folder\"}"; exit 0' ERR
INPUT=$(cat)
ID=$(jq -ser 'select(length == 1) | .[0] | objects | "\(.session_id)-\(.agent_id // "main")"' <<<"$INPUT")
REPORT=$(jq -r '.last_assistant_message // ""' <<<"$INPUT")
BLOCKS="${TMPDIR:-/tmp}/<hook>-$ID"
if [[ $REPORT == *VERDICT:* ]]; then   # the check; a command here prints to stderr (>&2)
  rm -f "$BLOCKS"
  echo '{}'
elif [[ $(cat "$BLOCKS" 2>/dev/null) == ...* ]]; then
  rm -f "$BLOCKS"
  echo '{"systemMessage":"<hook>: gave up after 3 blocks"}'
else
  printf . >>"$BLOCKS"
  jq -n --arg reason 'The report needs a line VERDICT:' '{decision:"block",reason:$reason}'
fi
```

```javascript
#!/usr/bin/env node
// Stop, SubagentStop: sends a report without "VERDICT:" back, at most 3 times in a row. Save it as .mjs.
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function gate({ session_id, agent_id = 'main', last_assistant_message: report = '' }) {
  const file = join(tmpdir(), `<hook>-${session_id}-${agent_id}`);
  const blocks = existsSync(file) ? readFileSync(file, 'utf8').length : 0;
  const good = /VERDICT:/.test(report);   // the check
  if (!good && blocks < 3) {
    appendFileSync(file, '.');
    return { decision: 'block', reason: 'The report needs a line VERDICT:' };
  }
  rmSync(file, { force: true });
  return good ? {} : { systemMessage: '<hook>: gave up after 3 blocks' };
}

let result;
try {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  result = gate(JSON.parse(Buffer.concat(chunks).toString('utf8')));
} catch (error) {
  result = { systemMessage: `<hook>: off, ${error.message}` };
}
console.log(JSON.stringify(result));
```

- It counts its own blocks. `stop_hook_active` is also `true` after a nudge of Claude Code, so a guard on it passes a bad report. Without a limit the loop does not end: every tool call resets the cap of 8. In auto mode the closing text before the report can cost a block, so one is too few.
- An error never blocks, because nothing counts that block. Keep the `ID` line also when your check needs no input: it is what notices a missing `jq`. A failure inside `if` or before `||` does not reach the `trap`.
- `last_assistant_message` is missing when Claude ended without text: that is a bad report, not an error.
- "Gave up" and "off" let the report through. On SubagentStop this notice stands only in that agent's own view, not in the main session or in `-p`: a gate that matters also needs the `SessionStart` check of "Missing state or server".

## Best Practices

### Fail-Safe Design

- Advisory hook: on an error print `{}` (PreCompact: nothing) and exit 0. Hard gate: deny or block with the error text as reason, because `{}` there is a silent pass. Stop and SubagentStop: the gate above.
- Hard gate: also set `onFailure:"block"` (no effect on Stop and SubagentStop). A registered but missing script then blocks every matching call, subagents and the Bash that would repair it included: install the script before the registration, remove the registration before the script.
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
| never fires | `/hooks`: listed under the right event? `claude doctor`: `Invalid settings`? Matchers are case-sensitive. A skill's hooks appear after its first use. Trust, reload, limits: `hooks-types-config.md` |
| matcher unclear | `CLAUDE_CODE_DEBUG_LOG_LEVEL=verbose` logs matcher counts |
| JSON ignored | debug log: `Hook output does not start with {` = read as plain text (a shell profile printed first); `Hook JSON output had unrecognized keys` = field at the wrong level |

## Validation Checklist

1. Event, type, matcher, location and output channel fit the goal; FileChanged names literal files.
2. Missing and null input fields are handled.
3. Every path test-fired: one JSON object, or exit 2 with stderr only.
4. Error path: advisory `{}`; hard gate denies, `onFailure:"block"` is set, the script was installed first.
5. Missing state or server is reported once per session.
6. Stop, SubagentStop: the printed gate, with its block counter and without a block on an error.
7. Shebang and `chmod +x`; `bash -n` or `node --check` passes; exec form (`args`) when the command names a path placeholder.
8. `if` narrows a tool hook where it can: one rule, one tool.
9. A blocking hook answers in under 1 s; injected context stays under 10,000 characters.
10. UserPromptSubmit that matches user text returns early on synthetic prompts (`hooks-events.md`, Subagent report).
11. A PTU allow-list or `*` guard lets `SubagentHandback` and an agent hook's own calls (`agent_id` `hook-agent-...`) through.
