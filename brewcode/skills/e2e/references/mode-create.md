# Mode: CREATE

Create BDD scenarios and E2E autotests for a target area, run them once, report.
Contents: C1 Scope, C2 Analysis, C3 Scenarios, C4 Scenario Review, C5 Approval, C6 Automation,
C7 Test Review, C8 Run, C9 Report, Review Loop (shared with `update`).

Read `.claude/e2e/config.json` first: `stack`, `testFramework`, `testSourceDir`, `scenarioDir`,
`compileCommand`, `runCommand`, `rulesPath`.

## C1: Scope

PROMPT non-empty -> the scope. Empty -> ONE `AskUserQuestion`: "What flow/area to create E2E tests
for?" (examples: "checkout flow with 3D Secure", "user registration and email verification").

## C2: Target Analysis

Read `.claude/e2e/analysis.md` (written by install) for structure, stack, test patterns, commands and
CI; do not re-scan those. Spawn in ONE message only the target rows: 1-2 Explore agents, one row each.
No `analysis.md`, or a config without `compileCommand`/`runCommand` (older install) -> add a row
"tech stack, existing test patterns, exact compile and run commands" and suggest `install` (Upgrade
in place) in the report.

| # | Focus |
|---|-------|
| 1 | Target area: code, API/UI contracts and schemas, data model, external integrations |
| 2 | Existing tests, page objects and steps that touch this area |

## C3: Scenarios

One analyst = ONE domain; a scope spanning several domains is split per domain and all analysts are
spawned in ONE message.

```
Agent(subagent_type="e2e-scenario-analyst", prompt="
GOAL: this project is getting an E2E suite for {SCOPE}; scenarios come first because everything
      downstream -- tests, review, traceability -- is anchored to them.
ROLE: you own the BDD scenarios for {SCOPE} in domain {domain}. Do NOT write test code, do NOT edit
      production code, do NOT touch other domains' scenarios.
SCOPE: write to `{config.scenarioDir}/{domain}/{id}.md`, ONE scenario per file. Out of bounds:
       {config.testSourceDir} and everything else.
WRITE: a path under `.claude/` -> never Write or Edit (denied there): one Bash call per file,
       `bash ${CLAUDE_SKILL_DIR}/scripts/put.sh '<rel path>' <<'EOF'` + whole file + `EOF`, from the
       project root; a `put:` error or denial -> stop, return it. Elsewhere Write.
CONTEXT: install fixed the stack, framework and roster -- do not re-decide them. Input: the C2
      analysis, scope from C1, rules from {config.rulesPath} -- do not re-explore. Existing tests
      found in C2 are the baseline: extend coverage, do not duplicate it.
CONSUMER: C4 reviews these against the rules, C5 asks the user to approve them, C6 automates the
      approved ones verbatim -- so every Given/When/Then needs concrete values an automator can type
      in, no 'appropriate data'. `status` drives traceability, so keep it per file.
DONE: files in the format below; report as: id | title | priority | steps | path.
")
```

**Scenario file** (`{config.scenarioDir}/{domain}/{id}.md`, `id` kebab-case, unique in the domain):
```markdown
---
id: "{id}"
title: "{Descriptive title}"
priority: high|medium|low
tags: [domain, feature]
status: draft          # draft -> approved (C5) -> automated (C8 green)
---
Given: {precondition with specific values}
When: {action with specific parameters}
Then: {expected outcome with concrete checks}
And: {additional verifications}
```

## C4: Scenario Review

Review Loop below with KIND = scenarios, AUTHOR = e2e-scenario-analyst, CROSS = e2e-automation-tester
(it will automate them: it tells an unautomatable step from a cosmetic complaint), SCOPE =
`{config.scenarioDir}/{domain}/**`.

## C5: User Approval

Print the scenario table (`# | id | title | priority | steps`), then `AskUserQuestion`: "Approve all"
/ "Approve with changes" (feedback -> C3 for those, then C4) / "Reject — redo" (-> C1). Set
`status: approved` in every approved file (under `.claude/`: put.sh, SKILL Phase 3).

## C6: Automation

One tester = ONE domain's tests (~<=5 files); several domains -> one tester each, all in ONE message.

```
Agent(subagent_type="e2e-automation-tester", prompt="
GOAL: this project is getting an E2E suite; this task delivers the autotests for {SCOPE} so the
      approved scenarios run green end to end.
ROLE: you own the test files for {domain} only. Do NOT edit scenarios, page objects or shared layers
      owned by other agents, CI config, or production code.
SCOPE: write to `{config.testSourceDir}/{domain}/`; run `{config.compileCommand}`. Out of bounds:
       everything else.
CONTEXT: install fixed stack {config.stack}, framework {config.testFramework} and the roster -- do not
      re-decide them. The approved scenarios are frozen: cover them as written; report a gap instead
      of inventing a scenario. Load the rules {config.rulesPath} and the architecture
      `${CLAUDE_SKILL_DIR}/references/e2e-architecture.md` before writing code; layers Test -> Steps ->
      Verification / Pages / Data -> Support -> Config. Siblings may write other domains in parallel
      and share Support/Data/Pages -- reuse, never redefine.
CONSUMER: C7 reviews your files, C8 runs them with `{config.runCommand}`, C9 checks every approved
      scenario has >=1 test. So each test references its scenario id, and blockers are reported,
      never skipped or quarantined.
DONE: tests written AND `{config.compileCommand}` green (paste its last lines); report as: files |
      tests added | scenario id -> test map | blockers.
")
```

## C7: Test Review

Review Loop with KIND = tests, AUTHOR = e2e-automation-tester, CROSS = e2e-scenario-analyst (it
wrote the scenarios: it tells a real coverage gap from a style preference), SCOPE =
`{config.testSourceDir}/{domain}/**`. The code under review already compiles (C6 DONE); every fix
keeps it compiling.

## C8: Run

```
Agent(subagent_type="e2e-manual-tester", prompt="
GOAL: the new E2E tests for {SCOPE} must prove the approved scenarios pass against a live system;
      green compile is not acceptance.
ROLE: you run the new tests once and triage each failure, verifying by hand via UI/API. Do NOT edit
      tests, scenarios or production code.
SCOPE: `{config.runCommand}` with {files} = the C6 files only. Out of bounds: the rest of the suite.
CONTEXT: scenarios approved in C5, tests reviewed in C7. Rules {config.rulesPath}.
CONSUMER: test defects go back to e2e-automation-tester; product bugs and environment gaps go to the
      user as findings -- so each failure needs evidence (assertion output, request/response, screen).
DONE: verdict first (all green | N failing); per failure: test | class (test-defect | product-bug |
      env-unavailable) | evidence | proposed fix.
")
```

`test-defect` -> one e2e-automation-tester fix (brief as C6, SCOPE = the failing files, CONTEXT = the
triage rows), then re-run; max 2 fix rounds. `product-bug` -> never weaken or skip the test: report it.
`env-unavailable` (no running system, missing credentials) -> blocker in the report, scenarios stay
`approved`. Every green scenario -> `status: automated` (under `.claude/`: put.sh, SKILL Phase 3).

## C9: Report (Output Format)

Results: scenarios (count, paths, status), tests (count, paths), reviews used per loop, run verdict
with failures by class, traceability (every approved scenario -> >=1 test, gaps listed). Next Steps:
fix product bugs / `/brewcode:e2e review` / `/brewcode:e2e create "next flow"`.

## Review Loop (C4, C7, update)

One reviewer per domain, all domains fanned out in ONE message; at most 3 reviews and 2 fix rounds.

```
for review in 1..3:
  1. REVIEW  -> findings, or "no issues" -> break
  2. review == 3 -> AskUserQuestion with the remaining findings: accept as known issues / stop
  3. CROSS-CHECK only findings with severity critical/high (low/medium go straight to the fix)
  4. FIX     -> AUTHOR gets confirmed critical/high + all low/medium; may decline with a reason
```

1. `Agent(subagent_type="e2e-reviewer")`:
   GOAL: the {SCOPE} {KIND} must be rule-clean before the next stage spends work on them.
   ROLE: review {KIND} in SCOPE. Read-only -- no edits, no new artifacts.
   SCOPE: {SCOPE} (update: only {CHANGED_FILES}); out of bounds: production code, CI, other domains.
   CONTEXT: rules {config.rulesPath}{tests: + architecture layers} are settled -- judge against them,
     do not re-derive them. Approved scenarios are frozen; judge tests against them. Review {review}
     of max 3{review > 1: ; previous findings and their fix/decline: {LAST_FIXES}}.
   CONSUMER: high+ findings are cross-checked, then the author fixes -- so give file + line or
     scenario id + rule id + severity (critical/high/medium/low) + fix proposal.
   DONE: findings table (file or id | rule | severity | fix proposal) or "no issues".
2. `Agent(subagent_type="{CROSS}")`:
   GOAL: the author must not chase a high-severity finding that is not real.
   ROLE: verify the listed findings from your side. Read-only by brief -- do NOT edit anything, do NOT
     add findings (your tools allow writes; this task does not).
   SCOPE: only the flagged files/scenarios.
   CONTEXT: {CROSS} is deliberately a different agent type than the reviewer (rule P2). Findings: {HIGH}.
   CONSUMER: the fix step applies only what you confirm; the rest goes to the report.
   DONE: per finding: real / downgraded / false-positive + one-line reason.
3. `Agent(subagent_type="{AUTHOR}")`:
   GOAL: land the findings so the {KIND} can move to the next stage.
   ROLE: you own the flagged files; do NOT expand the change or touch other agents' files.
   SCOPE: only the flagged files/scenarios.
   CONTEXT: high+ findings survived a cross-check -- fix, do not re-litigate; low/medium were not
     cross-checked -- fix or decline each with a reason. Keep the scenario format and status (C3),
     or each test's scenario id and the architecture layers{tests: , and keep `{config.compileCommand}` green}.
   CONSUMER: the next review re-checks your output; leftovers reach the user.
   DONE: each finding fixed or declined with a reason; report file or id | finding | change.
