# JVM: Gradle, Maven, JUnit, Kotest

Checked 2026-12-26; docs may run ahead: check a flag with `--help`; look versions up, never copy one. Spring, Quarkus, Micronaut, Ktor: `spring.md`.
Current Gradle: `curl -s https://services.gradle.org/versions/current | jq -r .version`. "needs" = the version a feature needs, not the one to use.

## 1. Read first

| File | Look for |
|---|---|
| `gradle/wrapper/gradle-wrapper.properties`, `gradle.properties` | version; `org.gradle.caching`, `parallel`, `configuration-cache`, `jvmargs` |
| `build.gradle*`, `buildSrc/`, convention plugins | `maxParallelForks`, `forkEvery`, `testing { suites`, tags, `outputs.upToDateWhen { false }` |
| `pom.xml`, `.mvn/extensions.xml`, `.mvn/maven.config` | surefire and failsafe version, `forkCount`, `reuseForks`, `parallel`, build cache |
| `junit-platform.properties`, `AbstractProjectConfig` | parallel mode, class order (JUnit, Kotest) |

## 2. Measure

| Question | Gradle | Maven |
|---|---|---|
| list without running | `./gradlew test --test-dry-run` (still writes reports) | `-Djunit.platform.execution.dryRun.enabled=true` |
| force a rerun | `./gradlew test --rerun` | always runs, unless the build cache extension is on |
| one test | `--tests 'pkg.Cls.method'` | `-Dtest='Cls#method'` |
| random order | the three JUnit keys below | `-Dsurefire.runOrder=random -Dsurefire.runOrder.random.seed=N` (methods too: needs surefire 3.6) |
| slow tasks | `--profile`; `--scan` uploads data: only with a yes | timestamps: `-Dorg.slf4j.simpleLogger.showDateTime=true` |

JUnit random order: `junit.jupiter.testclass.order.default=org.junit.jupiter.api.ClassOrderer$Random`, `junit.jupiter.testmethod.order.default=org.junit.jupiter.api.MethodOrderer$Random`, `junit.jupiter.execution.order.random.seed=N`. Gradle: `systemProperty(...)` on the `Test` task, fed by a project property, so a printed seed can be repeated.

Time, class and name of every test that ran (both tools write the same XML):
```bash
find . -name 'TEST-*.xml' \( -path '*/build/test-results/*' -o -path '*/target/*-reports/*' \) -exec grep -ho '<testcase [^>]*' {} + |
  awk '{ n = c = t = $0; sub(/.* name="/, "", n); sub(/".*/, "", n); sub(/.* classname="/, "", c); sub(/".*/, "", c)
         sub(/.* time="/, "", t); sub(/".*/, "", t); print t "\t" c "\t" n }' > tests.tsv
awk -F'\t' '{ s[$2] += $1 } END { for (k in s) print s[k] "\t" k }' tests.tsv | sort -rn | head -20
```
- Compare columns 2 and 3, sorted, before and after each change: fewer rows than planned = the speed-up is false. Maven keeps reports of deleted classes in `target/`: count after `clean`. Look at skipped tests too.
- XML times leave out container start and most of the context start. Task wall time much larger than the sum / forks -> the target is fixtures, forks and contexts, not tests.
- CPU time of the Gradle daemon does not reach the shell: measure with `--no-daemon`, or report wall time only.

## 3. Gradle

**Flags** in `gradle.properties`: `org.gradle.caching=true`, `org.gradle.parallel=true`, `org.gradle.configuration-cache=true`. All three are off by default.
- Build cache: skips `Test` tasks with equal inputs. A timestamp, git SHA or absolute path as input -> never a hit. Check: build, `clean`, build -> `FROM-CACHE`.
- Tests that read what Gradle does not know (environment, a database, files outside the project) give false hits: declare `inputs.property` / `inputs.file`, or `outputs.cacheIf { false }` for that suite.
- `parallel` works per project: nothing for a single module. The configuration cache runs tasks of ONE project in parallel, also on a miss: a gain for one module with several suites. `--no-parallel` then has no effect, so hidden order between tasks breaks: declare inputs and outputs, or share a build service.
- Ephemeral CI finds no configuration cache entry: `-Dorg.gradle.configuration-cache.read-only=true` (incubating) skips the useless store. It also hides violations: keep one job in default mode.
- Plugins applied to everything by `allprojects {}`, network or `configurations.x.files` at configuration time, SNAPSHOT and dynamic versions: repair before tuning flags.

**Test task**
```kotlin
tasks.withType<Test>().configureEach {
    maxParallelForks = (Runtime.getRuntime().availableProcessors() / 2).coerceAtLeast(1)
}
```
- Default is 1 fork: often the largest free gain for plain unit tests. Forks take whole classes. With Spring each fork has its own contexts and containers: count contexts first, then try 2.
- Forks x `maxHeapSize` + Gradle daemon + Kotlin daemon must fit the runner. Exit 137 or "daemon disappeared" = this.
- Resource per fork (schema, folder): system property `org.gradle.test.worker`.
- `forkEvery = 1` or a low number is a frequent leftover: one JVM start per class. Remove it and find the leak.
- Never switch off `junitXml`: it is the timing data. HTML may go: `reports.html.required = false`.
- `--continue` for the whole failure list, `--fail-fast` for quick feedback.
- A suite made with `testing.suites` is NOT part of `check`: `tasks.check { dependsOn(testing.suites.named("integrationTest")) }`. Look whether CI really runs it.
- Before 9.9 `--tests` did not filter ArchUnit rules and Spek scopes: they ran in every filtered job.
- `org.gradle.test-retry` only with `failOnPassedAfterRetry = true`: it shows flaky tests instead of hiding them.
- Several jobs: no built-in split by time. Split by module or suite, or by class lists from `tests.tsv` through `filter { includeTestsMatching(...) }`. Guard: the executed classes of all parts together = the full list, 0 unexpected skips.

**In CI**
- One call `./gradlew build` beats three steps; several calls in one job share the daemon, `--no-daemon` in each step throws that away. `clean` on a fresh checkout is waste.
- `gradle/actions/setup-gradle` restores dependencies, wrapper and the LOCAL build cache: with `org.gradle.caching=true` tasks are reused across runs without a remote cache. The job summary shows entries and task outcomes.
  - Only the default branch writes. A repository that never builds on `main` has no cache. Matrix: `cache-read-only: true` in all jobs but one.
  - **Licence:** since major 6 the default provider is proprietary: free for public repositories, "Free Preview" for private ones. Private -> the owner decides, put it under `Open:`. `cache-provider: basic` is MIT, but: key = hash of the build files, no restore keys, so any edit of a build file starts empty and the build cache inside stays as first saved.
  - Never beside `cache: gradle` of `setup-java` or an own cache of `~/.gradle`.
  - Configuration cache entries are saved only with `cache-encryption-key`; pays for builds with long configuration.
- An image that takes a jar from outside: copy it with a `Sync` task that depends on `bootJar` / `jar`, so a stale jar is impossible.

## 4. Maven

- `mvn -T 1C verify`: modules in parallel, multiplied by surefire forks. Tests that share a port collide; plugins that are not thread-safe warn.
- Pull request: `mvn -pl <changed> -am -amd verify` (`-amd` = dependents too). Changed root `pom.xml` -> everything.
- **Surefire and Failsafe 3.6 changed silently:**
  - `<parallel>` is ignored for JUnit 5/6: use `junit.jupiter.execution.parallel.*`. `perCoreThreadCount`, `useUnlimitedThreads`, `parallelOptimized` are ignored for all, `threadCount` is no longer multiplied by cores: after an upgrade a suite can be slower without a message.
  - `-DskipTests` no longer skips Failsafe: a "fast" step may now run integration tests. Use `-DskipITs`.
  - TestNG suite XML: ignored in 3.6.0, fails the build from 3.6.1.
- `forkCount=1C`, `reuseForks=true` (default 1 / true). `reuseForks=false` = one JVM per class: leftover or leak. Schema per fork: `${surefire.forkNumber}`.
- `rerunFailingTestsCount` marks tests as flaky: count them, do not live with them. `-Dsurefire.runLastFailed` needs 3.6.2.
- Build cache extension (needs Maven 3.9): local in `build-cache` beside the local repository, or on an HTTP store. `setup-java` does not cache that folder. Write to a remote store only from main: `-Dmaven.build.cache.remote.save.enabled=true`. Wrong input configuration = false hits: read `buildinfo.xml`, keep one job with `-Dmaven.build.cache.enabled=false`.
- `mvnd` helps locally; on a fresh runner only with many Maven calls in one job. Matrix with `setup-java` `cache: maven`: `cache-read-only: true` in all but one. Quiet logs: `mvn -B -ntp`.

## 5. JUnit, Kotest, MockK, Kotlin

`enabled=true` ALONE changes nothing, the mode stays `same_thread`:
```properties
junit.jupiter.execution.parallel.enabled=true
junit.jupiter.execution.parallel.mode.default=same_thread
junit.jupiter.execution.parallel.mode.classes.default=concurrent
```
- Shared state: `@ResourceLock(Resources.SYSTEM_PROPERTIES)`, `@Isolated`. Classes with `PER_CLASS` lifecycle or a `MethodOrderer` keep their methods in one thread.
- More threads than configured: the ForkJoinPool grows on blocking calls -> `junit.jupiter.execution.parallel.config.executor-service=worker_thread_pool` (experimental, needs 6.1).
- Threads are cheap and share statics; forks isolate and cost a JVM. Tune one of them, never multiply both.
- Kotest needs 6: `specExecutionMode = SpecExecutionMode.LimitedConcurrency(n)` in `AbstractProjectConfig`, `@Isolate` for unsafe specs; default is sequential. `InstancePerRoot` replaces the deprecated `InstancePerLeaf` / `InstancePerTest`, which run the outer code again per test. Blocking code gains only with a suitable `coroutineDispatcherFactory`.
- MockK: `clearAllMocks()` and the JUnit extension clear mocks of ALL threads: flaky in parallel. `mockk.junit.extension.requireParallelTesting=true`, or `clearAllMocks(currentThreadOnly = true)` (needs 1.13.12). `mockkStatic`, `mockkObject`, `mockkConstructor` change a class for the whole JVM: inject instead.
- `rg -n 'Thread\.sleep|runBlocking' -g '*Test*'`: `runTest` uses virtual time, `runBlocking { delay() }` really waits; else Awaitility with a short poll.
- Kotlin compile: `kotlin.daemon.jvmargs=-Xmx...`; without it the daemon takes the Gradle arguments, two large heaps on a small runner. Build reports of the Kotlin plugin name the reason for slow rounds.

## 6. Coverage and mutation

- JaCoCo only in the job that reports. Several suites: plugin `jacoco-report-aggregation`; Maven goal `report-aggregate`. After `FROM-CACHE` check that the report still exists.
- A JaCoCo upgrade filters more generated Kotlin code: the percentage can move without a new test. Compare lines, not percentages.
- PIT on critical packages: `targetClasses`, `threads` (default 1) or feature `+auto_threads`. `withHistory` writes to the temp folder and ignores the explicit history files: in CI set those files and store them. History is a heuristic: nightly without it. `pit.dryRun` lists without analysing. New versions need Java 17 at run time.
- Worth adding: money, rights, state machines, retry and give-up branches, mapping of foreign errors, `@Version` conflicts, queries on the real engine instead of H2.
- Worth deleting: getters, tests that only `verify()` mocks, the same case at three levels, one context-load test per module.

## 7. Not measured

No source gives numbers for forks, short JVM flags (`-XX:TieredStopAtLevel=1 -XX:+UseSerialGC` for small unit suites) or KAPT -> KSP: measure. From general knowledge, not read again: Maven `-T`, `-pl`, `-amd`, `-ntp`.
