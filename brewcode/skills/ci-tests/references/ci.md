# GitHub Actions

Checked 2026-12-26; docs may run ahead: check a flag with `--help`; look versions up, never copy one. `[I]` = inference, not measured.

## Measure

`gh api` fills `{owner}/{repo}` itself. Capitals are placeholders.
```bash
gh run list -w ci.yml -e pull_request -s success -L 20 --json attempt,startedAt,updatedAt --jq '[.[]|select(.attempt==1)|((.updatedAt|fromdate)-(.startedAt|fromdate))]|sort|{n:length,median:.[length/2|floor],max:.[-1]}'
gh api "repos/{owner}/{repo}/actions/runs/RUN_ID/jobs?per_page=100" --paginate --jq '.jobs[]|select(.conclusion!="skipped")|[((.completed_at|fromdate)-(.started_at|fromdate)),((.started_at|fromdate)-(.created_at|fromdate)),.name]|@tsv'
gh api "repos/{owner}/{repo}/actions/runs/RUN_ID/jobs?per_page=100" --paginate --jq '.jobs[]|.name as $j|.steps[]|select(.completed_at and .started_at)|[((.completed_at|fromdate)-(.started_at|fromdate)),$j,.name]|@tsv' | sort -rn | head
gh cache list --sort size_in_bytes --json key,ref,sizeInBytes,lastAccessedAt
```
- Second command: run seconds, wait seconds, job. `created_at` of a job with `needs` may not be the time it became ready: compare with the end of its dependency.
- Do not use `/actions/runs/{id}/timing`: it is being closed down.
- Required checks and queue: `gh api "repos/{owner}/{repo}/rules/branches/main"` AND `.../branches/main/protection`. 404 = none or no right to see it: say "unknown".

## Graph

- A `needs` without a data dependency (status jobs, lint before test, one platform waiting for another, `max-parallel`) goes.
- Build once, hand over by artifact. Let tests and image build run side by side, push the image under a candidate tag, promote by digest when all are green: `docker buildx imagetools create -t REPO:VERSION REPO@DIGEST` takes seconds. A release that rebuilds the same commit ships bytes nobody tested.
- Reuse a green check of the same commit: `gh run list -c SHA -s success -w ci.yml -e push -b main --json databaseId` (a PR run tested the merge or only a part); empty or any error -> run the tests.
- Order: useless runs -> longest job -> split jobs -> bigger runner.

## Useless runs

```yaml
name: ci
on:
  pull_request:
  merge_group:
  push: { branches: [main] }
permissions: { contents: read }
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.sha }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
jobs:
  changes:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    outputs: { api: "${{ steps.f.outputs.api }}" }
    steps:
      - uses: actions/checkout@FULL_COMMIT_SHA
        with: { fetch-depth: 0, filter: "blob:none" }
      - id: f
        env: { BASE: "${{ github.event.pull_request.base.sha || github.event.merge_group.base_sha }}" }
        run: |
          api=true
          if [ -n "$BASE" ]; then
            files=$(git -c core.quotePath=false diff-tree -r --name-only "$BASE" HEAD)   # own line: a Git error stops the job
            grep -qE '^(api/|\.github/|package-lock\.json)' <<<"$files" || api=false   # a pipe loses hits under pipefail
          fi
          echo "api=$api" >> "$GITHUB_OUTPUT"
  test:
    needs: changes
    if: needs.changes.outputs.api == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@FULL_COMMIT_SHA
      - run: make test
  ci-ok:                    # the only required check
    needs: [changes, test]  # EVERY job; a forgotten one is not gated
    if: always()
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - if: contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled')
        run: exit 1
```
- Required check + workflow-level `paths:`/`branches:`/`[skip ci]` = "Pending" for ever, merge blocked. A JOB skipped by `if:` counts as success. A job skipped because its dependency FAILED may not block either: hence `always()` and the look at the results.
- Changing which check is required is a settings change of the owner. Without his yes keep the old job name on the gate job.
- The filter must hold the workflow files, lockfiles, shared code, build config; a full run on main or nightly catches its holes. `paths:` traps: diff over 3,000 files and the match lies beyond them -> workflow does NOT run. Runs by `workflow_dispatch` never satisfy a required check of a PR.
- With `filter: blob:none` use `git diff-tree -r --name-only`: `git diff` downloads the blobs one by one.
- Group without `github.workflow` cancels other workflows. Group on `github.ref` for main: only ONE run may wait, a newer one replaces it, also without `cancel-in-progress`; it can drop the run whose artifacts a release needs -> group by SHA. Deploys, migrations, publishing: own group, never cancelled halfway: `cancel-in-progress: false`, `queue: max` (up to 100 wait).
- Merge queue: each workflow with a required check needs `merge_group`, same check name in both events; only organization repos (public, or private on Enterprise Cloud). Pays with many merges a day.
- Affected-only: build graph (Nx, Turborepo, Bazel, Gradle) before own path maps. Base on main = last SUCCESSFUL run, not `HEAD~1`.

## Cache

- Readable: own branch, base branch, default branch. Never siblings or other tags. A cache saved by a `pull_request` run belongs to `refs/pull/N/merge`: no other PR sees it. So a `push` run on main must WRITE it: a workflow that only restores, or CI on PRs only, leaves each new PR cold. A tag run sees only its own tag and the default branch: warm main before the tag.
- 10 GB per repository by default, gone after 7 days without access. PR caches push out the main one -> save only on main: `if: github.ref == 'refs/heads/main'` on `actions/cache/save`, `cache-to` only there.
- An entry never changes; an exact hit is not saved again. Key = OS + arch + tool version + lockfile hash; `restore-keys` = prefix without the hash. A compiler cache that must grow: key ends with `${{ github.sha }}`, restore by prefix.
- `cache-hit` is true only for an exact match, not for `restore-keys`.
- Key of generated files = Git ids of all inputs: `git ls-files -s -- PATHS | git hash-object --stdin`. An input that changes with each release (a version field) leaves the key only after proof that it does not matter.
- `cache-mode: read|write|write-only|none` per workflow or job. `pull_request_target`, `issue_comment`, `workflow_run` get read only on the default branch; the failed save is just a warning. Publish job: `cache-mode: none`, a poisoned cache runs beside its secrets.
- A cache stays only if restore + save is shorter than what it saves, by a cold/warm pair. A "hit" of a few KB is an empty cache.
- `setup-*` actions cache downloads, not the installed result; details in the language files.
- `actions/checkout` fetches depth 1. `fetch-depth: 0` only for history (affected detection, version by tag), with `filter: blob:none`. Large repository: `sparse-checkout`.

## Jobs

- Private repository: each job is billed in full minutes; merge jobs under a minute with the same setup. Apart: other OS or rights, secrets, the longest chain. Public with standard runners: free, look at wall time and the limit of parallel jobs only.
- Steps of one job can run side by side:
```yaml
steps:
  - uses: actions/checkout@FULL_COMMIT_SHA
  - parallel:
      - run: npm run lint
      - run: npm run typecheck
  - { id: srv, run: npm start, background: true }
  - run: npm test
  - cancel: srv        # or `wait: srv`, `wait-all:`
```
  At most 10 at once, not inside composite actions. Outputs and failure of a background step appear at the next `wait`.
- `actionlint` may not know `parallel`, `background`, `wait`, `cache-mode`, `queue`: look for a newer release, else ignore exactly these messages with `-ignore`; keep the linter.
- Same label, other machine: `ubuntu-latest` has fewer cores in a private repository than in a public one. Worker counts come from `nproc`, never a constant; a constant above the cores gives false reds.
- Bigger or arm64 runner: compare on the price page; pays only if the job scales. `ubuntu-slim`: 1 core, no Docker, ends after 15 min: gate and label jobs. macOS costs a multiple of Linux: real platform tests only, main or nightly.
- Shards: wall = setup + slowest shard. First use all cores of one job; split when tests take over about 3x the setup `[I]`; split by recorded time, not by count. Merge raw coverage first, threshold once. `fail-fast: false` where you need the full list of reds.
- Matrix: PR = oldest + newest version on Linux, the rest on main or nightly; at most 256 jobs.

## Small things

- `timeout-minutes` on each job (default 360), 2-3x the normal time.
- Artifacts: `compression-level: 0` for packed files, short `retention-days`; the executable bit is lost (`tar` first); hidden files need `include-hidden-files`; unique name per matrix cell; `overwrite: true` or a rerun meets the half artifact of attempt 1.
- A reusable workflow is a new runner with new setup. Shared STEPS: composite action or YAML anchors (`&name`, `*name`).

## Self-hosted

- Never for public repositories: code of forks runs on it. Prefer `--ephemeral`; with updates switched off keep the runner version current, else it gets no jobs.
- The rest holds for GitLab, Buildkite and Jenkins agents too.
- **Download nothing that is on the disk.** Dependency stores, compiler caches, browsers and the Docker builder live in fixed folders outside the work folder, one per trust level (a pull request job must not write what a release job reads); no `actions/cache` for them. Tools are preinstalled (or in `RUNNER_TOOL_CACHE`), the job only checks the version. Pull images only if missing.
- **Concurrency by the hardware.** A GitHub runner takes one job at a time: several runners on one machine = several jobs. Elsewhere it is a number: GitLab `concurrent`, Buildkite `spawn`, Jenkins executors. Start with memory / need of the heaviest job and cores / workers per job, the smaller wins; one full suite at a time. Each job: own ports, database, Compose project name.
- **Clean-up**, of own things only (label, name prefix, own builder, own folder): containers and networks after each job, also after a cancel; old workspaces and images by age, at a fixed time or before the job (`ACTIONS_RUNNER_HOOK_JOB_STARTED`, no timeout of its own): `docker image prune -a -f --filter label=OWN --filter until=168h`, `docker buildx prune -f --builder OWN`. Keep `.git` and caches; no `docker system prune`, no `pkill -f`.
- If jobs fall back to hosted runners when the machine is busy, their times are another population: never mix both in one median.

## Security

Never cut for speed:
- Top level `permissions: contents: read`, more per job. OIDC instead of long-lived cloud keys. Merging jobs must not put secrets next to PR code or third-party installs.
- Pin actions by full SHA, or by the lockfile `.github/workflows/actions.lock` (`gh extension install github/gh-actions-lock`, then `gh actions-lock`; never by hand): it also locks nested actions; reusable workflows still need a SHA. Dependabot sends no alerts for actions pinned by SHA.
- `pull_request_target` or `workflow_run` + checkout of PR code = secrets for strangers; public repositories block `pull_request_target` by default. Never introduce either, also not for a warm cache.
- Text from `github.event.*` reaches a script only through `env:`, never inside `run:`. Artifacts of a fork run are untrusted input.
- Keep and make cheap: secret scan (changed commits on PR, full nightly), dependency audit (lockfile change + daily), scan of the final image, SBOM and provenance (release only).
- Never an optimization: `continue-on-error` on a gate, a removed required check, `--no-verify`, `npm ci` -> `npm install`, dropped `persist-credentials: false`, wider token, skipped migration tests, admin merge.

## Check the pipeline

`actionlint`; `zizmor`. Then on the branch: push twice (first run `cancelled`), a PR with a red test is not mergeable, and `proof.md` 9.
