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
In Plan mode put these steps into the plan. Brief each agent with goal,
area, acceptance and what is covered; it returns the verdict first.
