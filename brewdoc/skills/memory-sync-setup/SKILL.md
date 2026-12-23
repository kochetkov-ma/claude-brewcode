---
name: memory-sync-setup
description: "Installs, upgrades, disables or removes the project command /memory-sync, which keeps CLAUDE.md, rules, agents, skills and, if wanted, documentation true to the code. Only when the user asks for this setup, never after a task. Triggers: install memory-sync, set up memory sync, upgrade memory-sync, включи документацию в memory-sync, установи memory-sync, обнови memory-sync, удали memory-sync."
user-invocable: true
disable-model-invocation: false
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge] [auto] [fast|max]"
allowed-tools: [Read, 'Bash(bash ${CLAUDE_SKILL_DIR}/scripts/generate.sh *)', Agent, AskUserQuestion]
license: MIT
---
<!-- brewcode-meta: version=8.4.1 content_version=8.1.1 generated_by=brewdoc:memory-sync-setup -->

# Memory Sync Setup

Writes one project skill, `.claude/skills/memory-sync/`, and one line into `CLAUDE.md`. No hook, agent, rule or setting. Everything in the skill is the same in all projects except `references/project.md`: what only reading this project can tell. You write that file; `scripts/generate.sh` writes the rest. Never read the other files of the skill for it.

This setup never syncs. Asked to do so, use `/memory-sync`.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status` if installed, else `install`. The rest is input: take targets and options from it.
At most one `AskUserQuestion` call before work, only if the answer changes what is written. Never guess a destructive mode: ask.
`auto`, or the same by meaning ("ask nothing"), or no `AskUserQuestion` tool -> no question at all: take the answer you would
recommend, finish the work, end the report with `Decided for you:` and `Open:`. A destructive mode still needs the user's yes, and `auto` is none: without it delete nothing.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <project folder, documentation yes or no, emphasis>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | reports what is installed and what is behind | no |
| `install` | studies the project and writes the skill; refuses over an existing one | yes |
| `upgrade` | brings our files up to date; `project.md` and files edited here stay; also changes the choice about documentation or private memory | yes |
| `enable` / `disable` | shows or hides `/memory-sync` and its line in `CLAUDE.md` | yes |
| `uninstall` | deletes the files of this setup, its record and its line; keeps files somebody added | yes, destructive |
| `purge` | deletes the whole `.claude/skills/memory-sync/` folder, its record and its line | yes, destructive |

Size, by meaning too: `fast` = no rows of your own under `Files`, at most 10 facts, no agents; `max` = every checkable fact, an owner for each area, a row for every documentation folder; no word = standard. No size changes the choice about documentation.

Start with this call. All others have the same form, one per Bash call, nothing before or after it:

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/generate.sh status
```

`TARGET=` is the project folder: the nearest one from the session folder up to the Git top that holds the skill, else the session folder. `❌` in the output of any call: show the line, fix the cause it names or stop. Never do by hand what a call refused.

## status

Report the `VERDICT=`, each `DRIFT=` row with the mode that fixes it, the `LINE` row and the `DOCUMENTATION=` and `MEMORY=` rows.

- `INSTALLED=no` with a `LEFT=` row: an install that stopped half way, `install` completes it. `INSTALLED=parked`: `enable` brings it back. `INSTALLED=own`: the project wrote this skill itself, no mode changes it.
- `BODY=old`: the old form with batches and phases, `upgrade` converts it.
- `FILE <name>=`: `outdated` and `missing` are fixed by `upgrade`; `edited` and `dropped` are decisions of this project, a `DRIFT=` row says when ours is newer. `verify.sh` is the exception: a newer one always replaces it.
- `VERDICT=NEWER THAN THIS PLUGIN`: the user updates the plugin first; change nothing.

## install

1. `generate.sh scan`. It prints what `/memory-sync` will take without any row, the agents (`(read-only)` ones cannot own files), documents with their class, folders it does not know, the private memory folder and the default branch.
2. Read `CLAUDE.md`, the rules, the manifests and CI files. Above about 100 files, and with `max`, let read-only `Explore` agents collect checkable facts, one per area, in one message, each with `model: "opus"` and `run_in_background: false`.
3. Ask, in one call with both questions, first option recommended. The prompt answers one already: leave that one out.
   - "May `/memory-sync` correct documentation too?" `Leave it alone (recommended)`: only instruction files are edited, stale documents are named. `Include it`: README and documents below docs/ are corrected when they no longer match the code.
   - Only if the scan found a private memory folder: "May it tidy Claude's private memory of this project?" `No (recommended)`: it lies outside Git, a deleted line is gone. `Yes`: outdated and duplicate entries are removed.
   - Without a question: no to both.
4. `generate.sh emit` with the whole `project.md` on its input writes everything, the line in `CLAUDE.md` last.
5. `generate.sh validate`. A row it names: send the corrected file with `emit again` instead of `emit`.
6. Report: what is edited, checked and left out, by kind and number; the choice about documentation and how to change it; owners; facts that cannot be checked; the `LINE` row; how to run it: `/memory-sync`, `/memory-sync full`, `/memory-sync all`; Claude usually starts it by itself after a large task because of that line. Outside auto mode Claude Code asks once before such a start; "don't ask again" keeps the answer. `claude -p` needs `--permission-mode auto`.

### Form of project.md

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/generate.sh emit <<'CARD'
# What /memory-sync knows about this project

Documentation: context only
Language: English; other languages only as trigger words in descriptions
Emphasis: none

## Files

The first row that matches a file counts; a file without a row is edited by `general-purpose`.

| Files | Treatment | Owner | Why |
|---|---|---|---|

## Facts

| Claim | How to verify |
|---|---|

## House rules

| What | Rule |
|---|---|
CARD
```

Above 9,000 characters: `emit` with the first part, then `generate.sh more` with the next parts in the same form.

- **Documentation:** `included` or `context only`. **Emphasis:** the user's wish about the order of work.
- **Files:** a row only where this project differs from the scan. Patterns in backticks: `*` stays in one folder, `**` crosses folders, `kind=<name>` takes a kind, `kind=memory` the private memory. Treatments: `edit`; `check` = facts are checked, never edited; `people` = document for readers, tone stays; `model` = document for assistants, may be shortened; `out`. Owner = an agent of the scan that may edit, else `-`. A `CLAUDE.local.md` that holds a secret is `out`. `CONTRIBUTING.md` and `CONVENTIONS.md` are documents unless a file that always loads tells to follow them.
- **Facts:** what the instruction files claim and one command proves: paths, scripts, aliases, versions, names of variables (never values), routes, limits, CI gates. The claim names the subject ("upload limit"), the command gives the value, so that the row stays true. Leave out a fact whose command fails or finds nothing here today.
- **House rules,** only those that exist: frontmatter keys and `[DICT: ...]` headers in use; numbered ids that others cite, never renumbered; hooks that react to edits; commands to run after an edit; checks that agents and skills must pass here; agents that a program starts, `<agent> <- <caller>, <text to search for>`; what a new agent or skill must prove; the default branch, only if the scan says `UNDERIVABLE`.
- The file is committed: no path of this machine, no secret.

## upgrade

1. `generate.sh status`. Not installed, parked, own or no drift, and the prompt wants no change: say so and stop.
2. `BODY=old`: read `${CLAUDE_SKILL_DIR}/references/convert.md` and follow it, then step 5.
3. The prompt changes a choice: `generate.sh set documentation included`, or `"context only"`; `generate.sh set memory in`, or `out`.
4. `generate.sh update`. It prints `UPDATED`, `RESTORED`, `DROPPED`, `REPLACED` and `KEPT` rows; `REPLACED` = an edited `verify.sh` gave way to ours, the row says where the project's text is: tell the user; `KEPT` are files edited here. By hand ask once for all of them, keep recommended; for each file to replace: `generate.sh update <file>`, with `replace` behind it where the row says that Git does not hold the text.
5. `generate.sh validate`, then report the rows as printed. Facts in `project.md` are the job of the next `/memory-sync`.

`LINE removed by you` stays that way, and so does `LINE yours`, a mention of `/memory-sync` in the project's own words: say that Claude starts the sync by itself only if that text tells it to. Only a prompt that asks for the line runs `generate.sh line add-again`.

## enable, disable

`generate.sh enable` or `generate.sh disable`; the request is the consent.

## uninstall, purge

`generate.sh files` lists them: `DELETE` = ours, `ADDED` = only `purge` deletes it. Ask once with the numbers and the other of the two as an option: edits to our files are lost. Run only the confirmed one, `generate.sh uninstall` or `generate.sh purge`, then report its rows. It leaves one line in `.claude/setup-skip.txt`, so that `/brewcode:setup-status apply` does not install it again; `install` takes the line out.
