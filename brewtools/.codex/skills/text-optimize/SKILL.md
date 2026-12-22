---
name: text-optimize
description: "Optimizes text, docs and LLM prompts (AGENTS.md, rules, agent/skill files) for token efficiency in place, snapshot-backed, without losing facts. Use when asked to optimize, compress or cut tokens of named files. Triggers - optimize, reduce tokens, compress, сожми, оптимизируй."
---

# Text & File Optimizer

Makes files cheaper to load without losing a fact. Workers edit copies, you review the diff, and only `text-guard.sh commit` writes a target. Repeats and dead history give the savings, wording almost none: a careful file loses 0-10%.

## Codex runtime

This section wins over the text below.

- `<skill-directory>` is the folder of this file, `<arguments>` the user's request. Put the real values in before you run a command, a path with spaces in quotes.
- Read and Bash mean shell commands, Edit and Write mean `apply_patch`, Agent means `spawn_agent`, WebFetch means web access.
- Where the text starts workers, it asks for subagents: one `spawn_agent` call per brief, with the whole brief as the message, `fork_turns` "none" and no `agent_type`; leave out parameters the tool does not have. Then call `wait_agent` until every worker has reported, and only then go on or finish. No `spawn_agent` here: follow the briefs yourself, one after the other, and say so in the report.
- A question goes to the main chat and waits for a real answer: silence, elapsed time and tool errors are not approval. Approval already given for the same scope stays valid.

## Prompt contract

`<arguments>` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `deep` if only models read the files, `standard` if people do. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one main-chat question before work, only if the answer changes what is
written; nobody to ask (`codex exec`, subagent) -> take the non-destructive reading and report the open point.
Started by Codex mid-task, the request is the prompt. `-s`, `-m` and "medium" mean `standard`, `-d` means `deep`.

Before the first write print once, values in the user's language:

```
PLAN — brewtools:text-optimize
INPUT:  <prompt verbatim, or "(empty)">
MODE:   <mode> — <explicit | meaning | default>
SCOPE:  <targets and options>
DO:     <2-5 steps>
RESULT: <what the user ends up holding>
```

| Mode | What it does | Mutates? |
|---|---|---|
| `standard` | for files people read (README, docs): keeps headings, flow and teaching examples | yes |
| `deep` | for files only models read (AGENTS.md, rules, agents, skills, prompts): keeps those only where something links to them or a rule needs them | yes |

`--to-en` also translates Russian instruction prose to English, only when the prompt asks for it. `continue <RUN_DIR>` goes straight to Verify with every file of that run.

Every `text-guard.sh` call is one command in the shape of the blocks below: unquoted script path, each value in single quotes, no `cd`, `VAR=`, `;`, `&&`, `|` or `$(…)`. Exit 2 is a usage or state error: do what its line says or stop.

## Scan

```bash
bash <skill-directory>/scripts/text-guard.sh scan '<file>'...
```

It writes nothing and prints each `FILE:` with its bytes and last run, its largest `SECTION` rows, then `REPEAT` rows and `TOTAL:`. A folder means its `.md` files.

Drop files marked `SEEN`. Stop when no file is left or `TOTAL:`, which leaves those out, says `SMALL`; "again" or "force" in the prompt overrides both. A run that stops here prints no PLAN, only one of the first two lines and then the third:

- `Nothing to gain: <file> was optimized in run <date>, <N>% of it is new since.`
- `Nothing to gain: <N> bytes in total; under 4,000 an agent costs more than it saves.`
- `A larger saving needs your decision: move "<largest section>" (<bytes>) to a file that is read on demand.`

No target: started by Codex -> stop with "no target"; typed by the user -> scan `AGENTS.md` and `{.codex/rules,.codex/skills,.agents/skills}/**/*.md`, show the result and ask which files.

## Phase 0: Preconditions + Snapshot

Print PLAN, then:

```bash
bash <skill-directory>/scripts/text-guard.sh snapshot '<file>'...
```

Go on only after exit 0 and a `RUN_DIR:` line. The run folder holds `orig/`, `draft/` (starts as a copy of `orig/`) and `pins/`; Git ignores it.

Exit 3: a target has uncommitted changes, or Git holds no copy of it; nothing was written. Put `--allow-dirty` before the files only when the prompt carries it or the user agreed for these files.

## Draft

Put related files into batches of up to 80 KB or 6 files; a bigger file goes alone. Do not read the targets yourself. Start one worker per batch, all in one message, then go to Waiting for workers.

A `REPEAT` row between two batches: when one file is always loaded together with the other, name it the owner in both briefs; no owner -> the text stays in both.

```
spawn_agent(task_name: "text_optimizer_{i}", message: "
WORKER: Read <skill-directory>/agents/text-optimizer.md whole and follow it; unreadable -> stop, return `❌ worker prompt not loaded`.
GOAL: make the files below cheaper to load; no fact is lost, no reader acts differently.
RUN_DIR: {RUN_DIR}
REL: {one path per line}
MODE: {standard | deep}, to-en={on | off}
SCAN: {FILE, SECTION and REPEAT rows of these files}
OWNERS: {repeat | owner file, or none: what another batch also says stays}
CONSUMER: the skill reviews the diff of your drafts and commits them; then {who reads the files}.
DONE: drafts edited, Return block sent. {n} batches run at the same time; touch only yours.")
```

## Waiting for workers

Stay in this turn and call `wait_agent`: the reports come one per worker, in any order.

- Reports missing -> call `wait_agent` again. Do not read drafts.
- One batch can report twice, so count batches.
- All reported -> take the next step once, for all files of the run.
- A worker that failed, was stopped or returned no result line for a file (`REL: before -> after bytes` or `REL: DENSE`; a verifier: PASS or its losses) counts as reported. Leave its files out of every later step and name them in the report.
- A guard call is refused -> stop, no retry and no other way: the targets are untouched. Report RUN_DIR and that `$brewtools:text-optimize continue {RUN_DIR}` goes on from Verify.

## Verify

Every file DENSE -> go to Report. Else one call for the whole run:

```bash
bash <skill-directory>/scripts/text-guard.sh verify --run-dir '<RUN_DIR>'
```

Files left out -> name the remaining ones after the run folder, here and below as printed on their `FILE:` line. The call prints per file `SIZE:`, `DIFF:` with path and bytes, its findings as `class:value`, `MOVED:` rows and an `ACCEPT:` token. Exit 1 only means that there are findings.

## Review

`DIFF:` rows up to 30 KB in total: read the diffs yourself, `orig/` only around a hunk; you did not write them. More: one verifier per 100 KB of diff, all in one message, then Waiting for workers again. Losses hide in large diffs, small edits rarely have any.

```
spawn_agent(task_name: "verify_{i}", message: "
GOAL: find what a rewrite lost before it replaces {files}; you did not write it.
SCOPE: read-only. Read {RUN_DIR}/diff/{rel}.diff; open orig/ or draft/ only around a hunk.
CONTEXT: a removed line is fine when the same fact stands elsewhere for the same reader, or it is history, default behavior, an impossible case or a repeated example. Check numbers, names, negations, conditions, exceptions, scope words, must/should/may strength, reasons. MOVED rows: {rows | none}: is that file always loaded with this one?
CONSUMER: the skill puts back what you list.
DONE: per file PASS, or `orig line | lost or changed fact | words to put back`. No list of kept facts.")
```

Your own review follows the same CONTEXT. Judge every finding by the diff: `code+`, `blk`, `fm` and `pin` can never be accepted, there the original goes back; any other is accepted when the removed line behind it is fine. After `--to-en` check each translated negation and modal: the guard counts English words only.

A real loss -> put the original words back into `<RUN_DIR>/draft/<rel>` with Edit and call Verify again. A second failure -> leave the file out; its draft stays.

## Commit

```bash
bash <skill-directory>/scripts/text-guard.sh commit --run-dir '<RUN_DIR>' --accept '<rel>=<hex>' '<rel>'...
```

Name only files that changed and passed. `--accept` repeats the last `ACCEPT:` token of each reviewed file that has findings. Files tied by an owner row commit together or not at all.

Exit 1 wrote nothing: `COMMIT_REFUSED` (findings not accepted, or the user changed the target meanwhile) or `NO_GAIN`. Leave the named file and the files tied to it out, commit the rest.

Undo a commit only when the user asks. `RESTORE_REFUSED` means that the file was changed after the commit and stays as it is:

```bash
bash <skill-directory>/scripts/text-guard.sh restore --run-dir '<RUN_DIR>' '<rel>'
```

## Report

At most 12 lines: bytes before -> after per file, every dropped item with its reason, contradictions as `path:line` pairs, files left out and why, the two largest sections worth moving, the run folder (`orig/` holds the originals; the next scan reads it).

The prompt names a target such as "cut it by half" and the cuts do not reach it -> report the result, name the sections whose removal would reach it, and cut them only on the user's word.
