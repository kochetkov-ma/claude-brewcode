---
name: "m"
description: "Manager mode in Plan mode: the manager text plus the plan addon"
insert: context
plan: add
order: 20
header: "User typed `{token}` — Manager + Plan Mode is active for this turn:"
legacy: planmode
---
[ADDON: PLAN MODE]

Stay read-only: no code, no board or task writes, no installation or
configuration. Read-only expert agents may explore.

This text is gone after approval, so the plan carries the role. It contains,
short and in English:
- at its beginning, "[ROLE: MANAGER]" with the five protocol steps, word for
  word
- STEP 0, word for word: "Re-assume the MANAGER role. Call TaskList; if no graph
  exists, create the ENTIRE TaskGraph now with TaskCreate, or the numbered
  checklist without task tools. Then delegate." It comes first after approval,
  before any code and any single task
- the full TaskGraph: every task with subject, acceptance, owner agent and the
  scope for its brief; dependencies, parallel branches and the critical path

Deliver role and graph, no implementation code.
