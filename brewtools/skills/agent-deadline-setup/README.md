# agent-deadline-setup

A soft time limit for subagents, which Claude Code itself does not have. At 80% of the time a subagent is told to finish; once the time is spent, only the tools it needs to save and report still work. Nothing is killed.

20 minutes for every subagent in this project:

```text
/brewtools:agent-deadline-setup install 20
```

| Mode | What it does |
|---|---|
| `status` (default once installed) | says what is installed and which command comes next |
| `install` (default before) | sets the minutes, writes two hooks and `.claude/agent-deadline.json` |
| `upgrade` | replaces outdated hook files; your config and a hook you edited stay |
| `enable`, `disable` | switches the limit on or off |
| `uninstall`, `purge` | removes the hooks; `purge` also removes the config |

`auto` anywhere in the prompt: no questions, 20 minutes if you name none.

The time is checked only before a tool call, so one long command is not cut short.

Full text: [agent-deadline-setup](https://doc-claude.brewcode.app/brewtools/skills/agent-deadline-setup/). Installation: [brewtools](../../README.md).
