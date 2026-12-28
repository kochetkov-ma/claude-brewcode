# claude-brewcode

[![Latest Release](https://badgen.net/github/release/kochetkov-ma/claude-brewcode?label=latest&color=blue)](https://github.com/kochetkov-ma/claude-brewcode/releases/latest)
[![Documentation](https://img.shields.io/badge/Docs-doc--claude.brewcode.app-4A90D9?logo=bookstack&logoColor=white)](https://doc-claude.brewcode.app/getting-started/)
[![Mods](https://img.shields.io/badge/Mods-%2B%2Br_placeholders_%C2%B7_plan_effort_%C2%B7_reminders-d97706?logo=claude&logoColor=white)](https://doc-claude.brewcode.app/mods/overview/)
[![GitHub stars](https://badgen.net/github/stars/kochetkov-ma/claude-brewcode?icon=github&label=stars)](https://github.com/kochetkov-ma/claude-brewcode/stargazers)

Add-ons for [Claude Code](https://code.claude.com), all from one marketplace:

- **Three mods** change Claude Code itself: type `++r` and Claude gets a whole review instruction, planning gets more effort, reminders live in your repository.
- **Three plugins** prepare a repository for work with Claude: code search by meaning, written conventions, project agents, a review command, a task board. They also shorten prompts and publish pages.

[Documentation](https://doc-claude.brewcode.app/getting-started/) | [Recommended flow](https://doc-claude.brewcode.app/recommended-flow/) | [Update](UPDATE.md) | [Release notes](RELEASE-NOTES.md)

## Install in 30 seconds

❗ **Update Claude Code first:** the mods need Claude Code 2.1.333 or newer. Run `claude update`, restart Claude Code, then paste this prompt:

```text
Run `claude --version`; below 2.1.333 stop and tell me to run `claude update`. Then run these in order and show the full output:
1. claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
2. claude plugin install brewmod-placeholders@claude-brewcode
3. claude plugin install brewmod-plan-effort@claude-brewcode
4. claude plugin install brewmod-reminders@claude-brewcode
5. claude plugin install brewcode@claude-brewcode
6. claude plugin install brewdoc@claude-brewcode
7. claude plugin install brewtools@claude-brewcode
At the end tell me to type `/reload-plugins`.
```

Each part works alone: leave out the lines you do not want.

**Set up a project:** switch to auto mode with Shift+Tab, so that Claude Code works without asking for each step, and type `/brewcode:setup-status apply`. It installs code search, conventions, project agents, a task board, a review command and more: 13 minutes and about 3 US dollars in a small project ([time and price](https://doc-claude.brewcode.app/brewcode/skills/setup-status/#time-and-price)).

**Already installed?** Type `/brewtools:plugin-update`, then `/reload-plugins`, then `/brewcode:setup-status apply` in each project. The last one needs brewcode, and it also installs the setups you do not have yet; it names time and price first. To upgrade only one, run its own `upgrade`, for example `/brewtools:task-board-setup upgrade`. Without brewtools, or coming from 6.x, follow [UPDATE.md](UPDATE.md).

**Removing it:** [the steps, and what stays](https://doc-claude.brewcode.app/installation/#remove).

## Claude Code mods

<p align="center">
  <a id="mods-demo"></a>
  <picture>
    <source media="(prefers-color-scheme: dark) and (prefers-reduced-motion: reduce)" srcset="assets/brewmods/hub-mini-dark-still.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/brewmods/hub-mini-light-still.png">
    <source media="(prefers-color-scheme: dark)" srcset="assets/brewmods/hub-mini-dark.gif">
    <img src="assets/brewmods/hub-mini-light.gif" width="640" alt="A brewcode tap pours into a glass that slides in; the beer rises, a foam head forms, the glass is served">
  </picture>
</p>

| Mod | What it does |
|-----|--------------|
| [brewmod-placeholders](brewmod-placeholders/README.md) | `++r` in a prompt adds a ready review instruction. You see the exact text before you press Enter |
| [brewmod-plan-effort](brewmod-plan-effort/README.md) | planning runs at effort `xhigh`; `/plan-effort max` sets another level. The rest of your session keeps its own |
| [brewmod-reminders](brewmod-reminders/README.md) | `/remind every weekday 9:00 check prod` writes a file; a later session shows it when it is due, and `**1` runs it |

<p align="center">
  <a id="placeholders-demo"></a><img src="assets/brewmods/placeholders.gif" width="720" alt="Claude Code: ++ opens the list of placeholders and ++r goes in; one agent simplifies the code, two review it, and three DB bugs are reproduced and then fixed; /placeholders global add ++db saves a new placeholder; in plan mode ++db ++m together give a plan that keeps these rules.">
</p>

| Placeholder | Claude will |
|-------------|-------------|
| `++go` | work on its own: ask nothing, decide, deliver by the flow of your project, then report |
| `++end` | close a session that is about to hit its limit: write a hand-over and the prompt for the next session |
| `++take` | take over the work of a Claude Code session that stopped, for example at a usage limit |
| `++fast` | make slow or overgrown work lean: another agent finds the tasks, tests and reviews that are not needed, and Claude drops them |
| `++m` | act as manager: build a task graph, hand the work to agents, have it simplified, reviewed and fixed |
| `++a` | settle the architecture before it writes code |
| `++r` | simplify the change, review it, reproduce every finding, fix only the confirmed ones |
| `++rr` | do the same, but review for regressions first, then project standards, then correctness |
| `++c` | clean up after the work: finish an open merge where that is allowed, remove leftovers, check that all is closed |
| `+++` | check on a timer that a long task still follows its goal |

Several fit in one word: `++arm` is `++a ++r ++m`. Your own takes one line: `/placeholders add ++ship: run the tests, then list the release steps`. All about them: [mods](https://doc-claude.brewcode.app/mods/overview/), [placeholders](https://doc-claude.brewcode.app/mods/placeholders/).

## Skills and agents

15 skills, 6 agents. You start a skill by typing its name and, after it, what you want in any language. Claude starts only the five marked * by itself.

| Command | What you get |
|---------|--------------|
| **[brewcode](brewcode/README.md)** | **prepares the repository** |
| [`/brewcode:setup-status`](https://doc-claude.brewcode.app/brewcode/skills/setup-status/) | the state of all setups in this project; `apply` installs, repairs and upgrades them |
| [`/brewcode:semble-setup`](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/) | code search by meaning, shared with the team through Git |
| [`/brewcode:convention-setup`](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/) | three short documents on how code is written here, every file reference checked |
| [`/brewcode:teams-setup`](https://doc-claude.brewcode.app/brewcode/skills/teams-setup/) | project agents, one per domain, and one that compares the request with the result |
| [`/brewcode:superreview-setup`](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/) | the project command `/superreview`: your checks, an intent check, domain experts on request |
| [`/brewcode:freshness-setup`](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/) * | instruction files and documentation that stay true: after a long task in auto mode Claude checks the overdue ones and corrects them without asking. Costs about 0.15 US dollars per file; `ask`, `notify` and `disable` limit it |
| [`/brewcode:e2e`](https://doc-claude.brewcode.app/brewcode/skills/e2e/) | end-to-end tests from scenarios you approve first |
| [`/brewcode:ci-tests`](https://doc-claude.brewcode.app/brewcode/skills/ci-tests/) | faster CI, and tests that are faster, fewer or more thorough: you choose. It shows a plan first and starts after your yes |
| **[brewtools](brewtools/README.md)** | **text and daily work** |
| [`/brewtools:text-optimize`](https://doc-claude.brewcode.app/brewtools/skills/text-optimize/) * | prompts and docs with fewer tokens and the same facts |
| [`/brewtools:text-human`](https://doc-claude.brewcode.app/brewtools/skills/text-human/) * | text that no longer sounds like AI, in English or Russian |
| [`/brewtools:task-board-setup`](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/) | a task board in files, a folder for every task: `/task-board` keeps it, `/task-spec` writes the spec |
| [`/brewtools:agent-deadline-setup`](https://doc-claude.brewcode.app/brewtools/skills/agent-deadline-setup/) | a time limit for subagents: a warning first, then only saving and reporting |
| [`/brewtools:plugin-update`](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/) | all installed plugins and mods updated, and what changed for you |
| **[brewdoc](brewdoc/README.md)** | **documents** |
| [`/brewdoc:publish`](https://doc-claude.brewcode.app/brewdoc/skills/publish/) * | a file, folder or text as a page on <img src="assets/brewpage-logo.svg" width="16" height="16" alt=""> [brewpage.app](https://brewpage.app), no account needed; anyone with the link can open it |
| [`/brewdoc:memory-sync-setup`](https://doc-claude.brewcode.app/brewdoc/skills/memory-sync-setup/) * | the project command `/memory-sync`: checks CLAUDE.md, rules, agents and skills against the code, usually after a large task |

Agents: name one in a prompt, or Claude picks it.

| Agent | Work |
|-------|------|
| [`brewcode:skill-creator`](https://doc-claude.brewcode.app/brewcode/agents/skill-creator/), [`agent-creator`](https://doc-claude.brewcode.app/brewcode/agents/agent-creator/), [`hook-creator`](https://doc-claude.brewcode.app/brewcode/agents/hook-creator/), [`mod-creator`](https://doc-claude.brewcode.app/brewcode/agents/mod-creator/), [`bash-expert`](https://doc-claude.brewcode.app/brewcode/agents/bash-expert/) | build and check your own skills, agents, hooks, mods and shell scripts |
| [`brewtools:deploy-admin`](https://doc-claude.brewcode.app/brewtools/agents/deploy-admin/) | GitHub releases, CI/CD, Docker deploys, Linux servers over SSH |

### Three of them at work

Each animation follows a real run; waiting time is shortened.

[`/brewcode:superreview-setup`](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/) gives the project a review. Here lint and tests pass, and it still finds three serious problems.

<p align="center">
  <a id="superreview-demo"></a><img src="assets/demos/superreview.gif" width="720" loading="lazy" alt="Claude Code: a deep /superreview of a refund branch starts five agents and then a validator; the report says REWORK with an SQL injection, a lowered free-shipping limit and possible over-refunds, each with file and line.">
  <br><sub>Illustrative animation</sub>
</p>

[`/brewtools:task-board-setup`](https://doc-claude.brewcode.app/brewtools/skills/task-board-setup/) gives the project a board in plain files. One line adds a bug with a folder of its own, one plain sentence fixes it and closes it in the same commit.

<p align="center">
  <a id="task-board-demo"></a><img src="assets/demos/task-board.gif" width="720" loading="lazy" alt="Claude Code: /task-board add creates a folder for a free shipping bug; one prompt ends with the fix, two tests and the closed task in one commit; /task-board shows the board and what comes next.">
  <br><sub>Illustrative animation</sub>
</p>

[`/brewtools:text-optimize`](https://doc-claude.brewcode.app/brewtools/skills/text-optimize/) shortens an agent file by 10%, puts one line back after its own review and names two contradictions in the text.

<p align="center">
  <a id="text-optimize-demo"></a><img src="assets/demos/text-optimize.gif" width="720" loading="lazy" alt="Claude Code: text-optimize works on a copy of an agent file; Claude reads the diff and puts one line back; the report shows 10,661 to 9,547 bytes, every dropped item and two contradictions.">
  <br><sub>Illustrative animation</sub>
</p>

The publishing skill for other hosts: [`skills/brewpage-publish`](skills/brewpage-publish/), [`openclaw/brewpage-publish`](openclaw/brewpage-publish/), or the [BrewPage MCP server](mcp/brewpage/). For OpenClaw there is also the small [`brewpage-share`](https://clawhub.ai/kochetkov-ma/skills/brewpage-share): one page or file becomes a link, no scripts, it asks first.

## Recommended flow

1. **Once per project:** `/brewcode:setup-status apply`, then commit what it writes. It includes the [freshness check](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/), which later runs by itself and costs tokens. Or choose the setups [by hand](https://doc-claude.brewcode.app/full-setup/).
2. **Every bigger task:** `++m` and the task; put `/plan` in front if you want to see the design first. Simplifying, review and fixes are part of it.
3. **Review:** `++r` after a change made without `++m`, `/superreview` with the name of your branch before the merge; without a name it takes only uncommitted work, or if there is none, the last two commits.
4. **Share:** `/brewdoc:publish docs/report.md` returns a link.

With examples: [Recommended flow](https://doc-claude.brewcode.app/recommended-flow/).

## Requirements

| Needed | Notes |
|--------|-----|
| Claude Code 2.1.333 or newer | required by the mods; use a current version for the plugins too |
| macOS 13+ | the tests also pass on Linux; native Windows is not supported |
| Node.js 20 or newer on `PATH` | for the setup and update skills. The hooks of the mods work from [14.13.1](https://doc-claude.brewcode.app/mods/overview/#node-runtime) and find it themselves; `brewmod-plan-effort` needs none |
| [uv](https://docs.astral.sh/uv/) | only for the code search of `semble-setup`: `brew install uv` |
| `jq` and Python 3 | `/brewdoc:publish` needs `bash`, `curl`, `jq`, Python 3 and Node.js, for a site also `zip` and `unzip` |

Nothing collects data about you. The start hook of brewcode asks GitHub for the newest version, at most once a day; `/brewdoc:publish` sends only what you publish. `semble-setup` downloads its search program and model; the search runs on your machine.

## Links

- [Documentation](https://doc-claude.brewcode.app/getting-started/), [FAQ](https://doc-claude.brewcode.app/faq/), [index for LLMs](https://doc-claude.brewcode.app/llms.txt)
- [Approaches](APPROACHES.md): the techniques behind the plugins, to copy into your own
- [brewcode.app](https://brewcode.app), [mods with recordings](https://brewcode.app/mods/)

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2025-2026 Maksim Kochetkov ([kochetkov-ma](https://github.com/kochetkov-ma)). Reuse keeps the copyright notice and credits [claude-brewcode](https://github.com/kochetkov-ma/claude-brewcode).

Also by the author: [BrewPage](https://brewpage.app), free hosting for pages and files shared by AI agents; [Yasna](https://yasna.bot), a personal AI assistant for everyday tasks and family life in Telegram and MAX (in Russian).
