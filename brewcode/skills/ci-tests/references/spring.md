# Spring Boot, Quarkus, Micronaut, Ktor

Checked 2026-12-26; docs may run ahead: check an option in the docs of the project's version; look versions up, never copy one. Build tools and JUnit: `jvm.md`. Database state per test: `containers.md`.

## 1. Count the contexts: the main lever

Every different combination of these is one more application start: config classes, initializers, context customizers (`@MockitoBean`, `@MockitoSpyBean`, `@TestBean`, `@DynamicPropertySource`), parent, active profiles, property files, inline properties, web mode.

```bash
rg -n '@DirtiesContext|@Mockito(Spy)?Bean|@(Mock|Spy)Bean|@TestPropertySource|@DynamicPropertySource|@ActiveProfiles|properties *=|webEnvironment' -g '*.java' -g '*.kt'
```
Then run with `logging.level.org.springframework.test.context.cache=DEBUG` and read the last statistics line of each JVM: `missCount` = contexts started. Aim at a handful; write the number into the report. A gate that fails when it grows keeps the gain.

| Splits the cache | Repair |
|---|---|
| other `@MockitoBean` set per class | one base class or meta-annotation with the full set, or a `@Primary` fake in one shared `@TestConfiguration` |
| `@SpringBootTest(properties = ...)`, `@TestPropertySource` per class | shared `application-test.yml`; property logic with `ApplicationContextRunner` |
| `@DynamicPropertySource` in each class | one base class, or `@ServiceConnection` (needs Boot 3.1) |
| mixed profiles or web modes | one profile, one web mode per suite |
| nested `@TestConfiguration`, own `@Import` | one shared import |
| `@DirtiesContext` | repair the state: reset the bean, roll back, clear the cache. It costs a full restart |

- The cache lives in ONE JVM: `forkEvery`, `reuseForks=false` and many forks destroy it.
- Limit 32, the least recently used one goes. A larger `spring.test.context.cache.maxSize` is a crutch: reduce the variants.
- Hundreds of failures with "failure threshold exceeded" (since 6.1) have ONE cause: the first failed context.
- Boot 4 removed `@MockBean` / `@SpyBean`: `@MockitoBean` / `@MockitoSpyBean`.

## 2. The cache lock: why parallel classes wait for each other

- `loadContext` holds one lock of the JVM for the whole start of a context. Meanwhile every other test thread waits, also one that only wants a context that is already started. Sign: a class with tests of milliseconds takes seconds, always while another context starts.
- Read the time per class again AFTER cuts and merges: this wait stays. A `@Transactional` test asks for the context before each method, so its wait counts as test time; the start itself falls before the first test and is missing there: compare with the wall time.
- Order of repair: fewer contexts -> classes of one context side by side, not alternating -> forks instead of threads, one suite per kind of context. Last resort: an own JUnit extension that hands out started contexts without the lock; it needs `spring.test.context.cache.pause=never`.
- **Pausing** (since Framework 7.0): an idle context is stopped and started again when needed; from 7.0.3 only on a context switch, before that always. A suite that alternates pays for each restart: compare once with `-Dspring.test.context.cache.pause=never`. Risk: schedulers and listeners of idle contexts run on.
- Never parallel in one JVM: tests with `@DirtiesContext`, `@MockitoBean` / `@MockitoSpyBean`, ordered methods, shared database rows. "ApplicationContext ... no longer active" = another thread evicted or dirtied it. Start with the plain unit suite.

## 3. Fewer full contexts

- Pure logic: constructor call, no Spring.
- Slices (`@WebMvcTest`, `@DataJpaTest`, `@JsonTest`, `@RestClientTest`, `@JdbcTest`): each `@WebMvcTest(X)` with own mocks is a new context. For many controllers one shared `@SpringBootTest` context is often FASTER: count, do not believe.
- `@DataJpaTest` on the real engine: since Boot 3.4 a data source from a container is kept; before that `@AutoConfigureTestDatabase(replace = NONE)`.
- `RANDOM_PORT`: the server thread has its own transaction, `@Transactional` on the test does NOT roll back its writes. HTTP itself is not the topic -> `MockMvc` or `RestTestClient` on the mock environment.
- `spring.main.lazy-initialization=true` in the test profile starts fewer beans and hides broken wiring: keep ONE eager context-load test.
- Never delete the only test that starts the real wiring, or the one that validates real configuration.

## 4. Testcontainers and migrations

- **Frequent bug:** `@Testcontainers` + `@Container static` stops the container after the CLASS, but the cached context lives on and points to a dead container. Use containers as `@Bean` in a shared `@TestConfiguration`, or `@ImportTestcontainers`.
- As beans there is one container per context: a split cache multiplies containers too. One for the whole JVM: `static { start(); }` in a base class, no `stop()`; Ryuk removes it.
- `spring.testcontainers.beans.startup=parallel` when a context starts several.
- The JUnit extension of Testcontainers supports sequential execution only. `withReuse(true)` is not for CI.
- Test database only: `withCommand("postgres", "-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off")`, data folder with `withTmpFs(...)`.
- Flyway / Liquibase: with one container later contexts only validate; with a container per context the whole history runs each time. Long history -> baseline migration (`B<version>__name.sql`) for new databases, or a migrated template database.
- `flyway.clean()` + `migrate()` in `@BeforeEach`: replace by rollback or truncate.
- `ddl-auto=create-drop` does not test migrations: one job stays on real migrations with `spring.jpa.hibernate.ddl-auto=validate`.

## 5. Start and image (for e2e and deploy)

- Layers: `java -Djarmode=tools -jar app.jar extract --layers --destination extracted`; `COPY` in this order: `dependencies`, `spring-boot-loader`, `snapshot-dependencies`, `application`.
- Java 25: training run `java -XX:AOTCacheOutput=app.aot -Dspring.context.exit=onRefresh -jar app.jar`, start with `-XX:AOTCache=app.aot`. Older Java: `-XX:ArchiveClassesAtExit=app.jsa`. Only with the EXTRACTED layout and the same Java version; the training run must start without a database; the image build gets longer.
- `spring.jpa.bootstrap` can start JPA in the background (needs Boot 4.1).
- Test AOT (`processTestAot`) serves native images; it is no accelerator for normal tests.

## 6. Quarkus, Micronaut, Ktor

- Quarkus: one start for all tests; another `@TestProfile` or a test resource restricted to a class restarts it. Its class orderer groups profiles; surefire 3.6.0 with `runOrder` breaks the grouping (3.6.1 repairs it). `@WithTestResource(scope = GLOBAL)` avoids restarts; CDI units: `@QuarkusComponentTest`.
- Micronaut: NO context cache, each top-level class starts one: group with `@Nested`. `rebuildContext = true` is costly. Parallel classes are fine with a database name of their own.
- Ktor: `testApplication {}` needs no server or socket; load only the modules under test. Real engine only for WebSocket and TLS cases.

## 7. Not measured

No source gives numbers for context reduction, slices, tmpfs or the pause modes: measure each on this project. The lock is read in the source of `DefaultCacheAwareContextLoaderDelegate` (main branch).
