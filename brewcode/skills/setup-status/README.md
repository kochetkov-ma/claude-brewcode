# Setup Status

Shows every brewcode setup of a project in one table: installed or not, behind the plugin or not, working or broken, and the command that fixes it. It only reads; it never changes a file.

## Usage

```
/brewcode:setup-status                 all setups
/brewcode:setup-status brewtools       setups of one plugin
/brewcode:setup-status teams-setup     one setup
```

Run the printed commands yourself, one per session, top to bottom: `broken` before `stale`.

| State | Meaning | Command |
|---|---|---|
| 🔴 `broken` | installed, but does not work here: a file, hook, config or MCP server is missing, or only part of it is switched off | repairs it |
| 🔵 `stale` | made by an older release | `upgrade` |
| 🟢 `current` | matches the installed plugin | none |
| ⚪ `modified` | a copied file was edited in this project | none, your version stays |
| ⚪ `custom` | the project starts the hook through its own launcher | none |
| ⚪ `disabled` | switched off; the row also says what is behind | `enable` |
| ⚪ `missing` | not installed; files of your own at the same paths are named | `install` |
| ⚪ `n/a` | the plugin is not installed for this project | `claude plugin install ...` |

A `REMOVED` line names a setup that no longer ships but still has files or hooks here, and how to take it out.

## Script

```text
node scripts/setup-status.mjs [--project <dir>] [--todo] [<plugin>|<setup>]...
```

`--todo` prints only `broken` and `stale` rows; `/brewtools:plugin-update` calls it after an update. The last line counts all states: `SETUPS broken=1 stale=4 ...`.

| Exit code | Meaning |
|---|---|
| 0 | report printed |
| 1 | not checked: the project folder or its `settings.json` cannot be read |
| 2 | unknown flag or name |

Versions are the `content_version` stamps described in [artifact-metadata.md](references/artifact-metadata.md): it moves only when the emitted text changes, so a new release alone does not make a setup `stale`.

To add a setup, add one object to `ROSTER` in [setup-status.mjs](scripts/setup-status.mjs). Tests: `bash tests/run.sh`.

## Related

- [Full documentation](https://doc-claude.brewcode.app/brewcode/skills/setup-status/)
- [Brewcode overview](../../README.md)
