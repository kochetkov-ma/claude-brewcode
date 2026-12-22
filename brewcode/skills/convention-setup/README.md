# Convention setup

Reads your repository and writes three short documents to `.claude/convention/`, so that later sessions copy the right code instead of guessing:

| Document | Answers |
|---|---|
| `reference-patterns.md` | which file to copy for which work, and what not to copy |
| `testing-conventions.md` | test bases, helpers, traps |
| `project-architecture.md` | where things live, build, generated code, deliberate deviations |

They hold only what a model would get wrong without them: no code copies, no general advice. Every row points to a real `path::symbol`.

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewcode@claude-brewcode
```

## Usage

```
/brewcode:convention-setup install
/brewcode:convention-setup install only src/billing, no rules
/brewcode:convention-setup upgrade, read the code again
```

| Mode | What happens |
|---|---|
| `status` | which documents exist and what loads them; default once they exist |
| `install` | a script picks the files by commits and imports, 1-3 workers write, a script checks every reference, one verifier checks every row |
| `upgrade` | refreshes stamps and repairs rows whose file or symbol is gone. Your own wording stays; new rows are only added, and only if you ask to read the code again |
| `enable`, `disable` | restores the loading rule or parks it as `convention.md.disabled` |
| `uninstall`, `purge` | removes the loading rule; `purge` also deletes the three documents. To start over, `purge`, then `install` |

Sessions load the documents through `.claude/rules/convention.md`. If your CLAUDE.md or AGENTS.md already names `.claude/convention/`, no rule is written. Rules that must always hold are offered once and go into your own `.claude/rules/`; no mode removes them.

Run it before `/brewcode:teams-setup`. To shorten the documents later, use `/brewtools:text-optimize`.

## Documentation

[convention-setup](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/)
