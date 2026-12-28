---
paths:
  - "brewcode/**"
  - "brewdoc/**"
  - "brewtools/**"
  - "brewmod-*/**"
last_updated: "2026-12-23"
update_every: 7d
---

# Shipped skills, agents, hooks

- Prompt contract: `brewcode/references/prompt-contract.md` decides which skill carries `argument-hint`, section and mode table; `bash brewcode/scripts/validate-skill.sh <skill dir>` checks it. In the same folder: frontmatter and the list of model-invocable skills in `frontmatter-fields.md` (`suite-creator-contract.mjs` compares it with the skills), path tokens in `execution-model.md`, shell in `design-patterns.md` "Executable Bash".
- Keep working modes, flags and targets. One that goes needs a line under `**Migration:**` in the release notes.
- `-setup` = installs a mechanism that is used later; other skills keep bare names. Modes, in this order: `status install upgrade enable disable uninstall`; `purge` only where `uninstall` leaves user data. No other spellings.
- A setup copies files with a script; the model never retypes a template. `upgrade` changes only files that differ from the current template, shows them first, and never restores text the user cut. One exception: a kit whose files point to each other (task board) may replace its rule set as one unit, if it saves the edited files first and reports them.
- `enable`/`disable` never delete: a config flag read on every call, or the entry file renamed to `<name>.disabled`.
- Changed what a setup writes, registers or parks: fix its `ROSTER` entry in `brewcode/skills/setup-status/scripts/setup-status.mjs` in the same commit, else fresh installs read as broken or stale. A new setup is one object in `ROSTER` and its place in `ORDER` of `apply.mjs`.
- Version stamps (`version`, `content_version`, `generated_by`, `last_updated`): `setup-status.mjs` reads `content_version` from the first 40 lines: a frontmatter or JSON key, a `brewcode-meta:` comment line, or the row `Content version` of `team.md`. Quote the values in frontmatter: an unquoted stamp line counts as changed text.
- A file copied byte for byte carries real numbers; `bump-version.sh` finds it in the plugin folders by its stamp line. A file with version slots is filled at install. Never both.
- A generator reads both versions from its own plugin folder and stops before the first write if one is missing. `upgrade` also refreshes the stamp of files that already match the template. Otherwise the install reads `stale` for ever.
- An emitted skill stays callable by Claude: no `disable-model-invocation` in its template.
- Added, moved, renamed or deleted a file that a setup writes into projects: fix its row in `EMITTED_SETS` of `bump-version.sh` in the same commit; `suite-bump-content-version.mjs` reports a missing one.
- Removed a page: add its redirect to `web/docs/deploy/docs.Caddyfile`.
- How Claude Code itself behaves: read the reference that owns the topic, then the official [plugins](https://code.claude.com/docs/en/plugins-reference) and [marketplace](https://code.claude.com/docs/en/plugin-marketplaces) pages. Where they disagree, probe the live CLI and correct the reference.
