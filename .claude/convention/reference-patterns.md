---
doc_type: llm
version: "8.6.0"
content_version: "8.6.0"
generated_by: "brewcode:convention-setup"
last_updated: "2026-12-22"
code_read: "2026-12-22"
update_every: 7d
---
# Reference patterns

## Mods

| Work | Copy from | Keep / trap |
|---|---|---|
| Logic shared by the module and the command hook of a mod | `brewmod-reminders/hooks/lib/items.mjs::parseItem` | One plain `.mjs`, no IO, `now` passed in: the Node hook cannot import TypeScript. A new export the module uses also goes into `brewmod-reminders/hooks/lib/items.d.mts` |
| File access in a mod library | `brewmod-placeholders/hooks/lib/defs.ts::Io` | The library takes an `Io`; the engine object is never passed on, so every call site spells its own file lambdas |
| State that a band or a later event reads | `brewmod-plan-effort/types/index.d.ts::PluginState` | Declare each key there. Atoms stand only in the register file: the engine scans no other file for them |
| Row above the prompt | `brewmod-plan-effort/hooks/register.ts::rowText` | Stack it with the result of `next(e)`: all mods share the slot and its `maxRows`; yield to `hasSurvey` |
| Slash command of a mod | `brewmod-plan-effort/hooks/register.ts::register` | One `command.run` hook per mod and none on `/plan`: a second one takes lines out of the prompt history |
| Command that hands work to Claude | `brewmod-reminders/hooks/register.ts::HEADLESS` | Submit from `$.clock.after`, not inside `command.run`, where an SDK host refuses it; `$.prompt.fill` is the fallback |
| Matching, layers or plan parts of placeholders | `brewmod-placeholders/hooks/inject.mjs::resolveDefs` | Each rule stands twice: here for the hook, in `brewmod-placeholders/hooks/lib/` for the band. Change both; `brewmod-placeholders/tests/inject-parity.mjs` compares them |
| Token scanner or inline expansion | `brewmod-placeholders/hooks/lib/match.ts::scanDraft` | Scanner: its twin is `brewmod-placeholders/hooks/inject.mjs::scanTokens`, compared by the parity gate. Inline: `brewmod-placeholders/codex/bridge.mjs::inlineBodies` is a hand-kept copy that the gate does not read |
| Text of a shipped placeholder | `brewmod-placeholders/tests/parity/golden.generated.ts::PLACEHOLDER_FILES` | No generator exists: edit the placeholder, its copy and the `expected` texts here, and the hash in `brewmod-placeholders/tests/defaults-pin.test.ts::SPEC_BODIES` |

## Setups and scripts

| Work | Copy from | Keep / trap |
|---|---|---|
| Script behind the modes of a setup | `brewcode/skills/teams-setup/scripts/team.mjs::run` | Prints its plan, writes only with `--apply`; rc 0 done, 1 refused, 2 usage |
| Edit a template that projects hold a copy of | `brewcode/skills/teams-setup/scripts/team.mjs::SHIPPED` | Append the hash of the new line, never remove one: else `upgrade` takes our own text for an edit of the user |
| Edit the deadline hooks or the semble templates | `brewtools/skills/agent-deadline-setup/scripts/deadline.mjs::RELEASED` | Here and in `brewcode/skills/semble-setup/scripts/semble.mjs::PRIOR` the hash of the outgoing text is added, not of the new one |
| Uninstall and install of a setup | `brewcode/skills/teams-setup/scripts/team.mjs::noteSkip` | Removal adds a line to `.claude/setup-skip.txt`, install takes it out; all 7 setups do it. `.mjs` scripts of brewcode import this, other plugins keep a copy |
| Project root in a shipped script | `brewcode/references/hooks-env.md::isProfileParent` | Copy the recipe: a home or profile folder never counts as a project |
| `.mjs` that runs as a program and is imported by tests | `.codex/scripts/generate-compat.mjs::main` | Compare `realpathSync(process.argv[1])`: started through a linked path, a plain comparison skips main and ends with rc 0 |
| Python called with `-c`, `-m` or from stdin | `.codex/tests/python-isolation.test.mjs::calls` | Needs `-I`; the test scans every tracked text file, documentation too |
| Character check in bash | `brewdoc/skills/publish/scripts/brewpage-lib.sh::bp_validate` | Write the characters out, no `a-z` range: in bash 3.2 with a UTF-8 locale it also matches capitals and accents |
| New hook, skill asset, skill or agent | `.github/scripts/validate-release.sh` | Both license header lines in code, `license: MIT` as last frontmatter key of a skill, SPDX footer in an agent; for code the gate stops without a message |
| New reference or script of the publish skill | `.codex/scripts/sync-brewpage-publish.mjs::files` | Only files in this list reach the copies; sentences quoted in the script are anchors, a reworded one stops the sync |

## Docs site

| Work | Copy from | Keep / trap |
|---|---|---|
| Page in the sidebar | `web/docs/src/utils/navigation.ts::navigation` | Slugs in single quotes: `.claude/skills/docs/scripts/check-links.sh` reads them as text, and a link to a page missing here counts as broken |
| Script in a component | `web/docs/src/utils/page-init.ts::onPageInit` | Bundled `<script>`; code that must run before the first paint is a file like `web/docs/public/sidebar-init.js`, as the CSP blocks inline scripts |
| Promo text of a mod | `web/docs/src/utils/mods.ts::mods` | Single owner, never in MDX; a slug without its page under mods stops the build |
| Version shown on the site | `web/docs/src/utils/github.ts::getPluginVersion` | Single owner; a Docker build cannot see the plugin folder and needs `PUBLIC_VERSION`, else it shows 0.0.0 |

## Do not copy

| Seen in | Why | Instead |
|---|---|---|
| `brewcode/skills/semble-setup/scripts/semble.mjs::main` | Writes at once, `--dry-run` only shows: the opposite of the other `.mjs` setups | `--apply` as in `brewtools/skills/task-board-setup/scripts/board.mjs` |
| `.codex/scripts/validate-setup.mjs` | Start check without `realpathSync` | `.codex/scripts/generate-compat.mjs::main` |
