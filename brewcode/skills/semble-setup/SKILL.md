---
name: semble-setup
description: "Installs, audits, repairs, updates, enables, reindexes or removes the semble_code semantic code-search MCP for a project. Triggers: semble, semantic code search, semble status, настрой semble, статус semble, переиндексируй, удали semble."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall|purge|reindex|optimize|resume] [--unattended]"
allowed-tools: [Read, Bash, AskUserQuestion]
model: opus
license: MIT
---

# Semble

> Lifecycle router for `semble_code`, a semantic repository-search MCP server (pin, scope, corpus, cache: Constants). It resolves the mode, prints state before touching anything, and delegates every mutation to `scripts/`.

## Prompt contract

`$ARGUMENTS` is one free-form RU/EN prompt; mode tokens and flags may sit anywhere in it.

1. Mode: strip the flags `--unattended` and `--force` first. An explicit mode token wins outright; else the most distinct whole-word keyword hits, longest phrase first: a matched phrase consumes its words (`references/intent-routing.md`). Tie with a destructive mode -> `AskUserQuestion`; with `status` -> `status`; of two mutating modes -> the keyword that comes first. No hit or empty -> `status`. Own rule: `phase == awaiting_reload` and no mode named -> `resume`.
2. Scope: always the current project root and the active Claude Code profile (Constants); the prose only routes.
3. Ask: at most ONE bundled `AskUserQuestion` (max 4 questions, intent-routing rule 5) before the first write, only when the answer changes what gets written. A later destructive or permission decision (purge text, CLAUDE.md line removal, rule replacement) keeps its own gate. `status` and `--unattended` ask nothing.

Print once, before Step 0. Unknown checkpoint state -> label the mode provisional and include the Step 1 probe in DO; Step 2 refines it with one short update, never a second PLAN.

```
PLAN — brewcode:semble-setup
INPUT:  <arguments verbatim, or "(empty)">
MODE:   <resolved mode> — <explicit | matched keyword: X | default | checkpoint resume | no keyword matched>
SCOPE:  <project root, cache dir, MCP scope, pinned semble version>
DO:     <2-5 imperative bullets — the steps this mode actually runs>
RESULT: <what the user ends up holding: MCP registration, rule + hooks, warm index, report>
```

Two tools, once wired (exact names, never a wildcard): `mcp__semble_code__search` (find code by intent, behavior or name) and `mcp__semble_code__find_related` (neighbors of a KNOWN location, after a useful seed). Both require `repo` (absolute project root or explicit `https://`/`http://` git URL, never inferred) and accept optional `content=code|docs|config|all` (default: the registered corpus). Results carry `file_path`, `start_line`, `end_line`, `score`, optional `content`; no `line` field. Defaults `top_k=5`, `max_snippet_lines=10`.

Routing, wherever this skill or its report states it: intent/behaviour -> semble; symbol definitions, references, call graphs -> LSP; literals, regexes, paths, exhaustive counts -> `rg`. Honest limits (state them, never oversell): `references/output-contract.md`.

<instructions>

## Constants

| Const | Value |
|-------|-------|
| MCP server name | `semble_code` |
| Pin | `'semble[mcp]==<pin>'`, always single-quoted (`zsh` globs `[ ]`). `<pin>` = `SEMBLE_PIN_VERSION`, set only in `scripts/lib/semble-common.sh`; status prints it as `.pin.approved` |
| Scope | MCP registration: per Claude Code profile, `user` scope in that profile's config file (CLI default is `local`; `-s user` is mandatory). Hooks, rule and state: per project. The default profile's file is `~/.claude.json`, addressed only with `CLAUDE_CONFIG_DIR` unset: set to `~/.claude`, Claude Code reads `~/.claude/.claude.json` instead |
| Corpus | `SEMBLE_CONTENT_ARGS` in `scripts/lib/semble-common.sh`: the server/CLI `--content` argv, passed verbatim so both select `index-code-config-docs`. Never copy the token list into a new invocation |
| `alwaysLoad` | `true`, written by `add-json` only (`claude mcp add` has no flag); without it the tools stay deferred behind `ToolSearch` |
| Shared cache root | macOS `$HOME/Library/Caches/semble-code` · Linux `${XDG_CACHE_HOME:-$HOME/.cache}/semble-code` — one root for every project and profile |
| State file | `<projectRoot>/.claude/semble/state.json` |

References — read only the one you need:

| File | When |
|------|------|
| `references/intent-routing.md` | **always** — routing table, resolution algorithm, mode -> script routing |
| `references/output-contract.md` | **always** — report template, verbatim; honest limits; reading the Step 1 status JSON |
| `references/mcp-and-cache.md` | MCP detection states, exact registration commands, cache layout |
| `references/language-coverage.md` | suffix -> bucket, and what is uncovered |
| `references/project-agent-migration.md` | how project agent frontmatter is patched |
| `references/install-chain.md` | `install`, `upgrade`, `resume` — before Step 3 / Step 4: probe keys, script behaviour, guidance parts |
| `references/removal.md` | `uninstall`, `purge` — before the flavour question |

## Step 0 — Resolve the skill directory

Line 1 holds the dollar-brace `CLAUDE_SKILL_DIR` and `CLAUDE_PROJECT_DIR` tokens, substituted into the text at load (not environment variables; any other spelling is never substituted), and the active profile dir `C`. Line 2 falls back to the newest copy in THIS profile's plugin cache (leaf `semble-setup` or pre-rename `semble`). Without the project token the scripts fall back to the git toplevel, whose `settings.json` a session started in a subdirectory never loads. Line 3 warns only when line 2 ran (empty token): a substituted skill dir of a marketplace install lies in the cache too. Copy lines 1-2 unchanged to the top of every later block: a new Bash call inherits nothing.

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
[ -n "${CLAUDE_SKILL_DIR}" ] || case "$SD" in "$C"/plugins/cache/*) echo "⚠️  SD came from the plugin CACHE, not \$CLAUDE_SKILL_DIR — assets may be older than the marketplace HEAD" ;; esac
test -d "$SD/scripts" && test -f "$SD/scripts/semble-status.sh" && echo "SD=$SD" && echo "✅" || echo "❌ FAILED — skill dir unresolved: SD='$SD'"
```

> **STOP if ❌** — the plugin cache is incomplete. Run `/brewtools:plugin-update` (or `claude plugin update brewcode@claude-brewcode`) and retry.
> The ⚠️ line means no substitution happened (body run outside skill mode): print `SD` and its version directory in the report; the cache can install older hook assets over newer ones.

## Step 1 — STATUS FIRST, in every mode, before any decision

Read-only: `semble-status.sh` writes nothing under the project, the cache root or the profile's `settings.json`. Say once the side effects of the tools it calls: `claude mcp get semble_code` (only when registered) may touch the CLI's own `.claude.json` / statsig files; `uvx --from '<pin spec>' semble --version` is a network fetch on a cold uv cache (slow, fails offline, installs nothing).

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
bash "$SD/scripts/semble-status.sh" --section all --json; RC=$?
echo "RC=$RC"
[ "$RC" -eq 0 ] && echo "✅" || echo "❌ FAILED"
```

> **STOP if ❌** — no report = broken scripts or unsupported platform. Report the raw output; change nothing.

Read `.verdict`, `.state.phase`, `.state.enabled`, `.mcp.state`, `.mcp.scopes`, `.cache.staleness`, `.guidance`, `.agents.summary`, `.prereq`, `.nextStep`. An `{"error": ...}` section is reported unknown; it never suppresses the rest. `.versions`, retired hooks, `.guidance.permissionsWired`, an errored `guidance` probe: `references/output-contract.md` (Reading the Step 1 status JSON). On `partial`, `.nextStep` already names the owner:

| `partial` because | `.nextStep` |
|-------------------|-------------|
| only `warm`/`smoke` unrecorded and/or the index variant missing | `resume` (warm builds it) |
| absolute-path hook rows (`.guidance.absoluteCount`), agents needing a patch, a stale rule stamp | `upgrade` |
| a hand-edited rule at an old or missing `content_version` (`.guidance.ruleStampStale`) | the user's review, as Step 3.2b says; never plain `upgrade` |
| a floating upstream `semble` server beside a correct `semble_code` | the user's `claude mcp remove semble -s <scope>`; never `install` (it changes nothing there) |
| missing MCP, hooks, rule, permissions or install steps | `install` |

Keep this JSON as the immutable **Before** snapshot; never refresh it after a mutation.

## Step 2 — Resolve the mode

Apply the Prompt contract and `references/intent-routing.md` literally, now with the real `.state.phase`. A backup or `--yes` is never user consent. Print **Detection**/**Before** from the saved JSON before any mutation.

Mode `status`, or everything `ready` with a vague intent: print the report and **stop** — no re-install, no question chain.

Each mode's script chain: `references/intent-routing.md` (Mode -> script routing). Exit codes: `0` ok · `1` hard failure (earlier writes may survive, no rollback) · `2` bad usage · `3` recoverable precondition/conflict/skipped verification · `4` confirmation required. Read each script's JSON and record the actual changed/failed/skipped surfaces.

## Step 3 — `install` chain (also the repair path)

State exact commands and paths first, then run the blocks in order; stop at the first ❌.

### 3.1 Prerequisites — one hard gate (`uv`), one soft gate (`coreutils`)

`semble-install.sh all` runs `check -> uv -> coreutils -> semble`. `brew install uv` is a **hard** gate (exit `4` = confirmation required, `3` = no brew, `1` = failed); `brew install coreutils` (-> `gtimeout`) is **soft**: missing `--yes` or `brew`, a failed brew, `SEMBLE_NO_NETWORK`, `SEMBLE_DRY_RUN` stay a *note*, never a non-zero exit. `uv` comes only from `brew`, the pin from `uvx`; narrating a plan is not a gate. Default is uvx-ephemeral (no `uv tool install`: a `semble` on `PATH` blocks on a bare call). Decide from the probe JSON, never `RC` alone (keys: `references/install-chain.md`, 3.1).

One block, three uses — set the `ARGS` array to the row's parenthesised list verbatim (one word per argument: zsh never word-splits a string), set `OK_RC`, run it:

| Use | `ARGS` | Accept `RC` | Then |
|-----|--------|-------------|------|
| 3.1a probe (nothing installed) | `(all --json)` | `0`, `3`, `4` | `0`: go to 3.1d · `3` (no brew): print `curl -LsSf https://astral.sh/uv/install.sh \| sh` without running it, stop · `4`: 3.1b |
| 3.1c after an explicit `Install` | `(all --yes --json)` | `0`, `3` | `3`: print the 3.1a fallback, stop · else record `.timeout.coreutils.status` in `Actions` (`installed` -> changed, else skipped with its `reason`), go to 3.2 |
| 3.1e coreutils after an explicit `Install` | `(coreutils --yes --json)` | `0` (every path, a failed brew included) | not a stop: record as in 3.1c, go to 3.2 |

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
ARGS=(all --json)   # 3.1a; 3.1c: (all --yes --json); 3.1e: (coreutils --yes --json)
OK_RC="0 3 4"       # 3.1a; 3.1c: 0 3; 3.1e: 0
bash "$SD/scripts/semble-install.sh" "${ARGS[@]}"; RC=$?
echo "RC=$RC"
case " $OK_RC " in *" $RC "*) echo "✅" ;; *) echo "❌ FAILED" ;; esac
```

> **STOP if ❌** — exit 1/2: report the raw output (3.1a: nothing was installed).

**3.1b — ask, only on 3.1a `RC=4`.** Print the probe's `.commands` verbatim (example: `references/install-chain.md`, 3.1b), then one `AskUserQuestion`, bundled with known MCP scope/repair choices: *"Run these Homebrew installs now?"* — `Install` (-> 3.1c) / `Cancel` (nothing runs; print the 3.1a fallback, report `Actions -> skipped: brew install uv (declined)`, end). Say that `brew install` writes to the machine outside this project and that `coreutils` is optional.

**3.1d — the coreutils offer, only after 3.1a `RC=0`.** First matching row wins:

| # | Condition (from the 3.1a JSON) | Action |
|---|--------------------------------|--------|
| 1 | `.timeout.backend != "none"` | Print `timeout: <backend> <path> — sc_timeout is bound by a binary.` -> 3.2 |
| 2 | `.timeout.backend == "none"` **and** `.timeout.coreutils.status == "needs_confirmation"` **and** `.brew.present == true` | Ask in the bundled question: *"Install `coreutils` for `gtimeout`? Optional — `sc_timeout` is already bounded by a bash watchdog."* `Install` -> 3.1e; `Skip` -> `Actions -> skipped: brew install coreutils (declined)` |
| 3 | `.timeout.backend == "none"` **and** `.brew.present == false` | Print `no brew — gtimeout cannot be installed; sc_timeout keeps its bash watchdog (still bounded).` -> 3.2 |
| 4 | anything else (`skipped` / `failed` / dry / no-network) | Print `.timeout.coreutils.reason` -> 3.2 |

### 3.2 Register the MCP server

`semble-mcp.sh detect` returns one state with a fixed response; read `references/mcp-and-cache.md` before acting on anything but `absent`. `add`/`repair` write the active profile's config file only (Constants, Scope).

| State | Action |
|-------|--------|
| `absent` | `MCP_ACTION=add` |
| `correct` | `MCP_ACTION=add`: no MCP mutation, `add` only refreshes the project checkpoint (`references/install-chain.md`, 3.2) |
| `stale_args` | show the before/after diff, confirm once, `MCP_ACTION=repair` |
| `wrong_scope` | use the bundled migrate-to-`user`/keep decision; repair only if approved |
| `duplicate` | show every scope repair removes and its user-scoped replacement; migrate only if approved |
| `upstream_unpinned` | `MCP_ACTION=add` (registers `semble_code`, or refreshes the checkpoint when it is already correct). Never remove the upstream `semble` server: report it with `claude mcp remove semble -s <scope>` as the user's step |
| `malformed` | **STOP**, never write; report the file and parser offset for a hand fix |

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
MCP_ACTION=skip   # add per the table; repair only for the approved concrete transition
if [ "$MCP_ACTION" = add ]; then
  bash "$SD/scripts/semble-mcp.sh" add --scope user --yes --json; RC=$?
elif [ "$MCP_ACTION" = repair ]; then
  bash "$SD/scripts/semble-mcp.sh" repair --yes --json; RC=$?
else echo "skipped: MCP registration kept by user decision"; RC=0; fi
echo "RC=$RC"
[ "$RC" -eq 0 ] && echo "✅" || echo "❌ FAILED"
```

> **STOP if ❌** — report surviving state/config changes. `MCP_ACTION=skip` stops after the report: no wiring, no reload checkpoint. Backups, restore on failure, the `correct` checkpoint and no-project-root runs: `references/install-chain.md` (3.2).

### 3.2b Wire the guidance, permissions and agents — `install` does this itself

All that needs no live server is wired now; the block equals Step 4.2's, so `resume` re-runs it idempotently and repairs drift. The smoke query (Step 4.1) and `phase ready` wait for the new session. Hook behaviour by phase and registration: `references/install-chain.md` (3.2b).

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
RC=0
if bash "$SD/scripts/semble-guidance.sh" install --part all --json; then
  ARC=0; bash "$SD/scripts/semble-agents.sh" apply --scope project --yes --json || ARC=$?
  echo "agents apply RC=$ARC   # 3 = reported conflict, not a failure"
  { [ "$ARC" -eq 0 ] || [ "$ARC" -eq 3 ]; } || RC=1
else RC=1; fi
[ "$RC" -eq 0 ] && echo "✅" || echo "❌ FAILED"
```

> **STOP if ❌** — report which step failed and what it left behind; the 3.2 registration stands, no rollback.
> Record `guidance` and `agents` in **Actions**; Step 4.3 marks them complete after `resume`.

### 3.2c User-owned files — report, then gate

`semble-guidance.sh` never removes or rewrites what the user wrote; it reports under `skipped`. Two gated cases:

| Report line | Gate |
|-------------|------|
| `CLAUDE.md: N competing search directive(s) kept, pending user approval` plus `would remove on approval L<n>: <line>` rows | Show every row verbatim, then ONE `AskUserQuestion`: *"Remove these N line(s) from CLAUDE.md? A backup is taken first."* — `Remove` -> `PRUNE=1` / `Keep` -> record `CLAUDE.md: competing lines kept (user decision)`. `--unattended`: never ask; pending |
| `rule: user_modified` (or `ignore: user_modified`) | REPORT-ONLY. **Never Write, Edit, `sed`, `cp` or hand-merge `.claude/rules/semble-first.md`, and never set its `content_version` yourself**. Hand the USER the stale fact (`content_version` X or none vs the template's Y), the `diff -u <rule> <template>` command (for reading, never applying), and `/brewcode:semble-setup upgrade --force`. Only `upgrade --force` / `install --force` typed in the prompt sets `FORCE=1` (show the diff and what is discarded first, ask nothing); no question, generic approval or `--yes` substitutes, and never under `--unattended`. It covers the rule only; `.sembleignore` needs its own approval. Outcomes and the rule budget: `references/install-chain.md` (3.2b) |

```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
PRUNE=0   # 1 only after the user chose Remove for the listed CLAUDE.md lines
FORCE=0   # 1 only for a typed upgrade/install --force
[ "$PRUNE" = 1 ] && bash "$SD/scripts/semble-guidance.sh" install --part claudemd --prune-claudemd --json
[ "$FORCE" = 1 ] && bash "$SD/scripts/semble-guidance.sh" install --part rule --force --json
[ "$PRUNE$FORCE" = 00 ] && echo "skipped: user-owned lines and files kept"
```

### 3.3 Reload checkpoint — `install` STOPS here

A newly registered MCP server is unavailable until a new session, so `install` stops at the `.claude/semble/state.json` checkpoint: no smoke query, no success claim. Print this **Next Step** verbatim (`references/output-contract.md`), then emit the full report and end the invocation:

```text
Reload Claude Code (new session), then run: /brewcode:semble-setup resume
Checkpoint: <abs projectRoot>/.claude/semble/state.json
```

## Step 4 — `resume` (runs in the NEW session)

Re-run Step 1 first. Proceed when `.mcp.state` is `correct`, or `upstream_unpinned` with `.mcp.scopes.user` set (then report the stray server and its `claude mcp remove semble -s <scope>`); anything else -> back to Step 3, no verifying.

### 4.1 Enter `verifying`, then the smoke query — slow on a cold cache

`verifying` comes first (`references/install-chain.md`, 4.0). The first smoke downloads the embedding model: tell the user first, and raise the Bash tool timeout to **600000 ms**. `smoke` runs the pinned CLI (`semble search`, not the MCP server) on the registered content set and shared root, so it builds the same `index-code-config-docs` variant and `claude -p "/brewcode:semble-setup resume"` completes headless; the reload only gives Claude the two MCP tools.

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
bash "$SD/scripts/semble-state.sh" phase verifying --json || { echo "❌ FAILED — phase verifying refused"; exit 1; }
OUT="$(bash "$SD/scripts/semble-project.sh" smoke --json)"; RC=$?
printf '%s\n' "$OUT"
STATUS="$(printf '%s' "$OUT" | grep -o '"status":"[a-z]*"' | head -1 | cut -d'"' -f4 || true)"
echo "RC=$RC status=${STATUS:-unknown}   # 3 + skipped = verified nothing, not a failure"
if [ "$RC" -eq 0 ]; then echo "✅"
elif [ "$RC" -eq 3 ] && [ "$STATUS" = "skipped" ]; then echo "⏭️ SKIPPED"
else echo "❌ FAILED"; fi
```

> **STOP if ❌** — `phase verifying` refuses only from an illegal source phase (`prereq_ready`: never registered -> Step 3) or an unparseable state file, writing nothing: report its message verbatim. A failed smoke leaves the state at `error` with a note: report the raw output.
> **⏭️ SKIPPED is not ❌** — `RC=3` + `"status":"skipped"` (`SEMBLE_NO_NETWORK=1`, `SEMBLE_DRY_RUN=1`, no `uvx`): the query never ran, nothing broken, nothing proven. Report `skipped (<reason>)` and continue; Step 4.3 keeps `SMOKE_OK=0`.

### 4.2 Guidance, permissions and agents

`semble-guidance.sh install --part all` runs its parts, each idempotent (`references/install-chain.md`, 4.2); then project agents are audited and patched, global agents never. Apply Step 3.2c to its `skipped` lines.

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
RC=0
if bash "$SD/scripts/semble-guidance.sh" install --part all --json \
    && bash "$SD/scripts/semble-agents.sh" audit --scope project --json; then
  ARC=0; bash "$SD/scripts/semble-agents.sh" apply --scope project --yes --json || ARC=$?
  echo "agents apply RC=$ARC   # 3 = reported conflict, not a failure"
  { [ "$ARC" -eq 0 ] || [ "$ARC" -eq 3 ]; } || RC=1
else RC=1; fi
[ "$RC" -eq 0 ] && echo "✅" || echo "❌ FAILED"
```

> **STOP if ❌** — report which of the three steps failed and what it left behind. `agents apply` exit `3` = conflicting files left byte-identical and named; the run continues.

### 4.3 Close the state

Mark complete only what ran: `warm` and `smoke` only when the Step 4.1 smoke exited `0`; otherwise they stay incomplete and the gap goes to **Actions -> skipped**. Both writes refresh the installer-owned fields (`resumePrompt`, `cacheRoot`, `repoHash`); `enabled`, `phase` and `completed` are never reset as a side effect.

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
SMOKE_OK=0   # set to 1 ONLY when Step 4.1 printed RC=0 — a skip or a guess never counts
STEPS="prereq mcp permissions guidance agents"
[ "$SMOKE_OK" = "1" ] && STEPS="$STEPS warm smoke"
RC=0
bash "$SD/scripts/semble-state.sh" complete $STEPS || RC=1  # zsh-split-ok: semble-state.sh re-splits its args
if [ "$RC" -eq 0 ] && [ "$SMOKE_OK" = 1 ]; then
  bash "$SD/scripts/semble-state.sh" phase ready || RC=1
fi
RECORDED="$(bash "$SD/scripts/semble-state.sh" get completed 2>/dev/null || true)"
echo "recorded: ${RECORDED:-NOTHING — no state file was written}"
[ "$RC" -eq 0 ] && echo "✅" || echo "❌ FAILED"
```

> **STOP if ❌** — report the error and the writes that survived (an earlier state write is not rolled back).
> Quote `recorded:` verbatim; never restate `$STEPS` as the outcome.
> With `SMOKE_OK=0`, retain `verifying`; Current Status is `partial - warm and smoke not recorded in state.completed` (`warm` alone -> `partial - smoke not recorded in state.completed`). Next Step: `/brewcode:semble-setup resume` once the skip reason is gone.

## Step 5 — The other modes

### `enable` / `disable`

`disable` deletes nothing: `state.enabled=false`, phase `disabled`; registration, rule, CLAUDE.md block, hooks and cache stay; the session and subagent hooks go silent, `semble-stats.mjs` keeps measuring.

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
ACTION=disable   # or: enable
OUT="$(bash "$SD/scripts/semble-project.sh" "$ACTION" --yes --json)"; RC=$?
printf '%s\n' "$OUT"
STATUS="$(printf '%s' "$OUT" | grep -o '"status":"[a-z]*"' | head -1 | cut -d'"' -f4 || true)"
echo "RC=$RC status=${STATUS:-unknown}   # 3 + skipped = warm never ran, phase left at verifying"
if [ "$RC" -eq 0 ]; then echo "✅"
elif [ "$RC" -eq 3 ] && [ "$STATUS" = "skipped" ]; then echo "⏭️ SKIPPED"
else echo "❌ FAILED"; fi
```

> **STOP if ❌** — report the raw output and surviving changes; no rollback is implied.
> **⏭️ SKIPPED is not ❌** — `enable` with a skipped warm exits `3`: guidance, agents and permissions are done, but no search proved readiness, so the phase stays `verifying`. Report the `skipped:` lines verbatim (Step 3.2c gates apply to them); Next Step `/brewcode:semble-setup resume` once the reason is gone.

### `reindex`

Run it without `--yes` first: it exits `4`, changes nothing, and prints the `<shared root>/<64-hex>/index-code-config-docs` variant it would replace (plus a verified pre-0.5.5 `index` when present). Show paths and size, confirm once (rule 5d), re-run with `--yes` (Bash timeout **600000 ms**: the rebuild warms the index). A warm-only request (`"warm"`, `"прогрей"`) uses `semble-project.sh warm` and deletes nothing.

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
bash "$SD/scripts/semble-project.sh" reindex --json; RC=$?
echo "RC=$RC   # 4 = confirmation required, nothing deleted"
[ "$RC" -eq 4 ] || [ "$RC" -eq 0 ] && echo "✅" || echo "❌ FAILED"
```

> **STOP if ❌** — the cache variant could not be resolved; never fall back to a broader delete.

### `optimize` — read-only by default

Fan out the four audits and report findings; each recommendation names the mode that would apply it.

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
RC=0
bash "$SD/scripts/semble-project.sh"  audit --json                || RC=1
bash "$SD/scripts/semble-cache.sh"    info  --json                || RC=1
bash "$SD/scripts/semble-guidance.sh" status --json               || RC=1
bash "$SD/scripts/semble-agents.sh"   audit --scope project --json || RC=1
[ "$RC" -eq 0 ] && echo "✅" || echo "❌ FAILED"
```

> **STOP if ❌** — report which audit failed; nothing was changed either way.

### `upgrade`

After a clean preflight run both halves. MCP half: at the pin (`.versions.verdict == ok`) nothing changes; otherwise show the exact transition (`.versions.detail`) and repair only when approved. Never `@latest` or an unpinned `--from semble[mcp]`. Index: the `index-code-config-docs` leaf is unchanged since 0.5.5, but 0.9.0 writes `cache_version` 3 (`sparse_index`) and new models, so a 0.6.x index reads `mismatch` and the first call rebuilds it (`resume` warm or `reindex` does it now; the first build downloads the new models). From 0.5.4 or older the bare `index` is legacy: resume builds the new variant, reindex removes the old one only after metadata match and verified replacement.

**Unattended (`--unattended` anywhere in the prompt; set by `/brewcode:setup-status upgrade`).**
1. A flag, never a mode or name: strip it first. Any resolved mode other than `upgrade` -> no write, `RESULT skipped <id> cv=?->? pending=0 note="not-upgrade"`.
2. No `AskUserQuestion` at all. Every gate in this section takes its decline branch; a declined gate is pending, never applied.
3. A precondition this section would ask about (not installed, parked, custom/wrapped registration, orphan config,
   user-modified managed file, missing tokenizer) -> no write, `RESULT skipped <id> cv=?->? pending=0 note="<reason>"`.
4. Write only what this section already writes. No git commit, push, stash or reset; scratch only in a private `mktemp -d`.
5. Last line, exactly once: `RESULT <ok|partial|skipped|failed> <id> cv=<before>-><after> pending=<n> note="<one line>"`,
   `<id>` = `<plugin>:<skill>` [` scope=<project|global>`|` team=<name>`], `?` = unknown version.

Here `<id>` = `brewcode:semble-setup`; `cv` = `.guidance.content_version` (empty -> `?`) of the Step 1 **Before** snapshot -> the Step 6 re-run. `IRC=3` -> skipped, note `uv/uvx absent`: Step 3.1's machine gate is never offered. The MCP pin is never repaired (Step 3.2's block never runs): `.versions.verdict` other than `ok` = pending, note `MCP pin drift`; the project half still runs. Pending too: `skipped: rule: user_modified` or a user-modified `.sembleignore` (never `--force`), CLAUDE.md lines pending approval (note `CLAUDE.md doctrine`), agents apply `RC=3`, a phase still `awaiting_reload` (Step 3.3's Next Step prints before the RESULT line). Pending above 0 -> `partial`, the note naming each; else `ok`; any ❌ -> `failed`.

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
IRC=0; bash "$SD/scripts/semble-install.sh" check --json || IRC=$?
MRC=0; bash "$SD/scripts/semble-mcp.sh" detect --json || MRC=$?
echo "prerequisites RC=$IRC | MCP detect RC=$MRC"
if [ "$IRC" -eq 0 ] && [ "$MRC" -eq 0 ]; then echo "✅"
elif [ "$IRC" -eq 3 ] && [ "$MRC" -eq 0 ]; then echo "⏭️ PRECONDITION — uv/uvx absent"
else echo "❌ FAILED"; exit 1; fi
```

> **STOP if ❌** — neither probe may hide the other's error; malformed MCP state also stops. `IRC=3` -> report prerequisites and use Step 3.1's machine gate before retrying.

The project half runs always, pin drift or not: `semble-guidance.sh install` is the only writer of `.claude/rules/semble-first.md`, whose frontmatter stamp `setup-status` reads, so skipping it leaves `stale` forever. **EXECUTE** the Step 3.2b block verbatim, then Step 3.2c: it re-copies the rule, `.sembleignore` and the three hooks, deletes the retired hooks with their settings rows (Step 4.2 table in `references/install-chain.md`), and re-merges settings entries and permissions. Migration (<= 6.5.0): absolute hook args (`<root>/.claude/hooks/semble-*.mjs`, which break every other clone) are rewritten in place to the portable `<PD>/.claude/hooks/...` form, never duplicated; until then `status` counts them stale (`hooks.absoluteCount`). Then Step 3.3 only if registration changed or state is still `awaiting_reload`; else report the post-write status and any verification gap.

> **STOP if ❌** — report which half failed and what it left behind; the MCP registration stands either way.
> `skipped: rule: user_modified` leaves the stamp stale by design: report it; only a typed `--force` replaces the file (never under `--unattended`). Stray cache root: pre-5.0.1 prefetch hooks built a second index copy under `~/Library/Caches/semble` (macOS) / `$XDG_CACHE_HOME/semble` (not `semble-code`). No mode deletes it: report it and hand the user `du -sh ~/Library/Caches/semble` / `rm -rf ~/Library/Caches/semble`. A pre-0.5.5 `semble-docs` root is removed by `purge` only when `RESERVED-FOR-DOCS.txt` is its sole entry.

### `uninstall` / `purge` — always an explicit choice

What each flavour deletes and keeps: `references/removal.md` — read it before the question. `state.json` and `.claude/semble/` are deleted by `integration` and `purge`, kept by `mcp` and `cli`. MCP removal covers the active profile only. Use the one `AskUserQuestion` here, listing per option what is deleted and what survives.

`purge` is destructive: run `semble-remove.sh purge --json` first (exits `4`, deletes nothing, prints every path it would remove; its cache line is this project's entry only, `<shared root>/<sha256 of the project path>`). Show the list verbatim and get the typed confirmation `purge semble code cache` before the block. An upstream `semble` server is never removed automatically.

**EXECUTE** using Bash tool:
```bash
SD="${CLAUDE_SKILL_DIR}"; C="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}"
[ -n "$SD" ] || SD="$(find "$C/plugins/cache/claude-brewcode/brewcode" -maxdepth 3 -type d -path '*/skills/*' \( -name semble-setup -o -name semble \) 2>/dev/null | sort -V | tail -1)"
FLAVOUR=integration   # or: mcp | cli | purge  — chosen by the user, never guessed
EXTRA=""; [ "$FLAVOUR" = purge ] && EXTRA="purge semble code cache"   # only after the typed confirmation
if [ -n "$EXTRA" ]; then bash "$SD/scripts/semble-remove.sh" purge --yes --confirm-text "$EXTRA" --json
else bash "$SD/scripts/semble-remove.sh" "$FLAVOUR" --yes --json; fi && echo "✅" || echo "❌ FAILED"
```

> **STOP if ❌** — report exactly which surface was left behind so the user can finish by hand. Never retry a purge with a broader target.

## Step 6 — Report

Re-run Step 1 after the last write and emit the full `references/output-contract.md` report, six sections in order, empty ones `none`: `Detection` · `Before` (the Step 1 snapshot) · `Actions` · `Verification` · `Current Status` (post-mutation `.verdict`) · `Next Step` (`.nextStep`; at `awaiting_reload` exactly the Step 3.3 text). `commands:` lists every command run, verbatim, failures included; `uncovered:` prints on every invocation.

</instructions>
