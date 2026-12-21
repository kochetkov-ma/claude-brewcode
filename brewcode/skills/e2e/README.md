# E2E tests

Writes, runs and reviews end-to-end tests from BDD scenarios you approve. Works with any stack: Java, Python, JS/TS, C# and others. Nothing is installed into the project.

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewcode@claude-brewcode
```

## Usage

`/brewcode:e2e [prompt] [create|review]`

| Mode | Example | Result |
|---|---|---|
| `create` (default) | `/brewcode:e2e checkout flow with 3D Secure` | scenarios in `.claude/e2e/scenarios/`, tests in your test folder after you approve the scenarios, one run, one review |
| `review` | `/brewcode:e2e review auth tests` | findings by rule id; fixes only if you agree |

`create` also changes an existing flow: name it in the prompt.

Tests follow two files you can read or cite from your own agents: [e2e-rules.md](references/e2e-rules.md) and [e2e-architecture.md](references/e2e-architecture.md). Put project rules in `.claude/e2e/rules/`; a rule there that names a base id replaces it.

## Documentation

Full docs: [e2e](https://doc-claude.brewcode.app/brewcode/skills/e2e/)
