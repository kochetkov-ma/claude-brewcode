---
name: memory-sync-setup
description: "Generates a project-local /memory-sync skill that checks instruction files against the code and removes stale and duplicate facts."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge]"
allowed-tools: [Read, Edit, Bash, Agent, AskUserQuestion]
model: opus
license: MIT
---
<!-- brewcode-meta: version=6.16.1 content_version=6.16.0 generated_by=brewdoc:memory-sync-setup -->

# Memory Sync Setup

Writes one project skill, `.claude/skills/memory-sync/`: `SKILL.md`, four `references/*.md` and `scripts/verify.sh`. No hook, agent, rule or setting. `scripts/generate.sh` writes the files, you supply what only reading the project can tell. Never read the template or the references for that: they are copied as they are.

This setup never syncs memory itself. Asked to do so, point to `/memory-sync`.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status` if installed, else `install`. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one `AskUserQuestion` call before work, only if the answer changes what is
written; nobody to ask (`-p`, subagent) -> take the non-destructive reading and report the open point.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <project folder, emphasis>`.

Put a question last in the reply: calls planned beside it do not run. On `install` the rest of the prompt is the emphasis of the new skill. It may sharpen the order facts, duplicates, compression, never invert it.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | reports what is installed and what is behind | no |
| `install` | studies the project and writes the skill; refuses over an existing one | yes |
| `upgrade` | updates what is behind; text the project edited or removed stays that way | yes |
| `enable` / `disable` | renames the entry file so that `/memory-sync` appears or disappears; no byte changes | yes |
| `uninstall` | deletes the files of this setup and the last-sync state, keeps files somebody added | yes, destructive |
| `purge` | deletes the whole `.claude/skills/memory-sync/` folder | yes, destructive |

Removed aliases `init`, `on`, `off`, `reset`, `create`, `cleanup`: take `init` and `create` as `install`, `on` as `enable`, `off` as `disable`; for `reset` and `cleanup` ask which of `uninstall` and `purge` is meant.

Start every mode with this call. The other calls of `generate.sh` have the same form.

```bash
CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}" bash "${CLAUDE_SKILL_DIR}/scripts/generate.sh" status
```

`TARGET=` in its output is the project folder: the nearest folder from the session folder up to the Git top that holds the skill, else the session folder. Paths below count from it.

`❌` in the output of any call: show the line, fix the cause it names or stop. Never do by hand what a call refused.

## status

Report the verdict and each `DRIFT=` row with the mode that fixes it. Write nothing.

- `INSTALLED=no`: `install`. A `LEFT=` row means a broken install; `install` completes it.
- `INSTALLED=parked`: disabled, not missing. `enable` brings it back.
- `INSTALLED=own`: the project wrote this skill itself. No mode changes it. To use ours, the user moves that folder away and runs `install`.
- `FILE <name>=`: `outdated` (`upgrade` replaces it), `edited` (kept; an untouched `hard-sync.md` of an install without `refs_cksum` reads `edited` too), `missing` (`SKILL.md` names it, `upgrade` restores it), `dropped` (removed here, stays removed).
- `NOTE=` is information, not a drift.

## install

**1. Scan.** Run `generate.sh scan`. Then read `CLAUDE.md`, the rules and what else the table below needs; search with `rg` and `find`. Above about 100 surface files let read-only `Explore` agents, one per area, collect checkable facts. Give each `Agent` call `model: "opus"` and `run_in_background: false`: it waits in `-p` and the SDK and is ignored elsewhere. In a terminal the reports arrive as completion notifications, not in the `Agent` result: end the turn after the spawn and go on from the notifications. This skill's own `model` and tool approval end with that turn.

**2. Decide.** Four tables and up to four scalars; everything else the script derives.

| Decide | From | Goes to |
|---|---|---|
| Batches: disjoint groups of files with one owner | every file the scan lists except `.claude/skills/memory-sync/**`. Owner = the project agent for that area, else `general-purpose`. An agent the scan marks `(read-only)` cannot edit and never owns a batch | `ENUMERATION_BASH` |
| Verify-only files | `LINK` and `VENDOR-MARKED` rows, any file another tool or setup writes | flag `verify` and the reason in the batch comment |
| Memory homes | the memory dir and each per-agent store, also one born in a subfolder where a session ran | one batch per home, flag `nosplit` |
| Exclusions, each with its reason | `docs/**`, source code, secrets, `.claude/features/**` and other task state, build output, reports, worktrees | `EXCLUDED_TABLE` |
| Checkable facts | what the instruction files claim: paths, scripts, build aliases, lint rules, version pins, env-var names (never values), routes, migrations, test tiers, CI gates | `FACT_CATALOGUE` |
| House invariants | list below | `INVARIANTS_TABLE` |
| Memory dir | `MEMORY_DIR=` of the scan, in scope only if the user agrees; per-agent stores are a separate question | scalar `MEMORY_DIR`: `session` or `none`, never the path |
| Languages | which files may carry non-English trigger words; removing an intended one is a regression | scalar `LANGUAGE_POLICY` |
| Default branch | only when the scan says `UNDERIVABLE`: ask, never assume `main` | scalar `DEFAULT_BRANCH` |
| Emphasis | the rest of the prompt | scalar `FOCUS_EMPHASIS` |

Rows of `INVARIANTS_TABLE`, only those that exist here:
- frontmatter keys in use and where each belongs (in a rule Claude Code reads only `paths:`), `[DICT: ...]` headers, stamps and marker blocks that belong to another setup;
- numbered rule ids that other files cite by number: never renumber;
- hooks that react to memory edits, and commands to run after an edit (an index or a mirror to regenerate, tests that pin instruction text);
- checks this project's agents and skills must pass beyond the general audit;
- runtime seats: agents that a program spawns. Search `.claude/workflows/`, scripts and skills for `subagent_type`, `agent(` and the agent names. One row per seat, `<agent> <- <caller file>, <grep anchor>`, never a line number;
- the bar a new agent or skill must clear here, with the project's own precedents.

Every row names a real path, command and agent. Leave out a fact whose command does not run here today and list it in the report as not checkable.

**3. Ask** in one call, only what the scan and the files leave open: memory dir and per-agent stores in scope or not, `CONTRIBUTING.md` and `CONVENTIONS.md` as instructions or as documents for people, non-English trigger words intended or not, the default branch.

**4. Write** in one Bash call, because shell state does not last. `ENUMERATION_BASH` is plain shell without a fence that prints `batch<TAB>path<TAB>flag`; list files with `ls` and `find`, so that a new file is found by the next run, and spell arguments `${1}`, because a skill load replaces a bare one. The other three hold a whole table with its header line.

The skill is committed and runs in other clones and profiles, so no block holds a path of this machine. `verify.sh` sets `$MEMORY_DIR` for the enumeration to the memory dir of the session that runs it; a store in the profile is `"${CLAUDE_CONFIG_DIR:-$HOME/.claude}/agent-memory/<agent>"`.

```bash
B=$(mktemp -d) && echo "BLOCKS=$B" &&
cat > "$B/ENUMERATION_BASH.md" <<'BLOCK' &&
row() { while IFS= read -r p; do printf '%s\t%s\t%s\n' "${1}" "$p" "${2:-}"; done; }
# root: owner=general-purpose; verify-only: AGENTS.md, link into .codex/
ls CLAUDE.md app/CLAUDE.md | row root
ls AGENTS.md | row root verify
# rules-api: owner=backend-expert
find .claude/rules -name 'api-*.md' | sort | row rules-api
# rules-rest: owner=general-purpose
find .claude/rules -name '*.md' -not -name 'api-*.md' | sort | row rules-rest
# memory: owner=general-purpose
find "$MEMORY_DIR" -name '*.md' | sort | row memory nosplit
BLOCK
cat > "$B/EXCLUDED_TABLE.md" <<'BLOCK' &&
| Excluded | Reason |
|---|---|
BLOCK
cat > "$B/FACT_CATALOGUE.md" <<'BLOCK' &&
| Claim | How to verify (one command, short expected answer) |
|---|---|
BLOCK
cat > "$B/INVARIANTS_TABLE.md" <<'BLOCK' &&
| Invariant | Rule |
|---|---|
BLOCK
export LANGUAGE_POLICY='...' FOCUS_EMPHASIS='...' MEMORY_DIR='none' MEMORY_SYNC_BLOCKS="$B" &&
CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}" bash "${CLAUDE_SKILL_DIR}/scripts/generate.sh" emit
```

Keep the single quotes, so that nothing in a value runs, and write a `'` inside it as `'\''`. Leave out a scalar you have no value for: `emit` prints each value it used. An `OPEN:` row is a slot without a block file: replace it in the written `SKILL.md` with Edit.

**5. Check.** Run `generate.sh validate`, then the batch list with the new script. `DUP`, `GONE`, no `SNAPSHOT` line, or `MEMORY=none` with memory in scope: correct the block in the written `SKILL.md` and in the block file, run again.

```bash
B="<the BLOCKS path>"; V=.claude/skills/memory-sync/scripts/verify.sh
cd "${CLAUDE_PROJECT_DIR}" && OUT=$(bash "$V" inventory < "$B/ENUMERATION_BASH.md"); printf '%s\n' "$OUT" | grep -E '^(MEMORY=|DUP|GONE|SNAPSHOT)'
bash "$V" drop "$(printf '%s\n' "$OUT" | sed -n 's/^RUN=//p')"
```

Check by reading that every `owner=` is `general-purpose` or a `name:` from the scan's agent list: an invented agent breaks the first run.

**6. Report:** files, lines and batches from the `SNAPSHOT` row; owners; verify-only files and exclusions with reasons, `docs/**` first, because people expect it to be synced; number of facts and invariants; facts that cannot be checked; branch, memory dir, stores, languages, emphasis. Then how to run it: `/memory-sync` (facts of this conversation), `/memory-sync full`, `/memory-sync all "only rules"`, `/memory-sync branch`, `/memory-sync all hard`. Auto mode asks almost nothing during a sync; in acceptEdits choose "allow Claude to edit files in this project's .claude folder" at the first question; `claude -p` needs `--permission-mode auto`, else edits below `.claude/` are refused. `/memory-sync` works from the user's next message.

## upgrade

> **Scope (normative):** `upgrade` edits only this setup's owned paths: `.claude/skills/memory-sync/`. Any other change (application source, tests, docs, CI, mirrors, `CLAUDE.md`, rules, agents, other setups' files) is a defect to report, never to apply: the drift it finds there is the emitted `/memory-sync`'s job, run later by the user.

1. `generate.sh status`. Not installed, parked, own or no drift: say so and stop; nothing is written.
2. Snapshot:
   ```bash
   bash "${CLAUDE_SKILL_DIR}/scripts/scope-guard.sh" snapshot "<the TARGET path>" memory-sync-upgrade
   ```
3. Edit only what a drift row names. Never re-add other template text the project lacks.
   - `surface`: run `generate.sh scan` and correct the rows of the skill's own tables that name files which are gone or miss a new group of files. An older install has more than four tables; keep its layout.
   - `CONTRACT_MISSING=one-writer`: insert the output of `generate.sh section one-writer` after the verify phase, and change a sentence that contradicts it (an agent may delete its copy because the home is in another batch). In a body that does not use `verify.sh`, leave out steps 3 and 4 and the text after the END marker, let step 1 restore the fact from the `dedup_cross` row, and in step 2 search with `rg -nF`. A body that already leaves such duplicates to one writer needs only the `dedup_cross` field in its brief and step 2.
   - `the memory dir is a path of one machine`: in the lines it names replace that path, in the shell block with `$MEMORY_DIR`, in the sentence with "(of the session's profile)". A body that does not call `verify.sh inventory` sets it first in that block: `MEMORY_DIR=$(bash .claude/skills/memory-sync/scripts/verify.sh memory-dir)`. The same path anywhere else is the owner's text and stays. Name the old path in the report.
4. For files that are `edited` while `content_version` is behind, ask once and name the files in the question: keep yours (default), take the shipped file, or see the diff (write it to a file outside the repository, then ask again with its path and a summary in the question). Say there that an old `memory-guide.md` lacks the one-writer rule: two batches can each delete their copy of one fact. Only for "take the shipped file" copy it over.
5. Run `generate.sh restamp`, then `generate.sh validate`, then the check. A ❌ or an `OUTSIDE` row: stop and report it as a defect of this run.
   ```bash
   bash "${CLAUDE_SKILL_DIR}/scripts/scope-guard.sh" check "<the TARGET path>" memory-sync-upgrade .claude/skills/memory-sync/
   ```
6. Report each file or section that changed and why, then the `REF` rows as printed. `REF KEPT` and `REF DROPPED` are the project's decisions, not failures.

To take the whole new text instead: `uninstall`, then `install`. The same for an install older than 5.0.

## enable, disable

Run the mode; the request is the consent. The change counts in this session, in bare mode in the next one.

## uninstall, purge

List the files with `find "<the TARGET path>/.claude/skills/memory-sync" -type f`, then ask once and name their number. `uninstall`: edits to our files are lost, added files stay. `purge`: nothing can be recovered outside Git. Offer the other of the two and cancel. Run only the confirmed mode, then report its `REMOVED` and `KEPT` rows.
