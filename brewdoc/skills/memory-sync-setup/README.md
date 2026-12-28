# memory-sync-setup

Studies your project once and writes a command for it, `/memory-sync`. That command checks `CLAUDE.md`, rules, agents, skills and memory against the code, removes what is false or said twice, and never makes them longer as a whole. Documentation takes part only if you include it. One line in `CLAUDE.md` tells Claude to start it after a large task.

Once per project:

```text
/brewdoc:memory-sync-setup install
```

| Then type | What it takes |
|---|---|
| `/memory-sync` | every instruction file that is not in sync |
| `/memory-sync full` | the same, plus documentation if the project includes it |
| `/memory-sync all` | every instruction file again |
| `/memory-sync all, only CLAUDE.md` | the files you name, again |

| Mode | What it does |
|------|--------------|
| `status` | says what is installed and what is behind |
| `install` | writes `.claude/skills/memory-sync/` and the line in `CLAUDE.md` |
| `upgrade` | updates what is behind; what you edited or removed stays that way |
| `enable`, `disable` | brings `/memory-sync` and its line back or hides both |
| `uninstall`, `purge` | deletes our files and the line; `purge` deletes the whole folder |

Without a mode: `status` if installed, else `install`. `auto` asks nothing; `fast` and `max` set how much `install` studies.

Full text: [memory-sync-setup](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/). Installation: [brewdoc](../../README.md).
