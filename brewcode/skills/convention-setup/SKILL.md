---
name: convention-setup
description: "Installs project conventions and reversible loading guidance; extracts representative implementations, patterns, architecture, and accepted rules. Triggers: convention setup, extract conventions, etalon classes."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge|full|conventions|rules|paths <p1,p2>] [--optimize] [--reextract]"
allowed-tools: [Read, Write, Edit, Glob, Grep, Bash, Agent, AskUserQuestion, Skill]
model: opus
license: MIT
---

<!-- brewcode-meta: version=6.15.0 content_version=6.5.0 generated_by=brewcode:convention-setup -->

<instructions>

## Prompt contract

`$ARGUMENTS` is one free-form RU/EN prompt; mode tokens and flags may sit anywhere in it.

1. Mode: an explicit mode token wins outright; else the most distinct whole-word keyword hits
   (table below). Tie with a destructive mode -> `AskUserQuestion`; with `status` -> `status`; of two
   mutating modes -> the keyword that comes first. No hit or empty -> `install`. Flags, never modes:
   `--optimize` (or "optimize"/"оптимизируй": run P5), `--reextract` (or "re-extract"/"переизвлеки":
   `upgrade` re-analyses changed layers even when a restamp would do).
2. Scope: prose that is not a mode/id/path is still input: take the id, path or target from it.
3. Ask: at most ONE `AskUserQuestion` (max 4 questions) to resolve mode and scope, before any work, only when the answer
   changes what gets written. A read-only run asks nothing.

Print once, before the first action (labels literal, values in the conversation language):

```
PLAN — brewcode:convention-setup
INPUT:  <arguments verbatim, or "(empty)">
MODE:   <resolved> — <explicit | matched keyword: X | default>
SCOPE:  <resolved paths / target / level / flags>
DO:     <2-5 imperative bullets>
RESULT: <what the user ends up holding>
```

## Mode Detection

| Mode | Invocation | Phases | Prerequisites | EN keywords | RU keywords | Mutates? |
|------|-----------|--------|---------------|--------------|--------------|----------|
| `status` | `/brewcode:convention-setup status` | Lifecycle | None | `status`, `installed`, `check` | `статус`, `установлено`, `проверь` | no |
| `install` (default) | `/brewcode:convention-setup install` | P0-P8, activate loading | None | `install`, `setup` | `установи`, `настрой` | yes |
| `upgrade` | `/brewcode:convention-setup upgrade` | Restamp, else incremental P0-P8, preserve disabled state | Existing docs | `upgrade`, `refresh` | `обнови`, `освежи` | yes |
| `enable` | `/brewcode:convention-setup enable` | Lifecycle | Loading rule exists | `enable`, `activate` | `включи`, `активируй` | yes |
| `disable` | `/brewcode:convention-setup disable` | Lifecycle | Loading rule exists | `disable`, `deactivate` | `выключи`, `отключи` | yes |
| `uninstall` | `/brewcode:convention-setup uninstall` | Lifecycle | None | `uninstall` | `удали установку` | yes |
| `purge` | `/brewcode:convention-setup purge` | Lifecycle | None | `purge`, `erase` | `очисти полностью`, `сотри` | yes, destructive |
| `full` | `/brewcode:convention-setup full` | alias of `install` | None | `full`, `all`, `everything`, `complete` | `полностью`, `всё`, `весь` | yes |
| `conventions` | `/brewcode:convention-setup conventions` | P0-P6, P8 | None | `conventions`, `patterns`, `etalons`, `extract` | `конвенции`, `паттерны`, `эталоны`, `извлеки` | yes |
| `rules` | `/brewcode:convention-setup rules` | P0 (validate + stack), P7, P7.5, P8 | Valid generated docs | `rules`, `extract rules` | `правила`, `извлеки правила` | yes |
| `paths` | `/brewcode:convention-setup paths src/a,src/b` | P0-P8 scoped | None | `paths`, `scope`, `subset` | `пути`, `путям`, `часть проекта` | yes |

`paths` also takes its comma-separated path list from prose naming files or dirs.

## Lifecycle — status first

After the PLAN, run `bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" status` in the project root;
on any script failure report the ownership/collision error and change no file. `status`: report the
JSON, stop. `docs` counts every `.claude/convention/*.md`; `"hand_written":true` (no loading rule, no
document with the owner stamp) is `missing (hand-written docs present)`: nothing to `upgrade`, and an
`install` would write the three generated names over same-named files, so ask before running it. `enable`, `disable`, `uninstall`, `purge`: run the script with that exact mode, report its
result, stop; no analysis or regeneration.

- `disable` parks only the generated loading rule as `.claude/rules/convention.md.disabled`; `enable`
  restores its byte-identical body. `uninstall` removes only the loading rule; `purge` also deletes the
  three owned generated documents after confirming their paths once, unless the user explicitly asked
  for that deletion. Both keep accepted rules, other files and CLAUDE.md: accepted coding rules and manual
  CLAUDE.md references are user-owned and stay active; say so when disabling or removing.
- `conventions` also validates and activates loading (P8), other rules untouched; `paths` keeps the
  other layers. Never overwrite unrelated documents. At P8 validate all three docs, then the
  script's `install` (or `upgrade`) creates `.claude/rules/convention.md` (lazy-loading guidance) or
  refreshes only its metadata; a parked rule stays parked.
- The loading rule is the discovery mechanism: add the optional P7.5 CLAUDE.md references only on the
  user's explicit request.

### Upgrade: restamp first

`content_version` moves only when emitted output (doc templates, loading-rule body) changes, so most
upgrades are stamp-only. `since` reads the docs' oldest `last_updated` first, because restamp moves
it to today. **EXECUTE** using Bash tool:
```bash
bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" since; bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" restamp; echo "rc=$?"
```
- `rc=0`: every stamp refreshed in seconds; without `--reextract`, report and stop (no P0-P8).
- `rc=3`: content upgrade (the installed docs predate the current templates); `rc=0` + `--reextract`:
  code refresh. Both run P0-P8 incrementally: P0.2 with `--since <SINCE date printed above>`, P2 only
  for agents with changed files, P4 writers edit the current docs in place (rc 3: all three docs;
  `--reextract`: only docs fed by a re-run agent). Keep local wording, cite proposed changes.
- `rc=1`: docs invalid or rule missing -> report; the user runs `install`.

> **Scope (normative):** `upgrade` edits only this setup's owned paths: `.claude/convention/`, `.claude/rules/` (the loading rule and P7-accepted rules), `.claude/reports/`, and `CLAUDE.md` only after an explicit P7.5 request. Any other change (application source, tests, docs, CI, mirrors, other setups' files) is a defect to report, never to apply: name the path and the finding, edit nothing there, and pass no such edit to a subagent.

For an incremental `upgrade` (restamp rc 3 or `--reextract`), snapshot before P0 writes anything and gate after P8 (git repos; elsewhere `SCOPE n/a` and the rule is checked by hand). Add `CLAUDE.md` to the check only when P7.5 ran on request, and `.gitignore` plus `.text-optimize/` only when P5 ran (text-optimize keeps its run dir there and ignores it). **EXECUTE** using Bash tool, before P0:
```bash
bash "${CLAUDE_SKILL_DIR}/../teams-setup/scripts/scope-guard.sh" snapshot "${CLAUDE_PROJECT_DIR}" convention-upgrade && echo "OK" || echo "FAILED"
```
**EXECUTE** using Bash tool, after P8 (the run's last gate):
```bash
bash "${CLAUDE_SKILL_DIR}/../teams-setup/scripts/scope-guard.sh" check "${CLAUDE_PROJECT_DIR}" convention-upgrade .claude/convention/ .claude/rules/ .claude/reports/ && echo "✅ scope" || echo "❌ FAILED scope"
```
> **STOP if ❌**: every `OUTSIDE <path>` line is a defect of this run, reported by path, never kept or committed.

## P0: Setup + One Scan

### `rules` mode only

Validate, then read the stack for the rule-file prefix; no setup, no scan. **EXECUTE** using Bash tool:
```bash
bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" validate && echo "---VALID---" || echo "---INVALID---"
bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" detect-stack && echo "---DETECT-OK---" || echo "---DETECT-FAILED---"
```
> `INVALID` (a doc missing or without the standard frontmatter) -> exit: "Run
> `/brewcode:convention-setup conventions` first." Then go to P7.

### Step 0.1: Setup Convention Directory

**EXECUTE** using Bash tool:
```bash
bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" setup && echo "---SETUP-OK---" || echo "---SETUP-FAILED---"
```

> **STOP if FAILED** -- cannot proceed without output directory.

Output: JSON `{"path":".claude/convention/","version":"...","content_version":"...","generated_by":"brewcode:convention-setup","last_updated":"YYYY-MM-DD"}`.
Store `version` / `content_version` / `generated_by` / `last_updated`: the only source for the
frontmatter P4 stamps into the three docs (template in the P4 prompt); never hardcode the version
(plugin manifest) or the date (`date +%F`), never respell the date. A `{PLUGIN_VERSION}`,
`{CONTENT_VERSION}` or `{LAST_UPDATED}` token left literal reads `partial` in `setup-status`.
`doc_type` unquoted, the other four quoted. Re-running refreshes all three values in existing docs.

### Step 0.2: Stack + Layer Manifest (one pass)

Append `--paths p1,p2` in `paths` mode and `--since YYYY-MM-DD` on an incremental `upgrade`.
**EXECUTE** using Bash tool:
```bash
bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" layers && echo "---LAYERS-OK---" || echo "---LAYERS-FAILED---"
```

Output: JSON `{"stacks":[...],"total_files":N,"manifest":"<abs dir>","agents":[{"agent":4,"layers":["L6"],"files":N,"changed":N,"list":"<abs file>"}],"skipped":[{"agent":5,"layers":[...],"reason":"no-files|unchanged"}]}`.
Every layer stays for every stack: file matches decide. The script drops layers with no matching
file and writes each agent's file list (at most 60 paths, spread over top-level dirs; `files` is the
full count). `agents` is the P2 spawn list:
`N` = its length. Empty `agents` on `install`/`conventions`/`paths` -> exit "No source files found
for {STACKS}"; on an incremental `upgrade` -> skip P2.

## P2: Parallel Layer Analysis (N agents, one message)

### Delegation (every Agent spawn: P2, P4, P5, P7)

One agent owns one layer analysis or one document (about 5 files, 10 steps); split anything bigger
and spawn the parts in one message.
Every spawn brief carries six labeled fields, since a subagent starts with an empty context: GOAL (task + why), ROLE (owns, must not touch), SCOPE (paths/commands in and out), CONTEXT (done, by whom, in parallel), CONSUMER (who uses the result + its shape), DONE (acceptance + return: verdict first, evidence, bounded; long output to a file, path returned).
A bare one-line task is never enough. The per-agent template below is the canonical shape. Every
`general-purpose` brief ends with the line `agent-router: skip`.

### Dynamic Agent Resolution

If `.claude/teams/` exists, prefer the architecture/testing domain agents of its `team.md` roster.
Priority: team agent > project agent > plugin agent > system agent. An agent that refuses (Task
Acceptance Protocol) is re-delegated to its suggested colleague, max 2 retries.

Spawn only the agents listed in P0.2 `agents`, each for its listed `layers`:

| # | Agent | Layers | Focus |
|---|-------|--------|-------|
| 1 | Explore | L1-L3 | Build config, dependency management, code generation |
| 2 | Explore | L4 | @UtilityClass, static helpers, shared converters |
| 3 | Explore | L5+L14 | REST endpoints, security, config, caching |
| 4 | Explore | L6+L9 | DI patterns, @Transactional, domain services |
| 5 | Explore | L7 | Feign clients, external API integrations |
| 6 | Explore | L8 | JOOQ DSL, raw SQL, mappers, query patterns |
| 7 | Explore | L10+L11 | Records, @Value @Builder, naming conventions |
| 8 | Explore | L12+L13 | DDL scripts, config files, templates |
| 9 | Explore | T1-T4 | Test data, base classes, helpers, ExpectedData |
| 10 | Explore | T5-T6 | BDD style, assertion patterns, @ParameterizedTest |

**Per-agent prompt template:**

```
GOAL: we are extracting this project's coding conventions into .claude/convention/ docs.
      Your layer analysis is ONE input; {N-1} sibling agents cover the other layers in parallel.
ROLE: you own the analysis of {LAYERS} only. Read-only — do NOT edit any file, do NOT
      analyse layers owned by siblings.
SCOPE: start from the files listed in {LIST_FILE} ({FILES} matched in total; the list is a
       spread sample, grep the same dirs for more). Layer definitions: the {LAYERS} rows of
       ${CLAUDE_SKILL_DIR}/references/analysis-layers.md (read only those rows).
       Out of bounds: every other layer.
CONTEXT: P0 already detected the stack and built the file list — do not re-scan the repo.
      Stack: {STACKS}. {N-1} siblings analyse the other layers in this same message.
CONSUMER: P4 writers pick 1-2 etalons per layer straight from your tables. Keep the exact column
      shape below, score every candidate, and give file paths, not prose.

DONE — report in exactly this format:

## Etalon Candidates
| Class | Path | Why Etalon | Score (1-10) |

## Naming Conventions
| Pattern | Example | Frequency |

## Directory Rules
| Rule | Path Pattern |

## Patterns (code snippets, max 3, 5-15 lines each)
### Pattern Name
` ```code```
Why: explanation

## Anti-Patterns
| Class | Problem | Fix |
```

## P4: Document Generation (3 writers, sonnet, one message)

Spawn the 3 writers in one message as soon as P2 returns: the project doc/dev agent from
`.claude/agents/`, else `general-purpose` with `model: "sonnet"`. Each writer picks its own etalons;
the doc layer sets do not overlap. No separate selection agent.

| # | Document | Target | P2 agents fed in |
|---|----------|--------|------------------|
| 1 | `.claude/convention/reference-patterns.md` | ~300 lines, main code layers (L4-L11, L14) | 2-7 |
| 2 | `.claude/convention/testing-conventions.md` | ~150 lines, test layers (T1-T6) | 9-10 |
| 3 | `.claude/convention/project-architecture.md` | ~200 lines, build layers (L1-L3, L12-L13) | 1, 8 |

Claude Code treats every `.claude/` path as sensitive: Write, Edit and shell redirects there prompt,
and are denied headless. So every write this skill or its workers make under `.claude/` (P4 docs,
P5 repairs, P6 revisions, P7 rules) is one Bash call of the shape
`bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" put '<rel path>' <<'EOF'` + whole file + `EOF`,
run from the project root; it accepts only `.claude/convention/*.md`, `.claude/rules/*.md` and
`.claude/reports/*`.

**Per-agent prompt:**
```
GOAL: write {DOCUMENT_NAME}, one of three convention docs every later session reads before coding.
ROLE: own only .claude/convention/{filename}.md. Do not touch any other file.
WRITE: one Bash call `bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" put '.claude/convention/{filename}.md'`
       fed the whole doc by a quoted heredoc (<<'EOF'), from the project root; never Write or Edit
       (.claude/ is a sensitive path). A `put:` error or a denial -> stop and return it.
SCOPE: template = section "{TEMPLATE_SECTION}" of ${CLAUDE_SKILL_DIR}/references/conventions-guide.md
       (also apply its "1. General Rules" and "5. Quality Checklist"). Stack: {STACKS}.
CONTEXT: layer analyses from the P2 agents of this doc: {RELEVANT_P2_OUTPUTS}
       Layers with no analysis: {MISSING_LAYERS} -> one line "Not detected in this project", no invention.
       Upgrade only: current doc = .claude/convention/{filename}.md. Read it, then put it back whole
       with only the needed changes: keep local wording and every section whose layers were not re-analysed;
       change only what the new analyses or the template require, and list each change in your return.
ETALONS: per layer pick 1-2 by highest score, most complete pattern coverage, best naming
       adherence, fewest anti-patterns. A class is etalon for one layer only (the most relevant).
Frontmatter (FIRST lines of the file, before the H1) — substitute the three tokens with the values
copied verbatim from P0.1's setup JSON (`{PLUGIN_VERSION}` = its `version`, `{CONTENT_VERSION}` = its `content_version`, `{LAST_UPDATED}` = its
`last_updated`), never hardcode and never re-derive them; no token may survive into the file:
---
doc_type: llm
version: "{PLUGIN_VERSION}"
content_version: "{CONTENT_VERSION}"
generated_by: "brewcode:convention-setup"
last_updated: "{LAST_UPDATED}"
---
Structure: organized by layer -- each with Etalon Classes table, Patterns (5-15 lines each, max 3/layer), Anti-Patterns table, Quick Reference table at end.
Target: ~{LINE_COUNT} lines.
CONSUMER: main presents the doc at P6. DONE: file written, line count, top 5 etalons, changes (upgrade).
agent-router: skip
```

## P5: Text Optimization (only with `--optimize`)

Off by default: P4 writers already follow the compact rules of `conventions-guide.md` §1. Runs only
when the prompt carries `--optimize` and the `brewtools:text-optimize` skill is available in this
session; otherwise skip it (no brewtools: report the skip, `references/text-optimize-fallback.md`).
Never runs on rule files and never re-runs after P6 revisions.

Targets: the three `.claude/convention/*.md` docs, medium mode, 100% meaning preservation. P4 just
wrote them, so `--allow-dirty` in `args` is this installer's authorization for exactly them:

```
Skill(skill="brewtools:text-optimize", args=".claude/convention/reference-patterns.md .claude/convention/testing-conventions.md .claude/convention/project-architecture.md medium --allow-dirty")
```

That one skill call does the whole run: snapshot (exit 0 + `RUN_DIR`), drafts, its verify gate and
an all-or-nothing commit; a refused doc keeps its bytes. Take `RUN_DIR` from its report. Then spawn
ONE fresh read-only verifier for all three docs (RUN_DIR and REL are placeholders: substitute
concrete values first):

```
Agent(subagent_type="general-purpose", model="sonnet", description="Verify convention meaning", prompt="
GOAL: independently accept or reject the convention rewrite of three docs; you did not write it.
ROLE: read-only verifier; never edit, repair, optimize, or delegate.
SCOPE: per doc ORIGINAL=RUN_DIR/orig/REL vs CURRENT=REL, both read from disk.
CONTEXT: medium requires 100% meaning preservation, including every number, name, path, version,
  example, prohibition, scope qualifier, and metadata field. Do not read the writer's report.
CONSUMER: main patches only owned loss or refuses optimization before P6.
DONE: per doc: lost/distorted facts with line refs, verdict PASS|FAIL. No invented equivalence percentage.
agent-router: skip")
```

Repair only confirmed owned loss; checkpoint is only for such outside repairs (`bash TEXT_GUARD
checkpoint --run-dir 'RUN_DIR' 'FILE'` after each, `TEXT_GUARD` = `scripts/text-guard.sh` in that
skill's base directory). Otherwise keep the current bytes and refuse acceptance; never roll back.

## P6: User Review

Present summary:

```markdown
## Convention Documents Generated

| Document | Lines | Key Etalons (top 5) |
|----------|-------|---------------------|
| reference-patterns.md | {N} | {class1}, {class2}, ... |
| testing-conventions.md | {N} | {class1}, {class2}, ... |
| project-architecture.md | {N} | {file1}, {file2}, ... |
```

AskUserQuestion options:
- **A:** Approve -- continue (P7, or P8 in `conventions` mode)
- **B:** Revise -- provide feedback (max 2 iterations; main or the doc's writer edits, no P5 re-run)

## P7: Rules Organization

Skipped in `conventions` mode (leaves `.claude/rules/` untouched): go to P8. Otherwise follow
`references/rules-guide.md` §1-§4: main extracts rule candidates (§1), drops same-run duplicates
only (§2), batches 5-7 rules per `AskUserQuestion` (§3), then spawns one organizer worker per
prefix pair (§4), all in one message, with `WORKER_FILE` = `${CLAUDE_SKILL_DIR}/agents/bc-rules-organizer.md`
and `PLUGIN_ROOT` = `${CLAUDE_PLUGIN_ROOT}/` minus the trailing slash. The worker owns scaffolding
and dedup; no text-optimize pass runs on its output.

## P7.5: Update Project CLAUDE.md

Skip unless the user explicitly requested CLAUDE.md references; then follow `references/rules-guide.md`
§5 (one confirmation question; Edit, preserving all existing content).

## P8: Output Summary

Run `bash "${CLAUDE_SKILL_DIR}/scripts/convention.sh" validate`, then the script's `install` (or
`upgrade`) mode; finish the loading-rule lifecycle before reporting success.

```markdown
## Convention Analysis Complete

| Document | Path | Lines | Key Etalons |
|----------|------|-------|-------------|
| reference-patterns.md | `.claude/convention/reference-patterns.md` | {N} | {list} |
| testing-conventions.md | `.claude/convention/testing-conventions.md` | {N} | {list} |
| project-architecture.md | `.claude/convention/project-architecture.md` | {N} | {list} |

| When writing... | Copy from... |
|-----------------|-------------|
| {condensed top etalons} | {class} |

| Metric | Value |
|--------|-------|
| Layer agents run / skipped | {A} / {S} |
| Rules extracted | {X} |
| Rules applied | {Y} |
| Duplicates skipped | {Z} |

Next Steps: Review `.claude/convention/` | `/brewcode:convention-setup rules` to re-extract later | `/brewcode:convention-setup paths src/new-module` for new modules
```

## Error Handling

Agent timeout -> log a warning, continue with available results. Doc generation fails -> retry
once, then present partial results.

</instructions>
