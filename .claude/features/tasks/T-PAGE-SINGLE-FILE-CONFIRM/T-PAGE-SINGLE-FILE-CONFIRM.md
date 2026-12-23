---
id: T-PAGE-SINGLE-FILE-CONFIRM
title: "/brewdoc:publish asks before a single file with a secret-looking name"
status: closed
priority: P3
owner: kochetkov-ma
epic:
spec: none
created: 2026-12-23
closed: 2026-12-23T16:21:59.712Z
note: "Release 8.4.1: a single file with a secret-looking name, or a ZIP sent as a file with such a name inside, asks first; suite-security 93/93, sync --check rc 0"
---

## Context
The local check of `brewdoc/skills/publish/scripts/publish.mjs` asks first for a name such as `secrets.json` inside a folder or ZIP (`SENSITIVE`, rc 2). The same file given alone passes: `file` mode, rc 0, no output (reproduced 2026-12-23). The user should get the same question for a single file.
`skills/brewpage-publish-safe` has its own copy: changing it is a Safe release, decided separately, not part of this task.

## Acceptance
- [x] S1 A single file with a name matched by `SENSITIVE_RE` (such as `secrets.json`) returns CONFIRM (rc 2) through the runner and is published only after the same confirmation as a folder or ZIP
- [x] S2 `skills/brewpage-publish` and `openclaw/brewpage-publish` carry the change through `node .codex/scripts/sync-brewpage-publish.mjs`; its `--check` passes
- [x] S3 One test row in `brewdoc/skills/publish/tests/` covers the single-file case and passes
- [x] S4 The sentence "A single file is not checked that way: look into it yourself." in `web/docs/src/content/docs/brewdoc/skills/publish.mdx` describes the new behavior
