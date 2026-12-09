---
name: plugin-update
description: Updates every installed claude-brewcode plugin in one run without asking; reports versions before -> after, what changed from the release notes, what else is in the marketplace and what left it. Triggers - update plugins, update brewcode, обнови плагины.
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt]"
allowed-tools: [Read, Bash]
model: sonnet
license: MIT
---

# Brewcode Plugin Update

**First output:** the PLAN block below, as plain text, before any tool call.

> Updates every installed claude-brewcode plugin at its own scope, with no question at any point, then writes one
> report in the user's language: versions before -> after, what changed, next steps, and the install and uninstall
> commands for plugins added to or removed from the marketplace. `/reload-plugins` stays a user handoff.

## Prompt contract

`$ARGUMENTS` is one free-form RU/EN prompt.

1. Mode: single — `update`.
2. Scope: always every installed claude-brewcode plugin, every scope; the prompt never narrows or widens it. The
   prompt only sets the report language: the prompt's language; empty prompt -> the language of the user's recent
   messages in this session; none -> English.
3. Ask: never. No question in any run (owner ruling: updating is automatic); an open point goes into the report.

Print once, before the first tool call (labels literal, values in the report language, INPUT verbatim). A block only
in your thinking or only inside a tool call does not count:

```
PLAN — brewtools:plugin-update
INPUT:  <arguments verbatim, or "(empty)">
MODE:   update — single
SCOPE:  every installed claude-brewcode plugin, every scope; report language: <language>
DO:     <2-5 imperative bullets: refresh the marketplace, update outdated plugins, summarize the release notes, list marketplace changes>
RESULT: <updated plugins, a report in <language>, the next steps>
```

## Critical Rules

- Never install, uninstall, prune, enable or disable anything: the only mutating commands are
  `claude plugin marketplace update claude-brewcode` and `claude plugin update`. Install and uninstall commands
  appear only as text in the report's last section, for the user to run.
- Scratch: Step 1 makes ONE private `mktemp -d` dir and prints `SCRATCH <path>`; every later `<dir>` is that literal
  path (shell variables do not survive between Bash calls). Never pick a dir by glob. Step 6 removes it.
- `scripts/update-flow.mjs` prints JSON facts ([references/update-flow.md](references/update-flow.md) §4); you write
  the report from them. Never invent a version, a status, a plugin name or a change the JSON does not carry.
- Commands, plugin ids, versions and paths stay verbatim in backticks; only prose is translated.
- Markers in the report: 🟢 updated, ⚪ current or unknown, 🔴 failed, 🔵 info or next step. Fence marker lines
  (`✅ … OK`, `❌ … FAILED`, `❌ … degraded`, `SCRATCH <dir>`) are for you only: never copy one into the report.
- Never suggest `--plugin-dir` to end users: it is a dev-only flag.

## Step 1 — Inventory

The PLAN block is already above in your reply, as plain text; not yet -> print it now, before this first tool call.

**EXECUTE** using Bash tool:
```bash
D="$(mktemp -d "${TMPDIR:-/tmp}/plugin-update.XXXXXX")" && echo "SCRATCH $D" && echo "✅ scratch OK" || echo "❌ scratch FAILED"
```

**EXECUTE** using Bash tool, `<dir>` = the SCRATCH path:
```bash
unset CLAUDECODE && claude plugin list --json > "<dir>/before.json" && echo "✅ list OK" || echo "❌ list FAILED"
```

> **STOP if ❌** — report that this needs Claude Code 2.1.163 or newer (`claude update`); nothing has changed.

## Step 2 — Refresh and Plan

**EXECUTE** using Bash tool:
```bash
claude plugin marketplace update claude-brewcode && echo "✅ marketplace update OK" || echo "❌ marketplace update FAILED"
```

A ❌ (offline) does not stop the run: the updates then run against the old clone and are no-ops; the report adds
one 🔴 line for it.

**EXECUTE** using Bash tool:
```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/plugin-update/scripts/update-flow.mjs" plan "<dir>" && echo "✅ plan OK" || echo "❌ plan degraded"
```

One JSON line: `update[]` = the rows Step 3 updates, in order (`id`, `scope`, `projectPath`, `before`, `latest`,
`orphan`); `catalog: "unreadable"` -> every installed claude-brewcode row is in `update[]` (a no-op when current).
`"error":"no-inventory"` -> skip to Step 5. Plugins no longer in the marketplace are never in `update[]`.

## Step 3 — Update

One command per `update[]` row, in order; an empty `update[]` runs none. `user` / `managed` rows:
```bash
claude plugin update "<id>" --scope "<scope>" && echo "✅ update <id> OK" || echo "❌ update <id> FAILED"
```

`project` / `local` rows resolve from the cwd, so each runs from its own `projectPath`, never the session cwd:
```bash
(cd "<projectPath>" && claude plugin update "<id>" --scope "<scope>") && echo "✅ update <id> (<scope> <projectPath>) OK" || echo "❌ update <id> (<scope> <projectPath>) FAILED"
```

`orphan: true` (the `projectPath` directory is gone): run nothing for that row. Always pass the row's `--scope`.
A ❌ is recorded with its first error line and the run continues. Reference: [references/update-commands.md](references/update-commands.md).

## Step 4 — After Snapshot

**EXECUTE** using Bash tool:
```bash
unset CLAUDECODE && claude plugin list --json > "<dir>/after.json" && echo "✅ list OK" || echo "❌ list FAILED"
```

## Step 5 — Facts

**EXECUTE** using Bash tool, from the project root (the facts read its `.claude/`):
```bash
(cd "${CLAUDE_PROJECT_DIR}" && node "${CLAUDE_PLUGIN_ROOT}/skills/plugin-update/scripts/update-flow.mjs" report "<dir>") && echo "✅ report OK" || echo "❌ report degraded"
```

One JSON line: `rows`, `changes`, `gone`, `available`, `next`, `autoUpdate`, `notesUrl`, `error` (shape and rules:
[references/update-flow.md](references/update-flow.md) §4). `❌ report degraded` still prints the full JSON: use it.

## Step 6 — Report

Remove the scratch dir first, `<dir>` = the SCRATCH path:
```bash
case "<dir>" in */plugin-update.*) rm -rf -- "<dir>" && echo "✅ scratch removed OK" || echo "❌ scratch removed FAILED" ;; *) echo "❌ scratch removed FAILED: not a SCRATCH path" ;; esac
```

Then your final message is the report, in the report language, these sections in this order (skip an empty one):

1. **Title + table.** A one-line title with the count of `updated` rows; a table per `rows` entry: plugin
   (`name`, plus `scope` and `projectPath` when the scope is not `user`), `before` -> `after`, marker by `status`:
   `updated` 🟢, `current` ⚪, `unknown` ⚪ latest unknown, `failed` 🔴 with `latest`, `orphan` ⚪ orphan install.
   `error: after-unreadable` -> say the after list could not be read and the table shows the before versions.
2. **What changed.** Per `changes` entry: a heading with `from` -> `to` and its `names`; `migration` items first,
   verbatim in meaning; then `removed`; then 2-6 bullets summarized only from `versions[].bullets` (and
   `requirement` when set). `hidden` > 0 or `missing` -> one line linking `notesUrl`. No `changes` -> skip.
3. **Problems.** One 🔴 line per ❌ of Step 2's marketplace update and of each Step 3 command (`<command>: <first
   error line>`); per `orphan` row: its directory is gone, removal command
   `mkdir -p "<projectPath>" && cd "<projectPath>" && claude plugin uninstall "<id>" --scope "<scope>"`.
4. **Next steps.** Numbered: `/reload-plugins` when `next.reload`; `/brewcode:setup-status upgrade` when
   `next.setupUpgrade` (brings this project's setups to its `version`; repeat in each of `others`).
   `autoUpdate === false` -> one line: `/plugin` -> Marketplaces -> claude-brewcode -> Enable auto-update.
5. **Marketplace.** Last section. "Also available": per `available` entry, its `name`, a short `description` and the
   `command` verbatim in a code block. "No longer in the marketplace": per `gone` entry, its `name` and every
   `commands` item verbatim. Both empty -> skip. `error: no-catalog` -> one line: the marketplace list could not be
   read, so nothing is listed here.

Auto-update stays a user switch: never patch `settings.json` or `known_marketplaces.json`. Details:
[references/autoupdate-research.md](references/autoupdate-research.md).
