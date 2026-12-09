# semble guidance — what gets installed where

Assets for `brewcode:semble-setup`. `scripts/semble-guidance.sh` is the only installer and the source of truth;
this page maps files to targets and never mirrors script logic. Opt-in: nothing here is registered in
`brewcode/hooks/hooks.json`, so installing the plugin wires nothing on its own.

| File | Target | Event | Channel |
|------|--------|-------|---------|
| `semble-first.md.template` | `<repo>/.claude/rules/semble-first.md` | — | project rule; `paths: ["**/*"]` loads it when Claude reads, writes or edits a matching file, not at launch |
| `sembleignore.template` | `<repo>/.sembleignore` | — | read by the indexer; keeps generated trees out of the corpus |
| — (marker block) | `<repo>/CLAUDE.md` | — | `## Code Search` between `<!-- BEGIN brewcode:semble -->` / `<!-- END brewcode:semble -->` |
| `semble-session.mjs` | `<repo>/.claude/hooks/` | SessionStart | `systemMessage` + `additionalContext` |
| `semble-stats.mjs` | `<repo>/.claude/hooks/` | PostToolUse + PostToolUseFailure | none: appends JSONL to `.claude/semble/telemetry.jsonl`, replies `{}` |
| `semble-subagent.mjs` | `<repo>/.claude/hooks/` | SubagentStart, no matcher (every agent type) | `additionalContext`; skipped (`agent-no-tool`) when the agent's `tools:` omits semble or `disallowedTools` names it |

Hooks are pure ESM with Node built-ins only: each reads stdin, never throws, prints one JSON object, exits 0, and
spawns nothing. semble has no watcher and no daemon. Retired for good (deleted with their markers and settings rows
by `install`/`upgrade`/`uninstall`): `semble-explore.mjs`, `semble-reminder.mjs`, `semble-prefetch.mjs`.

## Commands

```
scripts/semble-guidance.sh install [--part rule|ignore|claudemd|hooks|permissions|all] [--force] [--prune-claudemd] [--json]
scripts/semble-guidance.sh status  [--json]
scripts/semble-guidance.sh remove  [--part ...|all] [--force] [--json]
```

`install --part all` runs, in order: rule -> `.sembleignore` -> CLAUDE.md block + doctrine scan -> the three hooks
(retired ones deleted) -> `.gitignore` -> settings hooks + permissions. Each part is idempotent. `--json` prints one
`{schema,mode,part,changed,unchanged,skipped,failed}` object; a non-empty `failed` exits 1. `SEMBLE_DRY_RUN=1`
writes nothing.

## Contracts other tools must keep

| Surface | Contract |
|---------|----------|
| Rule, `.sembleignore` | Copied verbatim. A user-edited copy is never overwritten: `skipped`, plus a `diff -u` command; only `--force` replaces it (backup `<file>.bak.<epoch>`) |
| CLAUDE.md block | The marked range belongs to this skill: keep it byte-identical, markers included. Re-install replaces it in place; a broken or duplicated marker pair is reported `malformed` and nothing changes |
| CLAUDE.md doctrine scan | Lines outside the block that put grep/Bash/rg first or deny semantic search are reported under `skipped` (`would remove on approval L<n>: ...`) and kept. Only `--prune-claudemd`, after the user approves, removes them (backup `CLAUDE.md.bak.<epoch>`) |
| `settings.json` | Exec form `{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/<script>"],"timeout":5}`, never an absolute path (the file is tracked). Merge reconciles, never appends: retired rows go, pre-6.5.1 absolute rows are rewritten in place, a row run through the project's own launcher stays (`custom`). Permissions `mcp__semble_code__search` and `mcp__semble_code__find_related` are added only when no settings layer grants them |
| `.gitignore` | `.claude/semble/` (state, telemetry) unless a repo rule already ignores it |
| Disable / uninstall | `disable` only flips `state.enabled`; hooks go silent, files stay. `uninstall` unwires settings rows before deleting any hook file |

## Verify by hand

```bash
echo '{}' | node .claude/hooks/semble-session.mjs        # unconfigured project -> {}
echo 'garbage' | node .claude/hooks/semble-stats.mjs     # fail-open -> {} and exit 0
bash scripts/semble-guidance.sh status --json            # rule / hooks / permissions state
```
