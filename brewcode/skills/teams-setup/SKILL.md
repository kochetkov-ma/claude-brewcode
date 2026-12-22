---
name: teams-setup
description: "Creates and maintains a team of domain agents for this project."
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall] [team]"
allowed-tools: [Read, Write, Edit, Bash, Agent, AskUserQuestion]
model: opus
license: MIT
---
<!-- brewcode-meta: version=6.16.1 content_version=6.16.0 generated_by=brewcode:teams-setup -->

# Teams

A team is a set of project agents, each owning one domain, plus `.claude/teams/<team>/team.md`: their shared contract and roster. `scripts/team.mjs` does all bookkeeping; you decide domains and content. Only the main session spawns agents; they do not spawn others and do not use git.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status` if a team exists, else `install`. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one `AskUserQuestion` call before work, only if the answer changes what is
written; nobody to ask (`-p`, subagent) -> take the non-destructive reading and report the open point.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <team, agents, paths>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | checks the team and reports | no |
| `install` | designs a roster and writes the team | yes |
| `upgrade` | moves the shared contract to the current version, keeps your edits; changes an agent only if you name it | yes |
| `enable` / `disable` | un-parks / parks all agents, nothing is deleted | yes |
| `uninstall` (also `purge`) | deletes the team's agents and folder | yes, destructive |

Start every mode with this. A name in the prompt that is close to a listed team means that team; a new name is ASCII, `default` if none is given. With one team no name is needed; with several, `status` without a name covers all and any other mode asks. `ABOVE=`: installed in a folder above, which Claude Code already uses here -> say so and ask before a second install; never install by default.

```bash
cd "${CLAUDE_PROJECT_DIR}" && node "${CLAUDE_SKILL_DIR}/scripts/team.mjs" list
```

The other commands run the same way. They print a plan and write only with `--apply`. Exit code 1: show the `FAIL` lines, fix the cause or stop; never work around a refusal.

## status

`verify <team>`, then `claude plugin validate .claude/agents`, of which only lines about agents of this team count. Report agents live, parked and missing, then `FAIL` and `WARN` lines with what to do. A `WARN` is information: never rewrite an agent because of its size or headings.

## install

Read `${CLAUDE_SKILL_DIR}/references/mode-install.md` and follow it.

## upgrade

1. Run `upgrade <team>`. `NOTHING TO DO`: say so, name leftover `JOURNAL` files and stop, unless the prompt also names an agent to add or change.
2. Ask once, with the printed diff and the `KEEP`, `NOT ADDED`, `JOURNAL` and `MENTION` lines in the question text; over about 2,000 characters write them to a file outside the repository and put its path and a summary there. An option takes only `label` and `description`. Choices: apply or cancel; delete or keep the `JOURNAL` files, the old trace journal nothing writes to any more; clean or leave the `MENTION` lines. A `NOT ADDED` rule was trimmed or replaced by the owner: add it only if the user asks.
3. Run it with `--apply`; add `--drop-trace` only if the user chose to delete the journal. If cleaning was chosen, remove with Edit only the words about the trace journal. Never delete a line because it names the journal: some hold the agent's only pointer to `team.md`. Leave `.gitignore` alone while the journal stays.
4. `verify <team>` and report.

Agent profiles belong to the project. Change one only when the prompt names it: give `brewcode:agent-creator` (`model: "opus"`) the file, the wanted change and the rule "change nothing else", then show the diff.

A new member, only on request: `owners <agent>` must say `FREE`; add its row to the agent table of `team.md` with Edit, then do steps 5 and 7 of `${CLAUDE_SKILL_DIR}/references/mode-install.md` for it. A row whose file is missing: the user decides between a new profile and deleting the row.

## enable, disable

Run with `--apply`; the request is the consent. The change counts from the user's next message, without a restart.

## uninstall

Run `remove <team>`, ask once with the printed files in the question, then `--apply`. Report the `KEPT` lines and any `MENTION` of the team left in the project.
