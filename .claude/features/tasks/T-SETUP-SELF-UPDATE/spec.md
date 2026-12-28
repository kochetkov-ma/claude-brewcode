---
task: T-SETUP-SELF-UPDATE
created: 2026-12-28
---

# Spec T-SETUP-SELF-UPDATE

Final design, released for implementation by the owner on 2026-12-28. The full text of the instruction stands beside it in `freshness.md`.

## Approach
Files that Claude reads keep themselves true. A file takes part when its frontmatter has `update_every`. At the end of a long working turn a `Stop` hook of the brewcode plugin finds the overdue files, tells the user in one line, and the model goes on with the turn: fresh agents, one for up to five files, compare them with the code, correct, remove duplicates, set the date; corrected files are compressed. No question, no proposal. All instructions stand in one file, `freshness.md`; `/brewcode:freshness-setup` writes it, the fields and one rule line. Main risk: a careless check that sets the date.

## Findings
Pilots with facts broken on purpose in clones of a real project; Haiku, Sonnet, some Opus.

- F1 The frontmatter of `CLAUDE.md`, `AGENTS.md`, rules, skills, agents and output styles never reaches the model: fields cost no context. In `.claude/loop.md` and `REVIEW.md` it does, two short lines, without harm (3 of 3, 4 of 4 runs). Codex loads skills that have them.
- F2 End of turn, one agent per file: 27 of 27 files corrected and dated, own commit in 9 of 9 runs. One agent for four files with the instruction file: 28 of 28, prohibitions and protected sections untouched in 7 of 7, 100 s and 0.50 USD with Sonnet.
- F3 A loose text ("compare the facts") gave 2 of 8 corrections and 6 of 8 dates; the strict one ("every name, number, path and command, one by one") made the difference.
- F4 An own protocol was obeyed in 17 of 18 runs, whatever its length.
- F5 A note at the start of a session was mentioned or offered to the user in 12 of 12 limited tasks: the mistake of docsync. At the end of the turn it is not needed.
- F6 In the terminal `decision: "block"` reads "Stop hook reported a problem"; `additionalContext` continues the turn too and reads "Stop hook says:". Both show the whole text, so it has to be short.
- F7 770 interactive turns: 252 with 20 or more tool calls, 13 of these mere talk. 83 working turns started agents and stayed below 20.
- F8 In 27 projects 24-50 % of rules and convention documents were rewritten or named something gone after 7 to 14 days, `CLAUDE.md` 14-21 %, agents 20-33 %. With the brake below: 0.4 runs a week in a small project, 1.4 in a medium one, 4 in the largest; 3 to 69 USD a month as an upper bound. Measured with 14 days for agents and `CLAUDE.md`; the 10 days chosen later add a little.
- F9 `git grep --untracked` skips files that an ignore file names, even tracked ones; walking all of `.claude/` takes minutes where worktrees live. Plain `git grep` plus known folders, and the transcript read backwards: 0.10-0.18 s, with 217 MB of transcript too.
- F10 A compaction summary looks like a typed prompt in the transcript.

## Decisions
- D1 One date for all, `last_updated`, shared with `/memory-sync`: day on which the whole file was last compared, also when nothing was wrong.
- D2 The field is the only switch per file, `freshness.md` the only one per project: without it, or with `freshness.md.disabled`, the hook is silent.
- D3 The hook lives in the plugin: no wiring, updated with the plugin.
- D4 Every file at most once per session, one hand-over per typed prompt, read from the transcript, no state file.
- D5 Modes are a field of the file; the default stands nowhere. Rejected: a mode per project.
- D6 Checks run in fresh agents, at most 5 files each, files that refer to each other together: the context after a long turn is large and expensive, and one reader of related files sees contradictions and duplicates between them.
- D7 Files that a setup copies or merges take no part; `setup-status apply` renews them. Shipped plugin files neither; the agents of this repository that own them name an outside source in their protocol.
- D8 Part of `setup-status apply`; way out `.claude/setup-skip.txt`.

## Design
### Fields
`last_updated`, `update_every`, `update_mode`, `update_compress`, `update_protocol`: `freshness.md` defines them, nothing else does. Days: 7 for rules and convention documents, which go stale fastest, 10 for agents and for `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `AGENTS.override.md`, `REVIEW.md`, 14 for all others (ruling of the owner); 5 to 14 is the useful range, the user may say otherwise. A kind counts wherever it stands: nested `CLAUDE.md` and `AGENTS.md`, `.claude/CLAUDE.md`, `.codex/` and `.agents/` (rules, skills) like their counterparts in `.claude/`. A file pulled in with `@path` is a linked document.

### Hook on `Stop`, `brewcode/hooks/`
Root: Git top of the `cwd` of the input if it is a checkout of the same repository as `CLAUDE_PROJECT_DIR` (a worktree entered later), else Git top of `CLAUDE_PROJECT_DIR`. A session started in a subfolder finds the instruction of the root, but takes only files below its own folder. The instruction: `<root>/.claude/freshness.md`, else `freshness.md` beside the resolved target of the profile's `CLAUDE.md` (profiles link it).

1. A shell file ends without Node: neither instruction exists, or `<root>/.claude/freshness.md.disabled` does. It leaves standard input unread for `run-node.sh` and ends with 0 on every error. Timeout 15. `freshness.mjs` also checks the main checkout for `.disabled`.
2. Silent: subagent, a mode other than auto and bypassPermissions, `claude -p` (`CLAUDE_CODE_ENTRYPOINT` starts with `sdk`), no Git, a running background agent, workflow or teammate (a shell or monitor does not count), `?` or its full-width form in the last 300 characters of the last answer.
3. Transcript backwards to the last typed prompt: a user record with `origin.kind` `human`, `plugin` or `auto-continuation`; everything else is passed (commands such as `/effort`, compaction summaries, notifications, agent messages). Our own note or our own line for the user found on the way: silent.
4. Long: 20 calls, one `Agent` call or commit counts as 7 (models put several steps into one Bash call: six real jobs with 3 to 4 commits ended at 11 to 19 calls), and an edit, a commit or an agent among them.
5. Overdue: tracked `*.md` with `update_every` (`git grep -z`, names in any script), plus, read directly because an ignore file may hide them: root `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `AGENTS.override.md`, `REVIEW.md`, `.claude/CLAUDE.md`, `.claude/loop.md`, and `agents skills commands rules convention teams output-styles` below `.claude/`, `rules skills` below `.codex/` and `.agents/`. Untracked nested `CLAUDE.md` and `AGENTS.md` are not found. Tracked files with uncommitted changes wait; untracked files never wait, but take no part in a linked worktree, where the corrected copy would be lost. An unreadable date, or one later than tomorrow, counts as overdue, an unreadable period as 14 days; dated today: not due. Links, folders with their own `.git` and paths with control characters take no part.
6. Brake: nothing before one file that can be handed over now is 3 days overdue; then all that are due now or within 3 days, at most 20, most overdue first.
7. A file named in an earlier note of the session is left out, in every mode: a declined file, or one whose date could not be set, does not come back after every turn. `notify`, and a skill that only the user may start (`disable-model-invocation: true`), only give a line for the user. The whole transcript is searched only if a file is due.

Handed over:
```
Freshness sync, set up by the user. Follow the section Sync of <path>/freshness.md now. Files below <root>:
auto: CLAUDE.md, .claude/rules/a.md, docs/api.md (standard)
ask: .claude/agents/b.md
skill memory-sync: AGENTS.md
```
`(standard)` and `(none)` stand behind a file in every one of these lines.
For the user:
```
🟢 Main task finished. 🔵 Freshness sync: a.md, b.md
🔵 Freshness: due, not touched: c.md
🔵 Freshness: due, run /<skill> for d.md
```
Any error: silent, rc 0.

### Rule line
In the project `CLAUDE.md` (without one `AGENTS.md`), `CLAUDE.local.md` or the global `CLAUDE.md`; the global one says "the project's `.claude/freshness.md`, else `<global path>`":
```
Before you create or edit an agent, skill, rule, another instruction file or a file with `update_every`, read `.claude/freshness.md` once per session and follow it.
```

### Setup `/brewcode:freshness-setup`
`status install upgrade enable disable uninstall`. Script: lists candidates with folder, state and reason if left out; writes; prints the report rows.

- **Normal run:** one `AskUserQuestion` call with two questions. How: `Recommended split` (only with a usable `/memory-sync`, that is one whose installed files date by the new rule, else the setup says to upgrade it first: it takes the files its list shows as `edit`, Claude the rest), `All automatic`, `Ask me first`, `Only tell me`; single files under Other. Where, first install only: this project for the team, this project only for me, all my projects.
- **`auto`:** every file that reaches the context, also lazily: instruction files, documents they link to in the root and in `docs/`, `doc/`, `documentation/` folders, and the other documents of these folders, unless these are more than 100 (then only the linked ones, and the report says so). Linked documents elsewhere are listed as left out; the user can name them. Mode auto, this project, also where `/memory-sync` exists.
- **Second run:** existing fields stay; it takes new files. Without new files a normal run asks for the mode, `Keep it as it is` first; `auto` reports and ends. A `skill:` that is gone stands in the report. With a live global install a plain run only adds fields.
- **Writes:** just before each write the file is read again; changed meanwhile: left alone and reported. `--days` takes 5 to 14; other values only by hand.
- **Left out:** kits (`generated_by` of a setup in the first 40 lines, except agents of teams-setup and the three convention documents), links, tests and fixtures, skill files other than `SKILL.md` and `references/`, the rows under Never, skills of `skills-lock.json`, files marked as generated, whose SHA-256 stands in another tracked file or which a workflow or a JSON manifest names, and files whose Git history lost the field. Candidates are tracked files plus the known folders, so ignored folders and worktrees never appear.
- **Dates:** an existing `last_updated` stays, else last commit, else file date. A protocol only where the file needs one. Convention documents without `code_read` get it from their old `last_updated` first.
- **Global:** the instruction beside the real global `CLAUDE.md`; a project's own one wins. Global files get no fields.
- **`disable`** renames the instruction, or writes an empty `.disabled` where only the global one exists; `enable` renames it back or deletes the empty one. **`uninstall`** takes out line and instruction and writes `setup-skip.txt`, and leaves an empty `.disabled` if a global instruction exists; the fields stay and do nothing. **`upgrade`** replaces the text we released, else `KEPT`; the two tables are the owner's.
- **Report:**
```
install (default): shop, this project, line in CLAUDE.md

| Folder | Files | Mode | Days |
|---|---|---|---|
| .claude/agents/ | all 8 files | auto | 10 |
| .claude/rules/ | 5 of 7: api.md, db.md, style.md, test.md, ui.md | skill:memory-sync | 7 |

Left out: .claude/rules/tasks.md, semble-first.md (belong to a setup, its upgrade renews them)
Overdue now: 4 files, first check after the next long task from tomorrow on
Open: commit these 13 files
```

### Changes elsewhere
| Part | Change |
|---|---|
| `/memory-sync` | `SKILL.md.template:30`: `named` only for a call of Claude without words; `verify.sh:601`: `mark` dates every `edit` file with `update_every` that was read whole; `verify.sh:520` and `writer.md:23` no longer force the date after a mere edit; `verify.sh:15,113` know `freshness.md`; a call with named files sets `part` like `only=`, so the records of all other files stay, and never restarts without them; its list also takes `AGENTS.override.md` and the rules and skills in `.codex/` and `.agents/` |
| `text-guard.sh:360` | protects the rule line like the one of `/memory-sync` |
| `convention.sh:341,627` | `build` dates only new documents; `SINCE` reads its own key `code_read`, which `build` writes; missing: `last_updated` |
| `teams-setup`, `agent-creator`, `skill-creator` | one sentence that points to the project's `freshness.md`, else the shipped one |
| `validate-skill.sh:234`, both frontmatter pages, `agent-audit.md:53` | know the new keys |
| `hooks.json` and its pin in `brewmod-launchers.test.mjs`, `ROSTER`, `ORDER` (after memory-sync, before agent-deadline), `EMITTED_SETS`, `hooks-io-contract.md:26` | new entries |

## Steps
1. Hook with tests. S3
2. Setup with script, instruction, tests. S1, S2
3. Changes elsewhere, each with its suite. S1, S2
4. Documentation, release notes. S4
5. One review of the whole; terminal run with `ask`, a real `/memory-sync`, `text-optimize`. S3
6. Release, all profiles, all projects.

## Not doing
Agent memory and `claude-security-guidance.md` (no project has them), registry, state file, timers, a CI check, more modes, checks of public pages.
