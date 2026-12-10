# 10 -- upgrade mode: retrofit missing task-board control layers

Placeholders used: `{{DOMAIN_AGENTS}}`, `{{ARCHITECT_AGENT}}`, `{{DOMAINS}}`, `{{FIRST_DOMAIN}}`, `{{LANG}}`, `{{EXCLUSIONS}}`, `{{TODAY}}`, `{{REPO_NAME}}`, `{{CLOSE_MARKER}}`, `{{CLOSE_MARKER_SHORT}}`, `{PLUGIN_VERSION}`, `{CONTENT_VERSION}`, `{GENERATED_BY}`, `{LAST_UPDATED}`.
`SPEC_MODE` and `CMD_DECOMPOSED` are GATE variables, never tokens in an emitted body. In upgrade mode `SPEC_MODE` is FORCED `on` and `CMD_DECOMPOSED` is FORCED `false` (upgrade never runs P5.5) -- see U2.

[DICT: TT=task-tracker agent (installed), TB=task-board skill (installed), BRD=board.md, FEAT=.claude/features, FM=frontmatter, ADD=write a file that does not exist, PATCH=insert a block into an existing file, MARK=idempotency marker text]

Retrofit path for a TARGET where the board is ALREADY deployed with real tasks. Strictly ADDITIVE -- there is no deletion or revert mechanism anywhere in this file. PROPOSE-ONLY for every existing file: same shape as ref 07 -- detect, report, AskUserQuestion, apply only what was approved.

Invocation: `/brewtools:task-board-setup upgrade <path>`; SKILL.md P0 parses the verb.

> **Scope (normative):** `upgrade` edits only this setup's owned paths: `.claude/features/`, `.claude/agents/task-tracker.md`, `.claude/skills/task-board/`, `.claude/skills/task-spec/`, `.claude/rules/tasks.md`. Any other change (application source, tests, docs, CI, mirrors, other setups' files) is a defect to report, never to apply: name the path and the finding, edit nothing there, and pass no such edit to a subagent.

Snapshot the dirty-file state once, right after the deploy gate below and before any write (git repos; elsewhere it prints `SCOPE n/a` and the rule is checked by hand). **EXECUTE** using Bash tool:
```bash
TARGET="<absolute path resolved in P0>"
test -n "$TARGET" && test -d "$TARGET" || { echo "MISS TARGET unset or not a dir -- scope snapshot did NOT run"; exit 1; }
SG="<this skill's base directory, as SKILL.md was loaded from>/scripts/scope-guard.sh"
test -f "$SG" || { echo "MISS scope-guard.sh not found at $SG -- snapshot did NOT run"; exit 1; }
bash "$SG" snapshot "$TARGET" task-board-upgrade && echo "OK" || echo "FAILED"
```

---

## Inputs (contract from P0)

| Input | From | Note |
|-------|------|------|
| `TARGET` | P0 path resolution | abs path, verified dir |
| `MODE` | P0 verb parse | `upgrade`, else this file is never loaded |
| `FINDINGS` | U2 of THIS file | P1 does NOT run in upgrade mode; every value is recovered or discovered below |

P0 inverts its normal guard here: in upgrade mode a MISSING `TARGET/.claude/features/board.md` is the failure, not an existing one.

> **Every Bash block below opens with the SAME two lines**: `TARGET` set literally to the P0 path (shell state does not survive between Bash tool calls, !=rely on a variable another block assigned), then asserted, even in a read-only block: an unasserted `mkdir` on an empty `TARGET` writes `/.claude/...` outside the repo.

**EXECUTE** using Bash tool:
```bash
TARGET="<absolute path resolved in P0>"
test -n "$TARGET" && test -d "$TARGET" || { echo "MISS TARGET unset or not a dir -- deploy gate did NOT run"; exit 1; }
test -f "$TARGET/.claude/features/board.md" && echo "OK deployed" || echo "FAIL not-deployed"
```
> **STOP if FAIL** -- this is not an upgrade. Tell the user to run a fresh `/brewtools:task-board-setup install <path>` instead.

---

## U1. DETECT (read-only, NO edits)

Enumerate what is present. Report the table BEFORE touching anything.

**EXECUTE** using Bash tool (the PROBE BLOCK -- U6 re-runs this verbatim):
```bash
TARGET="<absolute path resolved in P0>"
test -n "$TARGET" && test -d "$TARGET" || { echo "MISS TARGET unset or not a dir -- probe did NOT run"; exit 1; }
T="$TARGET"; F="$T/.claude/features"
for p in .claude/skills/task-spec/SKILL.md .claude/features/PROGRESS.md \
  .claude/features/METHODOLOGY.md .claude/features/ANTI-DRIFT.md .claude/features/task-graph.md \
  .claude/features/specs/SPEC_TEMPLATE.md .claude/features/specs/DESIGN_TEMPLATE.md; do
  test -f "$T/$p" && echo "PRESENT $p" || echo "ABSENT  $p"
done
test -d "$F/specs" && echo "PRESENT dir specs" || echo "ABSENT  dir specs"

mark() { # mark <label> <file> <fixed-string> [<2nd, also required>] [<3rd, also required>]
  test -f "$2" || { echo "ABSENT  $1"; return; }
  grep -qF "$3" "$2" && { test -z "$4" || grep -qF "$4" "$2"; } \
    && { test -z "$5" || grep -qF "$5" "$2"; } \
    && echo "MARK-OK $1" || echo "PATCH   $1"
}
markh() { # markh <label> <file> <section title> [<2nd>] [<3rd>]: `## <any n>. <title>`, matched by title, never by number
  test -f "$2" || { echo "ABSENT  $1"; return; }
  grep -qE "^## ([0-9]+\. +)?$3[[:space:]]*\$" "$2" && { test -z "$4" || grep -qF "$4" "$2"; } \
    && { test -z "$5" || grep -qF "$5" "$2"; } \
    && echo "MARK-OK $1" || echo "PATCH   $1"
}
mark 1s "$T/.claude/agents/task-tracker.md"      '## Spec triage'
mark 1p "$T/.claude/agents/task-tracker.md"      '## Session progress'
if test -f "$T/.claude/agents/task-tracker.md"; then # 1d: decoded description <=100 chars (task-board's own limit)
  d="$(awk 'NR == 1 && !/^---/ { exit } NR > 1 && /^---[ \t]*$/ { exit } NR > 1 && /^description:/ { sub(/^description:[ \t]*/, ""); print; exit }' "$T/.claude/agents/task-tracker.md")"
  d="${d#\"}"; d="${d%\"}"
  if [ -n "$d" ] && [ "${#d}" -le 100 ]; then echo "MARK-OK 1d"; else echo "PATCH   1d"; fi
else echo "ABSENT  1d"; fi
markh 2s "$F/TRACKER.md"                         'Spec layer' '| in/out | status |'
mark 2p "$F/TRACKER.md"                          'PROGRESS.md'
mark 4s "$T/.claude/skills/task-board/SKILL.md"  'SPECS view'
mark 4p "$T/.claude/skills/task-board/SKILL.md"  'PROGRESS.md'
mark 5s "$T/.claude/rules/tasks.md"              '`spec:` = REQ FM'
mark 5p "$T/.claude/rules/tasks.md"              '## Session progress'
mark 6s "$F/INDEX.md"                            'specs/SPEC_TEMPLATE.md'
mark 6p "$F/INDEX.md"                            'PROGRESS.md'
mark 1m "$T/.claude/agents/task-tracker.md"      '## Methodology and anti-drift' 'task-graph.md' 'CRON: reconcile'
markh 2m "$F/TRACKER.md"                         'Domain methodology and session anti-drift' 'METHODOLOGY.md' 'ANTI-DRIFT.md'
mark 3m "$F/TASK_TEMPLATE.md"                    '## Methodology' '## Anti-drift cron'
mark 4m "$T/.claude/skills/task-board/SKILL.md"  '## Methodology and session timer' 'CronCreate' 'CronDelete'
mark 5m "$T/.claude/rules/tasks.md"              '## Methodology and anti-drift' 'task-graph.md'
mark 6m "$F/INDEX.md"                            'METHODOLOGY.md' 'ANTI-DRIFT.md' 'task-graph.md'
mark 7  "$F/board.md"                            '| owner | file | spec |'
if test -f "$F/TASK_TEMPLATE.md"; then
  if grep -qE '^spec:' "$F/TASK_TEMPLATE.md" && grep -qF '## Scope' "$F/TASK_TEMPLATE.md" \
     && grep -qF '| in/out | status |' "$F/TASK_TEMPLATE.md"; then
    echo "MARK-OK 3"; else echo "PATCH   3"; fi
else echo "ABSENT  3"; fi

elig=(); nofm=()
while IFS= read -r f; do # find, not a glob: zsh aborts on an empty dir
  [ -n "$f" ] || continue
  case "$f" in */backlog/README.md) continue ;; esac
  if [ "$(head -n 1 "$f")" = "---" ]; then elig+=("$f"); else nofm+=("$f"); fi
done <<EOF
$(for d in backlog todo progress; do find -L "$F/$d" -maxdepth 1 -type f -name '*.md' ! -name '.*' 2>/dev/null | sort; done)
EOF
s=0
for f in "${elig[@]:-}"; do test -n "$f" || continue; if grep -qE '^spec:' "$f"; then s=$((s+1)); fi; done
echo "eligible=${#elig[@]} with-spec=$s backfill-needed=$(( ${#elig[@]} - s ))"
echo "skipped-no-frontmatter=${#nofm[@]}"
if [ "${#nofm[@]}" -gt 0 ]; then printf '  NOFM %s\n' "${nofm[@]}"; fi
```

Eligible set = `{backlog,todo,progress}/*.md` MINUS `backlog/README.md` MINUS every file whose first line is not `---`. `closed/` is never in scope. `backfill-needed=0` => backfill already done. The SAME eligible set is the denominator in U6 -- otherwise the counts never converge and the rerun no-op is unreachable.

DETECT table:

| Artifact | State | Action |
|----------|-------|--------|
| `.claude/skills/task-spec/SKILL.md` | absent \| present | ADD \| SKIP |
| `.claude/features/PROGRESS.md` | absent \| present | ADD \| SKIP (ungated -- it is not part of the spec layer) |
| `.claude/features/{METHODOLOGY,ANTI-DRIFT,task-graph}.md` | each absent \| present | ADD \| SKIP individually (ungated; never replace existing methodology/graph evidence) |
| methodology/runtime consumers | U4 rows `1m`-`6m`, each MARK-OK \| PATCH \| ABSENT | per row SKIP \| PATCH; ABSENT -> ADD from its source reference |
| `.claude/features/specs/` | absent \| present | MKDIR \| SKIP |
| `.claude/features/specs/SPEC_TEMPLATE.md` | absent \| present | ADD \| SKIP |
| `.claude/features/specs/DESIGN_TEMPLATE.md` | absent \| present | ADD \| SKIP |
| `<n>` = 1 `.claude/agents/task-tracker.md`, 2 `.claude/features/TRACKER.md`, 4 `.claude/skills/task-board/SKILL.md`, 5 `.claude/rules/tasks.md`, 6 `.claude/features/INDEX.md` | U4 rows `<n>s` + `<n>p` (+ `1d` for the agent), each MARK-OK \| PATCH \| ABSENT | per row: SKIP \| PATCH; either ABSENT -> ADD (drift) |
| `.claude/features/TASK_TEMPLATE.md` | U4 row `3`: MARK-OK \| PATCH \| ABSENT | SKIP \| PATCH \| ADD (drift) |
| `.claude/features/board.md` | U4 row `7`: MARK-OK \| PATCH | SKIP \| PATCH (structural only, U4) |
| task files missing `spec:` FM | `backfill-needed` | BACKFILL (gated) \| SKIP if 0 |
| task files with no frontmatter | `skipped-no-frontmatter` | SKIP always, named in the report |

Each MARK row (`<n>s` spec, `<n>p` session progress, `<n>m` methodology/anti-drift) is an independent install unit with ONE probe line. Content no-op requires ALL ADD targets present, ALL patch rows SKIP and `backfill-needed=0`; missing methodology controls/consumers prevent the early no-op. Then skip U2's question/U3-U5, STILL run U5b (its `PENDING` is empty) and report content installed/metadata restamped.

> **U5b is NOT part of that no-op.** After `claude plugin update` every content row is SKIP and only the version stamp is stale; an early STOP leaves `status` at `stale` forever. U5b needs only the metadata quartet, re-resolved fresh, nothing from U2's recovery table.

> `ADD (drift)` = a PATCH target is missing entirely. Do not fail: emit the full file from its reference template and NOTE the drift in the report -- the deployment is incomplete, the user should know. A drift-ADD MUST resolve EVERY token that reference's header declares -- its `Substitute ...` line AND every gated placeholder declared elsewhere in that header (see U2), including `{{CLOSE_MARKER}}` / `{{CLOSE_MARKER_SHORT}}` and, for `task-tracker.md`, the two `CMD_DECOMPOSED` line placeholders.

---

## U2. Re-derive placeholders

Values already baked into the installed artifacts are RECOVERED by reading, !=re-run of P1. Two are genuinely new and must be discovered.

| Placeholder | Source | How |
|-------------|--------|-----|
| `{{DOMAINS}}` | `TARGET/.claude/rules/tasks.md` rule 5 | the brace list in `First kebab segment = a repo domain { ... }`. Cross-check `TARGET/.claude/agents/task-tracker.md` `## ID convention` -> `one of: ...`, and `TRACKER.md` `## 5. ID convention` |
| `{{FIRST_DOMAIN}}` | derived | `DOMAINS[0]` |
| `{{LANG}}` | `TARGET/.claude/rules/tasks.md` rule 10 | `<LANG> only.` Cross-check TT invariant `{{LANG}}-only headings + FM` |
| `{{EXCLUSIONS}}` | `TARGET/.claude/agents/task-tracker.md` Scope line | `EXCLUSIONS (never read-to-modify, never write): ...`. Cross-check the finishing-checklist line `app code untouched (...)` |
| `{{CLOSE_MARKER_SHORT}}` | installed siblings | cite by TEXT, !=line number. `tasks.md` rule-table row 10 `Closing: record <marker> in ## Notes` (ref 04) -> `TRACKER.md` lifecycle `progress -> closed` row, Invariants `Closing a task: keep updated current and record <marker>`, grooming step 5 `On done: ship, ... record <marker>` (ref 05, 3 sites) -> `task-board/SKILL.md` invariants line `<LANG> only. Closing records <marker> in ## Notes.` (ref 03). First hit wins |
| `{{CLOSE_MARKER}}` | installed sibling | `task-tracker.md` Invariants row 5 `Closing records the closing marker in ## Notes + bumps updated: <marker>` (ref 02). Cross-check its closing step `Append outcome + the closing marker to ## Notes` |
| `CMD_DECOMPOSED` | GATE, !=token | upgrade never runs P5.5 -> FORCED `false`. In a `task-tracker.md` drift-ADD, ref 02 carries `{{CMD_DECOMPOSED_NOTE}}` and `{{CMD_DECOMPOSED_INVARIANT}}` (declared in 02's own `Plus, IF P5.5 ran ...` header paragraph, !=in its `Substitute` line). False -> DELETE both placeholder LINES whole, !=leave blank, !=emit the token. The Invariants table then ends at row 7 |
| `{{DOMAIN_AGENTS}}` | NEW -- discover | spawn Agent C per `references/01-analysis.md` over `TARGET/.claude/agents/**`, excluding `task-tracker.md`. Returns a COMPLETE table incl. header + `\|---\|` separator. Empty -> the literal line `(none found -- fall back to the built-in Plan agent and say so in Evidence)` |
| `{{ARCHITECT_AGENT}}` | NEW -- from Agent C | best architecture-capable project agent name, else `Plan` |
| `AGENT_GAPS` | NEW -- from Agent C | REPORT-ONLY, !=a token in any emitted body. Every `{{DOMAINS}}` entry with no owning agent in the `{{DOMAIN_AGENTS}}` table -- those domains fall back to the built-in `Plan` in `/task-spec`'s design fan-out. Empty -> `none`. Carry it to the U6 report, never drop it |
| `{{REPO_NAME}}` / `{{TODAY}}` | trivial | basename of TARGET / ISO date |
| `{PLUGIN_VERSION}` / `{CONTENT_VERSION}` / `{GENERATED_BY}` / `{LAST_UPDATED}` | NEVER recovered | re-resolve fresh per the SKILL.md "Resolving `{PLUGIN_VERSION}`..." bash block: an upgrade is a NEW write by a NEW plugin version |

Recovery conflicts (e.g. `tasks.md` and `task-tracker.md` disagree on DOMAINS) -> surface both, let the user pick via AskUserQuestion. A value that cannot be recovered at all -> ask, !=guess. Unattended (SKILL.md PU): either case -> `skipped` before any write, !=pick, !=guess.

> `RELEASE_STYLE` is NOT re-derived from git. `{{CLOSE_MARKER}}` / `{{CLOSE_MARKER_SHORT}}` are recovered verbatim from an installed sibling per the rows above; if no sibling carries one and a drift-ADD needs it -> ASK (unattended: `skipped`, same rule). Never emit an unresolved `{{TOKEN}}` into a live repo.

Then ONE AskUserQuestion to re-confirm (unattended: not asked, the unambiguous recovered values are used as-is):

> **Recovered from the installed board:** DOMAINS=`<...>`, LANG=`<...>`, EXCLUSIONS=`<...>`, CLOSE_MARKER=`<...>`.
> **Newly discovered:** DOMAIN_AGENTS=`<N agents>`, ARCHITECT_AGENT=`<name>`, AGENT_GAPS=`<domains with no agent, or none>`.
> - Correct -- proceed
> - Edit domains / language / exclusions / closing marker
> - Edit the domain-agent list

---

## U3. ADD set (no gate -- the file does not exist)

New files cannot damage anything, so ADD applies directly, from the sibling references' templates.

**EXECUTE** using Bash tool:
```bash
TARGET="<absolute path resolved in P0>"
test -n "$TARGET" && test -d "$TARGET" || { echo "MISS TARGET unset or not a dir -- mkdir did NOT run"; exit 1; }
mkdir -p "$TARGET/.claude/features/specs" && echo "OK specs dir" || echo "FAIL specs dir"
```
> **STOP if FAIL**

| Emit | From | Substitute |
|------|------|------------|
| `TARGET/.claude/skills/task-spec/SKILL.md` | `references/08-task-spec-skill.md` | exactly the tokens in `08`'s own header `Substitute ...` line -- read it, !=re-enumerate here |
| `TARGET/.claude/features/PROGRESS.md` | `references/05-features-templates.md`, `## PROGRESS.md` block | `{{REPO_NAME}}`, `{{LANG}}`, `{{TODAY}}`, plus the metadata quartet. Written EMPTY (all five fields `--`); the board's live state is never back-filled into it -- `task-tracker` rewrites it on its next run |
| `TARGET/.claude/features/METHODOLOGY.md` | `references/11-methodology-cron.md`, matching block | header token set; populate domain instructions/review strategy and verified check commands, preserve task-local decisions |
| `TARGET/.claude/features/ANTI-DRIFT.md` | `references/11-methodology-cron.md`, matching block | header token set; runtime lifecycle/prompt baseline, never create a timer merely because this control was added |
| `TARGET/.claude/features/task-graph.md` | `references/11-methodology-cron.md`, matching block | header token set; derive all unfinished work + latest 10 completed nodes from canonical task evidence |
| `TARGET/.claude/features/specs/SPEC_TEMPLATE.md` | `references/09-spec-templates.md` | exactly the tokens in `09`'s own header `Substitute ...` line |
| `TARGET/.claude/features/specs/DESIGN_TEMPLATE.md` | `references/09-spec-templates.md` | same header line as above |

> A PRESENT file in the ADD set is NEVER overwritten -- it becomes SKIP. If the user wants it regenerated they delete it and rerun.

---

## U4. PATCH set (gated -- diff, then AskUserQuestion per FILE)

Every ROW below: its MARK present -> SKIP that row silently (idempotent). MARK absent -> build the exact insertion, show it as a diff-style block, get approval for that FILE, then `Edit` (never `Write`). Bottom-up by line number when a file takes more than one insertion.

**Two independent LAYERS, one row each.** `<n>s` = the spec layer (`{{SPEC_*}}` sites, gated by `SPEC_MODE`); `<n>p` = the session-progress layer (UNGATED, baseline in both modes). They install and skip separately: a board that took the spec layer but predates `PROGRESS.md` is `1s`=SKIP, `1p`=PATCH. !=key one on the other -- a conjunction MARK re-inserts a block that is already there.

**ALL-OR-NOTHING per ROW.** Install every site in that row's Insert cell, or leave the file untouched for that layer.

| # | File | Layer | MARK (idempotency probe) | Insert (sites per the named reference's own header) |
|---|------|-------|--------------------------|--------|
| 1s | `.claude/agents/task-tracker.md` | spec | `## Spec triage` | every `{{SPEC_*}}` site `02` assigns to the agent body |
| 1d | (same file) | agent ceiling | `description:` decoded value <=100 characters | replace the `description:` line with `02`'s; move the old value past its first sentence (trigger list, `<example>` blocks, any spec triggers) VERBATIM into a new `## When to use` section after the `Source of truth:` line. The ONE row that rewrites an existing line: no word is dropped, it moves to the body |
| 1p | (same file) | progress | `## Session progress` | `02`'s trigger amendment (the `PROGRESS.md`-in-sync clause + the `session progress` trigger, in `## When to use`, or in the legacy `description:` while `1d` is declined), the `## Session progress` section, the `PROGRESS.md` layout line, invariant 4's `PROGRESS.md` clause, close step 5 (gated board-drain `NEXT:`) and the two checklist rows |
| 2s | `.claude/features/TRACKER.md` | spec | `## <n>. Spec layer` (matched by title, any section number) AND `` `\| in/out \| status \|` `` | section 10 + every other `05` row sited `TRACKER.md` |
| 2p | (same file) | progress | `PROGRESS.md` | the section-2 `PROGRESS.md` layout line + section 8 step 4 |
| 3 | `.claude/features/TASK_TEMPLATE.md` | spec | `^spec:` AND `## Scope` AND `` `\| in/out \| status \|` `` | `spec:` FM line after `links:` + `## Scope` block BEFORE `## Acceptance` (`05`, rows sited `TASK_TEMPLATE.md`) |
| 4s | `.claude/skills/task-board/SKILL.md` | spec | `SPECS view` | every `{{SPEC_*}}` site `03` defines |
| 4p | (same file) | progress | `PROGRESS.md` | the `PROGRESS.md` invariant bullet, the layout line, VIEW steps 1-2 and MOVE step 4 (incl. the gated board-drain `NEXT:`) |
| 5s | `.claude/rules/tasks.md` | spec | `` `spec:` = REQ FM `` | the `spec:` FM field + spec rules 13-22 appended to the rule table |
| 5p | (same file) | progress | `## Session progress` | the whole `## Session progress` section (rules P1-P4) below the table |
| 6s | `.claude/features/INDEX.md` | spec | `specs/SPEC_TEMPLATE.md` | the SPEC/DESIGN template rows (`05` (G)) |
| 6p | (same file) | progress | `PROGRESS.md` | the `PROGRESS.md` row in the Control files table |
| 7 | `.claude/features/board.md` | spec | `\| owner \| file \| spec \|` | STRUCTURAL ONLY -- see below (`05`, rows sited `board.md`) |
| 1m | `.claude/agents/task-tracker.md` | methodology | `## Methodology and anti-drift` AND `task-graph.md` AND `CRON: reconcile` | ref 02 method/cron handoff, control layout, graph invariant/checklist; tracker has no scheduling tools |
| 2m | `.claude/features/TRACKER.md` | methodology | `## <n>. Domain methodology and session anti-drift` (matched by title, any section number: a board with its own section 11 gets it as 12) AND both method/control paths | ref 05 section 11, control layout, task-example Methodology/cron sections and session steps; preserve existing method text |
| 3m | `.claude/features/TASK_TEMPLATE.md` | methodology | `## Methodology` AND `## Anti-drift cron` | ref 05 task Methodology/base work + Anti-drift cron sections, add only absent sections/fields |
| 4m | `.claude/skills/task-board/SKILL.md` | methodology | `## Methodology and session timer` AND `CronCreate` AND `CronDelete` | ref 03 method/runtime section, timer tools in allowed-tools, control layout line, ADD preparation and read-only VIEW correction |
| 5m | `.claude/rules/tasks.md` | methodology | `## Methodology and anti-drift` AND `task-graph.md` | ref 04 UNGATED method/anti-drift/plan section; preserve existing rule ids |
| 6m | `.claude/features/INDEX.md` | methodology | all three control filenames | ref 05 control-index rows for METHODOLOGY, ANTI-DRIFT and task-graph |

Rows `3` and `2s` carry a CONJUNCTION MARK -- legal because every conjunct belongs to the SAME layer; for `2s` the heading alone also matches a board upgraded before the execution-status axis. Any one conjunct missing = PATCH, so a half-patched template is repaired instead of reported SKIP forever.

**STALE site -- 3-column `## Scope`.** A board deployed before the execution-status axis has `## Scope` tables with THREE columns (`id | block | in/out`); the current gated form is FOUR (`05` (D), `id | block | in/out | status`). In the two GENERATED control files -- `TASK_TEMPLATE.md`, and `TRACKER.md` section 4's example -- that table IS a gated site, so the widened header is part of the all-or-nothing set: widen the header + separator cells and append ONE `status` cell to each existing row (`not-started` for an `in` row, `--` for an `out` row). Additive, same shape as the `board.md` row append; !=rewrite any other cell. Task files under `backlog/`, `todo/`, `progress/`, `closed/` are NOT touched here -- see the contract in U5.

**board.md -- structural only.** Its gated-site set, per `05`'s spec-mode header, is THREE things, not two: `{{SPEC_COL_H}}` (Progress + Todo header cells), `{{SPEC_COL_S}}` (their separator cells), and the `{{SPEC_FEATURE_TABLE_HEAD_ON}}` / `_OFF` arm pair over the `## Feature specs` header + separator. All-or-nothing spans all three, plus the row-level consequence of the first two: append ONE `spec` cell holding `--` to each existing Progress/Todo row. Nothing else -- !=touch any other line.

The `spec` cell is `--`, NOT empty: the on-mode contract defines it as the row's `spec:` FM value or the literal `--` (`02` board-cols note, `05` (E)); an empty cell breaches that rule until TT next runs.

The `## Feature specs` arm swap decides whether the patch can run at all:

| `## Feature specs` state | Action |
|---|---|
| header + separator only, NO data rows | reshape them `id \| title \| file` -> `task \| spec \| design` (the `_ON` arm). In scope, and REQUIRED -- skipping it installs a subset |
| one or more data rows | the reshape would remap real cells -> DECLINE the WHOLE board.md patch (all-or-nothing), report under `manual`, tell the user which table needs a hand remap |

One AskUserQuestion PER FILE (matches `SKILL.md`) covering every PATCH row of that file, showing the full diff (unattended: not asked, every file takes **Skip this file** and its rows stay `PATCH`, pending):

> **`<file>` needs an additive patch** [+X lines]: `<one-line description of every gated site>`.
> Nothing is overwritten; every insertion is a new block (row `1d` alone moves the old `description:` text into the body, word for word).
> - Apply this patch
> - Skip this file

Hard limits for this step:

| !=Do | Why |
|------|-----|
| !=`Write` over any existing file | wholesale replacement destroys the user's local edits |
| !=touch anything under `backlog/`, `todo/`, `progress/`, `closed/` in U4 | real tasks; only U5 may touch them, and only FM |
| !=reorder `board.md` rows, !=change existing DATA-row cell content | BRD is canonical and hand-curated: only the structural changes above are allowed. Filling the real `spec` value is TT's job, later |
| !=renumber existing TRACKER sections or rule-table rows | ids are cited elsewhere |
| !=install a subset of one ROW's sites | a rule installed without its enforcer is worse than no rule |
| !=force an unapproved patch | declined = skipped, cleanly, recorded in the report |
| !=replace task-local Methodology/Anti-drift cron prompt or runtime | user decisions, ids/times/tick counters are task evidence; backfill missing sections on the next task-board claim, not by upgrade |

### U4b. Cross-file coherence check (after the patch round)

Re-run the PROBE BLOCK and report every half-state -- a rule installed while its enforcer was declined:

| Half-state | Missing enforcer |
|------------|------------------|
| `5s` installed, `1s` absent | nothing triages `spec:` or emits the `NEXT: run /task-spec <ID> (spec required: <reason>)` redirect |
| `5s` installed, `4s` absent | no SPECS view, no G2 close gate in the board flow |
| `2s` installed, `3` absent | new tasks are born without `spec:`, without `## Scope`, or with a 3-column `## Scope` -- TT is told to write a `status` cell the template never created |
| `specs/` templates written, `6s` absent | the index omits the files this run just wrote |
| `PROGRESS.md` added, ANY session-progress row (`1p`, `2p`, `4p`, `5p`, `6p`) still PATCH | the file exists with nothing wired to it -- name every missing row: `5p` is the injection channel (nobody is told to keep it current), `1p` the watcher (it goes stale on the first transition), `4p` the read/refresh path, `2p`/`6p` the discoverability |
| `7` installed, `3` absent | a column nothing ever populates |
| ref 11 control files added, ANY row `1m`-`6m` still PATCH/ABSENT | method/timer policy has missing runtime/template/discovery consumers; report exact missing rows |

Unattended: not asked, every half-state takes **Leave as-is**.

> **Half-state detected:** `<pair>`. The rule is installed but its enforcer is not.
> - Complete it -- apply the missing patch now
> - Leave as-is (recorded under `half-state`; a later rerun can pick it up)

!=auto-revert, ever: this path has NO deletion mechanism.

---

## U5. Backfill `spec:` FM on existing tasks (gated, default = do nothing)

1. Operate ONLY on the eligible set from U1.
2. `closed/` is NEVER touched -- retro-speccing shipped work is waste and the history is the record.
3. A file with no frontmatter is SKIPPED entirely -- no edit, and never synthesize an FM block into someone's pasted log. Report each by name under `skipped-no-frontmatter`.
4. For each eligible file lacking `^spec:`, apply the needs-spec heuristic (`TRACKER.md` section 10.1: >1 domain, >~5 files, new integration/dependency, schema/API/contract change, ambiguous requirements or open questions, user asked for a design) and produce a SUGGESTION with a one-line reason.
5. Suggested values: `progress/` + `todo/` heuristic hits -> `pending`; everything else -> `none`.
6. Show the table, then AskUserQuestion (unattended: not asked, option 1 -- task files untouched).

| task id | status | suggested `spec:` | why |
|---------|--------|-------------------|-----|
| `T-{{FIRST_DOMAIN}}-EXAMPLE` | progress | pending | touches 3 domains, API contract change |
| ... | ... | ... | ... |

> **N eligible tasks have no `spec:` field.** Suggested classification above. `closed/`, `backlog/README.md` and FM-less files are excluded and will not be edited.
> - Leave task files untouched (default -- nothing is written; `/task-spec` sets `spec:` per task later)
> - Accept all suggestions
> - Let me pick which get `pending` (rest get `none`)
> - Set all eligible to `none`

Applying (options 2-4 only): `Edit` the FM only -- insert `spec: <value>` on the line AFTER `links:`, matching `TASK_TEMPLATE.md`. No `links:` line in that file -> skip it and report under `manual`. No other line of a task file is touched. `## Scope` is NOT backfilled into existing tasks -- it is authored when `/task-spec <ID>` first runs.

**CONTRACT -- existing `## Scope` tables are never rewritten.** Upgrade !=widen the `## Scope` table inside ANY file under `backlog/`, `todo/`, `progress/`, `closed/`: it is hand-written user content. A pre-existing 3-column table (`id | block | in/out`) is READ as all-`not-started`; the `status` column appears when the `task-tracker` agent or the `task-board` skill next touches that task. Only the two generated control files are widened (U4).

Option 1 leaves the field absent on every existing task; that is a legal state for a pre-existing file and the rerun path handles it (`backfill-needed` stays > 0 until the user chooses otherwise, and U6 reports it as `declined`, not `MISS`).

---

## U5b. RESTAMP the metadata quartet (runs when no content row is pending, never asked)

`setup-status` row 4 reads the frontmatter `version:` of the anchor `.claude/features/board.md`, a U4
PATCH target: a PATCHED or already-present (MARK-OK) file must end up stamped exactly like an ADDED one,
so this block restamps all twelve, else `status` keeps printing `stale` after every `upgrade`.

**Pending gate.** The stamp claims "current", so it is withheld while ANY content row is pending: re-run
the U1 PROBE BLOCK and fill `PENDING` with the label of every `PATCH` / `ABSENT` line it prints (row ids
and ADD-set paths; `backfill-needed` and `NOFM` lines never count, a declined backfill is a legal state).
A declined patch, a patch skipped because the run could not ask (headless, "do not ask"), or a `manual`
board.md decline all leave their row `PATCH`: the block then prints `PARTIAL`, restamps nothing, and
the U6 report carries `partial` with that list. `setup-status` keeps `stale` until a rerun lands them.

Twelve stamped control artifacts. `TASK_TEMPLATE.md` is
deliberately UNSTAMPED (its frontmatter is copied into every task card), and task CARDS under
`backlog/todo/progress/closed` never carry these keys at all. Neither is touched here.

| # | Artifact | Emitted by ref |
|---|----------|----------------|
| 1 | `.claude/features/board.md` (the ANCHOR) | 05 |
| 2 | `.claude/features/TRACKER.md` | 05 |
| 3 | `.claude/features/INDEX.md` | 05 |
| 4 | `.claude/features/PROGRESS.md` | 05 |
| 5 | `.claude/features/backlog/README.md` | 05 |
| 6 | `.claude/agents/task-tracker.md` | 02 |
| 7 | `.claude/rules/tasks.md` | 04 |
| 8 | `.claude/skills/task-board/SKILL.md` | 03 |
| 9 | `.claude/skills/task-spec/SKILL.md` | 08 |
| 10 | `.claude/features/METHODOLOGY.md` | 11 |
| 11 | `.claude/features/ANTI-DRIFT.md` | 11 |
| 12 | `.claude/features/task-graph.md` | 11 |

Ordering: run AFTER U3/U4/U5, before U6; on a file this run ADDed the restamp is a no-op.

**Scope — the quartet and nothing else.** Only `version`, `content_version`, `generated_by` and
`last_updated`, only inside the file's OWN first frontmatter block, only when line 1 is `---`.
`doc_type` is left exactly as found (a user who set `user`/`skip` keeps it: these are
mechanism-`b` artifacts, not byte-copies). Body, tables, hand-edits, task content: untouched. A
legacy install whose frontmatter predates the quartet gets the four keys INSERTED immediately
before the closing `---`, which is how `stale (legacy, unstamped)` clears.

**A control file with no frontmatter** (line 1 is not `---`: a hand-written or pre-generator
`board.md`, `TRACKER.md`, `INDEX.md`, `backlog/README.md`) never gets a synthesized frontmatter
block. It gets ONE line instead, the HTML-comment marker
`<!-- brewcode-meta: version=<PV> content_version=<CV> generated_by=brewtools:task-board-setup -->`:
right after line 1 when line 1 is a `# ` heading, else as line 1; an existing marker in the first
40 lines is rewritten in place. Markdown renders nothing for it, and heading/table parsers
(the task-tracker agent, the task-board skill, a project `validate_board`-style script) skip it.
`setup-status` reads this marker as the file's stamp (its carrier fallback), so the row can
reach `current`: without it an FM-less control file stays `stale (legacy, unstamped)` after
every `upgrade`, an endless prescription.

First re-resolve the four values fresh (U2) — SKILL.md "Resolving `{PLUGIN_VERSION}` / `{CONTENT_VERSION}` /
`{GENERATED_BY}` / `{LAST_UPDATED}`", run verbatim. Then, **EXECUTE** using Bash tool:

```bash
TARGET="<absolute path resolved in P0>"
test -n "$TARGET" && test -d "$TARGET" || { echo "MISS TARGET unset or not a dir -- restamp did NOT run"; exit 1; }
PV="<PLUGIN_VERSION from the SKILL.md block>"; CV="<CONTENT_VERSION from the same block>"; GB="brewtools:task-board-setup"; LU="<LAST_UPDATED from the same block>"
case "$PV" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "MISS PLUGIN_VERSION='$PV' is not X.Y.Z -- restamp did NOT run"; exit 1 ;; esac
case "$CV" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "MISS CONTENT_VERSION='$CV' is not X.Y.Z -- restamp did NOT run"; exit 1 ;; esac
case "$LU" in [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;; *) echo "MISS LAST_UPDATED='$LU' is not YYYY-MM-DD -- restamp did NOT run"; exit 1 ;; esac
PENDING="<label of every PATCH / ABSENT line the U1 PROBE BLOCK prints when re-run right now, space-separated; empty when none>"
if [ -n "$PENDING" ]; then
  echo "PARTIAL content rows still pending: $PENDING"
  echo "restamp withheld -- stamps stay at the previous version until every pending row lands"; exit 0
fi
ok=0; miss=0; skip=0
for rel in .claude/features/board.md .claude/features/TRACKER.md .claude/features/INDEX.md \
           .claude/features/PROGRESS.md .claude/features/backlog/README.md \
           .claude/features/METHODOLOGY.md .claude/features/ANTI-DRIFT.md .claude/features/task-graph.md \
           .claude/agents/task-tracker.md .claude/rules/tasks.md \
           .claude/skills/task-board/SKILL.md .claude/skills/task-spec/SKILL.md; do
  f="$TARGET/$rel"
  test -f "$f" || { echo "ABSENT $rel"; skip=$((skip+1)); continue; }
  if [ "$(head -n 1 "$f")" != "---" ]; then
    # No frontmatter: one HTML-comment marker line, never a synthesized block (renders as nothing).
    MARK="<!-- brewcode-meta: version=$PV content_version=$CV generated_by=$GB -->"
    if sed -n '1,40p' "$f" | grep -q '^<!-- brewcode-meta:'; then
      awk -v mk="$MARK" '!done && NR <= 40 && /^<!-- brewcode-meta:/ { print mk; done = 1; next } { print }' "$f" > "$f.restamp.tmp"
    elif sed -n '1p' "$f" | grep -q '^# '; then
      awk -v mk="$MARK" 'NR == 1 { print; print mk; next } { print }' "$f" > "$f.restamp.tmp"
    else
      { printf '%s\n' "$MARK"; cat "$f"; } > "$f.restamp.tmp"
    fi && mv "$f.restamp.tmp" "$f" \
      || { rm -f "$f.restamp.tmp"; echo "MISS   $rel marker rewrite failed"; miss=$((miss+1)); continue; }
    if grep -qxF "$MARK" "$f"; then echo "MARKER $rel"; ok=$((ok+1)); else echo "MISS   $rel marker not applied"; miss=$((miss+1)); fi
    continue
  fi
  awk -v pv="$PV" -v cv="$CV" -v gb="$GB" -v lu="$LU" '
    NR == 1 { print; next }
    !done && /^---[ \t]*$/ {
      if (!sv) print "version: \"" pv "\""
      if (!sc) print "content_version: \"" cv "\""
      if (!sg) print "generated_by: \"" gb "\""
      if (!sl) print "last_updated: \"" lu "\""
      done = 1; print; next
    }
    !done && /^version:/         { print "version: \"" pv "\"";         sv = 1; next }
    !done && /^content_version:/ { print "content_version: \"" cv "\""; sc = 1; next }
    !done && /^generated_by:/    { print "generated_by: \"" gb "\"";    sg = 1; next }
    !done && /^last_updated:/    { print "last_updated: \"" lu "\"";    sl = 1; next }
    { print }
  ' "$f" > "$f.restamp.tmp" && mv "$f.restamp.tmp" "$f" \
    || { rm -f "$f.restamp.tmp"; echo "MISS   $rel rewrite failed"; miss=$((miss+1)); continue; }
  if grep -qxF "version: \"$PV\"" "$f" && grep -qxF "content_version: \"$CV\"" "$f" \
     && grep -qxF "generated_by: \"$GB\"" "$f" && grep -qxF "last_updated: \"$LU\"" "$f"; then
    echo "STAMP  $rel"; ok=$((ok+1))
  else
    echo "MISS   $rel stamp not applied (no closing --- ?)"; miss=$((miss+1))
  fi
done
echo "restamped=$ok absent-or-skipped=$skip miss=$miss"
test "$miss" -eq 0 && echo "✅ restamp clean" || echo "❌ restamp FAILED"
```

> **STOP if ❌** — a MISS means an artifact still reports the old version and the next
> `/brewcode:setup-status` prints `stale` again. Fix the named file and re-run the block; it is idempotent.

`ABSENT` is normal, not a MISS: `task-spec/SKILL.md` never existed on a `SPEC_MODE=off` board the
user declined to upgrade, and `PROGRESS.md` is absent on a board that predates it and whose `1p`
row was declined.

A parked `<name>.disabled` file is never restamped: `upgrade` refuses a DISABLED board (SKILL.md
guard), so `enable` first, then `upgrade`.

---

## U6. Verify + report

**Leftover-placeholder gate**, owned by this file (`PU` does not run P5). It scans every file the generator emits, not just the ADD set (a drift-ADD writes whole files): the twelve U5b controls plus the three unstamped templates `TASK_TEMPLATE.md`, `specs/SPEC_TEMPLATE.md`, `specs/DESIGN_TEMPLATE.md` (refs 02-05, 08, 09, 11). User data is never scanned: task cards under `backlog/`, `todo/`, `progress/`, `closed/`, the `specs/<ID>-spec.md` / `-design.md` docs, any other file under the owned roots. The double-brace pattern is the generator's token grammar, `{{` + an uppercase name: the controls also carry live task text (board rows, `PROGRESS.md`, `task-graph.md`, `METHODOLOGY.md` commands) that may quote `${{ secrets.X }}`, which is no leftover.

**EXECUTE** using Bash tool -- re-run the U1 PROBE BLOCK verbatim (it re-establishes its own `TARGET`/`T`/`F`), then, as a SEPARATE self-contained block:
```bash
TARGET="<absolute path resolved in P0>"
test -n "$TARGET" && test -d "$TARGET" || { echo "MISS TARGET unresolved -- re-resolve per P0"; exit 1; }
gen=()
for rel in .claude/features/board.md .claude/features/TRACKER.md .claude/features/INDEX.md \
           .claude/features/PROGRESS.md .claude/features/backlog/README.md \
           .claude/features/METHODOLOGY.md .claude/features/ANTI-DRIFT.md .claude/features/task-graph.md \
           .claude/agents/task-tracker.md .claude/rules/tasks.md \
           .claude/skills/task-board/SKILL.md .claude/skills/task-spec/SKILL.md \
           .claude/features/TASK_TEMPLATE.md .claude/features/specs/SPEC_TEMPLATE.md .claude/features/specs/DESIGN_TEMPLATE.md; do
  if test -f "$TARGET/$rel"; then gen+=("$TARGET/$rel"); fi
done
test "${#gen[@]}" -gt 0 || { echo "MISS no generated file found -- gate did NOT run"; exit 1; }
LEFT="$(LC_ALL=C grep -nHE '\{\{[A-Z]|\{(PLUGIN_VERSION|CONTENT_VERSION|GENERATED_BY|LAST_UPDATED)\}' "${gen[@]}")"; rc=$?
test "$rc" -le 1 || { echo "MISS grep rc=$rc -- gate did NOT run"; exit 1; }
test -z "$LEFT" && echo "OK  no leftover placeholders" \
  || { echo "MISS leftover placeholders:"; echo "$LEFT"; }
```
A clean run prints `OK  no leftover placeholders` -- silence means the block did not run, !=PASS. Every `MISS` hit names a generated file (nothing else is scanned) holding an unresolved token: substitute the value from U2 into that hit LINE with `Edit`, never `Write` over the file (U4 limit); `{{CMD_DECOMPOSED_*}}` hits mean the two placeholder LINES were left in instead of deleted -> delete them. A file this run ADDed (U3, drift-ADD) may instead be re-emitted whole. A hit on a line this run did not write is proposed first (same per-file question as U4; unattended: not asked, the `MISS` stands). Never edit a task card or any path the gate did not name. Re-run this block until it prints `OK`.

Read the probe output as:

| Probe line | Expected after a full-accept run |
|------------|----------------------------------|
| `PRESENT` x7 + `PRESENT dir specs` | ADD set landed (incl. PROGRESS + ref 11 controls) |
| `MARK-OK` x19 (existing 12 + `1d` + six methodology rows) | every approved patch landed |
| `backfill-needed=0` | backfill accepted in full |

> **A `PATCH`/`ABSENT`/non-zero line is a MISS only if the user did not decline it.** A declined patch or a declined backfill is expected: report it as `declined`, !=retry, !=re-emit.

**Stamp gate** (independent of U5b's own check: the anchor's stamp IS the staleness signal). **EXECUTE** using Bash tool:
```bash
TARGET="<absolute path resolved in P0>"
test -n "$TARGET" && test -d "$TARGET" || { echo "MISS TARGET unset or not a dir -- stamp gate did NOT run"; exit 1; }
PV="<PLUGIN_VERSION from the SKILL.md block>"; CV="<CONTENT_VERSION from the same block>"
PENDING="<label of every PATCH / ABSENT line the U1 PROBE BLOCK prints when re-run right now, space-separated; empty when none>"
test -z "$PENDING" || { echo "PARTIAL restamp withheld by U5b, stamps intentionally behind -- pending: $PENDING"; exit 0; }
bad=0
for rel in .claude/features/board.md .claude/features/TRACKER.md .claude/features/INDEX.md \
           .claude/features/PROGRESS.md .claude/features/backlog/README.md \
           .claude/features/METHODOLOGY.md .claude/features/ANTI-DRIFT.md .claude/features/task-graph.md \
           .claude/agents/task-tracker.md .claude/rules/tasks.md \
           .claude/skills/task-board/SKILL.md .claude/skills/task-spec/SKILL.md; do
  f="$TARGET/$rel"; test -f "$f" || continue
  # SAME split as U5b: no frontmatter -> its one marker line carries the stamp.
  if [ "$(head -n 1 "$f")" != "---" ]; then
    sed -n '1,40p' "$f" | grep -qxF "<!-- brewcode-meta: version=$PV content_version=$CV generated_by=brewtools:task-board-setup -->" \
      || { echo "MISS stale marker: $rel -> $(sed -n '1,40p' "$f" | grep -m1 '^<!-- brewcode-meta:' || echo '(none)')"; bad=$((bad+1)); }
    continue
  fi
  grep -qxF "version: \"$PV\"" "$f" || { echo "MISS stale stamp: $rel -> $(grep -m1 '^version:' "$f" || echo '(none)')"; bad=$((bad+1)); }
  grep -qxF "content_version: \"$CV\"" "$f" || { echo "MISS stale content_version: $rel -> $(grep -m1 '^content_version:' "$f" || echo '(none)')"; bad=$((bad+1)); }
done
test "$bad" -eq 0 && echo "OK  every control artifact stamped $PV / $CV" || echo "❌ $bad artifact(s) still stale -- re-run U5b"
```
A clean run prints `OK  every control artifact stamped <PV> / <CV>` -- silence means the block did not run, !=PASS. A file with no frontmatter passes on its U5b marker line. `PENDING` here is the U6 probe re-run's list: a label in it that U5b's `PENDING` lacked means U5b restamped over a pending row -- a MISS, name it.

**Scope gate** (the last check of the run: only owned paths may have changed since the snapshot). **EXECUTE** using Bash tool:
```bash
TARGET="<absolute path resolved in P0>"
test -n "$TARGET" && test -d "$TARGET" || { echo "MISS TARGET unset or not a dir -- scope gate did NOT run"; exit 1; }
SG="<this skill's base directory, as SKILL.md was loaded from>/scripts/scope-guard.sh"
bash "$SG" check "$TARGET" task-board-upgrade .claude/features/ .claude/agents/task-tracker.md .claude/skills/task-board/ .claude/skills/task-spec/ .claude/rules/tasks.md \
  && echo "✅ scope" || echo "❌ FAILED scope"
```
**STOP if ❌**: every `OUTSIDE <path>` line is a defect of this run, reported by path, never kept or committed; the user decides whether to restore it.

Rerun safety: a second `upgrade` on the same TARGET finds every row SKIP with `backfill-needed=0`, runs U5b (identical bytes, same plugin version), prints `upgrade: content already installed, metadata restamped to <PV>` and changes nothing on disk.

Report the probe rows as these buckets:

| Bucket | Content |
|--------|---------|
| added | files written (ADD set) + `specs/` dir if created |
| patched | files edited + which MARK was inserted into each |
| restamped | U5b: `<ok>/12` controls carrying version metadata; absent/skipped named; printed on every run that restamped, including content-no-op. Task-local methodology/prompt/runtime untouched |
| partial | U5b withheld the restamp: every pending row label (declined, skipped unasked, `manual`), so `setup-status` stays `stale` until a rerun lands them. Never reported as `current` |
| skipped-already-present | ADD files that existed, PATCH files whose MARK was found |
| declined | patches / backfill the user rejected -- named, so a later rerun can pick them up |
| half-state | coherence pairs from U4b the user chose to leave incomplete |
| backfilled | count of tasks given `spec: pending` / `spec: none` (0 if the default was taken) |
| skipped-no-frontmatter | every task file whose first line is not `---`, by name -- untouched by design |
| manual | board.md `## Feature specs` with existing rows; task files with no `links:` anchor |
| drift | PATCH targets that were absent and got ADDed instead |
| values used | DOMAINS, LANG, EXCLUSIONS, CLOSE_MARKER (recovered) + DOMAIN_AGENTS, ARCHITECT_AGENT (discovered) |
| legacy scope | always printed as `legacy-scope: task scope tables left as-is` (U5 contract) |
| agent gaps | `AGENT_GAPS` from U2, always printed, even when empty (`AGENT_GAPS: none`): a hidden gap is a silently weaker design phase. Non-empty -> suggest spawning `brewcode:agent-creator` (one per domain) to author the missing domain agents, then re-run `/brewtools:task-board-setup upgrade <path>` |
| next | `/task-spec <ID>` on any task now marked `spec: pending` |

> Do not commit: committing is the user's decision.

---

## Guards

Every other guard sits at its point of use above.

| Condition | Response |
|-----------|----------|
| DOMAINS unrecoverable | Ask the user (same edge as ref 01: never proceed with an empty list) |
| No project agents found | `{{DOMAIN_AGENTS}}` = the literal fallback line, `{{ARCHITECT_AGENT}}` = `Plan`; state it in the report |
| Any write proposed outside `.claude/{features,agents,skills,rules}/**` | Reject. EXCLUSIONS are never written |
| A reference template (`08`/`09`/`11`/`02`-`05`) missing under `${CLAUDE_SKILL_DIR}/references` | ERROR: reference not found -- reinstall brewtools. STOP |
