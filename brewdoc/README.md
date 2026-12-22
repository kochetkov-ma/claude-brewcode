# Brewdoc

> Claude Code plugin: keeps your instruction files true to the code, and publishes pages as a link.

| Field | Value |
|-------|-------|
| Version | 6.16.1 |
| Skills | 2 |
| Agents, hooks | none |

## Install

Paste this into a Claude Code session:

```
Execute these commands in this session, one by one, show full output for each, do not skip any:

1. claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
2. claude plugin install brewdoc@claude-brewcode

After install, run `/reload-plugins` (or `exit` + `claude`).
```

Update, all plugins at once, troubleshooting: [Installation](https://doc-claude.brewcode.app/installation/).

## Skills

| Skill | What it does | Example |
|-------|--------------|---------|
| [`/brewdoc:memory-sync-setup`](skills/memory-sync-setup/README.md) | writes the project command `/memory-sync`, which corrects `CLAUDE.md`, rules, agents, skills and memory against the code | `/brewdoc:memory-sync-setup install` |
| [`/brewdoc:publish`](skills/publish/README.md) | puts a file, a text or a built site on [BrewPage](https://brewpage.app) and returns the link; also updates a page | `/brewdoc:publish report.md --ttl 1` |

Publishing without Claude Code: [`brewpage-publish`](../skills/brewpage-publish/) for other agents, the [OpenClaw package](../openclaw/brewpage-publish/), the [MCP server](../mcp/brewpage/).

## Documentation

[Overview](https://doc-claude.brewcode.app/brewdoc/overview/), [memory-sync-setup](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/), [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/), [release notes](../RELEASE-NOTES.md).

Author: Maksim Kochetkov | License: MIT
