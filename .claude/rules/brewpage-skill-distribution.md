---
paths:
  - "brewdoc/skills/publish/**"
  - "skills/brewpage-publish/**"
  - "skills/brewpage-publish-safe/**"
  - "openclaw/brewpage-publish/**"
  - "openclaw/brewpage-share/**"
  - ".codex/scripts/sync-brewpage-publish.mjs"
  - "RELEASE-NOTES.md"
last_updated: "2026-12-23"
update_every: 7d
---

# BrewPage skill distribution

| Destination | Shipped source folder |
|---|---|
| Claude Code BrewDoc plugin | `brewdoc/skills/publish/` |
| Tessl and other compatible standalone catalogs | `skills/brewpage-publish/` |
| Skillstore Safe | `skills/brewpage-publish-safe/` |
| OpenClaw and ClawHub | `openclaw/brewpage-publish/` |
| ClawHub, small skill: one page or file, no scripts | `openclaw/brewpage-share/` |

Edit shared behavior in BrewDoc and regenerate the standalone copies with `node .codex/scripts/sync-brewpage-publish.mjs`. Validate each host's frontmatter and keep permissions limited to its actual tools. The generic entry uses a scalar `allowed-tools` field.

`openclaw/brewpage-share/` is written by hand and not synced. It stays without scripts, saved history, `.gitignore` edits and environment values; whatever needs more belongs to `brewpage-publish`.

Skillstore Safe is a separate REST package. Use its `VERSION` and `skillstore-safe-vX.Y.Z` tags. Keep its credential handling in private OS application state. Preserve the regular variants' private receipt delivery, and verify their package bytes when publishing a Safe-only release.

Every request to brewpage.app sends User-Agent `<client>/<version> (+https://brewpage.app)` (`BP_UA` in each publish copy's `brewpage-lib.sh`, also on shown curl commands): `ClaudeCode/<plugin version>` for `brewdoc/skills/publish/` and `skills/brewpage-publish/` (kept by `bump-version.sh`), `OpenClaw/<ClawHub version>` for `openclaw/brewpage-publish/` (bump by hand before each ClawHub publish), `OpenClawShare/<its version>` for `openclaw/brewpage-share/`, `BrewPageSkillstoreSafe/<VERSION>` for `skills/brewpage-publish-safe/`.

Before submitting, pin the destination's exact version and source commit. Check the actual package members and modes, relative references, tool permissions, and owner-token history and recovery exclusions. Read back the published version, installed contents, and provider assessment independently.
