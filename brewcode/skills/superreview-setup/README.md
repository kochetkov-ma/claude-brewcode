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
| `install` | asks once what the project does not tell, with `auto` nothing, then writes `.claude/skills/superreview/` and `.claude/agents/intent-guard.md` |
| `upgrade` | merges new templates into your files and keeps your edits; a review from 6.16.1 or older is replaced and your rules carried over, with `auto` only if Git holds the old text |
| `enable`, `disable` | shows or hides `/superreview` |
| `uninstall`, `purge` | deletes the review folder; `purge` also deletes its reports |

Commit the folder and `.claude/agents/intent-guard.md` before the first review: `upgrade` needs `slots.txt` and `.baseline` in that folder to keep your edits.

Full text: [superreview-setup](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/), [/superreview](https://doc-claude.brewcode.app/brewcode/skills/review/). Installation: [brewcode](../../README.md).
