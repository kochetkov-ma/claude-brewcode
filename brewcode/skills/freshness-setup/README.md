# freshness-setup

Keeps the files Claude reads true: agents, skills, rules, `CLAUDE.md` in every folder, convention documents and the documents they link to. Each gets a date and a period in its frontmatter. When a long task ends and files are overdue, Claude compares them with the code, corrects what is wrong and sets the date.

Everything by itself, no question:

```text
/brewcode:freshness-setup auto
```

| Mode | What it does |
|---|---|
| `install` (default) | gives the fields to files that lack them; asks once how and where. Run it again when the project has grown |
| `status` | which files take part, which do not and why |
| `upgrade` | renews our text in `.claude/freshness.md`; your tables stay |
| `enable`, `disable` | switches the check on or off |
| `uninstall` | removes the instruction and the rule line; the fields stay and do nothing |

Say what you want in your own words: "rules only ask me", "leave docs/contracts/ alone for good", "check the agents every 7 days", "for all my projects".

- **Cost:** about 0.15 US dollars per file with Sonnet, at API prices, at most 20 files after one task. The frontmatter itself never reaches the model.
- **When:** only in auto mode and bypassPermissions, in a Git repository, never in `claude -p`. Corrections are committed only if Claude committed its own work in that task.
- **Your limits** stand in `.claude/freshness.md`: the days per kind of file, and under Never the files that no check may touch.
- **Left out:** files that another setup renews, generated files, files of a plugin, `README.md`, published pages, changelogs, records with a date in their name.

Full text: [freshness-setup](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/). Installation: [brewcode](../../README.md).
