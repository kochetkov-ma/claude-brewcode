# Layered E2E Test Architecture

For everyone who writes or reviews E2E tests, in any stack. Ids such as D2 and A8 are rules of `e2e-rules.md`.
Layers: Test -> Steps -> Verification / Pages / Data -> Support -> Config.

## Layer Details

### Test Classes

**Purpose:** Scenarios of one bounded context or feature area. Separate Given/When/Then with framework features, else with comments. Use the framework's metadata: display names, tags, step annotations, severity.

**Naming:** `{Domain}{Feature}E2ETest` (e.g. `PaymentRefundE2ETest`); base classes `BaseE2E` -> `Base{Domain}E2E`. pytest collects by the prefix `Test`, so there `TestPaymentRefundE2E`: a plain class named `...E2ETest` silently never runs (a `unittest.TestCase` does).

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

**Purpose:** Business-readable actions, reusable across tests. Each method is one logical step in domain language.

**Naming:** `{Domain}Steps` (e.g. `OrderSteps`, `PaymentSteps`)

```pseudo
class OrderSteps:

    @Step("User creates order of type {orderType}")
    whenUserCreatesOrder(orderType):
        payload = orderData.buildOrderPayload(orderType)
        response = httpSupport.post("/api/orders", payload)
        context.storeOrderId(response.body.id)

    thenOrderHasStatus(expectedStatus):
        verification.thenOrderHasStatus(expectedStatus)
```

### Verification Layer

**Purpose:** Assertion logic, isolated from the test flow. Strict checks with full object comparison.

**Naming:** `{Domain}Verification` (e.g. `OrderVerification`)

```pseudo
class OrderVerification:

    @Step("Order has status {expectedStatus}")
    thenOrderHasStatus(expectedStatus):
        id = context.getOrderId()
        // A8: poll until match or deadline; the deadline comes from Config
        pollUntil(deadline: config.asyncTimeout):
            assertThat(httpSupport.get("/api/orders/" + id).status)
                .describedAs("Order status").isEqualTo(expectedStatus)
            assertThat(kafkaSupport.lastEvent("orders", id))
                .describedAs("Order event").isEqualTo(expectedEvent(expectedStatus))
```

### UI Layer (Page Objects / Components)

**Purpose:** One class per page or reusable component. Owns user-facing locators (R5) and raw actions, exposes intent methods. No assertions on business outcomes.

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

**Purpose:** Generates, prepares and cleans up test data; every test owns its data (D5). Public API first; the DB exception of D2 goes Data -> DatabaseSupport -> Config.

**Naming:** `{Domain}Data` (e.g. `OrderData`, `UserData`)

```pseudo
class OrderData:

    buildOrderPayload(orderType):
        return OrderPayload(type: orderType, items: generateItems(orderType), timestamp: now())

    prepareTestProduct(productId):
        httpSupport.post("/api/admin/products", defaultProduct(productId))
```

### Support Layer

**Purpose:** Technical integration wrappers, one class per technology, stateless where possible.

**Naming:** `{Technology}Support` (e.g. `HttpSupport`, `KafkaSupport`, `DatabaseSupport`)

```pseudo
class KafkaSupport:

    constructor(config):
        this.consumer = createConsumer(config.kafkaServers)

    lastEvent(topic, key):
        return this.consumer.readLast(topic, key)
```

### Config Layer

**Purpose:** Environment settings. The single source of endpoints, credentials and timeouts.

**Naming:** `TestConfig`, `E2EConfig`, or the framework's own config file.

```pseudo
class TestConfig:

    baseUrl = env("BASE_URL", "http://localhost:8080")
    kafkaServers = env("KAFKA_SERVERS", "localhost:9092")
    asyncTimeout = duration("30s")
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

Only these direct dependencies are legal; anything not listed is a bypass.

| Source Layer | Can Access |
|-------------|-----------|
| Test Classes | Steps, base classes |
| Base-class lifecycle setup/cleanup only | Data, Support, Config, to prepare the environment and data; scenario actions stay in Steps |
| Steps | Verification, Pages, Data, Support |
| Verification | Pages, Support (actual state), Config (timeouts) |
| Pages | Support, Config |
| Data | Support, Config |
| Support | Config |
| Config | Nothing |

Forbidden, with the reason:

| Rule | Reason |
|------|--------|
| Test Classes -> Support, Pages, Data, Verification | Tests call business Steps, which delegate; data may also be prepared in base class setup |
| Test Classes -> Config | Use the base-class API or Steps' Verification/Data/Support; Steps gets no direct Config edge either |
| Pages -> Steps / Verification | Page Objects stay technical: no business flow, no outcome asserts |
| Steps -> Test Classes | An upward dependency breaks reusability |
| Support -> Steps | Support is generic and must not know business logic |
| Config -> anything | Config is passive: read-only, no side effects |

Base lifecycle code is never a shortcut for test methods, and the D2 DB exception applies there too: only after explicit user confirmation, through Data -> DatabaseSupport.
