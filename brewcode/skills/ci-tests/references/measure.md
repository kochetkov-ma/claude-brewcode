# Measure

Checked 2026-12-26; docs may run ahead: check a flag with `--help`; look versions up, never copy one. CI commands: `ci.md`, section Measure. Commands for slow tests, lists and random order: the language file.

## 1. Which numbers count

- Write down for every local run: command, commit, rc, number of tests, wall time, CPU time (user + sys), load before and after, state of the caches. `measure.sh` gives all but the number of tests and the caches. Take number and names from the report of this run (JSON or JUnit XML), not from a list command: some count a whole table as one row (Vitest does).
- **Take "before" first**, before any agent or other suite starts. Check that the suite can start at all (dependencies installed, database up): a stale install ends a long baseline in its first minute.
- Load over 1 per core: wall time only ranks causes, CPU time is the honest number. The same commit can take more than twice as long under foreign load. Never wait for a quiet machine: run old and new in turns.
- **Final comparison:** two worktrees (`old` = start commit, `new`), same command, both with the same warm or cold caches, order old, new, new, old, old, new. Report median, range and load of both sides; wall and CPU ratio side by side.
- A red run is no "before" and no "after": it may have stopped early. Red in the old state: write the failures down and give both runs the same list.
- A number measured before the last change is measured again or left out. Keep all logs until the user has the report.
- **CI:** compare runs with the same event, runner type, cache state and work done (a run that built two images is not the partner of one that built none). Median and n; one run is written as "1 run"; never the fastest one alone. The first run after a changed Dockerfile or cache key is cold: list it apart.
- A check that moved from CI to a local command or to the night makes CI shorter, not faster: own row "moved".
- Time each conditional job once in the state in which it fires (path filter, tag, release). The slowest part of a pipeline can be a step that ran in none of the last 20 runs.

## 2. `measure.sh`

`<skill>` = the folder above this file, as a literal absolute path. The log folder is one `mktemp -d`, made once; use its literal path afterwards.

```bash
bash "<skill>/scripts/measure.sh" start "/abs/logs" old-1 npm test
```

```bash
bash "<skill>/scripts/measure.sh" wait "/abs/logs" old-1
```

- `start` returns at once. The command runs in the current folder. `NAME=value` may stand before the command. Shell grammar (`&&`, pipes, globs) needs a script file: `... start "/abs/logs" old-1 bash /abs/logs/suite.sh`.
- **Give each `wait` call the Bash parameter `timeout: 600000`.** It waits up to 540 s, a Bash call ends after 120 s by default and then moves to the background; that sends a notification, which ends this skill's tool approval. For the same reason never use `run_in_background`.
- `wait` rc 0: the result line; read `rc=` in it, that is the command's own. rc 3 `RUNNING`: call `wait` again. rc 4 `DIED`: ended without a result, never a pass. rc 2: bad call or unknown label.
- `cpu=` counts child processes, not daemons: Gradle and Kotlin daemons, Docker containers, a database. Use the tool's no-daemon switch on both sides or report wall time only and say why.
- After `DIED` test processes may live on. `pgrep -l -g <group from the DIED line>` lists them; end only these.
- One full suite at a time, also against agents. In a Docker VM memory runs out before CPU: parallel suites then lose workers, which looks like flaky tests (`docker info --format '{{.MemTotal}} {{.NCPU}}'`).

## 3. Where the time goes, in this order

Look for causes before you think about deleting tests: fewer tests help only where the profile shows that those tests are expensive.

| # | Cause | How to see it | Usual cure |
|---|---|---|---|
| 1 | Slow way to the database | 1,000 x `select 1;` from where the tests run against the same inside the container (below). A factor of 10 or more is normal through a forwarded port of a Docker VM | tests in the network of the database: `--network container:<db>` |
| 2 | Slow file sharing | suite in a container with the code as a bind mount against a copy inside | pipe the code in with `tar` |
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

After causes 1-5 are fixed, **measure the uncut old suite again**. Often most of the gain is there, and the cut can be smaller than planned. Slow transport looks like too many tests.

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

A change that brings less than the difference of two equal runs has no proven gain: say so and take it back.
