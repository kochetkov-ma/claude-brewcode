---
name: superreview
last_updated: "2026-12-21"
update_every: 14d
description: Review a change, a path or the whole project for intent, correctness, reuse and clarity; every serious finding is checked independently, the result is one report, nothing is fixed.
---

# Superreview

Write only the report. Never edit reviewed code, instructions or this skill, also when asked for quorum or critics; list fixes and instruction drift as proposals.

## Scope and depth

Paths, revisions and exclusions in the request win. Otherwise review staged, unstaged and untracked changes; with a clean tree the last two commits. A file that Git ignores still counts when it was named. Reading callers to understand behavior does not widen the scope.

Quick is the default. Deep is for a request that says deep, complete, before merge or before release. Depth never changes the scope. State scope, depth and planned checks before you start. Freeze the diff or the revisions, and read cited lines again before you report, because others may edit at the same time.

Read `AGENTS.md` and the rules whose condition matches the reviewed files. Run the checks they name once, in a copy where a check writes files. Give each check with its exit code; a check that did not run is listed as not run.

## Passes, in this order

1. **Intent.** Map each requirement of the request, issue or approved plan to the code that delivers it: delivered, partial, missing, unknown. The newest explicit request wins over older plans. Look for extra behavior too. Before you call something missing, search for its synonyms in code, wiring and tests. Without a written requirement the baseline is unknown and scope findings are P2 at most.
2. **Reuse and simplicity.** Name the existing function, library or contract and its callers before you propose a new or merged one.
3. **Correctness and safety.** Regressions, input and output contracts, errors, stored data, secrets, concurrency, versions.
4. **Clarity.** Ownership, needless complexity, stale documentation, tests that prove nothing.

For product files also check: hook event names and JSON output; shell fences in bash and zsh; frontmatter and prompt contract as in [authoring.md](../../../.claude/rules/authoring.md); stamps, emitted files and the `setup-status` roster; the Codex copies in `brewtools/.codex/` with `node .codex/scripts/generate-compat.mjs --check`, never by regenerating them; that `upgrade` keeps user edits. Take requirements from current sources, not from remembered counts or versions.

Deep: give disjoint file groups to read-only subagents, each with goal, scope, check results and the finding fields below.

## Findings

Fields: file and lines, category, priority, claim (trigger, behavior, violated requirement), evidence (quote, or command and result), impact, smallest fix.

- P0: outage, data loss, serious breach, a critical requirement proven missing.
- P1: significant wrong behavior or a crossed boundary.
- P2: material maintenance, reuse, scope or test gap.
- P3: small local improvement.

Somebody who did not write the finding rereads the code, looks for a counterexample and marks it confirmed, rejected with the reason, or unvalidated. Quick: all P0, P1 and other findings about behavior or scope. Deep: every finding. Without subagents do a separate second pass and say so. Votes are no proof: a confirmed finding of one reviewer stays. Merge findings only when cause and affected behavior are the same.

## Report

`.codex/reports/<YYYYMMDD-HHMMSS>_superreview/REPORT.md`: scope and revisions, checks, intent map, confirmed findings by priority, unvalidated ones, rejected ones with reasons, limits, next steps. An unvalidated P0 or P1, or a missing check, means the review is incomplete, not clean. Sum up the result in the chat.
