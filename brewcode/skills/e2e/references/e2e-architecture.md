# Layered E2E Test Architecture

Stack-agnostic reference for e2e-architect and e2e-automation-tester agents.
Contents: Architecture Diagram, Key Requirements, Layer Details, Stack Mapping, Dependency Rules.
Layers: Test -> Steps -> Verification / Pages / Data -> Support -> Config.

## Architecture Diagram

```
┌─────────────────────────────────────────────┐
│  Test Classes (by domain)                   │
│  extends BaseE2E / BaseDomainE2E            │
│  contains: parameterized tests + steps      │
├─────────────────────────────────────────────┤
│  Steps Layer (business steps)               │
│  reusable across tests                      │
│  Given/When/Then steps                      │
├─────────────────────────────────────────────┤
│  Verification Layer (assertion steps)       │
│  strict checks, full comparison             │
├─────────────────────────────────────────────┤
│  UI Layer (Page Objects / Components)       │
│  user-facing locators + page actions        │
├─────────────────────────────────────────────┤
│  Data Layer                                 │
│  generation / storage / preparation         │
│  API default; DB exception only per D2      │
├─────────────────────────────────────────────┤
│  Support Layer                              │
│  KafkaSupport, DatabaseSupport, HttpSupport │
│  technical integration utilities            │
├─────────────────────────────────────────────┤
│  Config Layer                               │
│  test environment settings                  │
│  credentials, endpoints, timeouts           │
└─────────────────────────────────────────────┘
```

## Key Architecture Requirements

| # | Requirement | Details |
|---|-------------|---------|
| 1 | No direct code in tests | No API calls, no UI element access -- everything through Steps layer |
| 2 | Steps = business language | `givenUserIsAuthorized("admin")`, not `httpClient.post("/auth", ...)` |
| 3 | Parameterized tests | One test method handles multiple data sets; data lives outside test logic |
| 4 | Base classes | `BaseE2E` (shared) -> `Base{Domain}E2E` (per domain) -> concrete tests |
| 5 | Support, not Utils | Naming: `{Technology}Support` (e.g. `KafkaSupport`, `DatabaseSupport`) |
| 6 | Given/When/Then separation | Via framework features if available, otherwise via `// GIVEN` `// WHEN` `// THEN` comments |
| 7 | Annotations and metadata | Maximize framework features: display names, tags, step annotations, severity |
| 8 | Reporting via framework | Reporter > Logger > nothing; never rely on stdout for test results |
| 9 | UI through Page Objects | Locators and raw UI actions live only in Page Objects/Components (rule R5); Steps call their methods |
| 10 | Isolated tests, polled async state | Each test owns its data and runs in parallel (D5); eventual state is polled with a deadline, never slept on (A8) |

## Layer Details

### Test Classes

**Purpose:** Domain-specific test scenarios. Each class covers one bounded context or feature area.

**Naming:** `{Domain}{Feature}E2ETest` (e.g. `PaymentRefundE2ETest`)

```pseudo
class OrderCreationE2ETest extends BaseOrderE2E:

    @ParameterizedTest(dataSets: standardOrders)
    @DisplayName("Order is created and confirmed for {orderType}")
    test createOrder(orderType, expectedStatus):
        // GIVEN
        steps.givenAuthenticatedUser("buyer")
        steps.givenProductAvailable(orderType.productId)
        // WHEN
        steps.whenUserCreatesOrder(orderType)
        // THEN
        steps.thenOrderHasStatus(expectedStatus)
```

### Steps Layer

**Purpose:** Business-readable actions. Each method is one logical step in domain language.

**Naming:** `{Domain}Steps` (e.g. `OrderSteps`, `PaymentSteps`)

```pseudo
class OrderSteps:

    @Step("User creates order of type {orderType}")
    whenUserCreatesOrder(orderType):
        payload = orderData.buildOrderPayload(orderType)
        response = httpSupport.post("/api/orders", payload)
        context.storeOrderId(response.body.id)

    @Step("Order has status {expectedStatus}")
    thenOrderHasStatus(expectedStatus):
        verification.thenOrderHasStatus(expectedStatus)
```

### Verification Layer

**Purpose:** Assertion logic isolated from test flow. Strict checks with full object comparison.

**Naming:** `{Domain}Verification` (e.g. `OrderVerification`)

```pseudo
class OrderVerification:

    @Step("Order has status {expectedStatus}")
    thenOrderHasStatus(expectedStatus):
        orderId = context.getOrderId()
        actual = httpSupport.get("/api/orders/{orderId}")
        assertThat(actual.status)
            .describedAs("Order %s status", orderId)
            .isEqualTo(expectedStatus)

    @Step("Order event published with status {expectedStatus}")
    thenOrderEventPublished(expectedStatus):
        // A8: poll until match or deadline; the deadline comes from Config, never a sleep
        pollUntil(deadline: config.asyncTimeout):
            assertThat(kafkaSupport.lastEvent("orders", context.getOrderId()))
                .describedAs("Order event").isEqualTo(expectedEvent(expectedStatus))
```

### UI Layer (Page Objects / Components)

**Purpose:** One class per page or reusable component. Owns locators (user-facing: role, label,
text, test id) and raw actions; exposes intent methods. No assertions on business outcomes.

**Naming:** `{Page}Page`, `{Component}Component` (e.g. `CheckoutPage`, `CartComponent`)

```pseudo
class CheckoutPage:

    payButton = page.getByRole("button", name: "Pay")
    cardInput = page.getByLabel("Card number")

    pay(card):
        cardInput.fill(card.number)
        payButton.click()
```

### Data Layer

**Purpose:** Test data generation, preparation, and cleanup. Public API is preferred; UI is
acceptable. Direct DB mutation is a last resort ONLY after explicit user confirmation (D2),
encapsulated as Data -> DatabaseSupport -> Config; tests never write DB directly.

**Naming:** `{Domain}Data` (e.g. `OrderData`, `UserData`)

```pseudo
class OrderData:

    buildOrderPayload(orderType):
        return OrderPayload(
            type: orderType,
            items: generateItems(orderType),
            timestamp: now()
        )

    prepareTestProduct(productId):
        httpSupport.post("/api/admin/products", defaultProduct(productId))
```

### Support Layer

**Purpose:** Technical integration wrappers. One class per technology. Stateless where possible.

**Naming:** `{Technology}Support` (e.g. `HttpSupport`, `KafkaSupport`, `DatabaseSupport`)

```pseudo
class KafkaSupport:

    constructor(config):
        this.bootstrapServers = config.get("kafka.bootstrap-servers")
        this.consumer = createConsumer(this.bootstrapServers)

    consumeMessages(topic, timeout):
        return this.consumer.poll(topic, timeout)

    publishMessage(topic, key, payload):
        this.producer.send(topic, key, serialize(payload))
```

### Config Layer

**Purpose:** Environment-specific settings. Single source of truth for endpoints, credentials, timeouts.

**Naming:** `TestConfig`, `E2EConfig`, or framework-specific config file.

```pseudo
class TestConfig:

    baseUrl = env("BASE_URL", "http://localhost:8080")
    dbHost = env("DB_HOST", "localhost")
    kafkaServers = env("KAFKA_SERVERS", "localhost:9092")
    defaultTimeout = duration("30s")
```

## Stack Mapping

| Concept | Java/JUnit5 | Python/pytest | JS/Playwright | C#/NUnit |
|---------|-------------|---------------|---------------|----------|
| Test class | `class *E2ETest` + `@ExtendWith` | `class Test*` | `test.describe(...)` | `[TestFixture] class *E2ETest` |
| Parameterized | `@ParameterizedTest` + `@MethodSource` | `@pytest.mark.parametrize` | `for...of testData` | `[TestCaseSource]` |
| Base class | `extends BaseE2E` | `class BaseE2E:` / shared fixtures | domain fixtures `test.extend({...})` | `: BaseE2E` |
| Steps | Allure `@Step` methods | `allure.step()` context | `test.step("...", ...)` | `[AllureStep]` attribute |
| Assertions | AssertJ `assertThat()` | `assert` + pytest introspection | `expect()` | FluentAssertions `Should()` |
| Reporter | Allure / ExtentReports | Allure / pytest-html | Playwright HTML reporter | Allure / ExtentReports |
| Support class | `KafkaSupport.java` | `kafka_support.py` | `kafkaSupport.ts` | `KafkaSupport.cs` |
| Config | `application-test.yml` | `conftest.py` + env | `playwright.config.ts` | `appsettings.test.json` |
| Tags/Groups | `@Tag("smoke")` | `@pytest.mark.smoke` | `test('t', { tag: '@smoke' }, ...)` / `test.describe('x', { tag: '@smoke' }, ...)` | `[Category("smoke")]` |
| Display name | `@DisplayName("...")` | docstring or `ids=` param | test title string | `[Description("...")]` |
| Lifecycle hooks | `@BeforeEach` / `@AfterEach` | function-scoped fixtures | fixtures (`test.extend`) / `beforeEach`; auth via setup project + `storageState` | `[SetUp]` / `[TearDown]` |
| Page object | `CheckoutPage.java` (Selenide/Playwright-Java) | `checkout_page.py` | `checkoutPage.ts` (`getByRole`/`getByLabel`/`getByTestId`) | `CheckoutPage.cs` |
| Async poll (A8) | Awaitility `await().atMost(d).untilAsserted(...)` | `tenacity` / `wait_for(fn, timeout)` | `expect.poll(fn, { timeout })` / `expect(...).toPass()` | `Polly` retry with deadline |

## Dependency Rules

**Allowed direct dependencies (only these top-down edges):**

| Source Layer | Can Access |
|-------------|-----------|
| Test Classes | Steps, base classes |
| Base-class lifecycle setup only | Data, Support, Config for environment/data preparation; scenario actions remain in Steps |
| Steps | Verification, Pages, Data, Support |
| Verification | Pages, Support (actual state), Config (timeouts) |
| Pages | Support, Config |
| Data | Support, Config |
| Support | Config |
| Config | Nothing (leaf layer) |

**Forbidden:**

| Rule | Reason |
|------|--------|
| Test Classes -> Support | Tests must not bypass Steps; keeps tests readable |
| Test Classes -> Pages | UI actions enter through business Steps |
| Pages -> Steps / Verification | Page Objects stay technical: no business flow, no outcome asserts |
| Test Classes -> Data | Data preparation belongs in Steps or base class setup |
| Test Classes -> Verification | Assertions enter through business Steps, which delegate to Verification |
| Test Classes -> Config | Use the base-class API or Steps' permitted Verification/Data/Support collaborators; Steps does not gain a direct Config edge |
| Steps -> Test Classes | No upward dependencies; breaks reusability |
| Support -> Steps | Support is generic; must not know about business logic |
| Config -> anything | Config is passive; read-only, no side effects |
| Any unlisted direct dependency | Only the edges in the allowed table are legal; no bypass |

Base lifecycle setup may call Data/Support and read Config only during setup/cleanup, never as a
test-method shortcut (test methods still never call Verification directly). The D2 DB exception
applies there too: ONLY after explicit user confirmation, through Data -> DatabaseSupport.
