---
paths:
  - ".claude/features/**"
{{STAMP}}
---

# Task board rules

Procedure and every rule: `.claude/features/TRACKER.md`; read it before you change the board.

- `board.md` is the list. A task move changes the file, its `status:`, the board and `PROGRESS.md` in one change.
- Start of work: `todo -> progress` first. End of work: close or park. One task: do it directly (`/task-board`). Several, a groom or a repair: the `task-tracker` agent.
- Timers belong to the main session (TRACKER 11).
- Commit `.claude/features/**` after a close. No root `TODO.md`.
