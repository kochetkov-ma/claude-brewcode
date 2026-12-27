---
name: convention-setup
description: "Writes three short documents on how code is written in this project (what to copy, tests, where things live), checks every file reference in them and makes sessions read them before coding."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge] [auto] [fast|max]"
allowed-tools: [Read, Bash, Agent, AskUserQuestion]
model: opus
license: MIT
---

<!-- brewcode-meta: version=8.5.1 content_version=8.1.0 generated_by=brewcode:convention-setup -->

# Project conventions

`.claude/convention/` gets `reference-patterns.md` (what to copy), `testing-conventions.md` (tests) and `project-architecture.md` (where things live). They hold only what a model would get wrong without them, as short tables that point to `path::symbol`. A script picks the files worth reading, 1-3 workers read them and write, the script checks every reference, one verifier checks every row.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status` if installed, else `install`. The rest is input: take targets and options from it.
At most one `AskUserQuestion` call before work, only if the answer changes what is written. Never guess a destructive mode: ask.
`auto`, or the same by meaning ("ask nothing"), or no `AskUserQuestion` tool -> no question at all: take the answer you would
recommend, finish the work, end the report with `Decided for you:` and `Open:`. A destructive mode still needs the user's yes, and `auto` is none: without it delete nothing.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <folders, documents>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | says which documents exist and what loads them | no |
| `install` | reads the code, writes the documents, offers rules, makes sessions load the documents | yes |
| `upgrade` | renews the version stamps and the loading rule, finds dead references and repairs them; reads new code only if the prompt asks for it | yes |
| `enable`, `disable` | restores or parks the loading rule | yes |
| `uninstall` | removes the loading rule; documents and accepted rules stay | yes |
| `purge` | also deletes the three documents | yes, destructive |

Size, by meaning too: `fast` = one worker for all three documents with the files of the first `WORKER` line, plus the first five of the line with `testing-conventions` if that is another one, `model: "sonnet"`, and no step 5; the report says that nobody checked the rows. `max` = the verifier with `model: "opus"`. No word = standard.

"Only src/billing" limits `install` to that folder; "no rules" skips step 6.

Every mode is one script, run in the project root:

```bash
cd "${CLAUDE_PROJECT_DIR}" && bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" status
```

`status`, `enable`, `disable` and `uninstall`: run that mode, report what it prints, stop. Accepted rules and lines in CLAUDE.md that name the documents stay active after them; say so. `ABOVE=`: installed in a folder above, which Claude Code already uses here -> say so and ask before a second install; never install by default. `purge`: the same, after one question which says that the three documents go, with every row the user edited; no question if the prompt itself says that they are to be deleted. If the script refuses, report its message and change nothing by hand.

Write and Edit under `.claude/` ask the user in most permission modes and are refused in `dontAsk` and in `-p` outside auto mode. Every write there goes through this script: `build`, `row`, `add`, `put`.

## install

1. **State.** Run `status`. `UNFINISHED`: an earlier run stopped. `newest part` under 10 min old: another session may still be at work -> say so and stop, unless the user says that none is. Fewer than 3 documents: step 2 with `facts --restart`. Else its `VERIFY` lines are the rows nobody checked: go on at step 5; no such line: step 7. `DROPPED` there: say which code is still unread. Without `UNFINISHED`, with `owned_docs` 3 run `install` (it restores a missing loader), then follow `upgrade`, or its step 5 if the prompt names folders. "Start over" is `purge` with its question, then a new `install`. If only some of the three exist, go on and leave those out of `docs=` in step 3.
2. **Facts.** Run `facts`, with `--paths a,b` if the prompt names folders. `src=0`: no code in a language the script knows, or only in folders it leaves out at any depth (`vendor`, `third_party`, `target`, `build`, `dist`, `generated`); say so and stop. Any other message: report it and stop.
3. **Workers.** One message, one `Agent` per `WORKER` line. Give every `Agent` call `run_in_background: false`. Result says `Async agent launched successfully` -> **do not end the turn while an agent works**, whatever the result says: the next turn has neither this skill's `model` nor its tool approval, and the agents still at work lose it too. Repeat the foreground call `sleep 60; date; echo 'still out: <agents>'` until every agent has reported; the reports arrive between the calls. An agent silent for 30 minutes: `TaskStop`, then it counts as failed. Else the call waited: go on at once; the report stands in the result or, in auto mode, in the message of the agent that the result names.

   A message of the user in between ends both all the same, and the next steps may ask each time. Then say in the report that the rules `Bash(bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" *)` and `Read(/${CLAUDE_SKILL_DIR}/references/**)` in `permissions.allow` end that until the next plugin update, because they name the path of this version. Call the script only as printed here, without variable, loop or redirect, and put the `row` calls of one round into one Bash call.

```
Agent(subagent_type="general-purpose", model="opus", description="conventions: worker N", prompt="
GOAL: later sessions read this project's convention documents before they write code; you produce part N.
ROLE: you own part N of <docs>. Read-only for everything except your part file.
SCOPE: start from the files below, open neighbours when needed. Out: other workers' files, CLAUDE.md, rules.
  <the WORKER block of facts, verbatim>
CONTEXT: <K> workers run now, one per area; <"worker M writes the same documents", if so>. ENFORCED: <line>. Format and admission test:
  read ${CLAUDE_SKILL_DIR}/references/worker.md whole and follow it.
  Read with the Read tool, never with `cat`. Bash only as one plain command from the project root with literal paths, such as `rg -c 'words' FOLDER`: a variable, loop, script or `git -C` waits for an approval that nobody gives.
CONSUMER: `convention.sh build` joins the parts and rejects rows without a real path; a verifier then opens every cited line.
DONE: part written with `bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" put '.claude/convention/.parts/<doc>.N.md' <<'EOF'`, from the project root.
  Return at most 20 lines: rows per document, what you left out and why, ALWAYS candidates.
agent-router: skip")
```

4. **Build.** A worker that failed, or wrote no part without reporting zero rows, is spawned once more. Fails again: no `build`, report which files nobody read, stop. Then run `build`, followed by the names of the documents that no worker was asked for or for which all of them reported zero rows, as in `build testing-conventions`. `no part`, or `KEPT` for a document whose worker reported rows: its part is lost, the same. Only the lines that `VERIFY` names are of this run; all others stay, and what a check says about them goes into the report. In these lines correct or delete each row that `build` names, bottom line first, then run `cite` until it names none of them. `BIG`: delete the weakest of them until `cite` prints no such line. One line in the heredoc replaces the row, an empty heredoc deletes it:

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" row reference-patterns 14 <<'ROW'
| New endpoint | `src/api/orders.ts::createOrder` | validate before the transaction |
ROW
bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" row reference-patterns 11 <<'ROW'
ROW
```

5. **Verify.** Spawn one verifier and wait for it as in step 3. Delete or correct exactly the rows it names in the lines of `VERIFY`, then run `cite` again.

```
Agent(subagent_type="general-purpose", model="sonnet", description="verify conventions", prompt="
GOAL: reject false or useless rows before anyone relies on them; you did not write them. ROLE: read-only.
SCOPE: in .claude/convention/ <the `VERIFY` lines of `build`, else of `status`>, no other rows, and their lines in CITED: the `OK` lines of
  `bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" cite`, run in the project root. CONTEXT: they passed the path check only.
  <the line `Read with ...` of step 3>
For each row open the cited line and check: the file does what the row says; a stated count holds (`rg -c`);
  CLAUDE.md and the rules in your context do not already say it.
CONSUMER: main deletes or corrects exactly the rows you name.
DONE: `<doc>:<n> | false | unsupported | already stated | correct text`, or `all rows hold`.
agent-router: skip")
```

6. **Rules.** Only if a worker returned ALWAYS candidates. Drop one whose literal is already there, all in one call: `rg -uu -n -F -e '<literal>' -e '<literal>' CLAUDE.md .claude/rules`. Offer at most 8 in one `AskUserQuestion` call, multiSelect, up to 4 per question, last in the reply; `auto` or nobody to ask: list them under `Open:` and write none, these files are the owner's. Accepted rows go into the rule file that fits, else into `.claude/rules/avoid.md`. Read its end first and keep its columns and numbering:

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" add .claude/rules/avoid.md <<'ROWS'
| 12 | <avoid> | <instead> | <why> |
ROWS
```

   `put` instead of `add` writes the whole file: a new one with title and table head, or one whose table does not end the file. Then delete each document row that an accepted rule repeats.
7. **Load and report.** Run `install`. It writes `.claude/rules/convention.md` unless CLAUDE.md names `.claude/convention/` and all three documents. Report rows per document, rows rejected and why, rules added, what loads the documents (`loader`). New sessions read them; commit the files. `IGNORED by git`: the user runs the `git add` it names, plus the rule files of step 6, else only this machine has them.

## upgrade

1. Run `status`. `UNFINISHED`: follow `install`, then go on here. A document missing or hand-written, or `loader` `none`: offer `install`. Else run `cite`.
2. `cite` sees a symbol only as `path::symbol`: look up names that stand alone in another cell with one `rg` call. Nothing dead or renamed: go on at step 4.
3. For each such row find the new place with `rg`. A name pattern, an abbreviation or a generated file is not dead: leave that row. Change every other row with `row`, bottom line first, and report old -> new; delete a row only if its code is gone.
4. Run `upgrade`. It renews the version stamps and the text of a loading rule that nobody edited, and comes after the repair: a run killed before it still reads `stale`. `KEPT`: the user edited the rule; name the place of our text, change nothing. Pass a `LOADER duplicate` line on. No wish to read code again: report and stop.
5. "Read the code again": run `facts --since <the SINCE date>`; it may name files that an earlier run already read. Folders named in the prompt: `facts --paths` without `--since`. No `WORKER` line: nothing changed, stop. Else do steps 3-7 of `install` and put `UPDATE run.` at the start of GOAL. `build` adds new rows under `## Added <date>`.
