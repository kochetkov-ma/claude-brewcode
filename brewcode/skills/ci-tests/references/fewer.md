# Fewer tests, and a place for the slow ones

Checked 2026-12-26; docs may run ahead: check a flag with `--help`; look versions up, never copy one.

The gain is time and less to maintain. A count is a rough aim, never a quota. A cut saves time only where the deleted tests are expensive: read the profile first, fix shared setup first (`measure.md` 3), then decide how deep to go.

## 1. Order

1. **One list over the whole project**: behavior -> tests that prove it, at every level. Copies sit in different folders, so an owner per folder never sees them.
2. Write down the critical areas and, for each, the test that is its witness. Open the witness and read its assert; a name proves nothing.
3. Split the work **by behavior**. Shared files (fixtures, runner config, helpers, lock files) have one owner: the main session.
4. Judge by the body of a test, not by its name: a pass over names alone finds the easy half and misjudges the rest.
5. After each file: compile and run. Many files edited blind cost hours later.
6. Hand over a list of losses: "X is no longer checked", also when it seems harmless. The breaker starts there (`proof.md` 3).
7. Upgrades are never mixed into a cut: each red test would have three suspects.

## 2. Decide: the first row that fits wins

| # | The test | Do |
|---|---|---|
| 1 | is the only witness of a critical area | keep; it may lose copies or move to a lower level |
| 2 | pins a past bug or a confirmed false alarm | keep one row per cause |
| 3 | checks a state that production cannot reach (removed mode, migration no installation still needs) | delete |
| 4 | breaks together with another kept test for the same reason | delete the slower or higher one |
| 5 | checks a library, a framework binding, a mock, a log line, a constant, exact wording, a colour | delete, unless the text is a public contract |
| 6 | has the same steps as its neighbour, other data | one table |
| 7 | does not let you finish "fails alone when ..." in one line | delete |

- Critical: money, sign-in, rights, data integrity, tenant isolation, secrets, public contracts, migrations, plus what the project names. Row 4 counts there only after a break has shown the other test red.
- "Another test covers it" needs the name of that test, and it must run in the same place: a guard that now stands only in the slow command is a loss for the daily run. Name it.
- A test that no command ever runs (wrong folder, tag, name pattern): run it first, then decide. Skipped for months: fix, or delete with its reason in the report.

**Never delete:** a red test; the test that runs a validator over the project's real data, config or package; the one test that shows the parts are wired together; a test you do not understand.

## 3. Rows of a table

- One row per branch of the production code plus both sides of each limit. Do not cross dimensions the code does not cross.
- A detector or filter keeps one hit and one look-alike per rule.
- Size sweeps: one input just past the limit.
- Lowest level that proves the rule, plus one wiring case above it. Rights: full table at the lowest level that really checks them, one refused request through the public entry.
- A row still pays the setup of its test. For cheap pure data loop inside one test, if a failure names the row.

## 4. Merging without going blind

- A failure must name its row and the broken rule. A failure text that says only "expected true" is a loss.
- One behavior per test. Long tests that swallow five behaviors lower the count and get split again within days.
- After a rewrite check that each test **can fail**. Seen after such rewrites: two empty lists compared, two literals compared, a loop over no rows, an assert behind an early return. Assert the number of rows first.
- A test that got faster by checking less is a loss: did the wait hide a real fault (second visit, slow answer, clean-up)?
- Report lines and CPU time next to the count.

## 5. Slow tests: which and where

Slow = measured time on a quiet machine, not the label and not a time under load. First make it fast; the slow place is no parking lot. Everything the agreed place takes from CI is reported as moved.

| Place | Build | Traps |
|---|---|---|
| Stays in CI | own job beside the longest chain; split by recorded time only if the tests take more than about 3x the setup | coverage of parts: merge first, then one threshold |
| Nightly | scheduled job on the default branch, runnable by hand | GitHub tells only the person who last changed the cron line, may delay or drop runs at the full hour, and switches the schedule off after 60 days without activity in a public repository. Add an alert to a person: a night run nobody sees is no test |
| Local command | one named command beside the others (`make`, package script, task) | below |

A test for a system the user's machine lacks (Windows, another CPU, a cloud service) stays in CI in every case.

**Local command.** Parts side by side, one result per part, rc 1 if any part fails; parts that measure time run alone and last. Bash 3.2 has no `wait -n`; a result comes only from `wait` on the id of the part.

```bash
#!/usr/bin/env bash
# Slow tests, not in CI. Due before a release and after changes in deploy/ or db/.
set -u
cd "$(dirname "$0")/.." || exit 2
logs=$(mktemp -d) names=() pids=() red=0
part() { name=$1; shift; "$@" >"$logs/$name.log" 2>&1 & names+=("$name"); pids+=("$!"); }
part load make test-load
part browser make test-browser
i=0
for name in "${names[@]}"; do
  if wait "${pids[$i]}"; then echo "ok   $name"; else echo "FAIL $name, log $logs/$name.log"; red=1; fi
  i=$((i + 1))
done
exit "$red"
```

- It never marks the tree as tested and never replaces the normal run.
- Run it once for real on the user's machine, on a frozen copy: a peer who saves a file during the run makes it red.
- Containers: a Docker VM may not share the temp folder, a mount of it is then **empty without an error**. Pipe files in: `COPYFILE_DISABLE=1 tar --no-xattrs -cf - . | docker run --rm -i ...` (both only on macOS; without them `._*` files arrive and break tools that read every file). Force the native platform, else an old foreign image runs emulated.
- Document it where the other commands stand and name the changes that make it due. A rule nobody meets in the daily work is forgotten.

## 6. In the same step

- Search names of deleted tests, files, markers and helpers in docs, rules, CI filters, scripts and other tests, and fix each hit:

```bash
git diff --name-only --diff-filter=D "<start commit>" > "/abs/logs/deleted.txt"
sed -E 's#.*/##; s#\.[^.]*$##' "/abs/logs/deleted.txt" | grep . | sort -u > "/abs/logs/names.txt"
rg -n --hidden -g '!.git' -F -f "/abs/logs/names.txt" .
```

  (rc 1 = no hit; an empty `names.txt` finds nothing. Names like `index` or `conftest` hit everywhere: search those by path.)
- Delete fixtures, mocks and snapshots that only deleted tests used.
- One line in the project's test rules, so that the suite does not grow back: "A test needs a behavior or a past bug that it alone protects; same steps, other data = a row." No such file: put it where the test commands are documented.
