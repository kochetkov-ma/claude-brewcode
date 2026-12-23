# task-board-setup

Puts a task board into your repository. Every task is a folder in `.claude/features/tasks/` with the task, its spec, notes and files. A script moves tasks and writes the list, Claude writes only the content, Git keeps the history.

```text
/brewtools:task-board-setup install
```

| Then type | What you get |
|---|---|
| `/task-board add refunds for the payments API` | a task with context and acceptance criteria |
| `/task-board` | what is in work, what comes next, specs to write, open questions |
| `/task-spec T-API-REFUNDS` | for larger tasks: how to solve it, before any code |

| Mode | What it does |
|---|---|
| `status` | task counts, limits, the state of each installed file, the next command |
| `install` | writes the board with its script, the agent `task-tracker`, the commands `/task-board` and `/task-spec`, and a rule |
| `upgrade` | brings the board to your plugin version; deletes no task, and saves a rule file you edited before it replaces it |
| `enable`, `disable` | shows or hides the agent, the commands and the rule |
| `uninstall`, `purge` | removes them; `purge` also deletes all tasks |

The board keeps 30 tasks and an archive of another 30; older closed ones are deleted once Git has them. The setup never commits.

Full text: [task-board-setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/). Installation: [brewtools](../../README.md).
