---
name: superreview-setup
description: "Writes a review skill for this project, /superreview, with its own domain experts, scope check, intent check and build gates."
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge]"
allowed-tools: [Read, Edit, Bash, Agent, AskUserQuestion]
model: opus
license: MIT
---
<!-- brewcode-meta: version=6.16.1 content_version=6.16.1 generated_by=brewcode:superreview-setup -->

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

`scripts/generate.sh` writes every file. Never change the emitted files with Edit: Claude Code asks for each edit under `.claude/` in most permission modes and denies it in headless runs. Never read the templates in `references/`; the script fills them.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status` if installed, else `install`. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one `AskUserQuestion` call before work, only if the answer changes what is
written; nobody to ask (`-p`, subagent) -> take the non-destructive reading and report the open point.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <project, focus, wishes>`. A typed mode word is named, whatever follows it.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | shows state, missing parts and defects | no |
| `install` | reads the project and writes the review; wishes in the prompt set its focus order | yes |
| `upgrade` | moves an installed review to the current version and keeps your edits; a fact in the prompt changes that value too | yes |
| `enable` / `disable` | shows / hides `/superreview`: renames its `SKILL.md`, deletes nothing | yes |
| `uninstall` | deletes the review folder; keeps reports and `intent-guard.md` | yes, destructive |
| `purge` | `uninstall`, and deletes all its reports under `.claude/reports/` | yes, destructive |

Start every mode with this command; the others run the same way with another word at the end:

```bash
cd "${CLAUDE_PROJECT_DIR}" && bash "${CLAUDE_SKILL_DIR}/scripts/generate.sh" status
```

Exit code 1 means refused or failed, and the reason is printed. Fix the cause or stop; never write the files by hand instead.

`ABOVE=`: installed in a folder above, which Claude Code already uses here -> say so and ask before a second install; never install by default.

To see whether a command works as a gate, run it on a few files or in its collect or dry-run mode, never the whole suite: the review does that.

## status

Report the state, then each `❌` and `⚠️` line with what to do about it. `disabled` is a choice of the user, not a defect: offer `enable`. `not installed`: offer `install`. Then stop.

## install

1. **Scan.** Run `scan`. It prints agents, folders, build files, candidates for gates, a draft of the rule table, tracker and policy folders. Read what the slots need beyond that: the project's rules, its CI, the README for scale and policy.
2. **Check the experts,** before anything is written:
   - Sort the source files into groups by folder or module. An agent owns a group if its description claims these paths. An agent that only inspects live external systems never owns source files, and `intent-guard` is no expert.
   - A group without an owner is a gap: its review goes to `Explore` for good, and the report calls it `DEGRADED`. The remedy is a new project agent.
   - Never invent an agent name. `install` refuses a name that is neither in `.claude/agents/` nor built in.
3. **Ask once,** as the last thing in the reply, with at most four questions, only about what the project does not tell: create the missing experts (recommended when there is a gap; the option names each group and its paths); which tracker sanctions work and how a branch names its issue; which surfaces are shared by everyone; which agent owns a disputed group; which commands are the gates when CI does not settle it. Nothing open: no question. A guessed tracker is worse than a question: without a known baseline the emitted review caps every scope finding at P2.
4. **Create the approved experts,** one `brewcode:agent-creator` (`model: "opus"`) per group, all in one message. Each brief has GOAL, ROLE, SCOPE (the paths of the group), CONTEXT (the rules that bind it, the other agents), CONSUMER and DONE. Do not read a subagent's report from the `Agent` result: in a default interactive session the call returns `Async agent launched successfully` and the report arrives later as a completion notification. After the spawn end the turn, and start the dependent step from the notification. Give every `Agent` call `run_in_background: false`: it waits in `-p` and the SDK and is ignored elsewhere. The notification ends this skill's tool approval, so step 5 may ask.
5. **Write.** Read `${CLAUDE_SKILL_DIR}/references/slots.md`, then pass all slots in one call:

   ```bash
   cd "${CLAUDE_PROJECT_DIR}" && bash "${CLAUDE_SKILL_DIR}/scripts/generate.sh" install <<'SLOTS'
   @@ PROJECT_NAME
   <value>
   @@ FILE_GROUP_MAP
   <table>
   SLOTS
   ```

   The script renders and checks everything before it writes. After `❌` nothing was written: correct the named slot and run the whole call again. `INTENT_GUARD: REUSE` means that the project already had this agent: it stays as it is, and `upgrade` leaves it alone too.
6. **Report:** files written; experts per group, new ones and `DEGRADED` groups; tracker and policy sources; gates; focus order; every `⚠️` line. Tell the user to commit the folder with `slots.txt` and `.baseline` first, and then how to start a review: `/superreview <folder, branch or commit>` for a quick one, "deep review of <the same>" for all experts. Without a target it takes the uncommitted files or the last two commits, so now these files. Say once that outside auto mode a review asks before it stores its report, and that this rule in `permissions.allow` of `.claude/settings.local.json` ends that: `Bash(bash "${CLAUDE_PROJECT_DIR}/.claude/skills/superreview/scripts/review.sh" *)`. If `/superreview` is unknown, `/reload-skills` once.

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
   | `NO-BASELINE` | installed by a release up to 6.16.1: nothing to merge against, nothing is written | the user decides: `accept <file>` keeps a file and lets it take part from now on, or `uninstall` and `install` for a clean start |

2. **Apply.** Only `SAME` lines: run `upgrade --apply` to refresh the version stamps. Otherwise ask once: the question holds these lines and says what changes in the user's words. Then run it.
3. **Conflicts.** Such a file stays untouched and counts as outdated until it is settled. `--apply` prints the path of a copy with conflict markers outside the project. Ask with one question per hunk and both texts in the descriptions of the options; a text above about 2,000 characters is refused, so name the copy and the line instead. Edit the copy, then run `accept <file> --stdin < <copy>`. To keep the user's file as it is, run `accept <file>`. After a conflict in `SKILL.md` run `upgrade --apply` once more: it adds the files that the new text names.
4. **Facts from the prompt,** such as "the database moved to infra/db" or a `SETUP DRIFT` line of a review: find the slot in `references/slots.md`, take its present value from `.claude/skills/superreview/slots.txt`, and pass the whole new value. The script changes only the files that use it and prints the diff. Except for `NEEDS-SLOT`, only after step 3: `accept` ends a conflict on the current template, so a file that is still outdated would lose its new parts.

   ```bash
   cd "${CLAUDE_PROJECT_DIR}" && bash "${CLAUDE_SKILL_DIR}/scripts/generate.sh" slot SHARED_SURFACES_TABLE <<'VALUE'
   <the whole new value>
   VALUE
   ```

   `CONFLICT`: the user edited that place, so the value is stored but not in the file. Settle it as in step 3 with the copy that `slot` printed.
5. Run `validate` and report: files changed, conflicts and how they were settled, files left as they are.

`upgrade` changes only `.claude/skills/superreview/` and `.claude/agents/intent-guard.md`. Anything else you notice in the project is something to report, not to change.

## enable, disable

Run the mode; the request is the consent.

## uninstall, purge

Ask once: name the folder, say that the user's edits in it are lost, and for `purge` how many report folders go (`status` prints the number), with `uninstall` as the choice that keeps them. Declined: delete nothing. Report the `REMOVED` and `KEPT` lines. Never install again as a repair for a removal.

## When something is missing

| Case | What to do |
|---|---|
| no project agents, or the user wants no new ones | install with `DEGRADED -> Explore` for these groups and say it in the report |
| no tracker, specs or plans | the word `none` in these slots; the intent check then rests on the request in the chat |
| no rules or conventions | `RULE_POINTER_TABLE` points to `CLAUDE.md` only; say that findings can cite little |
| no command that builds, lints or tests | `# none` in `GATES`; never invent a script name |
| `broken` state: folder without `SKILL.md` | `upgrade` restores the file if `.baseline` is there, else `uninstall` and `install` |
| `⚠️ git ignores ...` | the user runs the `git add -f` it names; else a clone has no review or cannot upgrade it |
| git asks for trust or refuses | the user trusts the top folder of the repository |
