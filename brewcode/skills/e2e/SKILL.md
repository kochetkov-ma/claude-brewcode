---
name: e2e
description: "BDD scenarios + layered E2E autotests (any stack) with quorum review: install/create/update/review/rules/status."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [status|install|create|update|review|rules]"
allowed-tools: [Read, Write, Edit, Glob, Grep, Bash, 'Bash(bash ${CLAUDE_SKILL_DIR}/scripts/put.sh *)', Agent, AskUserQuestion, Skill, WebSearch, WebFetch]
model: opus
license: MIT
---
<!-- brewcode-meta: version=6.16.1 content_version=6.16.0 generated_by=brewcode:e2e -->

<instructions>

# E2E Testing

Full-cycle E2E orchestration: install project-tuned agents, write BDD scenarios and autotests, run them, review by quorum.

---

## Prompt contract

`$ARGUMENTS` is one free-form RU/EN prompt; mode tokens and flags may sit anywhere in it.

| Mode | EN keywords | RU keywords | Mutates? |
|------|-------------|-------------|----------|
| `status` | *(empty)*, `status`, `check`, `show` | `статус`, `проверь`, `покажи` | no |
| `install` | `install`, `setup`, `set up`, `init` | `настрой`, `установи`, `поставь` | yes |
| `create` | `create`, `write`, `add tests`, `new scenario` | `создай`, `напиши`, `добавь тесты` | yes |
| `update` | `update`, `refresh`, `sync tests` | `обнови`, `актуализируй` | yes |
| `review` | `review`, `quorum`, `validate` | `ревью`, `провалидируй` | yes |
| `rules` | `rules`, `conventions`, `e2e rules` | `правила`, `конвенции` | yes |

1. Mode: a mode token is explicit only as the FIRST word (after flags); later in the prompt a mode
   name is target prose and scores like any keyword (`write tests for the order status page` ->
   `create`). Else the most distinct whole-word keyword hits (table above); a tie -> the keyword that
   comes first (no mode here is destructive). No hit or empty -> `status` if installed (any
   `.claude/agents/e2e-*.md` or `.claude/e2e/config.json`), else `install`.
2. Scope: prose that is not a mode/id/path is still input: take the id, path or target from it.
3. Ask: at most ONE `AskUserQuestion` (max 4 questions) to resolve mode and scope, before any work, only when the answer
   changes what gets written. A read-only run asks nothing.

Print once, before the first action (labels literal, values in the conversation language):

```
PLAN — brewcode:e2e
INPUT:  <arguments verbatim, or "(empty)">
MODE:   <resolved> — <explicit | matched keyword: X | default>
SCOPE:  <resolved paths / target / level / flags>
DO:     <2-5 imperative bullets>
RESULT: <what the user ends up holding>
```

---

## Phase 0: Parse Arguments

**EXECUTE** using Bash tool (quoted heredoc: the shell never parses the prompt):
```bash
bash "${CLAUDE_SKILL_DIR}/scripts/detect-mode.sh" - <<'__SKILL_ARGS__' && echo "OK" || echo "FAILED"
$ARGUMENTS
__SKILL_ARGS__
```

The script applies the Prompt contract and prints `MODE:`, `REASON:` (the PLAN `MODE` reason),
optionally `PROMPT:`, then `E2E_AGENTS:` (count of `.claude/agents/e2e-*.md`), `AGENTS_DIR:` (`yes|no`:
`.claude/agents/` exists now), `PLUGIN_VERSION:`, `CONTENT_VERSION:`, `GENERATED_BY:`, `LAST_UPDATED:`
(`YYYY-MM-DD`). Store all. Every file this skill writes (`.claude/e2e/config.json`,
`.claude/e2e/e2e-rules.md`, `.claude/e2e/analysis.md`, `.claude/agents/e2e-*.md`,
`.claude/rules/e2e-conventions.md`) takes `version`, `content_version`, `generated_by`, `last_updated`
from these lines, never hardcoded; the `.md` ones add `doc_type: llm`. A value that is not `X.Y.Z` /
`YYYY-MM-DD` -> write nothing, report it.

> **STOP if FAILED** — on an `ERROR:` line (an unsupported verb such as `uninstall`/`purge`, or an
> unresolvable plugin version or `content_version`, i.e. a broken install) report it verbatim and stop,
> `status` included; never fall back to INSTALL.

---

## Phase 1: Display Detection

Print the PLAN block (Prompt contract) now, before Phase 2: `MODE:` + `REASON:` from Phase 0,
`SCOPE:` = `PROMPT:` or "none".

---

## Phase 2: Load References

Read only what the mode needs (all under `${CLAUDE_SKILL_DIR}/references/`):

| MODE | Read |
|------|------|
| install | `mode-install.md`, `e2e-rules.md` (base merged into the project rules) |
| create | `mode-create.md`, `e2e-rules.md`, `e2e-architecture.md` |
| update | `mode-update.md`, `mode-create.md` (shared loops and briefs), `e2e-rules.md`, `e2e-architecture.md` |
| review | `mode-review.md`, `e2e-rules.md`; `mode-create.md` Review Loop only when the user picks Fix |
| rules | `mode-rules.md`, `e2e-rules.md` |
| status | `mode-status.md` |

> **STOP if a reference is missing** -- "E2E references not found at `${CLAUDE_SKILL_DIR}/references/`. Re-install plugin."

References carry CLAUDE_SKILL_DIR literally: expand it to the resolved path above before pasting it
into a spawn prompt (a subagent cannot expand it).

---

## Phase 3: Execute Mode Flow

Follow the loaded mode reference step by step.

- **Prerequisite** (create, update, review, rules): `E2E_AGENTS` >= 3, `.claude/e2e/config.json` and
  `{config.rulesPath}` exist; else "Run `/brewcode:e2e install` first." STOP. `status` reports the gap;
  `install` creates them. Mode references do not repeat this check.
- **Questions:** `AskUserQuestion` only at the decision points the mode reference names. Reports are
  printed per Output Format, never packed into an `AskUserQuestion`. PROMPT is context, not confirmation.
- **Writes under `.claude/`** (config, rules, analysis, scenarios, reports, `e2e-*` agents): Claude Code
  denies Write, Edit and shell redirects there even with allow rules, so every such write, yours or a
  subagent's, is one Bash call from the project root, script path unquoted (the `allowed-tools` rule
  shape): `bash ${CLAUDE_SKILL_DIR}/scripts/put.sh '<rel path>' <<'EOF'` + whole file + `EOF`. It accepts
  only `.claude/e2e/**`, `.claude/rules/e2e-*.md` and `.claude/agents/e2e-*.md`; refuses `..`, symlinks
  and empty input (rc 2). Every brief that writes there carries this line with the path expanded. A
  `put:` error or a denial -> stop and report it; no other route. Paths outside `.claude/` use Write/Edit.

### Agent Dispatch (every Agent spawn)

One subagent = ONE deliverable (one domain's scenarios or tests, ~<=5 files, ~<=10 steps); split
bigger scope into N tasks spawned in ONE message: an agent running for an hour cannot be observed or
corrected. Spawned agents return open decisions here, never re-delegate.

Every spawn brief carries six labeled fields, since a subagent starts with an empty context: GOAL (task + why), ROLE (owns, must not touch), SCOPE (paths/commands in and out), CONTEXT (done, by whom, in parallel), CONSUMER (who uses the result + its shape), DONE (acceptance + return: verdict first, evidence, bounded; long output to a file, path returned).
A bare one-line task is never enough; each mode reference carries its filled briefs.

**Agent not loaded.** Claude Code hot-reloads `.claude/agents/` only when that directory existed at
session start. If a spawn of `e2e-<name>` fails as an unknown agent type, spawn `general-purpose`
instead with the prompt = "You are e2e-<name>; follow this definition exactly:" + the body of
`.claude/agents/e2e-<name>.md` + the brief; a read-only role (`e2e-reviewer`) gets "Read-only: do NOT
use Write, Edit or Bash" in ROLE. Tell the user once in the report: restart the session (or `claude
--resume`) to load the agents natively.

---

## Error Handling

| Condition | Action |
|-----------|--------|
| Prerequisite missing (agents, config, rules) | "Run `/brewcode:e2e install` first." STOP |
| `e2e-*` agent type unknown | Agent-not-loaded fallback above |
| Review limit reached (3 reviews) | `AskUserQuestion`: accept remaining issues as known / stop |
| Tests still fail to compile or run after 2 fix rounds | Report the failures as blockers with the command output; never skip or delete a test |
| Agent refuses task | Re-assign to the colleague it names, max 2 retries |

---

## Output Format

```markdown
# e2e [{MODE}]

## Detection
| Field | Value |
|-------|-------|
| Arguments | `{raw args}` |
| Mode | `{MODE}` ({REASON}) |
| Prompt | `{PROMPT or none}` |

## Results
{Mode-specific output}

## Next Steps
- {recommendations based on mode}
```

</instructions>
