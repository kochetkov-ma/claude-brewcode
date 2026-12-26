# GitLab, CircleCI, Jenkins, Buildkite, Azure

Checked 2026-12-26; docs may run ahead: check a key in the linter of the system; look versions up, never copy one. Read in the docs, mostly not run (last section). Longest chain: `measure.md` 4; cache proof: `proof.md` 6.

## GitLab CI

Measure: `GET /projects/:id/pipelines/:pid/jobs` gives `duration` and `queued_duration`. Compute minutes = duration / 60 x factor of the runner size; from `large` on (Premium) the factor grows slower than the cores, so it can pay if the job scales. Check a change: `glab ci lint`, or CI Lint in the pipeline editor.

| Practice | Config | Trap |
|---|---|---|
| Cancel old runs | `workflow:auto_cancel:on_new_commit: interruptible` + `default: interruptible: true`, `false` on deploy | default `conservative`: one started job that is not interruptible keeps the whole pipeline alive; `interruptible` is false by default |
| Stop at the first failure | `workflow:auto_cancel:on_job_failure: all` | the full list of reds is lost |
| One pipeline per MR | `workflow:rules`: `merge_request_event`, branch pipelines only without an open MR | both = double cost |
| Graph | `needs: [build]`; `needs: []` for lint | a needed job that rules left out breaks the pipeline: `needs: [{job: x, optional: true}]` |
| No artifact ballast | `needs: [{job: x, artifacts: false}]` or `dependencies: []` | else a job downloads ALL artifacts of earlier stages |
| Change filter | `rules:changes`, first a rule without it for main and tags (below) | with `compare_to: refs/heads/main` the diff on main is empty: the job NEVER runs there. Without `compare_to` always true for new branches, tags, schedules; at most 50 patterns |
| Cache | `key: files: [LOCKFILE]`, `fallback_keys`, one job `policy: pull-push`, the others `pull` | at most 4 per job; protected and other branches do NOT share by default, so MR jobs never warm from main. `cache:unprotect: true` lets unprotected branches write what protected jobs run: rather let MR jobs fill their own fallback key |
| Cache on own runners | distributed cache (S3, GCS) | else it is local to one runner: random misses |
| Transfer | `CACHE_COMPRESSION_LEVEL: fastest`, `ARTIFACT_COMPRESSION_LEVEL: fast`, `FF_USE_PARALLEL_CACHE_TRANSFER: "true"` | larger files: measure both |
| Split | `parallel: N` -> `CI_NODE_INDEX` (from 1), `CI_NODE_TOTAL` | at most 200 |
| Clone | `GIT_DEPTH` is 20 in new projects | affected detection needs `GIT_DEPTH: 0` |
| Deploy | `resource_group: production` | default order `unordered`: an older pipeline may deploy last; set `process_mode` by API: `oldest_first`, `newest_first`, `newest_ready_first` |
| Queue | merge trains | one failure restarts all behind it: fix flaky tests first |

```yaml
workflow:
  auto_cancel: { on_new_commit: interruptible }
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH   # each commit of main keeps its result
      auto_cancel: { on_new_commit: none }
    - if: $CI_COMMIT_BRANCH && $CI_OPEN_MERGE_REQUESTS
      when: never
    - if: $CI_COMMIT_BRANCH || $CI_COMMIT_TAG
default: { interruptible: true }
test-api:
  script: make test-api
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH || $CI_COMMIT_TAG   # no `changes`: always runs
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"                # compares with the target branch
      changes: &api [ "api/**/*", .gitlab-ci.yml ]
    - if: $CI_COMMIT_BRANCH
      changes: { paths: *api, compare_to: refs/heads/main }
```
- "Pipelines must succeed" blocks an MR with NO pipeline: with change filters keep one cheap job that always runs.
- Docker: BuildKit with `--cache-to type=registry,mode=max`; `BUILDKIT_INLINE_CACHE=1` keeps only layers of the final stage. The kaniko repository is archived: do not introduce it. Docker-in-Docker needs a privileged runner; where that is forbidden, rootless BuildKit.

## Other systems

- **CircleCI:** `parallelism` + `circleci tests run --split-by=timings` (Cloud only; Server: `circleci tests split`) needs `store_test_results`; the default split is by name, not by time. `circleci testsuite` is the newer way, Cloud only. Caches never change per key and live 15 days at most. Docker layer caching costs credits per job run, for each parallel copy; give a Buildx builder a fixed name, else its volume is dropped.
- **Jenkins:** `options { disableConcurrentBuilds(abortPrevious: true); skipDefaultCheckout(); parallelsAlwaysFailFast() }`, then `checkout scm` only where files are needed. Change filter: never `changeset` as a gate: false on an empty changelog (first build, no checkout yet), and on a branch it sees only the current build. Compare with the target branch in a first stage, as below; `beforeAgent true`, else an agent starts just to skip. `splitTests` (plugin parallel-test-executor) uses the JUnit times of the last successful build. Durability `PERFORMANCE_OPTIMIZED` writes less to disk, but a crash loses the resume.
```groovy
stage('Changes') {
  agent any
  steps {
    checkout scm
    script {   // git diff --quiet: 0 = same, 1 = changed, else an error (also a shallow clone) -> run
      env.API = env.CHANGE_TARGET && sh(returnStatus: true, script: '''
        git fetch -q origin "+refs/heads/$CHANGE_TARGET:refs/remotes/origin/$CHANGE_TARGET" &&
        git diff --quiet "origin/$CHANGE_TARGET...HEAD" -- api Jenkinsfile''') == 0 ? 'same' : 'run'
    }
  }
}
stage('Test api') {
  when { beforeAgent true; expression { env.API != 'same' } }
  agent any
  steps { checkout scm; sh 'make test-api' }
}
```
- **Buildkite:** `if_changed` works only in a pipeline file sent by `buildkite-agent pipeline upload`, not in steps typed into the web page. `parallelism` gives `BUILDKITE_PARALLEL_JOB` (from 0) and `BUILDKITE_PARALLEL_JOB_COUNT`. Agents often stay warm: caches on disk, own cleanup.
- **Azure Pipelines:** `Cache@2` with `restoreKeys` and `cacheHitVar`; the scope is pipeline + branch, a PR also reads its target branch, so no branch name in the key; a key is written once. `strategy: parallel: N` gives `System.JobPositionInPhase` (from 1) and `System.TotalJobsInPhase`.

## Shard index

CircleCI (`CIRCLE_NODE_INDEX`) and Buildkite count from 0, GitLab and Azure from 1, GitHub has only what you write into the matrix. A tool that expects the other base skips one shard, and everything stays green. Proof: `proof.md` 7.

## Not measured

Tried: the Jenkins stages (same, changed, unknown target, no target) in a local runner; the GitLab YAML only against its schema. Nothing else here was run. A system not listed: same questions (superseded runs, longest chain, cache scope, split by time, required check with filters), answers from its docs.
