---
id: T-SETUP-IGNORE-EXCEPTIONS
title: Setups make later files visible to Git
status: todo
priority: P2
owner:
epic:
spec: short
created: 2026-12-22
closed:
note:
---

## Context
A user's global ignore file often hides `.claude/`, `.mcp.json`, `CLAUDE.md` and `AGENTS.md`. The files of a setup go in with `git add -f`, but every file created later (a board task, an agent, a rule) stays invisible to `git status`. Seen in 10 of 15 repositories on 2026-12-22.
Open: does a setup write the exceptions into the project's `.gitignore`, or only name them in its report?

## Acceptance
- [ ] S1 after `apply` in a project with such a global rule, `git check-ignore --no-index` finds no rule for a new board task, agent, rule and skill, or the report names the exact lines to add
- [ ] S2 local files (`settings.local.json`, reports, worktrees, `*.bak.*`) stay ignored
