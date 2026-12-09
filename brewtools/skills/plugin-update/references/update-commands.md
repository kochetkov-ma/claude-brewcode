# Update Command Chain

> Marketplace refresh first, then one command per `update[]` row of the plan (SKILL Step 2). Show the output of each.

## Chain

```
claude plugin marketplace update claude-brewcode
claude plugin update <id> --scope <scope>      # user/managed rows, one per update[] row
(cd "<projectPath>" && claude plugin update <id> --scope <scope>)      # project/local rows
```

`<id>`, `<scope>` and `<projectPath>` come from `claude plugin list --json` (Step 1). Always pass `--scope`: older
CLIs default it to `user`, newer ones auto-detect. `project`/`local` scope resolves from the cwd, so those rows run
from their own `projectPath` (rows of other projects included), never the session cwd; a missing `projectPath`
directory = orphan install, run nothing (SKILL Step 3).

## Manual equivalent

One name per call: `claude plugin update` updates only the first name and silently ignores the rest. At `user` scope,
for every installed claude-brewcode plugin:

```bash
claude plugin marketplace update claude-brewcode
claude plugin list --json | node -e 'for (const r of JSON.parse(require("fs").readFileSync(0, "utf8"))) if (r.id.endsWith("@claude-brewcode") && r.scope === "user") console.log(r.id)' | while read -r id; do claude plugin update "$id" --scope user; done
```

Then run `/reload-plugins`.

## CLI subcommands the skill uses

| Command | Purpose |
|---------|---------|
| `claude plugin list --json` | Installed plugins as a JSON array (CC 2.1.163+): `id`, `version`, `scope`, `projectPath` on project/local rows |
| `claude plugin marketplace update <name>` | Refresh the marketplace clone |
| `claude plugin update <plugin>@<marketplace> --scope <scope>` | Update one plugin at its installed scope (`user`, `project`, `local`, `managed`; auto-detected when omitted on CC 2.1.281+) |

The report prints, never runs, `claude plugin install <name>@claude-brewcode` (also available) and
`claude plugin uninstall <id>` (no longer in the marketplace; project/local installs run from their project with
`--scope`).

Auto-update env vars: [autoupdate-research.md](autoupdate-research.md).

❌ `--plugin-dir` for end users — dev-only flag.
