---
name: "end"
description: "End the session: start nothing new, write a hand-over and the prompt for the next session"
insert: context
order: 2
header: "User typed `{token}` — End this session and hand its work over:"
---
Tokens are almost gone: hand the work over. This overrides every text here that
starts agents or work.
1. Start nothing new: no agents, no tasks. Delete this session's timers; the
   hand-over keeps their text. Never stop a running agent; tell a slow one to
   finish its step, save and report.
2. At once, before you wait, run this. It adds my words, tasks, agents, Git,
   plan, specs, transcripts:
sh "{plugin_root}/hooks/run-node.sh" "{plugin_root}/scripts/takeover.mjs" --own .claude/reports/<YYYYMMDD-HHMMSS>_handover/HANDOVER.md - <<'EOF'
<goal; my permissions, word for word; proven, not proven; next step; open tasks
if you have no task tools>
READ IF NEEDED
<decisions and why, failed attempts, reports>
EOF
   Send me the prompt it prints: one English code block, slots filled. Above the
   block, in the language of my messages: DRAFT, or FINAL if no agent runs.
3. An agent returns: check its result, add it to HANDOVER.md.
4. After the last one, always: run the same call with HANDOVER-FINAL.md and
   complete notes; only it writes that file. Send the prompt it prints as FINAL,
   end.
Plan mode: the hand-over goes into the plan file, write nothing else; --own
alone prints the facts.
++c: keep the hand-over, unfinished worktrees and what agents use.
