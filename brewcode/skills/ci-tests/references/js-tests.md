# JavaScript test runners and frameworks

Checked 2026-12-26; docs may run ahead: check a flag with `--help`; look versions up, never copy one. Install, types, lint: `typescript.md`.
Order: work done twice -> affected on pull requests, all on main -> runner config -> caches -> shards last (each repeats the setup).

## 1. Measure

| Runner | List without running | Random order | Repeat |
|---|---|---|---|
| Vitest | `vitest list --json=f.json`, `--filesOnly` | `--sequence.shuffle --sequence.seed=N` | `--repeats 9 --retry 0` |
| Jest | `--listTests`; `--collectTests` (cases: needs 30.5) | `--randomize --seed N`: only INSIDE a file; files need an own `testSequencer` | loop over seeds |
| Playwright | `--list` | `--shuffle [seed]` (needs 1.64) | `--repeat-each=10 --retries=0` |
| node:test | none found | `--test-randomize`, `--test-random-seed=N` (needs 24.16 / 26.1) | loop |
| Bun | - | `--randomize --seed N` | `--rerun-each N` |

**Counting trap:** since Vitest 5 `list` reads files without running them, and a `test.each` counts as ONE row. For before/after take the names of a real run (Vitest and Jest write the same shape):
```bash
npx vitest run --reporter=json --outputFile=r.json     # Jest: npx jest --json --outputFile=r.json
jq -r '.testResults[] | .name as $f | .assertionResults[] | "\($f) \(.fullName)"' r.json | sort > names.txt
jq -r '.testResults[] | [(.endTime - .startTime), .name] | @tsv' r.json | sort -rn | head -20
```
- Vitest's `Duration` line splits into environment, import, transform, setup, worker, tests: the shares are of summed worker time, not of the wall time. Mostly `tests` -> configuration will not help.
- Playwright: HTML report, tab Speedboard (needs 1.57); `--reporter=perfetto` (needs 1.63) = one lane per worker.
- Jest has no split: `node --cpu-prof node_modules/jest/bin/jest.js -i <file>`.

Vitest 5 upgrade: needs Vite 6.4 and Node 22.12. `clearMocks` is on by default, `-t` matches `a > b`, nested `vi.mock` throws, `describe.sequential` is gone, inline projects inherit the root config (`setupFiles` merge and may run twice), worker ids count from 1, reports go to `.vitest/`.

## 2. Vitest

**Start with `npx vitest doctor`** (Vitest 5): runs the suite with other pools, `isolate: false`, fewer workers and happy-dom, checks `isolate: false` with two shuffled runs and prints the config. Needs a green suite and several times its duration.

| Lever | When | Trap |
|---|---|---|
| `isolate: false` | node tests with much `import` / `environment` | leaks module state, `vi.stubGlobal`, `vi.stubEnv`, prototypes, listeners. Prove with two shuffled runs; unsafe files into an isolated project |
| `pool: 'threads'` | larger projects, slightly faster than `forks` (default) | Prisma, bcrypt, canvas can crash; no `process.chdir`; `process.env.TZ` has no effect |
| `vmThreads`, `vmForks` | DOM tests that need a fresh `window`: one environment per worker | `toStrictEqual` / `instanceof` fail on fetch JSON and `structuredClone`; memory grows -> `vmForks` |
| environment per project | `node` as default, DOM only where needed: per isolated file jsdom costs 200-500 ms, happy-dom 90-200 ms (docs) | happy-dom differs in layout and navigation |
| barrel files | `--experimental.importDurations.print=true` names slow imports | import the module, not `index.ts` |
| `maxWorkers` | default cores - 1; ONE main thread transforms for all, so fewer can be faster | container: compare `os.availableParallelism()` with the real quota |
| `fsModuleCache` (on since 5) | few files with a large module graph; the summary shows `Cache 209 from disk` | lies in `node_modules/.vitest-cache`, which `npm ci` deletes: `fsModuleCachePath`. Suspicion: `VITEST_FS_MODULE_CACHE=false` |
| `NODE_COMPILE_CACHE=<dir>` | only if the folder survives between runs | off with v8 coverage |
| `fileParallelism: false` | only in the database project, others stay parallel (`sequence.groupOrder`) | never for the whole suite |

- Pull request: `vitest run --changed origin/main` with full history; everything on main. The import graph does not see files read by path, database schemas, generated code: add them to `forceRerunTriggers`, and repeat its defaults (`package.json`, vitest and vite configs).
- While editing: `--since-last-run` (needs 5.1, experimental), then `--last-failed`.
- Shards: `--shard=i/n --reporter=blob`, upload `.vitest` (before 5: `.vitest-reports`) with `include-hidden-files: true`, then `vitest run --merge-reports`. Split by number of FILES, not by time: divide the slowest file first. On one machine with many cores, 4 shards with `VITEST_MAX_WORKERS=7` relieve the main thread.
- Shuffle gives up "slowest file first": keep it for the proof or a nightly run.
- Hangs: `--detect-async-leaks` (slow).

## 3. Jest

1. `ts-jest` checks types on every cold run: `"isolatedModules": true` in the **tsconfig**, or `@swc/jest`. Then a separate `tsc` job is mandatory. Nest and TypeORM need `legacyDecorator` + `decoratorMetadata` in `.swcrc`.
2. The transform cache lies in the temp folder and is lost in CI: `cacheDirectory: '<rootDir>/.cache/jest'`, key lockfile + config + sha, restore by prefix.
3. `testEnvironment: 'node'`; `@jest-environment jsdom` only in files that need it.
4. Workers: default cores - 1. On 2 cores compare `-i`, `--maxWorkers=2`, `50%`. `-i` on 4 cores or more is usually a leftover.
5. `coverageProvider: 'v8'` is cheaper than `babel`, but branch numbers change: set thresholds anew, say so.
6. `--changedSince=origin/main`; `--shard=i/n` splits by number of files. `workerIdleMemoryLimit` works only at the top level, not inside `projects`.
7. No switch turns off isolation per file: many files with heavy imports are the main reason to move to Vitest. Moving is its own plan item: both runners green on the same names. Differences: `mockReset` brings back the original function, a mock factory returns `{ default }`, `vi.importActual` is async, no `done`, values returned by hooks are teardown functions.

## 4. node:test and Bun

- `--test-isolation=none`: one process, fastest for many tiny files, shares state. `--test-shard=i/n`, `--test-global-setup`. Coverage flags are experimental; `--test-coverage-include-all` (needs 24.23 / 26.7) adds files no test loads.
- `bun test --parallel` isolates files; `--no-isolate` is faster. `--shard=i/n --timings=<file>` balances by recorded time; `--timings=<file> --update-timings` records. Mocks differ from Jest: port one slice first.

## 5. Playwright

| Practice | How | Trap |
|---|---|---|
| sign in once | `setup` project + `storageState`; tests that change server state: one account per `parallelIndex` | tokens in IndexedDB need `indexedDB: true`; never commit the file |
| test the built app | build once in a job, hand it to the shards; `webServer` starts it, `reuseExistingServer: !process.env.CI` | a dev server compiles on demand: slow and flaky |
| `fullyParallel: true` | shards split by test, not by file | an expensive `beforeAll` runs again in other workers |
| `workers` | default half of the cores, docs advise 1 in CI: measure 1, 2, 50 %; app, database and browsers share the cores | a fixed number from a big machine gives false reds on a small one |
| shared resource | `{ lock: 'name' }` (needs 1.63), `'-exclusive-'` (needs 1.65) instead of `serial` | |
| browser install | `npx playwright install --with-deps --only-shell chromium` | not with `channel: 'chromium'` |
| browser cache | docs advise against it: restore takes as long as the download | job container `mcr.microsoft.com/playwright` with the tag of the installed version |
| traces | `trace: 'on-first-retry'`, or `retain-on-failure` without retries | `'on'`, also for video, is very slow |
| browsers | pull request chromium, others nightly | keep webkit if Safari bugs reach users |

- Retries hide flaky tests: `--fail-on-flaky-tests` in a nightly run. `forbidOnly: !!process.env.CI`, `globalTimeout` (none by default), `--max-failures=10`.
- `--only-changed=origin/main` follows only imports of the tests, not the app: a quick first step, never the gate.
- Remove `waitForTimeout` and `networkidle`; expect with `await expect(locator)`. Create data through the API, not the UI.
- Shards: `reporter: 'blob'`, `fail-fast: false`, then `npx playwright merge-reports --reporter html <dir>`.
- A test that checks only a validation text or a list belongs one level lower. One e2e per path that touches money, sign-in or data loss stays.

## 6. Frameworks

- **React:** `getByRole` is slow on a large DOM: `within()` or render less. Fake timers: `userEvent.setup({ advanceTimers })`. Network: MSW with `onUnhandledRequest: 'error'`.
- **Next.js:** cache `.next/cache` (key lockfile + source hash, restore by lockfile). Never restored -> `experimental.turbopackFileSystemCacheForBuild: false` saves the write. Async Server Components do not render in Vitest or Jest: extract logic, cover the page with Playwright.
- **NestJS:** `Test.createTestingModule({ imports: [AppModule] })` in `beforeEach` is the usual cost: `beforeAll`, the feature module only, or `new Service(fake)`. Always `app.close()`. `nest build -b swc` needs its own `tsc` job.
- **Express, Fastify:** export the app apart from `listen`. Fastify `app.inject()` needs no socket; Supertest takes a free port, so files run in parallel.
- **Astro:** `getViteConfig()` loads the whole Astro config: plain `vitest/config` for pure TypeScript. `astro check` is not part of `astro build`.
- **Real database:** one container per run in `globalSetup`, a database per worker (`VITEST_POOL_ID`, `JEST_WORKER_ID`, `TEST_PARALLEL_INDEX`), state per test by `containers.md`.

## 7. Coverage and mutation

- **Files no test loads are missing** from the Vitest report: `coverage.include: ['src/**/*.{ts,tsx}']`; Jest `collectCoverageFrom`. First this, then read percentages.
- Thresholds per critical folder by glob; a negative number = uncovered items allowed.
- Stryker on critical folders: `npx stryker run --incremental --mutate "src/billing/**"`, store `reports/stryker-incremental.json`. It never fails unless `thresholds.break` is set. Incremental does not see changed dependencies, environment or snapshots: a full run now and then. Its Vitest runner: threads only, no Browser Mode. `ignoreStatic: true` drops the slowest mutants.
- `fast-check` for parsers, money, dates, round trips: log the seed. `knip` finds dead code: delete it instead of testing it.
- `page.coverage` of Playwright works in Chromium only.

## 8. Not measured

From the docs or the mechanism: all levers of sections 2, 3 and 5. Keep only what is faster here.
