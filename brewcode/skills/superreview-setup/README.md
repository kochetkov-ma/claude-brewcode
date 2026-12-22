# Superreview setup

Reads your project and writes a review skill into it. After that `/superreview` reviews your changes with your own agents, rules and build commands, also without this plugin.

```text
/brewcode:superreview-setup install, weight reuse highest
/superreview src/billing                       # quick: build checks and "is this what was asked?"
/superreview deep review of src/billing        # also your experts, scope check, validated findings
```

| Mode | What it does |
|---|---|
| `status` | shows whether the review is installed, enabled and complete |
| `install` | asks once what the project does not tell, then writes `.claude/skills/superreview/` and `.claude/agents/intent-guard.md` |
| `upgrade` | merges new templates into your files and keeps your edits |
| `enable`, `disable` | shows or hides `/superreview` |
| `uninstall`, `purge` | deletes the review folder; `purge` also deletes its reports |

Commit the folder with `slots.txt` and `.baseline` before the first review: `upgrade` needs both to keep your edits.

Full text: [superreview-setup](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/), [/superreview](https://doc-claude.brewcode.app/brewcode/skills/review/). Installation: [brewcode](../../README.md).
