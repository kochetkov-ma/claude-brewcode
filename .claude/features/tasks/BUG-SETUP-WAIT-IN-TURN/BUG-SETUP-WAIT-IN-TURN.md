---
id: BUG-SETUP-WAIT-IN-TURN
title: Skills that end their turn while agents work cause permission prompts
status: todo
priority: P2
owner:
epic:
spec: none
created: 2026-12-27
closed:
note:
---

A skill loses its `allowed-tools` when its turn ends, so every later Bash call may ask for permission in a terminal with default settings. Rule and probe: `brewcode/references/execution-model.md`, Tool pre-approval. Solved in ci-tests, e2e (16 -> 0 prompts) and convention-setup (5 -> 0) with v8.5.0.

Still "end the turn and go on when every agent has reported":
- `brewtools/skills/task-board-setup/templates/task-spec.md`
- `brewdoc/skills/memory-sync-setup/references/SKILL.md.template`
- `brewtools/skills/text-optimize/SKILL.md` (its Codex copy: `DENY` in `.codex/scripts/generate-compat.mjs`)
- `brewcode/skills/superreview-setup/SKILL.md`
- `brewcode/skills/teams-setup/references/mode-install.md`

The template of superreview stays as it is: 1 prompt, 0 with the rule that `install` names.

Done when each skill is counted live before and after with default settings (`--setting-sources project,local`, `CLAUDE_*` unset), and only those that really ask are changed as in `brewcode/skills/e2e/SKILL.md`, Agents. Emitted files need their Migration line.
