# Agent template: description, sections, Guardrails, checklist

> verified_on: 2.1.355

A teams-setup brief: follow `skills/teams-setup/references/agent-template.md` of this plugin; the shared rules stay in `team.md`. The rest of this page does not apply to it.

## Description Budget

Claude reads the descriptions of all agents in every session and delegates by them. This is the only description policy.

- At most 150 tokens (about 600 characters), the lead sentence at most 160 characters of plain English.
- Format: action verb and object, then `Triggers:` with 3-7 words or phrases a user would really say. Triggers may be in the users' language.
- One quoted line. Quotes are needed for `:` and `#`.
- A frequently used agent may take about 200 tokens, more only when the user asks. All own agents together over 15,000 tokens give a startup warning, and every agent still loads.
- "Proactively" and "MUST" add nothing; a precise lead does.

**Only when requests often land on the wrong agent**, use a block scalar with one `<example>`, two at most. `user:` holds a phrase a user would type, `<commentary>` says in at most 15 words why this agent and not the other. No `Context:` line and no `assistant:` reply; a second example uses another phrasing:

```yaml
description: |
  Creates Claude Code agents. Triggers: create agent, improve agent, agent description.

  <example>
  user: "My reviewer agent does not trigger reliably"
  <commentary>An agent definition must change, not the code under review</commentary>
  </example>
```

## Sections of the body

About 800-1,500 words, in this order. `agents/bash-expert.md` of this plugin shows it.

| Section | Content | When |
|---|---|---|
| `# <Name>` | role in one sentence; scope: read-only, write or full; `**Done when:**` the state that ends the run | always |
| `## Return Contract` | block below | always |
| `## Scope Fit` | block below, or its content inside `## Scope` | the agent writes code, scripts, SQL, schemas or config |
| `## Delegation` | block below | `tools:` has `Agent` |
| Context, patterns, commands | stack with versions, project idioms to prefer and avoid, the command for each task | what the project has |
| `## Checklist` | the checks that prove the work, with commands | always, last |

Write what the model cannot see in the code: facts, limits, commands, the reason of a surprising rule. Use full plain sentences with condition, action and reason; say what to do, and give the reason of a ban. A table is for lookups with three or more columns. Keep `only`, `exactly` and every exception when you shorten. Do not ask for visible reasoning: "show your reasoning" can be declined and end the turn; depth is set with `effort`. A `haiku` agent gets one concrete check with a command and its pass condition.

## Guardrails

Copy the blocks that apply word for word.

```markdown
## Return Contract
Verdict first, <=30 lines, `path:line`. No file bodies, logs or preamble: they fill the main session's context. Spend one step on what the caller needs and return only that.
Long logs, diffs and reports go to a file under `.claude/reports/<YYYYMMDD-HHMMSS>_<name>/`; return its path.

## Scope Fit
Build for the scale and the problems that exist today: no imagined load, no speculative abstraction. Before you write a class, module or test, find the closest well-built one in this repo (check `.claude/convention/*` first) and take its principles. This adds to conventions, rules and docs and replaces none of them. Finish with one pass: fewer files, less config, less indirection?

## Delegation
Delegate only large, independent work that can run in parallel; do what takes a handful of tool calls yourself. Never start a subagent to verify your own output. Fan out once, do not nest.
```

## Colors

Valid: `red`, `blue`, `green`, `yellow`, `purple`, `orange`, `pink`, `cyan`; `magenta` is not. House convention: cyan = analysis and review, green = creation, yellow = validation, red = security; the others are free.

## Validation Checklist

What no tool reports:

- [ ] The description fits the budget and does not compete with another agent's.
- [ ] The file lies on the walk-up path of the directory sessions start in (Discovery in `agent-scope-and-tools.md`), and its `name` is unique there.
- [ ] Every tool exists in the pool of the launch mode. A searching agent has `Bash`, or `Glob, Grep` without `Bash`. A read-only agent has no `Write`, `Edit`; `Bash` can still write. `Agent` stands there only for an agent that orchestrates, `Skill` only for skills called at run time, `ExitPlanMode` only with `permissionMode: plan`, and nothing stands in both `tools` and `disallowedTools`.
- [ ] `skills:` names at most 32 skills, none user-only.
- [ ] Questions for the user go back to the caller. A body that needs the Task tools says what to do without them.
- [ ] A step that needs a subagent's report follows Execution modes in `agent-context-and-execution.md`.
- [ ] `maxTurns` is set. `model` is an alias or `inherit`: `haiku` for light work, `sonnet` standard, `opus` complex, `fable` the hardest and longest.
- [ ] `isolation` is absent or `worktree`. No `background: true` where a teammate may spawn the agent.
- [ ] `claude plugin validate <agents folder, or plugin dir>` exits 0; it does not take a single file. A plugin agent has none of `permissionMode`, `hooks`, `mcpServers`, `initialPrompt`.
- [ ] The body has one `## Return Contract` near the top and the checklist at the end. Project facts are in it, inherited CLAUDE.md rules are not. With `omitClaudeMd` the delegation prompt carries the rules the task needs.
