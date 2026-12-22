---
name: agent-deadline-setup
description: "Installs, changes or removes a soft time limit for subagents in this project (two hooks and a config file)."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge] [minutes]"
allowed-tools: [Read, Bash, AskUserQuestion]
model: sonnet
license: MIT
---

# Agent Deadline

Claude Code has no time limit for subagents. Two hooks tell a subagent at 80% of its budget to finish, and leave it only the tools to save and report once the budget is spent. One script does all the work: `scripts/deadline.mjs`. Never edit `.claude/settings.json` or the hook files by hand.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status`. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one `AskUserQuestion` call before work, only if the answer changes what is
written; nobody to ask (`-p`, subagent) -> take the non-destructive reading and report the open point.

Before the first write print once, values in the user's language:

```
PLAN — brewtools:agent-deadline-setup
INPUT:  <prompt verbatim, or "(empty)">
MODE:   <mode> — <explicit | meaning | default>
SCOPE:  <the project= line of the dry run>
DO:     <its WILL, KEEP and WARN lines>
RESULT: <what the user ends up holding>
```

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | says what is installed and which command comes next | no |
| `install` | sets the budget in minutes, also on an existing install; copies the hooks, registers them in `.claude/settings.json` | yes |
| `upgrade` | replaces outdated hook files, repairs the registration; the config and hooks edited here stay, such a hook only gets the new version line | yes |
| `enable`, `disable` | switches the limit on or off, everything stays installed | yes |
| `uninstall` | removes hooks and registration, keeps `.claude/agent-deadline.json` | yes, destructive |
| `purge` | `uninstall` plus the config | yes, destructive |

## Run

1. Run the block with `ARGS=(status)`. Mode `status`: report, stop.
2. `install` without minutes: take `minutes=` of the status line; if it is `-`, ask once: 20 (recommended), 30, 45 or 60. Allowed: 1-600.
3. Dry run: `ARGS=(<mode>)`, for install `ARGS=(install --minutes <n>)`. No `WILL` line -> say that nothing needs to change, stop. A `delete` line that says `edited here` removes the user's own text: ask before `--apply`.
4. Write the filled PLAN block as a message to the user. Only after it repeat the call with `--apply` added, then run `ARGS=(status)` again and report both.

An old machine-wide install (`scope=profile`) still works, new ones are not offered. To remove it add `--profile` to `uninstall` or `purge`.

**EXECUTE** using Bash tool:
```bash
ARGS=(status)   # or (install --minutes 20), then (install --minutes 20 --apply)
node "${CLAUDE_SKILL_DIR}/scripts/deadline.mjs" "${ARGS[@]}" --root "${CLAUDE_PROJECT_DIR}"; RC=$?
echo "RC=$RC"; [ "$RC" -eq 0 ] && echo "✅" || echo "❌ FAILED"
```

> **STOP if ❌**: show the `FAIL` or `ERROR` line. `Nothing written` in it means the project is unchanged. `RC=2`: wrong arguments, fix the call.

## Report

In the user's language, from the script's lines only. Relay each `KEEP` and `WARN` line. After `install` or `upgrade` tell the user:

- It is a soft limit, checked only at tool calls: one long `Bash` is not cut short (`BASH_MAX_TIMEOUT_MS` does that). The clock starts at the agent's first tool call. An agent resumed within 5 minutes goes on with its old clock, later it gets a new one.
- Past 100% only `Read, Write, Edit, NotebookEdit, TodoWrite, TaskUpdate, SubagentHandback` pass, past 2x only `Write, Edit, SubagentHandback`; a workflow agent can always return its result (`StructuredOutput`). An error in the hook lets the call pass. The main session is never limited.
- Each tool call costs about 60 ms, in the main session too.
- Changes apply at once, no restart. Commit the config, the hooks and `.claude/settings.json` together, or a clone runs without a limit. `wired=local`: the handlers stand in `.claude/settings.local.json`, clones have no limit.

`.claude/agent-deadline.json`:

| Key | Meaning |
|---|---|
| `enabled` | only `true` turns the limit on |
| `defaultMinutes` | budget of every subagent; 20 if missing |
| `byAgentType` | edit by hand: `{"<agent type>": <minutes>}`; key = the `agent_type` of the hook payload, for example `Explore`; no match -> `defaultMinutes` |
| `hardStopRatio` | multiple of the budget where the second list starts; 2 if missing or not above 1 |
| `readOnlyAgentTypes` | types that are never told to save files; replaces the default `["Explore", "Plan"]` |
