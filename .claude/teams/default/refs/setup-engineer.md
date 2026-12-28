---
last_updated: "2026-12-22"
update_every: 7d
---

# setup-engineer: details for some tasks

## How each setup recognizes its own old text

Do this step in the same commit as the changed template.

| Setup | Memory | When a template changes |
|---|---|---|
| `teams-setup` | `SHIPPED` in `scripts/team.mjs`: hashes of all lines of the shared contract, by topic | append the hash of each new or changed line, never remove one; `team.test.mjs` holds the number per topic |
| `semble-setup` | `PRIOR` in `scripts/semble.mjs`: hashes of rule, ignore file and memory block | append the hash of the outgoing text |
| `agent-deadline-setup`, `freshness-setup` | `RELEASED` in `scripts/deadline.mjs`: hashes of the hooks without empty, stamp and license lines; in `scripts/freshness.mjs`: of the text and the two tables of the instruction, each alone | append the hash of the outgoing hook or part, only if it was in a release |
| `convention-setup` | the checksums in `refresh_rule` in `scripts/convention.sh`, body of the rule only | add the checksum of the outgoing rule text of `write_rule` as one more pattern |
| `superreview-setup` | none in the plugin: `.baseline` (raw templates) and `slots.txt` in the project, merged with `git merge-file` | nothing; without a baseline the install prints `NO-BASELINE` |
| `memory-sync-setup` | `files_cksum` in the project's `references/project.md`; `OLD_SUMS` and `OLD_SCRIPTS` in `scripts/generate.sh` only for installs without that record | nothing; the two lists are closed |
| `task-board-setup` | hashes in the project's `.claude/features/.kit.json`; boards of 7.x and older go through `scripts/migrate.mjs` | nothing; a new file of the kit goes into `FILES` in `scripts/board.mjs` |

The failing assertion of semble, deadline and freshness names the list. The test of `convention-setup` knows only the old texts that stand in `tests/lifecycle.mjs`: add the outgoing rule text there too, else a forgotten checksum stays green. `upgrade` of an unedited old rule must print `RENEWED`, not `KEPT`.

## Which command writes

- Only with `--apply`: `team.mjs`, `board.mjs`, `deadline.mjs`, `freshness.mjs`, and `generate.sh upgrade` of superreview. Without the flag they print the plan.
- At once: `semble.mjs` (`--dry-run` shows the plan), `convention.sh`, `generate.sh` of memory-sync, and all other commands of superreview's `generate.sh` that change something.

So never call one of the second group in this checkout to look at its output. Use a temporary project.

## Who reads files of a setup besides itself

| File or text | Read by | Run after a change |
|---|---|---|
| `team.mjs` | `semble.mjs`, `apply.mjs`, `setup-status.mjs` | their suites |
| `setup-status.mjs` | `update.mjs` of `plugin-update` with `--todo`; the suites of memory-sync, deadline and plugin-update | `bash brewtools/skills/plugin-update/tests/run.sh`; the line `No setup here needs work.` is pinned there |
| `stripMeta` in `setup-status.mjs` | mirrors `strip_meta_for_diff` in `bump-version.sh` (release-ci) | `setup-status.test.mjs` compares both |
| `review.sh.template` of superreview | `board.mjs` looks for the text `index(path, "/.claude/features/")` in it to see whether the review knows the new board | `task-board-setup` suites |
| values for the board in `references/slots.md` of superreview | repeated in `TIERS` in `apply.mjs` | `apply.test.mjs` |
| `intent-guard.md.template` | written by `generate.sh emit-agent`, which `teams-setup` calls in `references/mode-install.md` | superreview and teams suites |
| `LINE` and `LINE_AGENTS` in `generate.sh` of memory-sync, `LINE` in `freshness.mjs` of freshness-setup, the lines in `CLAUDE.md` or `AGENTS.md` | `OWNED_RE` in `text-guard.sh` of text-tools, which protects the lines | `bash brewtools/skills/text-optimize/tests/run.sh` |
| rule path, server name, state of semble | `semble-notice.mjs` of authoring-core | `bash brewcode/hooks/tests/run.sh` |
| templates of emitted skills | `validate-skill-regression.sh` of authoring-core fills their slots | `bash brewcode/scripts/tests/run.sh` |
| project-root recipe | source is `hooks-env.md` of authoring-core; copies in `semble.mjs`, `board.mjs`, `deadline.mjs` and `generate.sh` of memory-sync | the suite of each copy; report a wrong recipe to authoring-core instead of fixing one copy |

## An emitted file is added, moved, renamed or deleted

1. The list of files in the script of the setup.
2. Its object in `ROSTER`: `files` or `copies`, and `since` for a new required file.
3. Old installs: `upgrade` writes the new file, removes the old name if its text is ours, and keeps an edited one.
4. The stamp. `convention-setup`, `teams-setup`, `freshness-setup`, `superreview-setup`, `task-board-setup` and `memory-sync-setup` carry one `content_version` in `SKILL.md`, made from the rows in `EMITTED_SETS`: give release-ci the row `<SKILL.md>|<path>|`. A file that is only for the setup itself goes into `notEmitted` in `suite-bump-content-version.mjs` instead. `semble-setup` and `agent-deadline-setup` have no rows, because each of their assets carries its own stamp.
5. A file copied byte for byte has real numbers in its stamp, a filled one has slots; never both.
6. The template of an entry file has no `disable-model-invocation`: Claude must be able to call an emitted skill.

## A new setup

It needs an object in `ROSTER`, a place in `ORDER`, its line in `.claude/setup-skip.txt` on removal, the modes in the order of `.claude/rules/authoring.md`, a stamp with rows, a `README.md` and a `tests/run.sh`. The test of `setup-status` compares `ROSTER` with the folders that end in `-setup`. If it starts agents, look at `WRITES_AGENTS` and `COST` in `apply.mjs`. Whether Claude may start it itself is a ruling of the owner, not your choice.

## Removing a setup

Projects keep its files. Move it to `RETIRED` in `setup-status.mjs` with the paths it left and the sentence that says how to take them out, and give docs-site the text for the `**Migration:**` line.
