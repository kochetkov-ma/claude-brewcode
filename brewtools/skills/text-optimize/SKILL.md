---
name: text-optimize
description: "Optimizes text, docs and LLM prompts (CLAUDE.md, rules, agent/skill files) for token efficiency in place, snapshot-backed, without losing facts. Use when asked to optimize, compress or cut tokens of named files. Triggers - optimize, reduce tokens, compress, сожми, оптимизируй."
user-invocable: true
disable-model-invocation: false
argument-hint: "[prompt] [standard (people read it)|deep (only models read it)] [auto] [max] [--to-en] [files or folder]"
allowed-tools: [Read, 'Bash(bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh *)', Agent, AskUserQuestion]
license: MIT
---

# Text Optimizer

Makes files cheaper to load: `standard` for a file that people read, `deep` for one that only models read. Workers edit copies, you review the diff, and only `text-guard.sh commit` writes a target.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else, for each file, `deep` if only models read it, `standard` if people do. The rest is input: take targets and options from it.
At most one `AskUserQuestion` call before work, only if the answer changes what is written. Never guess a destructive mode: ask.
`auto`, or the same by meaning ("ask nothing"), or no `AskUserQuestion` tool -> no question at all: take the answer you would
recommend, finish the work, end the report with `Decided for you:` and `Open:`. A destructive mode still needs the user's yes, and `auto` is none: without it delete nothing.
Fired by Claude mid-task (`Skill` tool), `args` is the prompt. `-s`, `-m` and "medium" mean `standard`, `-d` means `deep`.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <targets and options>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `standard` | README, docs: keeps headings, flow and teaching examples | yes |
| `deep` | CLAUDE.md, AGENTS.md, rules, agents, skills, prompts: keeps those only where something links to them or a rule needs them | yes |

Size, by meaning too ("force", "as small as possible"): `max` = also files marked `SEEN` or `SMALL`, and cuts under 3%; the report says so.

`--to-en`, only when the prompt asks for it, also translates Russian instruction prose to English. `continue <RUN_DIR>` goes straight to Verify with every file of that run.

Every `text-guard.sh` call is one command in the shape of the blocks below: unquoted script path, each value in single quotes, no `cd`, `VAR=`, `;`, `&&`, `|` or `$(…)`. The `allowed-tools` rule pre-approves exactly that shape; any other prompts. Exit 2 is a usage or state error: do what its line says or stop.

## Scan

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh scan '<file>'...
```

Read-only. The script takes existing files only: for a folder list its `.md` files first, for a symbolic link name the real file.

`unfinished <RUN_DIR>`: a draft nobody committed. Offer to `continue <RUN_DIR>` without a new worker (recommended), or a new run.

Drop files marked `SEEN`. Stop when no file is left or `TOTAL:`, which leaves those out, says `SMALL`. `max`, "again", `--to-en` and a size target such as "cut it by half" override both. A run that stops here prints only one of the first two lines and then the third:

- `Nothing to gain: <file> was processed in run <date>, <N>% of it is new since. Say "again" to run it anyway.`
- `Nothing to gain: <N> bytes in total; under 4,000 an agent usually costs more than it saves. Say "max" to run it anyway.`
- `A larger saving needs your decision: move "<largest section>" (<bytes>) to a file that is read on demand.`

No target: started by Claude -> stop with "no target"; typed by the user -> scan `CLAUDE.md`, `AGENTS.md` and `.claude/{rules,agents,skills}/**/*.md`, then ask which files, with the result in the question; recommended: all that are neither `SEEN` nor under 4,000 bytes.

## Phase 0: Preconditions + Snapshot

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh snapshot '<file>'...
```

Go on only after exit 0. `DRAFT:` is the copy of a `FILE:` that a worker edits; `orig/` holds the original under the same neutral name.

Exit 3, nothing written: a target has uncommitted changes, or Git holds no copy of it. Put `--allow-dirty` before the files only when the prompt carries it or the user agreed for these files. `auto` is no agreement: go on with the other files and name these under `Open:`.

## Draft

Put related files into batches of up to 80 KB or 6 files; a bigger file goes alone. Do not read the targets yourself. Start one worker per batch, all in one message, then go to Waiting for workers.

Name an owner in the briefs in two cases. `REPEAT` row between two batches -> the file that is always loaded together with the other. `LINK` row, a banner that says one target replaces or wins over another -> the winner. In doubt no owner: the text stays, and the report names the possible saving.

```
Agent(subagent_type: "general-purpose", model: "{sonnet | opus if a file is deep}", description: "text-optimizer: {i}/{n} {first rel}", run_in_background: false, prompt: "
WORKER: Read with the Read tool, never `cat`: first ${CLAUDE_SKILL_DIR}/agents/text-optimizer.md, whole, and follow it; unreadable -> stop, return `❌ worker prompt not loaded`.
GOAL: make the files below cheaper to load; no fact is lost, no reader acts differently.
RUN_DIR: {RUN_DIR}
FILES: {FILE and DRAFT rows of these files}
MODE: {standard | deep, per file if they differ}, to-en={on | off}, force={on for `max` | off}
SCAN: {SECTION and REPEAT rows of these files}
OWNERS: {repeat | owner file; `file: replaced by owner, orig/ path of the owner`; or none: what another batch also says stays}
CONSUMER: the skill reviews and commits your drafts; then {who reads the files}.
DONE: drafts edited, Return block sent. {n} batches run at the same time; touch only yours.
agent-router: skip")
```

## Waiting for workers

Result says `Async agent launched successfully` -> end the turn and go on when every agent has reported: one notification per worker, in any order. Else the call waited: go on at once; the report stands in the result or, in auto mode, in the message of the agent that the result names.

- Reports missing -> end the turn with `Waiting: {k} of {n} reported. RUN_DIR: {RUN_DIR}`. Do not poll, sleep or read drafts.
- A notification names its batch: `Agent "text-optimizer: 2/3 {rel}" finished`. One batch can notify twice, so count batches. Still missing -> the same line again, end the turn.
- All reported -> first print `All {n} reported. To go on later: /brewtools:text-optimize continue {RUN_DIR}`: a "No" to the next call stops you. Then take the next step once, for all files of the run.
- A worker that failed, was stopped or returned no result line for a file (`REL: before -> after bytes` or `REL: DENSE`; a verifier: PASS or its losses) counts as reported. Leave its files out of every later step and name them in the report.
- The approval of guard calls ends with the turn that started the skill, so the user may be asked. Refused -> stop, no retry and no other way; report that the targets are untouched, and the line above.

## Verify

Every file DENSE -> go to Report. Else one call for the whole run:

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh verify --run-dir '<RUN_DIR>'
```

Files left out -> name the remaining ones after the run folder, here and below as printed on their `FILE:` line. Exit 1 only means that there are findings.

## Review

`DIFF:` rows up to 30 KB in total: read the diffs yourself, `orig/` only around a hunk. More: one verifier per 100 KB of diff, all in one message, then Waiting for workers again.

```
Agent(subagent_type: "general-purpose", model: "sonnet", description: "verify: {i}/{n} {first rel}", run_in_background: false, prompt: "
GOAL: find what a rewrite lost before it replaces {files}.
SCOPE: read-only: Read tool, never `cat`; Bash one plain command. Read {DIFF paths}; open the file of that name in orig/ or draft/ only around a hunk.
CONTEXT: a removed line is fine when everything it says stands elsewhere for the same reader, or it is history, default behavior, an impossible case or a repeated example. A mark that says who ruled and when is never history, nor is a rejected option with its reason. Check what the guard cannot see: must/should/may, only and other scope words, before/after, conditions, exceptions, swapped values, table cells, links, plain file names, translations; then numbers, names, negations, reasons. MOVED rows: {rows | none}: is that file always loaded with this one?
CONSUMER: the skill puts back what you list.
DONE: per file PASS, or `orig line | lost or changed fact | words to put back`. No list of kept facts.
agent-router: skip")
```

Your own review follows the same CONTEXT, also after `GATE: PASS`. Judge every finding by the diff: `join` (a line glued to the one before it, or the last line break gone) -> put the line break back, and a blank line lost before `---` or after a list too; `code+` (altered fence), `blk` (marked block), `fm` (frontmatter) and `pin` (line a test or script matches) are never accepted, the original goes back; any other is accepted when the removed line behind it is fine. `WARN: headings` -> search the repository for `<file>#` of each dropped heading.

Before Commit each dropped item, from the diff and the workers' lists, needs the reason the report will give: where it still stands, or one from CONTEXT. What has none, even one word, is a real loss. A real loss -> put the original words back into its `DRAFT:` file with Edit and call Verify again. A second failure -> leave the file out; its draft stays.

## Commit

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh commit --run-dir '<RUN_DIR>' --accept '<rel>=<hex>' '<rel>'...
```

Name only files that changed and passed. `--accept` repeats the last `ACCEPT:` token of each reviewed file that has findings. Files tied by an owner row commit together or not at all.

Exit 1 wrote nothing; `COMMIT_REFUSED` and `NO_GAIN` name file and reason. Leave that file and those tied to it out, commit the rest; `token does not match` -> first Verify the rest again.

Undo a commit only when the user asks. `RESTORE_REFUSED` -> leave the file as it is.

```bash
bash ${CLAUDE_SKILL_DIR}/scripts/text-guard.sh restore --run-dir '<RUN_DIR>' '<rel>'
```

## Report

At most 12 lines: bytes before -> after per file, every dropped item with that reason, contradictions as `path:line` pairs, files left out and why, possible savings that need a decision, the two largest sections worth moving, the run folder with the originals.

A size target that the cuts do not reach -> name the sections whose removal would reach it, and cut them only on the user's word.

## Notes

- Permissions: model-invocable. `allowed-tools` pre-approves the script and reading; because of it a start by Claude asks outside auto mode, and `-p` refuses it there. Workers' edits in the run folder follow the session's permission mode; for targets outside the session's folder `/add-dir` theirs first. Targets under `.claude/`, protected from the model's own edits, are written by `text-guard.sh commit`, because the user called the skill on them.
