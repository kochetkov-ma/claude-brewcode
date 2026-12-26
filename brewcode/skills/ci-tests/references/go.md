# Go

Checked 2026-12-26; docs may run ahead: check a flag with `go help testflag`; look versions up, never copy one. "Measured" = tried with Go 1.27.
Versions: `curl -s 'https://go.dev/dl/?mode=json' | jq -r '.[].version'`; module: `go list -m -versions <module>`.

## 1. Measure

**`./...` covers ONE module.** Nested modules are skipped without a word, also with a `go.work`, and a red one stays unseen (measured). First `git ls-files go.mod '*/go.mod'`. More than one:
```bash
go test $(go list -f '{{.Dir}}/...' -m)      # go.work: all its modules
GOWORK=off go -C DIR test ./...              # a module outside go.work: one run each
```
Below, `./...` stands for this in every command, also in `go vet`, `go list` and `go build`. Look whether the linter sees all modules too.

| Need | Command |
|---|---|
| hidden tests | `rg -n '^//go:build' -g '*_test.go'`: tagged tests are invisible to `./...` without `-tags` |
| list tests | `go test -list '.*' ./...` (no subtests) |
| packages without tests | `go list -f '{{if not (or .TestGoFiles .XTestGoFiles)}}{{.ImportPath}}{{end}}' ./...` |
| compile or run? | `ok pkg 1.2s` has no compile time: compare the wall time with `go test -run '^$' -count=1 ./...` |
| random order | `go test -shuffle=on ./...` prints the seed, repeat with `-shuffle=<seed>`; order inside a package only |
| flaky | `go test -race -count=20 -run TestX ./pkg`; `-cpu 1,4` shows scheduling assumptions |
| cache | how many lines say `(cached)`; why not: `GODEBUG=gocachetest=1 go test ./pkg` |
| slow fixtures | `TestMain` and `init` stand in no test: package time minus the sum of its tests |

```bash
go test -json -count=1 ./... > t.json
jq -rs 'map(select(.Test and .Action == "pass")) | sort_by(-.Elapsed) | .[0:20][] | "\(.Elapsed)s \(.Package) \(.Test)"' t.json
jq -r 'select(.Test and (.Action == "pass" or .Action == "skip")) | "\(.Action) \(.Package) \(.Test)"' t.json | sort > names.txt
```

## 2. The cache in CI: the largest gain, usually half broken

**2.1 `actions/setup-go` freezes the build cache.** Key = OS, arch, image, Go version, hash of `go.mod`; an exact hit is never saved again, and there is no restore by prefix. So everything compiled after the first run of that `go.mod` is built again in each run, and a changed `go.mod` starts empty. Repair: `cache: false` there, and
```yaml
- uses: actions/cache@<pinned sha>
  with:
    path: |
      ~/.cache/go-build
      ~/go/pkg/mod
    key: go-${{ runner.os }}-${{ runner.arch }}-${{ steps.go.outputs.go-version }}-${{ github.job }}-${{ github.sha }}
    restore-keys: go-${{ runner.os }}-${{ runner.arch }}-${{ steps.go.outputs.go-version }}-${{ github.job }}-
```
The archive grows and pushes other caches out: save on `main` only (`actions/cache/restore` on pull requests), start new now and then. Transfer seconds must stay below the compile time saved. Paths: `go env GOCACHE GOMODCACHE`.

**2.2 Cached test RESULTS die on every checkout if a test reads files.** The key holds path, size, mode and **date** of each file or folder in the module that a test opens, not the content; `git clone` sets the date to now. `.go` files are compared by content. Repair, also for a shallow clone: date from the blob hash (measured: second clone at the same path -> `(cached)`; changed content of equal size -> the test ran).
```yaml
- name: Stable file dates for the Go test cache   # Linux runner, GNU touch
  shell: bash
  run: |
    git -c core.quotePath=false ls-files -s | while IFS="$(printf '\t')" read -r meta f; do
      sha=${meta#* }; touch -h -d "@$((0x${sha:0:7}))" "$f"
    done
    find . -path ./.git -prune -o -type d -exec touch -t 200001010000 {} +   # all folders, also those without files
```
NEVER one constant date for files: an edit of equal size would return an old PASS. Files inside submodules are not covered.

**2.3 What else decides** (measured or read in the source)

| Change | Result |
|---|---|
| flags other than `-benchtime -coverprofile -cpu -failfast -fullpath -list -outputdir -parallel -run -short -skip -timeout -v` | never cached. **`-shuffle` switches the cache off, also with a fixed seed**; so does `-count` |
| another value of one of these flags, or `-json` | an entry of its own: runs once more, then cached. Use the same flags in every job and Makefile target |
| variable the test reads (`os.Getenv`) | runs again when the value differs: random ports, run ids, `GITHUB_*` |
| `-coverprofile` | cached, the profile comes back |
| **`-coverpkg=./...`** | one edit anywhere runs ALL packages again; plain `-coverprofile` only the changed one |
| other checkout path | everything is built again; `-trimpath` helps, except for tests that open files |
| `-race`, `-tags`, `-cover` | each is a build of its own |
| files outside the module, network, database, time | NOT seen: old PASS possible -> integration tests with `-count=1` |

So the pull request job is a plain `go test` over all modules (section 1) on a working cache: this IS "affected only", exact and without a tool. `-race -shuffle=on` runs in a second job. Self-hosted fleet: `GOCACHEPROG` (needs 1.24); pull requests must not write what `main` reads.

## 3. Run time

| Practice | Detail | Trap |
|---|---|---|
| `t.Parallel()` | for tests that WAIT (I/O, containers) | CPU-bound tests gain only free cores; not with `t.Setenv`, `t.Chdir`; globals -> `-race` first |
| `-p`, `-parallel` | `-p` = packages at once, `-parallel` = tests inside ONE binary; both default to GOMAXPROCS and multiply | `-p 1` for a shared database slows the whole repository: a database per package. Waiting tests: `-parallel 16` on 4 cores is fine |
| CPU limit | since 1.25 GOMAXPROCS follows the container limit | older Go: set `GOMAXPROCS` |
| `-race` | docs: 2-20x time, 5-10x memory; needs cgo | keep it required, as its own job (2.3) |
| `testing/synctest` (needs 1.25) | fake clock: retries, timeouts, tickers without waiting | no real network or process; a goroutine blocked on a mutex or syscall stops the clock |
| `httptest.NewTestServer(t, h)` (needs 1.27) | in-memory network, works inside synctest, closes itself | `srv.URL` is empty before `srv.Client()` was called |
| `TestMain` | setup once per PACKAGE: 20 packages = 20 containers | `os.Exit` skips `defer`; returning after `m.Run()` is enough |
| `go vet` | `go test` runs a part of it; a required lint job runs it already -> `-vet=off` | |
| `-short` | quick lane | skipped tests look green: count the skips |

- Split over machines only after cache and `-p`: `go list ./... | gotestsum tool ci-matrix --timing-files './*.log' --partitions 4` balances by recorded time.
- Rerun: `gotestsum --rerun-fails=2 --rerun-fails-abort-on-data-race --packages=./... -- -count=1`, and report the reruns. No answer to a flaky test.

## 4. Databases and containers

1. One container per run: a CI service or one started step + DSN by variable; locally testcontainers. In `TestMain` it is one per package.
2. State per test: `containers.md`. For rollback the code takes a `pgx.Tx` or an interface.
   - `pgtestdb` clones a migrated template per test, so `t.Parallel()` works across packages. Look at its last release first.
   - testcontainers-go `Snapshot` / `Restore` resets the ONE database: no parallel tests.
3. `WithReuseByName`: packages race on the first start, state stays. Wait strategies instead of `time.Sleep`.
4. `pgxmock` compares SQL text and finds no SQL error: real Postgres. sqlc: `sqlc diff` and `sqlc vet` in the lint job.
5. `//go:build integration` also hides code from vet, lint and the editor: at least `go vet -tags=integration ./...` on every pull request. With `t.Skip()` on a missing DSN, CI must fail when the variable is missing.

## 5. Lint, build, Docker

- golangci-lint: one job, the official action, the released binary (its docs do not support `go install` or a `tool` line). `--new-from-merge-base=origin/main` hides old findings, it does not save time. Hook: `--fast-only`. `-v` prints timing.
- `go build ./...` before `go test ./...` adds only main packages without tests. `go mod tidy -diff` checks tidiness, one module per call (`go -C DIR`). `govulncheck ./...` on schedule and when `go.sum` changes.
- Generators as `tool` lines in `go.mod` (needs 1.24): `go tool <name>` is cached.
- Docker: `COPY go.mod go.sum`, `go mod download`, `COPY . .`, then `RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build go build -trimpath -o /app ./cmd/x`. Cache mounts do not reach the next hosted runner: simplest is to build the binary on the runner with the warm cache and `COPY` it into a small image.
- Other CPU: `GOARCH=arm64 CGO_ENABLED=0` with `--platform=$BUILDPLATFORM` instead of emulation. `.git` in the build context changes the binary with each commit: `-buildvcs=false` for test images.

## 6. Coverage and test quality

1. `go test -coverprofile=c.out ./...` counts only a package's own tests. `-coverpkg=./...` counts calls across packages and breaks the cache (2.3): nightly or on main.
2. Unit + integration together (measured). The program must exit normally, SIGKILL writes nothing; same `-covermode` on both sides, `-race` implies `atomic`:
```bash
mkdir -p cov/unit cov/int
go test -cover ./... -args -test.gocoverdir="$PWD/cov/unit"
go build -cover -coverpkg=./... -o app ./cmd/app && GOCOVERDIR=cov/int ./app
go tool covdata textfmt -i=cov/unit,cov/int -o merged.txt && go tool cover -func=merged.txt
```
3. Gaps: `go tool cover -func=c.out | sort -k3 -n | head -40`; rank by `more.md` 2; often missing: error branches, cancelled `context`.
4. Mutation: `gremlins unleash --diff origin/main ./internal/billing`: each LIVED mutant = a missing assert. It runs only the tests of the mutant's package; `--integration` runs all, slowly.
5. Fuzz: `go test` always runs the seeds in `testdata/fuzz/`: commit found crashers. Fuzzing itself nightly, one target per call: `go test -run '^$' -fuzz '^FuzzParse$' -fuzztime 60s ./parser`; keep `$(go env GOCACHE)/fuzz`.
6. One case tested at handler, service and repository: keep decisions at the service, one good path + error mapping per handler.

## 7. Frameworks

- Gin, Echo, Chi: build the router in a function, `router.ServeHTTP(httptest.NewRecorder(), req)` covers routing, binding, middleware; a handler called directly skips middleware. `gin.SetMode` is global: once in `TestMain`.
- gRPC: `bufconn` + `grpc.NewClient("passthrough:///bufnet", ...)` with a context dialer covers interceptors and status codes without a port.

## 8. Proof, not measured

- Second run of the same commit: `(cached)` for all unit packages; `names.txt` before = after plus named changes; three green `-shuffle=on -race` runs.
- Not measured: size of the CI cache against its gain, `-vet=off`, golangci-lint claims, container reuse, gremlins.
