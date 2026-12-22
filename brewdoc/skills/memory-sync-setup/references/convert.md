# Convert an install of the old form

`.claude/skills/memory-sync/SKILL.md` holds our text and the project's own knowledge in one body. Now our text is the same everywhere and the knowledge stands in `references/project.md`.

`status` prints `OLD=clean`: the body is in Git and unchanged, go on. `OLD=dirty` or `OLD=ignored`: replacing it loses text for good. By hand ask once, "leave it" recommended; only after the user's yes write `emit old replace` in step 2. Without a question or without a yes: `generate.sh update keep`, name it under `Open:`, stop here.

1. Read the old body to the end.
2. Write `project.md` in the form that `SKILL.md` shows, with `emit old` instead of `emit`:
   - **Files.** Only where the old lists differ from `generate.sh scan`: an owner, a file that must not be edited, one taken in or left out for a reason. Documentation in its batches: `Documentation: included`; documentation it only excluded needs no row, `context only` covers it. The private memory folder in a batch: a row `kind=memory`, treatment `edit`.
   - **Facts.** Every row of its table of facts and every other command that proves a claim of this project. Correct nothing: the next sync does.
   - **House rules.** Invariants, seats, commands after an edit, hooks, exceptions, precedents, limits of single files, each with its reason. Shorten words, lose no path, number, name, condition or prohibition.
   - Not taken: how a sync works (phases, briefs, modes, checks, report), names of batches, counts, dates. In doubt whether a sentence is ours or the project's: take it.
3. `NOT-TAKEN` rows: names of the old body that stand nowhere now. What belongs to the project: `generate.sh more` with nothing but new rows, they land in the last table, House rules. The rest was ours.
4. `REPLACED` row: an edited `verify.sh` gave way to ours, report where its text is. `KEPT` rows: guides whose text is none of ours. They speak of phases and batches that are gone. Read each: what belongs to the project goes into House rules with `more`. Then, if Git holds the file unchanged, `generate.sh update <file>` takes ours; else leave it and name it under `Open:`.
5. Report: rows per table, what was left out, guides replaced or kept, and with `OLD=clean` `git show HEAD:./.claude/skills/memory-sync/SKILL.md` as the way to the old text.
