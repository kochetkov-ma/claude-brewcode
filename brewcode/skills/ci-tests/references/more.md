# More tests where mistakes cost most

Checked 2026-12-26; docs may run ahead: check a flag with `--help`; look versions up, never copy one. Flags of the runners: the language file.

The goal is covered risk. A percentage is only a pointer to gaps, never the aim.

## 1. An honest map first

- **Files that no test loads are missing in many reports**, so the percentage is too good. Count them first: Vitest `coverage.include`, Jest `collectCoverageFrom`, coverage.py `source`; Go lists packages without tests with `go list -f '{{if not (or .TestGoFiles .XTestGoFiles)}}{{.ImportPath}}{{end}}' ./...`; JVM: a module without tests may have no report at all.
- Measure branches, not lines, where the tool can. Exclude generated code, not hard code.
- Merge unit and integration data before you read gaps.
- Look for tests that exist and never run (folder, name pattern, tag, skip): switching one on is the cheapest new test.
- Dead code shows up as a gap: propose deleting it instead of testing it.

## 2. Rank

Untested branches x churn x risk; write from the top, stop at the limit of the plan.

```bash
git log --since=6.months --name-only --pretty=format: -- "<source folder>" | grep . | sort | uniq -c | sort -rn | head -40
```

- Risk: money, sign-in, rights, tenant isolation, data that cannot be restored, migrations, public contracts, input from outside.
- Past bugs are the best map: `git log -i --grep=fix --name-only` for the same folders. A fix without a test comes first.
- Covered is not checked: a line that runs without an assert counts as a gap. Section 5 finds these.

## 3. What to add, at the lowest level that proves it

Plus one case through the public entry that shows the parts are wired together. Follow the closest well-built test of the project.

| Area | Cases that find real bugs |
|---|---|
| Rights | table role x action at the API: not signed in (401), wrong role (403), **object of another account** (403 or 404, as the project does it), expired session or token |
| Money | rounding on .005, split into parts whose sum must be exact, refund larger than the payment, second refund, currency without cents, zero and negative |
| Repeats | the same request or message twice -> one effect; two at the same time -> one wins with the right error, not a 500 |
| Calls to others | timeout, 500, broken body; retries with a fake clock, and that it **gives up** |
| Data | failure in the middle -> nothing half written; the unique rule in the database, not only in code |
| Migrations | from empty and from the last released state **with data** |
| Input | empty, too long, wrong type, broken encoding, one step past each limit |
| Time | month end, clock change, expiry exactly at the limit |
| Parsers, money, round trips | property tests; print the seed |
| Contracts | response checked against the schema the clients use |
| Real product | start the built image or package once and make one real call |

- Queries run against the real database engine, not a substitute with another dialect.
- Exact values and whole objects. One table per behavior; a failure names its row.
- Independent from the first day: own data per test, no fixed port, no real sleep, green in random order.
- **Each new test must be red once** when its rule is broken (`proof.md` 3). A test that never failed proves nothing.
- A test for old code goes red: first ask whether the code is wrong. A real bug -> own commit, named in the report; a big one or a change of public behavior -> `Open:`, and no test that fixes the wrong behavior as right.

## 4. The gate afterwards

Gate the **changed lines**, not a global number: a global limit blocks innocent changes or lets untested code through in a big project.

- Any language with Cobertura, Clover, JaCoCo or LCOV output: `diff-cover coverage.xml --compare-branch=origin/main --fail-under=80`. It needs the history (`fetch-depth: 0`) and counts lines, not branches. Vitest has `--coverage.changed=origin/main`.
- Critical folders may have their own limit, set at the value reached now, so that it can only rise.
- Coverage runs in one job, not in every matrix cell; split runs: merge first, then one limit.
- Start the limit at what the last merged changes would have passed. Prove the gate once with a change that must fail.
- Renaming or adding a **required** check is a setting of the repository: put it under `Open:`.

## 5. Mutation tools: is it checked, not only run?

They change the code and count changes that no test notices; each survivor is a missing assert. Only on critical folders, nightly or by hand, never on the longest chain. A new tool needs a line in the plan.

| Stack | Start | Trap |
|---|---|---|
| Python | `mutmut run "<module>*"` | rc 0 with survivors unless `--exit-code` |
| JVM | PIT with `targetClasses` | one thread by default (`threads`); Kotlin gives noise |
| TypeScript, JavaScript | `npx stryker run --incremental --mutate "src/billing/**"` | never fails unless `thresholds.break` is set; incremental misses changed dependencies |
| Go | `gremlins unleash --diff origin/main ./internal/billing` | uses only the tests of the package itself |

No tool installed: the breaker does the same by hand on the critical rules.

## 6. Not worth writing

Getters and generated code; "is not null"; snapshots nobody reads; tests that repeat the implementation through mocks; the same rule at three levels; exact wording and log lines; a test only to lift a percentage.

## 7. Budget

New tests may not make the longest chain longer. Share the setup first (`measure.md` 3), then add. Compare CI after the last test with the baseline; over it -> find the expensive new ones, move them a level down, or run them beside the chain. Write one line "what earns a test" into the project's test rules.
