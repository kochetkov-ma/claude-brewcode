---
paths:
  - "**/README.md"
  - "UPDATE.md"
  - "RELEASE-NOTES.md"
  - "web/docs/**"
  - ".github/release-footer.md"
---

# Public documentation

- Changed behavior changes every level that names it: root README, plugin README, skill README, the `.mdx` page, `navigation.ts`; also `llms.txt`, `release-footer.md`, `InstallPrompt.astro`. Find them with `rg`. Counts come from disk, for hooks from the handlers registered in `hooks.json`.
- English, plain, for the user first: what it does, when to use it, one example to copy with its result, then arguments and internals. Describe the current state, not its history.
- Page: `title` up to 60 characters, `description` 50-160, one `# H1` in the body (the layout adds none), every import used. Copy the shape of the newest page in the same folder. Footer: CardGrid with the overview, the GitHub source and one related page, then `<UpdateNotice />`.
- Rules for components, icons, emoji, colors, Callouts: `astro-avoid.md`.
- Layouts keep: skip link to `#main-content`, landmarks, `aria-label` on every `nav`, `aria-current="page"`, canonical and OG/Twitter tags built from `Astro.site`.
- Check: `bash .claude/skills/docs/scripts/check-links.sh [files]` (internal links and MDX traps), then `bash .claude/scripts/test-full.sh docs-csp`; after `.astro`, `.ts` or lockfile edits also `npm --prefix web/docs run check`. Let a second agent read changed pages against the source.
- After a release: `bash .claude/skills/docs/scripts/verify-deploy.sh vX.Y.Z` proves the live build; open one changed page and find its new sentence. Publication without a release, redeploy, server: `web/docs/README.md`.

## Release notes

`## vX.Y.Z (YYYY-MM-DD)`, then `> Docs:` links, then `**What changed for you**` with 2-5 bullets, then `**Removed**` and `**Migration:**` where needed: `plugin-update` reads these exact labels. The file keeps 6.7.0 and newer. Over 150 KB: cut the oldest minor versions, GitHub Releases keep them, and move the line under the title.
