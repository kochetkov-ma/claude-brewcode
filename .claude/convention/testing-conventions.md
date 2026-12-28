---
doc_type: llm
version: "8.6.0"
content_version: "8.6.0"
generated_by: "brewcode:convention-setup"
last_updated: "2026-12-22"
code_read: "2026-12-22"
update_every: 7d
---
# Testing conventions

## Bases and helpers

| Need | Copy from | Trap |
|---|---|---|
| Form of every test | `brewmod-plan-effort/tests/plan-effort.test.ts` | The test name is one sentence `GIVEN ... WHEN ... THEN ...`, no comments for the steps: most test files |
| Placeholders mod against fake files and a fake engine | `brewmod-placeholders/tests/layer-io.ts::wire` | `memIo` for the loader, `cmdRig` for save and remove, `wireAll` for the command and tools, `bootBand` for the band; do not stub `fs` events again |
| Expected placeholder text | `brewmod-placeholders/tests/fixtures.ts::golden` | From the golden vectors, never from the parser under test; `claude plugin test` cannot read the shipped files |
| Publish scripts | `brewdoc/skills/publish/tests/harness.mjs::workspace` | Own HOME, TMPDIR and a recording fake `curl`; `commands` and `fill` run the commands that the skill text ships |
| Child process with a time limit | `brewdoc/skills/publish/tests/harness.mjs::exec` | 10 min hang guard; a killed child rejects and is never read as an exit code |
| Test that starts Git | `brewcode/skills/setup-status/tests/apply.test.mjs::ENV` | `GIT_CONFIG_GLOBAL=/dev/null` as in 13 test files: the ignore list of a machine may hide `.claude/` |
| Changed hook event, script or timeout | `.github/scripts/tests/brewmod-launchers.test.mjs::HOOKS` | Exact copy of the hook registration of brewcode, placeholders and reminders: change it in the same commit |

## Do not copy

| Seen in | Why | Instead |
|---|---|---|
| `brewcode/skills/convention-setup/tests/scripts.mjs` | The file name: only the runner of this folder takes every `.mjs`, elsewhere such a suite never runs | A name that starts with `suite-` |
| `brewmod-placeholders/codex/bridge.test.mjs` | Test limits of 2 s turn red on a loaded machine | `brewdoc/skills/publish/tests/harness.mjs::exec` |
