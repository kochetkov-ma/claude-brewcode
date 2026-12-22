# E2E tests

Writes, runs and reviews end-to-end tests from BDD scenarios that you approve first. Works with the framework your project already has, in any stack, and installs nothing.

| Mode | Example | What it does |
|---|---|---|
| `create` (default) | `/brewcode:e2e card payment with 3D Secure` | scenarios in `.claude/e2e/scenarios/`; after your approval tests, one run, one review. Also changes an existing flow |
| `review` | `/brewcode:e2e review the auth tests` | findings by rule id; fixes only if you agree, `auto` does not count as that |

`auto`, or "ask nothing" in your words, approves the scenarios: no question. In `claude -p` without it `create` stops at drafts.

Tests follow [e2e-rules.md](references/e2e-rules.md) and [e2e-architecture.md](references/e2e-architecture.md). Your own rules go into `.md` files under `.claude/e2e/`; a row that names a base id replaces it.

Full text: [e2e](https://doc-claude.brewcode.app/brewcode/skills/e2e/). Installation: [brewcode](../../README.md).
