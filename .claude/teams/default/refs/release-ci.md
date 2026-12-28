---
last_updated: "2026-12-23"
update_every: 7d
---

# release-ci: details for some tasks

## Release

The order stands in `AGENTS.md`, section "Release". What it does not say:

- docs-site writes the section of `RELEASE-NOTES.md` before the bump. `validate-release.sh` looks for the section of the version in `.claude-plugin/marketplace.json`, so only after the bump does it prove that the new one exists.
- `bash .claude/scripts/bump-version.sh` without an argument shows the current versions and changes nothing. With a version it can be repeated: the same number writes the same result and checks it again.
- The bump rewrites stamps and version lines in the folders of all agents and regenerates `brewtools/.codex/`. Run it when no other agent has open changes. Its last lines list the files whose `content_version` moved: compare them with what really changed.
- `FAILED: <file> had a version line in <tag>, now none is found`: the line was removed or has another form. Restore the form; do not widen the search pattern for one file.
- `FAILED: only in marketplace.json or only on disk`: a plugin folder and its entry in the marketplace must appear or disappear in the same commit.
- Users get the plugins at the merge to `main`, before the tag. The full suite must therefore be green before the merge, not before the tag.
- The tag starts Validate, Gitleaks, Release and Docs at the same time. Release does not wait for the others: a red Validate does not hold back the published release.

## Profiles after a release

- The step is `bash .claude/scripts/update-everywhere.sh <ssh host>...`. It changes the installed plugins of the owner: only when the task asks for it. `--check` only reads: one line per host and profile, rc 1 if one install is not at the version on GitHub `main`.
- It sends its own copy of the scripts to each host and never uses a checkout there. GitHub may serve the old version for a minute after the merge.
- An install for a deleted project folder keeps its profile at `FAIL`: in an update run the log below the line holds the command that removes it.
- One profile alone: `bash .claude/scripts/update-plugin.sh`, with `--dry-run` to see what would happen.
- For the default profile leave `CLAUDE_CONFIG_DIR` unset. Set to the default folder, Claude Code reads another settings file; the script corrects that for itself, other `claude` commands do not.
- `claude plugin update` can end with rc 0 without installing anything, for example when the new version needs a newer Claude Code. The script looks into the cache for this reason and ends with rc 1 and a `FAILED` line. Report that line, not the rc of a single `claude` call.

## Docs image and deployment

- Publish without a release, once the change is on `main`: `gh workflow run docs.yml --ref main -f publish=true`.
- Deploy a published build again: `gh workflow run deploy-docs.yml --ref main -f image_tag=<exact tag>`. Tags are `X.Y.Z`, `X.Y.Z-manual-<run id>` or `sha-<sha>-<run id>-<attempt>`; there is no `latest`. This also brings back the three deploy files of that build and is the way back after a bad one.
- In `.github/workflows/deploy-docs.yml` the step "Deploy docs service" copies the files, then writes `DOCS_TAG`. Its function `rollback` restores `.env` and starts the old image with the new Compose file and the new Caddy files.
- "Verify from runner" and "Verify CSP header" run after that step. If one fails, the deployment is marked as failed, but the new version stays live. Decide whether to repair or to deploy the previous tag.
- On a release tag no step checks the syntax of `docs.Caddyfile`: "Verify manual image" runs only for manual runs. `web/docs/deploy/brewcode-docs.caddy` is checked by nothing before the server loads it, and the server's Caddy serves other sites too. Check the first one with Docker:

  ```bash
  docker build -t brewcode-docs:dev web/docs
  docker run --rm --entrypoint caddy brewcode-docs:dev validate --config /etc/caddy/Caddyfile --adapter caddyfile
  ```

- A redirect in `docs.Caddyfile` with `*` covers every address with that prefix, new pages included. Before you add one, compare it with the slugs in `web/docs/src/utils/navigation.ts`.
- The Content Security Policy stands exactly once, in `docs.Caddyfile`, on one line: `web/docs/scripts/check-csp.mjs` and the deployment read it from there.
- Node.js has the same exact version in `web/docs/Dockerfile` and twice in `validate.yml`. Change all three.

## Workflow changes

These names and places are read by something else:

| Where | What | Read by |
|---|---|---|
| `docs.yml`, job `build` | step "Authorize manual docs publication" | `deploy-docs.yml` through the GitHub API (twice), `suite-docs-publication.mjs` |
| `docs.yml` | step id `meta`; steps "Compute image tags", "Build docs image" | `suite-docs-publication.mjs`, `suite-provenance.mjs` |
| `deploy-docs.yml`, job `publication` | its first step, by position | `suite-docs-publication.mjs` |
| `deploy-docs.yml`, job `deploy` | steps "Resolve image tag", "Verify image provenance", "Verify successful source build", "Verify checkout", "Create deployment", "Verify from runner", and the one step with `appleboy/ssh-action` | `suite-provenance.mjs`, `suite-docs-publication.mjs` |
| `release.yml` | steps "Extract changelog for tag version", "Create GitHub Release" | `suite-provenance.mjs` |
| `docs.yml` | the workflow name `Docs` and its path | the trigger and the source check of `deploy-docs.yml` |
| `validate.yml` | the line `CLAUDE_CODE_VERSION: X.Y.Z`, without quotes | `test-full.sh`, `suite-creator-contract.mjs`, `suite-mods-ref-check.mjs` |

- Both suites lie in `.claude/scripts/tests/` and run the shipped step texts with local stand-ins, without network. They do not prove that GitHub accepts the workflow.
- An Action used in several workflows moves in all of them at once; find them with `rg -n "uses:" .github/workflows`.
- Gitleaks has the same version in `gitleaks.yml` and, with a digest, in `test-full.sh`.
- `.gitleaksignore` takes only fingerprints of proven false hits, each group with a comment that says what the value is.

## Codex setup of this repository

- A new skill needs four changes: `.codex/skills/<name>/SKILL.md`, the relative link in `.agents/skills/<name>`, its name in `SKILLS` in `.codex/scripts/validate-setup.mjs`, its row in `AGENTS.md`.
- `validate-setup.mjs` reads files only. Whether Codex loads them is shown by `python3 -B .codex/scripts/check-setup-loader.py . --home <CODEX_HOME that trusts this checkout>`; it needs an installed Codex and starts no model turn.

## A new folder under `.claude/`

- `.gitignore` hides `/.claude/*` and then shows the shared files and folders again, one by one. Add two lines for a new folder: `!/.claude/<folder>/` and `!/.claude/<folder>/**`.
- The lines at the end of the file (`__pycache__/`, `*.pyc`, `.DS_Store`) must stay last, because the `!` lines above would show these files again.
- Prove it for one file of the folder: `git check-ignore --no-index -v .claude/<folder>/<file>` must print a rule that starts with `!`, or nothing.
- `validate-setup.mjs` demands that private files such as `.claude/settings.local.json` and `.claude/sessions/` stay hidden: never show the whole `.claude/` folder.
