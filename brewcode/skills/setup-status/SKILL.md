---
name: setup-status
description: "Shows which brewcode setups this project has and what they need; apply installs, repairs and upgrades all of them without a question."
disable-model-invocation: true
argument-hint: "[prompt] [status|apply] [fast|max] [setups]"
allowed-tools: [Read, Write, Edit, Bash, Agent]
hooks:
  PreToolUse:
    - matcher: Bash
      hooks:
        - type: command
          command: node
          args: ["${CLAUDE_PLUGIN_ROOT}/skills/setup-status/scripts/apply.mjs", "mode"]
          once: true
license: MIT
---

# Setup status

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status`. The rest is input: take targets and options from it.
Neither mode asks a question: what is open goes into the report.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <project, size, setups>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | prints the report | no |
| `apply` | installs, repairs and upgrades every setup that needs it; leaves alone what the owner edited, switched off or removed; only the task board replaces its rule files as one set and saves the edited ones first | yes |

## status

1. Run the script. If the prompt names plugins (`brewcode`, `brewdoc`, `brewtools`) or setups (`teams-setup`, ...), append those names as arguments.

```bash
node "${CLAUDE_SKILL_DIR}/scripts/setup-status.mjs" --project "${CLAUDE_PROJECT_DIR}"
```

2. Show its output unchanged, as Markdown and not in a code block, then say in one sentence, in the user's language, what to do: `apply` for all of it, or one command by hand. `apply` also leaves out what Git shows as removed.
3. Exit code 1 or 2: show the message. It means "not checked", never "all fine".

A `modified` or `custom` row is the user's own version: report it, do not offer to replace it. Any other row without a command cannot be repaired by one: say what Found names. After a `NOTE` line do not offer to install those setups here.

## apply

With this command the user starts each setup of the list himself and leaves. Do not call the Skill tool for them, the script prints their text.

1. **Plan.** Run it. `STOP`, or no plan at all: show the line, end; nothing was checked. If the prompt insists on this very folder, add `--here` to every `plan`.

```bash
node "${CLAUDE_SKILL_DIR}/scripts/apply.mjs" plan --project "${CLAUDE_PROJECT_DIR}"
```

   Take the `RUN` lines from top to bottom, without those the prompt excludes; leave out the `again` line if no agent was written. A `SKIP` line with a mode runs only if the prompt names that setup. Nothing to run: say so in one sentence, list the `SKIP` lines with their reason and the `NOTE` and `REMOVED` lines, end.
2. **Permission mode.** The first Bash call brings a line `PERMISSION-MODE <mode>`. `auto` and `bypassPermissions`: go on. Any other mode or no such line, and no "anyway" in the prompt: start nothing and answer only this, in the user's language: "Nothing started: in this mode Claude Code would stop and ask at most steps. Press Shift+Tab until it shows auto mode, then type `/brewcode:setup-status apply` again. To answer the questions yourself: `/brewcode:setup-status apply anyway`." Without an `AskUserQuestion` tool instead: "Nothing started: `claude -p` needs `--permission-mode auto` here." Repeat the user's own words behind `apply`.
   Else say this one sentence with all its parts, in the user's language: "From here on I ask nothing: <number> setups, size <size>, about <minutes>, about <dollars> at API prices." The first line of the plan has the number of setups: not the steps, one setup can have two; take off those the prompt excludes. Add up what stands behind the lines that you will run, for this size, `standard` if the prompt names none, and round up.
3. **One setup after the other,** never two at once:
   - Print its text. Behind the mode of the `RUN` line stand `auto`, the size for the setups that have one (convention, teams, superreview, memory-sync), and the user's wishes for this setup in plain words.

```bash
node "${CLAUDE_SKILL_DIR}/scripts/apply.mjs" text teams-setup install auto max --project "${CLAUDE_PROJECT_DIR}"
```

   - Follow that text to its end as if the user had typed the command now, but keep its report as notes: decided for you, open. Every `Agent` call names its `model`. The command is no yes to a loss: what a text or script does only after the user's yes, such as `replace` for an edited file that Git does not hold, stays undone and is open.
   - A wish in the prompt and a fact of this run count in every setup: a `FACT` line above a text, and the fact in a `review` line of the board's `upgrade`, which goes into the review's `upgrade`.
   - Run `setup-status.mjs` of `status` with its name. That row is the result, not your impression. `current` or `custom`, or `modified` after an upgrade: done. Any other state, or an exit code above 0: not done, note why and go on, no second try. A setup that finds nothing to work on installs nothing; if that is for good (every domain already has an agent), run `apply.mjs skip <setup> <why>`.
   - Then go on in the same turn. Never commit, unless the prompt or the project's instructions say so.
4. **After a summary of the conversation** run `plan` again: it lists what is left. Leave out what your notes call failed, and print the text of the current setup again.
5. **Report,** in the user's language: a table with only setup, before, after, one row per setup that ran and per `SKIP` line. Below it one line per setup: decided for you, open, or why it was skipped. What the prompt excluded in one line; each `NOTE` and `REMOVED` line of the plan, short. Then `git status --short` as one line of folders, with everything in it named; one `git add -f` command if Git ignores files; last what only the user can do, such as starting a new session for the search server. Nothing else.
