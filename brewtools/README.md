# Brewtools

> Claude Code utilities -- text optimization and humanization, subagent deadline and routing guards, task board, plugin updates, and SSH and GitHub Actions deploy agents.

| Field | Value |
|-------|-------|
| Version | 6.16.1 |
| Skills | 6 |
| Agents | 2 |
| Hooks | 0 |

## Install

Paste this into a Claude Code session:

```
Execute these commands in this session, one by one, show full output for each, do not skip any:

1. claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
2. claude plugin install brewtools@claude-brewcode

After install, run `/reload-plugins` (or `exit` + `claude`).
```

<details>
<summary>Or install the whole suite (plugins and mods)</summary>

❗ **Update Claude Code first:** mods need Claude Code 2.1.301 or newer. Check with `claude --version`; below that, run `claude update`, then restart Claude Code (type `exit`, then run `claude`).

```
First run `claude --version`. The mods need Claude Code 2.1.301 or newer. If it is lower, stop and tell me to run `claude update`, restart Claude Code (type `exit`, then run `claude`) and paste this prompt again.

Execute these commands in this Claude Code session, one by one, show full output for each, do not skip any, do not summarize:

1. claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
2. claude plugin install brewmod-placeholders@claude-brewcode
3. claude plugin install brewmod-plan-effort@claude-brewcode
4. claude plugin install brewmod-reminders@claude-brewcode
5. claude plugin install brewcode@claude-brewcode
6. claude plugin install brewdoc@claude-brewcode
7. claude plugin install brewtools@claude-brewcode

After all commands succeed, run `/reload-plugins`. If `/reload-plugins` is unavailable, tell me to type `exit` and run `claude` again. Run the commands now.
```
</details>

Update anytime with `/brewtools:plugin-update`, or by hand:

```bash
claude plugin marketplace update claude-brewcode
claude plugin update brewtools@claude-brewcode
```

After an update, run `/reload-plugins`, then `/brewcode:setup-status upgrade` in each project to bring stale setups current. The `/brewtools:plugin-update` report lists the same next steps.

Dev mode, no install: `claude --plugin-dir ./brewtools`.

## Overview

Utilities for text, ops and subagent control: token-efficient text optimization, AI-artifact removal, plugin updates, and three opt-in `-setup` skills that install a mechanism into a project or profile. The utility skills work without setup. SSH server work and GitHub Actions deploys go through the `ssh-admin` and `deploy-admin` agents.

## Quick Start

```bash
/brewtools:text-optimize CLAUDE.md              # auto-detect mode
/brewtools:text-optimize -d CLAUDE.md           # deep mode, strong-model readers (-x/--max are aliases)
/brewtools:text-human 3be67487                  # clean all files from a commit
/brewtools:text-human "humanize this blog post: <text>"
/brewtools:plugin-update                        # update every installed plugin and mod, no questions; what changed, what else to install
```

`-setup` skills share one verb set:

```bash
/brewtools:agent-deadline-setup install project 20   # 20-minute subagent budget
/brewtools:agent-router-setup install                  # route generic spawns to project experts
/brewtools:task-board-setup install ~/repos/api      # Kanban into another repo
/brewcode:setup-status                          # what is installed / stale / missing
/brewcode:setup-status upgrade                  # bring stale setups current, one subagent per setup
```

## Skills

A `-setup` suffix marks a skill that installs a mechanism; recurring tools keep bare names. Setup skills share `status | install | upgrade | enable | disable | uninstall | purge`; agent-deadline and agent-router default to read-only `status`, task-board to `status` when deployed and `install` when absent. Run `upgrade` in projects with an existing setup: a plugin update does not reach copied files. `text-optimize` and `text-human` are model-invocable; the rest run only when typed ([FAQ](https://doc-claude.brewcode.app/faq/#auto-invoke)).

| Skill | Purpose | Model |
|-------|---------|-------|
| [`text-optimize`](skills/text-optimize/README.md) | Optimize text for LLM token efficiency (`-m\|-s\|-d`, standard default; `-l` = medium, `-x\|--max` = deep) | sonnet |
| [`text-human`](skills/text-human/README.md) | Strip AI artifacts, fix unicode, fit register | sonnet |
| [`plugin-update`](skills/plugin-update/README.md) | Update every installed plugin and mod of the marketplace in one run without questions; prints versions before and after, sums up what changed in your language and lists what else you can install | sonnet |
| [`agent-deadline-setup`](skills/agent-deadline-setup/README.md) | Soft wall-clock budget for subagents: warns at 80%, blocks non-finalizing tools at 100% | sonnet |
| [`agent-router-setup`](skills/agent-router-setup/README.md) | EXPERIMENTAL. PreToolUse hook that denies a generic subagent spawn in favor of the real expert (`level fast\|strict`) | sonnet |
| [`task-board-setup`](skills/task-board-setup/README.md) | File-based Kanban with methodology, task graph and session anti-drift timers | opus |

Arguments for every command: [Brewtools overview](https://doc-claude.brewcode.app/brewtools/overview/#commands). The codewords `++m`, `++a`, `++rr`, `++r` and `+++` come from the [`brewmod-placeholders`](../brewmod-placeholders/README.md) mod, not this plugin. Task methodology and anti-drift: [Task Board Setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/).

## Agents

| Agent | Model | Purpose |
|-------|-------|---------|
| [ssh-admin](agents/ssh-admin.md) | inherit | Linux server admin: SSH, Docker, systemd, Nginx, SSL |
| [deploy-admin](agents/deploy-admin.md) | inherit | GitHub Actions deployment: workflows, releases, GHCR, CI/CD |

`text-optimize` runs its own worker prompt (`skills/text-optimize/agents/text-optimizer.md`) as `general-purpose` subagents, not as a plugin agent.

Each agent stops and proposes a split when a task exceeds one bounded unit (one deliverable, ~5 files): [scope guard](https://doc-claude.brewcode.app/brewtools/agents/#scope-guard).

## Architecture

```
brewtools/
+-- .claude-plugin/plugin.json
+-- skills/       # 6 skills, one directory each
+-- agents/       # ssh-admin, deploy-admin
```

Brewtools covers text, ops and subagent control; [Brewcode](../brewcode/README.md) is the authoring toolkit. Both install from the same marketplace and work independently.

Artifact metadata stamped by `-setup` skills: [Brewcode overview](https://doc-claude.brewcode.app/brewcode/overview/#artifact-metadata).

## Documentation

Full docs: [doc-claude.brewcode.app/brewtools/overview](https://doc-claude.brewcode.app/brewtools/overview/). Per-skill pages live at `https://doc-claude.brewcode.app/brewtools/skills/<skill>/` and per-agent pages at `https://doc-claude.brewcode.app/brewtools/agents/<agent>/` ([skills index](https://doc-claude.brewcode.app/brewtools/skills/), [agents index](https://doc-claude.brewcode.app/brewtools/agents/)). Dashboard: [setup-status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/). Release notes: [RELEASE-NOTES.md](../RELEASE-NOTES.md).

## Claude Code mods

Brewcode mods from the same marketplace: [overview](https://doc-claude.brewcode.app/mods/overview/), [placeholders](https://doc-claude.brewcode.app/mods/placeholders/), [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/), [reminders](https://doc-claude.brewcode.app/mods/reminders/) (durable reminders that survive sessions, `/remind`). `brewmod-placeholders` provides the prompt codewords `++m`, `++a`, `++rr`, `++r` and `+++`.

❗ **Update Claude Code first:** mods need Claude Code 2.1.301 or newer. Check with `claude --version`; below that, run `claude update`, then restart Claude Code (type `exit`, then run `claude`).

```bash
claude plugin install brewmod-placeholders@claude-brewcode
claude plugin install brewmod-plan-effort@claude-brewcode
claude plugin install brewmod-reminders@claude-brewcode
```

`claude plugin install` takes one name per call. Run `/reload-plugins` afterwards.

Author: Maksim Kochetkov | License: MIT
