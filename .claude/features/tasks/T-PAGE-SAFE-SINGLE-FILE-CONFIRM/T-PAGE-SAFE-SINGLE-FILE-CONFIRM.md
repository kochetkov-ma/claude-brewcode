---
id: T-PAGE-SAFE-SINGLE-FILE-CONFIRM
title: brewpage-publish-safe asks before a single file with a secret-looking name
status: todo
priority: P3
owner:
epic:
spec: none
created: 2026-12-23
closed:
note:
---

## Context
Safe skill 1.0.4: `skills/brewpage-publish-safe/scripts/publish.mjs` `file` mode returns rc 0 for a single `secrets.json`; `pack` of a folder with it returns `confirm`, rc 2 (reproduced 2026-12-23 with fixtures, no upload).
Its runner also rejects `--review-sha256` for non-site types. A change is a Safe release; `brewdoc/skills/publish` handles this in T-PAGE-SINGLE-FILE-CONFIRM.
Open: when the owner makes that Safe release.

## Acceptance
- [ ] S1 A single file with a name matched by `SENSITIVE_RE` returns CONFIRM (rc 2) through the Safe runner and is published only after confirmation of its exact bytes
- [ ] S2 A Safe release carries the change
