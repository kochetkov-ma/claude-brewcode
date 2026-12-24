# Brewdoc

Two tools for Claude Code: a project command that keeps your instruction files true to the code, and a skill that turns a report, a page or a built site into a link.

| Version | 8.4.2 |
|---|---|

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewdoc@claude-brewcode
```

In an open session run `/reload-plugins`. `publish` needs `bash`, `curl`, `jq`, Python 3 and Node.js, for a site also `zip` and `unzip`.

## Skills

Write the prompt in any language. Claude may also start both when you ask for them in your own words.

| Skill | What you get | Example |
|---|---|---|
| [`memory-sync-setup`](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/) | the project command `/memory-sync`: it corrects `CLAUDE.md`, rules, agents, skills and, if you include it, documentation against the code. Claude starts it itself after a large task | `/brewdoc:memory-sync-setup install` |
| [`publish`](https://doc-claude.brewcode.app/brewdoc/skills/publish/) | a link on [BrewPage](https://brewpage.app) to a file, a text or a built site; also updates a page or only prepares a draft | `/brewdoc:publish report.md --ttl 1` |

Publishing without Claude Code: [`brewpage-publish`](../skills/brewpage-publish/) for other agents, the [OpenClaw package](../openclaw/brewpage-publish/) and its [small version for one page or file](../openclaw/brewpage-share/), the [MCP server](../mcp/brewpage/).

## More

- Update: `/brewtools:plugin-update`, or `claude plugin marketplace update claude-brewcode` and `claude plugin update brewdoc@claude-brewcode`. Then `/reload-plugins`, and in each project `/brewdoc:memory-sync-setup upgrade`.
- Run from a clone: `claude --plugin-dir ./brewdoc`
- [Documentation](https://doc-claude.brewcode.app/brewdoc/overview/), [mods](https://doc-claude.brewcode.app/mods/overview/), [release notes](../RELEASE-NOTES.md)

Author: Maksim Kochetkov. License: MIT.
