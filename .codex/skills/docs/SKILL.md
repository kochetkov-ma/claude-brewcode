---
name: docs
last_updated: "2026-12-21"
update_every: 14d
description: Write, fix or review the public documentation of this repository - READMEs, release notes, docs-site pages, navigation. Use for every change to them.
---

# Public documentation

[docs.md](../../../.claude/rules/docs.md) holds the rules for levels, pages, checks and release notes: read it first, and [astro-avoid.md](../../../.claude/rules/astro-avoid.md) before a page or component. This file adds only the procedure. Project instructions, code comments and work reports are not public documentation.

## Scope

Take the task from the request, in any language:

- review: write nothing and report findings; without a target, all public docs;
- fix: only the named files;
- document a skill, agent, hook, mod, a whole plugin or the repository: every level that names it, missing pages included.

If the target is unknown, show the candidates and ask once. A command named like a release or deploy in the request is a topic, not permission to run it.

## Work

1. Read the product source for commands, options, defaults and output. Copy nothing from old docs without checking it there.
2. Write. Separate pages may go to subagents, one owner per file; `navigation.ts` and each index page have a single owner. A subagent does not delegate further and makes no Git writes.
3. Let three subagents review the same files without seeing each other's results, instead of the single second reader in docs.md: one for commands and facts against the source, one for missing levels, links, imports and page shape, one for repetition and filler. Each finding names file, lines, severity, evidence and fix.
4. Accept a finding that two of the three share. Check a serious finding of one reviewer against the source yourself; a majority never dismisses a proven defect.
5. Fix, then have one fresh reviewer check the fixes. Stop after two such rounds and report what is left.
6. Run the checks of docs.md after the last edit.

## Report

Files changed or reviewed, findings fixed and open, checks run with their result, and what is not proven. A local build does not prove the live site. After an authorized publication open every changed page, find its new sentence, keep a screenshot under `.codex/reports/<YYYYMMDD-HHMMSS_name>/` and close the browser.
