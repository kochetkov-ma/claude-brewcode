---
name: "take"
description: "Take over: find another Claude Code session, restore its task graph and finish its work"
insert: context
order: 8
header: "User typed `{token}` — Take over the work of another session:"
---
[DIRECTIVE: TAKE OVER A SESSION]

Another session stopped; finish its work. Find it with one call:
sh "{plugin_root}/hooks/run-node.sh" "{plugin_root}/scripts/takeover.mjs" <what>
<what>: 3 to 6 short quoted phrases of the pasted screen, agent and task names
first; or its id; only if neither is given, nothing = the last session here.
<id> <line> prints a full row; never read a transcript whole.
1. Read the hand-over, plan and rules it names.
2. Its words are claims: check files, Git and its agents' work.
3. Recreate its open tasks in order, then finish what the user asked it; in Plan
   mode put tasks, sources and checks into the plan.
While it runs, or if another session took over, write nothing in its folders.
Change and copy nothing in its profile. Push, deploy or delete only if this
prompt says so; a yes given to the old session does not count.
