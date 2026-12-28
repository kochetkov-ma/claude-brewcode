---
doc_type: llm
version: "8.6.0"
content_version: "8.6.0"
generated_by: "brewcode:convention-setup"
last_updated: "2026-12-22"
code_read: "2026-12-22"
update_every: 7d
---
# Project architecture

## Where things live

| Surface | Path | Note |
|---|---|---|
| Mod | `brewmod-plan-effort/` | Entry is the register file in hooks; larger mods keep pure code in hooks/lib, state types stand in types. A tsconfig there is written by the engine and ignored by Git |
| Two Codex folders | `brewtools/.codex/` | Shipped, generated copies of the text skills; `.codex/` in the root holds the tools and tests of this repository |
| Task script of the board | `brewtools/skills/task-board-setup/templates/tasks.mjs` | Copied unchanged into projects and imported by the setup: Node built-ins only, no slots |
| Content Security Policy | `web/docs/deploy/docs.Caddyfile` | Its only place; `web/docs/scripts/check-csp.mjs` reads it from here and rejects a meta tag |

## Build, generated code, migrations

| What | Path | Trap |
|---|---|---|
| Node launcher of the hooks | `brewcode/hooks/run-node.sh` | Three byte-equal copies (brewcode, placeholders, reminders): change all, `.github/scripts/tests/brewmod-launchers.test.mjs` compares them |
| Data of the mod clips | `assets/brewmods/src/record-gifs.mjs` | Writes the data files beside it from the captures: edit the captures, never the data |
| Lock files | `.gitignore` | Every package-lock is ignored except the one in `web/docs/`: a new Node package needs its own exception |

## Deliberate deviations

| Path | Why it stays |
|---|---|
| `brewmod-placeholders/hooks/inject.mjs::scanTokens` | Repeats the TypeScript scanner for the hook and Codex: Node cannot import TypeScript on the older supported runtimes |
| `brewmod-reminders/hooks/register.ts::validatePrefix` | Local copy of the placeholders function, stricter: a prefix that starts with `/` is refused, not only warned about |
| `brewtools/skills/task-board-setup/scripts/board.mjs::isProfileParent` | Same check in the deadline, semble and memory-sync setup scripts, copied from `brewcode/references/hooks-env.md`: a fix goes into every copy |
| `web/docs/astro.config.mjs` | `assetsInlineLimit: 0` keeps the CSP free of inline scripts, `cssTarget` keeps old Safari, `compressHTML: true` keeps spaces between inline elements |
