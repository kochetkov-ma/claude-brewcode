# Move old task documents onto the board

After an install, when the user agreed; you do it yourself, without agents. Ids, text and levels follow `<target>/.claude/features/TRACKER.md`: read it first. Never change a source document.

1. Open each document that `detect` listed, and those of the same kind that `CLAUDE.md` or a README links to. Invent no task.
2. Sort the items:

| Item | Goes to |
|---|---|
| in work now | `--status progress` |
| planned and clear enough for Acceptance | `--status todo` |
| an idea, unclear or thin | `--status backlog`, in the words of the document |
| finished, and later work still needs to know it | `--status todo` with ticked boxes, then `set <ID> --status closed --note '<result, date>'` |
| other finished work, out of date, noise | nowhere; count it |
| the same task again | into the text of the first one |

3. One `add` per task, with priority and spec level; the last line of Context is `Source: <path>`. Put several into one command, below 10,000 characters:

```bash
node "<target>/.claude/features/tasks.mjs" add T-API-REFUNDS 'Refunds for the payments API' --status todo --priority P2 --spec none --body - <<'EOF'
## Context
Customers wait days for a refund.
Source: TODO.md

## Acceptance
- [ ] S1 a refund is booked within a minute
EOF
```

4. `view` and `view backlog`: compare the counts with your list.

Report the tasks per status, what was joined or left out and why, and the documents the user can now delete or replace by a link.
