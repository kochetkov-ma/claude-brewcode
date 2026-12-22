# teams-setup

Writes a team of project agents, one per domain your code really has, and keeps it up to date. The rules they share stand once, in `.claude/teams/<team>/team.md`.

```text
/brewcode:teams-setup install a team for the payments module
```

| Mode | What it does |
|---|---|
| `status` | checks list, agents and contract; default if a team exists |
| `install` | reads the project, shows the agents, asks once, writes them, has them reviewed; default without a team |
| `upgrade` | shows and applies changes of the shared contract; your lines and all agents stay |
| `enable`, `disable` | brings the agents back or parks them, deletes nothing |
| `uninstall` | lists what goes, asks once, deletes the team |

Full documentation: [teams-setup](https://doc-claude.brewcode.app/brewcode/skills/teams-setup/).
