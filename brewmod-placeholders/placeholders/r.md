---
name: "r"
description: "Two-phase review: review every significant change, then double-check each finding"
insert: context
order: 40
group: review
priority: 1
header: "User typed `{token}` — Two-phase review discipline is active for this turn:"
legacy: review-double
---
Every significant change gets a round in this order: simplify, review, fix.
1) Simplify, always by a separate agent: cut over-engineering, same behavior.
2) Then review by several matching agents, else general-purpose; big: by area.
   Finding = defect with path:line, evidence (failing command or input).
   Double-check: someone other than its finder reproduces each finding.
3) Fix confirmed findings only, re-check; much code changed: whole round again.
Wait for all agents of 1) before 2), of 2) before 3). In Plan mode plan these
steps. Brief agents: goal, area, acceptance, what is covered; verdict first.
