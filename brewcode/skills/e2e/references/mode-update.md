# Mode: UPDATE

Change existing E2E scenarios and tests in place. Reuses `mode-create.md`: its briefs, Review Loop,
C5 approval and C8 run. Contents: U1 Scope, U2 Targets, U3 Scenario Changes, U4 Re-approval,
U5 Test Changes, U6 Run, U7 Report.

Read `.claude/e2e/config.json` and `.claude/e2e/analysis.md` (if present) first. Scenario and
status writes under `.claude/` go through `bash ${CLAUDE_SKILL_DIR}/scripts/put.sh '<rel path>'`
(SKILL Phase 3): briefs keep the C3 WRITE line.

## U1: Scope

PROMPT non-empty -> the update context. Empty -> ONE `AskUserQuestion`: "What to update?" (examples:
"add negative scenarios to payment tests", "refactor auth steps to use new API", "update data layer
for new schema").

## U2: Targets

Scan `{config.scenarioDir}/` and `{config.testSourceDir}/`, match the scope, print
`# | type | file | status | change type` (types below), then `AskUserQuestion`: "Confirm these
{N} scenarios and {M} tests as update targets?" -- "Confirm" / "Adjust" (feedback, re-match once) / "Cancel".

| Change type | Agent | Action |
|-------------|-------|--------|
| New scenarios for an existing flow | e2e-scenario-analyst | Add scenario files, `status: draft` |
| Modify scenarios | e2e-scenario-analyst | Rewrite in place, set `status: draft` |
| New tests / modify tests | e2e-automation-tester | From approved scenarios only (rule S1), keep scenario ids |
| Refactor steps/support/pages | e2e-automation-tester | Shared layers, keep every caller compiling |
| Architecture changes | e2e-architect | Patterns, base classes/fixtures |

One scenario domain or test domain (~<=5 files) per agent; independent targets in ONE message. Brief
= the create C3 (scenarios) or C6 (tests, refactor, architecture) brief with GOAL "the user asked for
{PROMPT}; deliver it for ONE target without disturbing the rest of the suite", SCOPE `{TARGET_FILES}`
(out of bounds: every artifact U2 did not list) and DONE adding "added/modified/removed".

## U3: Scenario Changes (skip when none)

Apply the scenario rows, then the create Review Loop with KIND = scenarios on the changed files only
(`{CHANGED_FILES}`).

## U4: Re-approval (skip when no scenario changed)

Create C5 on the changed/new scenarios only. Tests of a scenario still in `draft` are not written or
edited (rule S1): report them as waiting.

## U5: Test Changes

Apply the test/refactor/architecture rows (DONE includes `{config.compileCommand}` green), then the
create Review Loop with KIND = tests on `{CHANGED_FILES}`.

## U6: Run

Create C8 on the changed test files. Modified scenarios that pass -> `status: automated`.

## U7: Report (Output Format)

Results: files added/changed/removed, scenarios re-approved, tests touched, reviews used, run verdict,
traceability (every approved scenario still has >=1 test). Next Steps: `/brewcode:e2e review` after
significant changes.
