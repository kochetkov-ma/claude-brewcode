# teams-setup

Writes a team of project agents, one per domain your code really has, and keeps it up to date. The rules they share stand once, in `.claude/teams/<team>/team.md`. Needs Node.js 20 or newer. Use auto mode (Shift+Tab), else Claude Code often asks for permission. A small project takes about 4 minutes, one with 700 files took 29.

```text
/brewcode:teams-setup install a team for the payments module
```

| Mode | What it does |
|---|---|
| `status` | checks list, agents and contract; default if a team exists |
| `install` | reads the project, shows the agents, asks once, writes them, has them reviewed; finishes an install that stopped, but never brings back an agent that Git knows and you deleted; default without a team |
| `upgrade` | shows and applies changes of the shared contract; your lines and all agents stay |
| `enable`, `disable` | brings the agents back or parks them, deletes nothing |
| `uninstall` | lists what goes, asks once, deletes the team; `purge` is the same |

`install auto` asks nothing and reports what it decided. `fast` writes at most four agents and skips the review, `max` writes one per domain, up to twelve, and reviews twice.

Full text: [teams-setup](https://doc-claude.brewcode.app/brewcode/skills/teams-setup/). Installation: [brewcode](../../README.md).
