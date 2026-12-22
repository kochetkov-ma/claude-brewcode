---
id: BUG-SETUP-SEMBLE-PRODUCT-MCP
title: semble-setup must not write into a shipped .mcp.json
status: todo
priority: P2
owner:
epic:
spec: none
created: 2026-12-22
closed:
note:
---

## Context
In a repository whose root is a plugin (`.codex-plugin/plugin.json` or `.claude-plugin/plugin.json` beside `.mcp.json`) the root `.mcp.json` is a product file: a search server there would reach every user of the plugin. By its contract semble-setup writes the server into that file. It was kept out by hand; the run itself was not tried.

## Acceptance
- [ ] S1 with a plugin manifest at the root and a tracked `.mcp.json` the setup changes nothing in that file and says why
- [ ] S2 `apply` lists it as SKIP with that reason
