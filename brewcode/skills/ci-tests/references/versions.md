# Newer versions

Checked 2026-12-26: the lookups below were run. Look every number up, never take one from memory. Traps per tool: the language file, search it for "upgrade" and ">=".

## 1. Order

1. The **old** suite is green, or its failures are written down; number and names of executed and skipped tests are saved.
2. One kind per commit, in this order: actions, runner and base images, language runtime, build tool, test runner with its plugins, other test dependencies. Two kinds in one step: nobody can tell which one turned a test red.
3. After each: the old suite, unchanged, with the **same names and count**. Only then the next kind.
4. All of it before any test is cut, merged or written, and as an own pull request if one is delivered.

Production dependencies and a new major of the framework are not meant by "newer versions for CI and tests": ask by a line in the plan, else `Open:`.

## 2. Where the newest stable version stands

| Kind | Lookup |
|---|---|
| Action | `gh api repos/OWNER/REPO/releases/latest --jq .tag_name`, then its commit: `gh api repos/OWNER/REPO/commits/TAG --jq .sha` |
| Hosted runner image | folder and README of `actions/runner-images`: `gh api repos/actions/runner-images/readme --jq .content \| base64 -d` |
| Base image | `curl -s 'https://hub.docker.com/v2/repositories/library/IMAGE/tags?page_size=50&name=FILTER' \| jq -r '.results[].name'`; digest: `docker buildx imagetools inspect IMAGE:TAG --format '{{.Manifest.Digest}}'` |
| Language runtime, database | `curl -s https://endoflife.date/api/v1/products/PRODUCT/ \| jq -c '.result.releases[] \| [.name, .latest.name, .eolFrom, .isEol]'` |
| npm | `curl -s https://registry.npmjs.org/PKG/latest \| jq '{version, engines, peerDependencies}'` (scoped: `@a%2Fb`); all: `npm outdated` |
| PyPI | `curl -s https://pypi.org/pypi/PKG/json \| jq -r '.info.version, .info.requires_python'`; all: `uv tree --outdated` |
| Maven, Gradle plugin | `maven-metadata.xml` under `https://repo1.maven.org/maven2/GROUP/PATH/ARTIFACT/` or `https://plugins.gradle.org/m2/` |
| Gradle | `curl -s https://services.gradle.org/versions/current \| jq -r .version` |
| Go | `curl -s 'https://go.dev/dl/?mode=json' \| jq -r '.[].version'`; modules: `go list -m -u all` |

- `<release>` and `<latest>` in Maven metadata can be a milestone or release candidate: read the list of versions and take the newest one without `-M`, `-RC`, `alpha`, `beta`.
- An error or an empty answer is "unknown", never "up to date".

## 3. Pin

- Exact versions, no `latest`, no branch, no bare major. The lockfile is committed; refresh only the packages of this step, not the whole file.
- Action: full commit SHA, the version as comment: `uses: OWNER/REPO@SHA # vX.Y.Z`. Images: exact tag, for a base image also the digest (`IMAGE:TAG@sha256:...`): a digest alone gets no security fixes unless somebody moves it, so name who does.
- A published library keeps ranges for its users; pin only its development and test tools.
- The same version stands in several places: CI, Dockerfile, `.nvmrc`, `.python-version`, `.tool-versions`, `go.mod`, `engines`, toolchain blocks, dev container, docs. Search the old number and change all in one commit.

## 4. Read before you raise

- The breaking changes of **every** major in between, then the peer and engine ranges of the tools around it: runner, plugin, coverage, compiler and language must fit together. No fitting set -> hold it back.
- Changes without an error are the dangerous ones. Compare with the old run:

| Sign | Cause |
|---|---|
| fewer tests, all green | new default for file names, tags or filters; an engine or plugin no longer found; a table counted in another way |
| same tests, slower | ignored or renamed parallel options |
| coverage jumps | other filter, child processes no longer measured |
| red at once | warnings as errors, stricter types, new order of tests |
| install green, tool missing later | install scripts blocked by default |

- Repair the settings, never by switching the check off. A deprecation warning goes into the report.

## 5. Report

Row per item: old -> new version, link to its breaking changes, what had to change. **Held back:** the version and the reason (peer range, needs a newer runtime, red test that shows a real change of behavior). Adding an update bot is a new tool: only by a line in the plan.
