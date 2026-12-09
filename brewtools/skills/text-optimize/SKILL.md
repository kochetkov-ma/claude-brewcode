---
name: text-optimize
description: "Optimizes text, docs and LLM prompts (CLAUDE.md, rules, agent/skill files) for token efficiency in place, snapshot-backed, without losing facts. Use when asked to optimize, compress or cut tokens of named files. Triggers - optimize, reduce tokens, compress, сожми, оптимизируй."
user-invocable: true
disable-model-invocation: false
argument-hint: "[prompt] [-l|-s|-d] [file|folder|path1,path2] — -l light, -s standard (30-50%), -d deep (section-level deletion, verifier + behavior probe), no flag = medium or auto-detect; -x|--max = deep (max retired)"
allowed-tools: [Read, 'Bash(bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh *)', Grep, Glob, Agent, AskUserQuestion]
model: sonnet
license: MIT
---

# Text & File Optimizer

Compress by deleting, not by encoding: drop sentences, sections and words that carry no fact or behavior, and keep full sentences. Workers write drafts; the skill gates each draft and alone replaces the target.

## Prompt contract

`$ARGUMENTS` is one free-form RU/EN prompt; depth flags and paths may sit anywhere in it. The depth flags are the Modes below.

1. Mode: an explicit flag (`-l`, `-s`, `-d`, `--light`, `--standard`, `--deep`; `-x`, `--max` are deep aliases) wins without scoring; else the most distinct whole-word hits from Modes/Context Hints, ties use the earliest keyword. No hit -> `medium` before Smart Auto-Detection; empty -> `medium` or per-file auto-detection.
2. Scope: take paths from the remaining prose; never treat sentence-first words as positional paths. Fired by Claude mid-task (`Skill` tool), `args` is the prompt and names the target path(s): empty there stops with "no target", never the ALL set an empty user-typed prompt selects. `--allow-dirty` in the prompt is the explicit authorization Phase 0 needs for uncommitted targets.
3. Ask: ambiguity -> one scoping `AskUserQuestion`; unanswered or headless -> `medium` on the named targets only, nothing blocks.

Print once as chat text, after resolving mode/targets and before Phase 1 (labels literal, INPUT verbatim, authored values follow the active work-artifact language policy, otherwise conversation language). SCOPE names the resolved target paths and depth:

```
PLAN — brewtools:text-optimize
INPUT:  <arguments verbatim, or "(empty)">
MODE:   <resolved depth> — <explicit flag | matched keyword: X | auto-detected | default | max retired -> deep>
SCOPE:  <resolved target paths, resolved depth>
DO:     <2-5 imperative bullets>
RESULT: <what the user ends up holding>
```

## Step 0: Load Rules

Read `references/rules-review.md` before any optimization; not found -> report the error and stop.

## Modes

| Mode | Flag / EN keywords | RU keywords | Target | Verification | Mutates? |
|------|---------------------|-------------|--------|--------------|----------|
| Light | `-l`, `--light`, light, quick clean | лёгкая, лёгкий, почисти текст | Any | Guard only, 1 repair round | yes, via commit |
| Medium | _(default)_, medium, balanced | средняя, сбалансируй | Any | Guard + writer self-check + skill review, 1 repair round | yes, via commit |
| Standard | `-s`, `--standard`, compress, slim, tighten, safe compress, human readable | стандарт, сожми, для людей | Docs, README | Guard + independent verifier (98% or more), 1 repair round | yes, via commit |
| Deep | `-d`, `--deep`, deep compress, super compress, for context, for prompt, for LLM, maximum; max aliases `-x`, `--max`, max compress, extreme, atomic | глубокая, для контекста, максимально, максимум, предельно, атомарно | CLAUDE.md, system prompts, agent/skill defs, KNOWLEDGE | Guard + verifier (95% or more, 100% sub-gate, behavior probe), 2 repair rounds | yes, via commit |

Max is retired: `-x`, `--max` and its keywords run deep and print `max retired -> deep` in the PLAN MODE line. Deep keeps full sentences, so its output still reads well to a human.

## Loss Budget per Mode

| Mode | Semantic match | Allowed loss |
|------|----------------|--------------|
| Light | 100% | None: wording cleanup only |
| Medium | 100% | None: restructure with zero fact loss |
| Standard | 98% or more | None intended; repair patches any slip |
| Deep | 95% or more of (total - `removed-default`), plus the 100% sub-gate | A.2 word drops (ledgered, gate-neutral) and A.4 `elided-known` explanations (count as loss), listed in the report |

The 100% sub-gate covers numbers, names, negations, scope qualifiers, modal strength and reason clauses; it refuses, it never warns. `removed-default` lines (standard and deep, prompt-shaped targets: a line that does not change behavior on the consumer model, such as "think step by step") sit outside the fact gate, and the verifier confirms each one or relabels it `lost`. Merged duplicates count as preserved. Explicitly authorized replacements are reported as requested changes, not loss.

## Smart Auto-Detection

With no flag, when the prompt asks for compression:
1. LLM-only files (`CLAUDE.md`, `.claude/rules/*.md`, `.claude/agents/*.md`, `.claude/skills/**/SKILL.md`, `KNOWLEDGE.*`, system prompts) -> deep.
2. `README.md`, `docs/`, API references, user-facing docs -> standard.
3. Unknown or mixed -> ask with mode options; confident -> tell the user "Selected mode: {mode} for {file} because {reason}".

| Context hint | Mode |
|--------------|------|
| "deep encode" | deep |
| Explicit target ("reduce by 70%") | a guide only; budgets and gates still bind |

## Mode-to-Rules Mapping

| Mode | Applies (`references/rules-review.md`) | Notes |
|------|----------------------------------------|-------|
| Light | C, T.6, D.1, R, P.1-P.4, L | Wording cleanup and exact-duplicate removal; no restructuring |
| Medium | C, T, S, D, R, P, L, V, and PQ on prompt-shaped targets | Balanced restructuring |
| Standard | Medium set + `references/standard-compression.md` | Delete first, then the filler table; docs keep their prose |
| Deep | Medium set + A.1-A.4 + `references/deep-compression.md` | Section weight table, block budgets, enumeration collapse, `removed-default` |

D.5 (cross-file dedup) runs in any mode on multi-file or folder runs; the D.6 wrong-merge guard applies wherever D.2, D.3 or D.5 run. PQ runs at medium and above on prompt-shaped targets only, never at light.

## Usage Examples

| Command | Description |
|---------|-------------|
| `/brewtools:text-optimize` | Optimize ALL: `CLAUDE.md`, `.claude/agents/*.md`, `.claude/skills/**/SKILL.md` |
| `/brewtools:text-optimize file.md` | Single file, medium mode |
| `/brewtools:text-optimize -l file.md` | Light mode: wording cleanup only |
| `/brewtools:text-optimize path1.md, path2.md` | Multiple files, one worker each, in parallel |
| `/brewtools:text-optimize -d agents/` | Directory: every `.md` file in the given mode |
| `/brewtools:text-optimize -s README.md` | Standard mode |
| `/brewtools:text-optimize -d CLAUDE.md` | Deep mode |
| `/brewtools:text-optimize -x CLAUDE.md` | Same as `-d` (max retired) |
| `/brewtools:text-optimize "super compress" file.md` | Prompt hint -> deep |

## Flow

Resolve target paths before printing the PLAN block. The skill runs every phase in the main conversation; a worker optimizes one file and is never the gate on its own work.

| Phase | Owner | Light | Medium | Standard | Deep |
|-------|-------|-------|--------|----------|------|
| 0 Snapshot | skill | yes | yes | yes | yes |
| 1 Analysis | Explore, or skill for one small file | no | yes | yes | yes + section weight table |
| 2 Draft | worker per file | yes (haiku) | yes | yes | yes |
| 3 Verify | guard, skill, verifier | guard | guard + skill review | guard + verifier | guard + verifier + probes |
| 4 Commit | skill | yes | yes | yes | yes |

**Phase 0: Preconditions + Snapshot (before any draft)**

Snapshots survive context compaction. Every `text-guard.sh` call is one command of its fence shape: unquoted script path, each value single-quoted, no `cd`, `VAR=`, `;`, `&&`, `|` or `$(…)`. The `allowed-tools` rule pre-approves exactly that shape; any other prompts. Run with Bash (`--allow-dirty` before the files only under the authorization below):

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh snapshot '<file>'...
```

Stop unless exit 0 and `RUN_DIR:` are printed.

| Guarantee | How |
|-----------|-----|
| Preconditions | Clean target `git status --porcelain` by default; dirty or non-git roots exit 3. `--allow-dirty` requires explicit authorization to edit the named targets; existing authorization suffices, preserve unrelated changes |
| Recoverable pre-state | Each target is copied byte for byte to `<RUN_DIR>/orig/<rel>` (`rel` = repo-relative path); `draft/` and `pins/` are created beside it |
| Pins | `<RUN_DIR>/pins/<rel>` lists target lines that tracked tests or scripts match literally; they stay byte-identical |
| Private by construction | The subtree is created under `umask 077` |
| Never committed | Default `RUN_DIR` = `<root>/.text-optimize/<YYYYMMDD-HHMMSS>/`; Git roots gain `.text-optimize/` in `.gitignore` if absent; non-Git roots create no ignore file |

Exits: `0` ok, `2` usage or state error, `3` precondition refused (nothing written).

**Phase 1: Analysis** (medium and above, skipped at light): one foreground `Explore` agent per file, all in one message, for folders, several files or a file over about 200 lines; the skill analyzes a single smaller file itself. Either way the analysis returns, per file: block classes (`verbatim`, `light`, `normal`, `rules-review.md` Block classes), counter-default tags, the consumer model from `model:` frontmatter (V.4), the imperative count (V.1), contradictions as `path:line` pairs (V.2), size flags (V.3), cross-file repeats for D.5, and for deep the section weight table (`deep-compression.md` §2). Contradictions go to the report for the owner; never resolve one.

D.5 is decided here, never by a worker: two writers each expecting the other to keep a fact would both delete it. List each cross-file repeat with one owning file and pointer text for the others, and send the list in every Phase 2 brief. No row -> the fact stays; D.6 applies (different scope, numbers or conditions are different facts).

**Phase 2: Draft**: one worker per file, all in one message. Every brief carries GOAL, ROLE, SCOPE, CONTEXT, CONSUMER and DONE, because a worker starts with an empty context. Model: `haiku` for light, `sonnet` otherwise. Spawn in the foreground (`run_in_background: false`): the next phase needs every result, and a background return starts a new turn where this skill's `allowed-tools` no longer apply.

```
Agent(subagent_type: "general-purpose", model: "sonnet", description: "text-optimizer: {rel}", run_in_background: false, prompt: "
WORKER: Read ${CLAUDE_SKILL_DIR}/agents/text-optimizer.md whole and follow it; unreadable -> stop, return `❌ worker prompt not loaded`.
TOOLS: Read, Write, Edit, Bash only; no Agent, Skill or WebFetch.
SKILL_DIR=${CLAUDE_SKILL_DIR}
RUN_DIR={RUN_DIR}
REL={rel}
GOAL: cut token cost of {rel} without losing a fact or changing behavior; {N} files run in parallel.
ROLE: draft writer for {rel} only. Siblings own the other {N-1} files; preserve their work.
SCOPE: read {RUN_DIR}/orig/{rel}; write only {RUN_DIR}/draft/{rel} and {RUN_DIR}/ledger/{rel}.md.
  The target, orig/, pins/ and every other path stay untouched; never run text-guard.sh.
CONTEXT: mode={mode}; Phase 1 findings={block classes, counter-default tags, consumer model,
  imperative count, contradictions, section weight table}; do not repeat the analysis.
  D.5 decision list={rows, or 'none: keep every cross-file fact where it is'}.
CONSUMER: the skill gates the draft (text-guard verify, verifier) and commits it; LLMs then read
  {rel}; keep headings that other files link to resolvable.
DONE: draft written, ledger written, self-check per mode; return the worker Return block.
agent-router: skip")
```

**Phase 3: Verify**

Step 1, mechanical gate, once per run over every file:

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh verify --run-dir '<RUN_DIR>' '<file>'...
```

It reads the pending draft (`SOURCE: draft`) and never writes; `SOURCE: target` means the worker wrote no draft, so that file goes to repair. Exit `0`: every guarded class survived. Exit `1`: findings print as `class:value`. `url`, `code`, `blk`, `fm` and `pin` findings always go to repair. `num`, `num+`, `path`, `kw`, `negcount`, `inl` and `neg` findings go to repair unless the verifier labels the fact `merged` or equivalent (`kept`); only then may commit ack them. A mechanical pass alone never proves equivalence. Exit `2`: snapshot or draft missing; stop and refuse, rerun from Phase 0.

Step 2, semantic gate. Medium: the skill reads `orig/` and the draft itself and checks the worker's self-check against them. Standard and deep: one fresh read-only verifier per file, all in one message:

```
Agent(subagent_type: "general-purpose", model: "sonnet", description: "verify: {rel}", run_in_background: false, prompt: "
GOAL: independently gate a rewrite before it replaces {rel}; you did not write it.
ROLE: verifier. Read only; do not edit, patch or improve either file.
SCOPE: in: ORIGINAL {RUN_DIR}/orig/{rel} and DRAFT {RUN_DIR}/draft/{rel}, both from disk. Out: every
  other path; do not read the worker's report or ledger, they are the thing under test.
CONTEXT: mode={mode}; gate {98% standard | 95% of (total - removed-default) deep} plus a 100% sub-gate
  on numbers, names, negations, scope qualifiers, modal strength and reason clauses. Merged
  duplicates and A.1/A.3 rewrites count as kept; A.4 `elided-known` counts as loss. Guard findings
  to label: {class:value list or none}. Deep adds deep-compression.md §7: per-claim qualifier,
  reference and exception columns, a stratified QA probe, the removed-default confirmation list, and
  a 3-5 scenario behavior probe when counter-default rules exist.
CONSUMER: the skill, which repairs, acks or refuses.
DONE: numbered atomic-claim inventory from ORIGINAL labelled kept/merged/removed-default/
  elided-known/lost/distorted, match %, sub-gate PASS|FAIL with the exact missing facts, a label for
  each guard finding, verdict PASS|FAIL.
agent-router: skip")
```

Step 3, repair. On a guard or verifier FAIL, spawn a fresh worker with the Phase 2 brief plus `REPAIR: patch only {findings}; keep every other byte of the draft identical`, then rerun Steps 1-2. The skill never patches a draft itself (no Edit, Write or scripted rewrite), so the writer and the gate stay separate. Rounds: light, medium and standard 1, deep 2. Still failing -> the file is refused: its draft stays in `RUN_DIR/draft/` uncommitted, the target is never touched, and the report lists the losses and suggests a lighter mode.

**Phase 4: Commit**

One call over every passing file; acks (`--ack '<class:value>'`, repeatable) go before the files:

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh commit --run-dir '<RUN_DIR>' '<file>'...
```

Commit is all or nothing: before writing any file it checks that each target still equals its snapshot, the gate passes on each draft after acks, and each draft is smaller. Any refusal (`COMMIT_REFUSED`, `NO_GAIN`) writes nothing, exit 1. Otherwise each target is replaced atomically with its mode kept, the draft removed and a commit record written (`COMMITTED`, exit 0). Exit 2 is a state error. Files tied by a D.5 row commit together or not at all; a refused file leaves the others of that row uncommitted too.

### Safe recovery

Undo a commit only with the user's authorization:

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh restore --run-dir '<RUN_DIR>' '<file>'
```

Restore runs only while the target still matches the commit record; otherwise `RESTORE_REFUSED`, exit 1, and the file is kept. After an outside repair of a committed file (for example convention-setup patching owned loss), `bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh checkpoint --run-dir '<RUN_DIR>' '<file>'` re-records the current bytes so a later restore stays allowed; never checkpoint someone else's edit to bypass a refusal.

| Outcome | Result |
|---------|--------|
| Guard and mode-specific semantic checks pass, commit exit 0 | Target replaced; report metrics |
| Confirmed loss after the repair rounds | File refused, target untouched; report match %, missing facts, lighter mode |
| Snapshot missing (exit 2) | Not accepted: rerun from Phase 0 |

Keep `<RUN_DIR>/`: name it in the final report for diffing (`orig/` against the target) or deletion.

## Iron Rules (All Modes)

| Rule | Detail |
|------|--------|
| Snapshot first | No draft without a Phase 0 snapshot and clean targets or explicit named-edit authorization; no editing straight from the prompt |
| Draft, then commit | Workers write only `<RUN_DIR>/draft/`; only `text-guard.sh commit` replaces a target |
| Refuse, don't warn | Repair confirmed loss or refuse the file; never commit a lossy draft with a warning |
| Preserve | Names, numbers, dates, URLs, file paths, versions, ports, sizes; CLI flags and options verbatim; model IDs byte-exact; thresholds, gates and percentages exactly as stated; negations, modal strength and reason clauses; at least one example per rule that has examples; scope qualifiers ("every section, not just the first") in every mode |
| Owned blocks | A block delimited by another tool's begin/end markers (e.g. `<!-- BEGIN brewcode:semble -->` .. `<!-- END brewcode:semble -->`) is owned by that setup, whose upgrade re-creates it: never compress, move, dedup or delete it, both marker lines included; report it as `managed by <setup>` |
| No encoding | No invented abbreviations, dictionary headers, priority labels, `!=` or `bc` as words, or arrows in prose (T.5, P.4) |
| Contradictions | Report conflicting rule pairs as `path:line` pairs; never resolve one (V.2) |
| Dedup | Accidental duplicates merged; a deliberate second copy only as a one-line end echo of an output constraint (D.4); merged facts count as preserved |

Count words, bytes and characters with `wc -w`, `wc -c` and `wc -m` and name the method; tokens need a named tokenizer, `chars/4` is a rough proxy. Ratios are guides, never results without measurement; facts beat ratio.

## Output Format

```markdown
## Optimization Report: [filename]

| Metric | Before | After | Change |
|--------|--------|-------|--------|
| Lines, words, bytes | X | Y | -Z% |
| Tokens (named tokenizer) or chars/4 rough proxy | X | Y | -Z% |
| Imperatives (V.1) | X | Y | |

Mode, verifier match % and sub-gate, repair rounds used, commit result.
Ledger: N merged, N removed-default (confirmed), N elided-known; acks: [class:value, verifier label].
Contradictions (V.2) and size flags (V.3): `path:line` pairs, for the owner.
Run dir: <RUN_DIR> (orig/ for diffing; delete when done).
```

## Anti-Patterns

`references/rules-review.md` § Rules Not Recommended.

## Notes

- Permissions: model-invocable, so `allowed-tools` pre-approves only the `text-guard.sh` rule. The skill alone calls the guard; workers never do. A `general-purpose` subagent this skill spawns is covered by the same rule (gate G1, probed live on CC 2.1.340). Draft and ledger writes into `<RUN_DIR>/` follow the session's permission mode by design; the default `RUN_DIR` sits outside `.claude/` because Claude Code treats every `.claude/` path as sensitive and denies Write/Edit there under acceptEdits even with allow rules (probed on CC 2.1.340). A `--run-dir` under `.claude/` brings that denial back.
