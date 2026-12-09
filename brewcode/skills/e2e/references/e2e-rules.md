# E2E Testing Rules

Reference rules for E2E test development; the Review Question column is the reviewers' checklist.

---

## Scenarios

| # | Rule | Detail | Review Question |
|---|------|--------|-----------------|
| S1 | No scenario — no test | E2E test ONLY from approved scenario | Does every test trace to an approved scenario? |
| S2 | Scenario = complete user flow | Start to finish, tangible user value. Not a fragment — a complete business path | Does the scenario cover a complete business flow with clear user value? |
| S3 | Scenario is manually reproducible | Every step executable by hand (including API via curl/Postman) | Can every step be performed manually? |
| S4 | BDD format: Given/When/Then | With clarification after colon: `Given: user is authorized as admin` | Does every scenario follow BDD format with specific clarifications? |
| S5 | Scenarios may overlap | Authorization is a common step across different scenarios. Normal for E2E | N/A (informational) |
| S6 | Tests are long | E2E = full flows. One test traverses multiple steps and systems | Does the test cover the full flow without shortcuts? |

---

## Test Data

| # | Rule | Detail | Review Question |
|---|------|--------|-----------------|
| D1 | Maximum test data coverage | Not minimal "2 records" — cover main cases with margin | Does test data cover all main cases including edge cases? |
| D2 | API/UI data preparation by default | Public API ideal, UI acceptable. Direct DB mutation ONLY as a last resort after explicit user confirmation, through Data -> DatabaseSupport; never direct test writes or skipped layers | Does preparation use API/UI, or have explicit confirmation for the last-resort DB exception while preserving layers? |
| D3 | Separate data generation layer | Data service reached by tests through Steps or base lifecycle preparation; base setup/cleanup may call Data/Support, but test methods never call Data directly | Is there a dedicated data layer/service, reached only through Steps/base lifecycle? |
| D4 | Parameterized tests mandatory | One test method — multiple data sets | Are tests parameterized with multiple data sets? |
| D5 | Isolated, parallel-safe tests | Each test creates and cleans up its own data (unique ids per run), no shared mutable state, no order dependence; Playwright: per-test context/fixtures (`test.extend`), login once via a setup project + `storageState` | Can every test run alone, in any order, in parallel? |

---

## Integration

| # | Rule | Detail | Review Question |
|---|------|--------|-----------------|
| I1 | Full integration, no mocks | Mocks only if integration technically impossible, with user confirmation | Are all integrations real (no mocks without justification)? |
| I2 | Verify ALL downstream systems | Check not just primary system but all downstream dependencies | Are assertions checking all affected systems? |
| I3 | Tests verify user flow | Not technical implementation — business outcome | Do assertions verify business outcomes, not implementation details? |

---

## Assertions

| # | Rule | Detail | Review Question |
|---|------|--------|-----------------|
| A1 | Strict assertions: object comparison | No `isNotNull()`, `isNotEmpty()`, `isGreaterThanOrEqualTo(0)` | Are all assertions strict with concrete expected values? |
| A2 | Concrete values | `isEqualTo(expectedValue)`, `hasSize(N)`, full object comparison | Does every assertion compare against a specific expected value? |
| A3 | Description on every assertion | `.as("description")` or framework equivalent | Does every assertion have a descriptive message? |
| A4 | No `if` in tests | Never `if (size > 1) { assert... }`. Assert precondition first, then unconditional check | Are there any conditional assertions (if/else around asserts)? |
| A5 | Exact type, not duck typing | `isInstanceOf(C)` / `isinstance(x, C)` / `toBeInstanceOf(C)` — never infer type from probed fields | Is the expected type asserted explicitly? |
| A6 | Explicit tolerance for non-deterministic values | `isCloseTo(v, within(e))` / `pytest.approx(v, rel=r)` / `toBeCloseTo(v, digits)`. Inequality is a last resort and needs an empirical bound | Does every timing/float/count-drift assertion state a tolerance instead of an inequality? |
| A7 | The wait IS the assertion | Web-first assertion retries itself (`await expect(locator).toBeVisible()`). Never `waitForTimeout`/sleep/retry-loop/double-click/bumped timeout around an ACTION. For a response start the wait first: `const p = page.waitForResponse(...); await locator.click(); await p;` — no `await` on the promise line. Actionability != app-ready: it holds on pre-hydration DOM, so wait on the post-hydration marker/client state/that response; no hook exists -> report the gap, never sleep | Does any test wait by sleeping or retrying an action instead of asserting? |
| A8 | Async state: poll with a deadline | Downstream/eventual state (queue, DB, email, job) is polled until it matches or a deadline expires: `expect.poll(fn, {timeout})` / `expect(...).toPass()`, Awaitility `await().atMost(...)`, `tenacity`/`wait_for` helper. Never a bare sleep; the deadline comes from Config | Does every async check poll a concrete expected value with a deadline, never sleep? |

---

## Architecture

| # | Rule | Detail | Review Question |
|---|------|--------|-----------------|
| R1 | Steps layer separates business from tech | Tests use business steps, no direct API/UI calls | Are tests written in business language via Steps layer? |
| R2 | Base classes by domain | `BaseE2E` -> `BaseAuthE2E`, `BasePaymentE2E` etc.; Playwright: domain fixtures via `test.extend` | Do test classes extend appropriate domain base classes? |
| R3 | Support classes, not Utils | `KafkaSupport`, `DatabaseSupport` — no overlap with library utilities | Are support classes named `{Technology}Support` (not Utils)? |
| R4 | Reporter instead of logs | Test framework reporter. No `print`/`System.out`/`console.log` | Is reporting done through framework reporter, not print/log statements? |
| R5 | User-facing locators in Page Objects only | `getByRole`/`getByLabel`/`getByText`/`getByTestId` (or the stack's equivalent); no CSS/XPath chains or `nth()` positions. Locators live in Page Objects/Components, Steps call their methods | Are locators user-facing and confined to Page Objects? |

---

## Process

| # | Rule | Detail | Review Question |
|---|------|--------|-----------------|
| P1 | Execute/review/re-check/fix cycle | Execute -> Validate (different agent) -> Re-check -> Fix | Is every artifact validated by a different agent than its creator? |
| P2 | Re-check findings before fixing | Reviewer can be wrong: a different agent verifies every critical/high finding (review mode: every quorum-confirmed one) before the fix; low/medium go to the author, who fixes or declines with a reason | Were critical/high findings re-checked before fixes were applied? |
| P3 | Rules in project documentation | Stored near agents, loadable by all team members | Are rules accessible at the configured path? |
