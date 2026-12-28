# freshness-setup

Keeps the files Claude reads true: agents, skills, rules, `CLAUDE.md` in every folder, convention documents and the documentation in `docs/` folders. Each gets a date and a period in its frontmatter. When a long task ends and files are overdue, Claude compares them with the code, corrects what is wrong and sets the date.

**It changes these files without asking, and each check costs tokens.** To be asked first or only told, say so: "ask me first", "only tell me".

Everything by itself, no question:

```text
/brewcode:freshness-setup auto
```

| Mode | What it does |
|---|---|
| `install` (default) | gives the fields to files that lack them; asks once how and where. Run it again when the project has grown; without new files it asks whether the mode stays |
| `status` | which files take part, which do not and why |
| `upgrade` | renews our text in `.claude/freshness.md`; your tables stay |
| `enable`, `disable` | switches the check on or off |
| `uninstall` | removes the instruction and the rule line; the fields stay and do nothing |

Say what you want in your own words: "rules only ask me", "leave docs/contracts/ alone for good", "check the agents every 14 days", "for all my projects".

- **Cost:** about 0.15 US dollars per file with Sonnet, at API prices, at most 20 files after one task. A month: 3 to 69 dollars as an [upper estimate](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/#what-it-costs), depending on the size of the project.
- **When:** only after a long task (20 tool calls, where an agent or a call that commits counts as 7; an edit, a commit or an agent has to be among them), only in auto mode and bypassPermissions, in a Git repository, never in `claude -p`. A file with uncommitted changes waits, so commit what the setup wrote. Corrections are committed only if Claude committed its own work in that task.
- **Your limits** stand in `.claude/freshness.md`: the days per kind of file, for files that join later, and under Never the files that stay out. To take a file out, say so; after a row added by hand the next check takes the fields out and leaves the text alone.
- **After a `git clone`** it runs only if `.claude/freshness.md` is in Git. Then it also runs for every colleague who has brewcode.
- **Documentation:** the root (linked files only) and `docs/`, `doc/`, `documentation/` folders; more than 100 documents that nothing links to stay out. Name a file or a folder to add it.
- **Left out:** files that another setup renews, generated files, files whose checksum stands elsewhere, plugins and skills that the project ships, `README` and the like, published pages and posts, changelogs, records with a date in their name, documents with a frontmatter of another tool.
- **Before you commit,** run your project's own checks of its instruction files: each file grows by up to five lines, `CLAUDE.md` by the rule line too, and a size limit may be exceeded.

Full text: [freshness-setup](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/). Installation: [brewcode](../../README.md).
