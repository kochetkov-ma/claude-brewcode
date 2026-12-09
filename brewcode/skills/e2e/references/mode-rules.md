# Mode: RULES

Refresh the project's E2E rules file.
Contents: L1 Load, L2 Research, L3 Merge + Validate, L4 Approval, L5 Persist.

## L1: Load Current Rules

1. Read `.claude/e2e/config.json` and the live rules `{config.rulesPath}` (`.claude/e2e/e2e-rules.md`):
   the file the agents load and this mode updates. Missing -> "Run `/brewcode:e2e install` first."
   STOP; never fall back to the plugin copy: the agents cannot read it.
2. Base rules `${CLAUDE_SKILL_DIR}/references/e2e-rules.md`: upstream baseline, for diffing.
3. Condensed export `.claude/rules/e2e-conventions.md`, if it exists.
4. Print `source | rules count | content_version | last_updated` for the three; version semantics
   and the `stale (legacy, unstamped)` label: `mode-status.md` T3 (the base row's version is
   `CONTENT_VERSION:`).

## L2: Research (2 agents, ONE message)

PROMPT -> research focus (e.g. "add async patterns"); empty -> general improvement for the stack. One
agent = ONE angle; a third angle means a third agent, never a bigger brief.

```
1. Agent(subagent_type="general-purpose", prompt="
GOAL: the project's E2E rules file is being refreshed; you supply its external half.
ROLE: web research only, via WebSearch. Read-only -- do NOT edit any file.
SCOPE: 2-3 queries on `{config.stack} {config.testFramework} E2E testing {PROMPT}`; collect actionable
       rules. Out of bounds: this project's source and its existing rules.
CONTEXT: the live rules `{config.rulesPath}` and base rules `{resolved absolute path of e2e-rules.md}`
      already cover S/D/I/A/R/P -- skip what they state. A sibling mines this repo in parallel.
CONSUMER: L3 merges your rows tagged [WEB] and a reviewer checks them -- each rule ONE checkable sentence.
DONE: rule | category | rationale | source URL; drop anything unactionable.
")

2. Agent(subagent_type="e2e-architect", prompt="
GOAL: the project's E2E rules file is being refreshed; you supply the half only this codebase shows.
ROLE: analyse this project's existing E2E code. Read-only -- do NOT edit tests, rules, or config.
SCOPE: {config.testSourceDir} and {config.scenarioDir}: recurring issues, anti-patterns, conventions.
       Out of bounds: web research (sibling), production code.
CONTEXT: report only what the live and base rules do NOT cover. Stack {config.stack}, framework
      {config.testFramework}. Focus: {PROMPT}.
CONSUMER: L3 merges your rows tagged [PROJECT] and a reviewer validates them -- each rule needs one
      concrete file:line in this repo as evidence.
DONE: rule | category | evidence path | rationale.
")
```

## L3: Merge + Validate

Merge into the live rules: `[WEB]` / `[PROJECT]` tags; existing rules stay unless explicitly superseded.

```
Agent(subagent_type="e2e-reviewer", prompt="
GOAL: the E2E rules file is being refreshed; you are the gate before the user sees the diff, so bad
      rules never reach the agents that write tests against them.
ROLE: validate the merged rule set. Read-only -- do NOT edit it, do NOT add rules of your own.
SCOPE: the merged rule set (base + [WEB] + [PROJECT]). Out of bounds: scenarios, tests, config.json.
CONTEXT: L2 collected [WEB] rules from search and [PROJECT] rules from this codebase; existing rules
      stay unless explicitly superseded, so flag a conflict, do not drop a side. Stack {config.stack}.
CONSUMER: L4 shows the user a per-rule ADD/MODIFY/KEEP diff -- tie every finding to one rule id.
DONE: rule id | issue type (contradiction/duplicate/unactionable) | verdict (keep/fix/drop) | reason.
")
```

## L4: Approval

Print the diff (`action | category | # | rule | source`, ADD/MODIFY/KEEP), then ONE `AskUserQuestion`
with two questions:
1. "Apply all changes" / "Select changes" (one follow-up multiSelect of the changes) / "Cancel" ->
   STOP before L5: nothing written, stamps unchanged.
2. Condensed export: "Update `.claude/rules/e2e-conventions.md`" / "Skip".

## L5: Persist

Every write below is `bash ${CLAUDE_SKILL_DIR}/scripts/put.sh '<rel path>' <<'EOF'` + whole file
(SKILL Phase 3), never Write/Edit.

1. Write the accepted changes to `{config.rulesPath}`. Never write into the plugin's
   `references/e2e-rules.md`: read-only baseline, overwritten by a plugin update.
2. Export chosen -> write/update `.claude/rules/e2e-conventions.md` (~20-30 lines, frontmatter as
   `mode-install.md` I7).
3. Re-stamp from Phase 0 lines, METADATA-ONLY (other keys and all prose byte-identical), even with no
   rule-body change (the approved refresh is the remedy `status` prescribes for stale rules/config):

| File | Keys |
|------|------|
| `.claude/e2e/config.json` | `version`, `content_version`, `generated_by`, `last_updated` (top level). Drop a leftover `lastSetup` |
| `{config.rulesPath}` | frontmatter `doc_type: llm`, `version`, `content_version`, `generated_by`, `last_updated` |
| `.claude/rules/e2e-conventions.md` (if it exists) | same five, after its own `paths:`; drop a leftover `description:` |

> Never re-stamp `.claude/agents/e2e-*.md`: their bodies come from the agent template, and a fresh
> stamp on an old body hides it from `status`. Stale agents -> `install` (Upgrade in place).

Report (Output Format): rules added/modified/removed, sources breakdown, files re-stamped (count + version).
