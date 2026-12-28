# freshness-setup

Keeps the files Claude reads true: agents, skills, rules, `CLAUDE.md` in every folder, convention documents and the documents they link to. Each gets a date and a period in its frontmatter. When a long task ends and files are overdue, Claude compares them with the code, corrects what is wrong and sets the date.

**It changes these files without asking, and each check costs tokens.** To be asked first or only told, say so: "ask me first", "only tell me".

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

- **Cost:** about 0.15 US dollars per file with Sonnet, at API prices, at most 20 files after one task. A month: 3 to 69 dollars as an [upper estimate](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/#what-it-costs), depending on the size of the project.
- **When:** only after a long task (20 tool calls or about three agents, with an edit, a commit or an agent among them), only in auto mode and bypassPermissions, in a Git repository, never in `claude -p`. A file with uncommitted changes waits, so commit what the setup wrote. Corrections are committed only if Claude committed its own work in that task.
- **Your limits** stand in `.claude/freshness.md`: the days per kind of file, for files that join later, and under Never the files that stay out. To take a file out, say so instead of adding the row by hand: a file that still has `update_every` is checked.
- **After a `git clone`** it runs only if `.claude/freshness.md` is in Git. Then it also runs for every colleague who has brewcode.
- **Left out:** files that another setup renews, generated files, files of a plugin, `README.md`, published pages, changelogs, records with a date in their name.

Full text: [freshness-setup](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/). Installation: [brewcode](../../README.md).
