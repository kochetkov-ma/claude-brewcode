# Mode: STATUS

Read-only status of the E2E setup. No `AskUserQuestion`, no writes.

## T1: Agents

`.claude/agents/e2e-*.md`: per agent name, model, frontmatter `content_version`, mtime; count of the 5
roster names present. Hand-made `e2e-*` files outside the roster are listed as such.

## T2: Rules

- `{config.rulesPath}` (`.claude/e2e/e2e-rules.md`): exists? rule count (table rows with an id)?
  Absent = broken install (every e2e agent stops on its Rules Loading Protocol): top finding.
- `.claude/rules/e2e-conventions.md`: exists? rule count?
- `.claude/e2e/analysis.md`: exists? (`create` re-scans the repo without it)

## T3: Config + Freshness (the one home for version semantics)

`.claude/e2e/config.json` missing -> "Not configured. Run `/brewcode:e2e install`." Else read stack,
testFramework, testSourceDir, scenarioDir, compileCommand, runCommand and the stamps.

Compare each stamped `content_version` (config, rules file, each agent) against Phase 0
`CONTENT_VERSION:`, never against `PLUGIN_VERSION:`: that bumps every release, `CONTENT_VERSION` only
when this skill's content changed, so a cross comparison flags every install as stale forever.
`version` is provenance: show it, it never decides current/stale. No `content_version` key -> fall
back to `version` vs `PLUGIN_VERSION:` and say so. Neither key (pre-standard, had `lastSetup`) ->
`stale (legacy, unstamped)`. Never print `unknown`: it sorts against real semver; the running version
is never missing (Phase 0 hard-fails instead). Dates are information and never trigger a recommendation.

## T4: Artifacts

- Scenarios `{config.scenarioDir}/**/*.md`: count per domain and per frontmatter `status`
  (draft/approved/automated); a file without frontmatter (old group format) -> "legacy format".
- Tests: every test file under `{config.testSourceDir}` by the framework's own naming (e.g.
  `*.spec.ts`, `test_*.py`, `*Test.java`), not an `*e2e*` name filter.

## T5: Output (Results of the Output Format)

```markdown
## Infrastructure
| Component | Status | Details |
|-----------|--------|---------|
| Agents | {N}/5 roster | {list; stale ones marked} |
| Project rules | {exists/missing} | {N} rules |
| Conventions export | {exists/none} | {N} rules |
| Analysis cache | {exists/missing} | |
| Config | {exists/missing} | stack: {X}, framework: {Y} |

## Artifacts
| Type | Count | Location |
|------|-------|----------|
| Scenarios (draft / approved / automated / legacy) | {N} / {N} / {N} / {N} | {path} |
| Test files | {N} | {path} |

## Freshness
| Item | content_version | Last updated |
|------|-----------------|--------------|
| Config | {value or fallback} | {last_updated} |
| Rules file | {value} | {last_updated} |
| Agents | {current N / stale N} | -- |
| Skill content (running) | {CONTENT_VERSION} | -- |
| Plugin (running) | {PLUGIN_VERSION} | -- |
```

Next Steps (only those that apply):
- No config or agents < 3 -> `/brewcode:e2e install`.
- Roster names missing, or any agent stale -> `/brewcode:e2e install` -> "Upgrade in place".
- Config or rules file stale (agents current) -> `/brewcode:e2e rules`.
- Approved scenarios without a test -> `/brewcode:e2e create`.
- Legacy scenario files -> `/brewcode:e2e update "split scenarios one per file"`.
