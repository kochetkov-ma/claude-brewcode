---
last_updated: "2026-12-23"
update_every: 7d
---

# Reference of brewpage-publisher

Read the section your task needs.

## Add, move or rename a file of the skill

1. Create it in `brewdoc/skills/publish/references/` or `scripts/`. The sync knows only these two folders and `SKILL.md`.
2. Enter it in the list `files` at the top of `.codex/scripts/sync-brewpage-publish.mjs`.
3. A reference also goes into `RECIPES` in `brewdoc/skills/publish/tests/suite-standalone.mjs`, which pins the members of the folder in all three packages. For scripts there is no such list.
4. Run the sync. It never deletes: after a removal or a rename it stops with `Unexpected package member` until you delete the old file in both copies.
5. Keep the executable bit of a script right in the source; the sync copies it and `--check` compares it.

OpenClaw has one reference more. The script cuts `publishing.md` at the heading `## Use direct REST through the bundled runner` and writes the second half as `rest-runner.md`, because ClawHub scans every reference on its own. So keep that heading, and keep everything that belongs to the runner below it.

## Sentences the sync script quotes

They stand in `SKILL.md`, `references/publishing.md`, `references/ownership.md`, `scripts/brewpage-lib.sh` and `scripts/brewpage-run.sh`; three of them are comments in the scripts. Before you reword something there, search its words in `sync-brewpage-publish.mjs`. Each quoted text must occur exactly once in the source file.

What the script changes on purpose: the name of the skill, the frontmatter, the way to ask the user, for OpenClaw also the path of the runner, the place of the history file (workspace root instead of `.claude/`), the User-Agent and a description that names the handling of the owner key and the only host. ClawHub reads that description as the declared scope of the skill: if the runner writes a new file or calls a new host, extend it.

## Limits

| Limit | Value | Places |
|---|---|---|
| Files of a site | 300 | `scripts/publish.mjs`: the text `OVER_ARCHIVE`, the checks in JavaScript and the embedded Python program |
| One file; one video | 5 MB; 20 MB | the same places, `sizeLimit` |
| All files of a site | 20 MB | the same places |
| Unpacked, system files included | 40 MB | `OVER_ARCHIVE` and the check while unpacking |
| Zipped | 25 MB | `OVER_ARCHIVE` and two size checks |
| Private history and ignore file | 8 MiB | `LIMIT` in `scripts/history.py`, and the error texts there |

- The service decides about sites. `bash brewdoc/skills/publish/scripts/brewpage-run.sh limits` reads its present values; it is a read-only request to the live service. Compare before you change a number, and never raise a local limit above the service.
- Safe has its own `publish.mjs` and `history.py` with the same numbers. A change there is a Safe release.
- For users the site limits stand in `publish.mdx` (docs-site).

## MCP setup notes

`mcp/brewpage/README.md` pins the package `brewpage-mcp` at three places, and `publish.mdx` (docs-site) at one more. Before you change the version, read the current one from the npm registry and change all of them together; never write `@latest`. The number of tools and the sign-in steps in this file are facts about another repository: check them at `https://github.com/kochetkov-ma/brewpage-openapi` before you repeat them.

## Release for ClawHub

The version belongs to the package and is independent of the plugin version.

1. Set the new number in `BP_UA` in `openclaw/brewpage-publish/scripts/brewpage-lib.sh`. This is the only line of a generated file that you edit: the sync reads the number there and keeps it.
2. Run the sync; it carries the number into `SKILL.md`.
3. Set it by hand in the `curl` line of `openclaw/brewpage-publish/README.md`.
4. Run the suite `standalone`. It compares the three places, but it cannot know whether the number was raised.
5. Give docs-site the fact that the package is ready in this version, for the release notes.

## The small ClawHub skill `brewpage-share`

`openclaw/brewpage-share/` holds only `SKILL.md`, `README.md` and `LICENSE`: two commands, one upload, one receipt file that the user chooses. No sync writes it.

1. New version: `version` in the frontmatter and `OpenClawShare/<version>` in the `curl` line of `SKILL.md`. `bash brewdoc/skills/publish/tests/run.sh share` compares them and runs both commands against the fake `curl`.
2. `README.md` is the promotion page: no superlatives, no number of storage days, "unlisted" instead of "private". `SKILL.md` names the days.
3. After a change of an instruction run it with Haiku against a fake `curl`: without a yes nothing is sent, with a password in the file nothing is sent, after a timeout nothing is sent again.

## Scan a package as ClawHub does

ClawHub runs NVIDIA SkillSpector. It pins the commit as `SKILLSPECTOR_REF` in `docker/clawscan-runtime/Dockerfile` of `openclaw/clawscan`, at the commit named in `scripts/security/clawscan-source-commit.txt` of `openclaw/clawhub`. Install that commit and its `shfmt` outside the repository.

- Copy the package into a folder with a neutral name such as `skill` first: under its own name the scanner skips the rule for foreign skill paths and reports too little.
- `--no-llm` needs no key. `SKILLSPECTOR_PROVIDER=claude_cli` adds the model stage through the login of the local `claude`; its findings vary, so run it more than once.
- Control: `brewpage-publish` 1.1.9 gives 5 findings and score 56 without the model stage. A credential file name such as `secrets.json` in the OpenClaw README adds a finding (PE3) and raises it to 73: describe such files there without an example name.

## Release of Skillstore Safe

1. Raise `skills/brewpage-publish-safe/VERSION`. The runner reads the file and builds its User-Agent from it.
2. Run `node .codex/tests/brewpage-publish-safe.test.mjs`, and the publish suites, which also check that Python in Safe starts isolated.
3. The commit gets the tag `skillstore-safe-vX.Y.Z` with exactly this number. You do not set it unless the task says so; name it in your report.
4. A release only for Safe must leave the regular packages unchanged: `node .codex/scripts/sync-brewpage-publish.mjs --check` and an empty diff in `brewdoc/skills/publish/`, `skills/brewpage-publish/` and `openclaw/brewpage-publish/`.

The checks before and after a submission are in the last paragraph of `.claude/rules/brewpage-skill-distribution.md`. "Submitted" is not "published": report the version you read back from the catalog.
