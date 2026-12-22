---
claude_line: "AGENTS.md"
doc_type: llm
generated_by: "brewdoc:memory-sync-setup"
last_updated: "2026-12-22"
files_cksum: "writer.md:2068134966 checker.md:3712371119 docs-guide.md:2333789094 memory-guide.md:140935594 agent-audit.md:2171476681 prompting-guide.md:1497128404 hard-sync.md:1296415813 verify.sh:2827807113 SKILL.md:2379782963"
---
# What /memory-sync knows about this project

Documentation: context only
Language: English; other languages only as trigger words in descriptions
Emphasis: none

## Files

The first row that matches a file counts; a file without a row is edited by `general-purpose`.

| Files | Treatment | Owner | Why |
|---|---|---|---|
| `**/tests/**`, `**/fixtures/**` | out | - | test data, also the `CLAUDE.md` in the semble-setup fixtures |
| `brewcode/agents/**`, `brewcode/references/**`, `brewcode/skills/*/SKILL.md`, `brewcode/skills/*/references/**` | out | - | products to edit in their own task, no instructions for this repository |
| `brewdoc/skills/*/SKILL.md`, `brewdoc/skills/*/references/**`, `brewmod-placeholders/placeholders/**` | out | - | products, same reason |
| `brewtools/agents/**`, `brewtools/references/**`, `brewtools/skills/*/SKILL.md`, `brewtools/skills/*/references/**`, `brewtools/skills/*/templates/**`, `brewtools/skills/*/agents/**` | out | - | products, same reason |
| `skills/*/SKILL.md`, `skills/*/references/**`, `openclaw/*/SKILL.md`, `openclaw/*/references/**` | out | - | generated or shipped copies |
| `.claude/teams/default/refs/*.md` | edit | - | detail of the agent profiles; each belongs to the agent of the same name |
| `.claude/scripts/live-placeholders/README.md` | check | - | how to start the live runs |
| `AGENTS.md`, `.claude/rules/astro-avoid.md`, `.claude/rules/authoring.md`, `.claude/rules/brewpage-skill-distribution.md`, `.claude/rules/docs.md`, `.claude/rules/lessons.md` | edit | release-ci | owner of the instructions |

## Facts

| Claim | How to verify |
|---|---|
| commands of the full local suite | `bash .claude/scripts/test-full.sh list` |
| arguments of `test-full.sh` | `bash .claude/scripts/test-full.sh help` |
| file names by which the suite finds tests | `grep -n 'git ls-files -co' .claude/scripts/test-full.sh` |
| what starts each workflow | `grep -n -A6 '^on:' .github/workflows/*.yml` |
| time limits of the CI jobs | `grep -n 'timeout-minutes' .github/workflows/*.yml` |
| pinned Claude Code of the smoke run | `grep -n 'CLAUDE_CODE_VERSION:' .github/workflows/validate.yml` |
| Claude Code the authoring references were checked on | `grep -rn '^> verified_on' brewcode/references` |
| rule index, links and paths in `AGENTS.md`, rules and Codex skills | `node .codex/scripts/validate-setup.mjs` |
| version of all plugins | `bash .claude/scripts/bump-version.sh` |
| docs publication without a release | `grep -n 'inputs.publish' .github/workflows/docs.yml` |
| size of the release notes against its limit | `wc -c RELEASE-NOTES.md` |
| Codex copies of the text skills match their source | `node .codex/scripts/generate-compat.mjs --check` |
| BrewPage copies match their source | `node .codex/scripts/sync-brewpage-publish.mjs --check` |
| Codex skills and their discovery links | `ls .codex/skills .agents/skills` |
| memory and CPU limit of the docs container | `grep -n 'mem_limit\|cpus' web/docs/deploy/docker-compose.yml` |
| the Node launchers of the hooks are equal | `cmp brewcode/hooks/run-node.sh brewmod-reminders/hooks/run-node.sh` |
| the only place of the Content Security Policy | `grep -n 'Content-Security-Policy' web/docs/deploy/docs.Caddyfile` |

## House rules

| What | Rule |
|---|---|
| Instruction file | `AGENTS.md` is the only one, Claude Code and Codex load it; never create a `CLAUDE.md` |
| Index | a rule added, renamed or removed: fix its row in the rules table of `AGENTS.md` |
| After an edit of `AGENTS.md`, a rule or a Codex skill | `node .codex/scripts/validate-setup.mjs` must end with rc 0; every path in inline code must exist, only `lessons.md` may name deleted files |
| Numbered rows | `astro-avoid.md`: others cite the numbers, never renumber |
| Lines read by other files | `suite-*.mjs` read sentences of rules and references: search the tests for a file's name before you move or reword its lines |
| Owner rulings | sentences marked as owner ruling stay, also when the code breaks them today |
| Public repository | no home folder, e-mail address, server or private project in any file |
