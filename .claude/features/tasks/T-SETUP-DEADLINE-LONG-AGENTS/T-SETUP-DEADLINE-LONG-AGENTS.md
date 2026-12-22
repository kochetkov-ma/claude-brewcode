---
id: T-SETUP-DEADLINE-LONG-AGENTS
title: agent-deadline-setup asks or finds out which agents run long
status: todo
priority: P3
owner:
epic:
spec: none
created: 2026-12-22
closed:
note:
---

## Context
The default of 20 minutes per subagent cut a reviewer that waits for browser and 3D runs in the middle of its work, one hour after the setup. The cure was `byAgentType` in `.claude/agent-deadline.json`.

## Acceptance
- [ ] S1 under `auto` the report names `byAgentType` with an example, and the agents whose own text speaks of long runs get a longer limit
