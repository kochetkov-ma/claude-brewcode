---
id: BUG-SETUP-BOARD-UPGRADE-LINKS
title: Board upgrade leaves links to the moved files broken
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
The upgrade of an old board moves tasks to `tasks/<ID>/` and specs to `commons/`. Links in README, docs, CLAUDE.md, agents and code comments keep the old path, and the setup forbids itself to touch those files. Text that explains the old order (the folder means the status) stays wrong too.
Open: does the upgrade correct the paths itself or print the list of files?

## Acceptance
- [ ] S1 after an upgrade a search for each old path outside the board's archive finds nothing, or the report lists every hit with file and line
