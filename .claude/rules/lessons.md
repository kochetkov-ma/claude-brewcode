# Lessons

- Authoring refs drifted 31 CC releases (2.1.309 -> 2.1.340) and CI pinned an older CC than refs claimed -> on each refresh bump `CLAUDE_CODE_VERSION` (pinned in validate.yml only) together with refs `verified_on`, run mods-ref-check + suite-creator-contract -> one version for docs and gates.
- Frontmatter limit assumed "64000 bytes" -> probe with `claude plugin validate --strict`: CC counts UTF-16 units of the FM incl. trailing newline, fails > 65536 -> probe boundaries before encoding a limit in a validator.
- `claude plugin validate --strict` type-checks mod modules AND tests since 2.1.323; ICON_MISSING is only a directory-listing warning -> read the failing finding, don't guess from warnings.
- Removing a plugin from the marketplace broke updates for users who still had it -> plugin-update treats any own plugin missing from the readable catalog as gone, generically (no named lists), and prints a scoped uninstall (`--scope project` for project installs).
- Skill usage evidence: transcripts in every `~/.claude*/projects` keep ~5 days, usage counters from 11-01 -> combine both plus setup outputs before declaring a skill unused.
- Dispatchable heavy CI (a `full` Validate input plus a separate Tests workflow: 13 jobs, ~5 min wall per run) -> owner ruling: CI is smoke only (2 parallel tag jobs); full tests run only locally via `bash .claude/scripts/test-full.sh`, new suites go there (check-shards enforces); never add suites/`full` inputs/CodeQL/Semgrep to Actions or dispatch tests in CI.
