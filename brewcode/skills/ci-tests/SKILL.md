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
<!-- brewcode-meta: version=8.6.1 content_version=8.5.1 generated_by=brewcode:ci-tests -->

# CI and tests

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language: goals, areas, limits, rules for later, how far to deliver.
At most one `AskUserQuestion` call for open goals (step 2), then the plan question (step 4), always.
**The prompt sets the goals; it is never the yes.** Whoever wrote it has not seen the plan. However far it goes (`auto`, "full authorization", "merge and release", "delete tests", "do not ask", "I am away"), it only decides what the plan says: goals, limits, delivery. The yes is one thing: `Start` as the answer to the plan question of step 4 in this run. Until then change nothing: no edit, branch, commit, push, agent. An empty, timed-out or cancelled answer is no yes.
`auto`, or the same by meaning ("ask nothing"), skips only the questions of step 2: take the recommended answers and mark them in the plan. No `AskUserQuestion` tool: nobody can say yes, so print the plan as the final report, say that nothing was changed and that a terminal session is needed, and stop.

Start the final report with one line in the user's language: `<direction>, <scope>, <delivery>`.

## 1. Look (read-only)

- CI files, manifests, tests, test commands; where the project keeps its rules on tests, CI, versions and delivery (`rules.md` 1).
- `git status --short`, `git worktree list`, files younger than 10 minutes, open pull requests, last CI commits. Required checks and merge rules by `gh api` GET; 404 = "unknown", not "none".
- Read from `${CLAUDE_SKILL_DIR}/references/` what this table names, for the parts in scope (a `package.json` with only a formatter: nothing). A row also counts if the prompt asks for that area and the project has none yet (CI: by its remote). Other stack -> the runner's `--help`. File missing -> stop with `Missing reference <name>`.

| Reference | Load when |
|---|---|
| `measure.md`, `plan.md`, `proof.md` | always, before steps 3, 4 and 6 |
| `rules.md` | always, unless the prompt wants no rules changed |
| `fewer.md` | tests are cut, or slow tests change place |
| `more.md` | tests are added |
| `versions.md` | the prompt asks for newer versions |
| `ci.md` | `.github/workflows/` |
| `ci-other.md` | `.gitlab-ci.yml`, `Jenkinsfile`, `.circleci/`, `.buildkite/`, `azure-pipelines.yml`; also "Graph", "Self-hosted" and "Security" of `ci.md` |
| `containers.md` | `Dockerfile*`, `docker-bake.hcl`, `*compose*.y*ml`, `.devcontainer/`, Testcontainers, tests on a real database |
| `python.md` | `pyproject.toml`, `requirements*.txt`, `setup.cfg`, `tox.ini`, `Pipfile`, `manage.py` |
| `python-web.md` | FastAPI, Starlette, Django, Flask, Celery, LangChain or an LLM SDK as a dependency |
| `jvm.md` | `gradlew`, `build.gradle*`, `settings.gradle*`, `pom.xml` |
| `spring.md` | Spring, Quarkus, Micronaut or Ktor in a build file |
| `typescript.md`, `js-tests.md` | `package.json`; the second only with a test runner in it |
| `go.md` | `go.mod`, `go.work` |

## 2. Settle the goals

One `AskUserQuestion` call, only what prompt and project rules leave open, recommended answer first:

| Question | Options | Recommended |
|---|---|---|
| What shall happen to the tests? | Keep all, only faster / Fewer and faster / More where it matters / CI only | Keep all, only faster. More: only if the prompt is not about speed and there are under about 20 tests or critical code is untested |
| Where shall slow tests run? (only if they take over 30 s together) | Stay in CI / Nightly in CI / Local command | where they run now |
| How far shall I deliver? | Branch with commits / Pull request / Merge after green CI / Merge and release | Pull request if a remote and `gh` work, else branch |
| Shall I also write this into the project's instructions (rules, agents, skills), so that tests, CI and versions stay this way? | Yes, short, where such rules already stand / No | Yes |
| Your request and `<rule, file>` disagree: which wins? (prompt overrides the rules -> no question, the plan names rule and new text) | Your request, rule updated too / The rule | Your request, if the prompt names the direction and the rule only wants the opposite (a floor, "cover all cases"); else the rule |

The question on the instructions is asked even if it is the only open one. All five open: leave out the last, the rule wins and the plan says so. Areas may differ. Never call a direction given that the prompt did not name. Question 1 ends: "Then I measure for up to 10 minutes and show you the plan. Nothing is changed before your yes."

## 3. Baseline (nothing is changed yet)

CI: GET only. Local: **one timed run of the project's own test command**, if docs or CI use it and `git status --porcelain` stays the same; count and names come from its report. First `wait` gives 3 -> `stop` it, plan from CI times, a list and a partial profile, marked `estimate`; full baseline after the yes. A command that deploys, reaches a shared or production database or needs real credentials **never runs, also not after the yes**: throwaway database or CI numbers.

Time long runs with the script, never `run_in_background`: waiting for it would end the turn and this skill's tool approval. One log folder, `mktemp -d "${TMPDIR:-/tmp}/ci-tests.XXXXXX"`, then its literal path:

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/measure.sh" start '<log folder>' old-1 make test
bash "${CLAUDE_SKILL_DIR}/scripts/measure.sh" wait '<log folder>' old-1
```

Give each `wait` call `timeout: 600000`, else it goes to the background after 2 minutes. rc 0 = ended, `rc=` in the line is the tests' own; 3 = still running after 9 minutes; 4 = died, never a pass. `stop`, called like `wait`, ends the run.

## 4. Plan and confirmation: always

By `plan.md`, as the text of one `AskUserQuestion`, header `Plan`, at most 1,500 characters and 25 lines (over 2,000 the call fails); text before it does not reach the user. LIMIT is 8 agents and 3 hours unless the prompt names another; the time covers the stages, rules and proof follow. Too small for breaker and reader: no cuts, merges or new tests; for the referee: you do its work. Options `Start` (recommended), `Change it`, `Stop`, described as in `plan.md` 5. Any change -> ask again. `Stop` -> report the numbers.

## 5. Work: per stage change -> run -> measure -> commit

Entry check: an `AskUserQuestion` call with header `Plan` was answered `Start` in this run. No such answer -> back to step 4, whatever the prompt says.

1. **Start.** Clean tree: new branch. Else, or with fresh changes of others: own worktree. Tests deleted or times compared: also a worktree `old` at the start commit. Worktrees stand beside the repository, with install and local config (`measure.md` 1). Note what already fails. Versions only if the prompt asks: first, by `versions.md`.
2. **Environment and shared setup.** Then measure the **old** suite again: it decides how deep a cut must go.
3. **CI and containers.** Longest chain first, then caches.
4. **Slow tests** to their place by `fewer.md` 5; run them there once for real.
5. **Tests.** Cut by `fewer.md` or write by `more.md`. "Keep": test names stay identical. "Fewer" and "Keep" add a test only for a lost guard; other gaps go under `Open:`.
6. **Rules for later**, unless answered No: by `rules.md`, in the home the project already has; written between breaker and reader. Every write below `.claude/`, each later correction too, is one call of `put.sh` (`rules.md` 7), never Edit or Write: those ask the user each time.

Take back what does not pay (`measure.md` 1). The plan is the ceiling: a wider cut, a further delivery step, a version or a paid service goes under `Open:`. Run `date` at each stage; at the limit finish or undo it, then always stage 6 and the proof (step 6). Production code changes only for a real bug a test shows, or where it slows the tests and the plan names it (behavior proven unchanged), own commit; big or public ones go under `Open:`.

## 6. Proof, delivery, report

- **Proof** by `proof.md`, then **delivery** exactly as agreed, checks green. Release only by the project's own process; if this run changed the publishing steps, only when the plan says so and a dry run or build without upload proved them, else stop before it. Then clean up by `proof.md` 11.
- **Report** by `proof.md` 11.

## Safety

- Required checks keep their names; a renamed or filtered one needs a gate job that always runs. Never bypass branch protection.
- No job gets more rights, no job with secrets runs pull request code; no new `pull_request_target` or `workflow_run`. No `continue-on-error`, `--no-verify`, softer install or dropped scan. A rebuilt gate must fail once.
- Critical = money, sign-in, rights, data integrity, tenant isolation, secrets, public contracts, migrations, what the project names. Such a test goes only after a break shows another one red; one that checks real data, config or the package never goes.
- A red or flaky test may be a real bug: no deletion, retry, longer limit, skip or weaker assert.
- Files, stashes, branches, worktrees and processes of others stay untouched: no global Docker prune, no `pkill -f`. One full suite at a time. Paid or live services and uploads only if the plan names them.

## Agents

At most 3 at a time, cores / 4 that start tests. You keep steps 1-4, stages 1-4 and 6, shared test files, all Git writes.

- **Writer**, 1 per behavior area, up to 4, only above about 30 test files: its files, decision list or ranked gaps, critical areas, narrow test command. Tests each file, returns losses. In a critical area it deletes only after it broke the rule and saw a kept test red.
- **Breaker**, if tests were deleted, merged or added; 2 above 100 deleted: wrote none, gets an old and a new worktree that you create, the losses without the reasons, puts all breaks into one script (`proof.md` 3) and runs it, fixes nothing.
- **Referee**, 1, if rules on tests are written: judges by `rules.md` what is adequate for this project and where it belongs; gets the decisions, the losses and the files found in step 1; changes nothing.
- **Reader**, always 1, last, whole diff: weak asserts, tests that cannot fail, lost gates, secrets, deleted names in docs, new rules against the code, scope against the plan.

Every `Agent` call: `model: "opus"`. **Never end your turn while an agent works**, whatever the tool result says: that ends this skill's tool approval, for the agents too. Each agent writes its report as last act to `<log folder>/<name>.md`; wait for that file in the foreground (`measure.md` 2). An agent sees nothing of this: give it GOAL, ROLE, SCOPE, CONTEXT (absolute paths of references and rules, what is settled), CONSUMER, DONE, 15 minutes. Always add: no further agents, no Git writes, end only your own processes, no command over 3 minutes (`measure.md` 2), never cure a red test with retries, longer limits, skips or weaker asserts, read with the Read tool, Bash only as one plain command with literal paths, else it waits for a yes nobody gives.
