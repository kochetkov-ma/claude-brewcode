# Teams

<p align="center"><img src="../../../assets/demos/teams-setup.gif" width="800" alt="Terminal animation: install a payments team for a sample repo, then run a task across the owning agents"><br><sub>Illustrative animation: install a team, describe a task, the owning agents take it in parallel. Project and agent names are invented.</sub></p>

Builds a team of project agents, one per domain your code really has, and keeps it up to date. Each agent knows its files, its limits, the facts the code does not show and the commands that prove its work. The rules they all share stand once, in `team.md`.

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewcode@claude-brewcode
```

## Usage

```
/brewcode:teams-setup install a team for the payments module
```

Write the prompt in any language; the mode and the team name may stand anywhere in it. Without a prompt you get `status`, or `install` when the project has no team.

| Mode | What happens |
|---|---|
| `status` | checks roster, profiles and contract, changes nothing |
| `install` | reads the project, shows the roster, asks once, writes the agents, has them reviewed |
| `upgrade` | shows a diff of the shared contract, asks once, replaces only lines this plugin shipped. Your own lines and all agent profiles stay; name an agent in the prompt to change it |
| `enable`, `disable` | renames `<agent>.md.disabled` to `<agent>.md` and back, deletes nothing |
| `uninstall` | lists what goes, asks once, deletes the team's agents and folder. `purge` does the same |

Say "no review" to skip the review, or name a model for the agents. To drop one agent, delete its file and its row in `team.md`. New, parked and restored agents count from your next message, without a restart.

## Output

```
.claude/
  agents/<agent>.md             # one profile per domain
  agents/intent-guard.md        # review only: asked versus delivered; you may decline it
  teams/<team>/team.md          # shared contract and roster
  teams/<team>/refs/<agent>.md  # optional detail, read when needed
```

Agents of other generators and `intent-guard` are never parked or deleted. An agent that another team lists too is not deleted.

## Documentation

[teams-setup](https://doc-claude.brewcode.app/brewcode/skills/teams-setup/)
