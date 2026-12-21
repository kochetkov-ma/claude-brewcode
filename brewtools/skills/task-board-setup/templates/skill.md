---
name: task-board
description: "Shows and changes this repo's file-based task board in .claude/features/. Triggers: show the board, task status, what's in progress, add a task, take a task, close a task, backlog, groom."
argument-hint: "[prompt] [view|add|move|backlog|groom] [task id]"
allowed-tools: [Read, Write, Edit, Bash, Agent, CronCreate, CronList, CronDelete]
{{STAMP}}
---

# Task board

Rules: `.claude/features/TRACKER.md`. For `view` read only `board.md` and `PROGRESS.md`; for anything else read TRACKER first.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `view`. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one `AskUserQuestion` call before work, only if the answer changes what is
written; nobody to ask (`-p`, subagent) -> take the non-destructive reading and report the open point.

| Mode | What it does | Mutates? |
|---|---|---|
| `view` | counts, focus, Progress and Todo tables, then `Blocked` and `Next` from `PROGRESS.md`; say if `PROGRESS.md` is older than the newest `updated:`<!-- if spec -->. Asked about specs: per task `spec:`, which documents exist, blocking questions, uncovered ids<!-- end --> | no |
| `add` | accept a task: TRACKER 3 `backlog -> todo` and 5 | yes |
| `move` | start, close or park one task: the row of TRACKER 3 from top to bottom, timer included (11) | yes |
| `backlog` | write the raw idea to `backlog/<slug>.md`, no questions | yes |
| `groom` | TRACKER 7; more than ~5 items -> the `task-tracker` agent | yes |

Before the first write print once, values in the user's language:

```
PLAN — task-board
INPUT:  <prompt verbatim, or "(empty)">
MODE:   <mode> — <explicit | meaning | default>
SCOPE:  <task ids, folders>
DO:     <2-5 steps>
RESULT: <board rows and files afterwards>
```

After a `task-tracker` run do its `CRON:`<!-- if spec -->, `NEXT:`<!-- end --> and `COMMIT:` lines here; the agent cannot.
