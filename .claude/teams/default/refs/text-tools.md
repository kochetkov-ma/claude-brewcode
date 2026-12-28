---
last_updated: "2026-12-23"
update_every: 7d
---

# text-tools: details for some tasks

## The generator of the Codex copies stops

`node .codex/scripts/generate-compat.mjs` prints all problems at once and writes nothing.

| Message | Cause | What to do |
|---|---|---|
| `PATCHES entry must match once, matched 0 times` | you reworded a sentence that holds only in Claude Code | take the new wording into the `from` of the entry, and check that its `to` still says the same for Codex |
| `PATCHES entry must match once, matched 2 times` | the sentence stands twice | make `from` longer until it is unique |
| `RULES entry matches nothing, delete it` | no copied text contains the text any more | delete the rule, or restore the sentence if it went by mistake |
| `DENY token ... left in` | a word that is false in Codex, for example `Claude`, a model name, `notification`, "end the turn" | say it in neutral words in the source; only if Claude Code needs the exact words, add a patch or a rule |
| `render() does not say what Codex gets of this file` | a new kind of file in a skill folder | decide with release-ci whether Codex needs it; `render()` belongs to release-ci |
| `no one-line description in double quotes` | the form of `description` | one line in double quotes |

- Rules run in the order of the table, after the patches of a file: a patch sees the original text, a rule already patched text.
- Copied are `SKILL.md` without the section `## Notes`, `LICENSE`, `scripts/` and the worker. So a sentence that Codex needs must not stand in `## Notes`, and Claude Code permissions belong there.
- Read the diff of `brewtools/.codex/` after each run: a rule can match in a sentence for which it was not meant, and no check sees that.
- The sentences of the prompt contract are the same in many skills, and some rules match them. authoring-core tells you when they change; then run the generator too.

## text-guard.sh

- Order: `scan`, `snapshot`, drafts, `verify`, `commit`; `restore` puts the original back only while the target is still what `commit` wrote. Exit codes: 1 gate or refusal, 2 usage or state, 3 precondition.
- `SKILL.md` decides by the printed marks: `SEEN`, `SMALL`, `TOTAL:`, `FILE:`, `DRAFT:`, `DIFF:`, `REPEAT`, `LINK`, `ACCEPT:`, `NO_GAIN`, `COMMIT_REFUSED`, `RESTORE_REFUSED`. A renamed mark needs `SKILL.md`, the worker and the tests in the same commit.
- `MIN_BYTES` (4,000 bytes) and `NEW_PCT` (20 %) decide when a run is worth it. The first number also stands in `SKILL.md`.
- Every call in `SKILL.md` is one command in the shape that `allowed-tools` approves. A pipe, a variable or a second command makes it ask, and in `claude -p` it is refused.
- `suite-policy.mjs` pins the frontmatter, the order of the subcommands, the numbered descriptions of the agents and that `## Notes` is the last section.
- A saving counts only on real files that a model loads. A better wording that saves nothing measurable is no reason to change the skill.

## Paid runs of text-human

`bash brewtools/skills/text-human/tests/eval.sh trigger|quality [model]`, by default with `sonnet`. It starts headless sessions at the same time, 8 for `trigger` and 6 for `quality`, and needs a login. rc 1 on any miss.

- `trigger`: six requests must start the skill, two similar ones must not. Needed after every change of `description`; then enter the new text in `suite-invariants.mjs`.
- `quality`: facts kept, typical phrases gone, clean text untouched, typos only in chat. Needed after a change of the rules, registers or typo section.
- The result varies between runs. On a miss read the transcript in the printed folder before you change a rule, and do not loosen the expectation to get a green run.

## plugin-update and the release notes

- `update.mjs` reads headings `## vX.Y.Z` and the labels `**What changed for you**`, `**Removed**` and `**Migration:**`, each alone on its line and spelled exactly like this. A line that starts with `❗` before the first bullet is the requirement.
- It shows at most 5 bullets per version and 40 in total; `**Removed**` and `**Migration:**` are never cut. A bullet that also stands under `**Migration:**` is shown once.
- `suite-flow.mjs` reads the real `RELEASE-NOTES.md`: every version needs 2 to 5 bullets, the parser must find as many as stand there, and the line under the title must name the oldest version. A cut of old versions needs no change here.
- A plugin that is missing from a readable catalog counts as gone, without a list of names. If the catalog cannot be read, nothing is gone.
- The table of setups comes from `setup-status.mjs --project <dir> --todo` of the brewcode copy that was just installed, so the output of an older or newer version must not break the report.

## deploy-admin

- `suite-deploy-admin.mjs` runs the release fence and the CI fence with false `git` and `gh` commands. There is exactly one of each: a second example of the same kind breaks the test.
- The levels stand in the table "Safety Rules": READ and LOCAL are free, SERVICE, DELETE and PRIVILEGE are gated. A new command in the text needs a level. A step of the release flow must not become DELETE or PRIVILEGE, else one approval no longer covers the flow.
- The four forms of approval stand in "Authorization". A new form must name its target.
- The agent names exactly the two files in `brewtools/references/`; a third file needs the suite too. A section that these files point to must exist in the agent.
- `brewtools/references/` has no `verified_on` line. Check commands and defaults for Docker, SSH or GitHub against the official documentation before you change them, and ask the caller for the page if you cannot reach it.
