---
{{STAMP}}
---

# TRACKER -- {{REPO_NAME}} task board procedure

The one home of the board rules: the rule, the agent and the skills point here and add nothing. `board.md` = the LIST and status; a task file = that task's DETAIL. {{LANG}} only.

## 1. What this is
A file-based Kanban in `.claude/features/`, versioned with the repo, no external tool. Never create a root `TODO.md`.

## 2. Layout
| Path | Holds |
|---|---|
| `board.md` | counts, current focus, one row per accepted task |
| `PROGRESS.md` | what THIS session did: five fields, overwritten in place, never a log; missing -> recreate it from `board.md` |
| `METHODOLOGY.md` | review and check method per domain |
| `TASK_TEMPLATE.md` | copy for a new task |
| `backlog/` | ungated inbox (`README.md` stays) |
| `todo/` `progress/` `closed/` | folder name == `status:` |
| `specs/` | text documents of a task, every name starts with its id. Screenshots, video and generated output go to `.claude/reports/` |
| `prune.mjs`, `.kit.json` | retention script and kit record, written by the setup; `keepClosed` in `.kit.json` is yours to change |

## 3. Lifecycle
Every transition changes the task file, `board.md` (row, counts, focus) and `PROGRESS.md` in ONE change.

| Transition | Do |
|---|---|
| backlog -> todo | accept: mint the id (5), copy `TASK_TEMPLATE.md` to `todo/<ID>.md`, fill Context and Acceptance<!-- if spec -->, decide `spec:` (10)<!-- end -->, add the linked row, delete the backlog file |
| backlog -> merge or trash | fold into the target's `## Notes`, or just delete; log nothing |
| todo -> progress | fill `## Methodology` (11), <!-- if spec -->check `spec:` again (10), <!-- end -->move the file, set `status`, `owner`, `updated` |
| progress -> closed | <!-- if spec -->gate G2 (10); <!-- end -->move the file, set `status`, `updated`; outcome in one line + {{CLOSE_MARKER}} (none: `superseded`, `cancelled` or the reason) in `## Notes`; stop the timer that `## Methodology` names; retention (6) |
| progress -> todo | move back, `status: todo`, note why it is parked; stop the timer that `## Methodology` names |

A close is done only when `.claude/features/**` is committed; the main session commits.

## 4. Task file
Required frontmatter: `id, title, status, priority, owner, created, updated`<!-- if spec -->, `spec`<!-- end -->. `priority`: P1 now, P2 soon, P3 nice to have. `owner` is empty in `todo/`. Sections: Context, <!-- if spec -->Scope, <!-- end -->Acceptance, Methodology, Notes. Every `todo/` and `progress/` task has a file; a queued card stays short (Context + Acceptance), Methodology is filled at the start of work.

Older boards: 5-column tables, a 3-column `## Scope`, rows with `--` in `file` and tasks without some sections are valid. Bring a record up to date when you next move it, not before.

## 5. Ids
`<PREFIX>-<DOMAIN>-<SLUG>`, UPPER-KEBAB, never changed: file stem == board key. Prefix: `T` feature, `BUG` defect, `M` maintenance, `EPIC` umbrella. Domain: {{DOMAINS}}. Example: `T-{{FIRST_DOMAIN}}-SLUG`. Check that the id is free: `grep -rn '<ID>' .claude/features --include='*.md' -l`.

## 6. Board and retention
Progress and Todo: `id | title | prio | owner | file<!-- if spec --> | spec<!-- end -->`. Closed (recent): `id | title | closed in | file`, latest 10. <!-- if spec -->The `spec` cell repeats the task's `spec:`. Feature specs: `task | spec | design`, one row per task that has a document, `--` for a missing one. <!-- end -->The `closed` count is a running total, never recounted from the folder. Backlog: count only.

Retention: `closed/` keeps the newest `keepClosed` tasks (`.kit.json`; `all` = keep everything). After a close run `node .claude/features/prune.mjs`; `--apply` deletes the older records it lists, together with their specs. It keeps every file that is untracked, changed since the last commit or named by its path in a document that Git does not ignore, and never touches open tasks. An id alone keeps a task only when an open task names it; in any other document write the path. A closed record that stays, for whatever reason, keeps its Markdown files in `specs/`. Drop the board rows it names and commit everything with the close. Files other than Markdown in `specs/` of closed tasks go only with `--assets`, when the user asks. Git is the archive: `git log --diff-filter=D --stat -- '.claude/features/closed/<ID>.md'`.

## 7. Grooming
At session start or above ~10 items: read each `backlog/*.md`, then promote, merge or trash it (3). A groomed item never stays in `backlog/`.

## 8. Session
Read `board.md` -> take the top-priority `todo` task -> `todo -> progress` before the work -> keep `## Notes` current -> close or park at the end; work left when the turn ends: timer (11). New work found on the way goes to `backlog/`. `PROGRESS.md` (`Updated`, `In flight`, `Moved since last update`, `Blocked`, `Next`) is refreshed before a turn that moved work ends; a plan that touches a task has that as its last step.

## 9. Who does it
One task: the main session, directly (`/task-board`). Several tasks, a groom pass, a repair or a migration: the `task-tracker` agent. Other agents write only the `## Notes` and the `specs/` files of their own task<!-- if spec -->, except the two documents of 10<!-- end -->.

<!-- if spec -->
## 10. Spec layer
Needed if ANY: more than one domain; more than ~5 files; a new dependency or integration; a schema, API or contract change; open questions; the user asked. Otherwise `spec: none`. The field is never blank: `none`, `pending` (owed), `design-only`, `full`.

| Document | Owns |
|---|---|
| task file | WHAT and WHY, `## Scope` rows `S1..Sn` |
| `specs/<ID>-spec.md` | decisions `D#`, questions `Q#`, scope coverage |
| `specs/<ID>-design.md` | architecture, contracts, failure modes, complexity budget, questions `AQ#`, scope coverage |

Ids are never renumbered; a dropped scope row becomes `out`. `## Scope` = `id | block | in/out | status`; `status` (`not-started`, `in-progress`, `done`; `--` for `out`) is written by whoever moves the task, read-only for the specs; it does not replace the Acceptance boxes. Coverage and status are independent. Only `/task-spec` writes the two documents; anyone else changes at most their `status:` line (G3).

| Gate | Rule |
|---|---|
| G1 coverage | each `in` id is `covered` in both coverage tables, else the spec stays `status: draft` |
| G2 close | no close while a `blocking: yes` question stands in either document: leave the file and its timer, name the question ids. Only a `SPEC WAIVER: <reason>` line in the task's `## Notes` lifts it |
| G3 sync | a changed `## Scope` (not a `status` cell) -> both documents `draft`, run `/task-spec <ID> refresh` |
| G4 no solo design | the design comes from one architect agent per touched domain, all in one message; fallback `Plan`; the agent used is named in `## Evidence` |
| G5 stale, report only | at close: spec still `draft`, or a `done` id not `covered` -> `SPEC STALE: <ID>` and `NEXT: run /task-spec <ID> refresh`. An `in` id not `done` is reported too, never blocks |

`/task-spec <ID> [full|design|refresh]`, or ask in words. An agent cannot run it: it ends its report with `NEXT: run /task-spec <ID> (spec required: <reason>)`. The main session runs that line, or ends its own report with it after an add or a start with `spec: pending`. A pending spec does not hold the move back.

<!-- end -->
## 11. Method and session timer
At `todo -> progress` fill the task's `## Methodology` from `METHODOLOGY.md`: evidence that proves the goal, reviews and check commands for this domain, work units with owner and dependency.

Timer: only for work that outlives the turn; it fires only between turns. A turn ends with work left on a task in `progress/` -> the main session starts one recurring session timer for that top-level task, hourly unless the user says otherwise or opts out; child units share the parent's. Work that starts and ends in one turn needs none, also when only the commit is missing: skip the steps and write nothing about a timer, neither in the task file nor in the report.
1. `CronList` first; match by task id + absolute repo path; reuse one, delete this task's duplicates, never touch others. A new cadence or prompt: delete the old timer first.
2. `CronCreate` `0 * * * *`, recurring, with the prompt below, tokens resolved. Write cadence, timezone and id into `## Methodology`; tell the user the cadence and how to stop it.
3. On close, park or cancel: `CronDelete`, then `CronList` to prove it is gone.
4. No timer tools, denied or full: say so and go on without a timer. A saved id proves nothing; a timer lives only while the session runs, and expires after 7 days, so a resumed task starts again at step 1.

> Anti-drift tick for <ID> in <ABS_ROOT>. Goal: <GOAL>. Read <TASK_PATH>, `board.md`, `PROGRESS.md` and the user's latest corrections. Compare the work with the goal and acceptance; correct drift within scope; take the next unblocked step. Update the task file, `board.md` and `PROGRESS.md`. If the task is closed or parked, stop this timer. Report in at most five lines: local time, what is done, what remains and the next action, blockers or a question, drift: none or what was corrected.

In plan mode write nothing and start no timer: put both into the plan.
