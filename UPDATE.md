# Install or update brewcode

❗ **Update Claude Code first:** the mods need Claude Code 2.1.333 or newer. Check with `claude --version`. Below that run `claude update`, then restart Claude Code (exit, run `claude`).

Do it yourself with the steps below, or paste this into Claude Code: `Read https://raw.githubusercontent.com/kochetkov-ma/claude-brewcode/main/UPDATE.md and follow it.`

**If you are Claude reading this:**

- Run the `claude ...` commands with Bash, in order, and show their full output. Stop at an error and report it.
- `/reload-plugins`, `/brewtools:plugin-update`, `/brewcode:setup-status apply` and every other `/...` command here only runs when the user types it: ask for it and wait.
- After `claude update` stop: the running session keeps the old version. Ask the user to restart Claude Code and to paste the same prompt again.
- Start with `claude plugin list` and write down the versions. A name ending in `@claude-brewcode` is there: go to Update. None: go to Install.

## Install

1. Run, one name per call:

   ```bash
   claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
   claude plugin install brewmod-placeholders@claude-brewcode
   claude plugin install brewmod-plan-effort@claude-brewcode
   claude plugin install brewmod-reminders@claude-brewcode
   claude plugin install brewcode@claude-brewcode
   claude plugin install brewdoc@claude-brewcode
   claude plugin install brewtools@claude-brewcode
   ```

2. `/reload-plugins`.
3. Try it: type `++` in a prompt, `Tab` inserts a name. Then set up your project: open it, press Shift+Tab until auto mode shows, type `/brewcode:setup-status apply`. It asks nothing, names time and price first, and commits nothing. It also installs a check that later corrects outdated instruction files and documentation by itself and costs tokens ([freshness-setup](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/)); without it: `apply everything except freshness`. By hand: [Full Setup](https://doc-claude.brewcode.app/full-setup/).

## Update

1. **Coming from 6.x** and using one of these two setups, which no longer exist? Remove it from the project while the old version is still installed: `/brewdoc:docsync-setup purge` if there is a `.claude/docsync/` folder, `/brewtools:agent-router-setup purge` if there is `.claude/hooks/agent-router.mjs`. If you have updated already, step 4 prints what to delete.
2. Update the plugins.
   - With brewtools: `/brewtools:plugin-update`. It updates every installed plugin and mod without questions, says what changed in your language and lists what else you can install.
   - By hand, or if you are Claude: refresh the marketplace, then one call per installed plugin; a second name in one call is ignored. An install with project or local scope is updated in its own project folder, with `--scope project` or `--scope local`.

     ```bash
     claude plugin marketplace update claude-brewcode
     claude plugin update <name>@claude-brewcode
     ```

3. `/reload-plugins`.
4. In each project that uses a brewcode setup, in auto mode: `/brewcode:setup-status apply`, then commit the result. An update does not touch files a setup has already written into a project; `apply` upgrades and repairs them without questions and keeps your edits (for the rules of the task board as saved copies). It needs brewcode, and it also installs the setups you do not have yet; it names time and price first. New since 8.6.0 is [freshness-setup](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/): after long tasks in auto mode Claude then corrects outdated instruction files and documentation without asking, about 0.15 US dollars per file. If you do not want that, write `freshness-setup` into `.claude/setup-skip.txt` before you run `apply`. To upgrade only one, run its own `upgrade`, for example `/brewtools:task-board-setup upgrade`. Only some of them? `apply only what is stale or broken`, or write a setup you never want into `.claude/setup-skip.txt`. By hand: `/brewcode:setup-status` shows a table with the command for each; run `broken` rows before `stale` ones, one per session.

## After an update

1. Read what changed: the report of `/brewtools:plugin-update`, else the sections of [RELEASE-NOTES.md](https://raw.githubusercontent.com/kochetkov-ma/claude-brewcode/main/RELEASE-NOTES.md) for every version newer than the old one. **Removed** and **Migration** come first: they say what to use instead of something that is gone.
2. If you are Claude: tell the user in plain words, in 5 lines at most, what changed for the plugins they have, and name one to three things to try, for example `++r` in a prompt or `/remind tomorrow 9:00 check prod`.

## Links

- Docs: [getting started](https://doc-claude.brewcode.app/getting-started/), [mods](https://doc-claude.brewcode.app/mods/overview/), [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/), [setup-status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/), [FAQ](https://doc-claude.brewcode.app/faq/)
- [Index for LLMs](https://doc-claude.brewcode.app/llms.txt)
