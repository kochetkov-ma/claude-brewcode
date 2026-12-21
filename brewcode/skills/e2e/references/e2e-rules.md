# E2E Testing Rules

The Review Question column is the reviewers' checklist. Ids are stable: projects cite them.

## Scenarios

| # | Rule | Detail | Review Question |
|---|---|---|---|
| S1 | No scenario — no test | An E2E test is written only from an approved scenario | Does every test trace to an approved scenario? |
| S2 | Scenario = complete user flow | A complete business path with tangible user value, not a fragment | Does the scenario cover a complete business flow with clear user value? |
| S3 | Scenario is manually reproducible | Every step can be done by hand, API steps via curl or Postman | Can every step be performed manually? |
| S4 | BDD format: Given/When/Then | With clarification after the colon: `Given: user is authorized as admin` | Does every scenario follow BDD format with specific clarifications? |
| S5 | Scenarios may overlap | Authorization is a common step of many scenarios | None, informational |
| S6 | Tests are long | One test covers the full flow across several steps and systems | Does the test cover the full flow without shortcuts? |

## Test Data

| # | Rule | Detail | Review Question |
|---|---|---|---|
| D1 | Maximum test data coverage | Cover the main cases with margin, not a minimal "2 records" | Does test data cover all main cases including edge cases? |
| D2 | API/UI data preparation by default | Public API is ideal, UI acceptable. Direct DB mutation only as a last resort after explicit user confirmation, through Data -> DatabaseSupport, never from a test or past a layer | Does preparation use API/UI, or is the DB exception confirmed by the user and kept inside the layers? |
| D3 | Separate data generation layer | Tests reach the data service through Steps or base lifecycle preparation. Base setup/cleanup may call Data/Support; test methods never call Data directly | Is there a data layer, reached only through Steps or the base lifecycle? |
| D4 | Parameterized tests mandatory | One test method, several data sets | Are tests parameterized with several data sets? |
| D5 | Isolated, parallel-safe tests | Each test creates and cleans up its own data (unique ids per run), no shared mutable state, no order dependence. Playwright: per-test context/fixtures (`test.extend`), login once via a setup project + `storageState` | Can every test run alone, in any order, in parallel? |

## Integration

| # | Rule | Detail | Review Question |
|---|---|---|---|
| I1 | Full integration, no mocks | A mock only if integration is technically impossible, with user confirmation | Are all integrations real, no mock without justification? |
| I2 | Verify ALL downstream systems | Not just the primary system | Do assertions check all affected systems? |
| I3 | Tests verify user flow | The business outcome, not the implementation | Do assertions verify business outcomes? |

## Assertions

| # | Rule | Detail | Review Question |
|---|---|---|---|
| A1 | Strict assertions: object comparison | No `isNotNull()`, `isNotEmpty()`, `isGreaterThanOrEqualTo(0)` | Are all assertions strict? |
| A2 | Concrete values | `isEqualTo(expectedValue)`, `hasSize(N)`, full object comparison | Does every assertion compare against a specific expected value? |
| A3 | Description on every assertion | `.as("description")` or the framework's equivalent | Does every assertion have a descriptive message? |
| A4 | No `if` in tests | Never `if (size > 1) { assert... }`: assert the precondition first, then check unconditionally | Is any assertion conditional? |
| A5 | Exact type, not duck typing | `isInstanceOf(C)` / `isinstance(x, C)` / `toBeInstanceOf(C)`; never infer the type from probed fields | Is the expected type asserted explicitly? |
| A6 | Explicit tolerance for non-deterministic values | `isCloseTo(v, within(e))` / `pytest.approx(v, rel=r)` / `toBeCloseTo(v, digits)`. An inequality is a last resort and needs an empirical bound | Does every timing, float or count-drift assertion state a tolerance? |
| A7 | The wait IS the assertion | A web-first assertion retries itself (`await expect(locator).toBeVisible()`). Never wrap an action in `waitForTimeout`, a sleep, a retry loop, a double click or a bumped timeout. For a response start the wait first: `const p = page.waitForResponse(...); await locator.click(); await p;`, with no `await` on the promise line. Actionability is not app-readiness: it holds on pre-hydration DOM, so wait on the post-hydration marker, client state or that response. No hook exists: report the gap, never sleep | Does any test wait by sleeping or retrying an action instead of asserting? |
| A8 | Async state: poll with a deadline | Eventual or downstream state (queue, DB, email, job) is polled until it matches or a deadline from Config expires: `expect.poll(fn, {timeout})` / `expect(...).toPass()`, Awaitility `await().atMost(...)`, `tenacity`/`wait_for` helper. Never a bare sleep | Does every async check poll a concrete expected value with a deadline? |

## Architecture

| # | Rule | Detail | Review Question |
|---|---|---|---|
| R1 | Steps layer separates business from tech | Tests use business steps, no direct API/UI calls | Are tests written in business language via the Steps layer? |
| R2 | Base classes by domain | `BaseE2E` -> `BaseAuthE2E`, `BasePaymentE2E` etc.; Playwright: domain fixtures via `test.extend` | Do test classes extend appropriate domain base classes? |
| R3 | Support classes, not Utils | `KafkaSupport`, `DatabaseSupport`; no overlap with library utilities | Are support classes named `{Technology}Support` (not Utils)? |
| R4 | Reporter instead of logs | The test framework's reporter. No `print`/`System.out`/`console.log` | Does all reporting go through the framework reporter? |
| R5 | User-facing locators in Page Objects only | `getByRole`/`getByLabel`/`getByText`/`getByTestId` or the stack's equivalent; no CSS/XPath chains or `nth()` positions. Locators live in Page Objects/Components, Steps call their methods | Are locators user-facing and confined to Page Objects? |

## Process

| # | Rule | Detail | Review Question |
|---|---|---|---|
| P1 | Execute/review/re-check/fix cycle | Execute -> Validate (different agent) -> Re-check -> Fix | Is every artifact validated by a different agent than its creator? |
| P2 | Re-check findings before fixing | A reviewer can be wrong: a different agent verifies every critical/high finding before the fix. Low/medium go to the author, who fixes or declines with a reason | Were critical/high findings re-checked before fixes were applied? |
| P3 | Rules in project documentation | Rules live in the repository next to the tests | Are the project's rules stored next to the tests? |
