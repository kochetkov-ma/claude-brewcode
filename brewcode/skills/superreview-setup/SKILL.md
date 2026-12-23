---
name: superreview-setup
description: "Writes a review skill for this project, /superreview, with its own domain experts, scope check, intent check and build gates."
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge] [auto] [fast|max]"
allowed-tools: [Read, Edit, Bash, Agent, AskUserQuestion]
model: opus
license: MIT
---
<!-- brewcode-meta: version=8.4.0 content_version=8.1.1 generated_by=brewcode:superreview-setup -->

# Superreview setup

Writes a review skill into the project in the current folder. It reviews nothing itself; the emitted `/superreview` does, for any stack and without this plugin.

| Emitted | What it is |
|---|---|
| `.claude/skills/superreview/` `SKILL.md`, `references/`, `scripts/review.sh` | the review |
| `slots.txt` in the same folder | the project's values: agents, paths, gates, tracker |
| `.baseline` in the same folder | a gzip tar of the templates the files were made from |
| `.claude/agents/intent-guard.md` | the agent that compares what was asked with what was delivered; `/brewcode:teams-setup` uses it too |

`upgrade` merges new templates into the files with `slots.txt` and `.baseline`, so both must be committed with the rest.

Three things decide whether the emitted review is good:

1. **Experts.** A review by generic agents finds generic issues. Each group of source files needs a project agent that owns it.
2. **Scope.** Every change is measured against the task, issue and recorded decisions that sanction it. That needs the real tracker, task folders and shared surfaces.
3. **Intent.** `intent-guard` runs in every review and is the only agent of a quick one. It is as sharp as the project facts it gets.

The emitted review has two depths, quick and deep, and chooses by the meaning of the request. There is no flag for it; refuse to add one.

`scripts/generate.sh` writes every file. Never change the emitted files with Edit: Claude Code asks for each edit under `.claude/` in most permission modes and refuses it in `-p` outside auto mode. Never read the templates in `references/`; the script fills them.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status` if installed, else `install`. The rest is input: take targets and options from it.
At most one `AskUserQuestion` call before work, only if the answer changes what is written. Never guess a destructive mode: ask.
`auto`, or the same by meaning ("ask nothing"), or no `AskUserQuestion` tool -> no question at all: take the answer you would
recommend, finish the work, end the report with `Decided for you:` and `Open:`. A destructive mode still needs the user's yes, and `auto` is none: without it delete nothing.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <project, focus, wishes>`. A typed mode word is named, whatever follows it.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | shows state, missing parts and defects | no |
| `install` | reads the project and writes the review; wishes in the prompt set its focus order | yes |
| `upgrade` | moves an installed review to the current version and keeps your edits; a fact in the prompt changes that value too | yes |
| `enable` / `disable` | shows / hides `/superreview`: renames its `SKILL.md`, deletes nothing | yes |
| `uninstall` | deletes the review folder; keeps reports and `intent-guard.md` | yes, destructive |
| `purge` | `uninstall`, and deletes all its reports under `.claude/reports/` | yes, destructive |

Size of `install`, by meaning too, decides about source groups without an expert: `fast` = no new agents, these groups get `DEGRADED -> Explore`; `max` = a new expert for each; no word = for the three with the most source files.

Start every mode with this command; the others run the same way with another word at the end:

```bash
cd "${CLAUDE_PROJECT_DIR}" && bash "${CLAUDE_SKILL_DIR}/scripts/generate.sh" status
```

Exit code 1 means refused or failed, and the reason is printed. Fix the cause or stop; never write the files by hand instead.

`ABOVE=`: installed in a folder above, which Claude Code already uses here -> say so and ask before a second install; never install by default, and never change that one from here.

To see whether a command works as a gate, run it on a few files or in its collect or dry-run mode, never the whole suite: the review does that.

## status

Report the state, then each `❌` and `⚠️` line with what to do about it. `disabled` is a choice of the user, not a defect: offer `enable`. `not installed`: offer `install`. Then stop.

## install

1. **Scan.** Run `scan`. No source files yet: install nothing and say so. It prints agents, folders, build files, candidates for gates, a draft of the rule table, tracker and policy folders. Read what the slots need beyond that: the project's rules, its CI, the README for scale and policy.
2. **Check the experts,** before anything is written:
   - Sort the source files into groups by folder or module. An agent owns a group if its description claims these paths. An agent that only inspects live external systems never owns source files, and `intent-guard` is no expert.
   - A group without an owner is a gap: its review goes to `Explore` for good, and the report calls it `DEGRADED`. The remedy is a new project agent.
   - Never invent an agent name. `install` refuses a name that is neither in `.claude/agents/` nor built in.
3. **Ask once,** as the last thing in the reply, with at most four questions, only about what the project does not tell: create the missing experts (recommended as the size says; the option names each group and its paths); which tracker sanctions work and how a branch names its issue; which surfaces are shared by everyone; which agent owns a disputed group; which commands are the gates when CI does not settle it. Nothing open or `auto`: no question, go on with step 4; what the project does not tell gets the value that `slots.md` has for it and stands under `Open:`. A guessed tracker is worse than a question: without a known baseline the emitted review caps every scope finding at P2.
4. **Create the experts** the user approved or, with `auto`, the size calls for: one `brewcode:agent-creator` (`model: "opus"`) per group, all in one message. Each brief has GOAL, ROLE, SCOPE (the paths of the group), CONTEXT (the rules that bind it, the other agents), CONSUMER and DONE. Give every `Agent` call `run_in_background: false`. Result says `Async agent launched successfully` -> end the turn and go on when every agent has reported. Else the call waited: go on at once; the report stands in the result or, in auto mode, in the message of the agent that the result names. The notification ends this skill's tool approval, so step 5 may ask.
5. **Write.** Read `${CLAUDE_SKILL_DIR}/references/slots.md`, then pass all slots in one call:

   ```bash
   cd "${CLAUDE_PROJECT_DIR}" && bash "${CLAUDE_SKILL_DIR}/scripts/generate.sh" install <<'SLOTS'
   @@ PROJECT_NAME
   <value>
   @@ FILE_GROUP_MAP
   <table>
   SLOTS
   ```

   The script renders and checks everything before it writes. After `❌` nothing was written: correct the named slot and run the whole call again. The one exception is the `❌` line that says "Values and templates are stored": remove the cause, then `upgrade --apply` finishes the install. `INTENT_GUARD: REUSE` means that the project already had this agent: it stays as it is, and `upgrade` leaves it alone too. If a `⚠️` line says that it has the text of an older version, put its project facts into its three slots (step 4 of `upgrade`), then delete it: `upgrade --apply` writes the current one. Ask first; with `auto` only if Git holds the file unchanged, else name it under `Open:`.
6. **Report:** files written; experts per group, new ones and `DEGRADED` groups; tracker and policy sources; gates; focus order; every `⚠️` line. Tell the user to commit the folder with `slots.txt` and `.baseline`, `.claude/agents/intent-guard.md` and the new experts first, and then how to start a review: `/superreview <folder, branch or commit>` for a quick one, "deep review of <the same>" for all experts. Without a target it takes the uncommitted files or the last two commits; its own folder only if that is the target. Say once that outside auto mode a review asks before it stores its report, and that this rule in `permissions.allow` of `.claude/settings.local.json` ends that: `Bash(bash "${CLAUDE_PROJECT_DIR}/.claude/skills/superreview/scripts/review.sh" *)`. If `/superreview` is unknown, `/reload-skills` once.

A second `install` is refused. For a clean start the user runs `uninstall`, then `install`; their edits are lost then, so offer `upgrade` first.

## upgrade

1. **Compare.** Run `upgrade`. It writes nothing and prints one line per file and the diffs:

   | Line | Meaning | What to do |
   |---|---|---|
   | `SAME` | the template did not change | nothing |
   | `UPDATE`, `NEW` | the file was never edited, or is missing | `--apply` writes it |
   | `MERGE` | the new parts fit beside the user's edits | `--apply` writes it; edits and removed sections stay as they are |
   | `CONFLICT` | user and template changed the same place | step 3 |
   | `NEEDS-SLOT` | the new template asks for a value the install lacks | set it as in step 4, then compare again |
   | `ORPHAN` | the file is no longer part of the review | the user deletes it, or keeps it with `accept <file>` |
   | `NO-BASELINE` | nothing to merge against | the whole install has no `.baseline`: step 6. Only this file has none: `accept <file>` |

2. **Apply.** Only `SAME` lines: run `upgrade --apply` to refresh the version stamps. Otherwise ask once: the question holds these lines and says what changes in the user's words. Then run it. `auto`: run it without the question, it keeps every edit.
3. **Conflicts.** Such a file stays untouched and counts as outdated until it is settled. `--apply` prints the path of a copy with conflict markers outside the project. Ask with one question per hunk and both texts in the descriptions of the options; a text above about 2,000 characters is refused, so name the copy and the line instead. Edit the copy, then run `accept <file> --stdin < <copy>`. To keep the user's file as it is, run `accept <file>`. `auto`: settle none, name each hunk with your recommendation under `Open:`. After a conflict in `SKILL.md` run `upgrade --apply` once more: it adds the files that the new text names.
4. **Facts from the prompt,** such as "the database moved to infra/db" or a `SETUP DRIFT` line of a review: find the slot in `references/slots.md`, take its present value from `.claude/skills/superreview/slots.txt`, and pass the whole new value. The script changes only the files that use it and prints the diff. Except for `NEEDS-SLOT`, only after step 3: `accept` ends a conflict on the current template, so a file that is still outdated would lose its new parts.

   ```bash
   cd "${CLAUDE_PROJECT_DIR}" && bash "${CLAUDE_SKILL_DIR}/scripts/generate.sh" slot SHARED_SURFACES_TABLE <<'VALUE'
   <the whole new value>
   VALUE
   ```

   `CONFLICT`: the user edited that place, so the value is stored but not in the file. Settle it as in step 3 with the copy that `slot` printed.
5. Run `validate` and report: files changed, conflicts and how they were settled, files left as they are.
6. **No `.baseline`:** installed by a release up to 6.16.1, or the file was never committed. `upgrade` prints the clean start, `accept` refuses. It replaces the old text, so ask first. With `auto` or without an answer go on only if Git holds that text: `git status --porcelain --ignored -- .claude/skills/superreview .claude/agents/intent-guard.md` ends without an error and names nothing but `.template-baseline/`. Else change nothing and put it under `Open:`.
   - Do steps 1 and 2 of install, but create no expert: name the gaps in the report. Take the values from the old files, also the project facts in `intent-guard.md` for its three slots. Note every rule the owner added: what differs from `.template-baseline/` if that folder is there, else what Git shows after the commit that added the file.
   - In one Bash call: `uninstall`, delete `.claude/agents/intent-guard.md` if its `generated_by` is this setup, then the call of step 5.
   - Put each owner rule into the new file where it belongs with `accept <file> --stdin`. Run `validate`. Name in the report the commit that holds the old text.

`upgrade` changes only `.claude/skills/superreview/` and `.claude/agents/intent-guard.md`. Anything else you notice in the project is something to report, not to change.

## enable, disable

Run the mode; the request is the consent.

## uninstall, purge

Ask once: name the folder, say that the user's edits in it are lost, and for `purge` how many report folders go (`status` prints the number), with `uninstall` as the choice that keeps them. Declined: delete nothing. Report the `REMOVED` and `KEPT` lines, and that `.claude/setup-skip.txt` now keeps `/brewcode:setup-status apply` from installing it again; `install` takes that line out. Never install again as a repair for a removal.

## When something is missing

| Case | What to do |
|---|---|
| no rules or conventions | `RULE_POINTER_TABLE` points to `CLAUDE.md` only; say that findings can cite little |
| `broken` state: folder without `SKILL.md` | `upgrade` restores the file if `.baseline` is there, else step 6 of `upgrade` |
| `❌ ... slots.txt lacks ...` | restore the file from Git; else read each value from the installed files and store it with `slot NAME` |
| `⚠️ git ignores ...` | the user runs the `git add -f` it names; else a clone has no review or cannot upgrade it |
| git asks for trust or refuses | the user trusts the top folder of the repository |
