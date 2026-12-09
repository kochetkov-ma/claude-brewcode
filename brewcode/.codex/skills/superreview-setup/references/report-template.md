---
doc_type: llm
version: "{PLUGIN_VERSION}"
content_version: "{CONTENT_VERSION}"
generated_by: "{GENERATED_BY}"
last_updated: "{LAST_UPDATED}"
---

# Merged Report Layout (superreview Phase 4 — {PROJECT_NAME})

Output: `.codex/reports/{TIMESTAMP}_superreview/REPORT.md`. ONE consolidated, validated report. Priorities follow
`references/validator.md` section 2, the run verdict follows the `SKILL.md` verdict rule, scope shapes and delivery
/ closeout ids follow `references/scope.md` — none of them is restated here.

**QUICK (compact form):** write only the header, Intent / Drift, Mechanical Gate Results, Merged Prioritized
Findings, VERDICT, Stats and Recommendations. Omit every section marked `(EXTENDED only)`; the header's `Depth:`
line names what did not run, so no empty table can read as "checked, nothing found".

```markdown
# Super Review Report — {PROJECT_NAME}

**Generated:** {TIMESTAMP}
**Mode:** {MODE}  (branch: {BRANCH})
**Depth:** {DEPTH} — {QUICK: intent pass + mechanical gates; experts, scope pass and validation not run | EXTENDED: full expert fan-out + scope pass + adversarial validation, plus the intent pass}
**Scope:** {commit range | branch-vs-main | folder | working-tree vs HEAD | full project}
**Focus:** {resolved focus}
**Files Reviewed:** {COUNT}
**Sanctioned scope:** task {T-ID | none} / issue {id | none | not reached} / decisions {ids | none} — {K}/{COUNT} files outside it   (EXTENDED only)
**Gates:** {gate} {OK|FAIL|not run} / ...
**Intent pass:** intent-guard — **{ALIGNED | MINOR DRIFT | MAJOR DRIFT}** | not run ({reason})
**Validation:** {all {N} findings validated | **{U} UNVALIDATED of {N} — run is INCOMPLETE ({reason})**} | not needed (QUICK)
**Agents run (derived from live roster):** {AGENT_LIST}{, DEGRADED: <group> -> generic} | intent-guard only (QUICK)

## Summary

| P0 | P1 | P2 | P3 |
|----|----|----|----|
| {N} | {N} | {N} | {N} |

## Intent / Drift — asked vs delivered (category `intent`; agent `.codex/agents/intent-guard.toml`)

**VERDICT: {ALIGNED | MINOR DRIFT | MAJOR DRIFT} — {intent-guard's one clause, VERBATIM}**
{or: **INTENT PASS NOT RUN** — {reason, verbatim when it is `not run — intent baseline unavailable`}. Delivery
alignment is unassessed; the run is INCOMPLETE even with green gates and zero findings.}

**Sources:** T1 {label | none — the chat request is the top source} / T2 {spec | none} / T3 {plan | none} /
T4 {policy | none} / T5 transcript
**Governing amendments:** {latest explicit user corrections/refusals/approvals, quoted in order | none}

| # | ASKED (verbatim) | Source (tier) | DELIVERED (evidence) | Why drift | Rule | Severity | Correction |
|---|------------------|---------------|----------------------|-----------|------|----------|------------|
| 1 | "{quote}" | {source} (tier {N}) | {path \| count \| command output} | {one sentence} | intent#{class} | blocker \| critical \| major \| minor | {minimal fix, one line} |

## Scope Discipline / Blast Radius (category `scope-creep`)   (EXTENDED only)

**Baseline:** task {T-ID + file} | none — issue {id} "{title}" | not reached — decisions {ids} | none
**Acceptance criteria covered:** {c}/{total}
**Scope ids done as claimed:** {c}/{total in} ({u} honestly unfinished) — OMIT this line when the task file has no `## Scope` table
**Files outside the sanctioned surface:** {K}/{COUNT}
**Delivery:** D1 {n} / D2 {n} / D3 {n}{ / D5 {n} — only with a `## Scope` table, never `D5 0`} — reductions: {none \| accepted, recorded in {where} \| UNRECORDED -> D4}
**Closeout:** PR {id} — body {OK \| C1 gap}; `Closes`/`Refs` {correct \| C2}; issue comments {OK \| C3}; AI attribution {none \| C4} \| **PR: none — closeout skipped**

| File:Line | Shape / rule | Sanctioned? | Who else is hit | Issue | Fix |
|-----------|--------------|-------------|-----------------|-------|-----|

**Scope gate:** {not triggered | each question + the user's answer, verbatim | not available — findings kept at the priority they entered with}

## Mechanical Gate Results (verdict `CONFIRMED-BY-EXECUTION`)

| Gate | Result | Detail |
|------|--------|--------|
| {command} | {OK \| FAIL \| not run} | {first errors / reason not run} |

{Pre-existing gate failures (files outside the reviewed set): listed here too, still reported.}

## Merged Prioritized Findings (sorted P0 -> P3)

Verdict per row: `CONFIRM` (validated), `CONFIRMED-BY-EXECUTION` (gate), `CONFIRMED-BY-EVIDENCE` (intent-guard),
`UNVALIDATED` (run is INCOMPLETE). No other value, no blank.

| ID | Priority | Verdict | Source | File:Line | Category | Severity | Rule | Title | Suggestion |
|----|----------|---------|--------|-----------|----------|----------|------|-------|------------|

## Boundary & Architecture   (EXTENDED only)

| File:Line | Invariant | Issue | Fix |
|-----------|-----------|-------|-----|

## Reuse / Duplicates   (EXTENDED only)

| New Code | Existing | Similarity | Action | Note |
|----------|----------|------------|--------|------|

Action: REUSE (import existing, 90-100%) | EXTEND (add params, 70-89%) | CONSIDER (50-69%) | KEEP_NEW (<50%, justified).

## Over-Complexity   (EXTENDED only)

| File:Line | What | Rule | Simpler shape |
|-----------|------|------|---------------|

## Dropped in Validation   (EXTENDED only)

| Title | Reason |
|-------|--------|

## VERDICT

**DRIFT: {ALIGNED | MINOR DRIFT | MAJOR DRIFT | intent pass not run} — {clause, verbatim}**

**{APPROVED | CONDITIONAL | REWORK}{ - INCOMPLETE ({reason})}**

## Stats

| Metric | Value |
|--------|-------|
| Depth | {QUICK \| EXTENDED} |
| P0 / P1 / P2 / P3 | {a} / {b} / {c} / {d} |
| Intent / scope-creep / over-complexity findings | {N} / {SC} / {OC} |
| Candidates / confirmed / by execution / by evidence / UNVALIDATED / dropped | {N} / {N} / {N} / {N} / **{N}** / {N} |
| Agents spawned / files reviewed | {N} / {COUNT} |

## Recommendations / Next steps (superreview is READ-ONLY — it does not apply fixes)

- **Drift first:** {MAJOR DRIFT: the deliverable is not the thing that was asked for — settle that before any other
  finding | MINOR DRIFT: {N} small deltas, wave through or correct | ALIGNED: findings below are quality only |
  baseline unavailable: obtain the governing request, then rerun the intent pass}
- {QUICK: intent + gates only — nothing here claims the code is good; re-run saying "deep review" for the full pass.}
- **To fix:** new session in Manager mode (`++m`), delegate to the domain-expert agents the routing map named; P0/P1
  first, then P2/P3. Re-run the gates after fixing.
- **Scope:** {split unsanctioned work into its own task + PR, or record the decision on the task and the issue | blast
  radius stayed inside the sanctioned surface}
- **Over-complexity:** {OC} finding(s){ > 0: run the built-in `/simplify` in the fix session, then re-run superreview}.
- **Optional:** `/code-review` (built-in) for a focused correctness diff pass.
```
