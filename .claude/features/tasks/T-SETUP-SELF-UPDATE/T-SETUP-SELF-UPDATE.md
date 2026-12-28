---
id: T-SETUP-SELF-UPDATE
title: "freshness-setup: everything Claude reads in a project keeps itself true"
status: closed
priority: P2
owner: claude
epic:
spec: short
created: 2026-12-28
closed: 2026-12-28T22:26:50.347Z
note: released in 8.6.0
---

## Context
Files that Claude reads in a project (agents, skills, rules, CLAUDE.md, convention documents, on request other documents) go stale when the code moves on. The owner wants them to keep themselves true, autonomously: no question and no proposal, unlike the former docsync. One format in the frontmatter: `last_updated`, `update_every`, optional `update_protocol` of limited length. A fast hook finds an overdue file, the model compares and corrects it after its task. An instruction in the project says which files take part, for how long and which never; one rule line makes the model keep the fields in new files. A setup installs this, per project or globally, recommends the mode (`files` or `memory-sync`) and can be run again. The plugin itself needs an answer too.
Phase now: design. Implementation starts with the owner's go.

## Acceptance
- [x] S1 The format is defined in one text, and everything of ours that writes such files refers to it
- [x] S2 `/brewcode:freshness-setup` installs, changes the mode, switches off and removes; dates, periods, protocols, limits and edits of the owner survive a second run and an upgrade
- [x] S3 An overdue file is corrected and dated after the task of a session, a fresh one stays untouched, nobody is asked; measured on Haiku and Sonnet for an agent, a rule and CLAUDE.md
- [x] S4 It is decided and written down how files that are the same in every project, and the plugin itself, stay current
