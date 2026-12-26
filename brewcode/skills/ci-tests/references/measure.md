# Measure

Checked 2026-12-26. CI commands: `ci.md`, section Measure. Commands for slow tests, lists and random order: the language file.

## 1. Which numbers count

- Write down for every local run: command, commit, rc, number of tests, wall time, CPU time (user + sys), load before and after, state of the caches. `measure.sh` gives all but the number of tests and the caches. Number and names stand in the report of this run (JSON or JUnit XML).
- **Take "before" first**, before any agent or other suite starts. Check that the suite can start at all (dependencies installed, database up): a stale install ends a long baseline in its first minute.
- Load over 1 per core: wall time only ranks causes, CPU time is the honest number. The same commit can take more than twice as long under foreign load. Never wait for a quiet machine: run old and new in turns.
- **Final comparison:** two worktrees (`old` = start commit, `new`), same command, both with the same warm or cold caches, order old, new, new, old, old, new; two old runs are enough if the difference is above 5 times. Report median, range and load of both sides; wall and CPU ratio side by side.
- A red run is no "before" and no "after": it may have stopped early. Red in the old state: write the failures down and give both runs the same list.
- **Take back** a speed change that saves 5 % or less of the time it aims at, or no more than two equal runs differ.
- Worktrees stand beside the repository: a Docker VM may not share the temp folder. They lack ignored files: install there, copy the local config, never commit it.
- **CI:** compare runs with the same event, runner type, cache state and work done (a run that built two images is not the partner of one that built none). Median and n; one run is written as "1 run"; never the fastest one alone. The first run after a changed Dockerfile or cache key is cold: list it apart.
- Time each conditional job once in the state in which it fires (path filter, tag, release). The slowest part of a pipeline can be a step that ran in none of the last 20 runs.

## 2. `measure.sh`

Calls, `timeout` and return codes: `SKILL.md`, step 3. More about it:

- `stop` sends TERM to the run's process group and all descendants, after 10 s KILL. rc 0 = none left (or the result line, if the run had ended), 1 = `LEFT` with the process ids. Containers and daemons that the tests started live on: end your own by name.
- The command runs in the current folder. `NAME=value` may stand before it. Shell grammar (`&&`, pipes, globs) needs a script file: `... start '<log folder>' old-1 bash /abs/logs/suite.sh`.
- `cpu=` counts child processes, not daemons: Gradle and Kotlin daemons, Docker containers, a database. Use the tool's no-daemon switch on both sides or report wall time only and say why.
- After `DIED` test processes may live on: `stop` ends them.
- A suite over 9 minutes after the yes: call `wait` again after each rc 3. Only the run before the yes is stopped.
- **Wait for an agent** the same way, one Bash call each; the second is repeated after rc 3. In default settings agents always run in the background, and an ended turn costs the approval: ten and more questions in a run instead of none.
  `bash '<skill>/scripts/measure.sh' start '<log folder>' w-breaker bash -c 'until [ -s "$0" ]; do sleep 2; done' '<log folder>/breaker.md'`
  `bash '<skill>/scripts/measure.sh' wait '<log folder>' w-breaker`
  A `wait` that Claude Code moves to the background means that a report has arrived: read it, then `wait` again for the others.
  The agent has ended without the file: `stop` that label, its report stands in the message about its end.
- **In an agent** a command moves to the background after 3 minutes, whatever its `timeout`: longer ones by `start`, then `wait '<log folder>' <label> 150` until rc is not 3. Give it the absolute path of the script.
- A hint of Claude Code to run slow commands in parallel does not apply to a run whose time you report.
- One full suite at a time, also against agents. In a Docker VM memory runs out before CPU: parallel suites then lose workers, which looks like flaky tests (`docker info --format '{{.MemTotal}} {{.NCPU}}'`).

## 3. Where the time goes, in this order

Look for causes before you think about deleting tests: fewer tests help only where the profile shows that those tests are expensive.

| # | Cause | How to see it | Usual cure |
|---|---|---|---|
| 1 | Slow way to the database | 1,000 x `select 1;` from where the tests run against the same inside the container (below). A factor of 10 or more is normal through a forwarded port of a Docker VM | tests in the network of the database: `--network container:<db>` |
| 2 | Slow file sharing | suite in a container with the code as a bind mount against a copy inside | pipe the code in: `containers.md` |
| 3 | Emulated image | `docker info --format '{{.Architecture}}'` against `docker image inspect --format '{{.Architecture}}' <image>` (`aarch64` = `arm64`) | pull the native platform |
| 4 | Migrations per worker or per test | log lines of the migration tool, counted | migrate one template, copy it |
| 5 | Expensive setup per test or file | task time minus the sum of the test times; calls of the setup function, counted | share it per process, reset only what a test changed |
| 6 | One unit that runs alone | print start and end per unit: the longest one that runs alone sets the wall time | split it, give it a weight instead of "alone" |
| 7 | Slots that wait | CPU / wall far below the number of workers: a lock, one shared port or table, a framework's own cache lock | one resource per worker; read the time per class again after each change |
| 8 | A new process per row | a shell suite or CLI test that starts an interpreter hundreds of times | one warm process, one call for all paths |
| 9 | Real waiting | `rg -n -e sleep -e setTimeout -e waitFor <tests>`; poll intervals; retries with real back-off | fake clock; short poll interval in tests |
| 10 | Too much data | the few slowest tests: full sweeps, huge files, hundreds of megabytes | one input just past the limit; lower the limit in the test |
| 11 | Start and end | health check that first looks after 10-30 s; a clean-up scan per stage | `containers.md`; one clean-up per run |

```bash
awk 'BEGIN { for (i = 0; i < 1000; i++) print "select 1;" }' > "/abs/logs/rt.sql"
time psql "<test database URL>" -qAtX -f "/abs/logs/rt.sql" > /dev/null
docker exec -i "<db container>" bash -c 'cat > /tmp/rt.sql; time psql -h 127.0.0.1 -U postgres -qAtX -f /tmp/rt.sql > /dev/null' < "/abs/logs/rt.sql"
```

(`PGPASSWORD` as the project sets it; only against a throwaway test database.)

After causes 1-5 are fixed, **measure the uncut old suite again**: slow transport looks like too many tests, and often most of the gain is there.

## 4. The longest chain

CI wall time = queue + the longest chain of jobs that wait for each other. Speeding up a job outside it changes cost only. Read the chain from real start and end times, not from the YAML: a run can take three times its longest job only because jobs wait for each other without needing anything. Look also for "at most n at a time" limits, status-only jobs and the same install or build in several jobs. After each fix find the chain again: it moves. The same holds for a local command with stages.

## 5. False green and false fast

Compare the number of executed and of skipped tests with the report of the baseline run before every number you use.

| Trap | Guard |
|---|---|
| No test ran: wrong path, filter or tag; three paths passed as one argument (zsh does not split `$VAR`) | read the count, not the rc; print "0 selected because ..." |
| rc behind a pipe (`suite \| tail`) is the rc of `tail` | write to a file, read the rc alone |
| Shell suite with `set -eu` and an EXIT trap: after an unset variable bash 3.2 (macOS) ends with 0 | end each suite with a count line and demand it |
| `wait` without a process id returns 0 although a part failed | `if ! wait "$pid"; then red=1; fi` for each part |
| Result comes from a cache or a "tested" stamp | force the rerun on both sides |
| A reused result hides the warnings of the slow path | compare the output once, not only the rc |
| `main` was never green or fast: a retry made it green | count reruns (`attempt > 1`) |
| Limits count from the start of the queue, not of the work | start the clock when the slot is taken |
