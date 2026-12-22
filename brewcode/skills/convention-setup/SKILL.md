---
name: convention-setup
description: "Writes three short documents on how code is written in this project (what to copy, tests, where things live), checks every file reference in them and makes sessions read them before coding."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge]"
allowed-tools: [Read, Bash, Agent, AskUserQuestion]
model: opus
license: MIT
---

<!-- brewcode-meta: version=6.16.1 content_version=6.5.0 generated_by=brewcode:convention-setup -->

# Project conventions

`.claude/convention/` gets `reference-patterns.md` (what to copy), `testing-conventions.md` (tests) and `project-architecture.md` (where things live). They hold only what a model would get wrong without them, as short tables that point to `path::symbol`. A script picks the files worth reading, 1-3 workers read them and write, the script checks every reference, one verifier checks every row.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status` if the prompt is empty and the documents exist, else `install`. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one `AskUserQuestion` call before work, only if the answer changes what is
written; nobody to ask (`-p`, subagent) -> take the non-destructive reading and report the open point.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <folders, documents>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | says which documents exist and what loads them | no |
| `install` | reads the code, writes the documents, offers rules, makes sessions load the documents | yes |
| `upgrade` | refreshes the version stamps, finds dead references and repairs them; reads new code only if the prompt asks for it | yes |
| `enable`, `disable` | restores or parks the loading rule | yes |
| `uninstall` | removes the loading rule; documents and accepted rules stay | yes |
| `purge` | also deletes the three documents | yes, destructive |

"Only src/billing" limits `install` to that folder; "no rules" skips step 6.

Every mode is one script, run in the project root:

```bash
cd "${CLAUDE_PROJECT_DIR}" && bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" status
```

`status`, `enable`, `disable` and `uninstall`: run that mode, report what it prints, stop. Accepted rules and a line in CLAUDE.md that names the folder stay active after them; say so. `ABOVE=`: installed in a folder above, which Claude Code already uses here -> say so and ask before a second install; never install by default. `purge`: the same, after one question which says that the three documents go, with every row the user edited; no question if the prompt already asks for exactly that. If the script refuses, report its message and change nothing by hand.

Write and Edit under `.claude/` ask the user in most permission modes and are denied in `dontAsk` and headless runs. Every write there goes through this script: `build`, `row`, `add`, `put`.

## install

1. **State.** Run `status`. With `owned_docs` 3 run `install` (it restores a missing loader), then follow `upgrade`. "Start over" is `purge` with its question, then a new `install`. If only some of the three exist, go on and leave those out of `docs=` in step 3.
2. **Facts.** Run `facts`, with `--paths a,b` if the prompt names folders. `src=0`: say that there is no code to read and stop. `hand-written`: the project has its own file with one of our names; report the message and stop, the user renames that file first.
3. **Workers.** One message, one `Agent` per `WORKER` line. Do not read a subagent's report from the `Agent` result: in a default interactive session the call returns `Async agent launched successfully` and the report arrives later as a completion notification. After the spawn end the turn, and start the dependent step from the notification. Give every `Agent` call `run_in_background: false`: it waits in `-p` and the SDK and is ignored elsewhere. With several workers wait for the last one.

   The first notification ends this skill's `model` and tool approval. So tell the user in the last line of the spawning turn: `convention.sh` will run `build`, `row`, `cite`, `add` and `install` and may ask each time; the rule `Bash(bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" *)` in `permissions.allow` ends that until the next plugin update, because it names the path of this version. Call the script only as printed here, without variable, loop or redirect, and put the `row` calls of one round into one Bash call.

```
Agent(subagent_type="general-purpose", model="opus", description="conventions: worker N", prompt="
GOAL: later sessions read this project's convention documents before they write code; you produce part N.
ROLE: you own part N of <docs>. Read-only for everything except your part file.
SCOPE: start from the files below, open neighbours when needed. Out: other workers' files, CLAUDE.md, rules.
  <the WORKER block of facts, verbatim>
CONTEXT: <K> workers run now, one per area. ENFORCED: <line>. Format and admission test:
  read ${CLAUDE_SKILL_DIR}/references/worker.md whole and follow it.
  Read with the Read tool, never with `cat`. Bash only as one plain command from the project root with literal paths, such as `rg -c 'words' FOLDER`: a variable, loop, script or `git -C` waits for an approval that nobody gives.
CONSUMER: `convention.sh build` joins the parts and rejects rows without a real path; a verifier then opens every cited line.
DONE: part written with `bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" put '.claude/convention/.parts/<doc>.N.md' <<'EOF'`, from the project root.
  Return at most 20 lines: rows per document, what you left out and why, ALWAYS candidates.
agent-router: skip")
```

4. **Build.** A worker that failed, or wrote no part without reporting zero rows, is spawned once more. Then run `build`. Correct or delete each row it names, bottom line first, then run `cite` until it ends in `dead=0 nosym=0 nocite=0`. `BIG`: delete the weakest rows. Empty input to `row` deletes the line:

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" row reference-patterns 14 <<'ROW'
| New endpoint | `src/api/orders.ts::createOrder` | validate before the transaction |
ROW
```

5. **Verify.** Spawn one verifier and wait for its notification as in step 3. Delete or correct exactly the rows it names, then run `cite` again.

```
Agent(subagent_type="general-purpose", model="sonnet", description="verify conventions", prompt="
GOAL: reject false or useless rows before anyone relies on them; you did not write them. ROLE: read-only.
SCOPE: the three documents in .claude/convention/ and the lines in CITED: the `OK` lines of
  `bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" cite`, run in the project root. CONTEXT: they passed the path check only.
  <the line `Read with ...` of step 3>
For each row open the cited line and check: the file does what the row says; a stated count holds (`rg -c`);
  CLAUDE.md and the rules in your context do not already say it.
CONSUMER: main deletes or corrects exactly the rows you name.
DONE: `<doc>:<n> | false | unsupported | already stated | correct text`, or `all rows hold`.
agent-router: skip")
```

6. **Rules.** Only if a worker returned ALWAYS candidates. Drop one whose literal is already there, all in one call: `rg -uu -n -F -e '<literal>' -e '<literal>' CLAUDE.md .claude/rules`. Offer at most 8 in one `AskUserQuestion` call, multiSelect, up to 4 per question, last in the reply; nobody to ask: list them in the report and write none. Accepted rows go into the rule file that fits, else into `.claude/rules/avoid.md`. Read its end first and keep its columns and numbering:

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" add .claude/rules/avoid.md <<'ROWS'
| 12 | <avoid> | <instead> | <why> |
ROWS
```

   `put` instead of `add` writes the whole file: a new one with title and table head, or one whose table does not end the file.
7. **Load and report.** Run `install`. It writes `.claude/rules/convention.md` only if neither CLAUDE.md nor AGENTS.md names `.claude/convention/`. Report rows per document, rows rejected and why, rules added, what loads the documents (`loader`). New sessions read them; commit the files. `IGNORED by git`: the user runs the `git add` it names, plus the rule files of step 6, else only this machine has them.

## upgrade

1. Run `upgrade`. It changes version stamps only. If it says that a document is missing or hand-written, offer `install`; the same if `loader` is `none`. Pass a `LOADER duplicate` line on.
2. `cite` sees a symbol only as `path::symbol`: look up names that stand alone in another cell with one `rg` call. Nothing dead or renamed and no wish to read the code again: report and stop.
3. For each such row find the new place with `rg`. A name pattern, an abbreviation or a generated file is not dead: leave that row. Change every other row with `row`, bottom line first, and report old -> new; delete a row only if its code is gone.
4. "Read the code again": run `facts --since <the SINCE date>`. No `WORKER` line: nothing changed, stop. Else do steps 3-6 of `install` and put `UPDATE run.` at the start of GOAL. `build` adds new rows under `## Added <date>`; existing rows stay as they are.
