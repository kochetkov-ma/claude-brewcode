# Brewtools

Everyday tools for Claude Code: shorter and more natural texts, a task board in plain files, a time limit for subagents, plugin updates, and an agent for releases and servers.

| Version | 8.4.0 |
|---|---|

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewtools@claude-brewcode
```

In an open session run `/reload-plugins`.

## Skills

Write the prompt in any language. `text-optimize` and `text-human` Claude may also start itself; the others run only when you type them.

| Skill | What you get | Example |
|---|---|---|
| [`text-optimize`](https://doc-claude.brewcode.app/brewtools/skills/text-optimize/) | shorter instructions and documents, no fact lost | `/brewtools:text-optimize CLAUDE.md` |
| [`text-human`](https://doc-claude.brewcode.app/brewtools/skills/text-human/) | text that no longer sounds like a machine or an advertisement | `/brewtools:text-human README.md` |
| [`task-board-setup`](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/) | a task board inside your repository, a folder for every task | `/brewtools:task-board-setup install` |
| [`agent-deadline-setup`](https://doc-claude.brewcode.app/brewtools/skills/agent-deadline-setup/) | a time limit for subagents | `/brewtools:agent-deadline-setup install 20` |
| [`plugin-update`](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) | all plugins of this marketplace up to date, with a report | `/brewtools:plugin-update` |

## Agent

[deploy-admin](https://doc-claude.brewcode.app/brewtools/agents/deploy-admin/) makes releases, writes GitHub Actions workflows, deploys containers and looks after Linux servers. It changes nothing remote until you allow it.

## More

- Update: `/brewtools:plugin-update`, or `claude plugin marketplace update claude-brewcode` and `claude plugin update brewtools@claude-brewcode`. Then `/reload-plugins`, and in each project `/brewtools:task-board-setup upgrade` and `/brewtools:agent-deadline-setup upgrade` for the setups you use. With brewcode installed, [`/brewcode:setup-status apply`](https://doc-claude.brewcode.app/brewcode/skills/setup-status/) does both; it also installs the setups you do not have yet and names time and price first.
- Run from a clone: `claude --plugin-dir ./brewtools`
- [Documentation](https://doc-claude.brewcode.app/brewtools/overview/), [mods](https://doc-claude.brewcode.app/mods/overview/), [release notes](../RELEASE-NOTES.md)

Author: Maksim Kochetkov. License: MIT.
