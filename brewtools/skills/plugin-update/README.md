# Plugin Update

Updates every installed claude-brewcode plugin in one run, each at the scope it is installed in. It never asks a question. The run ends with one report in your language: versions before and after, what changed (summarized from the release notes between your old and new versions), next steps, and the marketplace changes: plugins you could add and plugins that left the marketplace.

## Install

```bash
claude plugin install brewtools@claude-brewcode
```

## Usage

```text
/brewtools:plugin-update
```

There is one mode. An optional free-form prompt only sets the report language; with no prompt the report follows the language of your recent messages. The prompt never narrows what is updated.

## The report

An illustrative report (wording follows your language; versions and names are examples):

```text
## 🟢 2 plugins updated

| Plugin | Before → After | |
|---|---|---|
| brewcode | 6.13.12 → 6.14.0 | 🟢 |
| brewtools | 6.13.12 → 6.14.0 | 🟢 |
| <plugin> | 6.14.0 → 6.14.0 | ⚪ already current |

### What changed (6.13.12 → 6.14.0: brewcode, brewtools)

- <migration step from the release notes, if any>
- <2-6 bullets summarized from "What changed for you">

### Next steps

1. 🔵 `/reload-plugins`
2. 🔵 `/brewcode:setup-status upgrade`

### Marketplace

Also available:
claude plugin install <name>@claude-brewcode

No longer in the marketplace:
claude plugin uninstall <name>@claude-brewcode
```

- Release notes come from `RELEASE-NOTES.md` in the refreshed local marketplace copy; large jumps link the full notes.
- A plugin that left the marketplace is never updated: the report prints one uninstall command per place it is installed (a project or local install runs from its project with `--scope`).
- The skill never installs or uninstalls: those commands are yours to run.
- A failed command gets a 🔴 line and the run continues. An install whose project directory is gone is reported with its removal command.

## Update chain

After a release, run these in order:

```text
/brewtools:plugin-update
/reload-plugins
/brewcode:setup-status upgrade
```

The skill runs only the first command: the other two are yours to run. Manual equivalent:
[references/update-commands.md](references/update-commands.md).

- **One name per call.** `claude plugin update` updates only the first name and silently ignores the rest.
- **Scope.** A `project` or `local` install updates from its own project directory with `--scope`; the skill does this per install.
- **Auto-update.** It is off by default for this marketplace. Switch it in `/plugin` → Marketplaces; the skill never edits settings files.

## Related

- [Full documentation](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/)
- [Setup Status docs](https://doc-claude.brewcode.app/brewcode/skills/setup-status/) and [README](../../../brewcode/skills/setup-status/README.md): the project-setup upgrade that follows an update
- [Brewtools overview](../../README.md)
