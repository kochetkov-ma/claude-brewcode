# Proof

Checked 2026-12-26.

Bring in `main` first, then prove, then fix, then prove the fixed part again. `main` moved during the work: run the **whole** suite after bringing it in; a helper you deleted may have a new user there. Then move the worktree `old` to that same `main` commit and run it again before you compare: else tests and lines that `main` changed look like your losses.

| Direction | Sections |
|---|---|
| all | 1, 5, 9-11, 6-8 for what was changed, the end of 4 if rules were written |
| only the rules | the end of 4, and 11 |
| CI only | of 5 the fresh checkout; random order only if tests, setup or parallelism changed |
| fewer | also 2, 3, 4 |
| more | also 3 (new tests red once), 4 |

## 1. Names

Test names old and new, both from the **report of a real run**, never from a list command: lost rows of a table stay invisible there. `new = old - named deletions + named additions`; a merged test names its rows. Keep and CI only: the lists are identical. Compare the number of executed and skipped tests also in the CI log: a filter there does not show locally.

## 2. Coverage, old against new

Do this before breaking code: it shows whole areas that nobody named. Run the **whole** suite, slow tests included, in both worktrees in the same environment. A comparison per area cannot tell whether another area still covers a line.

Lines that the old suite ran and the new one does not (LCOV; same shape for others: Go profile lines with a count above 0, JaCoCo `line` elements with `ci` above 0):

```bash
awk '/^SF:/ { f = substr($0, 4) } /^DA:/ { split(substr($0, 4), d, ","); if (d[2] > 0) print f ":" d[1] }' "/abs/logs/old.info" | LC_ALL=C sort -u > "/abs/logs/old.txt"
awk '/^SF:/ { f = substr($0, 4) } /^DA:/ { split(substr($0, 4), d, ","); if (d[2] > 0) print f ":" d[1] }' "/abs/logs/new.info" | LC_ALL=C sort -u > "/abs/logs/new.txt"
LC_ALL=C comm -23 "/abs/logs/old.txt" "/abs/logs/new.txt"
```

- Paths must be relative to the project in both files. Files whose production code changed: compare by eye, line numbers have moved.
- Judge each lost block: critical -> one row back; harmless -> counted in the report.
- Equal coverage is no proof: a line can run without an assert. That is section 3.

## 3. Break the code on purpose

By an agent that wrote none of the cuts or tests. Authors check the spots they thought of; their own checks come out clean while a stranger still finds losses.

1. The main session creates two worktrees for the breaker, `old` and `new`: agents do no Git writes. The narrow tests are green in both **before** the first break.
2. Choose: 3 breaks per critical area, 1 per cut or merged file, first the authors' list of losses, then neighbours nobody mentioned. At most 40 per breaker; what is left over stands under `Not proven:`.
3. All breaks go into **one script** in the log folder, started with one command. A break = file, exact old text, new text; one small change of production code, the same in both worktrees. Per break: stop if the old text does not match exactly once, run the tests that cover it in both, write the names that went red (JSON or JUnit report), put the file back also after an error (`finally`, `trap`). At the end both trees are clean. Run it as in `measure.md` 2, "In an agent".
4. Before "lost" is written: run the whole new suite against this break; another file may catch it.

Good breaks: turn a comparison (`>` to `>=`), drop a check, swap the owner's id for the caller's, skip a write or a rollback, return early, swallow an error, use the wrong rounding, leave out one element of a list, retry without end. Not: syntax errors, log texts, code nobody calls.

| Old | New | Verdict |
|---|---|---|
| red | red | kept |
| red | green | **lost**: restore the smallest row, then repeat this break |
| red | red only in the slow command | moved: name it; critical -> a row in the normal run |
| green | green | gap the old suite had too: critical area -> add one row, elsewhere only count it |
| green | red | gained |

- Red counts only if an assert about the broken rule fails: not a compile error, a timeout or a crash in the setup.
- The main session restores rows and starts the **same** script again. It changes, softens and drops no break; only the breaker withdraws one, with the reason in its report.
- A restored row that stays green under its break is too weak (wrong limit, looks too early): sharpen it.
- **New tests:** each one is red once under a break of the rule it names; one break may serve several. Count tests, not breaks: new names minus all names that went red = still to prove. One more break for each, the rest by name under `Not proven:`.
- Report: breaks caught of tried, new tests seen red n of m, rows restored, areas not tried.

## 4. Tests that cannot fail

A reader goes through all merged and rewritten tests: empty list against empty list, literal against literal, loop over no rows, assert behind an early return or in a callback that is never called, missing `await`, failure text without the row name, a wait on a state that is already true before the action.

New rules (`rules.md`): the reader runs or finds each command, path and name in them; compares each line with what this run really did; checks that `paths:` cover all tests; searches the instruction files for a second copy and for lines that still say the opposite; names each line that says nothing a model would not do anyway.

## 5. Order, then a fresh checkout

- Whole suite, slow tests included, three times in random order; write down the seeds. The runner has no switch for it: a plugin only if the plan names it, else the order stands under `Not proven:`. Check how far the runner shuffles: many shuffle only inside a file or a package.
- Red in one order: a leak. Cure the shared state, do not pin the order. Green three times makes leaks unlikely, it does not exclude them: one reset of all global state before each test or file is the real cure.
- Then once in a fresh checkout with a fresh install, new caches off. It finds ignored folders that were already built, two parallel parts that build the same folder, files never added to Git and stale dependencies:

```bash
git worktree add --detach "/abs/beside-the-repo/fresh" HEAD
```

## 6. New cache or "skip if unchanged"

| Case | Must be |
|---|---|
| same inputs | hit, and faster than without the cache, restore and save included |
| a changed input | miss |
| changed settings or tool version | miss |
| input copied without its date, or with an old one | miss: compare content, not dates |
| the usual next branch, a version bump, the first run on `main` or a tag | what you promised: a key with a file that every branch touches never hits again, and a cache of a branch is invisible to `main` |

The list of inputs also holds the script itself, its settings and new files not yet added to Git. The fast path must still show the warnings of the slow one.

## 7. New parallelism, new runner script

Plant three faults, each must give rc != 0 and name the part: a part that fails, a part killed with `kill -9`, a part that dies half way without a result. Then a part that runs no test. Count the results: fewer results than parts = red. Split over machines: the tests of all parts together = one full run, and no part ran zero. Derive worker numbers from the cores and compare them in a real run: more can be slower or give false reds.

## 8. Smaller or rebuilt image

1. Compare the package lists of old and new (`dpkg-query -W` or `apk info -v`) and the shared libraries; explain each one that is gone.
2. Load every native library in the build itself, so that a missing one stops it (`ldd`, `dlopen`).
3. Start the image, ask for health and version, then make one real call of the function that uses the native part. A health check does not touch it.
4. Check the real product, not only a small sample package.

## 9. CI, if the agreed delivery reaches it

- A second run on the same commit shows the cache hits in the log.
- All required checks report under their old names. A docs-only change does not wait for a check that never starts.
- Each rebuilt gate fails once on purpose. Delivery only a branch: run the command of the gate locally, the CI part stands under `Not proven:`.
- After a merge or release: one real run on `main` or of the release, not a test run by hand. The release that ships the change is often slow (cold caches, all parts changed): say so, do not hide it, and do not use it as "after".
- After a deploy read the running version and one real value through the database: the old container answers 200 too. After publishing read the address users read, not one with a cache-breaking parameter.

## 10. Red or flaky on the way

- First suspect the product, then the test, then the machine. Tests that fail only under load have shown real races and missing fallbacks.
- Does the old state fail too? Run the same test there, on the same system, before you repair anything.
- Prove the cure: force the bad order or the slow answer once -> red before the fix, green after. Many green repeats prove little.
- A limit that breaks on a loaded machine measures the machine: pass a clock in, or limit CPU time and time without progress. Look for all limits in the project, not only the one that fired.
- A test about a duration or an expiry compares with the time it measured itself, never with a fixed window ("within 5 s of now"), which a busy machine breaks.
- A hang needs a guard that prints the stacks and ends the run; a runner that restarts dead workers can repeat a hanging test for ever.

## 11. The report

Measure again after the last change (`measure.md` 1). A suite counts as green only when its run has ended and its rc and count were read. Own processes, containers, images, worktrees, test databases, temp files and merged branches are gone; mutation and test runs leave the most. The logs stay.

After the contract line one sentence with the verdict, then the table Before / After / Change:

| Row | Holds |
|---|---|
| Tests | deleted, merged, new; over a quarter off the number in the plan -> one sentence why |
| Local suite | wall and CPU; load and number of runs of both sides |
| CI | median, longest job; event, number of runs, cache state. No CI -> no row |
| **Moved out of CI, not faster** | tests, their time, the command, when it is due |
| Image | size, if images are built here or changed; the compressed size in the registry apart from the local one |
| Versions | `versions.md` 5, if raised |

`Rules:` the home, lines before and after per file, each changed rule old -> new; or "not changed" and why. `Proof:` breaks caught of tried, new tests seen red n of m, rows restored, random orders, fresh checkout. `Not proven:`, `Taken back:` with the reason, `Delivered:`, `Logs:`, `Decided for you:`, `Open:` (also shared things left in place: a fixed port, one database for all; an action or image without an exact version).

`Permissions:` always. You cannot count the questions of Claude Code; say how many to expect next time: none if you waited for every agent within the turn and no Edit or Write went below `.claude/` (one per such call); else about one per command and edit after that point, the agents' too. Then the exact rules for `permissions.allow` of this run, `//` = absolute path: `Bash(<test command> *)`, `Bash(bash <absolute path of measure.sh> *)` until the next plugin update, `Edit(//<folder beside the repository>/**)`, `Bash(git commit *)`. A command with a variable, loop or heredoc matches no rule: put it into a script file in the log folder.
