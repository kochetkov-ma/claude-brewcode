---
paths:
  - "brewcode/**"
  - "brewdoc/**"
  - "brewtools/**"
  - "brewmod-*/**"
---

# Shipped skills, agents, hooks

- Prompt contract: `brewcode/references/prompt-contract.md` decides which skill carries `argument-hint`, section, mode table and PLAN; `bash brewcode/scripts/validate-skill.sh <skill dir>` checks it. In the same folder: frontmatter and the three model-invocable skills in `frontmatter-fields.md`, path tokens in `execution-model.md`, shell in `design-patterns.md` "Executable Bash".
- Keep working modes, flags and targets. One that goes needs a line under `**Migration:**` in the release notes.
- `-setup` = installs a mechanism that is used later; other skills keep bare names. Modes, in this order: `status install upgrade enable disable uninstall`; `purge` only where `uninstall` leaves user data. No other spellings.
- A setup copies files with a script; the model never retypes a template. `upgrade` changes only files that differ from the current template, shows them first, and never restores text the user cut.
- `enable`/`disable` never delete: a config flag read on every call, or the entry file renamed to `<name>.disabled`.
- Changed what a setup writes, registers or parks: fix its `ROSTER` entry in `brewcode/skills/setup-status/scripts/setup-status.mjs` in the same commit, else fresh installs read as broken or stale.
- Version stamps: a file listed in `STAMPED_FILES` of `bump-version.sh` carries real numbers; a file with `{PLUGIN_VERSION}` slots is filled at install. Never both.
- Moved, renamed or deleted a stamped, versioned or emitted file: fix `STAMPED_FILES`, `VERSIONED_DOCS`, `EMITTED_SETS` in the same commit.
- Removed a page: add its redirect to `web/docs/deploy/docs.Caddyfile`.
- How Claude Code itself behaves: read the reference that owns the topic, then the official [plugins](https://code.claude.com/docs/en/plugins-reference) and [marketplace](https://code.claude.com/docs/en/plugin-marketplaces) pages. Where they disagree, probe the live CLI and correct the reference.
