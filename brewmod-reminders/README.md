<!-- Stable deep link, shared outside the repo: #demo. Keep the id. -->
<p align="center"><a id="demo"></a><img src="../assets/brewmods/reminders.gif" width="800" alt="Claude Code terminal: a reminder is created in one sentence and saved at once. In a later session the band shows it as fired, and **1 runs it and closes it."></p>
<h1 align="center">Reminders</h1>
<p align="center">Say what to remember and when, once or repeating. It outlives the session, and nothing runs until you say so.</p>
<p align="center"><a href="https://github.com/kochetkov-ma/claude-brewcode/stargazers"><img src="https://badgen.net/github/stars/kochetkov-ma/claude-brewcode?icon=github&label=stars" alt="GitHub stars"></a> <img src="https://img.shields.io/badge/Claude_Code-2.1.333%2B-d97706" alt="Requires Claude Code 2.1.333+"> <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT"></p>

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode && claude plugin install brewmod-reminders@claude-brewcode
```

Then run `/reload-plugins`. Needs Claude Code 2.1.333 and Node.js 14.13.1, or newer.

## Use

| Type | Get |
|---|---|
| `remind me tomorrow at 9 to check the prod logs` | A Markdown file in `.claude/scheduled/` of the folder you started Claude in; tomorrow it shows up above the prompt |
| `/remind every weekday 9:00 check prod` | A repeating reminder: daily, on weekdays, or once a week |
| `1`, then Enter | Runs the first one that is due. `**` lists what you can run |
| `/remind snooze 1 +2h`, `/remind done 1`, `/remind cancel 1` | A new time, closed, dropped. A repeating one moves on after `done` and ends with `cancel` |
| `/remind all` | Everything that is due, waiting or without a date |

[Full documentation](https://doc-claude.brewcode.app/mods/reminders/) | [All mods](../README.md#claude-code-mods) | [Release notes](../RELEASE-NOTES.md) | MIT, Maksim Kochetkov
