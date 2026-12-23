<!-- Stable deep links, shared outside the repo: #demo and #full-text-demo. Keep the ids. -->
<p align="center"><img src="../assets/brewmods/placeholders-bottle.gif" width="260" alt="ASCII glass fermenter, bubbling; the tape label reads ++r · batch 01"></p>
<p align="center"><a id="demo"></a><img src="../assets/brewmods/placeholders.gif" width="800" alt="Claude Code: ++ opens the list of the ten built-in placeholders and ++r goes in; the band shows the text Claude receives; in the ++r round one agent simplifies the code, two review it, and three DB bugs are reproduced and then fixed; /placeholders global add ++db saves a new placeholder after one question; in plan mode Claude answers by the ++db rules, and ++db ++m together give a plan that keeps these rules and has simplify, review and fix as tasks."></p>
<h1 align="center">Prompt placeholders</h1>
<p align="center">Type <code>++r</code> in a Claude Code prompt and a saved instruction block goes along with it.</p>
<p align="center"><a href="https://github.com/kochetkov-ma/claude-brewcode/stargazers"><img src="https://badgen.net/github/stars/kochetkov-ma/claude-brewcode?icon=github&label=stars" alt="GitHub stars"></a> <img src="https://img.shields.io/badge/Claude_Code-2.1.333%2B-d97706" alt="Requires Claude Code 2.1.333+"> <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT"></p>

> [!NOTE]
> **Looking for ++m, ++r or +++?** The codewords `++go`, `++end`, `++take`, `++fast`, `++m`, `++a`, `++r`, `++rr`, `++c` and `+++` come with this mod. Install it once and they work in every prompt, next to placeholders you write yourself: see the [docs page](https://doc-claude.brewcode.app/mods/placeholders/).

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode && claude plugin install brewmod-placeholders@claude-brewcode
```

Then run `/reload-plugins`. Needs Claude Code 2.1.333 and Node.js 14.13.1, or newer.

## Use

| Type | Get |
|---|---|
| `++r check the diff` | The change simplified, then reviewed, then fixed; someone other than the finder reproduces every finding first. `++rr` puts regressions first |
| `Add the export. Deliver to production. ++go` | Work without you: no questions, own decisions, delivery by the flow of your project, a report at the end |
| `++end` | Before the limit hits: nothing new starts, running agents finish, a script writes the hand-over, and you get the prompt for the next session, at once and, if agents were running, again when the last one is back |
| `++take ++go` and the last screen of a session that hit its limit | The new session finds the old one in any profile, restores its tasks and finishes the work |
| `++fast` | For work that takes too long or grew beyond your request: a separate agent names the tasks, tests and reviews that are not needed, Claude drops them and ends with one round of simplify, review, fix |
| `++m`, `++a`, `+++` | Claude as a manager of agents, with rounds of simplify, review, fix; design before code; an hourly check against the goal |
| `++c` | Clean-up after the work: leftovers removed, merge and closing checked, a short report |
| `++arm`, `+++arm` | Several in one word: `++a ++r ++m`, and the same with `+++`. Your own names join in too |
| <a id="full-text-demo"></a>`/placeholders show ++r` | The whole text of a placeholder, printed without asking Claude |
| `/placeholders add ++db: always use the staging DB` | Your own placeholder, saved after one dialog |
| `++/` anywhere in a message | The message goes out as typed |

[Full documentation](https://doc-claude.brewcode.app/mods/placeholders/) | [All mods](../README.md#claude-code-mods) | [Release notes](../RELEASE-NOTES.md) | MIT, Maksim Kochetkov
