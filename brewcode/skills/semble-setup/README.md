# Semble

Semantic code search for a project: Claude Code finds code by meaning ("where is the session refreshed") through the MCP server `semble_code` ([semble](https://pypi.org/project/semble/), exact version pinned). One command, `/brewcode:semble-setup`, installs, checks and removes it.

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewcode@claude-brewcode
```

Then run `/brewcode:semble-setup install` in the project, commit the changed files and start a new session. After a clone, `uv` is all you need.

## Modes

| Mode | What it does | Mutates? |
|---|---|---|
| `status` (default) | says whether search works here and which command fixes it | no |
| `install` | adds what is missing: server in `.mcp.json`, approval and permissions in `.claude/settings.json`, rule, `.sembleignore`, semble tools in project agents; then runs one real search | yes |
| `upgrade` | repairs the server entry, updates files nobody edited, removes parts of older versions; adds nothing you removed | yes |
| `enable`, `disable` | turns the project's server and the rule on or off, files stay; a server in your profile (installs up to 6.16.1) runs on until you turn it off in `/mcp` | yes |
| `uninstall` | removes everything above and this project's index; the uv package cache stays | yes, destructive |

## Coming from 6.16.1 or older

Run `/brewcode:semble-setup upgrade` once per project and commit. It removes the three hooks, `.claude/semble/` and, unless you edited it, the CLAUDE.md block. brewcode itself tells you when search is off.

| Gone | Instead |
|---|---|
| `resume` | not needed: `install` checks the server at once |
| `reindex` | semble refreshes its index itself; if one is ever damaged, run `uninstall`, then `install` |
| `optimize` | add your own lines to `.sembleignore` |
| `purge` | `uninstall`; semble itself: `uv cache clean semble` |
| `--force` | to take the new rule over your edited one, delete the file and run `install` |
| `status --section telemetry` | semble counts searches itself, `status` shows the number |

## Documentation

Full docs: [semble-setup](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/)

## License

MIT, see `LICENSE`.
