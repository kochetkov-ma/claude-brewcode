# Codex workspace

Three Claude Code plugins: `brewcode/` (skill/agent/rule authoring, semantic search, setup skills), `brewdoc/` (documentation), `brewtools/` (text and ops utilities, subagent-guard setups). Three mods use Claude Hooks Modules: `brewmod-placeholders/`, `brewmod-plan-effort/`, `brewmod-reminders/`; `brewmod-placeholders/codex/` is a native Codex hook/external editor adapter. Claude product files are a separate compatibility surface.

- Inherit the global model and reasoning effort. Reviews follow the session. Keep Codex plugins and remote plugins disabled.
- Native instructions: this file and `.codex/rules/`; skills: `.codex/skills/` with discovery aliases in `.agents/skills/`; agents: `.codex/agents/*.toml`. `.codex/plugins/` is a generated compatibility mirror, not an active plugin dependency.
- Do not configure `CLAUDE.md` as a Codex instruction fallback. Read Claude source files when modifying those products, not as Codex runtime instructions.
- `gh`: switch with `gh auth switch --user kochetkov-ma` when needed; `mkochetkov_tfin` has no repository access.

## Native skills

Read `.codex/skills/<name>/SKILL.md` before use. Invoke by `$name`, not Claude slash commands.

| Skill | Use when |
|---|---|
| `$docs` | Creating, updating, fixing, or reviewing public documentation; mandatory for those changes |
| `$superreview` | Deep project review |
| `$brewcode-review` | Reviewing Brewcode product changes |
| `$memory-sync` | Explicitly requested instruction/memory synchronization |
| `$claude-plugin-guide` | Looking up Claude Code plugin development contracts |

## Rule index

Before work, read each rule whose condition matches (`paths` metadata does not enable Codex autoloading). Keep this index synchronized with `.codex/rules/*.md`.

| Rule | Load when | Purpose |
|---|---|---|
| [.codex/rules/avoid.md](.codex/rules/avoid.md) | Any implementation or validation change | Prevent version drift, destructive edits, and shell failure traps |
| [.codex/rules/best-practice.md](.codex/rules/best-practice.md) | Any implementation; Claude product skills/agents; requested releases | Claude product authoring, setup lifecycle, releases, and native execution |
| [.codex/rules/docs-workflow.md](.codex/rules/docs-workflow.md) | Public docs or public behavior changes; requested releases | Mandatory native documentation workflow and exemptions |
| [.claude/rules/brewpage-skill-distribution.md](.claude/rules/brewpage-skill-distribution.md) | BrewPage publishing skill packages, releases, or catalog submissions | Host-to-folder mapping, Skillstore Safe release isolation, and package checks |
| [.codex/rules/semble-first.md](.codex/rules/semble-first.md) | Code discovery or search-engine changes | Semantic search when available; exact and exhaustive search boundaries |
| [.codex/rules/astro-avoid.md](.codex/rules/astro-avoid.md) | Astro, MDX, or docs-site changes | Astro and Starlight failure patterns |
| [.codex/rules/astro-best-practice.md](.codex/rules/astro-best-practice.md) | Astro, MDX, or docs-site changes | Proven Astro and Starlight patterns |
| [.codex/rules/web-accessibility.md](.codex/rules/web-accessibility.md) | Web UI or docs-site changes | Accessible web content and interaction |
| [.codex/rules/docker-avoid.md](.codex/rules/docker-avoid.md) | Dockerfiles, Compose, or container changes | Container anti-patterns |
| [.codex/rules/docker-best-practice.md](.codex/rules/docker-best-practice.md) | Dockerfiles, Compose, or container changes | Container configuration and verification |

## Validation and release

- CI is super-short smoke only, run on stable `vX.Y.Z` tags: Validate (2 parallel smoke jobs), Gitleaks, Release, Docs build/deploy. No branch-push, PR, or scheduled runs. Only manual dispatches: smoke `gh workflow run validate.yml --ref <branch>`, Gitleaks, docs `publish=true` on `main`, and Deploy Docs redeploy. Do not create a release tag to test CI.
- Forbidden: adding test suites, `full` inputs, matrices, CodeQL, or Semgrep to Actions, and dispatching tests in CI. Full tests run only locally.
- Merge gate for behavior, generator, hook, or workflow changes: `bash .claude/scripts/test-full.sh` on a clean tree at the candidate SHA prints a `FULL SUITE GREEN sha=<SHA>` footer (record it) and CI smoke is green. Text-only changes: smoke plus the relevant local check.
- New suites go into `.claude/scripts/test-full.sh`; smoke `check-shards.sh` fails on a suite missing there. Before a release that touches scripts, also run `bash .claude/scripts/test-full.sh security`.
- Native setup: `node .codex/scripts/validate-setup.mjs`. In a profile that already trusts this checkout, verify discovery with `python3 -B .codex/scripts/check-setup-loader.py . --home "${CODEX_HOME:-$HOME/.codex}"`. User skills linked into this checkout retain user scope.
- For generated Codex skills and agents (including TextOptimize), run `node .codex/scripts/validate-compat.mjs` to check source and mirror parity.
- Claude skill shell fences run in zsh (Claude Code's Bash tool on macOS) and bash: follow [Executable Bash](brewcode/references/design-patterns.md#executable-bash); after any fence edit run `bash .claude/scripts/check-skill-fences.sh` (rc 0).
- Docs build: `npm --prefix web/docs run build`; docs check is local: `bash .claude/scripts/test-full.sh docs-csp` (build + CSP). Authorized docs-only publication: `gh workflow run docs.yml --ref main -f publish=true` publishes/deploys without a product release; other refs are rejected. Use the native `$docs` workflow for public documentation changes; implementation, instructions, and work reports are exempt.
- Every request to brewpage.app sends User-Agent `<client>/<version> (+https://brewpage.app)` (`BP_UA` in each publish copy's `brewpage-lib.sh`, also on shown curl commands): `ClaudeCode/<plugin version>` for `brewdoc/skills/publish/` and `skills/brewpage-publish/` (kept by `bump-version.sh`), `OpenClaw/<ClawHub version>` for `openclaw/brewpage-publish/` (bump by hand before each ClawHub publish).
- Version source of truth: `bash .claude/scripts/bump-version.sh X.Y.Z`; do not hand-edit version carriers. It synchronizes product manifests, stamps, versioned docs, and the `.codex/` compatibility mirror; read the script for current coverage.
- Release only when explicitly requested; Claude Code releases autonomously under its separate policy. Commit `feat(release): vX.Y.Z <summary>` (`fix(release):` for a fix-only release), tag `vX.Y.Z`. Include affected documentation links in `RELEASE-NOTES.md` through `$docs`. Native Codex work does not require installing or refreshing Claude plugins.
- After every fix, rerun the relevant check before reporting success. Distinguish edits, validation, commit, push, and release status.
