# Mode: INSTALL

Contents: I1 Existing Setup, I2 Analysis, I3 One Question, I4 Agents + Rules Research, I5 Optimize,
I6 Rules Merge, I7 Persist, I8 Report.

## I1: Existing Setup (detect, no question yet)

List `.claude/agents/e2e-*.md` (Phase 0 `E2E_AGENTS`), `.claude/e2e/config.json`, `{config.rulesPath}`,
`.claude/e2e/analysis.md`, `.claude/rules/e2e-conventions.md`. Any hit = existing setup: I3 asks how to
treat it. Never overwrite an existing `e2e-*.md` or rules file without that answer, whatever the count.
Record `AGENTS_DIR` from Phase 0: `no` means this run creates `.claude/agents/`, so I8 tells the user to
restart.

## I2: Project Analysis

Spawn the Explore agents below in ONE message, one focus row each; never hand one agent the whole
analysis. Every row also runs on an existing setup: I4 and I7 need its output.

| # | Focus |
|---|-------|
| 1 | Code structure: modules, packages, domains, architectural layers |
| 2 | Tech stack: build files, frameworks, languages; E2E deps (Playwright, Selenium, RestAssured, ...) |
| 3 | Existing tests: dirs, framework, patterns, base classes/fixtures, the exact compile and run commands |
| 4 | API/UI surface: REST controllers, GraphQL, UI routes, existing page objects/locators |
| 5 | CI/CD: pipelines, test stages, environments (optional) |

Consolidate into `{ANALYSIS}` with `{STACK}`, `{FRAMEWORK}`, `{TEST_DIR}`, `{COMPILE_CMD}`, `{RUN_CMD}`.

## I3: One Question

Print the analysis summary and the roster table, then ONE `AskUserQuestion` (max 4 questions; skip any
whose answer is already known):

| Agent | Model | Tools | Mission |
|-------|-------|-------|---------|
| e2e-architect | opus | Read,Write,Glob,Grep,Bash,WebSearch,WebFetch | Defines E2E patterns, shared layers, rules |
| e2e-scenario-analyst | opus | Read,Write,Glob,Grep,Bash | Writes BDD scenarios from system analysis (Bash: put.sh into `.claude/e2e/`) |
| e2e-automation-tester | opus | Read,Write,Edit,Glob,Grep,Bash | Writes and fixes autotests from approved scenarios |
| e2e-manual-tester | sonnet | Read,Write,Glob,Grep,Bash,WebFetch | Runs new tests, triages failures by hand via UI/API |
| e2e-reviewer | opus | Read,Glob,Grep (disallowed: Write, Edit, Bash) | Reviews quality, rule compliance, coverage (READ-ONLY) |

1. Roster: "Approve" / "Modify agents" (follow-up question for the change) / "Cancel" (STOP, nothing written).
2. Existing setup (I1 hit only): "Upgrade in place" (default: edit existing agents keeping the user's
   Domain Instructions/Colleagues edits, create missing ones, merge rules) / "Reconfigure from
   scratch" (overwrite agents and rules) / "Keep agents, refresh rules only".
3. Framework / test dir (only when I2 found none or several): options from I2 + "Other".
4. Extras (multiSelect): "Optimize agent prompts with `brewtools:text-optimize`" (only when that skill
   is available) / "Export key rules to `.claude/rules/e2e-conventions.md`".

## I4: Agents + Rules Research (ONE message)

Spawn together: one `brewcode:agent-creator` per agent to write (all 5; on "Upgrade in place" each
existing file is edited, not replaced; none on "Keep agents") and the rules researcher. The researcher
runs as `general-purpose` because the agents written now may not be loadable yet (SKILL Agent not loaded).

```
Agent(subagent_type="brewcode:agent-creator", prompt="
GOAL: this project is standing up an E2E practice; the approved roster is its permanent crew and
      you write ONE member of it so later e2e modes can spawn it by name.
ROLE: you own `.claude/agents/{AGENT_NAME}.md` only. Do NOT create or edit the other agents, do NOT
      touch project code, tests, or `.claude/e2e/`.
WRITE: never Write or Edit under `.claude/` (denied there): put the whole file with one Bash call
      `bash ${CLAUDE_SKILL_DIR}/scripts/put.sh '.claude/agents/{AGENT_NAME}.md' <<'EOF'` ... `EOF` from the
      project root (upgrade: Read it, put it back whole). A `put:` error or denial -> stop, return it.
SCOPE: {CREATE: write the file | UPGRADE: the file exists -- edit it in place: bring template sections
       up to date, keep the user's Domain Instructions and Colleagues edits and the Immutable Traits}
       from the template `${CLAUDE_SKILL_DIR}/references/agent-template.md`. Model and tools are fixed
       by the roster row: {MODEL} / {TOOLS}{DISALLOWED_TOOLS}. Out of bounds: everything else.
CONTEXT: I2 analysed the project and I3 got the roster approved -- do not re-analyse or renegotiate.
      Project analysis: {ANALYSIS}. Colleague table: {ROSTER}. The other agents are being written in
      parallel right now -- reference them by name, never define them. Metadata keys: version
      "{PLUGIN_VERSION}", content_version "{CONTENT_VERSION}", last_updated "{LAST_UPDATED}".
CONSUMER: `/brewcode:e2e create|update|review|rules` spawn this agent by name (or inline its body
      when it is not loaded yet); the file may go through brewtools:text-optimize next. So frontmatter
      must parse and `description` must be <= 100 chars (optimal ~80), single line, role + 2-3
      triggers, no `<example>` blocks.
DONE: file written and parses; report as: path | created/upgraded | model | tools | description line.
")
```

```
Agent(subagent_type="general-purpose", prompt="
GOAL: the e2e-* agents will write every test in this repo against one rules file; you produce its
      project-specific half.
ROLE: act as this project's E2E architect for rules research. Read-only -- do NOT edit agents,
      tests, rules or config.
SCOPE: this repo's patterns (paths in the analysis) + 2-3 WebSearch queries on best practices for
       {STACK}/{FRAMEWORK} E2E. Out of bounds: writing any file.
CONTEXT: I2 already analysed the project -- reuse {ANALYSIS}, do not re-scan. Base rules
      `${CLAUDE_SKILL_DIR}/references/e2e-rules.md` already cover S/D/I/A/R/P -- add only what they
      miss for {STACK}. {EXISTING_RULES: path of the live rules file on an existing setup, or none}:
      keep its [WEB]/[PROJECT] rules unless one is now wrong. Agent-creators run in parallel.
CONSUMER: I6 merges your output into the base rules and a reviewer validates the merge; the merged
      file is loaded by every e2e agent on every run -- so each rule is one checkable sentence.
DONE: table of rule | category | tag [WEB]/[PROJECT] | rationale | evidence (repo path or URL).
")
```

## I5: Optimize (I3 extras chose it)

Medium-optimize the agent files I4 wrote, only when `brewtools:text-optimize` is available: invoke it
through `Skill` with `args` = those paths, `medium --allow-dirty` (just written; the I3 answer
authorizes it) and "preserve every frontmatter key, the roster model/tools, every heading, name, number,
negation and scope". It owns snapshot, `RUN_DIR`, one optimizer per file and its verify gate. Then
re-check each file: frontmatter parses, roster model/tools, the `description` limits above.
Delegates never spawn optimizers.
> Skill unavailable -> skip and report the skip, not a blocker. A refused optimization continues only
> after its safe recovery restored the agents and the same checks pass; report the refusal separately.

## I6: Rules Merge + Validation

Merge: base rules + accepted research rows + (existing setup, not "Reconfigure") the live file's own
`[WEB]`/`[PROJECT]` rules. Then validate:

```
Agent(subagent_type="general-purpose", prompt="
GOAL: this rules file is about to become the standing law for every E2E agent in the repo; you are
      the last gate before it is persisted.
ROLE: act as the E2E reviewer. Read-only -- do NOT use Write, Edit or Bash; do NOT edit rules,
      agents, or code.
SCOPE: the merged rule set below only. Out of bounds: tests and agents.
CONTEXT: base rules plus [WEB]/[PROJECT] additions were merged; base rules stay unless explicitly
      superseded, so flag conflicts rather than dropping a side. Stack {STACK}, framework {FRAMEWORK}.
CONSUMER: I7 writes the accepted result to config.rulesPath -- so tie every verdict to one rule id.
DONE: contradictions, duplicates and unactionable rules as: rule id | issue | verdict
      (keep/fix/drop) | one-line reason; or "no issues".
")
```

Apply keep/fix/drop verdicts; a contested base rule stays and goes to I8 as a note.

## I7: Persist

Project-local by design: generated agents are not plugin-owned, so no plugin path resolves inside
them, and an absolute plugin-cache path breaks at the next update. Repo-relative files survive
updates, clone and CI. Every file below is written with
`bash ${CLAUDE_SKILL_DIR}/scripts/put.sh '<rel path>' <<'EOF'` (SKILL Phase 3), never Write/Edit.

1. `.claude/e2e/e2e-rules.md` = the merged rules, standard frontmatter above `# E2E Testing Rules`:

```yaml
---
doc_type: llm
version: "{PLUGIN_VERSION}"
content_version: "{CONTENT_VERSION}"
generated_by: "brewcode:e2e"
last_updated: "{LAST_UPDATED}"
---
```

2. `.claude/e2e/analysis.md` = `{ANALYSIS}` (same frontmatter): `create`/`update` reuse it instead of
   re-scanning the whole repo.
3. `.claude/e2e/config.json`:

```json
{
  "stack": "{STACK}",
  "testFramework": "{FRAMEWORK}",
  "testSourceDir": "{TEST_DIR}",
  "scenarioDir": ".claude/e2e/scenarios",
  "compileCommand": "{COMPILE_CMD}",
  "runCommand": "{RUN_CMD with a {files} slot}",
  "agents": ["e2e-architect", "e2e-scenario-analyst", "e2e-automation-tester", "e2e-manual-tester", "e2e-reviewer"],
  "rulesPath": ".claude/e2e/e2e-rules.md",
  "version": "{PLUGIN_VERSION}",
  "content_version": "{CONTENT_VERSION}",
  "generated_by": "brewcode:e2e",
  "last_updated": "{LAST_UPDATED}"
}
```

Migrating an older config: drop `lastSetup`, keep its paths. Version semantics: `mode-status.md` T3.

4. I3 extras chose the export -> `.claude/rules/e2e-conventions.md` (~20-30 key rules). Claude Code
   auto-loads it, so it carries `paths:` plus the same five keys (rules files take no `description:`):

```yaml
---
paths:
  - "{config.testSourceDir}/**"
doc_type: llm
version: "{PLUGIN_VERSION}"
content_version: "{CONTENT_VERSION}"
generated_by: "brewcode:e2e"
last_updated: "{LAST_UPDATED}"
---
```

```bash
test -s .claude/e2e/e2e-rules.md && test -s .claude/e2e/config.json && echo "OK" || echo "FAILED"
```
> **STOP if FAILED** — every agent halts on a missing rules file by its own Rules Loading Protocol.

## I8: Report (Output Format)

Results: agents (created/upgraded/kept, list), optimize pass (done/skipped/refused), rules (count,
added `[WEB]`/`[PROJECT]`, contested notes), config + analysis paths. `AGENTS_DIR` was `no` -> first
Next Step: "Restart the session (or `claude --resume`) so Claude Code loads the new agents; until then
the skill inlines them via `general-purpose`." Then `/brewcode:e2e create "your first flow"`.
