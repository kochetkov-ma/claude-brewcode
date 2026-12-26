# Containers and test databases

Checked 2026-12-26; docs may run ahead: check a flag with `--help`; look versions up, never copy one. `[M]` = measured in a small trial on one arm64 Mac: use the ratio. `[I]` = inference.

## Build, by gain

1. **Layer order:** manifest + lockfile -> install -> source. `.dockerignore` with `.git`, build output, dependencies, reports: a changing `.git` breaks each `COPY . .`; an allowlist (`*`, then `!src`) also keeps test edits out. `NAME.Dockerfile.dockerignore` wins over `.dockerignore`.
2. **Remote cache,** as fresh runners are empty. `mode=max`; the default `min` keeps only layers of the final image, so build stages run again each time.
   - `type=registry,ref=IMAGE:buildcache,mode=max`: across branches and CI systems; PR only `cache-from`; not the tag of the image.
   - `type=gha`: shares size limit and branch scope of the Actions cache; two images need different `scope=`, else the last one wins; plain `docker buildx` in a `run:` step lacks the runtime variables.
   - Both need the `docker-container` driver or the containerd image store.
   - Export can cost more than it saves: compare a cold and a warm build including export.
3. **`RUN --mount=type=cache`** is NOT part of `--cache-to` and starts empty on the next hosted runner: it helps developer machines and persistent builders.
4. **Platforms:** is the second one used at all? PR: one only. Else one native runner per platform, push by digest, `docker buildx imagetools create`; or cross-compile with `FROM --platform=$BUILDPLATFORM` + `TARGETOS`/`TARGETARCH`. Never compile under QEMU.
5. **`COPY --link`** as last lines: an app edit pushes its layer without pulling the base. After it no `RUN`, `WORKDIR` or `--chmod`: each can bring the pull back; read the log. Numeric `--chown` only. Not when the target path holds a symlink; it resets the mode of an existing folder.
6. Independent work in separate stages: BuildKit runs them side by side. Several images: `docker buildx bake` in one job. Inside a stage: compress, prerender or convert with `xargs -P "$(nproc)"`, one tool start for many files.

```dockerfile
# syntax=docker/dockerfile:1
FROM build-base AS build
WORKDIR /src
COPY manifest lockfile ./
RUN --mount=type=cache,target=/root/.cache ./install.sh
COPY . .
RUN ./build.sh --out /out

FROM runtime-base
WORKDIR /app
USER 10001
CMD ["/app/server"]
COPY --link --chown=10001:10001 --from=build /out /app/
```
- Diagnose: `docker buildx build --progress=plain .`; the first step without `CACHED` is the broken layer. Lint: `docker build --check .`, `hadolint`.
- Secrets by `RUN --mount=type=secret`; an `ARG` or copied file stays in the layers, and `mode=max` also publishes those of the build stages.
- Docker Hub limits pulls, on self-hosted runners always: log in or use a mirror.

## Base image and size

| Base | For | Trap |
|---|---|---|
| `*-slim` | default for Python, Node, Java, Ruby | no curl, git, compiler: a health check with `curl` fails |
| alpine | static or pure-script app | musl: glibc binaries do not run, packages without musl wheels compile from source |
| distroless | static Go or Rust, JVM | no shell: only JSON form of `CMD` and health check, no `docker exec sh`; name the Debian version |
| full, `-runtime`, SDK | build stage only | a `-base` variant plus the needed libraries can be a fraction |

- Same libc in build and runtime stage.
- Size = compressed download, not `docker images`: digest of the platform from `docker buildx imagetools inspect --raw IMAGE`, then `docker buildx imagetools inspect --raw IMAGE@DIGEST | jq '[.layers[].size]|add'`. Where it is: `docker history`, `dive`.
- One look at the layers first: if runtime, fonts or a browser dominate, stop. Never alpine or distroless for speed alone.
- Slimmer image: compare package and library lists old against new, load each native library in the build (`ldd`, `dlopen`), start the image, make one real call. A build check for one library misses the next.

## Services and health checks

- The first probe comes one full `interval` (default 30 s) AFTER start. `start_interval` works only inside `start_period`, whose default is 0. Compose refuses it without the period, `docker run` ignores it silently `[M]`. Up to 9x less waiting for a database that is ready in a second `[M]`.
```yaml
services:
  db:
    image: ${DB_IMAGE:?pinned image}
    command: [postgres, -c, fsync=off, -c, synchronous_commit=off, -c, full_page_writes=off]
    healthcheck:
      test: [CMD, pg_isready, -h, 127.0.0.1, -U, postgres]
      interval: 5s
      start_period: 30s
      start_interval: 250ms
```
- GitHub `services:`: `options: --health-cmd "pg_isready -h 127.0.0.1" --health-interval 5s --health-start-period 30s --health-start-interval 250ms --health-retries 10`.
- Postgres: probe TCP (`-h 127.0.0.1`). During the first init a temporary server answers on the socket only: "ready" too early, then random "connection refused".
- `docker compose up -d --wait --wait-timeout 120` instead of sleep loops; `depends_on` with `service_healthy`, migrations with `service_completed_successfully`.

## Tests next to the database

**Measure the round trip before you cut a test:** 1,000 x `SELECT 1` over one connection from the place where the tests run. Docker's port forwarding on a Mac costs milliseconds per query, the same network next to nothing; a slow transport looks like too many tests. Then run the OLD suite once more next to the database:
```bash
git archive HEAD | docker run --rm -i --network container:test-pg --tmpfs /w:exec -w /w test-image sh -c 'tar -xf - && make test'
```
- Same `localhost:5432` as the database. The test image = production base + dev dependencies, tag = hash of its inputs.
- `git archive` holds committed files only. Uncommitted ones: `COPYFILE_DISABLE=1 tar --no-xattrs -cf - PATHS` on a Mac, else `._*` files break migrations and loaders.
- Pipe files in instead of mounting: file sharing is slow on a Mac, and a mounted temp folder can be silently empty when the VM does not share it.
- Force the native platform (`--platform linux/arm64` or `linux/amd64`): a tag last pulled for the other one runs emulated, many times slower.
- Several suites at once can exhaust the memory of the Docker VM: dying workers are no flaky tests.

**Server without durability,** tests only: `fsync=off`, `synchronous_commit=off`, `full_page_writes=off`: 2-4x more small commits `[M]`; a tmpfs for the data adds little and costs memory. From Postgres 18 mount it at `/var/lib/postgresql`; with the old `/var/lib/postgresql/data` the container ends at start `[M]`.

**Isolation per test, fastest that fits:** transaction rollback (not for code that opens its own connection, not for isolation levels) -> copy of a template database -> empty the tables (only after a test that wrote; compare `DELETE` children first with `TRUNCATE`, which is slow for many small tables) -> new container (last choice).

**Template database:** migrate once, copy per worker.
1. Name = hash of migrations, models, seed, settings: `tpl_HASH`. Exists -> skip to 4.
2. Take a lock (`pg_advisory_lock`), look again, build under `tpl_HASH_tmp` with the REAL migrations.
3. Close all connections, `ALTER DATABASE tpl_HASH_tmp RENAME TO tpl_HASH`, `ALTER DATABASE tpl_HASH ALLOW_CONNECTIONS false`. A killed builder leaves only a `_tmp`: drop it under the lock.
4. Per worker `CREATE DATABASE test_w1 TEMPLATE tpl_HASH`. It fails while anybody is connected to the template.
- `ALTER DATABASE ... SET` and `GRANT` on the database are not copied: set them again.
- Keep the default copy strategy. `STRATEGY FILE_COPY` was 5-6x slower for a small template with durability on, up to 2x faster without `[M]`: only measured, only for large ones.
- Keep the newest few templates; drop only names with your own prefix.
- Keep one test that migrates from empty and one from the last released schema with data.

## Testcontainers

- One container per run or per worker, never per class or test. Several at once: start in parallel (JVM `Startables.deepStart(a, b).join()`).
- Random host ports (`getMappedPort`), no fixed names, own database or prefix per worker, `max_connections` >= workers x pool.
- Reuse is for local work: Java calls it experimental and unsuited for CI; in Node `withReuse()` is on by default. In CI set `TESTCONTAINERS_REUSE_ENABLE=false`.
- Ryuk cleans up. `TESTCONTAINERS_RYUK_DISABLED=true` only on throw-away machines, else each crash leaves containers.
- Snapshot helpers of the Go and Node Postgres modules: the database must not be named `postgres`.
- Pull images in an own step before the tests, else the pull looks like a slow test. Images as tar in the CI cache are seldom faster than a pull `[I]`.

## Dev containers

Prebuild on main (`devcontainer build --push`, or `devcontainers/ci` with `cacheFrom`), not per PR. CI in this image pays only if its pull is shorter than the setup on a plain runner; it grows with editor tools.

## Delivery

- Health 200 is not enough, the old container answers it too: compare commit or version, plus one real read through the database.
- Fail loudly: `docker compose up -d --wait`; `kubectl rollout status --timeout=5m`: Kubernetes only reports the missed deadline -> `kubectl rollout undo`, or Helm `--rollback-on-failure` (older: `--atomic`).
- Roll back = deploy the previous digest: keep it in the registry and on the host, no rebuild; practise it once.
- It works only with a compatible schema: expand -> migrate -> contract in separate releases.
- Release time = queue + build + approval + rollout; long approvals are no CI problem.
