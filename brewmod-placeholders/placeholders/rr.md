---
name: "rr"
description: "Anti-regression review: regression, project standard and functional correctness axes"
insert: context
order: 40
group: review
priority: 2
header: "User typed `{token}` — Anti-regression review discipline is active for this turn:"
legacy: review-regression
---
Every significant phase gets a round in this order: simplify, review, fix.
1) Simplify, always: cut over-engineering, needless code; same behavior.
2) One review by a matching agent, else general-purpose; a large one by area.
   Axes: no regression (primary), project conventions and patterns, new
   functionality works. Finding = defect on an axis with path:line and evidence
   (failing command or input, broken caller).
   Double-check: someone other than its finder reproduces each finding.
3) Fix confirmed findings only, re-check; much code changed: whole round again.
After several phases: a last round on the whole change, a cross-review,
regression first.
In Plan mode put these steps into the plan. Brief each agent with goal,
area, acceptance and what is reviewed; it returns the verdict first.
