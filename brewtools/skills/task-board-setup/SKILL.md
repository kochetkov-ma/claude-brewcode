---
name: task-board-setup
description: "Installs, upgrades or removes a file-based task board in .claude/features/ with a tracker agent, a dashboard skill and an optional spec layer."
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge] [target repo path]"
allowed-tools: [Read, Write, Edit, Bash, Agent, AskUserQuestion, CronList, CronDelete]
model: sonnet
license: MIT
---
<!-- brewcode-meta: version=6.16.1 content_version=6.16.1 generated_by=brewtools:task-board-setup -->

# Task board setup

`scripts/board.mjs` writes and removes the files. You find the values, ask, run it and report. Never write a kit file by hand, never commit.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status` if the target has a board, else `install`. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one `AskUserQuestion` call before work, only if the answer changes what is
written; nobody to ask (`-p`, subagent) -> take the non-destructive reading and report the open point.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <target, options>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | task counts, sizes, state of every kit file, next command | no |
| `install` | writes a new board | yes |
| `upgrade` | updates kit files the user did not edit; brings the machinery back after `uninstall`; tasks are never touched | yes |
| `enable` / `disable` | restores / parks the agent, the skills and the rule; all tasks stay | yes |
| `uninstall` | removes the agent, the skills and the rule; `.claude/features/` stays | yes, destructive |
| `purge` | `uninstall` and all tasks | yes, destructive |

Start every mode with this. An existing directory named in the prompt is the target; then give its absolute path instead.

```bash
node "${CLAUDE_SKILL_DIR}/scripts/board.mjs" status "${CLAUDE_PROJECT_DIR}"
```

All commands run the same way: `<mode> <target> [options]`. They print a plan and write only with `--apply`. Exit code 1: nothing was written; show the reason, fix it or stop, never work around a refusal. `ABOVE=`: installed in a folder above, which Claude Code already uses here -> say so and ask before a second install; never install by default. `BLOCKED`: uncommitted edits; `--apply` refuses until the user commits or deletes the file. A question is the last call of a reply.

## install

1. Run `detect <target>` and derive the values from its facts:

   ```json
   {"repoName": "shop", "domains": ["API", "WEB"], "exclusions": ["src/", "tests/"], "lang": "English", "closeMarker": "tag", "spec": true,
    "domainAgents": [{"agent": "api-expert", "domains": ["API"], "specialty": "REST and database"}], "architectAgent": "Plan",
    "methods": [{"domain": "API", "instructions": "src/api/CLAUDE.md", "review": "contracts, migrations", "checks": "npm test"}]}
   ```

   - `domains`: short upper-case id parts, from the project agents first, then from top-level modules; `CORE` if there are none. Only when the facts do not show them: one read-only `Explore` agent with `model: "sonnet"` and `run_in_background: false`: it waits in `-p` and the SDK and is ignored elsewhere, where you end the turn and its report arrives as a notification.
   - `exclusions`: source, test, build and document directories; the tracker never writes there. `lang`: language of the project's documents.
   - `closeMarker`: `tag` when releases are version tags, `sha` when work ends with a commit, else `date`.
   - `architectAgent`: the project agent best at system design, else `Plan`.
   - `methods`: one row per domain. `checks`: only commands that ran once, by you or in CI; else `missing`.
2. Ask once: are the domains right (name those without an agent: `Plan` designs them); spec layer (recommended with two or more domain agents); closed tasks to keep (the newest 10, recommended: older records are deleted after a close, Git keeps them; or all); old task documents found: move them onto the board? Nobody to ask: install with your suggestions, move no document, and report both as open points.
3. Write the values to a file in a fresh `mktemp -d` directory. Run `install <target> --vars <file> --keep <10|all> --apply`; no dry run, it refuses conflicts itself.
4. Documents to move: follow `${CLAUDE_SKILL_DIR}/references/migrate-docs.md`.
5. Report: files; domains without an agent (`brewcode:agent-creator` can write one); the commands work from the user's next message; commit `.claude/features/**`, the agent, the skills and the rule (`git -C <target> check-ignore -q .claude/features/board.md` exits 0: Git ignores the board, and no close can be committed until `.gitignore` allows it); first command `/task-board add <task>`; a long `CLAUDE.md`: `/brewtools:text-optimize CLAUDE.md`.

## upgrade

1. Run `upgrade <target>` and read its table: `current`, `update` (will be replaced), `new` (will be added), `yours` (edited by the user or of unknown origin, kept), `removed` (deleted by the user, stays away). All `current`: say so and stop. A board without `.claude/features/.kit.json` also needs `--vars <file>`: fill it from `detect`, section 5 of its `TRACKER.md` and the exclusions in its `agents/task-tracker.md`; `spec` is true when it has a `task-spec` skill or the user wants one. With `.kit.json`, `--vars` holds only values that change, such as a new domain list.
2. With `yours` or `removed` files ask once, with the changed rows of the table in the question: safe updates only (recommended), also take the new rule set, or stop. The rule set is one choice, because its files point to each other: `TRACKER.md`, the rule, the agent and both skills. Offer other `yours` files by name. Say that a taken file loses the user's edits; `diff <target> --take <path>` shows them.
   Without `.kit.json` ask in the same call: keep all closed tasks (recommended) or the newest 10, with the counts and sizes from the dry run.
3. Run with `--apply`, one `--take <path>` per chosen file, and `--keep` as answered.
4. Report. `legacy` files are no longer part of the kit: delete none, the user can once the new rule set is in. Old closed tasks go later, with `node .claude/features/prune.mjs` in the project; `--assets` only when the user names the screenshots.

## disable, uninstall, purge

First stop the timers: `CronList`, then `CronDelete` for each timer whose prompt names this absolute target and a task id of its board, then `CronList` again. Touch no other timer. A timer that cannot be stopped: report it and stop here. Timers of other sessions are not visible: say so when a task file names one.

`disable` then runs with `--apply`; the request is the consent, and `enable` reverses it. For `uninstall` and `purge` do the dry run and ask once. The question names what it deletes and the files marked `yours`, they hold the user's edits; for `purge` also state the task counts and the uncommitted files and offer `uninstall` instead.

After any change run `status` again and report it.
