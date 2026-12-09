# Mode: REVIEW

Multi-agent quorum review of E2E scenarios and tests.
Contents: R1 Scope, R2 Scan, R3 Splitting, R4 Quorum, R5 Re-check, R6 Report.

Read `.claude/e2e/config.json` first.

## R1: Scope

PROMPT non-empty -> review filter (e.g. "only auth tests", "focus on assertion quality"). Empty ->
ONE `AskUserQuestion`: "What to review?" -- "All scenarios + tests" / "Only scenarios" / "Only tests" /
"Specific domain: ___".

## R2: Artifact Scan

Scan `{config.scenarioDir}/` and `{config.testSourceDir}/`. Nothing found -> "No E2E artifacts found.
Run `/brewcode:e2e create` first." STOP.

## R3: Scope Splitting

Split into independently reviewable parts by domain (scenarios + their tests), ~<=5 files each.

| Part | Files | Type |
|------|-------|------|
| 1 | auth scenarios + tests | domain |
| 2 | payment scenarios + tests | domain |

## R4: Quorum Review (3x reviewer per part)

Per part: 3 independent e2e-reviewers; all parts' reviewers in ONE message.

```
Agent(subagent_type="e2e-reviewer", prompt="
GOAL: this project's E2E suite is being audited before the user is asked to act on it; you are
      one of 3 independent votes on part {PART}, which is how we separate real defects from taste.
ROLE: you own the review of part {PART}. Read-only -- do NOT fix anything, do NOT review other
      parts, do NOT touch production code.
SCOPE: review assigned files {PART_FILES}. Out of bounds: every other file in the suite.
CONTEXT: load rules from {config.rulesPath} -- they are settled, judge against them and do not
      re-argue them. Check ALL rule categories (S, D, I, A, R, P) using the rules' Review Question
      column as your checklist. 2 sibling reviewers see the same files and must not see your
      output -- review independently, do not hedge.
CONSUMER: findings are merged across the 3 of you; only what >=2 reviewers flag on the same file +
      same category counts as confirmed and goes to a different agent type for re-check. So name the
      file, the rule id and the category precisely, or your vote cannot be matched with theirs.
DONE: findings table with severity (critical/high/medium/low): file | rule id | category |
      severity | description | fix proposal.
")
```

**Quorum consensus (2/3):**

| Condition | Classification |
|-----------|---------------|
| 2 or 3 reviewers flag same file + same category | **Confirmed**: goes to R5 re-check |
| Only 1 reviewer flags | **Unconfirmed**: reported, not re-checked, never auto-fixed |
| All 3 find no issues in a file | **Clean** |

## R5: Cross-Agent Re-check

Confirmed findings only; one re-checker per part, all parts in ONE message. Test-file findings ->
e2e-automation-tester, scenario findings -> e2e-scenario-analyst.

```
Agent(subagent_type="{e2e-automation-tester | e2e-scenario-analyst}", prompt="
GOAL: a quorum flagged issues in this project's E2E suite; before anyone fixes them a second,
      different pair of eyes rules out false positives.
ROLE: re-check the confirmed findings for part {PART}. Read-only by brief -- do NOT edit anything
      (your tools allow writes; this task does not), do NOT add findings outside the list.
SCOPE: the files named in the findings below. Out of bounds: the rest of the suite.
CONTEXT: 3 e2e-reviewers reviewed this part independently and >=2 agreed on each finding, so the rule
      reading is settled -- your job is whether it is real in this code. You are deliberately a
      different agent type (rule P2). Rules: {config.rulesPath}. Confirmed findings: {FINDINGS}.
CONSUMER: R6 puts your verdicts into the user-facing report and the user may pick 'Fix confirmed
      issues' -- so each verdict needs a fix proposal concrete enough to spawn on.
DONE: # | file | verdict (real/downgraded/false-positive) | severity | fix proposal.
")
```

## R6: Report (Output Format) + one decision

Print in Results:

| Metric | Value |
|--------|-------|
| Parts reviewed | {N} |
| Confirmed (real / downgraded) | {N} |
| False positives | {N} |
| Unconfirmed (single reviewer) | {N} |

then the tables `# | file | category | severity | description | fix proposal` (confirmed, after R5),
`# | file | category | severity | description | reviewer` (unconfirmed), and
`scenario | status | test count | gap?` (traceability).

Then `AskUserQuestion`:
- "Fix confirmed issues" -> per part one author agent (tests: e2e-automation-tester, scenarios:
  e2e-scenario-analyst; brief = create Review Loop step 3), then one e2e-reviewer pass on the fixed
  files only
- "Export report" -> write `.claude/e2e/reports/{LAST_UPDATED}_review.md` with
  `bash ${CLAUDE_SKILL_DIR}/scripts/put.sh '<rel path>' <<'EOF'` (SKILL Phase 3), never Write
- "Done" -> end
