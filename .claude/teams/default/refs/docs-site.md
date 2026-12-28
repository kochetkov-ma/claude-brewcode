---
last_updated: "2026-12-26"
update_every: 7d
---

# docs-site: details for some tasks

## Mod clips, `assets/brewmods/`

Full description: `assets/brewmods/src/README.md`. Read it before you record.

- `assets/brewmods/<name>.gif` is the source, `web/docs/public/brewmods/<name>.gif` the copy for the site. `record-gifs.mjs <name>` writes both; `--check` fails when their bytes differ. Never replace only one of them.
- Stories: `placeholders`, `placeholders-full-text`, `plan-effort`, `reminders`, and the drawn twins `hub-mini-light` and `hub-mini-dark`, which are always recorded together.
- `hub.gif` has no story: `record-gifs.mjs hub --check` ends with rc 2 and the usage line. That is no defect. If `hub.gif` changes, `hub-still.png` is cut again with the command in that README.
- To change a screen, capture it again into `assets/brewmods/src/<name>.captures/`, then `--embed` writes `<name>.data.js`. The storyboard `<name>.story.js` is edited by hand.
- `<name>.gif` addresses are linked from outside: never rename one.
- Recording needs ffmpeg, gifsicle, Google Chrome, the network and `playwright-core` 1.64.0, installed in a temporary folder and never in this repository. A new capture also needs a real Claude Code session in tmux. If one of them is missing, return the task with the name of the clip and the lines that changed.
- `WARN copies-app` means that the copy on the separate site brewcode.app differs. Report it; that site is not in this repository.

## Demos in the root README, `assets/demos/`

Full description: `assets/demos/src/README.md`.

- `superreview`, `task-board` and `text-optimize` quote lines of shipped files. The quotes are the `facts` in `assets/demos/src/scenarios/<name>.json`; they come from `brewcode/skills/superreview-setup/`, `brewtools/skills/task-board-setup/templates/` and `brewtools/skills/text-optimize/`. The owners of these files (setup-engineer, text-tools) can break a demo without a red suite.
- `manifest-hash` fails and `facts` passes: the source changed, but the shown lines still stand in it. `node assets/demos/src/record.mjs all --rehash` renews the hashes in `assets/demos/src/manifest.json` without a recording.
- `facts` or `recorded` fails: the GIF shows something that is no longer true, or GIF and scenario do not match. `--rehash` refuses. Run the skill for real, write the scenario from that transcript, record again. Never change only the quoted line in `facts`: the picture would stay wrong and the check green.
- A version bump alone fails nothing: the hashes leave out the stamp lines.
- "Illustrative animation" stands in the README under each demo and stays there. The docs site shows no demos.

## Release notes

- Order in a section: `## vX.Y.Z (YYYY-MM-DD)`, `> Docs:` links, `**What changed for you**`, `**Removed**`, `**Migration:**`.
- The reader in `brewtools/skills/plugin-update/scripts/update.mjs` ends a list at the first line after a bullet that is neither a bullet, nor blank, nor indented. A paragraph between two bullets therefore hides all bullets after it. Indent a continuation line.
- It shows at most 5 bullets per version and 40 in total from `**What changed for you**`; entries of `**Removed**` and `**Migration:**` are never cut. What a user must do belongs into `**Migration:**`.
- Write the section before the version bump. `bash .github/scripts/validate-release.sh plugins` checks the section of the version in `.claude-plugin/marketplace.json`, so before the bump it says nothing about the new one.
- Size limit 150 KB: `wc -c RELEASE-NOTES.md` before you add a section. Over it, cut the oldest minor versions and correct the line under the title: the oldest version left, and its second link, which must name a tag whose file still holds the cut versions (v6.16.1 holds everything before 6.16.2).
- `brewtools/skills/plugin-update/tests/suite-flow.mjs` checks every version left. It goes red if the line under the title does not name the oldest one, or if a paragraph hides bullets.
- A release-notes text already released may be corrected on `main`, but the published GitHub release keeps the old text.

## Values that stand in many documents

Search them, never rely on a remembered list:

- Minimum Claude Code of the mods, now 2.1.333: `rg -n "2\.1\.333" README.md UPDATE.md .github/release-footer.md web/docs/src web/docs/public/llms.txt assets/brewmods/src/banner-reminders.html`. After a change in the banner render its PNG again, command in `assets/brewmods/src/README.md`
- Number of skills and agents, now 14 and 6 in total: `rg -n "[0-9]+ (skills|agents)" README.md web/docs/src web/docs/public/llms.txt`. The overview page of a plugin states its own numbers.
- List of plugins and mods with their install commands: `rg -ln "brewmod-reminders" README.md UPDATE.md .github/release-footer.md web/docs/src web/docs/public/llms.txt`

What the searches do not tell you:

- `web/docs/src/components/mdx/InstallPrompt.astro` builds the install and update prompts and has its own list of plugins and its own version check. A new plugin or mod is added there too.
- Mod READMEs and the marketplace descriptions name the minimum version as well: mod-engineer and release-ci change those.
- Two headings of the root README are link targets in other files: "Claude Code mods" (the three mod READMEs) and "Install in 30 seconds" (the release footer). A renamed heading breaks these links, and no check reports it.
- `__TAG__` in `.github/release-footer.md` is replaced by the release tag at every place. A missing footer stops the release.
