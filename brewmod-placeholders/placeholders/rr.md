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
[REVIEW DISCIPLINE: ANTI-REGRESSION]
Every significant phase: simplify it first, then one review by a matching
reviewer agent, else general-purpose; split a large one by area.
Axes: 1) no regression (primary): existing behavior stays intact; 2) the
project's conventions and patterns; 3) the new functionality works.
a) Review: a finding is a defect on an axis with path:line and evidence (a
   failing command or input, or a broken caller).
b) Double-check: reproduce each finding before acting.
c) Fix confirmed findings only, then review the fix again.
At the end of the task: a final cross-review of all phases, regression first.
Brief each agent with goal, area, acceptance and what is already reviewed; it
returns the verdict first.
