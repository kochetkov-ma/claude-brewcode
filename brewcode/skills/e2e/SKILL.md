---
name: e2e
description: "Writes, runs and reviews end-to-end tests from approved BDD scenarios, in any stack."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [create|review] [auto]"
allowed-tools: [Read, Write, Edit, Bash, 'Bash(bash ${CLAUDE_SKILL_DIR}/scripts/put.sh *)', Agent, AskUserQuestion]
model: opus
license: MIT
---
<!-- brewcode-meta: version=8.5.1 content_version=8.5.0 generated_by=brewcode:e2e -->

# E2E tests

The rules (`e2e-rules.md`, ids S1 to P3) and the test layers (`e2e-architecture.md`) are in `${CLAUDE_SKILL_DIR}/references/`.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `create`. The rest is input: take targets and options from it.
At most one `AskUserQuestion` call before work, only if the answer changes what is written. Never guess a destructive mode: ask.
`auto`, or the same by meaning ("ask nothing"), or no `AskUserQuestion` tool -> no question at all: take the answer you would
recommend, finish the work, end the report with `Decided for you:` and `Open:`. A destructive mode still needs the user's yes, and `auto` is none: without it delete nothing.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <flows, domains, paths>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `create` | writes or changes the scenarios and tests of a flow, then runs them | yes |
| `review` | checks existing scenarios and tests, fixes them only after a yes; `auto` is none | yes |

An empty prompt: ask which flow, in the same call as anything step 1 could not find. Nothing gets installed and there are no other modes: say so if the prompt asks for one.

## create

1. **Ground.** Read `e2e-rules.md`, `e2e-architecture.md`, and the project's own rules in `.claude/e2e/**/*.md` outside `scenarios/`; a project row that names a base id wins. Find test folder, framework, exact compile and run commands from existing tests and CI. None found -> one question.
2. **Scenarios.** One file per scenario, `.claude/e2e/scenarios/<domain>/<id>.md` or the project's existing place, frontmatter `id title priority status`, Given/When/Then with concrete values. Changing an existing flow edits its scenario. One question that lists id, title and expected result of each scenario, or only names the folder if that takes more than about 2,000 characters: approve / change / stop. No approval, no test (S1); `auto`, by meaning too, is the approval, a missing question tool is not: then stop at `draft` and report.
3. **Tests.** One author per domain, all in one message: the project's own e2e agent when its description claims it, else `general-purpose`; six-field brief naming both references by absolute path, scenario ids, folder and compile command. Done = compiles, last lines pasted.
4. **Run** only the new tests. Each failure: test defect / product bug / environment, with evidence. Test defects: at most 2 fix rounds. A product bug is reported; never weaken, skip or delete a test.
5. **Review.** One fresh reviewer per domain, checklist = Review Question column, rows `file:line | rule id | severity | fix`. A second agent of another type tries to disprove every critical and high row before anyone fixes or reports it (P2). Then one fix round and a re-run.
6. **Report.** Scenarios, tests, verdict of the run, scenario -> test map with gaps, open findings, the `git add` of an `IGNORED by git` line.

`status` is `draft`, `approved` after the answer in step 2, `automated` once its tests are green. To change it send the whole file through `put.sh` again; `sed` on the file asks about a sensitive file. An unchanged `approved` scenario needs no new approval.

## review

Step 1, then step 5 on the named scope without fixing, then a report; ask whether to fix. `auto` or nobody to ask: finish the report, fix nothing, list the findings under `Open:`.

## Agents

Give every `Agent` call `run_in_background: false`. Result says `Async agent launched successfully` -> **do not end the turn while an agent works**, whatever the result says: the next turn has neither this skill's `model` nor its tool approval, and the agents still at work lose it too. Repeat this foreground call until every agent has reported; the reports arrive between the calls:

```bash
sleep 90; date; echo 'still out: <agents>'
```

An agent silent for 40 minutes: `TaskStop`, then treat it as failed and name it. Else the call waited: go on at once; the report stands in the result or, in auto mode, in the message of the agent that the result names.

A message of the user in between ends `model` and approval all the same. So a call for `general-purpose` or `Explore` carries `model: "opus"`; a project agent keeps its own. The test run, `put.sh` and an agent's `Read` of the two references may ask from then on: run the commands plain, without variable, loop or pipe. The report names once the rules in `permissions.allow` that end this: `Bash(<test command> *)`, and until the next plugin update `Bash(bash ${CLAUDE_SKILL_DIR}/scripts/put.sh *)` and `Read(/${CLAUDE_SKILL_DIR}/references/**)`.

An agent does not see this conversation, `Explore` not even CLAUDE.md and the project's rules: name the ones that matter. The six fields of its brief: GOAL (task and why), ROLE (what it owns, what it must not touch), SCOPE (paths and commands), CONTEXT (rules to read, what is settled, who works in parallel), CONSUMER (who uses the result), DONE (acceptance, then a short report: verdict first, evidence). Agents spawn no others. Every brief says: read with the Read tool, never with `cat`; Bash only as one plain command with literal paths, because a variable, loop or script waits for an approval that nobody gives.

- **Author:** at most about five test files, so split a bigger domain. Never edits scenarios, CI or production code. Follows the closest well-built test of this repository, names the scenario id in every test, reports a step it cannot automate. A Support, Data or Page class that several domains need has one owner, named in the briefs; the others reuse it.
- **Reviewer:** `general-purpose`, read-only. Also names every approved scenario without a test.
- **Second agent:** `Explore` or a project expert that wrote none of it, read-only. Per row: real, downgraded or false positive, with the reason from the code.

## Files under `.claude/`

Write and Edit under `.claude/` ask the user in most permission modes and are refused in `dontAsk` and in `-p` outside auto mode, so files there go through `put.sh`. One command per file, several of them in one Bash call, from the project root, script path unquoted as in `allowed-tools`:

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/put.sh '.claude/e2e/scenarios/<domain>/<id>.md' <<'EOF'
<whole file>
EOF
```

It accepts only `.claude/e2e/**`. A `put:` error or a denial: stop and report it, try no other route. An author whose test folder is under `.claude/e2e/` gets this call in its brief.
