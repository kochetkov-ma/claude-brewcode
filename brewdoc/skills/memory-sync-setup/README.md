# memory-sync-setup

Studies your project once and writes a command for it, `/memory-sync`. That command checks `CLAUDE.md`, rules, agents, skills and memory against the code, removes what is false or said twice, and never makes them longer.

```text
/brewdoc:memory-sync-setup install    once per project
/memory-sync                          after a piece of work
/memory-sync full                     everything that is not in sync, plus stale documents
```

| Mode | What it does |
|------|--------------|
| `status` | says what is installed and what is behind |
| `install` | writes `.claude/skills/memory-sync/`: the command, four guides, a check script |
| `upgrade` | updates what is behind; text you edited or removed stays that way |
| `enable`, `disable` | brings `/memory-sync` back or hides it |
| `uninstall`, `purge` | deletes the six files; `purge` deletes the whole folder |

Without a mode: `status` if installed, else `install`.

Full text: [memory-sync-setup](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/). Installation: [brewdoc](../../README.md).
