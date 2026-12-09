# 07 -- Step 5 (optional): CLAUDE.md optimization

[DICT: CMD=root CLAUDE.md, LOCAL=CLAUDE.local.md, MOD=module/subproject, MODCMD=module-level CLAUDE.md, RULES=.claude/rules/**/*.md, BUDGET=line budget, TO=brewtools:text-optimize skill, DIR=free-text prompt directive]

OPTIONAL, opt-in at P1; runs AFTER board scaffolding + verification (P5). PROPOSE-ONLY: every change needs AskUserQuestion approval, including restructuring CLAUDE.md.

A block delimited by another tool's begin/end markers (e.g. `<!-- BEGIN brewcode:semble -->` .. `<!-- END brewcode:semble -->`) is owned by that setup, which re-creates it on upgrade: 5b-5g never compress, move, dedup or delete it, both marker lines included; 5h reports it as `managed by <setup>`.

> **Verified lazy-loading mechanic (source: code.claude.com/docs/en/memory, fetched 2026-06-14).** Bake this into every proposal rationale:
> - Root CMD + all ancestor CLAUDE.md/CLAUDE.local.md: **loaded in full AT LAUNCH**, every session, regardless of length.
> - Subdirectory (nested) CLAUDE.md: **NOT loaded at launch -- loaded ON-DEMAND when Claude reads a file in that subtree.**
> - `@path` imports: **EAGER -- expanded into context at launch.** They help organization but do NOT reduce root context.
> - `.claude/rules/**/*.md` (recursive) with `paths:` FM: on-demand when matching files are touched; without `paths:`: at launch.
> CONSEQUENCE: to shrink always-on context, push MOD detail into a NESTED MODCMD. NEVER use `@import` for that goal (eager = no savings). This is the justification stated to the user in the module-split proposal.

---

## Inputs

From P0/P1:
- `TARGET` (abs path); `EXCLUSIONS` (from P1, used by module detection).
- `DIR` parsed from `$ARGUMENTS` (may be empty); see "Directive influence" below.
- `OPTIN` = whether the user opted into this phase (asked in P1).

If `OPTIN` is false -> SKIP this entire file; do nothing.

---

## Directive influence (DIR)

Match DIR substrings case-insensitively; all sub-steps are offered by default. DIR toggles offers, never approval gates.

| DIR hint (substring) | Effect |
|----------------------|--------|
| `skip module split`, `no module`, `no nested` | disable 5d (module split) |
| `skip local`, `no local`, `keep secrets inline` | disable 5b (preference extraction); still flag detected credentials, never copy their values into LLM instructions |
| `skip dedup`, `no dedup`, `skip rules` | disable 5e (rules dedup/compress) |
| `also dedupe rules`, `dedup rules` | force-enable 5e even if other hints narrow scope |
| `budget N`, `max N lines`, `target N` | override BUDGET_OPTIMAL=N (and OVER=N*1.5 rounded) |
| `aggressive`, `max compress`, `deep` | add `-d` to the 5f TO commands (`max`/`extreme`/`atomic` too: max retired -> deep) |
| `light`, `gentle`, `sensitive`, `medium` | add `-m` to the 5f TO commands (light retired -> medium: zero fact loss) |
| `report only`, `dry run`, `propose only` | run 5a detection + present a full plan, but make NO edits even if approved -- emit plan as the deliverable |
| anything else | record as free-form intent; apply best-effort to phrasing of proposals, do NOT invent new behaviors |

Ambiguous/conflicting DIR (e.g. `skip rules` + `also dedupe rules`) -> user resolves it in the P5.5 AskUser intro.

---

## 5a. Detect (read-only scan, NO edits)

Root CMD = `TARGET/CLAUDE.md`, else `TARGET/.claude/CLAUDE.md`; neither -> report "no root CLAUDE.md found" and SKIP the rest (do NOT create one).

**EXECUTE** using Bash tool (read-only; shell state does not survive between calls, so each block sets `TARGET`):
```bash
TARGET="<absolute path resolved in P0>"
test -n "$TARGET" && test -d "$TARGET" || { echo "MISS TARGET unset or not a dir -- detect did NOT run"; exit 1; }
CMD=""
for c in "$TARGET/CLAUDE.md" "$TARGET/.claude/CLAUDE.md"; do test -f "$c" && CMD="$c" && break; done
test -n "$CMD" && wc -l < "$CMD" | tr -d ' ' && echo "CMD=$CMD" || echo "NO_CMD"
if test -d "$TARGET/.claude/rules/"; then find "$TARGET/.claude/rules/" -type f -name '*.md' | sort; else echo "NO_RULES"; fi
test -f "$TARGET/CLAUDE.local.md" && echo "LOCAL_EXISTS" || echo "LOCAL_ABSENT"
```

Scan CMD and RULES locally for credential candidates before reading their prose; redact values from tool output.
Read sanitized content only. Never open credential stores. Produce a DETECTION object (no writes):

```
CMD_PATH    = <abs>
CMD_LINES   = <int>                # current line count
BUDGET_OPTIMAL = 200               # or DIR override
BUDGET_OVER    = 300               # or DIR override (optimal*1.5)
OVER        = CMD_LINES > BUDGET_OVER         # bool
LOCAL_ITEMS = [ {line, snippet, kind} ... ]   # secrets: masked snippet only, never a value; see 5b
MODULES     = [ {dir, why, has_own_cmd} ... ] # see 5d detection
RULES       = [ {path, lines} ... ]
DUP_SPANS   = [ {a, b, overlap_summary} ... ] # cross-file dup/overlap, see 5e
```

### Module detection (for MODULES)
A repo subtree is a MOD candidate if it has its own manifest / build / package boundary. Signals (any): `package.json`, `pom.xml`/`build.gradle`, `pyproject.toml`/`setup.py`, `go.mod`, `Cargo.toml`, `Makefile`, a `src/` of its own, or a workspace member (npm/pnpm/yarn workspaces, gradle subproject, cargo workspace, go work). Skip dirs in EXCLUSIONS only if EXCLUSIONS means "don't WRITE" -- here writing a MODCMD inside a source module IS allowed (a MODCMD is doc, not source). Record `has_own_cmd` = whether `<dir>/CLAUDE.md` already exists.

### Local-only detection heuristics (for LOCAL_ITEMS)
Scan CMD lines for items that should NOT be in a team-shared, committed file:
| kind | heuristic |
|------|-----------|
| secret | `password`, `passwd`, `secret`, `token`, `api[_-]?key`, `bearer`, `BEGIN .*PRIVATE KEY`, AWS-style `AKIA[0-9A-Z]{16}`, long base64/hex blobs assigned to a var |
| abs machine path | absolute paths under `/Users/<name>/`, `/home/<name>/`, `C:\Users\`, `/opt/<host-specific>` -- machine/user-specific, not repo-relative |
| host/user config | personal localhost ports/URLs, `localhost:<port>` sandbox URLs, `~/.ssh`, hostnames, personal emails, "my " sandbox/test data |
NEVER expose secret values in tool output, proposals or any LLM file. Flag line numbers + masked snippet (`sk-...AB12`) + kind. Detection is heuristic; uncertain items are held for review, not copied.

---

## 5b. PROPOSE: local preferences -> CLAUDE.local.md; credentials -> references only (gated)

Separate non-secret personal preferences/machine paths/host config from credentials. If LOCAL_ITEMS non-empty, AskUserQuestion:

> **Found N local-only items in CLAUDE.md.** Move approved non-secret preferences to `CLAUDE.local.md` (gitignored, automatically loaded for you). Credential values must stay outside all LLM instruction files; propose only a lookup reference naming an environment variable/keychain/secret-manager entry, with separate approval for removing an existing value.
> - Move non-secret preferences; approve concrete credential references separately
> - Let me pick which to move
> - Leave as-is (do not touch)

On approval:
1. If `CLAUDE.local.md` absent -> create it at `TARGET/CLAUDE.local.md` with a header `# Local-only (gitignored) -- machine/user-specific, not committed`.
2. Merge approved NON-SECRET items under topical headings; never clobber existing LOCAL. Do not copy credential values to LOCAL, CMD, MODCMD, RULES or other LLM files, even when gitignored.
3. Remove approved preferences from CMD (Edit, bottom-up). Replace an existing credential only after explicit approval of its concrete non-secret lookup reference and a confirmed secure source outside LLM files; otherwise leave it unchanged and report the unresolved item. Never relocate credentials or rewrite history automatically.
4. Ensure `CLAUDE.local.md` is gitignored:
   ```bash
   TARGET="<absolute path resolved in P0>"
   grep -qxF "CLAUDE.local.md" "$TARGET/.gitignore" 2>/dev/null || echo "(needs .gitignore entry)"
   ```
   If missing, propose adding `CLAUDE.local.md` to `.gitignore` (one more AskUser line, or include in the same approval).
> If a secret was already committed, note to the user that gitignoring does NOT purge history -- they should rotate the secret. Do not attempt history rewrite.

---

## 5c. PROPOSE: line-budget decomposition  (gated, only if OVER)

Report always: `CLAUDE.md is <CMD_LINES> lines (optimal ~<BUDGET_OPTIMAL>, over at <BUDGET_OVER>).`

If NOT OVER: state it's within budget; offer optional tidy (markup pass 5g) but propose no decomposition.

If OVER: assemble a concrete decomposition PLAN combining 5d (module split), 5e (rules dedup), 5f (compress), then AskUser ONCE with the whole plan before applying any of it:

> **CLAUDE.md is <CMD_LINES> lines (over the <BUDGET_OVER> ceiling; optimal ~<BUDGET_OPTIMAL>).** Proposed decomposition to get back under budget:
> 1. Move detail for modules `<M1, M2, ...>` into per-module CLAUDE.md (loaded on-demand, shrinks always-on context). Root keeps a 2-line module index.  [est -X lines]
> 2. Move topic blocks `<...>` into path-scoped `.claude/rules/*.md` (load only when matching files are touched).  [est -Y lines]
> 3. Dedup overlap with existing rules `<...>`; delete duplicated spans.  [est -Z lines]
> 4. Deep-compress the remainder with `/brewtools:text-optimize` (5f).  [est -W lines]
> Projected: <CMD_LINES> -> ~<TARGET_LINES>.
> - Apply the full plan
> - Apply only steps I pick
> - Skip decomposition (leave CLAUDE.md as-is)

Narrate 5d/5e/5f and apply ONLY steps approved here. Re-ask only to confirm the subset after "only steps I pick".

---

## 5d. Module split -> nested module CLAUDE.md  (part of 5c plan; disabled if DIR says skip)

For each approved MOD in MODULES:
1. Gather the CMD content that is module-specific (build/test cmds, layout, conventions for that subtree).
2. Write/extend `<MOD.dir>/CLAUDE.md` (a NESTED file -- this is what gives on-demand loading). If `has_own_cmd`, MERGE (Edit), do not clobber. Improve markup (headers, tables, bullets).
3. In the ROOT CMD, REPLACE the moved block with a MAX-COMPRESSED index: a couple of lines, e.g.:
   ```
   ## Modules (each has its own CLAUDE.md, loaded on-demand when you work in it)
   | Module | Path | Owns |
   |--------|------|------|
   | api    | services/api/  | handlers, OpenAPI, db migrations |
   | web    | apps/web/      | UI, build, e2e |
   ```
   Keep ONLY the index in root; the detail lives in the MODCMD.
> State the verified loading rationale above: nested MODCMD reduces launch context; eager `@import` does not.
> Do NOT move CROSS-cutting / repo-wide rules into a single module; those stay in root or go to a `.claude/rules/*.md`.

---

## 5e. Rules dedup + compress  (disabled if DIR says skip; forced if DIR says also dedupe rules)

1. From DUP_SPANS, identify content duplicated or overlapping across `.claude/rules/*.md` and between rules and CMD.
2. PROPOSE (folded into 5c plan, or its own AskUser if 5c not triggered): single-source each fact. Keep repo-wide invariants in CMD or an unscoped rule; keep path-specific guidance in a `paths:`-scoped rule. Delete the duplicate copies.
3. Apply approved dedup via Edit.
> Canonical home: path-scoped rule for path-specific facts; CMD/unscoped rule for global facts.

---

## 5f. Delegate compression to brewtools:text-optimize

After 5b/5d/5e, compression of the remaining CMD + touched MODCMD + RULES belongs to TO; do not hand-compress or inline-reimplement it.

- Runs only with approval: 5c plan step 4, or (5c not triggered) one AskUser line offering it. Declined -> no call.
- After the approved edits, invoke TO through the Skill tool, ONE call over every approved file (TO runs them in parallel): skill `brewtools:text-optimize`, args = their absolute paths, e.g. `<CMD_PATH> <MOD>/CLAUDE.md <TARGET>/.claude/rules/`. Append `--allow-dirty` only when the approved edits above left those files uncommitted; TO refuses other dirty targets.
- TO auto-detects `CLAUDE.md` and `.claude/rules/*.md` as LLM-only files and selects DEEP mode. DIR `aggressive`/`deep` -> add `-d`; DIR `max`/`extreme`/`atomic` -> also `-d` (max retired; `-x` is a deep alias); DIR `light`/`gentle`/`sensitive` -> `-m` (light retired; `-l` is a medium alias).
- TO owns its AskUser/verification; do not duplicate it.
- DIR `report only`/`dry run`/`propose only`, or TO not available in this session (brewtools not installed) -> no call: list the equivalent `/brewtools:text-optimize <paths>` commands for the user instead.

---

## 5g. Markup / structure pass (all touched docs)

For CMD, MODCMD, LOCAL and RULES edited here: clean heading hierarchy, compact tables/bullets, valid fences and consistent terms.

---

## 5h. Re-count + report (this phase's slice of P5 report)

After all approved edits:
```bash
wc -l < "<CMD_PATH from 5a>" | tr -d ' '
```
Report:
- CMD line count: BEFORE -> AFTER (vs optimal/over).
- Non-secret preferences moved: count + LOCAL created/updated + gitignore status; credentials: references changed or unresolved, values never copied.
- Modules split: list of MODCMD written + that root now indexes them.
- Rules dedup: spans removed.
- text-optimize: the args (with flags) TO ran with and its verdict, or the commands listed for the user when skipped.
- A one-line flag if any secret was found that predates this run (rotate + history note).

Set `CMD_DECOMPOSED = true` iff 5d wrote/updated at least one MODCMD -- this flag is consumed by the task-tracker agent template addition (ref 02) so the generated agent knows the target's CLAUDE.md is decomposed/lazy-loaded.

---

## Gates (this phase)

| Condition | Response |
|-----------|----------|
| User declines a proposal | make NO edit for that sub-step; proceed to next |
| Secret found | mask before tool output; never copy values to LLM files; concrete reference/removal requires approval; gitignore != history purge |
| Edits | Edit (not Write), bottom-up by line number; never clobber an existing MODCMD |
