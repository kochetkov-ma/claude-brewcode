---
name: task-spec
description: "Writes the spec and the system design of a board task with this repo's domain agents. Triggers: write the spec, spec this task, system design, design doc, architect this, design review, spec is stale, scope changed, спека, напиши спеку, спланируй задачу, системный дизайн, архитектура задачи, продумай архитектуру, дизайн-документ, привлеки архитекторов, скоуп поменялся."
argument-hint: "[prompt] [full|design|refresh] [task id]"
allowed-tools: [Read, Write, Edit, Bash, Agent, AskUserQuestion]
model: opus
{{STAMP}}
---

# Task spec

Writes `specs/<ID>-spec.md` and `specs/<ID>-design.md` in `.claude/features/` for one board task. Rules, document ownership and gates G1-G5: `.claude/features/TRACKER.md` 10. This file is the procedure.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `full`. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one `AskUserQuestion` call before work, only if the answer changes what is
written; nobody to ask (`-p`, subagent) -> take the non-destructive reading and report the open point.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <ID>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `full` | design and spec; `spec: full` | yes |
| `design` | only the design; `spec: design-only` | yes |
| `refresh` | brings the documents in line with the current `## Scope`; every `S#`, `D#`, `Q#`, `AQ#` id and `status` cell stays | yes |

Nobody to ask, or the user wants no questions: skip the questions of P0.7, P5 and P6, write `Skipped (not asked)` in `## User Q&A` and `## Resolved questions`, and leave every question open with its `blocking:` value. P0.1 and P0.4 then stop and report; they never guess. `claude -p` refuses every write below `.claude/` unless it runs with `--permission-mode auto`: report that and the command that resumes this session.

## Rules

- Write only `.claude/features/**`; never {{EXCLUSIONS}}. Documents in {{LANG}}, without large code blocks: cite `file:line`.
- `status` cells in `## Scope` belong to the board: read them; write them only in a table you mint (P0.4).
- Documents, task frontmatter and `board.md` change together (P7).
- Only the main session spawns agents: one domain per agent, all agents of a phase in one message.
- Do not read a subagent's report from the `Agent` result: in a default interactive session the call returns `Async agent launched successfully` and the report arrives later as a completion notification. After the spawn end the turn, and start the dependent step from the notification, once all agents of the phase have reported. Give every `Agent` call `run_in_background: false`: it waits in `-p` and the SDK and is ignored elsewhere. A call that did return the report: go on at once.
- The first notification ends this skill's `model` and tool approval. So every `Agent` call carries `model: "opus"`, unless the agent's own file sets a model other than `inherit`.

## Agents

{{DOMAIN_AGENTS}}

Per domain, the first that exists: the roster of a `.claude/teams/*/team.md`, the table above, {{ARCHITECTS}}. An agent that refuses: ask the colleague it names (2 retries at most), then the next in this order. `## Evidence` names the agent of each domain and says when a domain had none of its own.

## P0 Resolve

1. Id: a token like `T-{{FIRST_DOMAIN}}-SLUG` anywhere in the prompt; else match its words to `id` and `title` of the task files; else the only task in `progress/`, then in `todo/`. Several candidates: ask. Id not found: stop, create no task here.
2. Read the task file, TRACKER 10, both templates in `.claude/features/specs/` and the task's existing documents. A template is missing: stop.
3. `refresh`: collect the existing ids with their text and the `status` cells. They are input, not drafts to overwrite.
4. No `## Scope`: derive rows `S1..Sn` from the task, have the user confirm them (the question lists them), write the table in P7. Declined: stop, coverage cannot be checked without scope ids.
5. Touched domains = task text and scope matched to: {{DOMAINS}}. They set the number of agents in P1, P2 and P6.
6. Decisions already fixed in an existing spec go into every brief.
7. Clarify before research, at most 4 questions per call, together with 4: only what would change the architecture (scope borders, required libraries, compatibility, contracts, edge cases). The answers are settled; do not reopen them.
8. More than 3 domains or more than 12 `in` ids: propose a split in the final report; do not split.

## P1 Research

One read-only agent per domain (its own, else `Explore`): how it works today, entry points, contracts, constraints, prior art, risks, each with `file:line`.

## P2 Design (G4)

One architect per domain. Fewer architects than domains: stop and spawn the missing ones. Brief:

```
GOAL: design <ID> <title> before anyone codes; it spans <domains>.
ROLE: you own only the <domain> slice. No other domain, no code, no file edits: return a proposal.
SCOPE: in: <domain> sources, <task file>, .claude/features/specs/DESIGN_TEMPLATE.md. Out: every write.
CONTEXT: cover S1 <block>, S3 <block>. Settled with the user: <P0.7 answers>. Fixed: <D# or nothing>. In parallel: architects for <domains>; name the interface you need from them. Today: <P1 digest>.
CONSUMER: the main session merges it into <ID>-design.md; use that template's headings.
DONE: components; interfaces offered and required; failure modes and handling; complexity budget (what you do not build and why); S# covered and not covered; open questions. {{LANG}}, terse, file:line evidence.
```

## P3 Design document, P4 spec (`design` skips P4)

Follow the templates section by section: add, drop and reorder nothing.

| Section | Source |
|---|---|
| spec: Summary, Original requirements, User Q&A | task in 3-5 lines; the ask verbatim; P0.7 answers verbatim |
| spec: Decisions, Out of scope | proposals the domains agree on; `out` rows |
| design: Architecture to Data model | P2, one slice per domain |
| design: Failure modes, Complexity budget | P2 and the P1 risks; the P2 budgets, never empty |
| both: Scope coverage, Evidence | every `S#`, `in` and `out`; P1 pointers and the agent per domain |

- Domains disagree: decide openly; the loser goes under the decision or becomes an `AQ#`.
- `refresh`: a reversed `D#` is marked superseded in place; new ids take the next free number.
- Frontmatter: `status: draft`, `open_questions`, `updated` today; `created` stays.

## P5 Questions

Ask every `blocking: yes` question of both documents, at most 4 per call. An answered `Q#` moves to `## Resolved questions` with who settled it; an answered `AQ#` is folded into the section it settles and its row goes. Lower `open_questions`. Never invent an answer and never set `blocking: no` to pass G2.

## P6 Review

Find: one reviewer per domain. Brief:

```
GOAL: review the drafts for <ID> <title> before they are agreed and coded.
ROLE: adversarial reviewer of the <domain> slice. Find defects; fix, edit and redesign nothing.
SCOPE: in: <ID>-design.md, <ID>-spec.md, the task file, <domain> sources. Out: other domains, every write.
CONTEXT: your proposal was merged with <domains>; the merge may have bent it. Scope S1..Sn. Open: Q1 <text>, AQ1 <text>.
CONSUMER: the main session checks every finding; a vague one is dropped.
DONE: table id | blocker, major or minor | document and section | claim | file:line | fix. Answer: is each in-scope id covered, is anything over-engineered, is an interface underspecified or a failure mode unhandled?
```

Verify: check each finding against documents and code before any edit: confirmed, rejected with the reason, or duplicate. Apply only confirmed ones; a blocker is applied or becomes a `blocking: yes` question.

Fix loop: while a confirmed blocker or major remains, fix, repeat find for the affected domains, verify; 3 rounds at most. The user decides on survivors: accept, or a `blocking: yes` question (not asked: always the question).

## P7 Write

G1 passes: `status: agreed` is allowed; else `draft`, and the report names the ids. Then in one change:

1. The documents of this mode.
2. Task file: `spec:`, `updated`, `links:` only where the field exists; a minted `## Scope` before `## Acceptance` (`in` = `not-started`, `out` = `--`). An existing table stays as it is.
3. `board.md`: the task's row and its row in Feature specs.
4. Report the line of the prompt contract, then exactly this block; every row is filled or `--`:

```markdown
# Spec ready -- <ID> <title>

| field | value |
|-------|-------|
| mode | `full`, plus `not asked` when questions were skipped |
| touched domains -> agent | api -> `api-expert`; infra -> `Plan` (no domain agent) |
| docs written, `spec:` | `specs/<ID>-spec.md` + `specs/<ID>-design.md`, `spec: full` |
| decisions / open questions | 4 (D1..D4) / spec 1 blocking of 3, design 0 blocking of 2 |
| G1 coverage | PASS -> `status: agreed` -- or FAIL: S3, S5 uncovered -> `status: draft` |
| review | 7 findings, 5 confirmed / 2 rejected, 2 fix rounds, 0 survivors |
| size advisory | none -- or: >3 domains touched, split proposed |
| synced in one change | task frontmatter, `board.md` row + Feature specs table |

## Next step

> Clear context (`/clear`), then hand it to the implementing agent:
> `Implement .claude/features/specs/<ID>-spec.md (design: <ID>-design.md). Rules: .claude/rules/tasks.md.`
```
