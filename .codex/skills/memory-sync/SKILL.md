---
name: memory-sync
last_updated: "2026-12-22"
update_every: 14d
description: Check this repository's own instructions against the current code, remove repeats and stale facts, and shorten them. Only when the user asks for it.
---

# Memory sync

## Files

- May change: `AGENTS.md`, `.claude/rules/*.md`, `.codex/skills/*/SKILL.md`; fewer when the request names files or says "only rules". A narrower request always wins; needed changes outside it are proposals.
- Evidence only: code, scripts, configuration, workflows, public docs, reports, everything inside the plugin folders. A `SKILL.md` there is a product, not an instruction.
- Never: instructions in the home folder, secrets, session data. Codex memory changes only on a direct request and by its own policy; calling this skill is not that request.

Facts to compare with: this session by default; else the branch, commit or range the user names, or "all" for every checkable statement in the files above. "Hard" also drops generic advice and checks that each `paths:` pattern still matches files; it never widens the scope. Name the files, the source of facts and the depth before you edit.

## Work

1. Save a copy of each file outside the tree. Read a file again right before you change it; others may be editing.
2. Check each statement against code or a command: true, stale or unproven. Correct stale ones, keep unproven ones and list them. A decision or prohibition of the owner stays, also when the code breaks it today.
3. One home per fact, the narrowest that reaches every reader: orientation, checks and release in `AGENTS.md`; constraints for some paths in a rule; procedure in a skill. Everywhere else a pointer or nothing. An exception to a rule is not a repeat.
4. Shorten: whole sections nobody acts on first, words last. Keep conditions, exceptions, negations, the strength of each must and may, exact values, paths, error strings and rule ids.
5. A file grows only for a correction or a missing pointer. Create no new files unasked.
6. Rule added, renamed or removed: fix its row in `AGENTS.md`.

## Check and report

Read every removed line again: it stands elsewhere for the same reader, or you can say why nobody needs it. Let a subagent that did not edit compare the copies with the result; without one, say that this check is missing. Then `node .codex/scripts/validate-setup.mjs` with rc 0.

Report changed files with bytes before and after, corrected facts with evidence, dropped facts with the reason, unproven statements, proposals.
