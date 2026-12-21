# Superreview setup

<p align="center"><img src="../../../assets/demos/superreview.gif" width="800" alt="Terminal animation: a review skill is generated for a repo, wires domain experts and an intent guard, runs on a payments refund flow, and ends with a minor-drift verdict from a read-only report."><br><sub>Illustrative animation: generate a review skill, it wires domain experts and an intent guard, run it on a change, get a drift verdict and findings in a read-only report.</sub></p>

Reads your project and writes a review skill into it: `.claude/skills/superreview/` and the agent `.claude/agents/intent-guard.md`. After that `/superreview` reviews your changes, without this plugin.

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewcode@claude-brewcode
```

## Usage

```
/brewcode:superreview-setup install, weight reuse highest
```

Write the prompt in any language. Without a prompt you get `status`, or `install` when there is no review yet.

| Mode | What happens |
|---|---|
| `status` | shows whether the review is installed, enabled and complete; changes nothing |
| `install` | reads the project, asks once about what it does not tell, writes the review. Offers to create agents for parts of the code that have no expert |
| `upgrade` | merges the current templates into your files and shows the diff first. Your edits and removed sections stay; where both sides changed the same lines you choose. Name a fact, such as "the database moved to `infra/db`", to change that value |
| `enable`, `disable` | shows or hides `/superreview`, deletes nothing |
| `uninstall` | deletes the review folder after one question; keeps reports and `intent-guard.md` |
| `purge` | the same, and deletes the reports |

## The emitted review

```
/superreview the refund flow                   # quick: build gates and "is this what was asked?"
/superreview deep review of the refund flow    # also experts, scope check, validation of every finding
```

| Part | Quick | Deep |
|---|---|---|
| Intent: asked against delivered, 12 kinds of drift | yes | yes |
| Your build, lint, type and test commands | yes | yes |
| Your domain agents, chosen by the changed files | no | yes |
| Scope: work nobody asked for, work left undone | no | yes |
| A second agent tries to refute each finding | no | yes |

The result is one report, `.claude/reports/<time>_superreview/REPORT.md`, sorted P0 to P3. The review changes no project file.

## Files to commit

```
.claude/
  agents/intent-guard.md
  skills/superreview/
    SKILL.md, references/, scripts/review.sh
    slots.txt     # your project's values: agents, paths, gates, tracker
    .baseline     # gzip tar of the templates this version was made from
```

`upgrade` needs `slots.txt` and `.baseline` to tell your edits from ours, so commit them with the rest. An install up to 6.16.1 has neither: keep its files with `upgrade` and "keep my files", or start clean with `uninstall` and `install`.

## Documentation

[superreview-setup](https://doc-claude.brewcode.app/brewcode/skills/superreview-setup/)
