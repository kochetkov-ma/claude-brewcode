# Update flow (setup-status upgrade)

Normative reference of `/brewcode:setup-status upgrade`: §4 the plan row and the RESULT grammar, §6 the Unattended
block. Section numbers and headings are stable anchors (`tests/unattended-lockstep.mjs`,
`tests/upgrader-contract.mjs`); §1-§3 and §5 were the plugin-update flow, now
`brewtools/skills/plugin-update/references/update-flow.md`.

## 4. Plans and the RESULT grammar

setup-status `upgrade` plan row: `{row, setup, scope, team, class, state, drift, before, plugin, command}`; `scope` only on row 6,
`team` only on row 1, `drift` (`behind|differs`) only on a disabled row with drift; `class` A/B/C is the roster's last column. Every unattended setup run ends with exactly one line of the §6 item 5 grammar:

```text
^RESULT (ok|partial|skipped|failed) ([a-z][a-z0-9-]*:[a-z][a-z0-9-]*)( scope=(project|global)| team=[A-Za-z0-9_][A-Za-z0-9_-]*)? cv=([0-9]+\.[0-9]+\.[0-9]+|\?)->([0-9]+\.[0-9]+\.[0-9]+|\?) pending=([0-9]+) note="([^"]*)"$
```

| Outcome | Marker | Runner |
|---|---|---|
| `ok` and the re-probe reads current | 🟢 | continue |
| `partial` | 🔵 | continue; pending items become manual commands |
| `skipped` | ⚪ | continue; the row's command is printed |
| `failed`; `ok` but the re-probe still stale; any `OUTSIDE` path; HEAD or stash count moved; no `RESULT` line; the worker not started | 🔴 | STOP; the remaining rows print as manual commands; never revert |

The re-probe is the verdict, never the child's claim.

## 6. Unattended block

Every A/B setup owner carries this block byte-exact, once, in its `upgrade` section; a lockstep test compares.

```md
**Unattended (`--unattended` anywhere in the prompt; set by `/brewcode:setup-status upgrade`).**
1. A flag, never a mode or name: strip it first. Any resolved mode other than `upgrade` -> no write, `RESULT skipped <id> cv=?->? pending=0 note="not-upgrade"`.
2. No `AskUserQuestion` at all. Every gate in this section takes its decline branch; a declined gate is pending, never applied.
3. A precondition this section would ask about (not installed, parked, custom/wrapped registration, orphan config,
   user-modified managed file, missing tokenizer) -> no write, `RESULT skipped <id> cv=?->? pending=0 note="<reason>"`.
4. Write only what this section already writes. No git commit, push, stash or reset; scratch only in a private `mktemp -d`.
5. Last line, exactly once: `RESULT <ok|partial|skipped|failed> <id> cv=<before>-><after> pending=<n> note="<one line>"`,
   `<id>` = `<plugin>:<skill>` [` scope=<project|global>`|` team=<name>`], `?` = unknown version.
```
