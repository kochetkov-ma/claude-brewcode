# Update flow

Normative reference of `scripts/update-flow.mjs`, the facts engine of `/brewtools:plugin-update`. The script
decides nothing the user sees: it prints JSON facts and raw release-note slices; the skill writes the report from
them in the user's language. It parses §3 at run time: never fork that data into the skill body.

## CLI

| Command | Reads | Prints | rc |
|---|---|---|---|
| `node update-flow.mjs plan <dir>` | `<dir>/before.json`; the marketplace clone (§1) | one JSON line, §4 `plan` | 0; 1 = `error` set, JSON still printed |
| `node update-flow.mjs report <dir>` | `<dir>/before.json`, `<dir>/after.json`, the clone, the cwd (for `.claude/`) | one JSON line, §4 `report` | 0; 1 = `error` set, JSON still printed |

rc 2 = usage: unknown command, missing or extra argument, `<dir>` not a directory; stdout stays empty. No network,
no writes: the caller saves both snapshot files.

| Input | Accepted form |
|---|---|
| plugins root | `CLAUDE_CODE_PLUGIN_CACHE_DIR`, else `<CLAUDE_CONFIG_DIR or ~/.claude>/plugins` |
| `before.json`, `after.json` | `claude plugin list --json` array (CC 2.1.163+); anything else = unreadable |

Exports (tests): `releaseNotes`, `parseNotes` (every section, for the release-notes lint), `marketplace`, `uninstallOf`,
`loadData`, `cmp`.

## 1. Catalog, rows and statuses

- Clone: `<plugins root>/known_marketplaces.json` entry `claude-brewcode` -> `installLocation`. Catalog =
  `<installLocation>/.claude-plugin/marketplace.json` `plugins[]`, in file order. Latest of a plugin = its
  `<installLocation>/<source>/.claude-plugin/plugin.json` `version`, else the catalog entry's `version`, else unknown.
  No clone or no parseable catalog = catalog unreadable.
- Own rows: ids ending `@claude-brewcode`. Other marketplaces and `@inline`, `@skills-dir`, `@synced` rows are never
  touched or reported. Row key: `id` + `scope` + `projectPath`; `scope` missing -> `user`.
- Versions compare numerically as `X.Y.Z` (`6.9.6` < `6.10.0`); `unknown` or any other text is unknown.
- Gone: an own row whose name is not in a readable catalog. It is never updated and never in `rows`; `report` lists
  it under `gone` with one uninstall command per install place. Catalog unreadable -> nothing is gone, every own row
  stays in play, and `gone` and `available` are `[]` (never guessed).
- Update set (`plan`): own rows not gone whose latest is unknown or above the installed version, in catalog order,
  then by scope (`user`, `managed`, `project`, `local`) and `projectPath`. `orphan: true` = a `project`/`local` row
  whose `projectPath` is absent or not a directory: the skill runs nothing for it.

| `status` | When (`after.json` readable) |
|---|---|
| `orphan` | `project`/`local` row whose directory is gone (checked first) |
| `failed` | the row is missing after, or its after version is still below a known latest |
| `updated` | the version changed and is not below latest |
| `current` | unchanged and at the known latest |
| `unknown` | unchanged and latest unknown (never called current) |

`after.json` unreadable: `after` = the before version, status `current` when the before version is at a known latest,
else `unknown`; `error: after-unreadable`; `next.reload` stays `true`.

## 2. Release notes between two versions

Source: `<installLocation>/RELEASE-NOTES.md` of the clone, read after the updates (the clone the CLI refreshed),
never the network. The file is suite-wide: every plugin that moved over the same range shares one slice.

| Rule | Detail |
|---|---|
| Section | `## vX.Y.Z` up to the next `## ` line; versions in (from, to], newest first |
| Block | `- ` bullets after the line `**What changed for you**`; an indented line after a bullet (sub-bullet, wrapped text) joins that bullet; stop at the first other non-empty non-bullet line after a bullet, or at a heading or `---` |
| Requirement | the `❗` line before the first block bullet; only the newest in range is kept |
| Migration | bullets after `**Migration:**`, same stop rule, never capped; a block bullet equal to a migration bullet of its version is dropped from the block |
| Removed | bullets after `**Removed**`, same stop rule, never capped |
| Fallback | a section without the block -> its first plain line before the first heading (`parseNotes` marks it `fallback: true`) |
| Caps | §3 `caps`: `perVersion` per version, `total` overall, newest first; the rest is counted in `hidden` |
| Missing | no source, no section in range, or no section at or above `to` (the clone is older than the update) -> `missing: true`; `versions` keeps what the source has |
| Never | technical `###` sections |

## 3. Data

The single source the script parses: the only `json` fence in this file.

```json
{
  "market": "claude-brewcode",
  "notesUrl": "https://github.com/kochetkov-ma/claude-brewcode/blob/main/RELEASE-NOTES.md",
  "caps": { "perVersion": 5, "total": 40 }
}
```

## 4. JSON shapes

`plan` (keys in this order; `error` only when degraded):

```text
{update[{id,scope,projectPath,before,latest,orphan}], catalog:"ok"|"unreadable", error?:"no-inventory"}
```

`report`:

```text
{rows[{name,scope,projectPath,before,after,latest,status,command?}], changes[{from,to,names[],requirement,migration[{version,text}],removed[{version,text}],versions[{version,bullets[]}],hidden,missing}], gone[{name,commands[]}], available[{name,description,command}], next{reload,setupUpgrade:{version,others[]}|null}, autoUpdate, notesUrl, error?}
```

| Key | Rule |
|---|---|
| `rows[].command` | `orphan` rows only: the removal command, built like a `gone[].commands` item (`mkdir -p` first) |
| `changes` | one entry per distinct `(before, after]` range of `updated` rows, newest `to` first; `names` = the plugins on that range |
| `gone[].commands` | per install place: `claude plugin uninstall <id>` (`--scope <scope>` when not `user`); `project`/`local`: `(cd "<projectPath>" && claude plugin uninstall <id> --scope <scope>)`, `mkdir -p "<projectPath>" && ` first when the directory is gone |
| `available` | catalog names installed in no scope, catalog order; `command` = `claude plugin install <name>@claude-brewcode` |
| `next.reload` | `true` when a row is `updated` or `after.json` is unreadable |
| `next.setupUpgrade` | brewcode installed and the cwd has `.claude/`: `version` = highest installed brewcode, `others` = other existing `project`/`local` brewcode paths; else `null` |
| `autoUpdate` | the marketplace entry's `autoUpdate === true`; no clone -> `null` |
| `error` | first that applies: `no-inventory` (before unreadable; everything empty), `after-unreadable`, `no-catalog` |

Both commands: §3 fence missing or unparseable -> the whole output is `{"error":"no-data"}`, exit 1, parse error on stderr (plugin cache corrupt: reinstall brewtools).
