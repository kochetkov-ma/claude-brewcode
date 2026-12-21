---
name: e2e
description: "Writes, runs and reviews end-to-end tests from approved BDD scenarios, in any stack."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [create|review]"
allowed-tools: [Read, Write, Edit, Bash, 'Bash(bash ${CLAUDE_SKILL_DIR}/scripts/put.sh *)', Agent, AskUserQuestion]
model: opus
license: MIT
---
<!-- brewcode-meta: version=6.16.1 content_version=6.16.0 generated_by=brewcode:e2e -->

# E2E tests

The rules (`e2e-rules.md`, ids S1 to P3) and the test layers (`e2e-architecture.md`) are in `${CLAUDE_SKILL_DIR}/references/`.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `create`. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one `AskUserQuestion` call before work, only if the answer changes what is
written; nobody to ask (`-p`, subagent) -> take the non-destructive reading and report the open point.

Before the first write print once, values in the user's language:

```
PLAN — brewcode:e2e
INPUT:  <prompt verbatim, or "(empty)">
MODE:   <mode> — <explicit | meaning | default>
SCOPE:  <flows, domains, paths>
DO:     <2-5 steps>
RESULT: <what the user ends up holding>
```

| Mode | What it does | Mutates? |
|---|---|---|
| `create` | writes or changes the scenarios and tests of a flow, then runs them | yes |
| `review` | checks existing scenarios and tests, fixes them only after a yes | yes |

An empty prompt: ask which flow, in the same call as anything step 1 could not find. Nothing gets installed and there are no other modes: say so if the prompt asks for one.

## create

1. **Ground.** Read `e2e-rules.md`, `e2e-architecture.md`, and the project's own rules in `.claude/e2e/**/*.md` outside `scenarios/`; a project row that names a base id wins. Find test folder, framework, exact compile and run commands from existing tests and CI. None found -> one question.
2. **Scenarios.** One file per scenario, `.claude/e2e/scenarios/<domain>/<id>.md` or the project's existing place, frontmatter `id title priority status`, Given/When/Then with concrete values. Changing an existing flow edits its scenario. Print the table; one question: approve / change / stop. No approval, no test (S1).
3. **Tests.** One author per domain, all in one message: the project's own e2e agent when its description claims it, else `general-purpose`; six-field brief naming both references by absolute path, scenario ids, folder and compile command. Done = compiles, last lines pasted.
4. **Run** only the new tests. Each failure: test defect / product bug / environment, with evidence. Test defects: at most 2 fix rounds. A product bug is reported; never weaken, skip or delete a test.
5. **Review.** One fresh reviewer per domain, checklist = Review Question column, rows `file:line | rule id | severity | fix`. A second agent of another type tries to disprove every critical and high row before anyone fixes it (P2). Then one fix round and a re-run.
6. **Report.** Scenarios, tests, verdict of the run, scenario -> test map with gaps, open findings.

`status` is `draft`, `approved` after the answer in step 2, `automated` once its tests are green. An unchanged `approved` scenario needs no new approval.

## review

Step 1, then step 5 on the named scope without fixing, then a report; ask whether to fix.

## Agents

Do not read a subagent's report from the `Agent` result: in a default interactive session the call returns `Async agent launched successfully` and the report arrives later as a completion notification. After the spawn end the turn, and start the dependent step from the notification.

An agent starts with an empty context. The six fields of its brief: GOAL (task and why), ROLE (what it owns, what it must not touch), SCOPE (paths and commands), CONTEXT (rules to read, what is settled, who works in parallel), CONSUMER (who uses the result), DONE (acceptance, then a short report: verdict first, evidence). Agents spawn no others.

- **Author:** at most about five test files, so split a bigger domain. Never edits scenarios, CI or production code. Follows the closest well-built test of this repository, names the scenario id in every test, reports a step it cannot automate. A Support, Data or Page class that several domains need has one owner, named in the briefs; the others reuse it.
- **Reviewer:** `general-purpose`, read-only. Also names every approved scenario without a test.
- **Second agent:** `Explore` or a project expert that wrote none of it, read-only. Per row: real, downgraded or false positive, with the reason from the code.

## Files under `.claude/`

Write and Edit under `.claude/` ask the user in most permission modes and are denied in `dontAsk` and headless runs, so files there go through `put.sh`. By mode: `${CLAUDE_PLUGIN_ROOT}/references/hooks-env.md`, Protected paths. One Bash call per file, from the project root, script path unquoted as in `allowed-tools`:

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/put.sh '.claude/e2e/scenarios/<domain>/<id>.md' <<'EOF'
<whole file>
EOF
```

It accepts only `.claude/e2e/**`. A `put:` error or a denial: stop and report it, try no other route. An author whose test folder is under `.claude/e2e/` gets this call in its brief.
