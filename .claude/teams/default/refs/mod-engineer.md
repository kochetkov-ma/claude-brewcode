# Reference of mod-engineer

Read the section your task needs. Paths without a folder in front are inside `brewmod-placeholders/`.

## Change the text of a shipped placeholder

No generator writes the copies, although one file is called `golden.generated.ts`. Change all of these in one commit:

1. `placeholders/<name>.md`: the text users get.
2. `tests/parity/golden.generated.ts`: the whole file again in `PLACEHOLDER_FILES`, and every `expected` text in `VECTORS` that contains it. A text with a plan part stands there for normal mode and for plan mode.
3. `tests/defaults-pin.test.ts`: sha256 and length in `SPEC_BODIES`. Front matter and code fence do not count. `check-defaults.mjs` prints the new values in its `DRIFT` line.
4. The header of a plan part (`+`, `a`, `go`, `m`) stands word for word also in `JOINS` of `defaults-pin.test.ts` and in `joins` of `check-defaults.mjs`.

Compare the new values with the text you meant to write before you enter them: a copied hash turns every check green, a wrong text included.

A sentence that gives or limits a right (deploy, delete, ask first) needs a measurement as well: at least 6 runs with Haiku on a prompt that tempts the model to go past it. Report the number of runs and of violations.

`bash brewmod-placeholders/tests/live/ab.sh` sends the shipped words through `claude -p` and compares the received text with the golden copy. It bills Haiku turns and is not part of the full suite. `AB_ONLY=<run>` runs one row.

## Add or remove a shipped placeholder

Besides the steps above:

- The number 12 is checked in `tests/check-defaults.mjs`, and the name of the test in `tests/defaults-pin.test.ts` says "twelve".
- `tests/inject-parity.mjs` pins the number of vectors per group, so a new vector changes it.
- The shipped words are listed for users in `README.md` (mine), and on the site, in the root README and in `marketplace.json` (docs-site and release-ci): name them in your report.

## Rules that stand more than once

| Rule | Places | Compared by |
|---|---|---|
| Front matter and code fences of a definition | `hooks/inject.mjs`, `hooks/lib/defs.ts`; the reduced reader `.codex/scripts/mod-default.mjs` | `inject-parity.mjs` for the first two; the third is only used on the 12 shipped files |
| Matching of tokens, prefix, escape `++/` | `hooks/inject.mjs`, `hooks/lib/match.ts` | `inject-parity.mjs` |
| Scan of a draft with unknown tokens | `hooks/lib/match.ts` (`scanDraft`), `codex/bridge.mjs` (`scanDraft`) | nothing; `bridge.test.mjs` has own examples |
| Expansion of `insert: inline` | `hooks/lib/inline.ts`, `codex/bridge.mjs` | nothing; `bridge.test.mjs` has own examples |
| Assembly, order, groups, plan parts | `hooks/inject.mjs`, `hooks/lib/sent.ts` | `inject-parity.mjs` |
| Limit of 9,000 characters for all texts of one message | `hooks/inject.mjs`, `hooks/lib/sent.ts`; the number also in the parity, bridge, sent, show and focus tests and on the docs page of the mod | `inject-parity.mjs` |
| Pattern of a delivery from a subagent | `hooks/inject.mjs`, `hooks/lib/sent.ts`, `codex/bridge.mjs` | partly by the parity run, not for Codex |
| Reading the layers from disk | `hooks/inject.mjs`, `hooks/lib/defs.ts`, `codex/bridge.mjs` (skips symlinks of a project on purpose) | `inject-parity.mjs` for the first two |
| Prefix check | `hooks/lib/match.ts`; `brewmod-reminders/hooks/register.ts` refuses a leading `/` on purpose | nothing |

`inject-parity.mjs` has two rows that need a user other than root, because they take away read rights.

## Minimum versions

- Claude Code 2.1.333 for all three mods. In the code it stands in texts the user sees: `hooks/lib/command.ts` and `brewmod-plan-effort/hooks/register.ts`, each with its test; also in the three READMEs, as badge and in the sentence below "Install", and in the `description` of each mod's `plugin.json`, for plan-effort also in its version field `claude-code`. The other places (site, root README, `UPDATE.md`, `marketplace.json`, `.github/release-footer.md`) belong to docs-site and release-ci. Find all with `rg` for the number.
- Node.js 14.13.1 for placeholders and reminders: check and notice are in `run-node.sh`, the notice again in the launcher test, and the number in both READMEs. Code that a hook runs may use nothing newer. The tests need a much newer Node, because the parity run loads TypeScript.

## Codex adapter

- `codex/README.md` names the versions it was tested with, Codex CLI 0.169.0 and Node.js 24.15.0, and links to the source of exactly that Codex version. A new baseline means: check the editor call and the hook contract in the new source, then change the number in all places of that file together.
- The adapter is not a plugin. It uses the native hook `UserPromptSubmit` and the external editor of Codex, and it must never write into the user's Codex configuration: `launch.mjs` only prints the declaration.
- Codex tells the editor nothing about plan mode, so the picker shows the plan part as conditional. The prefix and the folder of the global definitions come from own variables, `BREWMOD_PLACEHOLDERS_PREFIX` and `BREWMOD_PLACEHOLDERS_CLAUDE_CONFIG_DIR`, not from the plugin options.

## Live run

`.claude/scripts/live-placeholders/README.md` describes options, exit codes and how to write a case. In addition:

- For the default profile leave `CLAUDE_CONFIG_DIR` unset. An explicit path to it makes Claude Code read another login file.
- `--only <ids>` for the cases you touched, `--cp 4` for all before a release. Results are in `.claude/reports/live-placeholders/`; start with `summary.tsv`. rc 1 means a failed case, rc 2 a problem of the harness itself.
- `--no-e2e` leaves out the `claude -p` cases, but some of the others still bill model turns.
- With plan-effort beside it: `--with-plan-effort`, and once more with `--pe-first` for the other loading order.
- A text changed in `hooks/lib/band.tsx`, `show.ts` or `command.ts` also changes the expected texts in `cases.mjs`. Copy them from the source, not from the screen.
- The run copies the mod and waits until its files are unchanged for 3 seconds. Do not edit while it starts.
