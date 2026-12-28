---
paths:
  - "**/README.md"
  - "UPDATE.md"
  - "APPROACHES.md"
  - "RELEASE-NOTES.md"
  - "web/docs/**"
  - ".github/release-footer.md"
last_updated: "2026-12-23"
update_every: 7d
---

# Public documentation

- Changed behavior changes every level that names it: root README, plugin README, skill README, the `.mdx` page, `navigation.ts`; also `APPROACHES.md`, `llms.txt`, `release-footer.md`, `InstallPrompt.astro`. Find them with `rg`. Counts come from disk, for hooks from the handlers registered in `hooks.json`.
- English, plain, for the user first: what it does, when to use it, one example to copy with its result, then arguments and internals. Describe the current state, not its history. A topic has one home, other pages give one sentence and the link: install, update, remove, problems `/installation/`; `apply`, time, price, sizes `/brewcode/skills/setup-status/`; `auto` `/brewcode/skills/`; written files, `git add -f` `/full-setup/`.
- Page: `title` up to 60 characters, `description` 50-160, one `# H1` in the body (the layout adds none), every import used. Copy the shape of the newest page in the same folder. Footer: CardGrid with the overview, the GitHub source and one related page, then `<UpdateNotice />`.
- Rules for components, icons, emoji, colors, Callouts: `astro-avoid.md`.
- Layouts keep: skip link to `#main-content`, landmarks, `aria-label` on every `nav`, `aria-current="page"`, canonical and OG/Twitter tags built from `Astro.site`.
- Check: `bash .claude/skills/docs/scripts/check-links.sh [files]` (internal links and MDX traps), then `bash .claude/scripts/test-full.sh docs-csp` (build, types, CSP). `check-links.sh` ignores anchors: compare them in the built pages. Let a second agent read changed pages against the source, and removed text against `origin/main`.
- After a release: `bash .claude/skills/docs/scripts/verify-deploy.sh vX.Y.Z` proves the live build; open one changed page and find its new sentence. Publication without a release, redeploy, server: `web/docs/README.md`.

## Release notes

`## vX.Y.Z (YYYY-MM-DD)`, then `> Docs:` links, then `**What changed for you**` with 2-5 bullets, then `**Removed**` and `**Migration:**` where needed: `plugin-update` reads these exact labels. Over 150 KB: cut the oldest minor versions, GitHub Releases keep them, and put the oldest version left into the line under the title.
