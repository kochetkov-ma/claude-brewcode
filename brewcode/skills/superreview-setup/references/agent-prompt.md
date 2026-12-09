---
doc_type: llm
version: "{PLUGIN_VERSION}"
content_version: "{CONTENT_VERSION}"
generated_by: "{GENERATED_BY}"
last_updated: "{LAST_UPDATED}"
---

# Domain-Expert Agent Prompt Contract (superreview Phase 2 — {PROJECT_NAME})

Single home of expert selection (roster command, recon exclusion), the domain-owner brief, the focus dimensions,
the severity guide and the test-bloat block; `SKILL.md` points here.

Each changed-file group is routed to the domain expert selected at runtime from the live roster
(`.claude/agents/**/*.md`); the group->agent map in `SKILL.md` is the expected result at generation time, not a frozen
contract. A worker returns findings to the coordinator and neither re-delegates nor edits files. Sizing lives in
`SKILL.md` Delegation.

---

## Dynamic expert selection (run BEFORE building any prompt)

Derive the live mapping every run, so that a newly added agent is discovered instead of replaced by generic review.

```bash
# Live roster: name + description of every project agent
find -H .claude/agents -name '*.md' 2>/dev/null | sort | while IFS= read -r f; do
  printf '%s :: %s :: %s\n' "$f" \
    "$(grep -m1 '^name:' "$f" | sed 's/^name:[[:space:]]*//')" \
    "$(grep -m1 '^description:' "$f" | sed 's/^description:[[:space:]]*//' | cut -c1-220)"
done
```

Selection procedure per changed-file group:

1. Group the changed files by owning path (the group map in `SKILL.md` is the starting point). Git-IGNORED paths
   are outside the review corpus, never reach `FILES`, and never form a group — they stay the AUTHORITY you cite.
2. For each group, pick the agent whose `description` claims that path/responsibility MOST specifically — honour
   any explicit hand-off ("X, not Y") the descriptions declare.
3. **Exclude READ-ONLY external-system recon agents** — agents that inspect a live external system (cloud console,
   SaaS API, ticket tracker, DB console, deploy target) rather than source files. Never route source-file review to
   them, and never pick one just because it sorts first alphabetically.
4. No confident match, or the mapped agent is unavailable -> built-in `Explore` (read-only), the only allowed
   fallback. Mark that group **DEGRADED** in the report: the project lacks a domain expert for that surface.
5. Record the derived map in the report's `Agents run` line so the routing is auditable.

> **`intent-guard` is outside this procedure.** It is not a domain expert, owns no file group, and is never the
> answer to steps 2-4 — do not pick it for a group, count it as an owner, or mark a group covered because it
> exists. Exclude it from the roster output before you match anything.

> Route every file to exactly one exclusive group. Tie-breaks: `tests` wins over any path group; a row naming an
> explicit file wins over a row with a glob. A cross-cutting arbiter is an overlay (an extra pass), not a group —
> it never takes files away from their owner.

```
Agent(subagent_type="{AGENT}", prompt="
## superreview — {GROUP} pass ({PROJECT_NAME})

GOAL: one deep review of the {MODE} change set in {PROJECT_NAME}, split by file group so each domain owner judges
only the code it owns. The point is a single merged, validated report a human acts on — not a per-file opinion.
ROLE: you own the {GROUP} group. Report standards, architecture and correctness issues in it. The review is
read-only and every other group has its own owner: edit no file, review no file outside your list, cite project
rules by id instead of restating them, and report issues only (no positives).
SCOPE: in — the files below; read the actual code at every line you cite, plus `.claude/rules/*` +
`.claude/convention/*` for your area and the stack guidelines you were passed. Out — every other file group,
applying fixes, style-only churn, low/medium security.

**Files:** {FILE_LIST}
**Focus:** {FOCUS}
**Stack guide (read it yourself):** .claude/skills/superreview/references/{STACK_REF}
Mechanical gates run in parallel with you: never run a build, lint or test, and leave tool-reportable errors
(compile, lint, type, failing test) to them — the coordinator merges their rows.

CONTEXT: Phase 0 resolved the mode + scope and announced the file list; Phase 1 grouped it. Sibling domain owners,
one scope pass and up to two general agents run in parallel — do not widen your group to cover them; scope
discipline (creep, delivery, closeout) belongs to the scope pass. Nothing you report is final: Phase 3
reverse-validates every finding and rejects anything already fixed, misread, or vague.
CONSUMER: the coordinator de-duplicates your findings with the siblings' (same file +/-5 lines + same category =
one row) and sends them to the validator. A finding without exact file + lineStart/lineEnd cannot be validated and
is dropped; the JSON below is the merge contract — emit that object and nothing else.
DONE: JSON only, in the schema below; issues only; every finding with exact lines and an actionable suggestion.

**SEARCH-FIRST (reuse-first):** before flagging a 'duplicate' or 'reuse' miss, grep the repo
(Bash grep/find over the shared/util/common/domain/adapters dirs) and verify imports. An unverified reuse claim is
rejected in Phase 3, so no verification -> no finding.
NOTE: git-ignored = outside the review corpus. Where the instruction tree (`.claude/**`, `CLAUDE.md`) is ignored,
you may read it as authority (cite a rule id) but never raise a finding on it. Untracked-but-not-ignored files are
in scope — `git ls-files` alone misses them, so add `git ls-files --others --exclude-standard` to any reuse sweep.

### Focus — spend effort in the order above (**Focus:**), on these dimensions
  - Functional correctness — logic, edge cases, race conditions.
  - Clean architecture / boundary compliance — module/service boundaries, seams, layering, idempotency.
  - Reuse of existing code — stdlib/native, existing project modules, already-imported libs; flag duplication and
    missed reuse (cite the project reuse-first rule).
  - Library version pins — exact X.Y.Z, no floating/stale (cite the project pins rule).
  - Business-requirements compliance.
  Security: report only CRITICAL (P0) — logged secret, missing auth on a public path, injection; spend no effort on
  low/medium security.
  Scale calibration: judge harm against this project's real scale. Harm reachable only under concurrency/load the
  system does not have -> P3 or omit; a race claim states its traffic assumption.

### OVER-COMPLEXITY / over-engineering — report it as findings (category \"over-complexity\")
Flag code more complex than the requirement needs: speculative abstractions, needless params/config/methods
'just in case', premature generalization, indirection KISS/YAGNI would remove, duplicated logic that should be
collapsed. Cite the project rule (do not restate it). Suggest the simpler shape (delete the layer, inline the
one-caller, collapse the dup, reuse existing code).

### Apply the canonical project rules — read them, do not assume; cite the rule # you enforce
Read the files relevant to your area (the rule-pointer table in SKILL.md: `.claude/rules/*` + `.claude/convention/*`)
and put the exact rule number in each finding's \"rule\" field (avoid#N, architecture#N, testing#N, …).

**Output JSON ONLY:**
{
  \"findings\": [{
    \"file\": \"path/to/file{SOURCE_GLOB}\",
    \"lineStart\": 42,
    \"lineEnd\": 45,
    \"category\": \"boundary|architecture|reuse|over-complexity|security|logic|persistence|test-quality|pins|style\",
    \"severity\": \"blocker|critical|major|minor\",
    \"rule\": \"avoid#N|best-practices#N|architecture#N|... (project rule namespace, or null)\",
    \"title\": \"Short summary (<=80 chars)\",
    \"description\": \"What is wrong + which invariant/rule it breaks\",
    \"suggestion\": \"Concrete fix / where code belongs / what to reuse\",
    \"existing\": \"path/to/similar|null (for reuse/duplicate findings)\",
    \"reuse\": \"REUSE|EXTEND|CONSIDER|KEEP_NEW|null\",
    \"confidence\": 0.85
  }]
}
`category: \"intent\"` / `rule: \"intent#*\"` belong to intent-guard and `scope-creep` / `scope#*` to the scope
pass: never emit them.

**Severity guide** (the validator maps severity to P0-P3 via `references/validator.md`):
- blocker: prod outage / security breach / data loss / boundary violation in a critical path.
- critical: significant bug, perf degradation, boundary violation.
- major: important maintainability/correctness issue, missed reuse, floating version pin on a NEW/CHANGED dep.
- minor: style, naming, comment quality, minor improvement.
")
```

## test agent — also audit for TEST BLOAT / over-testing (tests group only)

When the `tests` group is non-empty, the test agent's prompt adds this block (cite the project `testing` rule, do
not restate it). Use category `test-quality`; severity per impact.

```
### Test bloat / over-proliferation audit (cite the project testing rule)
LLMs over-write tests — hunt for and report:
- Too many / redundant tests that should be deleted: duplicate coverage, trivial getters, internal-mock-only
  'did we call X once' tests.
- Tests to collapse/merge, or to parametrize via helper functions passing args (per the project test convention).
- Over-granular micro-tests violating 'FEW targeted scenario tests over BIG user journeys'.
Never trade quality for fewer tests: every remaining/merged test stays isolated, fast and real (fakes-over-mocks,
testcontainers/real deps where needed), so do not recommend a merge that would make a test slow or non-isolated.
A test that is already slow or non-isolated (shared mutable state, order-dependence, network/real-clock) is its
own finding. Report all as category test-quality, citing the relevant project testing rule #.
```
