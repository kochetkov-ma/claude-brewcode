# Brewcode

Prepares a repository for work with Claude Code: code search by meaning, conventions, a team of project agents, a review command, end-to-end tests, faster CI and tests. Plus agents that build your own skills, agents, hooks, mods and shell scripts.

| Version | 8.6.1 |
|---|---|

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewcode@claude-brewcode
```

In an open session run `/reload-plugins`, then type `/brewcode:setup-status apply` in auto mode (Shift+Tab). It runs the setups of all brewcode plugins you have installed, asks nothing and commits nothing. About 13 minutes and 3 US dollars at API prices in a project of up to 300 files, 40 minutes and 19 dollars at 700; `fast` is cheaper ([Time and price](https://doc-claude.brewcode.app/brewcode/skills/setup-status/#time-and-price)). Without `apply` it only shows what your project has. Needs Node.js 20 or newer.

`apply` also installs the [freshness check](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/): from then on Claude corrects outdated instruction files and documentation after long tasks, without asking, and that costs tokens. Leave it out with `apply everything except freshness`.

## Skills

You start them yourself, `freshness-setup` may Claude start too when you ask for it; write the prompt in any language. `auto` in it means: ask nothing; only `ci-tests` still shows its plan and waits for your yes.

| Skill | What you get |
|---|---|
| [`/brewcode:setup-status`](https://doc-claude.brewcode.app/brewcode/skills/setup-status/) | the state of all setups in this project; `apply` installs, repairs and upgrades them all |
| [`/brewcode:semble-setup`](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/) | code search by meaning |
| [`/brewcode:convention-setup`](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/) | three documents on how code is written here |
| [`/brewcode:teams-setup`](https://doc-claude.brewcode.app/brewcode/skills/teams-setup/) | project agents, one per domain |
| [`/brewcode:superreview-setup`](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/) | the review command `/superreview` for this project |
| [`/brewcode:freshness-setup`](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/) | instruction files and documentation that stay true: after a long task in auto mode Claude checks the overdue ones and corrects them, about 0.15 US dollars per file |
| [`/brewcode:e2e`](https://doc-claude.brewcode.app/brewcode/skills/e2e/) | end-to-end tests from scenarios you approve |
| [`/brewcode:ci-tests`](https://doc-claude.brewcode.app/brewcode/skills/ci-tests/) | faster CI, and tests that are faster, fewer or more thorough: you choose. It shows a plan first and starts after your yes |

## Agents and hooks

| Part | What it does |
|---|---|
| [skill-creator](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/), [agent-creator](https://doc-claude.brewcode.app/brewcode/agents/agent-creator/), [hook-creator](https://doc-claude.brewcode.app/brewcode/agents/hook-creator/), [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/), [bash-expert](https://doc-claude.brewcode.app/brewcode/agents/bash-expert/) | each builds and checks one thing: a skill, an agent, a hook, a mod, a script |
| [three hooks](https://doc-claude.brewcode.app/brewcode/hooks/) | tell you about an update or a broken code search, keep Claude on the task after a compaction, and start the freshness check if you set it up |

## More

- Update: `/brewtools:plugin-update`, or `claude plugin marketplace update claude-brewcode` and `claude plugin update brewcode@claude-brewcode`. Then `/reload-plugins`, and `/brewcode:setup-status apply` in each project: it also installs the setups you do not have yet and names time and price first. To upgrade only one, run its own `upgrade`.
- Remove: `uninstall` of each setup, then `claude plugin uninstall brewcode@claude-brewcode`. [What stays](https://doc-claude.brewcode.app/installation/#remove)
- Run from a clone: `claude --plugin-dir ./brewcode`
- [Documentation](https://doc-claude.brewcode.app/brewcode/overview/), [all setups in order](https://doc-claude.brewcode.app/full-setup/), [mods](https://doc-claude.brewcode.app/mods/overview/), [release notes](../RELEASE-NOTES.md)

Author: Maksim Kochetkov. License: MIT.
