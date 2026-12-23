---
name: task-board-setup
description: "Installs, upgrades or removes a task board in .claude/features/ with its script, the commands /task-board and /task-spec, an agent and a rule."
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge] [auto] [target repo path]"
allowed-tools: [Read, Bash]
model: sonnet
license: MIT
---
<!-- brewcode-meta: version=8.3.0 content_version=8.1.0 generated_by=brewtools:task-board-setup -->

# Task board setup

`scripts/board.mjs` makes every change. Never edit a board file by hand, never commit.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status` if the target has a board, else `install`. The rest is input: take targets and options from it.
At most one `AskUserQuestion` call before work, only if the answer changes what is written. Never guess a destructive mode: ask.
`auto`, or the same by meaning ("ask nothing"), or no `AskUserQuestion` tool -> no question at all: take the answer you would
recommend, finish the work, end the report with `Decided for you:` and `Open:`. A destructive mode still needs the user's yes, and `auto` is none: without it delete nothing.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <targets and options>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | task counts, limits, state of the kit files | no |
| `install` | writes a new board, finishes an interrupted install | yes |
| `upgrade` | brings the board to this version, restores lost kit files, undoes `uninstall` | yes |
| `enable` / `disable` | restores / parks the agent, the commands and the rule | yes |
| `uninstall` | deletes these; `.claude/features/` stays | yes, destructive |
| `purge` | `uninstall`, and deletes every task | yes, destructive |

Start with `status`: it ends with the state and the next command. The target is this project, or the existing folder the prompt names, as an absolute path.

```bash
node "${CLAUDE_SKILL_DIR}/scripts/board.mjs" status "${CLAUDE_PROJECT_DIR}"
```

Every mode runs as `<mode> <target>` and changes nothing without `--apply`.

- `state=foreign`: not our board, stop. `ABOVE=<dir>`: that board works here too; a second one only if the user asks for it.
- Exit 1: nothing was written; show the reason, never work around it. Lines for `.gitignore` in it: append exactly these once the user agrees, under `auto` at once, and run the command again. `ERROR Git ignores N files that it would show at their new places` gives no lines, as these files may be private: show them and stop, also under `auto` (then under `Open:`), until the user adds a rule for the new places or commits them.

## install

1. `detect <target>` prints the facts for the values below.
   - `domains`: parts of the code, short words in capitals, from the project agents, else the main folders; none visible: leave it out. `lang`: of the project's documents.
   - `domainAgents`: the project agent that knows a domain's code, no reviewer or tester, with all three keys. No row: `/task-spec` picks one by its description, else the built-in `Plan`.
   - `repoName`: only if the folder is not named like the project.
2. Ask in one call what the prompt leaves open: are these domains right? Move the tasks of the `old task documents` onto the board? Unattended: your domains, move nothing, name the documents under `Open:`.
3. Install:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/board.mjs" install "${CLAUDE_PROJECT_DIR}" --vars /dev/stdin --apply <<'EOF'
{"domains": ["API", "WEB"], "lang": "English", "domainAgents": [{"agent": "api-expert", "domains": ["API"], "specialty": "REST and database"}]}
EOF
```

4. Documents to move: follow `${CLAUDE_SKILL_DIR}/references/migrate-docs.md`.

## upgrade

Run it with `--apply` at once: it deletes no task, saves every edited file it replaces and takes the values from the board. `--vars` only for what the prompt changes (a list replaces the old one); with `kit no record` in `status` for all of them, the domains from the ids in use.

Pass on, with their paths, all lines but `current`, `new`, `update`, `write`, `move` and `links`; change none of the files they name. Offer:

- for each own rule you find in the saved copies of `yours`: `/task-board for all tasks: <rule>`; no upgrade touches these.
- for `timers`: `/task-board for all tasks: when a task starts, set an hourly timer that compares the work with the goal`.
- for `later`: `"archive": "all"` in `.claude/features/.kit.json` keeps every task.

## enable, disable, uninstall, purge

`enable` and `disable` run with `--apply`, `uninstall` and `purge` first without. Ask once and name what goes: files marked `(yours)`, for `purge` the task counts and the lines `also` and `final`; offer `uninstall` instead. The mode word is no yes.

## Report

After a change give the state of a second `status`. After `install` and `upgrade` also: the user commits `.claude/features/`, `.claude/agents/task-tracker.md`, `.claude/skills/task-board/`, `.claude/skills/task-spec/`, `.claude/rules/tasks.md` and a changed `.gitignore`, or the line `ignored` with its rule; the commands work from the next message, first `/task-board add <task>`.
