---
last_updated: "2026-12-27"
update_every: 7d
---

# authoring-core: details for some tasks

## Claude Code update

The build stands in these places, and all move in one commit:

| Place | Form | Checked by |
|---|---|---|
| `.github/workflows/validate.yml` (release-ci) | `CLAUDE_CODE_VERSION: X.Y.Z` | `suite-creator-contract.mjs` and `suite-mods-ref-check.mjs` read it |
| the 10 pages in `brewcode/references/` that are not `hooks-*` or `mods-*` | `> verified_on: X.Y.Z`, alone on its line | `suite-creator-contract.mjs` |
| `brewcode/references/mods-symbols.md` | `> verified_on: X.Y.Z` | `suite-mods-ref-check.mjs` |
| `brewcode/references/hooks-events.md` | `checked on X.Y.Z` | `suite-creator-contract.mjs` |
| `brewcode/agents/hook-creator.md` | `> Ref ver: X.Y.Z`, with the number of events and the handler types | `suite-hook-refs.mjs`, against `hooks-events.md` |

1. Read the changelog between the old and the new build, and the official page of each topic it touches.
2. Correct the row that owns the fact. Mark it as the page does: `probe` = seen live and not documented, `changelog` = only in a release note, no mark = official documentation. No history rows.
3. The pages on mods: section "Maintain" in `mods-lifecycle.md`.
4. A new hook event or matcher value also goes into `EVENTS` or `MATCHERS` in `brewcode/hooks/tests/suite-hook-refs.mjs`, and the count into the heading in `hooks-events.md` and into `hook-creator.md`.
5. Probe in a fresh `CLAUDE_CONFIG_DIR`, not in the profile of the owner: its settings change how agents run.
6. Move the versions last, together with release-ci.

The types file for the live check: call the bundled skill `plugin-authoring`; the file is `types/claude-code.d.ts` in the folder of that skill. Pass its path in the variable `MODS_TYPES` to `bash brewcode/scripts/tests/run.sh`. The path changes with each build, so do not store it. Drift ends with rc 1; `MISMATCH` in the last line means that the types belong to another build than `verified_on`, and leaves the rc as it is.

## A changed sentence of the prompt contract

- `validate-skill-regression.sh` cuts the `auto` sentences out of `prompt-contract.md` and looks for exactly this text in the section "Prompt contract" of each shipped `SKILL.md`. It prints the skills that differ; only `publish`, `text-human` and `ci-tests` may.
- Find the copies with `rg -l "or the same by meaning" brewcode brewdoc brewtools`. The hits include the templates of emitted skills and the generated copies in `brewtools/.codex/`. Nobody edits those copies: text-tools runs the generator, whose rules match some of these sentences.
- A changed emitted template also needs the steps of setup-engineer: installed projects get it only through `upgrade`.
- `suite-creator-contract.mjs` builds skills from the first table, the printed section and the mode table of the page. Keep their form: a `~~~md` block for the section, and the first `bash` block for the heredoc.

## A new or stricter check in the validator

1. Add rows to `validate-skill-regression.sh`: one that must pass, one that must fail, with the exact output line. Each row runs under `sh`.
2. The checks 19 to 24 share one awk program. Its function `lex` follows the same rules as `lex` in `.claude/scripts/check-skill-fences.sh`: a fix goes into both, the second one through release-ci.
3. The allowed frontmatter keys (`ALLOWED_KEYS`) repeat the 20 native fields and the house keys of `frontmatter-fields.md`.
4. Run the validator over all shipped skills and give each owner the failing lines.
5. `review-prompt.md` lists what the validator cannot see. Delete a point there once the validator covers it.

## A new, renamed or deleted agent or reference

- Agent: its name goes into `CREATORS` in `suite-creator-contract.mjs`, a row into `brewcode/README.md`, and the license line at the end of the file; docs-site needs the facts for the page.
- Reference: a name such as `x-y.md` in inline code counts as a file in `brewcode/references/`, and a missing one fails the suite. Write an example as `<name>.md`.
- Heading: other files quote headings. `suite-hook-refs.mjs` pins those in the `hooks-*` pages; for the others search for the text of the heading in `brewcode/`, `brewdoc/` and `brewtools/` before you rename it.
- Printed examples run as tests: the hook templates, the root recipe, the agent example, the script template of `bash-expert.md`. A second fence of the same language in such a section breaks the test that cuts it out.

## Copies of the project-root recipe

Source: section "Canonical project-root resolution" in `brewcode/references/hooks-env.md`, a JavaScript and an `sh` form.

| Copy | Form | Owner |
|---|---|---|
| `brewcode/skills/semble-setup/scripts/semble.mjs` | JavaScript, both functions | setup-engineer |
| `brewtools/skills/task-board-setup/scripts/board.mjs` | JavaScript, only `isProfileParent` | setup-engineer |
| `brewtools/skills/agent-deadline-setup/scripts/deadline.mjs` | JavaScript, only `isProfileParent` | setup-engineer |
| `brewdoc/skills/memory-sync-setup/scripts/generate.sh` | `sh`, both functions | setup-engineer |
| `brewdoc/skills/publish/scripts/brewpage-lib.sh`, from there into `skills/brewpage-publish/` | `sh` | brewpage-publisher |

Find them again with `rg -l "isProfileParent|is_profile_parent"`: a new script may have been added.
