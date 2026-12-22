# Task board setup

Puts a task board into your repository: every task is a Markdown file in `.claude/features/`, its folder is its status, Git keeps the history. Claude keeps the board while it works.

```text
/brewtools:task-board-setup install
/task-board add refunds for the payments API
/task-board                                    # what is in work, queued, blocked, next
```

| Mode | What it does |
|---|---|
| `status` | counts, sizes, the state of each installed file, the next command |
| `install` | asks once, then writes the board, the agent `task-tracker`, the command `/task-board` and a rule; with specs also `/task-spec` |
| `upgrade` | updates the files you did not edit; tasks stay as they are |
| `enable`, `disable` | shows or hides the agent, the commands and the rule |
| `uninstall`, `purge` | removes them; `purge` also deletes all tasks |

The skill never commits, and it never deletes an edit of yours that is not committed.

Full text: [task-board-setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/). Installation: [brewtools](../../README.md).
