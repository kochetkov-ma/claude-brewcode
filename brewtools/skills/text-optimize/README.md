# Text optimize

Makes instructions and documents cheaper to load without losing a fact. It works on copies, checks every removed line, and replaces your file only then. The originals stay in `.text-optimize/`, which Git ignores.

```text
/brewtools:text-optimize CLAUDE.md
/brewtools:text-optimize standard README.md docs/guide.md
```

| Mode | For |
|---|---|
| `standard` | README, documentation: people read it |
| `deep` | `CLAUDE.md`, rules, agents, skills, prompts: only models read it |

Without a mode it looks at who reads each file. `max` also takes small files and small cuts; `auto` asks nothing. `--to-en` also translates Russian instructions to English. Well-kept files give little: small files and files it has already processed are left alone before any subagent starts.

What goes, what stays, measured savings: [text-optimize](https://doc-claude.brewcode.app/brewtools/skills/text-optimize/). Installation: [brewtools](../../README.md).
