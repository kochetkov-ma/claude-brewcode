---
name: setup-status
description: "Shows which brewcode setups this project has, which are stale, broken or off, and the command that fixes each."
disable-model-invocation: true
allowed-tools: [Bash]
license: MIT
---

# Setup status

Read-only: it prints a report, changes nothing and asks nothing.

1. Run the script. If the prompt names plugins (`brewcode`, `brewdoc`, `brewtools`) or setups (`teams-setup`, ...), append those names as arguments.

```bash
node "${CLAUDE_SKILL_DIR}/scripts/setup-status.mjs" --project "${CLAUDE_PROJECT_DIR}"
```

2. Show its output unchanged, as Markdown and not in a code block, then say in one or two sentences, in the user's language, what to run first: `broken` before `stale`, one command per session, top to bottom. Never run those commands yourself.
3. Exit code 1 or 2: show the message. It means "not checked", never "all fine".

A `modified` or `custom` row is the user's own version: report it, do not offer to replace it. A `broken`, `disabled` or `missing` row without a command says in Found what only the user can do. After a `NOTE` line do not offer to install those setups here.
