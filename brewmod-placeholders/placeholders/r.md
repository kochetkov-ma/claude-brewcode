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
[REVIEW DISCIPLINE: DOUBLE-CHECK]
Every significant change: simplify it first, then a review by several matching
reviewer agents, else general-purpose; split a big one by area.
1) Review: a finding is a defect with path:line and evidence (a failing command
   or input).
2) Double-check: reproduce each finding.
3) Fix confirmed findings only.
Brief each agent with goal, area, acceptance and what is already covered; it
returns the verdict first.
