---
id: T-SETUP-FOREIGN-LINT
title: Installed scripts must not break the lint of the project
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
In a TypeScript repository `npm run lint` took in the new `.mjs` files below `.claude/` and failed with 28 errors; an exception for `.claude/**` in `eslint.config.js` solved it.

## Acceptance
- [ ] S1 after `apply` the report names a linter of the project that reads `.claude/`, with the exception to add
