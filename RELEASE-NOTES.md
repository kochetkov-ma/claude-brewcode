# Release Notes

Before 6.7.0: [GitHub Releases](https://github.com/kochetkov-ma/claude-brewcode/releases) or [this file at v6.16.1](https://github.com/kochetkov-ma/claude-brewcode/blob/v6.16.1/RELEASE-NOTES.md).

---

## v8.3.0 (2026-12-23)

> Docs: [Manager mode](https://doc-claude.brewcode.app/mods/placeholders/#manager-mode) · [Two-phase review](https://doc-claude.brewcode.app/mods/placeholders/#two-phase-review) · [Publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/#how-it-is-sent)

**What changed for you**

- **`++m`, `++r` and `++rr` work in rounds: simplify, review, fix.** The order is now fixed. Simplifying comes first, so there is less to review, and the review catches what the simplification broke; `++r` and `++rr` give the simplification to an agent of its own. Only confirmed findings are fixed, and if the fixes change much code, the whole round runs again.
- **`++m` brings its own reviews.** Until now it had one simplification at the end and named no review of its own outside plan mode. Now a round follows every large part but the last, and one covers the whole change at the end; a small change gets only that one. The reviewer is an agent that did not write the code. `++m ++r` does not review twice: `++r` only says how each round runs.
- **Plans show the rounds.** With `++m` in plan mode they stand in the plan as tasks. `/superreview`, if the project has it, is the review of the last round and no extra one; without it a reviewer agent does it. `++r` and `++rr` put their steps into the plan too.
- **A dead connection to BrewPage no longer hangs Claude.** Every request of the `/brewdoc:publish` script has 10 seconds to connect and 300 seconds in total, upload included. If it fails, the error says whether nothing was sent or whether the page may already exist, so that you do not publish it twice. The packages for other hosts have the same limits from OpenClaw 1.1.7 and BrewPage Publish Safe 1.0.4 on.

---

## v8.2.0 (2026-12-22)

> Docs: [End a session](https://doc-claude.brewcode.app/mods/placeholders/#end-a-session) · [Recommended flow](https://doc-claude.brewcode.app/recommended-flow/)

**What changed for you**

- **Close a session before its limit does, with `++end`.** Claude starts nothing new and lets running agents finish; it never stops one. At once it writes a hand-over and gives you the prompt for the next session, in English and ready to paste. When the last agent is back, you get the prompt again as the final version; if none was running, you get it once. Timers of the session are deleted, and the hand-over keeps their text, so that the next session can create them again. So even a session that stops halfway leaves something to go on with.
- **The hand-over costs few tokens.** A script writes it from the records of the session: your messages (long ones shortened; in a long session some early ones are left out), open tasks and the last 10 finished ones, agents and commands still at work, branches and uncommitted files, plan, specs, and where to look in the transcripts. Claude adds the goal, the next step and the decisions. It is split into "must read" and "read if needed". `++end` is for a session that is still alive: paste its prompt into a new session, nothing else is needed. `++take` is for one that has already stopped.
- **`++m` and `++go` leave no loose ends.** `++m` fixes failures, findings of medium severity or higher and defects in the code it touches in the same run. `++go` follows the same rule, also for such defects outside its task. Both skip only trifles that lie outside and affect nothing. `++m` gives no right to push, deploy or delete.
- **`++r` and `++rr` prove a finding before it is fixed.** Someone other than its finder reproduces it first.
- **Leaner built-in texts.** Repeated title lines are gone; `++m` and `++go` use the room for the new rules. Without task tools `++m` no longer leaves a file in `.claude/features/`. In a small terminal the rows above the prompt show the start of a long line instead of staying empty.

**Migration:**

- **Words that end in `end` can now start placeholders:** `++mend` is `++m ++end`, `++amend` is `++a ++m ++end`. Put `++/` anywhere in the message to send it as typed. Your own `end.md` keeps its text; give it a `header` line of its own.
- **All nine built-in placeholders in one plan-mode prompt** are longer than the limit of 9,000 characters: the last texts are cut, never `++end`.

---

## v8.1.2 (2026-12-22)

> Docs: [Prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/)

**What changed for you**

- **Several placeholders in one word.** `++arm` is `++a ++r ++m`, and `+++arm` adds the hourly check `+++`. It works with your own placeholders (`++dbm` if you have a `++db`), in every permission mode and in Codex. The order and the case of the letters do not matter, and the rows above the prompt list what was found before you press Enter. A name that exists wins (`++go`, `++take`), each name counts once, and a word with a rest sends nothing. Pasted code such as `++arr[i]` or `+++c;` starts none.
- **Plans end with your project's own checks.** A plan made with `++m` now closes with `/superreview` on the whole change and then `/memory-sync`, each if the project has it. Without `/memory-sync` it gets a task that updates the docs and instruction files.
- **All built-in placeholders fit into one plan-mode prompt.** Together they were slightly over the limit of 9,000 characters, and the end of `++c` was cut off.

**Migration:**

- **A word of names that was unknown before now sends them:** `(++arr)` or a pasted diff line `+++c` with nothing behind it. Put `++/` anywhere in the message to send it as typed.

---

## v8.1.1 (2026-12-22)

> Docs: [Teams Setup](https://doc-claude.brewcode.app/brewcode/skills/teams-setup/) · [Superreview Setup](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/) · [Memory Sync Setup](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/)

**What changed for you**

- **A half-written team agent no longer passes.** `/brewcode:teams-setup` now reports an agent whose description still holds the text of the template.
- **File names are read right.** `/superreview` no longer calls a rule file missing because its name has a space. On macOS, `/memory-sync` no longer reports its own edit as a foreign one when the file name has a letter such as `й` or `é` stored as two characters.

**Migration:**

- **Projects with `/superreview` or `/memory-sync`:** type `/brewcode:setup-status apply` once and commit the changes. It also installs setups that are missing: for updates alone write `apply only what is stale or broken`.

---

## v8.1.0 (2026-12-22)

> Docs: [Setup Status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/) · [Memory Sync Setup](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/) · [Skills: auto, fast, max](https://doc-claude.brewcode.app/brewcode/skills/) · [Convention Setup](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/) · [Prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/) · [Update guide](https://github.com/kochetkov-ma/claude-brewcode/blob/main/UPDATE.md)

**What changed for you**

- **One command sets up a project.** Type `/brewcode:setup-status apply` in auto mode (Shift+Tab). It installs, repairs and upgrades all seven setups, one after the other, and asks nothing. Before it starts it names the time and the price; a small project takes 10 to 25 minutes and 2 to 8 US dollars at API prices. `apply fast` is the quickest, `apply max` the most thorough, and `apply everything except teams` works too. What you edited, switched off or removed stays as it is (the task board saves your versions of its rules before it replaces them), and nothing is committed. A setup you never want goes into `.claude/setup-skip.txt`.
- **Every setup can work without questions.** Write `auto`, or "ask me nothing" in any language. The setup takes the answer it would recommend and lists at the end what it decided and what stayed open. It is never a yes to a deletion. Conventions, teams, review and memory sync also take a size, `fast` or `max`. A setup that was stopped halfway is finished by the next `install` or `apply`; conventions only when the stopped run is ten minutes old, or when you add that no other session is at work.
- **`/memory-sync` keeps documentation true too, if you want.** By default it corrects only what Claude reads as instructions: `CLAUDE.md`, rules, agents, skills, commands. Include the documentation once, and README and `docs/` are corrected as well. Claude usually starts the sync itself after a large task, because the setup adds one line to `CLAUDE.md`.
- **Hand a whole task over with `++go`, a stopped session with `++take`.** With `++go` Claude asks nothing, decides by itself, delivers by the flow of your project up to production and ends with a report. In auto mode also write "Deliver to production", or approve a plan; a bare `++go` stops before production there. When a session hits its limit, paste its last screen into a new one with `++take ++go`: Claude finds the old session in any profile, restores its tasks and finishes the work. `++a` now works in plan mode too: the design becomes part of the plan.
- **Conventions, reviews and mods say and do what they promise.** Sessions get a short table that says which convention document to open when, and the form that most of your tests share is written down. `/superreview` also reviews changed instruction files. "Remind me tomorrow at 9 to check the prod logs" is saved as work for Claude, not as a note. `claude -p "/remind ..."` and `claude -p "/placeholders add ..."` exit with 1 when nothing was saved. `/brewtools:text-human` no longer writes over uncommitted text because the prompt says "no questions". `/brewdoc:publish` names the day a page disappears and finds a page you published before without its link.

**Removed**

- The words `quick`, `refs` and `recent:N` of `/memory-sync`.

**Migration:**

- **Every project with setups:** commit, then after `/reload-plugins` type `/brewcode:setup-status apply` in auto mode, read the changes and commit them. If you come from 7.x, this includes the upgrades of the board and of `/superreview` that v8.0.0 names. It also installs setups that are missing: for updates alone write `apply only what is stale or broken`.
- **memory-sync:** `/memory-sync full` now means "with documentation". To read every instruction file again, type `/memory-sync all`. In a project that leaves documentation out, `full` changes no document and says so; to include it for good: `/brewdoc:memory-sync-setup upgrade, include documentation`.
- **memory-sync, words that are gone:** `quick` is a plain `/memory-sync`. For `recent:5` write "the last 5 commits". `refs` is not needed: files that `CLAUDE.md` imports with `@` are always taken, other documents with `full`.
- **memory-sync-setup:** `upgrade` rewrites a `/memory-sync` from before 8.1. What it knew about your project moves to `references/project.md`; the old text stays in Git. Without a question, as in `apply`, this happens only if Git holds the old text unchanged, so commit first. `upgrade` also adds the line to `CLAUDE.md`. Delete the line if you do not want it, it stays out.
- **superreview-setup:** a review from 6.16.1 or older can now be upgraded. It is written anew and the rules you added go back in; without a question only if Git holds the old text. The thorough mode is called `DEEP` in the report, before `EXTENDED`; the words you type stay.
- **convention-setup:** `upgrade` renews the loading rule unless you edited it. If the project had no such rule because `CLAUDE.md` or `AGENTS.md` names the folder, `upgrade` offers one, unless `CLAUDE.md` names all three documents. To get the row on the form of your tests, start over: `purge`, then `install`.
- **semble-setup, agent-deadline-setup:** the bare command installs if nothing is installed yet. Before, it only showed the status; that is now `status`.
- **An own `go.md` or `take.md` placeholder:** give it, and a `go.plan.md` beside it, a `header:` line each. Otherwise Claude is also told that autonomous mode is on, or to take over a session.
- **An own Stop or SubagentStop hook that `brewcode:hook-creator` wrote:** ask the agent to compare it with the new template. The old one could let a bad report through, or go on without end when `jq` was missing. The new one blocks at most three times.

---

## v8.0.0 (2026-12-22)

> Docs: [Task Board Setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/) · [Superreview Setup](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/) · [Prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/)

**What changed for you**

- **A folder per task, a script for the list.** `.claude/features/tasks/<ID>/` holds the task, spec, notes, scripts and, in `local/`, what you gave (files copied, pasted text word for word), never in Git. Shared facts go into an epic, your way of working into a method, both only on request. Claude adds, starts or closes a task with one command, not three or four file edits, and the script writes `board.md`, so the list always fits.
- **The board stays small.** It shows 30 tasks. When a close goes above that, the oldest closed ones move to an archive, ten at a time. It keeps another 30, and older ones are deleted once Git has them. Before, any document that named a task kept it for ever.
- **Specs cost what the task needs.** `/task-spec` is part of every board. Most tasks need no spec, a `short` one is written without agents, and a `full` one takes one agent per part of the code and one review.
- **`/superreview` knows the new folders.** It reads the spec and the notes beside the task, and it finds a task by its issue in any field of the task file or, for your own repository, among its references.
- **New placeholder `++c`: clean up after the work.** Claude removes what the work left behind, checks that it is merged and closed, and reports. A `c.md` of your own still wins, but takes the header and order of the built-in where it sets none.

**Removed**

- `/task-spec design` and `/task-spec refresh`, the separate design document and the line `SPEC WAIVER`.
- `PROGRESS.md`, `prune.mjs` and the hourly timer of a task.
- Choices of the setup: specs yes or no, the marker of a close (tag, commit or date), a separate architect agent, folders the agent must not touch, checks per part of the code, and taking single files at an upgrade.

**Migration:**

- **Every board:** commit, run `/brewtools:task-board-setup upgrade`, then commit again. If the board is disabled, run `enable` first. The upgrade moves each task and its documents into the folder of the task, adjusts the links between them and deletes no task. An idea from `backlog/` gets an id, and a task that was only a row in `board.md` gets a file. If Git hides files of the old board, such as `specs/`, and would show them at their new places, the upgrade stops and names them, so that nothing private gets into a commit.
- **Rules you edited:** `TRACKER.md`, the agent, both commands and the rule are replaced as one set. Your versions are saved to `.claude/features/archive/KIT-<date>/` first; your own text between the old tables of `board.md` stays only in that copy. Bring a rule of your own back with `/task-board for all tasks: <rule>`. It goes into `.claude/features/commons/METHODOLOGY.md`, which Claude reads at every start and no upgrade touches. Edited templates go to the same `KIT-<date>` folder: copy your sections into `templates/task.md` or `templates/spec.md`, later upgrades keep those.
- **Old closed tasks are deleted:** those above 30 on the board and 30 in `archive/`, with screenshots and all other files of the task. This also holds for boards from 6.x, which kept everything. It does not happen at once: the upgrade deletes nothing, the next close or `check` fills the archive, and a later one deletes what is committed. So Git still has it, except the files in `local/`. To keep all, set `"archive": "all"` in `.claude/features/.kit.json` before the next close. A board with `"keepClosed": "all"` stays that way.
- **Boards that Git does not have:** as before, no task is deleted. Closed ones above the limit only move to `archive/`.
- **/task-spec:** instead of `design` say `full`. Instead of `refresh` run `/task-spec <ID>` again: it updates the spec, and the numbers stay. Old design documents become `design.md` in the folder of the task and are still read.
- **METHODOLOGY.md:** if you edited it, it moves to `commons/`, and Claude reads it at every start of a task. If not, only a copy is saved.
- **Timer:** to have it back for all tasks, type `/task-board for all tasks: when a task starts, set an hourly timer that compares the work with the goal`. It becomes one line in `commons/METHODOLOGY.md`.
- **PROGRESS.md:** the last one is saved with your edited rules. `/task-board` shows what is in work and what comes next.
- **Commits:** closing a task commits its work and the board together, on the current branch. Adding and starting a task needs no commit.
- **superreview-setup:** if the project has `/superreview`, run `/brewcode:superreview-setup upgrade "specs are now in .claude/features/tasks/*/"` after the board.
- **Your own documents and scripts:** the upgrade lists files that still name `.claude/features/todo`, `closed`, `specs` and the like, and changes none of them. Shorter paths, such as `closed/T-1.md`, you have to find yourself.
- **Other branches:** if a merge brings tasks back in the old folders, `/task-board` says so. Run `upgrade` again.

---

## v7.0.1 (2026-12-22)

> Docs: [Publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- `/brewdoc:publish` and the `brewpage-publish` skill for other agents take sites of up to 300 files, the limit of BrewPage itself. Before, the check on your computer stopped at 200.
- A video inside a site can be up to 20 MB, as on BrewPage. Other files stay at 5 MB each, the whole site at 20 MB.
- A ready ZIP with many folders is no longer refused: folder entries do not count as files.
- Update with `/brewtools:plugin-update`.

---

## v7.0.0 (2026-12-22)

> Docs: [Update guide](https://github.com/kochetkov-ma/claude-brewcode/blob/main/UPDATE.md) · [Setup Status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/) · [Semble Setup](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/) · [Convention Setup](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/) · [Teams Setup](https://doc-claude.brewcode.app/brewcode/skills/teams-setup/) · [Task Board Setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/) · [Text Optimize](https://doc-claude.brewcode.app/brewtools/skills/text-optimize/) · [Text Human](https://doc-claude.brewcode.app/brewtools/skills/text-human/) · [Reminders](https://doc-claude.brewcode.app/mods/reminders/)

**What changed for you**

❗ **Update Claude Code first:** the mods need Claude Code 2.1.333 or newer (before: 2.1.301). Run `claude update`, then restart Claude Code. On an older build `brewmod-plan-effort` is not updated, and the `++` band does not show what plan mode adds.

- **Upgrades keep your edits.** Every setup's `upgrade` touches only files that are behind, tells you what it changed, and never brings back text you removed. `/brewcode:setup-status` is now a read-only table: which setups are stale, broken or off, and the command that fixes each. Started in a subfolder, most setups name the install further up and ask before they add a second one.
- **Setups cost a fraction of what they did.** `/brewcode:convention-setup` uses 2-4 agents instead of 12-15 and checks every file reference it writes. `/brewtools:task-board-setup` reads about 10 KB of instructions instead of 157 KB.
- **Code search travels with the repository.** `/brewcode:semble-setup` writes the search server into the project's `.mcp.json`. Commit it, and every clone and worktree can search. When search is set up but cannot run, brewcode says so at the start of a session.
- **Faster text skills.** On the same files `/brewtools:text-optimize` used 91% fewer output tokens and 83% less time than 6.16, and it stops at once when there is nothing to gain. It also cuts less: a file whose safe cuts come to under 3% stays as it is. `/brewtools:text-human` needs about half the tokens and time and adds no facts of its own.
- **Livelier mods.** Plan-mode effort and the `++` band follow Shift+Tab at once. Where `/plan` opens a sidebar instead of plan mode (a fullscreen terminal from 110 columns on, not with Haiku 5.5), `/plan <your request>` raises the effort and sends the plan part of `++m` too. Reminders can repeat: `/remind every weekday 9:00 check prod`.

**Removed**

- Skills `/brewdoc:docsync-setup` and `/brewtools:agent-router-setup`, agent `brewtools:ssh-admin`.
- Modes: setup-status `upgrade`; semble-setup `resume`, `reindex`, `optimize`, `purge`; convention-setup `full`, `conventions`, `rules`, `paths`; e2e `install`, `status`, `update`, `rules`.
- Options: `--unattended` in every setup; semble-setup `--force`, `--prune-claudemd`, `--all-profiles`; convention-setup `--optimize`, `--reextract`; teams-setup `--review`, `--skip-review`; agent-deadline-setup `global`; text-optimize `-l`, `--light`, `-x`, `--max` and the separate medium mode; `/task-spec` `-n`, `--noask`.
- The trace journal and success rates of teams, the semble hooks and their statistics, and brewcode's session banner, plan reminder, `.claude/plans/LATEST.md` link and log file.
- Codex copies of the setups, the creator agents and the brewcode hook. `text-optimize` and `text-human` stay.

**Migration:**

- **Every project with setups:** after `/reload-plugins` run `/brewcode:setup-status`, then the command it prints in each row, and commit. This replaces `/brewcode:setup-status upgrade` and `--unattended`.
- **docsync-setup:** still on 6.x, run `/brewdoc:docsync-setup purge` in the project before you update. Already updated: in `.claude/settings.json` delete the handlers that start `docsync-*.mjs`, then delete `.claude/hooks/docsync-*.mjs` and `.claude/docsync/`. Stale documents are now listed by `/memory-sync full`, the skill that `/brewdoc:memory-sync-setup` writes.
- **agent-router-setup:** still on 6.x, run `/brewtools:agent-router-setup purge` before you update. Already updated: in `.claude/settings.json` delete every handler that contains `agent-router`, then delete `.claude/hooks/agent-router.mjs` and `.claude/brewtools/agent-router.json`. Until then the hook works as before. There is no replacement: Claude Code itself shows Claude every agent with its description.
- **ssh-admin:** use `brewtools:deploy-admin`. It covers Linux servers over SSH too, and carries out a release in one round when your prompt authorizes it and names version, repository and branch.
- **publish:** the first page without an account now waits for your answer on where to keep its owner key; without one nothing is published. In `claude -p` put it into the prompt: `save the owner key in this project`.
- **semble-setup:** run `/brewcode:semble-setup upgrade` once per project and commit `.mcp.json`. With a task board, run and commit it before `/brewtools:task-board-setup upgrade`: it takes its tools out of the board's agent. `resume` is not needed: `install` checks the search itself. `reindex`: semble refreshes its index; if one is damaged, `uninstall`, then `install`. `optimize`: add lines to `.sembleignore`. `purge`: `uninstall`, then `uv cache clean semble`. `--force`: delete the edited rule file, then `install`.
- **convention-setup:** `full` is `install`. `conventions`, `rules` and `paths` are now plain words: `install only src/billing, no rules`. `--reextract` is `upgrade, read the code again`. `--optimize`: `/brewtools:text-optimize .claude/convention`.
- **e2e:** `/brewcode:e2e` writes and reviews tests directly, nothing gets installed. `.claude/agents/e2e-*.md`, `.claude/e2e/config.json` and `.claude/e2e/analysis.md` are no longer used: delete them. Scenarios and rules stay.
- **teams-setup:** `upgrade` offers to delete `trace-ops.sh` and `trace*.jsonl`; nothing writes to them any more. `purge` does the same as `uninstall`. Instead of `--review` or `--skip-review` say `no review`, or nothing: a new team is reviewed by default.
- **superreview-setup:** `upgrade` cannot merge a review that 6.x installed. Keep it as it is, or take the new one: commit, run `uninstall`, then `install`, and copy your own rows back from the diff. Reports and `intent-guard.md` are kept.
- **memory-sync-setup:** `upgrade` is enough for an install from 5.0 on. It also takes the path of your own memory folder out of the committed skill, so the skill works for your team. Run `uninstall`, then `install` if yours is older, if you want the whole new text, or if you start sessions in a subfolder: a `/memory-sync` written by 6.16.1 or older works only when Claude Code starts in the folder that holds it.
- **agent-deadline-setup:** new installs are per project. A machine-wide one keeps working; to remove it run `/brewtools:agent-deadline-setup uninstall` and say `machine-wide`.
- **task-board-setup:** a new board offers to keep only the 10 newest closed tasks, an existing one keeps all until you choose. Boards no longer use `INDEX.md`, `task-graph.md` and `ANTI-DRIFT.md`: delete them once `upgrade` has brought the new `TRACKER.md`, agent and skills. The setup no longer rewrites `CLAUDE.md`: use `/brewtools:text-optimize CLAUDE.md`. Instead of `/task-spec --noask` say `do not ask me`.
- **text-optimize:** say `standard` or `deep`; `-s` and `-d` still work, `-m` means `standard`.
- **text-human:** deliberate typos are automatic only in chat messages and replies. Add `--typos` for posts, articles and mail.
- **Leftovers:** `.claude/plans/LATEST.md`, `.claude/logs/brewcode.log` and `.claude/tasks/cfg/brewcode.state.json` are no longer written and can be deleted. Claude Code itself restores the plan after a compaction.
- **Codex:** files the setups wrote keep working. The old installer is in tag [v6.16.1](https://github.com/kochetkov-ma/claude-brewcode/tree/v6.16.1).

---

## v6.16.1 (2026-12-10)

> Docs: [Semble Setup](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/) · [Superreview Setup](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/) · [Memory Sync Setup](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/) · [Task Board Setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/) · [Deploy Admin](https://doc-claude.brewcode.app/brewtools/agents/deploy-admin/) · [Skill Creator](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/) · [Bash Expert](https://doc-claude.brewcode.app/brewcode/agents/bash-expert/)

**What changed for you**

- `/brewcode:semble-setup` install no longer fails in zsh, the default shell on macOS. Its install step passed all arguments as one word, so the installer stopped with exit 2. The warning that the skill came from the plugin CACHE no longer shows up on a normal install.
- Other skills had shell steps that broke in zsh too, now fixed: the list loops in skills generated by `/brewcode:superreview-setup`, task folders that are symlinks in `/brewtools:task-board-setup`, the run loop in `brewtools:deploy-admin`, the export step in `/brewdoc:memory-sync-setup`, and the guards in the end-to-end test template `brewcode:skill-creator` uses, which now fail a test with zero assertions or an unreadable log.
- `brewcode:skill-creator` and `brewcode:bash-expert` write skill shell steps that work in both bash and zsh. The skill validator has a new check 24 that flags spellings zsh breaks: a disabled SC2086, an unquoted `==` test, `$PIPESTATUS`, `$BASH_REMATCH`, `$BASH_SOURCE` and `${A[0]}`.
- Update with `/brewtools:plugin-update`.

---

## v6.16.0 (2026-12-09)

> Docs: [Text Optimize](https://doc-claude.brewcode.app/brewtools/skills/text-optimize/) · [Text Human](https://doc-claude.brewcode.app/brewtools/skills/text-human/) · [Convention Setup](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/) · [Memory Sync Setup](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/) · [Superreview Setup](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/) · [Semble Setup](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/) · [Setup Status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/)

**What changed for you**

- `/brewtools:text-optimize` has three modes: medium, standard (the default) and a rebuilt deep for strong-model readers. On real dense files the new deep saves 2.7-4.4% Claude tokens against 0.7-4.2% for the old one, with Opus accuracy unchanged. It also drops stale dates, merges facts repeated across files, translates to English only with `--to-en`, and takes per-file acks: `--ack '<file>=<class:value>'`.
- `/brewtools:text-human` keeps one name per thing, adds deliberate human slips only where the register fits (`--typos` / `--no-typos` force them on or off), and takes a fast path for short text.
- `/brewcode:convention-setup` runs as a 3-stage pipeline, and an upgrade with no content change only restamps. `/brewdoc:memory-sync-setup` generates a skill that runs a quick sync by default. `/brewcode:superreview-setup` generates a skill 60% smaller.
- `/brewcode:semble-setup` pins semble 0.9.0; the first search after the update rebuilds the index. `/brewcode:e2e`, `/brewcode:teams-setup` and `/brewcode:setup-status` got fixes.
- Skills write into the protected `.claude/` directory through pre-approved scripts, because Claude Code 2.1.340 blocks Write and Edit there.

**Removed**

- Plugin agents `brewtools:text-optimizer`, `brewcode:setup-upgrader` and `brewcode:bc-rules-organizer`: they are now workers inside their skills.
- text-optimize modes light and max: `-l`/`--light` run medium, `-x`/`--max` run deep.
- Repo-local `eurodns` skill (it never shipped in a plugin).

**Migration:**

- Spawned `brewtools:text-optimizer`, `brewcode:setup-upgrader` or `brewcode:bc-rules-organizer` directly? Call `/brewtools:text-optimize`, `/brewcode:setup-status upgrade` or `/brewcode:convention-setup` instead. agent-deadline `byAgentType` keys with these names no longer match anything and can be deleted.
- text-optimize run folders now live in `<project>/.text-optimize/`, which is added to `.gitignore` for you. Old run folders under `.claude/reports/*_text-optimize` can be deleted.
- Update with `/brewtools:plugin-update`.

---

## v6.15.0 (2026-12-09)

> Docs: [Plugin Update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) · [Text Human](https://doc-claude.brewcode.app/brewtools/skills/text-human/) · [Skill Creator](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/) · [Agent Creator](https://doc-claude.brewcode.app/brewcode/agents/agent-creator/) · [Convention Setup](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/) · [Deploy Admin](https://doc-claude.brewcode.app/brewtools/agents/deploy-admin/) · [SSH Admin](https://doc-claude.brewcode.app/brewtools/agents/ssh-admin/)

**What changed for you**

- `/brewtools:plugin-update` runs on its own: it updates every installed plugin without questions, sums up the changes in your language, and ends with the plugins you can still install and the ones gone from the marketplace.
- `/brewtools:text-human` never invents content, keeps code, links, quotes and other protected spans as they are, gives the same text back on a second run, and knows Russian AI patterns.
- Skill and agent creation goes straight through the `brewcode:skill-creator` and `brewcode:agent-creator` agents.
- Rules written by `/brewcode:convention-setup` are now stamped `generated_by: "brewcode:convention-setup"`.
- Codex: the brewcode mirror no longer ships the agents and rules skills.

**Removed**

- brewcode: the `agents`, `skills` and `rules` skills.
- brewtools: the `agent-return-setup`, `deploy` and `ssh` skills. The `deploy-admin` and `ssh-admin` agents stay.

**Migration:**

- Used `/brewcode:agents` or `/brewcode:skills`? Ask for the work and name the agent, e.g. `Create a skill that runs our DB migrations (use brewcode:skill-creator)` or `Improve .claude/agents/reviewer.md (use brewcode:agent-creator)`.
- Rules stamped `generated_by: "brewcode:rules"` keep loading and validating as before; nothing to change.
- Ran the old `/brewtools:deploy` or `/brewtools:ssh`? Their project copies `.claude/agents/deploy-admin.md` and `.claude/agents/ssh-admin.md` can be deleted: the plugin's `brewtools:deploy-admin` and `brewtools:ssh-admin` agents replace them.
- Installed agent-return? In each scope (`<project>/.claude/` or `${CLAUDE_CONFIG_DIR:-~/.claude}/`) delete from `settings.json` the hook entries running `agent-return-contract.mjs` (SubagentStart) and `agent-return-guard.mjs` (SubagentStop, and PreToolUse with matcher `SubagentHandback`), then delete `hooks/agent-return-budget.mjs`, `hooks/agent-return-contract.mjs`, `hooks/agent-return-guard.mjs`, the `agent-return-state/` directory and `agent-return.json`.

---

## v6.14.0 (2026-12-09)

> Docs: [Skill Creator](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/) · [Agent Creator](https://doc-claude.brewcode.app/brewcode/agents/agent-creator/) · [Hook Creator](https://doc-claude.brewcode.app/brewcode/agents/hook-creator/) · [Mod Creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/) · [Plugin Update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) · [Setup Status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/) · [Full setup](https://doc-claude.brewcode.app/full-setup/) · [Installation](https://doc-claude.brewcode.app/installation/)

**What changed for you**

- The skill, agent, hook and mod creators now follow Claude Code 2.1.340: all 35 hook events, the 2.1.340 mods API, and the current skill and agent fields.
- Skill validation fails a frontmatter over 64 KB (65536 characters): Claude Code 2.1.340 does not load such a skill.
- `/brewtools:plugin-update` and `/brewcode:setup-status` print one `claude plugin uninstall` command per place a removed plugin is installed; a project or local install runs from its project with `--scope`.
- Codex: the update script names a still-installed `brewdoc` Codex plugin with its `codex plugin remove` command.

**Removed**

- brewtools: `secrets-scan`, `provider-switch`, `manager-setup` with the brewtools plugin hooks, and `context-slim`.
- brewdoc: `md-to-pdf` and `my-claude`. The brewdoc Codex plugin is gone; brewdoc stays a Claude Code plugin.
- The empty `brewui` placeholder plugin.
- **CI:** the Tests, CodeQL and Semgrep workflows and the full Validate run. CI now runs only short smoke checks on release tags; the full suite runs locally with `bash .claude/scripts/test-full.sh`.

**Migration:**

- Had `brewui` installed? Run `claude plugin uninstall brewui@claude-brewcode`; for a project install, run it inside that project with `--scope project`.
- Ran the old brewtools manager setup in a project? Its guard stays in `.claude/settings.local.json` and can block tools. Disarm it with `node /abs/path/to/project/.claude/brewtools/manager/manager-state.mjs set hard=false` (actual project path, no shell operators), then delete the `brewtools-manager-guard` entry from `.claude/settings.local.json` and the `.claude/brewtools/manager/` directory (keep `prompts/` if you use its codeword overrides).

---

## v6.13.12 (2026-12-08)

> Docs: [Placeholders](https://doc-claude.brewcode.app/mods/placeholders/) · [Plan Effort](https://doc-claude.brewcode.app/mods/plan-effort/)

**What changed for you**

- When the placeholders band cannot read its saved state, it now steps aside on its own and the prompt area draws as usual. Claude Code 2.1.327 and later no longer report this as a skipped hook.
- Plan effort works as before. On Claude Code 2.1.327 and later, the band's row budget can no longer be changed by a mod, so the plan-mode row no longer gives up one row to the band beneath it.

---

## v6.13.11 (2026-12-08)

> Docs: [Placeholders](https://doc-claude.brewcode.app/mods/placeholders/) · [Reminders](https://doc-claude.brewcode.app/mods/reminders/)

**What changed for you**

- The placeholders and reminders tools are less than half their old size when Claude loads them: each description is one or two sentences with its trigger words, and parameter hints are short.
- The detailed rules now come back in the first tool result: the save and remove dialog rules after `list_placeholders`, the time-question rule when `add_reminder` is called without a time. Saving, removing and reminding work as before.

---

## v6.13.10 (2026-12-08)

> Docs: [Placeholders](https://doc-claude.brewcode.app/mods/placeholders/) · [Reminders](https://doc-claude.brewcode.app/mods/reminders/)

**What changed for you**

- The placeholders and reminders mods no longer load their tool schemas into every session: their tools now wait behind tool search, like MCP tools, so their schemas take context only in sessions that use them.
- Claude still finds them when you ask: the reminder tool names "remind me" and "напомни" up front, and the placeholder tools name the `++` prefix up front.

---

## v6.13.9 (2026-11-23)

> Docs: [MD to PDF](https://doc-claude.brewcode.app/brewdoc/skills/md-to-pdf/) · [Context Slim](https://doc-claude.brewcode.app/brewtools/skills/context-slim/) · [Provider Switch](https://doc-claude.brewcode.app/brewtools/skills/provider-switch/) · [semble-setup](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/)

**What changed for you**

- Every Python check the plugins run is now isolated from your project folder, the same fix the publish runner got in v6.13.8: a file there named like a Python module, such as `json.py`, can no longer run during a context-slim backup, a provider check, a Markdown-to-PDF setup or a search-index hash.
- Markdown to PDF still finds packages you installed with `pip install --user`, and installs them from outside your project folder.

---

## v6.13.8 (2026-11-23)

> Docs: [Publish with BrewPage](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- The publishing runner runs its Python checks isolated from your project folder: a file there named like a Python module, such as `hashlib.py`, can no longer run during an archive review, an HTML check or an owner-record update.
- The OpenClaw skill is prepared as ClawHub version 1.1.4 with this fix, and its runner identifies itself as `OpenClaw/1.1.4`.

---

## v6.13.7 (2026-11-22)

> Docs: [Publish with BrewPage](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- The OpenClaw skill is prepared as ClawHub version 1.1.3: it carries the Page data visitor-name tip and the private owner receipts from the last two releases, and its runner identifies itself as `OpenClaw/1.1.3`.
- Nothing else changes: publishing, updates and owner records work as before.

---

## v6.13.6 (2026-11-22)

> Docs: [Publish with BrewPage](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- The Page data recipe now says that an entry's visitor label is not unique: to know who saved what, the page asks a name once, keeps it and saves it with every entry. The name is what the visitor typed.
- Nothing else changes: publishing, updates and owner records work as before.

---

## v6.13.5 (2026-11-20)

> Docs: [Publish with BrewPage](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- The publish runner keeps owner keys and management links in protected files and never prints them. If you decline workspace history, `--no-save --receipt-dir` writes the private receipt to a folder you choose.
- A publish counts as done only when the server answer and the saved receipt agree, and site ZIP checks use the exact paths inside the archive.

---

## v6.13.4 (2026-11-20)

> Docs: [Publish with BrewPage](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- The publish skill now says that its runner adds its private receipt file names to your workspace `.gitignore`, so those receipts stay out of Git.
- Nothing else changes: publishing, updates and owner records work as before.

---

## v6.13.3 (2026-11-20)

> Docs: [Publish with BrewPage](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- The OpenClaw skill keeps the commands of its bundled REST runner in their own short reference, next to the publishing guide, so each part is easier to read and review.
- The skill entry and its guides link the new reference wherever they mention runner commands.

---

## v6.13.2 (2026-11-20)

> Docs: [Publish with BrewPage](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- The OpenClaw skill now says up front that it keeps the private owner key of an anonymous page so you can edit or delete it later, which local files it writes, and that its runner talks only to brewpage.app.
- The publish helper passes only the Git settings it needs when it protects your owner records in a Git workspace.

---

## v6.13.1 (2026-11-19)

> Docs: [Publish with BrewPage](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- Publishing a site now uses the same checked archive settings even when your system has its own ZIP defaults.
- A relative archive path now resolves from the folder where you run the archive helper.

---

## v6.13.0 (2026-11-19)

> Docs: [Publish with BrewPage](https://doc-claude.brewcode.app/brewdoc/skills/publish/) · [Codex CLI placeholder setup](https://github.com/kochetkov-ma/claude-brewcode/blob/v6.13.0/brewmod-placeholders/codex/README.md)

**What changed for you**

- Ask the BrewPage skill for a local draft, publish supplied material as-is, or update a specific publication in place. Updates to page content keep the reader link and saved visitor answers.
- Publish anonymously or choose an authorized account through a compatible BrewPage MCP client. The bundled runner can publish directly when the host lacks a suitable MCP tool and the selected owner is supported.
- Codex CLI users can opt in to a placeholder picker in the Ctrl+G external editor and attach context with the native submit hook.

---

## v6.12.13 (2026-11-17)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- Ask Claude for a form, poll, RSVP or guestbook page and it publishes it ready to save what visitors enter, in one step. Before, you had to turn this on afterwards in the management link.
- You read every answer in the Data tab of the management link, as before.

### brewdoc, skills/brewpage-publish, openclaw/brewpage-publish

#### Features

- **`--state JSON`:** the publish script sends the Page data config with the page (`{"content", "state"}` JSON body) or the site (multipart `state` field); `{}` turns it on with defaults. A value that is not one JSON object, or a JSON/plain-file upload, is refused before anything is uploaded.
- **Skill text:** form, poll, RSVP and "save visitor answers" triggers; a Page data step names the `https://brewpage.app/js/state.js` tag, the templates list and the Data tab. The older two-step note now covers only pages published without page data.

#### Docs

- **Docs page:** `--state` in the command and options, Page data in one step; the MCP install line pins `brewpage-mcp@2.0.0`.

---

## v6.12.12 (2026-11-11)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- Published pages can now save what their visitors enter (game progress, form answers, guestbook messages, votes) with no backend of your own.
- The publish skill explains how: give the page its own address, then turn page data on in the management link's Data tab, where you also read and download what visitors saved.

### brewdoc, skills/brewpage-publish

#### Docs

- **Page data:** a note in `SKILL.md`, the READMEs and the docs page: `state.js` and `bp.state()`, turning page data on (Data tab or owner `PATCH /api/{ns}/{id}/state`), where saving works, storage per page. Same note in the standalone `skills/brewpage-publish` and `openclaw/brewpage-publish` copies.
- **Docs page:** the MCP install line pins `brewpage-mcp@1.19.0`.

---

## v6.12.11 (2026-11-10)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- After publishing, Claude gives you the page link and the management link. The management link is private: anyone who has it can edit or delete the page.
- The owner token still goes to the local history file. Claude shows it when you ask. Neither the token nor the management link is posted publicly (public page, repo, shared channel).
- If the history file cannot be written after the page is already live, you get the link, the management link and the token right away, so the page is never left without them.

### brewdoc, skills/brewpage-publish

#### Fixed

- **`brewpage-run.sh publish`:** after `OK <url>` the script prints `MANAGE: <management link>` when the server returned one. A failed history write prints `FAILED: published but owner token could not be saved securely`, then `URL:`, `MANAGE:` and `OWNER TOKEN:` lines.
- **Skill instructions:** the rule that kept the owner token out of the conversation is replaced by the rule above, in `SKILL.md`, the READMEs and the docs page. Same change in the standalone `skills/brewpage-publish` and `openclaw/brewpage-publish` (`OpenClaw/1.0.10`) copies.
- **Docs page:** the MCP install line pins `brewpage-mcp@1.18.1`.

---

## v6.12.10 (2026-11-05)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- An HTML file in another encoding is no longer refused. It uploads as a file with its bytes untouched. This replaces the refusal added in v6.12.9.
- The standalone `brewpage-publish` skill and its OpenClaw copy now publish `.md` and `.markdown` files as rendered pages, as `brewdoc:publish` does. They used to be stored as raw files.

### brewdoc, skills/brewpage-publish

#### Fixed

- **`brewpage-run.sh publish`:** a non-UTF-8 `.html`, `.htm`, `.md` or `.markdown` file goes by multipart `POST /api/files`. UTF-8 files stay on `POST /api/html`.
- **Markdown paths:** `.md` and `.markdown` match in any letter case. A caller naming `file` with such a path lands on `POST /api/html?format=markdown`.

---

## v6.12.9 (2026-11-05)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- Publishing a `.html` or `.htm` file now gives you a real web page in any namespace, with or without a password. It used to be stored as a file.
- Publishing text that is a whole HTML document (it starts with `<!doctype html` or `<html`) now renders as that page. Any other text is still treated as Markdown.

### brewdoc, skills/brewpage-publish

#### Fixed

- **`brewpage-run.sh probe`:** new type `html-file` for `.html`/`.htm`, any letter case. A `.md` file and every other file keep their route.
- **`brewpage-run.sh publish`:** `html-file` posts to `/api/html?format=html`. A caller naming `file` or `html` with a `.html`/`.htm` path lands on the same route, so the page never reaches `/api/files`.
- **Inline and staged text:** a whole HTML document goes `format=html`, everything else `format=markdown`.
- **Non-UTF-8 HTML files:** refused before upload, because the JSON body would silently replace their bytes.

---

## v6.12.8 (2026-11-02)

> Docs: [Node runtime](https://doc-claude.brewcode.app/mods/overview/#node-runtime) | [brewcode hooks](https://doc-claude.brewcode.app/brewcode/hooks/) | [installation](https://doc-claude.brewcode.app/installation/) | [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/) | [reminders](https://doc-claude.brewcode.app/mods/reminders/)

**What changed for you**

- brewcode and brewtools hooks now find Node.js the same way the mods do, so a runtime outside Claude Code's `PATH` no longer breaks them.
- **Without a usable Node.js, these hooks are skipped silently:** the brewcode session banner and post-compaction re-anchor, and the brewtools HARD wall notice. You get no error, only one line per plugin per UTC day in `<config dir>/logs/brewmod-node.log` (`<config dir>` is `CLAUDE_CONFIG_DIR`, default `~/.claude`). `hardmode-guard` does not use the launcher and is unaffected.
- A hung `node` no longer stalls a hook's lookup: each candidate gets 1 s, then it is killed and the next one is tried.

### brewcode, brewtools, brewmod-placeholders, brewmod-plan-effort, brewmod-reminders

#### Fixed

- **`hooks/run-node.sh`:** byte-identical in all five plugins. brewcode and brewtools `hooks.json` now start every hook through `/bin/sh` and this launcher.
- **Lookup order, first usable wins:** every absolute `PATH` entry; nvm (`$NVM_DIR`, then `~/.nvm`: default alias, then newest compatible install); Volta (`$VOLTA_HOME/bin/node`, then `~/.volta/bin/node`); fnm (roots `$FNM_DIR`, `~/Library/Application Support/fnm`, `${XDG_DATA_HOME:-~/.local/share}/fnm`, `~/.fnm`: `aliases/default`, then newest compatible install in `node-versions`); `/opt/homebrew/bin/node`; `/opt/homebrew/opt/node@*`; `/usr/local/bin/node`; `/usr/local/opt/node@*`; `~/.local/bin/node`.
- **Probe:** 1 s per candidate, then killed and skipped; no overall limit.
- **Versions:** minimum 14.13.1; `X.Y.Z` and `X.Y.Z-suffix` are accepted when the numeric part qualifies.
- **No Node:** exit 0, no output, hook skipped, one log line per plugin per UTC day.

### Release gates

#### Added

- **`validate-release.sh`:** runs the launcher suite and the new `check-hook-targets.mjs`, which fails when a marketplace plugin's `hooks.json` targets a file it does not ship.
- **`check-shards.sh`:** every `node --test` file must also be in the manual Tests workflow.

#### Docs

- The log path now reads `<config dir>/logs/brewmod-node.log` everywhere; `brewmod-reminders` tells you to update through `claude plugin` commands when Node is missing, since `/brewtools:plugin-update` needs Node itself; nvm install hints say nvm must be installed first.

---

## v6.12.7 (2026-11-02)

> Docs: [mods overview](https://doc-claude.brewcode.app/mods/overview/#node-runtime) | [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/) | [reminders](https://doc-claude.brewcode.app/mods/reminders/)

**What changed for you**

- The three mods now find Node.js automatically, including installations managed by nvm, Volta and fnm. Their command hooks need Node.js 14.13.1 or newer.
- If Node.js is missing, too old or unusable, the command hooks skip quietly. An installation hint is recorded in `~/.claude/logs/brewmod-node.log` (`$CLAUDE_CONFIG_DIR/logs/` when that is set) at most once per plugin per day.

### brewmod-placeholders, brewmod-plan-effort, brewmod-reminders

#### Fixed

- **Command hooks:** a shell launcher checks Node.js on `PATH`, then nvm, Volta, fnm and common installation paths, so a runtime outside Claude Code's `PATH` can still run the hook.
- **Regression coverage and docs:** launcher tests cover runtime discovery and quiet skipping; installation and troubleshooting docs explain the minimum runtime and daily diagnostic log.

---

## v6.12.6 (2026-11-02)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/) now names itself to brewpage.app on every request (`ClaudeCode/6.12.6 (+https://brewpage.app)`), and the delete and update commands it shows you carry the same User-Agent. Publishing works as before.
- Safer local history: the owner-token file is created private and checked to be ignored by Git before anything uploads; a failed check stops the publish instead of carrying on.
- Site uploads send exactly what you approved: a directory is copied to a private snapshot before packing, approval is tied to the reviewed archive bytes, unusual file paths are quoted safely, and a cancelled pack leaves nothing behind.

### brewdoc

#### Fixed

- **publish:** one `BP_UA` in `scripts/brewpage-lib.sh` is sent by every curl (`bp_post` creates, `limits`, sites; the duplicate sites header is gone); the history-file header, `SKILL.md`, READMEs and the docs page show it on DELETE/PUT/limits commands. `bump-version.sh` keeps `ClaudeCode/<version>` in step with the release. Same change in the standalone `skills/brewpage-publish` (`ClaudeCode/6.12.6`) and `openclaw/brewpage-publish` (`OpenClaw/1.0.9`) copies.
- **publish:** history is created mode 600, its Git ignore protection is verified as effective, failed Git safety checks and unanswered privacy choices fail closed, and merge capabilities the user does not own are never saved.
- **publish:** directory input is snapshotted before packing, archive approval is bound to the reviewed bytes, multipart upload paths are quoted, and cancelled packs are cleaned up.

#### Changed

- **publish:** docs describe history safety, privacy choices, profile retention limits, the current owner hosting API, and that a body `format` on `/api/html` is honoured and wins over the query.

---

## v6.12.5 (2026-10-25)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/) no longer promises an in-place update for every publication. Old publications (made before 5 October 2026) are read-only and answer `409 OLD_PUBLICATION_READ_ONLY`; the skill now says to publish anew and report the new URL and owner token. Newer publications still update in place.
- The namespace question now spells out what `public` gives you (public pages, sites and files are listed in the public gallery and the sitemap, so Google, Bing and AI search can find and index them: for anything meant to be found or shared) and that anyone can read it, so no secrets or personal data. Private stays the default: unlisted and not indexed, but the link still opens it.

### brewdoc

#### Fixed

- **publish:** the history-file header (types now include `files`) and the "Update a site" note state: Old publications (made before 5 October 2026) are read-only: `409 OLD_PUBLICATION_READ_ONLY`; publish anew; report the new URL and owner token. Same change in the standalone `skills/brewpage-publish` and `openclaw/brewpage-publish` copies, the OpenClaw README and the docs page. Scripts still only `POST`; no new commands.

#### Changed

- **publish:** Step 4 namespace question (all three copies), READMEs and the docs page describe `public` with its benefits (including the brewpage.app domain address for public pages) and its read-by-anyone warning, and private (default) briefly. The OpenClaw copy now defaults to the suggested private slug like the other copies (it defaulted to `public`) and adds the unlisted-link hint after a private publish.

---

## v6.12.4 (2026-10-25)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/) checks that `zip` and `unzip` are installed by looking them up on `PATH` instead of running them, so skill security scanners (ClawHub) no longer read the check as shell execution.
- Publishing works exactly as before: the `zip`/`unzip` runs that build and verify the archive are unchanged.

### brewdoc

#### Fixed

- **publish:** `scripts/publish.mjs` `requireTool()` resolves the binary on `PATH` (`fs.accessSync` X_OK, regular file, `PATHEXT` on Windows) instead of `spawnSync(bin, ['-h'])`; same `<tool> required` failure. Same change in the standalone `skills/brewpage-publish` and `openclaw/brewpage-publish` copies (OpenClaw skill 1.0.3 on ClawHub). The `zip`/`unzip` runs that build and verify the archive are unchanged.

---

## v6.12.3 (2026-10-25)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- After a publish, [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/) adds an optional sign-in line for [account.brewpage.app](https://account.brewpage.app) (free, Google or any email). A profile lets you manage publications and token history, extend publication retention up to 90 days, and optionally mint owner tokens without an expiry. Publications still expire.
- Publishing still needs no account, and Claude never asks you to sign in.

### brewdoc

#### Changed

- **publish:** Step 7 success output (page and site) adds the optional `account.brewpage.app` sign-in line after the owner-token line; the skill mentions it only as optional and never asks the user to sign in. Same change in the standalone `skills/brewpage-publish` and `openclaw/brewpage-publish` copies and all three READMEs. Scripts unchanged.

---

## v6.12.2 (2026-10-23)

> Docs: [hook-creator](https://doc-claude.brewcode.app/brewcode/agents/hook-creator/) | [skill-creator](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/) | [agent-creator](https://doc-claude.brewcode.app/brewcode/agents/agent-creator/) | [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/) | [agents](https://doc-claude.brewcode.app/brewcode/skills/agents/) | [skills](https://doc-claude.brewcode.app/brewcode/skills/skills/) | [brewcode overview](https://doc-claude.brewcode.app/brewcode/overview/) | [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/) | [reminders](https://doc-claude.brewcode.app/mods/reminders/)

**What changed for you**

- The hook, skill, agent and mod authoring agents now follow Claude Code 2.1.309. [hook-creator](https://doc-claude.brewcode.app/brewcode/agents/hook-creator/) picks where a hook belongs (settings, plugin, skill or agent frontmatter, mod) and no longer suggests an inject-context template that auto-approves the tool call.
- [skill-creator](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/) validation catches three more mistakes: `SKILL.md` not starting with `---` on line 1, an unquoted description with `: ` or ` #` (warning), and a name with a trailing or double hyphen.
- [agent-creator](https://doc-claude.brewcode.app/brewcode/agents/agent-creator/) knows which permission mode a subagent really gets, and [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/) reads references re-checked on 2.1.309. See the [agents skill](https://doc-claude.brewcode.app/brewcode/skills/agents/).
- The three brewcode mods ([placeholders](https://doc-claude.brewcode.app/mods/placeholders/), [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/), [reminders](https://doc-claude.brewcode.app/mods/reminders/)) start their bundled hook scripts without a shell. Nothing changes in how they behave.

### brewcode

#### Changed

- **hook-creator:** reference version 2.1.309; new "Where and when" table (goal -> declaration location -> hook type); declaration-locations matrix in `hooks-types-config.md`; `args: []` selects exec form for a directly executable script; the PreToolUse inject-context template drops `permissionDecision: allow`; refs `hooks-events`, `hooks-io-contract`, `hooks-env`, `hooks-changes` re-verified.
- **skill-creator / `validate-skill.sh`:** new checks: opening `---` must be line 1 (fail), name must be `a-z`/`0-9` words joined by single hyphens (fail on trailing or double hyphen), unquoted description holding `: ` or ` #` (warning); `${CLAUDE_EFFORT}` recognized as a load-time substitution token; refs `frontmatter-fields`, `execution-model`, `activation-and-troubleshooting`, `design-patterns` re-verified.
- **agent-creator:** subagent `permissionMode` matrix (the main session's mode decides), fork mode on by default in the terminal since 2.1.232 and in `-p`, SDK, desktop and VS Code since 2.1.302, empty `tools:` launches with no tools; changes table extended to 2.1.309; known-issues rows for a file without `name` or without `---` on line 1, the 15,000-token description warning and agent hot-reload.
- **mod-creator:** refs `verified_on` 2.1.309; `mods-patterns` documents the `.state/` rendezvous (old cache dir kept 14 days, new root starts empty after `/reload-plugins`) and the exec-form hook example.

### brewmod-placeholders

#### Changed

- **hooks.json:** bundled command hooks use exec form (`"command": "node"` plus `"args": ["${CLAUDE_PLUGIN_ROOT}/hooks/inject.mjs"]`) instead of a shell string. No behaviour change.

### brewmod-plan-effort

#### Changed

- **hooks.json:** bundled command hooks use exec form (`"command": "node"` plus `"args": ["${CLAUDE_PLUGIN_ROOT}/hooks/mode.mjs"]`) instead of a shell string. No behaviour change.

### brewmod-reminders

#### Changed

- **hooks.json:** bundled command hooks use exec form (`"command": "node"` plus `"args": ["${CLAUDE_PLUGIN_ROOT}/hooks/remind.mjs"]`) instead of a shell string. No behaviour change.

## v6.12.1 (2026-10-22)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- The [publish docs](https://doc-claude.brewcode.app/brewdoc/skills/publish/) now say how BrewPage compares with GitHub Pages, Netlify Drop, Tiiny Host and others: see [brewpage.app/compare](https://brewpage.app/compare).
- BrewPage needs no account and keeps pages for 1 to 30 days. The standalone `skills/brewpage-publish` and `openclaw/brewpage-publish` copies carry the same [publish docs](https://doc-claude.brewcode.app/brewdoc/skills/publish/) link.

### brewdoc

#### Changed

- **publish:** the docs link the BrewPage comparison hub. Same change in the standalone `skills/brewpage-publish` and `openclaw/brewpage-publish` copies.

## v6.12.0 (2026-10-22)

> Docs: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

**What changed for you**

- `/brewdoc:publish` knows BrewPage's upload limits (25 MB per request; a site holds 200 files, 5 MB per file, 20 MB total) and looks up the current values before it publishes a big site. Ask it, or run `curl -s https://brewpage.app/api/limits`. See [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/).
- A site's entry page is picked the way the server picks it: root `index.html`, else the shallowest page. `--entry <file>` overrides it.
- The root `.well-known/` folder is kept in the upload, extension-less files included (for example `apple-app-site-association`). Other hidden files and system files such as `.DS_Store` are dropped.
- A rejected upload shows the server's reason (`HTTP <status>: <message>`). After a successful upload, the server's `NOTICE:` lines say what it skipped or adjusted.

### brewdoc

#### Changed

- **publish:** `limits` is a read-only lookup of the server's current values, run by the skill for a big site; pre-checks drop system and hidden entries, keep the root `.well-known/` (extension-less files included) and require at least one `.html`; entry by the server rule (`--entry` > root `index.html` > shallowest `.html`); `FAILED:` carries the HTTP status and message, `NOTICE:` lines follow an `OK` line. Same change in the standalone `skills/brewpage-publish` and `openclaw/brewpage-publish` copies.

## v6.11.1 (2026-10-21)

> Docs: [reminders](https://doc-claude.brewcode.app/mods/reminders/)

**What changed for you**

- Type `**?` to see every reminder by state: fired, running, waiting, someday and the 10 newest closed, each row tagged `project` or `global`. See [pick and run](https://doc-claude.brewcode.app/mods/reminders/) and [watch it work](https://doc-claude.brewcode.app/mods/reminders/#demo).
- Plain `**` always ends with a `**?  all reminders · project + global` row, and says `no reminders · ask Claude "remind me ..."` when there are none, so an empty list no longer looks like a broken picker.
- Press Enter on a bare `**` or `**?` in the terminal to print the full list without a Claude turn.
- The `keepDays` setting is gone from `/config`: closed reminders are kept 30 days.

![Claude Code terminal: the reminders band with the new footer, **? lists every reminder by state with project tags, then **1 runs the fired one](https://brewcode.app/mods/reminders.gif)

### brewmod-reminders

#### Added

- **`**?` picker:** sections with counts (fired `**N`, running, waiting, someday, unreadable, history capped at 10 plus `+N more · /remind history`); open rows insert `**<id>`, an id open in both folders inserts `**project:<id>` / `**global:<id>`. Band footer: `** to pick · **? all · /remind snooze · done`.
- **bare Enter:** `**` prints `/remind all`, `**?` adds the history; terminal prompts only, Remote Control and SDK prompts pass through to Claude. The prompt box keeps keys typed right after Enter.

#### Changed

- **settings:** `/config` rows are `prefix`, `cooldownMinutes`, `notify`; closed reminders are deleted after 30 days (with `git` set in `.claude/reminders.json`, Claude is asked to delete and commit expired project files).

## v6.11.0 (2026-10-21)

> Docs: [reminders](https://doc-claude.brewcode.app/mods/reminders/) | [mods overview](https://doc-claude.brewcode.app/mods/overview/) | [installation](https://doc-claude.brewcode.app/installation/) | [FAQ](https://doc-claude.brewcode.app/faq/) | [quick start](https://doc-claude.brewcode.app/quickstart/) | [full setup](https://doc-claude.brewcode.app/full-setup/) | [recommended flow](https://doc-claude.brewcode.app/recommended-flow/) | [license](https://doc-claude.brewcode.app/license/) | [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) | [skill-creator](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/) | [hook-creator](https://doc-claude.brewcode.app/brewcode/agents/hook-creator/) | [agent-creator](https://doc-claude.brewcode.app/brewcode/agents/agent-creator/) | [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/) | [getting started](https://doc-claude.brewcode.app/getting-started/) | [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/)

**What changed for you**

- New mod `brewmod-reminders`: say "remind me tomorrow at 9 to check the prod logs" (or type `/remind <your words>`) and the reminder is saved at once as a Markdown file in your repo, so it survives the session. A reminder with no time gets one question, "When should it fire?"; "someday" keeps it undated. See [reminders](https://doc-claude.brewcode.app/mods/reminders/) and [watch it work](https://doc-claude.brewcode.app/mods/reminders/#demo).
- The band above the prompt shows only reminders that have fired, at most 3 numbered rows: press `1`-`3` on an empty prompt, or type `**` to pick (`**1` runs the first), then Enter. An action reminder (`▶`) is run by Claude and closed with a one-line result; a note (`✎`) is only shown and closed; a someday item never fires and appears only when you ask (`/remind all`, `/remind someday`, the `**` picker).
- Claude opens its reply to your next prompt with one line about what fired, at most once per hour (a newly fired reminder is mentioned at once). Nothing runs unasked, and headless runs (`claude -p`, CI) get no offer. An open session also shows a toast and a desktop alert when a reminder fires.
- Install it with `claude plugin marketplace update claude-brewcode && claude plugin install brewmod-reminders@claude-brewcode` (Claude Code 2.1.301 or newer), or let `/brewtools:plugin-update` offer it. The update command now covers the third mod too: see [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/).
- The expert agents (`skill-creator`, `hook-creator`, `agent-creator`, `mod-creator`) know the skill-scoped hooks of Claude Code 2.1.306 and the current mod reference, so skills, hooks and mods they build match it.

![Claude Code terminal: say remind me in 1 min to run the test suite, it is saved at once; when it fires the band shows 1 fired, Claude opens its reply with one line about it, pick it with **1, Claude runs the tests and closes it](https://brewcode.app/mods/reminders.gif)

### brewmod-reminders

#### Added

- **band and offer:** band header `reminders · N fired`, keys `1`-`3`; nothing fired, no band. The toast and, with `notify` on, the desktop alert (terminals with a notification channel) arrive within about a minute of the due time. Claude's one line repeats at most once per `cooldownMinutes`.
- **kinds and pick:** a missing `kind:` reads as action; someday is `someday_<slug>.md` with `due: none`. `**<id>` runs an item by id, `**1 only the last hour` adds your words; the prefix is configurable.
- **/remind and tools:** saves at once, no preview. `/remind` prints the fired reminders; `all [project|global] [today|tomorrow|week|+Nd|+Nw|until YYYY-MM-DD]`. `history`, `someday`, `done`, `cancel`, `snooze`, `reopen` act directly; `run`, `edit` and other text go to Claude. `add_reminder`, `list_reminders` and `update_reminder` write without a permission prompt.
- **scopes and config:** `project` (default, `<project>/.claude/scheduled/`) and `global` (`${CLAUDE_CONFIG_DIR:-~/.claude}/reminders/`, never put in git). `/config` rows: `prefix` (`**`), `cooldownMinutes` (60), `notify` (on), `keepDays` (30, closed items are then deleted). `.claude/reminders.json` `{"git": "off" | "commit" | "commit-push"}` (default `off`) tells Claude to commit only that item file; the mod never runs git.
- **safety:** a claim stops a second open session from running the same item (6 h TTL); `claude -p`, CI, the SDK, subagents and `/`-prefixed prompts get no offer; proven live on a Team seat with Claude Code 2.1.306. Details: [reminders](https://doc-claude.brewcode.app/mods/reminders/).

### brewcode

#### Changed

- **skill-creator, hook-creator, agent-creator:** carry the skill-scoped hooks facts of 2.1.306: a `hooks:` block in `SKILL.md` lives for the rest of the session, `once: true` works only in skills, and `${CLAUDE_SKILL_DIR}` and a braced `${CLAUDE_PLUGIN_ROOT}` are not substituted in hook commands, so write `"$CLAUDE_PLUGIN_ROOT"`. See [skill-creator](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/), [hook-creator](https://doc-claude.brewcode.app/brewcode/agents/hook-creator/) and [agent-creator](https://doc-claude.brewcode.app/brewcode/agents/agent-creator/).
- **mod-creator and mods references:** refreshed to Claude Code 2.1.306 with the official Mods reference cited, the Team-seat live evidence and the mod-load floors. See [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/).

### brewtools

#### Changed

- **plugin-update:** knows `brewmod-reminders`: it updates it with the other mods, offers it once when missing, and its manual chain lists it. The release train is now 7 packages: brewcode, brewdoc, brewtools, brewui and the mods `brewmod-placeholders`, `brewmod-plan-effort`, `brewmod-reminders`. See [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/).

---

## v6.10.0 (2026-10-17)

> Docs: [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [mods overview](https://doc-claude.brewcode.app/mods/overview/) | [recommended flow](https://doc-claude.brewcode.app/recommended-flow/) | [getting started](https://doc-claude.brewcode.app/getting-started/) | [installation](https://doc-claude.brewcode.app/installation/) | [quick start](https://doc-claude.brewcode.app/quickstart/) | [full setup](https://doc-claude.brewcode.app/full-setup/) | [FAQ](https://doc-claude.brewcode.app/faq/) | [license](https://doc-claude.brewcode.app/license/) | [brewcode agents](https://doc-claude.brewcode.app/brewcode/agents/) | [setup-upgrader](https://doc-claude.brewcode.app/brewcode/agents/setup-upgrader/) | [brewcode overview](https://doc-claude.brewcode.app/brewcode/overview/) | [brewcode skills](https://doc-claude.brewcode.app/brewcode/skills/) | [convention-setup](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/) | [semble-setup](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/) | [setup-status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/) | [superreview-setup](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/) | [teams-setup](https://doc-claude.brewcode.app/brewcode/skills/teams-setup/) | [brewdoc skills](https://doc-claude.brewcode.app/brewdoc/skills/) | [docsync-setup](https://doc-claude.brewcode.app/brewdoc/skills/docsync-setup/) | [memory-sync-setup](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/) | [my-claude](https://doc-claude.brewcode.app/brewdoc/skills/my-claude/) | [brewtools overview](https://doc-claude.brewcode.app/brewtools/overview/) | [brewtools skills](https://doc-claude.brewcode.app/brewtools/skills/) | [agent-deadline-setup](https://doc-claude.brewcode.app/brewtools/skills/agent-deadline-setup/) | [agent-return-setup](https://doc-claude.brewcode.app/brewtools/skills/agent-return-setup/) | [agent-router-setup](https://doc-claude.brewcode.app/brewtools/skills/agent-router-setup/) | [manager-setup](https://doc-claude.brewcode.app/brewtools/skills/manager-setup/) | [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) | [task-board-setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/)

**What changed for you**

❗ **Update Claude Code first:** the mods need Claude Code 2.1.301 or newer. Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`.

- `/brewtools:plugin-update` now does the whole update in one run: it updates every installed plugin and mod without asking, prints versions before and after, what changed for you and the next steps, and asks once whether to install the mods and plugins you are missing (`brewmod-placeholders` first). See [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) and [watch the whole update run](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/#demo).
- New: `/brewcode:setup-status upgrade` brings the setups generated in a project up to date in one run. After the update and `/reload-plugins`, type it in each project: it upgrades every stale setup it may run for you, one subagent at a time, stops at the first problem, never commits, and lists the few commands left for you. Approve the prompts for its writes into `.claude/` (asked in `default` and `acceptEdits` mode, denied in `dontAsk`). See [setup-status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/).
- New: `/brewdoc:my-claude refresh` regenerates the installation guides that are older than your brewdoc, asks nothing and keeps the old files; the guide now also lists your installed plugins and mods. See [my-claude](https://doc-claude.brewcode.app/brewdoc/skills/my-claude/).
- New recording of `brewmod-placeholders`: pick `++r`, read the band, send, and the review finds database bugs; then add `++db` in one line and use it with `++m` in plan mode. Watch it at [#demo](https://doc-claude.brewcode.app/mods/placeholders/#demo).
- Every skill, agent and hook entry file now carries an MIT license marker, and each plugin ships its `LICENSE`. Reuse keeps the copyright notice and credits the project: see the [license](https://doc-claude.brewcode.app/license/).

![Claude Code terminal: ++r from the placeholder list, the band shows the text Claude receives, the review finds three DB bugs, then ++db is saved and used with ++m in plan mode](https://brewcode.app/mods/placeholders.gif)

### brewcode

#### Added

- **setup-upgrader:** an internal agent that `/brewcode:setup-status upgrade` spawns, one per stale setup. It runs that setup's own `upgrade` without questions, writes only inside the setup's own paths and makes no git write. brewcode ships 7 agents, the four plugins 10. See [setup-upgrader](https://doc-claude.brewcode.app/brewcode/agents/setup-upgrader/).
- **setup-status upgrade:** a second mode next to `report`, the default. After each agent it re-checks the setup: the re-check is the verdict, not the agent's claim. It runs one upgrade per team and per installed scope and lists the commands left to you in stage order, with a reason per row. `install`, `enable`, `uninstall`, `purge`, `--force` and a re-copy over an edited file are never run for you; a disabled setup whose files differ from the plugin's copy is listed as "diff it first". When the session still runs an older brewcode than the one installed, it prints `RELOAD-NEEDED loaded=X installed=Y scope=S`, refuses to upgrade and asks you to run `/reload-plugins` first. See [setup-status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/).
- **--unattended:** the flag `setup-status upgrade` passes to ten setups, all but `convention-setup` (here `semble-setup`, `superreview-setup`, `teams-setup`). Nothing is asked: every question takes its decline branch and the item stays pending, and nothing is committed. `teams-setup` runs only its plumbing (migration, re-copied scripts, restamp, verify); tuning stays interactive. `superreview-setup` promotes its new `.template-baseline/` only when nothing is pending and `validate` passes; otherwise the new templates stay staged and the run ends `partial`.

#### Fixed

- **scope check:** the check that `setup-status upgrade` runs around every row (shipped with `teams-setup`, `task-board-setup` and `memory-sync-setup`) now sees new files under `.claude/` even when a global gitignore ignores that folder; before, a write there went unnoticed. It also ignores the runtime files that hooks, Claude Code and other sessions write there (`logs/`, `plans/`, `reports/`, `tmp/`, `worktrees/`, `settings.local.json` and similar), so they no longer count as a write outside the setup.
- **teams-setup:** `upgrade`, `enable` and `disable` restamp the `team.md` header together with the cells `verify` checks against it (the `Agent defaults` date and version, the `intent-guard` row), so `verify` passes right after. Team and agent names with accented letters are rejected on every shell, including bash 3.2 under a UTF-8 locale.

### brewtools

#### Added

- **--unattended:** `agent-deadline-setup`, `agent-return-setup`, `agent-router-setup`, `manager-setup` and `task-board-setup` take the flag `setup-status upgrade` sets. The three `agent-*` setups skip a setup you uninstalled (its config is kept) and a `settings.json` that is invalid, and say which. `agent-deadline-setup` and `agent-return-setup` need exactly one of `project` or `global` in the prompt, else they skip with `no scope token`. `manager-setup` skips with `no wall installed`. `task-board-setup` reports `partial` when it leaves edits for you.

#### Changed

- **plugin-update modes:** `update` (default), `check` and `all`. The old default `interactive` mode, with its question per phase, the optional token-cost table and the auto-update and prune questions are gone; the report prints the auto-update hint instead. `update` updates every outdated plugin and mod in every scope without asking, and asks only when offers exist. `check` changes nothing and asks nothing. `all` is `update` plus every offer, the rows of other marketplaces and a `claude plugin prune` of orphaned auto-installed dependencies (once per installed scope), without asking.
- **plugin-update report:** a title (`brewcode updated: N of M components`, `brewcode is current` or a failure count), a table of versions before and after per plugin and mod, `What changed for you` from the `RELEASE-NOTES.md` of your local marketplace copy (3 bullets per version, 10 in total, never the network) and numbered next steps: `/reload-plugins` first, then `/brewcode:setup-status upgrade` (in every project listed), then `/brewdoc:my-claude refresh` when an installation guide is out of date. When that copy has no notes for the newest versions, the report says `Notes for versions after X are not in your local marketplace copy yet` and links the release notes.
- **plugin-update offers:** one question at most, two questions in it: `Install the missing mods?` (`brewmod-placeholders` first; a user of the old codewords sees that it replaces them) and `Install the missing plugins?` (up to 3, else `Install all N`), each with `Skip`. Mods are offered only on Claude Code 2.1.301 or newer; below it, or when its version cannot be read, a line says to update Claude Code first. It never runs `/reload-plugins`, installs a mod outside the offer or patches settings.
- **plugin-update, offline and failures:** when the latest versions cannot be read, the title is `latest versions unknown (offline?)` (`check`: `check: latest versions unknown`) and the cells say `latest unknown`, never `is current`. A failed marketplace refresh or prune prints a red line, an unreadable plugin list gives `update result unknown (plugin list unreadable)` with `not verified` cells, and an install whose project folder is gone shows `orphan install` and does not count as failed.

#### Fixed

- **manager-setup:** `purge` in a project without `.claude/` reports that nothing existed and succeeds; before, it waited five seconds on a lock it could not create and then aborted.
- **task-board-setup:** the leftover-placeholder check scans only the 15 files the generator emits, so task cards that quote `${{ secrets.X }}` no longer fail `install` or `upgrade`.

### brewdoc

#### Added

- **my-claude refresh:** `/brewdoc:my-claude refresh` (also `update`, `regenerate`) regenerates each guide that is older than the installed brewdoc, has no version or still holds unfilled `{...}` placeholders, into a new dated file with its INDEX row updated and the old file kept. It asks nothing. Research guides are regenerated only when you name their slug; guides whose file is gone are only reported; with nothing stale it writes nothing.
- **my-claude guide:** the internal guide has a "Plugins and mods" section from `claude plugin list --json` (mods first, `brewmod-placeholders` first), a Summary row and a "Keeping this current" section with the four update commands.
- **--unattended:** `docsync-setup` and `memory-sync-setup` take the flag `setup-status upgrade` sets. `docsync-setup` skips with `not installed` or `wrapped by <launcher>` and upgrades a disabled install without enabling it.

### brewmod-placeholders

#### Changed

- **docs:** the README embeds the new recording under `#demo`.

### repo

#### Added

- **license:** `SKILL.md` frontmatter carries `license: MIT`; agents, hook scripts (also the hook assets a setup copies into a project) and the mods' hook modules carry an SPDX and copyright comment; each plugin and mod ships its `LICENSE`. Validate fails a file without its marker. License lines alone never make `/brewcode:setup-status` call an installed hook copy modified. The README License section names the copyright holder.
- **recordings:** `placeholders.gif` re-recorded from a new story; new light and dark `hub-mini` GIFs with stills for reduced motion, shown in the README through a `<picture>`, with the full `hub.gif` one link away; `plan-effort-bottle.gif` re-rendered; `placeholders-full-text-bottle.gif` removed; new `update-flow.gif` (with a still) of a real update from 6.9.6 to 6.10.0: `/brewtools:plugin-update`, `/reload-plugins`, then `/brewcode:setup-status upgrade`, at `https://doc-claude.brewcode.app/brewmods/update-flow.gif`.

#### Changed

- **update chain:** the README, UPDATE.md and the update prompt in each GitHub release describe the chain `/brewtools:plugin-update`, `/reload-plugins`, then `/brewcode:setup-status upgrade` in each project. UPDATE.md tells an LLM to use the "What changed for you" part of the plugin-update report, and that the file grants no permission to run a skill: both commands run only when the user's message names them, otherwise the user types them.

### docs

#### Added

- **pages:** the `setup-upgrader` page, listed under brewcode agents in the navigation, and a rewritten `setup-status` page: report and upgrade, the left-to-you table and how the upgrade stays safe.

#### Changed

- **update chain:** the FAQ shows the four update commands as a table; the installation, getting started, quick start, full setup and Recommended flow pages, the plugin READMEs and the pages of the changed commands describe the new commands, and the agent counts follow.

### docs site

#### Changed

- **update prompt and notice:** the install prompt in update mode for `all`, `brewcode`, `brewdoc` and `brewtools` ends with `/reload-plugins`, then asks you to type `/brewcode:setup-status upgrade` in each project (the model is told not to run it); the update notice at the bottom of a page shows the same chain.
- **mods overview:** the page shows the small hub GIF under `#demo`.

---

## v6.9.6 (2026-10-16)

> Docs: [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/) | [mods overview](https://doc-claude.brewcode.app/mods/overview/) | [recommended flow](https://doc-claude.brewcode.app/recommended-flow/) | [getting started](https://doc-claude.brewcode.app/getting-started/) | [installation](https://doc-claude.brewcode.app/installation/) | [quick start](https://doc-claude.brewcode.app/quickstart/) | [full setup](https://doc-claude.brewcode.app/full-setup/) | [FAQ](https://doc-claude.brewcode.app/faq/) | [license](https://doc-claude.brewcode.app/license/) | [brewcode agents](https://doc-claude.brewcode.app/brewcode/agents/) | [agent-creator](https://doc-claude.brewcode.app/brewcode/agents/agent-creator/) | [bash-expert](https://doc-claude.brewcode.app/brewcode/agents/bash-expert/) | [bc-rules-organizer](https://doc-claude.brewcode.app/brewcode/agents/bc-rules-organizer/) | [hook-creator](https://doc-claude.brewcode.app/brewcode/agents/hook-creator/) | [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/) | [skill-creator](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/) | [brewcode hooks](https://doc-claude.brewcode.app/brewcode/hooks/) | [brewcode overview](https://doc-claude.brewcode.app/brewcode/overview/) | [brewcode skills](https://doc-claude.brewcode.app/brewcode/skills/) | [agents skill](https://doc-claude.brewcode.app/brewcode/skills/agents/) | [convention-setup](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/) | [e2e](https://doc-claude.brewcode.app/brewcode/skills/e2e/) | [review](https://doc-claude.brewcode.app/brewcode/skills/review/) | [rules](https://doc-claude.brewcode.app/brewcode/skills/rules/) | [semble-setup](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/) | [setup-status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/) | [teams-setup](https://doc-claude.brewcode.app/brewcode/skills/teams-setup/) | [brewdoc overview](https://doc-claude.brewcode.app/brewdoc/overview/) | [brewdoc skills](https://doc-claude.brewcode.app/brewdoc/skills/) | [docsync-setup](https://doc-claude.brewcode.app/brewdoc/skills/docsync-setup/) | [md-to-pdf](https://doc-claude.brewcode.app/brewdoc/skills/md-to-pdf/) | [memory-sync-setup](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/) | [my-claude](https://doc-claude.brewcode.app/brewdoc/skills/my-claude/) | [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/) | [brewtools agents](https://doc-claude.brewcode.app/brewtools/agents/) | [deploy-admin](https://doc-claude.brewcode.app/brewtools/agents/deploy-admin/) | [ssh-admin](https://doc-claude.brewcode.app/brewtools/agents/ssh-admin/) | [text-optimizer](https://doc-claude.brewcode.app/brewtools/agents/text-optimizer/) | [brewtools overview](https://doc-claude.brewcode.app/brewtools/overview/) | [prompt-injection](https://doc-claude.brewcode.app/brewtools/prompt-injection/) | [agent-deadline-setup](https://doc-claude.brewcode.app/brewtools/skills/agent-deadline-setup/) | [agent-return-setup](https://doc-claude.brewcode.app/brewtools/skills/agent-return-setup/) | [agent-router-setup](https://doc-claude.brewcode.app/brewtools/skills/agent-router-setup/) | [context-slim](https://doc-claude.brewcode.app/brewtools/skills/context-slim/) | [deploy](https://doc-claude.brewcode.app/brewtools/skills/deploy/) | [manager-setup](https://doc-claude.brewcode.app/brewtools/skills/manager-setup/) | [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) | [secrets-scan](https://doc-claude.brewcode.app/brewtools/skills/secrets-scan/) | [ssh](https://doc-claude.brewcode.app/brewtools/skills/ssh/) | [task-board-setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/) | [text-human](https://doc-claude.brewcode.app/brewtools/skills/text-human/) | [text-optimize](https://doc-claude.brewcode.app/brewtools/skills/text-optimize/) | [brewui agents](https://doc-claude.brewcode.app/brewui/agents/) | [brewui overview](https://doc-claude.brewcode.app/brewui/overview/) | [brewui skills](https://doc-claude.brewcode.app/brewui/skills/)

**What changed for you**

❗ **Update Claude Code first:** the mods need Claude Code 2.1.301 or newer. Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`.

- On a small terminal the `brewmod-placeholders` band no longer pushes the top of your screen out of view: at 80x24 it waits until the suggestion list has closed before it grows. See [prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/).
- The demo recordings of both mods are new: real Claude Code screens, terminal only, usage first. The placeholders recording goes from typing `++` to sending `++r`, then saves your own placeholder and shows plan mode and `++/`. Link someone straight to a recording: [placeholders](https://doc-claude.brewcode.app/mods/placeholders/#demo), [full text](https://doc-claude.brewcode.app/mods/placeholders/#full-text-demo), [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/#demo).
- New [Recommended flow](https://doc-claude.brewcode.app/recommended-flow/) page: five steps from install to a reviewed, shared change. [UPDATE.md](https://github.com/kochetkov-ma/claude-brewcode/blob/main/UPDATE.md) holds the install and update steps for you and for an LLM, and [llms.txt](https://doc-claude.brewcode.app/llms.txt) indexes the docs for LLMs.
- Every GitHub release now ends with a copy-paste prompt that updates you to the latest release and explains what changed since the version you had. Update commands take one plugin name per call: `claude plugin update` ignores a second name without an error.
- `brewmod-placeholders`, the flagship mod, is listed first wherever the two mods appear: README, docs navigation, marketplace, install and update commands. The README and the docs pages are rewritten in plainer language, and wrong counts and claims found in review are corrected.

![Claude Code terminal, real session: typing ++ opens the placeholder list, Tab inserts ++r, the band shows the lines Claude receives and Enter sends; /placeholders saves your own placeholder, then plan mode](https://brewcode.app/mods/placeholders.gif)

Update: `/brewtools:plugin-update`, or the update prompt at the end of the [release page](https://github.com/kochetkov-ma/claude-brewcode/releases/tag/v6.9.6).

More: [prompt placeholders on brewcode.app](https://brewcode.app/mods/placeholders/) · [Recommended flow](https://doc-claude.brewcode.app/recommended-flow/)

### brewmod-placeholders

#### Fixed

- **band at 80x24:** the band waits for the typeahead menu to close before it grows. A menu that closes on a token the typeahead still answers (`++r?`) stays counted as open until that answer arrives, then the real focus goes out. Before, the band grew under the menu's last rows and the top of a 24-row screen scrolled away for good.
- **band hold:** after the typeahead menu closes, the band keeps its small, menu-capped layout only until the mod's own empty typeahead answer arrives, or for at most 300 ms. A history recall (Up) shows the full band at once, Esc followed by a caret move onto a token no longer leaves the band small, and undo keeps the hold; in bash (`!`) mode the band stays small, because the mod cannot see that mode.

#### Changed

- **docs:** the page and the README carry the new recordings under the stable anchors `#demo` and `#full-text-demo`; the README opens with a looping ASCII fermenter. The page's codewords notice links to Install instead of repeating the command, and "Update Claude Code first" sits above the install command.

### brewmod-plan-effort

#### Changed

- **docs:** the page and the README carry the new recording under `#demo`, with "Update Claude Code first" and a restart step above the install command; the README opens with a looping ASCII fermenter. "Good to know" is a plain section instead of a Callout.

### brewcode

#### Fixed

- **setup-status:** the wording says which setup skills spawn subagents: `convention-setup`, `teams-setup`, `superreview-setup`, `memory-sync-setup` and `task-board-setup` fan out, `agent-deadline-setup`, `agent-return-setup` and `agent-router-setup` spawn a `hook-creator`, and `semble-setup`, `docsync-setup` and `manager-setup` spawn none (it said every setup skill fans out subagents).
- **agent-creator:** a long Bash call runs up to `BASH_MAX_TIMEOUT_MS`, 10 minutes by default (it said 25 minutes).

### brewdoc

#### Fixed

- **publish:** the namespace and file-path checks now reject uppercase and accented letters such as `My` and `é` on macOS with a UTF-8 locale, the same as on Linux; bash 3.2 there used to let them through. A test pins this under `en_US.UTF-8`.

### brewtools

#### Changed

- **plugin-update:** it lists and updates `brewmod-placeholders` before `brewmod-plan-effort`; it still never installs a mod. Its README updates one name per call.

#### Fixed

- **fetch-latest-versions.sh:** the release-tag fallback makes one `gh` call per run instead of up to 6 (the cached tag was lost in a subshell); the new `suite-fetch-fallback.mjs` pins it.

### repo

#### Added

- **UPDATE.md:** install and update steps for you and for an LLM, what to tell the user after an update, and first steps in a project. After `claude update` the LLM stops and asks you to restart Claude Code and paste the prompt again.
- **Recommended flow:** the page `/recommended-flow/` (five steps, diagram, one task from start to finish), listed under Introduction in the docs navigation, plus a README section.
- **llms.txt:** `web/docs/public/llms.txt`, an index of the docs for LLMs with the Claude Code 2.1.301 requirement.
- **recordings:** `placeholders.gif`, `placeholders-full-text.gif` and `plan-effort.gif` re-recorded (2.81 MB, 0.96 MB and 0.50 MB; were 3.39, 3.07 and 3.01 MB), each with a still and a bottle GIF (0.43-0.44 MB each) in `assets/brewmods/`; sources and `record-gifs.mjs --check` in `assets/brewmods/src/`.
- **Callout check:** `check-links.sh` fails on a fenced code block or `<pre>` inside `<Callout>`; the rule is `astro-avoid` #15. Validate CI runs it over all docs pages, and `.claude/skills/docs/tests/run.sh` pins its cases.

#### Changed

- **release workflow:** `release.yml` starts only on `vX.Y.Z` tags, so docs-only tags such as `v3.4.24-docs` no longer produce a failed Release run. The extract step rejects any other tag, stops with `::error::.github/release-footer.md not found` when the footer is missing, and replaces every `__TAG__` in the footer with the release tag. `suite-provenance.mjs` runs the step the way Actions does (`bash -e`, no pipefail) and covers these cases.
- **release footer:** every release body ends with an "Update with Claude" prompt that updates to the latest release (its tag or newer) and reads the release notes of every version newer than yours, update commands with one name per call, and the install commands.
- **order:** `brewmod-placeholders` comes before `brewmod-plan-effort` in `marketplace.json`, the update and cache scripts, the `plugin-update` lists, `InstallPrompt`, the mods list and navigation, and `AGENTS.md`.
- **APPROACHES.md:** a new Mods section (hooks module, bundled command hooks, mode files, the placeholders and plan-effort pieces); counts corrected to 3 semble hook files and 4 settings entries, 9 shipped agents, 7 agents at `maxTurns` 80 and 2 at 60, and `## Scope Fit` in 6 of 9.

### docs

#### Changed

- **README and plugin READMEs:** "Install in 30 seconds" and "Already installed? Update" follow the order marketplace, placeholders, plan-effort, brewcode, brewdoc, brewtools, brewui; the brewcode, brewdoc, brewtools and brewui READMEs install the whole suite, mods included, behind "Update Claude Code first".
- **wording:** README, UPDATE.md, APPROACHES.md, release notes and the docs pages are rewritten in plainer language.
- **install prompts:** `InstallPrompt plugin="all"` checks `claude --version` (2.1.301 or newer, else `claude update` and a restart) and installs the two mods before the four plugins, one name per call; the installation, getting-started, quickstart, full-setup and FAQ pages show the same order with "Update Claude Code first" above every mod install command.

#### Fixed

- **counts and claims:** the creator suite is 120 checks (was 99); `/superreview` QUICK runs the mechanical gates and `intent-guard`, and the invented 2/3 agreement rule is gone; a long Bash call can run up to 10 minutes; semble, manager, agent-deadline, agent-return and agent-router default to `status` and convention to `install`; `md-to-pdf` has 3 suites and 21 checks; the FAQ cache-path example uses `<version>`; the license page has its heading back.

### docs site

#### Changed

- **mod recordings:** they use the full content width with no height cap, and the `#demo` and `#full-text-demo` links clear the sticky header.

---

## v6.9.5 (2026-10-16)

> Docs: [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/) | [manager-setup](https://doc-claude.brewcode.app/brewtools/skills/manager-setup/) | [task-board-setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/) | [prompt-injection](https://doc-claude.brewcode.app/brewtools/prompt-injection/)

**What changed for you**

❗ **Update Claude Code first:** the mods need Claude Code 2.1.301 or newer. Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`.

- `+++` now works in every mode. In a normal prompt Claude sets up one recurring check for the session (a cron, hourly unless you say otherwise) that re-reads your goal and keeps the task from drifting. In plan mode it adds that check to the plan as a step instead. See [prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/).
- Placeholders come in two kinds only. `<name>.md` is sent in every mode; an optional `<name>.plan.md` adds more text in plan mode. If one of your own files used `when: plan`, it is now sent in every mode: run `/placeholders status` to see which files changed.
- Plan mode looks the same in both mods. The plan-mode band, the plan text it shows and the `brewmod-plan-effort` row are drawn in Claude Code's own plan-mode teal (the row was yellow). See [plan-mode effort](https://doc-claude.brewcode.app/mods/plan-effort/).
- The band now appears at once after you accept a suggestion with Tab or Enter, recall history or undo. `/placeholders` typed right after launch waits until the mod is ready.

![Claude Code plan mode: Shift+Tab into plan mode, then a teal plan-effort row above the prompt](https://brewcode.app/mods/plan-effort.gif)

Update: `/brewtools:plugin-update`, or the update prompt at the end of the [release page](https://github.com/kochetkov-ma/claude-brewcode/releases/tag/v6.9.5).

More: [prompt placeholders on brewcode.app](https://brewcode.app/mods/placeholders/) · [plan-effort on brewcode.app](https://brewcode.app/mods/plan-effort/)

### brewmod-placeholders

#### Fixed

- **band after accept:** the band shows at once after a typeahead accept (Tab/Enter), a history recall or an undo.
- **`/placeholders` at launch:** run right after launch, it waits for the mod tools.
- **remove/save:** refuse to leave a plan part that would then be sent in every mode.
- **empty plan part:** adds nothing in the band, status and show.
- **warnings:** the legacy plan warning names the real brewtools file; a shadowed file is warned as not sent.

#### Changed

- **two kinds only:** `<name>.md` is sent in every mode; an optional `<name>.plan.md` (`plan: add`) adds its text in plan mode. Plan-only, not-plan and replace are removed; old files load as every-mode or an addition, with one status warning per file.
- **`+++` in every mode:** outside plan mode it creates one anti-drift cron for the current task; in plan mode it plans the cron as an execution step. The anti-drift text lives only in `+++` (removed from `m.plan.md`).
- **plan-mode colour:** plan-mode items are drawn in Claude Code's plan-mode colour (teal); the sent plan text is bold.
- **help/status:** short two-kind texts.

### brewmod-plan-effort

#### Changed

- **plan-mode row:** drawn in Claude Code's plan-mode colour (was yellow).

### brewtools

#### Changed

- **manager-setup / task-board-setup docs:** `+++` works in every mode.

---

## v6.9.4 (2026-10-16)

> Docs: [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/) | [mods overview](https://doc-claude.brewcode.app/mods/overview/) | [installation](https://doc-claude.brewcode.app/installation/) | [manager-setup](https://doc-claude.brewcode.app/brewtools/skills/manager-setup/)

**What changed for you**

❗ **Update Claude Code first:** the mods need Claude Code 2.1.301 or newer. Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`. This release raised the minimum for both mods.

- The band above your prompt is easier to read: placeholder names are blue and bold, the text Claude receives is bright and bold, hint actions are brighter and underlined, and labels stay grey. See [prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/).
- In fullscreen plan mode the band no longer overflows under the plan-effort row.
- When a text is too long for the band, its last row tells you how to get all of it: `... K more lines · whole text: /placeholders show ++m or ++m? alone [Enter]`.
- `brewmod-plan-effort` does not disturb the prompt cache. Measured on Claude Code 2.1.301: 15 requests per run, 0 cache misses with and without the mod, `xhigh` on all 6 plan-mode requests. See [plan-mode effort](https://doc-claude.brewcode.app/mods/plan-effort/).

Update: `/brewtools:plugin-update`, or the update prompt at the end of the [release page](https://github.com/kochetkov-ma/claude-brewcode/releases/tag/v6.9.4).

Watch how it works: [GIF of the full-text flow](https://brewcode.app/mods/placeholders-full-text.gif) · [prompt placeholders on brewcode.app](https://brewcode.app/mods/placeholders/)

Hotfix: the `brewmod-placeholders` band fits its slot in fullscreen plan mode and reads clearer; `brewmod-plan-effort` hands the band one row less.

### brewmod-placeholders

#### Changed

- **band colours:** placeholder tokens are blue and bold; the text Claude receives is bright and bold; hint actions are brighter and underlined; labels stay grey.
- **cut row:** reads `... K more lines · whole text: /placeholders show ++m or ++m? alone [Enter]` where the `++m?` hand-off runs, else the show command alone.

#### Fixed

- **fullscreen plan mode:** the band no longer overflows under the plan-effort row.
- **redraw:** the band redraws once the mod tools register, so a band drawn at startup gains the `++m?` hand-off.

### brewmod-plan-effort

#### Fixed

- **plan-mode row:** passes one row less (`maxRows - 1`) to the band beneath it.

#### Changed

- **docs:** prompt-cache measurement on Claude Code 2.1.301: 15 requests per run, 0 cache misses with and without the mod, `xhigh` on all 6 plan-mode requests.

### repo

#### Changed

- **requirement:** both mods now declare Claude Code 2.1.301+ (their `plugin.json` descriptions); Validate CI pins Claude Code 2.1.301.

---

## v6.9.3 (2026-10-16)

> Docs: [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/) | [mods overview](https://doc-claude.brewcode.app/mods/overview/) | [prompt-injection](https://doc-claude.brewcode.app/brewtools/prompt-injection/)

**What changed for you**

❗ **Update Claude Code first:** the current mods need Claude Code 2.1.301 or newer (this release needed 2.1.292+ for placeholders and 2.1.287+ for plan-effort). Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`.

- Put the caret on a token such as `++m` and the band shows exactly the lines Claude receives, in plain colour; labels and notes are dim. A cut text ends with `... K more lines · whole text: /placeholders show ++m`, and a token with a plan-mode part adds `not sent now · plan mode adds N lines`. See [prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/).
- In plan mode, `brewmod-plan-effort` shows a yellow row after your first prompt: `plan mode · effort xhigh for this mode · change: /plan-effort <level>`. It disappears when you leave plan mode (Shift+Tab), and the toast `plan mode · effort raised to xhigh` repeats on every plan visit. The row has been plan-mode teal since v6.9.5. See [plan-mode effort](https://doc-claude.brewcode.app/mods/plan-effort/).
- The `Show text` button is gone because its key sequence differed per terminal. Move the caret onto the token, type `?` after it, or run `/placeholders show ++m` instead.
- Smaller fixes: the `?` hint appears only where it really shows the whole text, the second Enter runs `/placeholders show`, the band redraws when a turn reveals plan mode, and rows from other mods stay visible above the band.

Update: `/brewtools:plugin-update`, or the update prompt at the end of the [release page](https://github.com/kochetkov-ma/claude-brewcode/releases/tag/v6.9.3).

Watch how it works: [placeholders band (GIF)](https://brewcode.app/mods/placeholders-full-text.gif) · [plan-mode row (GIF)](https://brewcode.app/mods/plan-effort.gif)

Hotfix: the `brewmod-placeholders` focus band shows exactly what Claude receives now, and `brewmod-plan-effort` shows a yellow row while plan mode raises the effort.

### brewmod-placeholders

#### Changed

- **focus band:** with the caret on a token the band reads `++m` with a dim `· Claude receives these lines now:` label, then the sent text in plain colour. A cut text ends with `... K more lines · whole text: /placeholders show ++m`; a token with a plan-mode part adds `not sent now · plan mode adds N lines`; the foot reads `close: move the caret off ++m · send as typed: ++/`.
- **colour rule:** text Claude receives now is the band's only non-dim content (its header bold); labels, tags, notes and feet are dim.
- **hint texts:** the status hint, help text, `placeholders_help` tool description and prefix warnings are reworded to match the band.

#### Removed

- **Show text button:** removed with its `ctrl+x → tab → enter` keys (the keys differ per terminal); caret focus, `?` and `/placeholders show` cover it.

#### Fixed

- **`?` hint:** reads `type ? after ++r to see all` and appears only when `?` really shows the whole text.
- **`/placeholders show` fill:** no typeahead row after the fill, so the second Enter runs the command.
- **other mods:** their rows stay visible above the band; the band shrinks by their height.
- **plan mode:** the band redraws when a turn reveals plan mode, not at the next key.
- **budget:** the plan note is counted in the band's row budget.
- **`K more lines`:** counts hidden text lines, not wrapped rows.

### brewmod-plan-effort

#### Added

- **plan-mode row:** a yellow row `plan mode · effort xhigh for this mode · change: /plan-effort <level>` appears after the first prompt in plan mode and is gone on leaving it (Shift+Tab).

#### Changed

- **toast:** `plan mode · effort raised to xhigh`, shown again on each plan visit.
- **help/status:** new help head and `mode now` texts.

### repo

#### Changed

- **docs GIFs:** new `placeholders-full-text.gif`; `placeholders.gif` and `plan-effort.gif` re-recorded from real screens.

---

## v6.9.2 (2026-10-16)

> Docs: [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/) | [getting started](https://doc-claude.brewcode.app/getting-started/) | [prompt-injection](https://doc-claude.brewcode.app/brewtools/prompt-injection/)

**What changed for you**

❗ **Update Claude Code first:** the current mods need Claude Code 2.1.301 or newer (this release needed 2.1.292+ for placeholders and 2.1.287+ for plan-effort). Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`.

- You can read what a token sends before you send it. Put the caret on a token such as `++r` and the band shows its text (up to 15 rows). If the menu cuts it, type `?` right after the token (`++r?`) and press Enter: the box fills with `/placeholders show ++r`, and a second Enter prints the whole text. See [prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/).
- `/placeholders show ++r ++m`, `list` and `help` answer at once with no Claude turn, and so does a plain "show" request in English or Russian.
- Saving your own placeholder now asks where to keep it: Global (all projects, recommended) or Project. Claude asks once before every save or remove, and the confirm reads `Save ++db as drafted?`.
- A placeholder can have a plan-mode part: `<name>.plan.md` with `plan: add` adds text in plan mode only. `++/` sends a message exactly as typed, with nothing expanded.
- The plan-effort docs now say how to enter plan mode: `Shift+Tab` twice from the default mode (`manual mode on` → `accept edits on` → `plan mode on`), or `/plan`. See [plan-mode effort](https://doc-claude.brewcode.app/mods/plan-effort/).

![Claude Code prompt: type ++m, then ?, then Enter, and the whole placeholder text is printed in the chat](https://brewcode.app/mods/placeholders-full-text.gif)

Update: `/brewtools:plugin-update`, or the update prompt at the end of the [release page](https://github.com/kochetkov-ma/claude-brewcode/releases/tag/v6.9.2).

More: [prompt placeholders on brewcode.app](https://brewcode.app/mods/placeholders/) · [console GIF with `++r`](https://brewcode.app/mods/placeholders.gif)

Hotfix: `brewmod-placeholders` shows what a token sends, answers `show`, `list` and `help` instantly, and gets plan-mode parts and a save scope. The mod and docs pages are rewritten.

### brewmod-placeholders

#### Added

- **band text:** with the caret on a token the band shows its text (up to 15 rows; `++r?` for more when the menu caps it). A message of only `++r?` fills `/placeholders show ++r`; Enter again prints it.
- **instant answers:** `/placeholders show ++r ++m`, `list`, `help` and natural RU/EN "show" wording are answered at once, with no Claude turn.
- **escape:** `++/` (alias `++\`) sends a message exactly as typed.
- **save scope:** `global` or `project` (default global). One `Where` question, Global recommended; the confirm reads `Save ++db as drafted?` (the layer shows in the `Where` question and in the result line `saved ++db (global): ~/.claude/placeholders/db.md`).
- **ask first:** Claude asks once before every save or remove, even for an explicit request; only a remove of a name with no files skips the question.
- **plan-mode parts:** `<name>.plan.md` with `plan: add` adds text in plan mode only. Shown as `plan +` and `plan mode adds:`. A plan part can be removed on its own.
- **`placeholders_help` tool:** the mod's help is available to Claude as a tool.
- **plan mode in the band:** `· plan mode`, plus an honest `· sent in plan mode` note until the first prompt confirms the mode.

#### Changed

- **`m.plan.md`:** the shipped file is now an addition (`plan: add`), so a user's `m.md` override flows into plan mode. Plan-mode `++m` output is byte-identical.
- **band:** it shows source lines exactly as sent.
- **paths:** saved and removed files are shown as `~/.claude/placeholders/<file>`.
- **tool descriptions:** they use the configured prefix.
- **launch in `~`:** the one folder counts as global.

#### Fixed

- **plan mode:** an empty body silences a token there too; `show` prints the header actually sent.
- **9000-char cap:** it never splits an emoji (surrogate pair).
- **band:** the budget never overflows.
- **save:** `when: always` is written explicitly.
- **attachments:** messages with attachments are skipped by the first-prompt check.

### brewmod-plan-effort

#### Changed

- **docs:** plan mode is entered by `Shift+Tab` twice from the default mode (`manual mode on` → `accept edits on` → `plan mode on`), or `/plan`.

### repo

#### Changed

- **mod README:** rewritten with examples, normal vs plan mode and keys on macOS.
- **docs site:** one migration notice on the home page and the mod pages.
- **GitHub releases:** bodies end with the plugin and mod install commands and docs links (`.github/release-footer.md`).

---

## v6.9.1 (2026-10-15)

> Docs: [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [prompt-injection](https://doc-claude.brewcode.app/brewtools/prompt-injection/) | [manager-setup](https://doc-claude.brewcode.app/brewtools/skills/manager-setup/) | [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) | [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/) | [brewcode agents skill](https://doc-claude.brewcode.app/brewcode/skills/agents/)

**What changed for you**

❗ **Update Claude Code first:** the current mods need Claude Code 2.1.301 or newer (this release needed 2.1.292+ for placeholders and 2.1.287+ for plan-effort). Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`.

- If you update a plugin while Claude Code is running, the placeholders mod no longer calls `++m`, `++r` and the others `unknown placeholder`. The band and one toast say `plugin files removed (updated?) · run /reload-plugins`, and inline placeholders keep working. After any plugin update, run `/reload-plugins`. See [prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/).
- To change the text of a placeholder, run `/placeholders change <name>` or describe the change in plain words after `/placeholders` (for example `/placeholders make ++r shorter`). The docs and `manager-setup` point there instead of the removed `/placeholders edit`.
- `/placeholders show ++r`, which prints a token's whole text, is now documented.
- Docs site: caution callouts use burnt orange, pages are about 103 KB lighter, the stray scrollbar in callouts is gone, and the sitemap no longer lists the redirecting `/`.
- For maintainers building from source: the cache cleaner no longer deletes a plugin version a running session still uses. Installs through `claude plugin update` were never affected.

Update: `/brewtools:plugin-update`, or the update prompt at the end of the [release page](https://github.com/kochetkov-ma/claude-brewcode/releases/tag/v6.9.1).

Watch how it works: [console GIF with `++r`](https://brewcode.app/mods/placeholders.gif) · [prompt placeholders on brewcode.app](https://brewcode.app/mods/placeholders/)

Patch release: `brewmod-placeholders` survives a plugin update under a running session, the maintainer cache cleaner stops deleting versions in use, and the docs site and Codex mirror get link and style fixes.

### brewmod-placeholders

#### Fixed

- **plugin files removed:** when the plugin's files vanish under a running session (a plugin update), built-in tokens are no longer marked `unknown placeholder`. The band and one toast say `plugin files removed (updated?) · run /reload-plugins`, and inline placeholders keep working.
- **dialog tools:** they fail open again (`tool.call` returns an error result instead of throwing).
- **band:** it redraws on every detection path (registry refresh in the typeahead, files-gone flips).

#### Changed

- **`Show text  ctrl+x → tab → enter` button:** arrows mark a key sequence. 1-2 tokens get the 3-line preview, and the button also appears there when the preview cuts a body; 3+ tokens show names until `Show text`.
- **docs:** `/placeholders show ++r` is documented.

### brewcode

#### Changed

- **mod-creator:** the key-hint rule uses arrows (`Show text  ctrl+x → tab → enter`).
- **mod references:** `mods-{api,changes,lifecycle,patterns}.md` add the deleted-plugin-root pattern, the 1-2 token band button rule and the `prompt.change` floor limitation (a Tab-accepted row leaves the band one key behind).

### brewtools

#### Fixed

- **manager-setup:** a request to change codeword text routes to the mod's free-text `/placeholders change <name>`; the removed `/placeholders edit` was named before.
- **plugin-update docs:** the status markers are shown as quoted skill output.

### repo

#### Fixed

- **`clean-plugin-cache.sh`:** it never deletes a cached version a running session still uses. It honours Claude Code's `.in_use/<pid>` entries and a 14-day `.orphaned_at` grace (by marker mtime, matching Claude Code), skips `.linking-*` temp dirs, and exits 2 on an unreadable `installed_plugins.json`.
- **v6.9.0 incident:** at the v6.9.0 release the old cleaner deleted 6.8.0 under running maintainer sessions, so mods, hooks and agents stopped working there until `/reload-plugins`. The cleaner is a maintainer-only script, called only by `update-plugin.sh`; consumer installs through `claude plugin update` were not affected.

### codex

#### Fixed

- **mirror READMEs:** relative image and link paths are recomputed per destination; 4 demo GIFs and the md-to-pdf install link were broken on GitHub. The validator now checks every relative link.

### docs site

#### Fixed

- **caution callouts:** they use the palette's burnt orange `#D9531E` instead of rose.
- **Tailwind:** CSS is loaded once instead of twice (about 103 KB less per page).
- **callouts:** a stray scrollbar is gone.
- **sitemap:** it no longer lists the redirecting `/`.
- **stale references:** the Codewords and manager-setup pages no longer name the removed `/placeholders edit`; they point to the mod's free-text dialog (for example `/placeholders make ++r shorter`).

#### Changed

- **navigation:** the "moved" labels are gone; the Codewords page is a plain pointer to the mod.

---

## v6.9.0 (2026-10-15)

> Docs: [brewcode agents](https://doc-claude.brewcode.app/brewcode/agents/) | [agent-creator](https://doc-claude.brewcode.app/brewcode/agents/agent-creator/) | [bash-expert](https://doc-claude.brewcode.app/brewcode/agents/bash-expert/) | [bc-rules-organizer](https://doc-claude.brewcode.app/brewcode/agents/bc-rules-organizer/) | [hook-creator](https://doc-claude.brewcode.app/brewcode/agents/hook-creator/) | [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/) | [skill-creator](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/) | [hooks](https://doc-claude.brewcode.app/brewcode/hooks/) | [brewcode overview](https://doc-claude.brewcode.app/brewcode/overview/) | [brewcode skills](https://doc-claude.brewcode.app/brewcode/skills/) | [brewcode/skills agents](https://doc-claude.brewcode.app/brewcode/skills/agents/) | [convention-setup](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/) | [e2e](https://doc-claude.brewcode.app/brewcode/skills/e2e/) | [review](https://doc-claude.brewcode.app/brewcode/skills/review/) | [rules](https://doc-claude.brewcode.app/brewcode/skills/rules/) | [semble-setup](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/) | [setup-status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/) | [brewcode/skills skills](https://doc-claude.brewcode.app/brewcode/skills/skills/) | [superreview-setup](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/) | [teams-setup](https://doc-claude.brewcode.app/brewcode/skills/teams-setup/) | [brewdoc overview](https://doc-claude.brewcode.app/brewdoc/overview/) | [brewdoc skills](https://doc-claude.brewcode.app/brewdoc/skills/) | [docsync-setup](https://doc-claude.brewcode.app/brewdoc/skills/docsync-setup/) | [md-to-pdf](https://doc-claude.brewcode.app/brewdoc/skills/md-to-pdf/) | [memory-sync-setup](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/) | [my-claude](https://doc-claude.brewcode.app/brewdoc/skills/my-claude/) | [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/) | [brewtools agents](https://doc-claude.brewcode.app/brewtools/agents/) | [deploy-admin](https://doc-claude.brewcode.app/brewtools/agents/deploy-admin/) | [ssh-admin](https://doc-claude.brewcode.app/brewtools/agents/ssh-admin/) | [text-optimizer](https://doc-claude.brewcode.app/brewtools/agents/text-optimizer/) | [brewtools overview](https://doc-claude.brewcode.app/brewtools/overview/) | [prompt-injection](https://doc-claude.brewcode.app/brewtools/prompt-injection/) | [brewtools skills](https://doc-claude.brewcode.app/brewtools/skills/) | [agent-deadline-setup](https://doc-claude.brewcode.app/brewtools/skills/agent-deadline-setup/) | [agent-return-setup](https://doc-claude.brewcode.app/brewtools/skills/agent-return-setup/) | [agent-router-setup](https://doc-claude.brewcode.app/brewtools/skills/agent-router-setup/) | [context-slim](https://doc-claude.brewcode.app/brewtools/skills/context-slim/) | [deploy](https://doc-claude.brewcode.app/brewtools/skills/deploy/) | [manager-setup](https://doc-claude.brewcode.app/brewtools/skills/manager-setup/) | [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) | [provider-switch](https://doc-claude.brewcode.app/brewtools/skills/provider-switch/) | [secrets-scan](https://doc-claude.brewcode.app/brewtools/skills/secrets-scan/) | [ssh](https://doc-claude.brewcode.app/brewtools/skills/ssh/) | [task-board-setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/) | [text-human](https://doc-claude.brewcode.app/brewtools/skills/text-human/) | [text-optimize](https://doc-claude.brewcode.app/brewtools/skills/text-optimize/) | [brewui overview](https://doc-claude.brewcode.app/brewui/overview/) | [FAQ](https://doc-claude.brewcode.app/faq/) | [full-setup](https://doc-claude.brewcode.app/full-setup/) | [getting-started](https://doc-claude.brewcode.app/getting-started/) | [installation](https://doc-claude.brewcode.app/installation/) | [Mods overview](https://doc-claude.brewcode.app/mods/overview/) | [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/) | [quickstart](https://doc-claude.brewcode.app/quickstart/)

**What changed for you**

❗ **Update Claude Code first:** the current mods need Claude Code 2.1.301 or newer (this release needed 2.1.292+ for placeholders and 2.1.287+ for plan-effort). Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`.

- `/placeholders` and `/plan-effort` open with a status. Run either one with no arguments to see what is active; `/plan-effort max` (or `medium`, `high`, `xhigh`) sets the plan-mode level, the same as the `planEffort` row in `/config`. See [plan-mode effort](https://doc-claude.brewcode.app/mods/plan-effort/).
- To add or change a placeholder, describe it after `/placeholders` (for example `/placeholders add ++ship: ...`). Claude saves it after one confirmation. The old `show`, `add`, `edit` and `rm` subcommands are gone. See [prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/).
- With one or two tokens in your prompt, the band above it now shows their text right away. Each mod keeps a single option: `prefix` for placeholders and `planEffort` for plan-effort; the colour options, `warnUnknown` and `statusLine` are removed.
- The plan-effort toast reads `plan mode: effort <level> · /plan-effort to change` once per plan visit.
- The docs are half the size (1.09 MB to 0.55 MB) with technical details under spoilers, and the docs site has a new look: a collapsible sidebar, Mods second in the navigation, and six animated terminal demos.

Update: `/brewtools:plugin-update`, or the update prompt at the end of the [release page](https://github.com/kochetkov-ma/claude-brewcode/releases/tag/v6.9.0).

Watch how it works: [console GIF with `++r`](https://brewcode.app/mods/placeholders.gif) · [prompt placeholders on brewcode.app](https://brewcode.app/mods/placeholders/)

Minor release: the mod commands open with a status, the docs are cut by half, and the docs site gets a new shell.

### brewmod-placeholders

#### Added

- **`/placeholders`:** no args, `status`, `help` or `list` shows the status. Any other text hands off to a Claude dialog that saves through the mod tools `list_placeholders`, `save_placeholder` (refuses symlinks and non-plain files) and `remove_placeholder` (own layers only), with one confirm and no permission prompt.
- **band:** 1-2 tokens auto-expand; 3+ tokens show a `Show text  ctrl+x · tab · enter` button; a footer reads `add or change: /placeholders`.

#### Changed

- **config:** `userConfig` is trimmed to `prefix`; the colours and `warnUnknown` are removed. Unknown tokens still warn.

#### Removed

- **subcommands:** `show`, `add`, `edit` and `rm` (use `/placeholders <request>`).

### brewmod-plan-effort

#### Added

- **`/plan-effort`:** no args, `status` or `help` prints the status plus usage; `<medium|high|xhigh|max>` sets the `planEffort` /config row through `$.config.set` (under `-p` it points to /config).
- **plan-mode toast:** `plan mode: effort <level> · /plan-effort to change`, once per plan visit.

#### Changed

- **config:** `userConfig` is trimmed to `planEffort`; `statusLine` is removed.
- **verification:** live on Claude Code 2.1.300 on a Max and a Team-org profile: a subagent keeps its own effort, a rejected plan keeps the raise, an approved plan returns to the session effort.

### brewcode

#### Changed

- **mod-creator:** the references gain verified facts: status-first commands, own config, the deferred `$.prompt.submit` hand-off, mod tools, toast vs status, and the hard rule that key hints are proven live.
- **docs cut 49%:** all plugin, skill, agent and repo docs go from 1.09 MB to 0.55 MB; technical details move under spoilers. Canonical homes: Delegation (`/brewcode/skills/#delegation`), scope guard, artifact metadata. Every plugin doc links back to the mods.

### brewtools

#### Fixed

- **manager-setup docs:** the guard denies known exec flags and binaries outside the allowlist; it does not deny every unknown flag. The v6.0.0 note that said otherwise was wrong.
- **content fixes:** `ssh` limits and `context-slim` restore facts corrected.

### brewdoc

#### Fixed

- **my-claude:** the docs state the default mode correctly: INTERNAL.

### docs site

#### Added

- **icons:** Lucide icon system; decorative emoji removed.
- **`SourceLink`:** a GitHub button after the hero on key pages.
- **navigation:** desktop sidebar collapse, sticky sidebar, Mods section second in the nav with its own soft-green identity.
- **demos:** six animated terminal GIFs (superreview, skill-creator, semble, teams-setup, text-optimize, task-board-setup), served at `/demos/` through a build copy step.

#### Fixed

- **page scripts:** they never ran, because `astro:page-load` does not fire without ClientRouter (copy buttons, TOC highlight).
- **mods docs:** the three mod pages are rewritten.

---

## v6.8.0 (2026-10-15)

> Docs: [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/) | [brewtools overview](https://doc-claude.brewcode.app/brewtools/overview/) | [prompt-injection](https://doc-claude.brewcode.app/brewtools/prompt-injection/) | [brewtools skills](https://doc-claude.brewcode.app/brewtools/skills/) | [manager-setup](https://doc-claude.brewcode.app/brewtools/skills/manager-setup/) | [task-board-setup](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/) | [FAQ](https://doc-claude.brewcode.app/faq/) | [Full Setup](https://doc-claude.brewcode.app/full-setup/) | [Getting Started](https://doc-claude.brewcode.app/getting-started/) | [Installation](https://doc-claude.brewcode.app/installation/) | [Mods overview](https://doc-claude.brewcode.app/mods/overview/) | [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/)

**What changed for you**

❗ **Update Claude Code first:** the current mods need Claude Code 2.1.301 or newer (this release needed 2.1.292+ for placeholders and 2.1.287+ for plan-effort). Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`.

- The codewords `++m`, `++a`, `++r`, `++rr` and `+++` now come from `brewmod-placeholders`, not from brewtools. If they stopped working after the brewtools update, install the mod: `claude plugin install brewmod-placeholders@claude-brewcode`. See [prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/).
- Update brewtools and the mods together: brewtools 6.7.x next to the new mod injects each block twice.
- Your own override files (`.claude/brewtools/manager/prompts/` and `<config>/manager/prompts/`) keep working through the mod's legacy layer.
- Both mods now run a bundled command hook, so they keep working on Team organizations, where Claude Code's built-in security layer bypasses a mod's own hooks. Verified on Claude Code 2.1.300; Enterprise is expected to work but was not tested. `node` must be on your PATH. See the [mods overview](https://doc-claude.brewcode.app/mods/overview/).

Update: `/brewtools:plugin-update`, or the update prompt at the end of the [release page](https://github.com/kochetkov-ma/claude-brewcode/releases/tag/v6.8.0).

Watch how it works: [console GIF with `++r`](https://brewcode.app/mods/placeholders.gif) · [prompt placeholders on brewcode.app](https://brewcode.app/mods/placeholders/)

Minor release: the codewords move from brewtools to `brewmod-placeholders`, and both mods now run bundled command hooks so they work on Team organizations (Enterprise expected, not tested). Placeholders injects context through `hooks/inject.mjs`; plan-effort only writes a state file through `hooks/mode.mjs`.

**Migration:**

- Codewords (`++m`, `++a`, `++rr`, `++r`, `+++`) now need `brewmod-placeholders` on Claude Code 2.1.292+: `claude plugin install brewmod-placeholders@claude-brewcode`.
- Update brewtools and the mods together: brewtools 6.7.x next to the new mod injects each block twice.
- Existing override files (`.claude/brewtools/manager/prompts/`, `<config>/manager/prompts/`) keep working through the mod's legacy layer.
- On Claude Code below 2.1.292, upgrade Claude Code first, or skip the brewtools update and stay on 6.7.1 (the plugin-update flow updates the whole train).
- Codex is unchanged.

### brewtools

#### Removed

- **codeword hook:** `hooks/manager-prompt.mjs`, `hooks/lib/manager-prompts.mjs` and the `UserPromptSubmit` entry in `hooks/hooks.json`.
- **manager-setup codewords:** the codeword layer, the `edit` mode, the 6 prompt references (`architect`, `cron-plan`, `full`, `planmode`, `review-double`, `review-regression`) and the hook's `UserPromptSubmit` test fixtures (`ups-agent-message.json`, `ups-task-notification.json`). `manager-setup` is now the opt-in hard wall plus the task-tools env merge; `status` points to `brewmod-placeholders`.

#### Changed

- **descriptions:** the `plugin.json` description now says "manager hard-wall guard" instead of "manager codewords" (matches `marketplace.json`). `brewtools/README.md`, `skills/task-board-setup/README.md` (`+++` credited to the mod) and `skills/context-slim/references/mcp-advice.md` point to `brewmod-placeholders`.

### brewmod-placeholders

#### Fixed

- **Team orgs:** the bundled command hook `hooks/inject.mjs` (a plain `hooks.json` command entry) is the only context injector. Claude Code's builtin security layer bypasses the `classic.*` hooks of a user-installed mod on those orgs; a bundled command hook still runs. Verified on Claude Code 2.1.300 on a Team-org and a Max profile, with `--plugin-dir` and installed copies; Enterprise was not run.
- **hook resilience:** the state-file prune skips one bad entry instead of stopping, regular files only, and removes orphan tmp files; an unreadable user layer is skipped (an unreadable default still throws); a failed state write removes its tmp file.

#### Changed

- **module scope:** the hooks module keeps highlight, typeahead, the preview band, `/placeholders` and inline expansion.
- **requirements:** `node` on PATH; hook timeout 5 s.
- **defaults:** default bodies are frozen to the v6.7.0 spec; CI checks them with `check-defaults.mjs` and `inject-parity.mjs` (golden vectors against the TypeScript lib).

### brewmod-plan-effort

#### Fixed

- **Team orgs:** plan mode is detected by the bundled command hook `hooks/mode.mjs`, which writes a state file that `turn.step` reads, so the effort raise works where the module's `classic.*` hooks are bypassed (Team orgs; Enterprise not tested). Requires `node`.
- **hook resilience:** orphan state tmp files are pruned, the session id is validated before the state file is read, one bad entry no longer stops the prune, a failed state write removes its tmp file, hook timeout 5 s.

### brewcode

#### Changed

- **mod-creator:** the agent and its references cover the org-managed bypass and the bundled command-hook patterns.

### repo

#### Changed

- **Validate CI:** `check-defaults.mjs` and `inject-parity.mjs` replace the `extract-defaults --check` and `gen-golden --check` gates; CI also runs `node --test brewmod-plan-effort/tests/mode.test.mjs`.
- **README:** registered hook commands 4 -> 3, the mods section covers the bundled command hooks and the `node` requirement.
- **APPROACHES.md:** codewords documented as coming from `brewmod-placeholders`.
- **.gitignore:** `brewmod-*/.state/`.

### codex

#### Changed

- **generator:** reads `cron-plan` from the `brewmod-placeholders` default; the mirror is unchanged.

### docs

#### Changed

- **pages:** the 13 pages in the Docs line (brewtools manager pages, codewords stub, mods pages, mod-creator agent page), plus brewcode.app/mods/ promo links and hook counts.

---

## v6.7.1 (2026-10-15)

> Docs: [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/)

**What changed for you**

❗ **Update Claude Code first:** the current mods need Claude Code 2.1.301 or newer (this release needed 2.1.292+ for placeholders and 2.1.287+ for plan-effort). Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`.

- No plugin or mod behaviour changed in this patch.
- The docs site now sends a strict Content-Security-Policy on every response, so a page runs only the site's own scripts. The GitHub badge shows the version and star count rendered at build time, so your browser no longer calls `api.github.com`.
- The [mod-creator page](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/) now matches what the agent does.
- The marketplace descriptions of `brewui`, `brewmod-placeholders` and `brewmod-plan-effort` match their `plugin.json`.

New to the mods? [Prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/) · [plan-mode effort](https://doc-claude.brewcode.app/mods/plan-effort/) · [console GIF with `++r`](https://brewcode.app/mods/placeholders.gif) · [mods on brewcode.app](https://brewcode.app/mods/)

Patch release: a strict Content-Security-Policy on the docs site, a corrected mod-creator page, and v6.7.0 post-release fixes to `update-plugin.sh` and the marketplace descriptions.

### docs

#### Added

- **Content-Security-Policy:** the docs site sends a strict policy on every response, error pages included: `default-src 'none'`; `script-src 'self' 'wasm-unsafe-eval'` (the second source is for the search WebAssembly); no inline scripts; `object-src 'none'`; `frame-ancestors 'none'`; styles from `'self'` and Google Fonts, inline style attributes only.

#### Changed

- **docs markup:** the GitHub badge script and the font `onload` handler are gone (the font stylesheet is a plain `<link>`), and `assetsInlineLimit: 0` keeps Vite from inlining assets.
- **GitHub badge:** version and star count are rendered at build time, so the browser never calls `api.github.com`. One stars fetch per build with a 5 s cap; on failure the stars are left out.

#### Fixed

- **mod-creator page:** the page now matches the agent on fail-open handling (no blanket try/catch), the Step 0 drift-check exit codes and `VERSION` line, and when the maintainer self-update runs.

### repo

#### Added

- **check-csp.mjs:** scans the built docs `dist/` against the policy in `web/docs/deploy/docs.Caddyfile` (inline scripts and handlers, `javascript:` URLs, foreign origins, every `srcset` candidate) and checks that the image `Caddyfile` carries the identical policy. `check-csp.test.mjs` adds 26 positive and negative cases. Both run in the Validate workflow after a docs build.
- **deploy-docs:** a "Verify CSP header" step compares the live header with `docs.Caddyfile` after deploy (5 attempts). It is skipped for redeploys of a SHA that predates the policy.

#### Changed

- **docs Caddyfiles:** `deploy/docs.Caddyfile` shares one `security_headers` snippet between the site and `handle_errors`; the image `Caddyfile` policy is synced with it.
- **verify-deploy.sh:** after the build-info check, requires a `content-security-policy` header on the live site (3 attempts, `curl -m 15`).

#### Fixed

- **APPROACHES.md:** the brewmod-placeholders rows describe the shipped hooks module and its definition files instead of the v6.7.0 scaffold stub.
- **update-plugin.sh:** `all` aborts with rc 1 and no plugin changed when `claude plugin list` fails; it no longer reinstalls `brewui` and both mods into a profile that never had them (`--dry-run` reports the abort with rc 0).
- **update-plugin.sh output:** project-scope WARN lines go to stderr instead of being parsed as project rows, and a failed project-scope update now logs the command's real exit code (it always logged `exit 0`).
- **update-plugin tests:** `suite-project-scope.mjs` covers the list failure for `all` (real and dry run), the stderr warnings and the exit code.
- **marketplace.json:** the descriptions of `brewui`, `brewmod-placeholders` and `brewmod-plan-effort` match their `plugin.json`.

---

## v6.7.0 (2026-10-15)

> Docs: [Mods overview](https://doc-claude.brewcode.app/mods/overview/) | [placeholders](https://doc-claude.brewcode.app/mods/placeholders/) | [plan-effort](https://doc-claude.brewcode.app/mods/plan-effort/) | [mod-creator](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/) | [brewcode agents](https://doc-claude.brewcode.app/brewcode/agents/) | [bash-expert](https://doc-claude.brewcode.app/brewcode/agents/bash-expert/) | [hook-creator](https://doc-claude.brewcode.app/brewcode/agents/hook-creator/) | [brewcode overview](https://doc-claude.brewcode.app/brewcode/overview/) | [brewcode skills/agents](https://doc-claude.brewcode.app/brewcode/skills/agents/) | [brewdoc overview](https://doc-claude.brewcode.app/brewdoc/overview/) | [brewdoc skills](https://doc-claude.brewcode.app/brewdoc/skills/) | [brewtools overview](https://doc-claude.brewcode.app/brewtools/overview/) | [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) | [prompt-injection](https://doc-claude.brewcode.app/brewtools/prompt-injection/) | [brewui overview](https://doc-claude.brewcode.app/brewui/overview/) | [Quick Start](https://doc-claude.brewcode.app/quickstart/) | [Getting Started](https://doc-claude.brewcode.app/getting-started/) | [Installation](https://doc-claude.brewcode.app/installation/) | [Full Setup](https://doc-claude.brewcode.app/full-setup/) | [FAQ](https://doc-claude.brewcode.app/faq/) | [License](https://doc-claude.brewcode.app/license/)

**What changed for you**

❗ **Update Claude Code first:** the current mods need Claude Code 2.1.301 or newer (this release needed 2.1.292+ for placeholders and 2.1.287+ for plan-effort). Run `claude update`, restart Claude Code (exit, then run `claude`), and check with `claude --version`.

- Two Claude Code mods are new, so the release train grows from four plugins to six. A mod is a small add-on that hooks into the Claude Code prompt box and its turns.
- `brewmod-placeholders` gives you prompt shortcuts. Type `++r` (or `++m`, `++a`, `++rr`, `+++`) in a prompt and Claude gets a saved instruction block as hidden context for that turn; your prompt stays as typed. Known tokens are highlighted while you type, `++` opens suggestions, and you can write your own placeholders as one Markdown file each. Install: `claude plugin install brewmod-placeholders@claude-brewcode`. See [prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/).
- `brewmod-plan-effort` makes Claude think harder while it plans. In plan mode the main loop runs at `xhigh` effort (you can set `medium`, `high`, `xhigh` or `max`); outside plan mode your own effort applies, and nothing needs undoing after you approve the plan. Install: `claude plugin install brewmod-plan-effort@claude-brewcode`. See [plan-mode effort](https://doc-claude.brewcode.app/mods/plan-effort/).
- Already use `++m` or `++r` from brewtools? In this release the mod and brewtools 6.7.0 together inject each token exactly once. Since v6.8.0 the codewords live only in the mod, so update brewtools to 6.8.0 or newer: brewtools 6.7.x next to a current mod injects each block twice.
- For builders: the new `mod-creator` agent creates, tests and ships mods ([docs](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/)), and `/brewtools:plugin-update` now also updates installed mods.

![Claude Code prompt: type ++ to open the placeholder list, pick ++r, and read the text Claude receives (placeholders mod as it looks today)](https://brewcode.app/mods/placeholders.gif)

The GIF shows the placeholders mod as it looks today. Plan-effort in action: [plan-effort GIF](https://brewcode.app/mods/plan-effort.gif).

More: [Mods overview](https://doc-claude.brewcode.app/mods/overview/) · [placeholders on brewcode.app](https://brewcode.app/mods/placeholders/) · [plan-effort on brewcode.app](https://brewcode.app/mods/plan-effort/)

First release of the brewcode mods: two Claude Code mods (TypeScript hooks modules) and the `mod-creator` agent that builds them. The release train grows from four plugins to six, all on one version. This release required Claude Code 2.1.292+ (placeholders) and 2.1.287+ (plan-effort); both mods need 2.1.301+ since v6.9.4.

### brewmod-placeholders

#### Added

- **new mod:** requires Claude Code 2.1.292+. Typed `++` placeholders (`++m`, `++a`, `++r`, `++rr`, `+++`) add an instruction block as hidden context for the turn; the token stays in your prompt. Install: `claude plugin install brewmod-placeholders@claude-brewcode`.
- **prompt box:** live highlight of known and unknown tokens, typeahead after the prefix, a preview band above the prompt, and a toast naming unknown tokens on submit (the prompt is sent unchanged).
- **your own placeholders:** one Markdown file per placeholder, layered project > global > plugin defaults, with the brewtools override paths (`.claude/brewtools/manager/prompts/` in the project, `manager/prompts/` in the config dir) read through each default's `legacy` key.
- **inline insert:** `insert: inline` replaces the token with the block text in the prompt. Works only with `when: always` and only for prompts typed in the composer, bridge or SDK, not for slash commands.
- **`/placeholders`:** `list`, `show`, `add`, `edit`, `rm` (`--global` for the user layer).
- **brewtools parity:** the default set is byte-identical to the brewtools codewords, checked by a parity golden and a drift check in CI. With brewtools 6.7.0 also installed, each token is injected exactly once: the mod drops the brewtools block of every token it resolves. v6.8.0 removed this de-duplication together with the brewtools codewords.
- **options:** `prefix` (default `++`), `knownColor`, `unknownColor`, `warnUnknown` (default `true`).
- **limitations:** a token inserted with `Tab` or a recalled history entry shows no highlight until the next keystroke; drafts over 20,000 characters get no highlight or band; org-managed installs may skip the classic hooks (context expansion and the toast then do not run).

### brewmod-plan-effort

#### Added

- **new mod:** requires Claude Code 2.1.287+. While Claude Code is in plan mode the main loop runs at `planEffort` (default `xhigh`; options `medium`, `high`, `xhigh`, `max`) instead of your session effort. Install: `claude plugin install brewmod-plan-effort@claude-brewcode`.
- **how:** in plan mode each main-loop request below `planEffort` is raised at `turn.step`; requests already at or above it, numeric or absent efforts and every subagent request pass through untouched. The `/effort` session setting is never written, so nothing needs undoing after the plan is approved.
- **status:** `plan: <level>` is pinned in the status area while a request is raised; the `statusLine` option (default `true`) turns it off.

### brewcode

#### Added

- **mod-creator agent:** creates, tests and ships Claude Code mods. Every run starts with a drift check of its references against the types file of the running Claude Code build.
- **mods reference pack:** `mods-lifecycle`, `mods-api`, `mods-patterns`, `mods-testing` and `mods-changes` in `skills/agents/references/`, each stamped with the Claude Code build it was verified on.
- **mods-ref-check.mjs:** compares the symbol index of the references with the live types file; exit 0 clean, 1 drift, 2 error. Covered by a new `skills/agents/tests/run.sh` suite in CI.

### brewtools

#### Changed

- **plugin-update:** checks and updates `brewmod-placeholders` and `brewmod-plan-effort` when they are installed (status row, version fetch, update set). It never installs a mod; a mod that is not installed is reported as not installed.
- **deploy:** `references/release-best-practices.md` covers the two mod manifests and the `### brewmod-placeholders` / `### brewmod-plan-effort` release-notes sections.

### repo

#### Added

- **assets:** hero GIFs and banners in `assets/brewmods/`.

#### Changed

- **release train:** `bump-version.sh` bumps and verifies six plugin manifests, and checks every `marketplace.json` entry by name instead of by array index.
- **update-plugin.sh:** accepts all six plugin names, with `update-brewmod-placeholders.sh` and `update-brewmod-plan-effort.sh` wrappers.
- **update-plugin.sh update path:** runs `claude plugin update` in place and keeps your plugin options and disabled state; the uninstall and reinstall fallback restores both.
- **clean-plugin-cache.sh:** prunes the mods' caches too.
- **CI:** `validate.yml` runs `claude plugin validate --strict` and `claude plugin test` on every `brewmod-*`, plus the placeholders defaults and parity-golden drift checks. The release body lists the install commands for both mods.

### codex

#### Added

- **Claude-only mod-creator files:** `generate-compat.mjs` and `validate-compat.mjs` keep the mods references (`mods-*.md`) and the `skills/agents/scripts/` and `tests/` directories out of the Codex mirror; mods are Claude Code only.

### docs

#### Added

- **Mods section:** overview, placeholders and plan-effort pages on the docs site, and a mod-creator agent page.
- **repo README:** "Claude Code mods" section with install commands and demos.
- **mod READMEs:** `brewmod-placeholders/README.md` and `brewmod-plan-effort/README.md`.
- **install prompt:** `InstallPrompt` accepts the `brewmod-placeholders` and `brewmod-plan-effort` plugin ids.
- **plugin READMEs:** brewcode, brewdoc, brewtools and brewui end with a "See also: Claude Code mods" link.

#### Changed

- **cross-links:** the plugin overviews, getting-started, installation, quickstart, faq, full-setup, prompt-injection and the license page now mention the mods.
