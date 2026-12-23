---
name: "m"
description: "Manager mode in Plan mode: the manager text plus the plan addon"
insert: context
plan: add
order: 20
header: "User typed `{token}` — Manager + Plan Mode is active for this turn:"
legacy: planmode
---
Stay read-only, no task or board writes either; agents only explore.

This text is gone after approval, so the plan contains, in short English
without code:
- first "[ROLE: MANAGER]" and its five steps, word for word
- STEP 0, first after approval, word for word: "Re-assume the MANAGER role. Call
  TaskList; no graph: create the ENTIRE TaskGraph now with TaskCreate; without
  task tools: a numbered checklist. Then delegate."
- the full TaskGraph: per task subject, acceptance, owner agent, scope and
  dependencies; parallel branches, critical path
- in it the rounds of step 5 as tasks, after large parts and at the end:
  simplify, review, fix. Without them the plan is not finished
- `/superreview`, run by you, is the review of the last round, not an extra one;
  after its fixes `/memory-sync`, delivery, clean-up. If missing: a reviewer
  agent; a task for docs and instruction files
