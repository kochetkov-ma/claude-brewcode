---
name: "end"
description: "End the session: start nothing new, write a hand-over and the prompt for the next session"
insert: context
order: 2
header: "User typed `{token}` — End this session and hand its work over:"
---
[DIRECTIVE: END THE SESSION]

This session is almost out of tokens. Hand its work over. This wins over every
text here that starts agents or work.
1. Start nothing new: no agents, no tasks. Never stop a running agent. If one
   needs long, tell it to finish its current step, save its state and report.
2. Now, before you wait, write the hand-over with one call. It adds my words,
   tasks, agents, Git, plan, specs and transcripts; you give the notes:
sh "{plugin_root}/hooks/run-node.sh" "{plugin_root}/scripts/takeover.mjs" --own .claude/reports/<YYYYMMDD-HHMMSS>_handover/HANDOVER.md - <<'EOF'
<goal; my permissions, word for word; done and proven, not proven; next step>
READ IF NEEDED
<decisions with reasons, failed attempts, reports>
EOF
   Then send me the prompt it prints, marked DRAFT: English, one code block,
   slots filled; the text around it in my language.
3. When an agent returns, check its result and update HANDOVER.md.
4. When the last one is back, complete HANDOVER.md, send the prompt again,
   marked FINAL, and end. The prompt comes exactly twice.
In Plan mode write only the plan file; --own alone prints the facts for it.
++c: keep HANDOVER.md, unfinished worktrees and what agents use.
