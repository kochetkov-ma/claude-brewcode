# Move old task documents onto the board

For a fresh install, after `--apply`, when the user agreed. Read sections 3 to 6 of the new `.claude/features/TRACKER.md` first. Write only below `.claude/features/`. Never edit or delete a source document.

## Inventory

`detect` finds candidates by name only. Open each one: it counts when it holds tasks, a backlog, a roadmap or a wish list. Also take documents of that kind that `CLAUDE.md` or a README links to; a document you miss never reaches the board. List the paths with their number of items. No items: stop, the board stays empty. Never invent a task that no document supports.

## Mapping

| Item | Goes to |
|---|---|
| done, shipped | `closed/<ID>.md`, outcome and closing marker in `## Notes` |
| in work now | `progress/<ID>.md` |
| planned, enough for Context and Acceptance | `todo/<ID>.md` |
| unclear, thin or only an idea | `backlog/<slug>.md`, no id |
| the same task again | no file; fold it into the `## Notes` of the first one |
| noise, out of date | nothing; count it |

- Every task file is a copy of `TASK_TEMPLATE.md` with an id by TRACKER 5. Methodology stays empty until work starts or resumes.
- `created` and `updated` are the dates in the document, else its last commit (`git log -1 --format=%cs -- <path>`): retention sorts closed tasks by `updated`.
- More done items than `keepClosed` in `.kit.json`: move only the newest ones, because retention would delete the others again. They stay in the old document; count them in `closed` on the board.
- Quotes keep their language.

## More than five documents

Spawn `general-purpose` agents (`model: "sonnet"`) in one message, about five documents each. Every brief carries: the target path and its goal, the agent's documents, the order to read TRACKER 3 to 6 and the mapping above, a letter that starts each SLUG so that ids of two agents never collide, "create files only, never edit `board.md`, a source document or another agent's file", and the return format: a table `path | id | folder | title`, the duplicates found, the number of skipped items. Give every `Agent` call `run_in_background: false`: it waits in `-p` and the SDK and is ignored elsewhere, where you end the turn after the spawn; the reports arrive as notifications, and from the first one on your commands may ask.

## Board

1. Recount from disk, not from the reports: `find <target>/.claude/features -name '*.md'`.
2. A task that exists twice: keep the first id, fold the other file into its `## Notes`, delete the other file.
3. Fill `board.md`: one row per file in `progress/` and `todo/`, the latest 10 closed ones, the counts, and as focus at most three P1 tasks.
4. Check: every task file has a row, and its folder equals its `status:`.

Report the number of tasks per folder, folded duplicates, skipped items, and the source documents that the user can now remove or replace with a link.
