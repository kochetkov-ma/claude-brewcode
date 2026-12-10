# 06 -- Step 4c: multi-agent doc sweep

[DICT: DOCS=migration inventory from Step 1, FEAT=TARGET/.claude/features, EXCL=source-path exclusions]

Goal: consolidate every Step 1 backlog/feature/task doc (`DOCS`) into the new board: dedup, skip cruft, route ready/done items to `todo/`/`closed/`, format `backlog/`, then fill the 4b `board.md` skeleton.

> Sweep subagents write ONLY under `TARGET/.claude/features/**` and must NOT edit any EXCLUSIONS dir; reading source docs is fine.

## Spawn (parallel -- one message, multiple Agent calls)

Partition `DOCS` across N `general-purpose` subagents (they Read source docs and Write under `.claude/features/`), each with a slice, a one-letter slice tag (`A`, `B`, `C` ...) and the same contract. One agent = ONE doc slice — ~<=5 docs, ~<=10 steps; a bigger inventory gets more slices, all fanned out in the SAME message.

```
Agent(subagent_type="general-purpose", prompt="
GOAL: deploying a file-based Kanban into TARGET=<abs path>; the board skeleton exists and this pass fills it
  from the repo's pre-existing task/backlog docs. Skip it and the board ships empty while the repo keeps two
  sources of truth.
ROLE: you own the slice of legacy docs listed below. Do NOT create tasks no document supports, do NOT author
  board.md (the orchestrator does that after merging all slices), do NOT delete the legacy source docs.
SCOPE: in — read your slice; WRITE only under TARGET/.claude/features/**.
  Out — NEVER edit these source dirs: <EXCLUSIONS>; TARGET/CLAUDE.md; .claude/agents; .claude/skills.
  Your slice of legacy docs: <subset of DOCS with paths>. Your slice tag: <SLICE>.
  Write ONLY files you create yourself -- never edit a file a sibling slice may own.
CONTEXT: Step 1 already confirmed with the user — id domains allowed: <DOMAINS>; language: <LANG>; closing
  marker style: <CLOSE_MARKER_SHORT>; exclusions above. Step 4a-b already wrote the rule, the empty board
  skeleton and TASK_TEMPLATE.md. Procedure + format: read TARGET/.claude/features/TRACKER.md and
  TARGET/.claude/rules/tasks.md FIRST and follow them exactly — do not reinvent either. Sibling agents sweep
  the OTHER doc slices into the same tree right now, so touch only your slice.
CONSUMER: the orchestrator lists the status folders, reads each file's frontmatter and authors the real
  board.md from what is on disk (your manifest is cross-checked against disk, not trusted); the installed
  task-tracker agent reads the same files from then on. An id or status folder that deviates from
  TASK_TEMPLATE.md makes the task invisible to both.
DONE: return ONLY a manifest: a table of every file you created (path | id | status-folder | one-line title)
  + a count of items skipped as noise + a DUPLICATES list (source doc | the id it duplicates | the note to add),
  which you REPORT and never apply yourself. A no-op slice must say so explicitly.

Procedure — for each legacy item:
1. Classify: open/ready task | in-progress | done/shipped | duplicate | noise/obsolete.
2. open + scoped       -> create TARGET/.claude/features/todo/<ID>.md from TASK_TEMPLATE.md (too thin for a task file -> backlog, step 5).
3. clearly in-progress -> create under progress/<ID>.md (progress REQUIRES a file).
4. done/shipped        -> create under closed/<ID>.md, record the closing marker in ## Notes.
5. raw/unclear idea    -> drop a TARGET/.claude/features/backlog/<slug>.md (ungated, no id yet).
6. duplicate           -> create nothing and edit nothing; report it in the DUPLICATES list (the orchestrator folds it).
7. noise/obsolete      -> skip (do NOT create anything).
Mint UPPER-KEBAB ids: <PREFIX>-<DOMAIN>-<SLUG>, domain from the allowed list, slug starting with your slice tag
(<PREFIX>-<DOMAIN>-<SLICE>-<rest>). The tag makes your id namespace disjoint from every sibling's -- no
cross-agent uniqueness check is possible mid-flight. Check uniqueness only against what 4a-b wrote, through Bash:
find TARGET/.claude/features -name '<ID>.md'
")
```

## Integrate -- author the real `board.md` (orchestrator, main session)

After all sweep subagents return their manifests:

1. List the true file set on disk, never from manifests: `find -L TARGET/.claude/features/todo TARGET/.claude/features/progress TARGET/.claude/features/closed TARGET/.claude/features/specs -maxdepth 1 -name '*.md'` (Bash; `Glob` is absent on some platforms, and an unmatched shell glob aborts under zsh).
2. Fold the DUPLICATES reported by every slice into the existing task's `## Notes` yourself (you are the only writer now). A duplicate across two slices means both files exist -- keep the earlier id, fold the other into its `## Notes`, delete the loser file.
3. Read each file's FM (`id`, `title`, `priority`, `owner`, `status`, `spec`) -- one `Explore` subagent if there are many files. `spec` is absent in off-mode; its cell is then the literal `--`.
4. Rewrite `TARGET/.claude/features/board.md` (Edit/Write) from the 4b skeleton:
   - Counts: real `backlog | todo | progress | closed | specs`.
   - Progress / Todo tables: one row per file (`id | title | prio | owner | file`, + a 6th `spec` cell when `SPEC_MODE=on`, holding the file's `spec:` FM value or `--` when absent).
   - Closed (recent) table: one row per file (`id | title | closed in | file`) -- 4 cells in BOTH modes, !=a `spec` cell.
   - Current focus: top 1-3 P1 items in progress/todo.
   - Backlog count: number of ungroomed `backlog/*.md` (minus `README.md`).
5. Sanity: every file under a status folder appears as a board row; folder == its FM `status`.

## Legacy-source disposition

Do NOT delete or rewrite the original legacy docs (e.g. a root `TODO.md`): that risks touching EXCLUSIONS or losing history. In the P5 report LIST the migrated legacy docs and recommend the user remove/redirect them (or hand that cleanup to `task-tracker` later). `tasks.md` rule 9 forbids a root `TODO.md` from now on.

## Output contract handed to P5

- A populated `board.md` with real counts + tables.
- Files under `todo/ progress/ closed/ backlog/` reflecting the migration.
- A migration summary: N migrated (by status), N folded duplicates, N skipped as noise, list of legacy source docs to retire.
