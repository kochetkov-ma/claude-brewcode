# E2E Testing

BDD scenarios and autotests from one command: `install` creates five project-tuned `e2e-*` agents, `create` writes scenarios and tests with review cycles and runs them once, `review` runs a 3-reviewer quorum. Stack-agnostic (Java, Python, JS/TS and others).

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewcode@claude-brewcode
```

Then run `/brewcode:e2e install` once per project.

## Usage

`/brewcode:e2e [prompt] [status|install|create|update|review|rules]`

| Mode | Command | Purpose |
|------|---------|---------|
| install | `/brewcode:e2e install` | Analyze project, create or upgrade 5 E2E agents, generate rules, save config + analysis |
| create | `/brewcode:e2e create [prompt]` | BDD scenarios, your approval, autotests, review cycles, one real run |
| update | `/brewcode:e2e update [prompt]` | Change existing scenarios (re-approved) and tests, then run them |
| review | `/brewcode:e2e review [prompt]` | Multi-agent quorum review (3 reviewers, 2/3 consensus) |
| rules | `/brewcode:e2e rules [prompt]` | Read and rewrite `.claude/e2e/e2e-rules.md` via architect + WebSearch |
| status | `/brewcode:e2e status` | Read-only infrastructure status (agents, rules, config, artifacts) |

```bash
/brewcode:e2e create "checkout flow"
```

Agents created by `install`: `e2e-architect`, `e2e-scenario-analyst`, `e2e-automation-tester`, `e2e-manual-tester` (sonnet, runs and triages new tests), `e2e-reviewer` (read-only). Review loops stop after 3 reviews, then you decide. On a repo that had no `.claude/agents/` before `install`, restart the session so Claude Code loads the new agents; until then the skill inlines them.

Project rules live in `.claude/e2e/e2e-rules.md`. A mode word is explicit only as the first word (`write tests for the status page` is `create`). No mode word: `status` when any `e2e-*` agent or `.claude/e2e/config.json` exists, otherwise `install`; `install` never overwrites existing agents without asking.

## Documentation

Full docs: [e2e](https://doc-claude.brewcode.app/brewcode/skills/e2e/)
