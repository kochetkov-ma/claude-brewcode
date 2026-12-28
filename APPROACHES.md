# Approaches

The techniques behind the brewcode plugins and mods: what goes wrong without them, what we do, and the file to copy from. Paths are relative to this repository; MIT license.

[Prompts and session](#prompts-and-session) | [Working with subagents](#working-with-subagents) | [Knowledge in the repository](#knowledge-in-the-repository) | [Review](#review) | [Building skills](#building-skills)

## Prompts and session

**A long instruction behind two keys.** You type the same review or delegation rules again and again, or leave them out. A token such as `++r` stays in your prompt as typed, and the full text goes along as hidden context. The text is a Markdown file you can edit, and a band above the prompt shows it before you press Enter. A second file adds text in plan mode only.

Files: [`brewmod-placeholders/placeholders/`](brewmod-placeholders/placeholders/), [`brewmod-placeholders/hooks/`](brewmod-placeholders/hooks/)

**A hand-over that a script writes.** A session near its limit has few tokens left for a good hand-over, and one written at the end is often never written. `++end` lets a script collect the facts from the records of the session: your words, tasks, agents, Git, plan, where to look in the transcripts. The model adds only what no file holds, such as the next step and failed attempts. While agents are running, the prompt for the next session comes twice: at once as a draft and again when the last one is back. `++take` is the way in for a session that stopped without it.

Files: [`brewmod-placeholders/placeholders/end.md`](brewmod-placeholders/placeholders/end.md), [`brewmod-placeholders/scripts/takeover.mjs`](brewmod-placeholders/scripts/takeover.mjs)

**Effort by phase.** High effort all day costs time and tokens; low effort makes weak plans. A mod raises the effort of each request made in plan mode and leaves the setting of the session alone.

Files: [`brewmod-plan-effort/hooks/register.ts`](brewmod-plan-effort/hooks/register.ts)

**Reminders as files.** A timer dies with its session. A reminder here is a Markdown file with a time and an action. Any later session in the repository shows it when it is due, and Git carries it to the team.

Files: [`brewmod-reminders/hooks/`](brewmod-reminders/hooks/)

**Hooks that stay quiet.** A banner in every session gets ignored and costs context. Our start hook speaks only when you can do something: an update is out, or the code search is set up but cannot run. After a compaction Claude gets a short note that sends it back to the original task and its task list.

Files: [`brewcode/hooks/`](brewcode/hooks/)

## Working with subagents

**A brief with six fields.** A subagent starts with an empty context, so a one-line task gives a wrong or repeated result. Every brief names GOAL, ROLE, SCOPE, CONTEXT, CONSUMER and DONE. The placeholder `++m` gives this form to the main session, together with a size limit: one deliverable, at most five files.

Files: [`brewmod-placeholders/placeholders/m.md`](brewmod-placeholders/placeholders/m.md)

**The manager role written into the plan.** The rules of a planning turn are gone once the plan is approved. In plan mode `++m` therefore asks for a plan that opens with the role and holds the whole task graph, the rounds of simplify, review and fix included. The last round uses the checks of the project itself, if it has them: `/superreview` as its review, then `/memory-sync`.

Files: [`brewmod-placeholders/placeholders/m.plan.md`](brewmod-placeholders/placeholders/m.plan.md)

**Cut by somebody else.** A session that planned too much defends its own plan: every task and every test run looks needed to the one who wrote it down. `++fast` gives the goal and the task list to a separate agent that only reads. It says what to drop, narrow, merge or run in parallel, and the session applies the list before it goes on. What the user asked for, failing checks and permissions are never cut.

Files: [`brewmod-placeholders/placeholders/fast.md`](brewmod-placeholders/placeholders/fast.md)

**An envelope instead of a question.** A subagent cannot ask you, so it either guesses or runs something it should not. Before a push, a deploy or a delete, `deploy-admin` returns the exact command, its effect, the way back and what must still hold. The session answers with the numbers it approves. A prompt that says you authorized the release and names version, repository and branch counts as approval.

Files: [`brewtools/agents/deploy-admin.md`](brewtools/agents/deploy-admin.md)

**A time limit that saves the work.** Claude Code has no time limit for subagents. Two hooks warn at 80% of the budget; after 100% only the tools for saving and reporting pass. The work so far reaches a file instead of being lost.

Files: [`brewtools/skills/agent-deadline-setup/assets/`](brewtools/skills/agent-deadline-setup/assets/)

**Wait for the report, not for the call.** In a normal session a started subagent returns at once and its report comes later. A skill that reads the first answer as the result goes on with nothing. Ours check which case it is: if the report is still to come, they end the turn and count the reports.

Files: section "Waiting for workers" in [`brewtools/skills/text-optimize/SKILL.md`](brewtools/skills/text-optimize/SKILL.md)

**One team, one contract.** Ten agent files with copied rules drift apart. The shared rules of a team stand in one file; each agent holds only its domain: what it owns, what it leaves alone, what must always hold. One read-only agent, `intent-guard`, compares the request with what was delivered.

Files: [`brewcode/skills/teams-setup/assets/team.md.template`](brewcode/skills/teams-setup/assets/team.md.template), [`brewcode/skills/teams-setup/references/agent-template.md`](brewcode/skills/teams-setup/references/agent-template.md)

## Knowledge in the repository

**Code search as a project file.** A search installed on one machine is missing in every clone and worktree. The server stands in the tracked `.mcp.json`, its approval in the project settings, and one rule says when to search by meaning and when by text.

Files: [`brewcode/skills/semble-setup/`](brewcode/skills/semble-setup/)

**Conventions with checked references.** Written conventions go stale and nobody notices. Each row points to a `path::symbol`. A script rejects a row whose target does not exist, and a second agent opens every cited line. Only what a model would get wrong without it is written down.

Files: [`brewcode/skills/convention-setup/scripts/convention.sh`](brewcode/skills/convention-setup/scripts/convention.sh), [`brewcode/skills/convention-setup/references/worker.md`](brewcode/skills/convention-setup/references/worker.md)

**Memory with one writer per fact.** CLAUDE.md, rules, agents and skills repeat each other and contradict the code. `/memory-sync` gives each group of files one owner, checks every fact against the code and removes copies; documentation takes part if the project includes it. A script compares before and after, reports every change outside the task, and the instructions as a whole do not grow. One line in `CLAUDE.md` makes Claude start it after a large task.

Files: [`brewdoc/skills/memory-sync-setup/references/`](brewdoc/skills/memory-sync-setup/references/)

**A period instead of a promise.** Nobody looks at a rule or a document again as long as it seems to work, and a reminder at the start of a session distracts from the task. Each file here carries the day on which it was last compared with the code, and the days until the next time. A hook looks only when a long task has ended, and stays silent until a file is three days late, so that several are done in one go. Fresh agents then check every name, number, path and command: a loose "compare the facts" left most errors in and still set the date. What the code cannot disprove stays. The user limits it by file, by days or with a list of files that are never touched.

Files: [`brewcode/hooks/freshness.mjs`](brewcode/hooks/freshness.mjs), [`brewcode/skills/freshness-setup/references/freshness.md`](brewcode/skills/freshness-setup/references/freshness.md)

**A board that a script keeps.** A model that updates a task, a list and a journal by hand spends its time on bookkeeping, and the list is wrong after the first forgotten edit. Each task is a folder with everything that belongs to it. One script moves tasks and writes the list from the files; the model writes only the content. Closed tasks beyond a fixed number go to an archive and then away, because Git keeps them.

Files: [`brewtools/skills/task-board-setup/templates/tasks.mjs`](brewtools/skills/task-board-setup/templates/tasks.mjs), [`brewtools/skills/task-board-setup/templates/TRACKER.md`](brewtools/skills/task-board-setup/templates/TRACKER.md)

**Shorter prompts, proven.** A model that shortens a file drops facts without saying so. Workers edit drafts, never the file. A script compares numbers, code blocks, links and marked lines, the diff is read, and only then the script writes the file. It keeps the original for a way back.

Files: [`brewtools/skills/text-optimize/scripts/text-guard.sh`](brewtools/skills/text-optimize/scripts/text-guard.sh)

## Review

**Simplify, review, fix, in this order.** Code that is cleaned up after the review was never reviewed in its final form, and before the clean-up there is more of it to read. `++m`, `++r` and `++rr` put the simplification first, so that the review also catches what it broke. If the fixes change much code, the whole round runs again.

Files: [`brewmod-placeholders/placeholders/m.md`](brewmod-placeholders/placeholders/m.md), [`brewmod-placeholders/placeholders/r.md`](brewmod-placeholders/placeholders/r.md), [`brewmod-placeholders/placeholders/rr.md`](brewmod-placeholders/placeholders/rr.md)

**Review with proof.** Reviewers report things that are not bugs. A finding needs a place and evidence, a second agent tries to refute it, and only confirmed ones are fixed.

Files: [`brewmod-placeholders/placeholders/r.md`](brewmod-placeholders/placeholders/r.md), [`brewcode/skills/superreview-setup/references/validator.md`](brewcode/skills/superreview-setup/references/validator.md)

**Was this asked for?** Correct code can still be the wrong change. One read-only pass gets the user's request word for word and reports only the difference: what is missing, what is different, what nobody asked for.

Files: [`brewcode/skills/superreview-setup/references/intent-guard.md.template`](brewcode/skills/superreview-setup/references/intent-guard.md.template)

**Exit codes, not opinions.** "The tests pass" is easy to claim. The review runs the project's own build, lint and test commands in a script, and only its `OK` counts. A command that is missing is reported as not run.

Files: [`brewcode/skills/superreview-setup/references/review.sh.template`](brewcode/skills/superreview-setup/references/review.sh.template)

**Break the code to test the tests.** A suite that lost tests stays green, so a green run says nothing about what went missing. `/brewcode:ci-tests` compares test names and coverage of the old and the new suite. Then an agent that cut nothing breaks the code on purpose, one line at a time, and runs both. A break that only the old suite notices brings a test back.

Files: [`brewcode/skills/ci-tests/references/proof.md`](brewcode/skills/ci-tests/references/proof.md), [`brewcode/skills/ci-tests/references/fewer.md`](brewcode/skills/ci-tests/references/fewer.md)

## Building skills

**Modes by meaning.** Flags in a skill are guesswork for the user. A prompt is free text in any language; a named mode wins, else the meaning decides, else a stated default. `auto` means no question: the skill takes the answer it would recommend and lists what it decided and what stayed open. `/brewcode:ci-tests` is the exception: it can delete tests, change what your CI checks and rewrite project rules, so every run shows its plan and waits for your yes whatever the prompt allows. `fast` and `max` set the size. A destructive mode is never guessed, and `auto` is no yes to it. The final report starts with the mode and why it was chosen.

Files: [`brewcode/references/prompt-contract.md`](brewcode/references/prompt-contract.md)

**The script writes, the model decides.** A model that copies templates burns tokens and makes typing errors. Our setups have one script that copies, registers, checks and removes files. The model supplies only what reading the project can tell.

Files: [`brewtools/skills/agent-deadline-setup/scripts/deadline.mjs`](brewtools/skills/agent-deadline-setup/scripts/deadline.mjs), [`brewcode/skills/teams-setup/scripts/team.mjs`](brewcode/skills/teams-setup/scripts/team.mjs)

**Upgrades that respect edits.** A plugin update does not touch files that a setup wrote into your project, and writing them again would delete your changes. Generated files carry a version, unchanged ones are recognized and replaced, edited ones stay; only the task board replaces its rule files as one set and saves your versions first. One table shows what is behind, and one command brings all of it up to date. What somebody removed stays out: a line in `.claude/setup-skip.txt` or the history of Git says so.

Files: [`brewcode/skills/setup-status/scripts/setup-status.mjs`](brewcode/skills/setup-status/scripts/setup-status.mjs), [`brewcode/skills/setup-status/scripts/apply.mjs`](brewcode/skills/setup-status/scripts/apply.mjs), [`brewcode/skills/superreview-setup/scripts/generate.sh`](brewcode/skills/superreview-setup/scripts/generate.sh)

**A checker for skills.** A skill can look fine and never start, or start when it must not. A script checks frontmatter, prompt section, mode table and shell blocks. The skill creator runs it on every skill it writes.

Files: [`brewcode/scripts/validate-skill.sh`](brewcode/scripts/validate-skill.sh), [`brewcode/agents/skill-creator.md`](brewcode/agents/skill-creator.md)

More on each plugin: [documentation](https://doc-claude.brewcode.app/getting-started/).
