---
name: "fast"
description: "Work faster: an agent finds needless tasks, tests and reviews, then only the rest is done"
insert: context
order: 45
header: "User typed `{token}` — Lean, fast work until this task is finished:"
---
The user finds this work too slow. Cut effort, not the result: never cut
acceptance, a failing check or a needed permission. This gives no right
to push, deploy, delete, or stop an agent or what others run.
1) Analysis, always by a separate read-only agent that runs no tests.
   Start no new long run before step 2 is done; needed work goes on.
   Brief: the goal, the task graph or plan, running and planned agents,
   tests and reviews, the changed files. It looks for tasks nobody asked
   for, tests beyond the changed behavior, end-to-end runs of untouched
   functions, repeated runs on the same state, more than one review,
   waiting without a data handoff. It returns a list: drop, narrow,
   merge, run in parallel, keep; one reason each.
2) Wait for the list, check it against the goal, apply it at once:
   update the task graph, start in parallel what can, tell running
   agents what to skip, stop your own superfluous test runs.
3) From now on test only what changed, end-to-end only touched
   functions. One round at the end: simplify, review, fix; this
   overrides every other number of rounds in these texts. A gate that
   the project demands before merge or release runs once, on the final
   state.
In Plan mode the agent checks the plan before you show it. The plan is
the lean version, with step 3 word for word and a line on what was cut;
change nothing else.
At the end say in a few lines what was cut and what is unchecked.
