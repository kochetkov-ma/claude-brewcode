<!-- Stable deep link, shared outside the repo: #demo. Keep the id. -->
<p align="center"><img src="../assets/brewmods/plan-effort-bottle.gif" width="260" alt="ASCII glass fermenter, bubbling; the tape label reads xhigh · batch 04"></p>
<p align="center"><a id="demo"></a><img src="../assets/brewmods/plan-effort.gif" width="800" alt="Claude Code terminal, new session at effort high: Shift+Tab into plan mode, the first prompt shows a toast and a teal row above the prompt, plan mode, effort xhigh for this mode; Shift+Tab out removes the row."></p>
<h1 align="center">Plan-mode effort</h1>
<p align="center">Effort <code>xhigh</code> while Claude plans, your session effort everywhere else.</p>
<p align="center"><a href="https://github.com/kochetkov-ma/claude-brewcode/stargazers"><img src="https://badgen.net/github/stars/kochetkov-ma/claude-brewcode?icon=github&label=stars" alt="GitHub stars"></a> <img src="https://img.shields.io/badge/Claude_Code-2.1.333%2B-d97706" alt="Requires Claude Code 2.1.333+"> <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT"></p>

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode && claude plugin install brewmod-plan-effort@claude-brewcode
```

Then run `/reload-plugins`. Needs Claude Code 2.1.333 or newer, no Node.js.

## Use

Plan with `/plan <your request>`. A row above the prompt shows the raise and goes when the planning ends:

```text
plan mode · effort xhigh for this mode · change: /plan-effort <level>
```

In plan mode (also `Shift+Tab` or `claude --permission-mode plan`) every message is raised. Where `/plan` opens a sidebar instead (fullscreen terminals from 110 columns on, not with Haiku 5.5), it is the turn that `/plan <your request>` starts.

`/plan-effort max` sets another level: `medium`, `high`, `xhigh` or `max`. `/plan-effort` shows the current state. The mod only raises, never touches your `/effort` setting and leaves subagents alone. Approve a plan with "manually approve edits" and 5.x models finish that turn at the plan level; with auto mode the raise ends at once.

[Full documentation](https://doc-claude.brewcode.app/mods/plan-effort/) | [All mods](../README.md#claude-code-mods) | [Release notes](../RELEASE-NOTES.md) | MIT, Maksim Kochetkov
