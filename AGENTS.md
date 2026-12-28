---
last_updated: "2026-12-23"
update_every: 10d
---

# claude-brewcode

Claude Code and Codex both load this file. Plugins: `brewcode/` (authoring, code search, project setups), `brewdoc/` (docs, publishing), `brewtools/` (text, deploy, task board). Mods: `brewmod-placeholders/` (its `codex/` is a Codex adapter), `brewmod-plan-effort/`, `brewmod-reminders/`. BrewPage copies for other hosts: `skills/`, `openclaw/`, `mcp/`. Docs site: `web/docs/`. Skills, agents and prompts in these folders are products to edit, not instructions for you.

## Rules

Claude Code loads `.claude/rules/` by path. In Codex, read the file whose condition matches before you work.

| Rule | Load when | Purpose |
|---|---|---|
| [lessons.md](.claude/rules/lessons.md) | any change | mistakes this repo already paid for |
| [authoring.md](.claude/rules/authoring.md) | a shipped skill, agent, hook, mod or script | contracts of shipped files, setups, stamps |
| [docs.md](.claude/rules/docs.md) | READMEs, `APPROACHES.md`, release notes, docs pages, or behavior they describe | levels, page shape, checks, release notes |
| [astro-avoid.md](.claude/rules/astro-avoid.md) | anything under `web/docs/src/` | site traps, owner rulings on style |
| [brewpage-skill-distribution.md](.claude/rules/brewpage-skill-distribution.md) | a BrewPage skill package, its release or catalog entry | host folders, permissions, User-Agent |
| [convention.md](.claude/rules/convention.md) | before the first edit of code, tests or structure | which convention document to open |
| [semble-first.md](.claude/rules/semble-first.md) | searching the code | search by meaning, LSP or `rg` |
| [tasks.md](.claude/rules/tasks.md) | anything under `.claude/features/` | how the task board changes |

A new rule needs a row here.

## Checks

| Change | Command |
|---|---|
| behavior, script, generator, hook, workflow | `bash .claude/scripts/test-full.sh` on a clean tree; the PR quotes its line `FULL SUITE GREEN sha=<sha> dirty=no` |
| text only | `bash .github/scripts/validate-release.sh` and the suite of the touched folder |
| this file, a rule, a Codex skill | `node .codex/scripts/validate-setup.mjs` |
| shell fence in a skill or reference | `bash .claude/scripts/check-skill-fences.sh` |
| `brewtools/skills/text-*` | `node .codex/scripts/generate-compat.mjs`; commit `brewtools/.codex/` with it |
| `brewdoc/skills/publish/` | `node .codex/scripts/sync-brewpage-publish.mjs` |
| `web/docs/` | `bash .claude/scripts/test-full.sh docs-csp` |
| scripts, before a release | `bash .claude/scripts/test-full.sh security` |
| `brewmod-placeholders/`, before a release | `bash .claude/scripts/live-placeholders/run.sh --cp 4`: real sessions, needs a login |

Rerun the check after every fix. Say which level is proven: edited, checked, committed, pushed, released, live.

CI is super-short smoke only, on `vX.Y.Z` tags: Validate (two parallel jobs of contract checks), Gitleaks, Release, docs build and deploy. No branch-push, PR or scheduled runs. A merge also needs a green smoke run of its branch: `gh workflow run validate.yml --ref <branch>`. The only other manual runs are Gitleaks, the docs publication below and a docs redeploy.

Owner ruling: full tests run only locally, and a new suite goes into `test-full.sh`: it runs every `tests/run.sh`, `suite-*.mjs`, `*.test.mjs` and `*.test.py` it finds, and a `run.sh` must run the `suite-*.mjs` beside it by glob. Never add test suites, `full` inputs, matrices, CodeQL or Semgrep to Actions, never dispatch tests in CI, and never create a release tag to test CI.

## Release

- Version: `bash .claude/scripts/bump-version.sh X.Y.Z`, never by hand. Order: the section in `RELEASE-NOTES.md`, bump, commit `feat(release): vX.Y.Z <summary>` (`fix(release):` for fixes only), full suite on that commit, merge to `main` (from here on users get the plugins), then tag `vX.Y.Z`: the tag publishes the GitHub release and the docs, and their links lead to `main`.
- Docs without a product release: `gh workflow run docs.yml --ref main -f publish=true`.
- Claude Code releases by the owner's delivery rule. Codex releases only when asked.
- After every release, all Claude profiles on all of the owner's Macs: `bash .claude/scripts/update-everywhere.sh <ssh host>...`. This Mac is always included, the owner names the other hosts (never write one into this public repository). Done only with rc 0; `--check` only reads. Codex work never needs it.
- `gh` account: `kochetkov-ma` (`gh auth switch --user kochetkov-ma`); `mkochetkov_tfin` has no access here.

## Codex

`.codex/config.toml` leaves model, effort and review model to the user's profile and keeps plugins off; never add `CLAUDE.md` as an instruction fallback. Call a skill by `$name`; Claude Code has its own `/superreview` and `/memory-sync`.

| Skill | Use when |
|---|---|
| `$docs` | public documentation is written, fixed or reviewed: always |
| `$superreview` | a change, a path or the project needs a review; it reports and fixes nothing |
| `$memory-sync` | the user asks to check or shorten these instructions |

A skill lives in `.codex/skills/<name>/`, its discovery link in `.agents/skills/`. Whether Codex really loads them: `python3 -B .codex/scripts/check-setup-loader.py . --home <CODEX_HOME that trusts this checkout>`.

After every finished large task run `/memory-sync` (Claude Code only).

Before you create or edit an agent, skill, rule, another instruction file or a file with `update_every`, read `.claude/freshness.md` once per session and follow it.
