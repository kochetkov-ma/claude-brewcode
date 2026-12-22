---
name: plugin-update
description: Updates every installed claude-brewcode plugin and reports what changed.
disable-model-invocation: true
argument-hint: "[prompt]"
allowed-tools: [Bash]
model: sonnet
license: MIT
---

# Plugin update

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language. It only sets the report language (empty: the language the user writes in); the update always covers every installed claude-brewcode plugin in every scope. Never ask a question: an open point goes into the report.

Start the final report with one line in the user's language: `<how many plugins, in which scopes>`.

## Run

One call, `timeout: 600000`:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/update.mjs" --project "${CLAUDE_PROJECT_DIR}"
```

It refreshes the marketplace, updates each outdated install and prints one JSON line; exit 1 still prints it, with `error` set. Never run an install or uninstall command yourself and never edit a settings file.

## Report

Write it only from the JSON, in the user's language; skip empty sections. Commands, names, versions and paths stay verbatim.

1. **Plugins.** A table of `rows`: name (plus `scope` and `projectPath` unless the scope is `user`), `before` -> `after`, status: 🟢 `updated`, ⚪ `current`, ⚪ `unknown` (latest version unknown), 🔴 `failed` (still below `latest`), ⚪ `orphan` (its project folder is gone; give its `command`).
2. **What changed.** Per `changes` entry `from` -> `to` and `names`: every `migration` item, every `removed` item, `requirement`, then 2-6 bullets summed up from `versions`. List a `migration` item named after a setup (`**<name>-setup:**`) only if `setupStatus` is null, its `rc` is above 0, its text names that setup or `otherProjects` is not empty; name the others in one line with `notesUrl`. `hidden` above 0 or `missing`: link `notesUrl`.
3. **Problems.** 🔴 each `failed` command with its error, then each of `warnings`. After a failed marketplace refresh `current` only means "as of the last refresh". `error`: `no-inventory` = nothing was updated, the list of installed plugins was unreadable; `after-unreadable` = the table shows the versions from before; `no-catalog` = the marketplace list was unreadable, so new and removed plugins are unknown.
4. **Next steps.** When `reload`: `/reload-plugins`, before anything else. Then show `setupStatus.text` unchanged, as Markdown and not in a code block. If it names `/brewcode:setup-status apply`, say that this one command does all of it without questions and also installs the setups counted as `missing`. An `rc` above 0 means "not checked", never "all fine". `setupStatus` is null but brewcode is in `rows`: `/brewcode:setup-status`. Each of `otherProjects` needs `/brewcode:setup-status` too. `autoUpdate` is false: `/plugin` -> Marketplaces -> claude-brewcode -> Enable auto-update.
5. **Marketplace.** Also available: each `available` name, description and `command`. No longer in the marketplace: each `gone` name with all its `commands`; in a managed organization it may have been redirected, so check before removing. A `gone` plugin without a command was installed by the organization: its admin removes it.
