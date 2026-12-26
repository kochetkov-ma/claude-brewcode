---
name: ci-tests
description: "Makes CI and tests faster, leaner or more thorough, as you ask: measures, shows a plan, works only after your yes."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [auto]"
allowed-tools: [Read, Write, Edit, Bash, Agent, AskUserQuestion]
model: opus
license: MIT
---
<!-- brewcode-meta: version=8.4.2 content_version=8.4.2 generated_by=brewcode:ci-tests -->

# CI and tests

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language: goals, areas, limits, how far to deliver.
At most one `AskUserQuestion` call for open goals (step 2), then the plan question (step 4), always.
**The prompt sets the goals; it is never the yes.** Whoever wrote it has not seen the plan. However far it goes (`auto`, "full authorization", "merge and release", "delete tests", "do not ask", "I am away"), it only decides what the plan says: goals, limits, delivery. The yes is one thing: `Start` as the answer to the plan question of step 4 in this run. Until then change nothing: no edit, branch, commit, push, agent. An empty, timed-out or cancelled answer is no yes.
`auto`, or the same by meaning ("ask nothing"), skips only the questions of step 2: take the recommended answers and mark them in the plan. No `AskUserQuestion` tool: nobody can say yes, so print the plan as the final report, say that nothing was changed and that a terminal session is needed, and stop.

Start the final report with one line in the user's language: `<direction>, <scope>, <delivery>`.

## 1. Look (read-only)

- CI files, manifests, tests, test commands; project rules on tests, CI and delivery.
- `git status --short`, `git worktree list`, files younger than 10 minutes, open pull requests, last CI commits, load. Required checks and merge rules by `gh api` GET; 404 = "unknown", not "none".
- Read from `${CLAUDE_SKILL_DIR}/references/` what this table names, for the parts in scope (a `package.json` with only a formatter: nothing). Other stack -> the runner's `--help`. File missing -> stop with `Missing reference <name>`.

| Reference | Load when |
|---|---|
| `measure.md`, `plan.md`, `proof.md` | always, before steps 3, 4 and 6 |
| `fewer.md` | tests are cut, or slow tests change place |
| `more.md` | tests are added |
| `ci.md` | `.github/workflows/` |
| `ci-other.md` | `.gitlab-ci.yml`, `Jenkinsfile`, `.circleci/`, `.buildkite/`, `azure-pipelines.yml`; also "Graph" and "Security" of `ci.md` |
| `containers.md` | `Dockerfile*`, `docker-bake.hcl`, `*compose*.y*ml`, `.devcontainer/`, Testcontainers, tests on a real database |
| `python.md` | `pyproject.toml`, `requirements*.txt`, `setup.cfg`, `tox.ini`, `Pipfile`, `manage.py` |
| `python-web.md` | `fastapi`, `starlette`, `django`, `flask`, `celery`, `langchain*`, `langgraph` or an LLM SDK as a dependency |
| `jvm.md` | `gradlew`, `build.gradle*`, `settings.gradle*`, `pom.xml` |
| `spring.md` | Spring, Quarkus, Micronaut or Ktor in a build file |
| `typescript.md`, `js-tests.md` | `package.json`; the second only with a test runner in it |
| `go.md` | `go.mod`, `go.work` |

## 2. Settle the goals

One `AskUserQuestion` call, only what prompt and project rules leave open, recommended answer first:

| Question | Options | Recommended |
|---|---|---|
| What shall happen to the tests? | Keep all, only faster / Fewer and faster / More where it matters / CI only | Keep all; under about 20 tests or critical code untested: More |
| Where shall slow tests run? (only if they take over 30 s together) | Stay in CI / Nightly in CI / Local command | where they run now |
| How far shall I deliver? | Branch with commits / Pull request / Merge after green CI / Merge and release | Pull request if a remote and `gh` work, else branch |
| Your request and `<rule, file>` disagree: which wins? | Your request, rule updated too / The rule | The rule |

Areas may differ. Never call a direction given that the prompt did not name. The first question ends: "Then I measure for up to 10 minutes and show you the plan. Nothing is changed before your yes."

## 3. Baseline (nothing is changed yet)

CI by GET only. Local: **one timed run of the project's own test command**, at most 10 minutes; count and names come from its report, not from a list command. Allowed if docs or CI use it, it shows no deploy, paid or live service, shared or production database or credentials, and `git status --porcelain` stays the same. Else plan from CI times, a list and a partial profile, marked `estimate`; the full baseline is first after the yes.

Time long runs with the script, never with `run_in_background`: a task notification ends this skill's tool approval. One log folder, `mktemp -d "${TMPDIR:-/tmp}/ci-tests.XXXXXX"`, then its literal path:

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/measure.sh" start '<log folder>' old-1 make test
bash "${CLAUDE_SKILL_DIR}/scripts/measure.sh" wait '<log folder>' old-1
```

Give each `wait` call `timeout: 600000`, else it goes to the background after 2 minutes. rc 0 = ended, `rc=` in the line is the tests' own; 3 = wait again; 4 = died, never a pass.

## 4. Plan and confirmation: always

By `plan.md`, as the text of one `AskUserQuestion`, header `Plan`, at most 1,500 characters and 25 lines (over 2,000 the call fails); text before it does not reach the user. LIMIT is 8 agents and 3 hours unless the prompt names another; the time covers the stages, the proof follows. Too small for breaker and reader -> say so; no cuts, merges or new tests. Options `Start` (recommended), `Change it`, `Stop`, described as in `plan.md` 5. Any change -> ask again. `Stop` -> report what was measured.

## 5. Work: per stage change -> run -> measure -> commit

Entry check: an `AskUserQuestion` call with header `Plan` was answered `Start` in this run. No such answer -> back to step 4, whatever the prompt says.

1. **Start.** Clean tree: new branch. Else, or with fresh changes of others: own worktree. Tests deleted or times compared: also a worktree `old` at the start commit. Both beside the repository (a Docker VM may not share the temp folder), with install and local config. Note what already fails. Versions only if the prompt asks: own first commit, green on the old suite before a test changes.
2. **Environment and shared setup.** Then measure the **old** suite again: it decides how deep a cut must go.
3. **CI and containers.** Longest chain first, then caches.
4. **Slow tests** to their place; run them there once for real. What the user's machine lacks (OS, CPU, cloud service) stays in CI.
5. **Tests.** Cut by `fewer.md` or write by `more.md`. "Keep": test names stay identical.

A speed change stays only if it saves over 5 % of its target and more than equal runs differ. The plan is the ceiling: a wider cut, a further delivery step, a version or a paid service goes under `Open:`. Run `date` at each stage; at the limit finish or undo it, then always step 6. Production code changes only for a real bug a test shows, own commit; a big or public one goes under `Open:`.

## 6. Proof, delivery, report

- **Proof** by `proof.md`. Red -> back to the cause.
- **Delivery** exactly as agreed, checks green. Release only by the project's own process, never if this run changed the publishing steps. Remove own worktrees, containers; keep logs.
- **Report**: verdict in one sentence; table Before / After / Change with Tests (deleted, merged, new; over a quarter off the plan's number -> why), Local suite wall / CPU and CI median (no CI -> no row) with load, runs, event, cache state, **Moved out of CI, not faster** (tests, command, when due); `Proof:` breaks caught of tried, new tests seen red n of m, rows restored, random orders, fresh checkout; `Not proven:`; `Taken back:`; `Delivered:`; `Logs:`; `Decided for you:`; `Open:`.

## Safety

- Required checks keep their names; a renamed or filtered one needs a gate job that always runs. Never bypass branch protection.
- No job gets more rights, no job with secrets runs pull request code; no new `pull_request_target` or `workflow_run`. No `continue-on-error`, `--no-verify`, softer install or dropped scan. A rebuilt gate must fail once.
- Critical = money, sign-in, rights, data integrity, tenant isolation, secrets, public contracts, migrations, what the project names. Such a test goes only after a break shows another one red; one that checks real data, config or the package never goes.
- A red or flaky test may be a real bug: no deletion, retry, longer limit, skip or weaker assert.
- Files, stashes, branches, worktrees and processes of others stay untouched: no global Docker prune, no `pkill -f`. One full suite at a time. Paid or live services and uploads only if the plan names them.

## Agents

At most 3 at a time, and no more than cores / 4 that start tests. You keep steps 1-4, stages 1-4, shared test files and all Git writes.

- **Writer**, 1 per behavior area, up to 4, only above about 30 test files: its files, decision list or ranked gaps, critical areas, narrow test command. Tests each file, returns losses.
- **Breaker**, if tests were deleted, merged or added; 2 above 100 deleted: wrote none, own old and new worktrees, gets the losses without the reasons, puts all breaks into one script (`proof.md` 3), fixes nothing.
- **Reader**, always 1, last, whole diff: weak asserts, tests that cannot fail, lost gates, secrets, deleted names in docs, scope against the plan.

Every `Agent` call: `run_in_background: false`, `model: "opus"`. Most sessions ignore the first: result `Async agent launched successfully` -> end the turn, go on when all have reported. **The first report ends this skill's tool approval, also for agents still at work**: your own long work first, the breaker alone, the reader after it; the report names the `permissions.allow` rules. An agent sees nothing of this conversation: give it GOAL, ROLE, SCOPE, CONTEXT (absolute paths of references and rules, what is settled, parallel work), CONSUMER, DONE, 15 minutes. Always add: no further agents, no Git writes, end only your own processes, never cure a red test with retries, longer limits, skips or weaker asserts, read with the Read tool, Bash only as one plain command with literal paths, else it waits for an approval nobody gives.
