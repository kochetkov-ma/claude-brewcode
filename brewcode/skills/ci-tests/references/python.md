# Python

Checked 2026-12-26; docs may run ahead: check a flag with `--help`; look versions up, never copy one. ">= x" = needs at least x, not "use x". `[mech]` = follows from the mechanism, no number known.

## Detect

| File | Means |
|---|---|
| `uv.lock`, `poetry.lock`, `pdm.lock`, `Pipfile.lock`, `requirements*.txt` | uv, poetry, pdm, pipenv, pip |
| `pytest.toml` or `[tool.pytest]` (>= 9.0), `[tool.pytest.ini_options]`, `pytest.ini`, `tox.ini`, `setup.cfg` | pytest settings. Read `addopts` first: it may already hold `-n`, `--cov`, `--reuse-db`. `pytest.toml` wins over all others, even when empty |
| `noxfile.py`, `tox.ini`, `Makefile` | the real commands may stand here, not in the CI file |
| `[tool.coverage]`, `.coveragerc` | core, branch and concurrency settings |
| `manage.py` without `pytest-django` | runner is `manage.py test`, see `python-web.md` |

Run tools in the project's environment: `uv run --no-sync pytest`, `poetry run pytest`.

## Measure

| Question | Command |
|---|---|
| tests and collection time | `time pytest --collect-only -q` |
| slowest tests AND fixtures | `pytest --durations=30 --durations-min=0.5`: a slow `setup` row is a fixture |
| what each test sets up, nothing runs | `pytest --setup-plan PATH` |
| import cost behind collection | `PYTHONPROFILEIMPORTTIME=1 pytest --collect-only -q 2> imp.txt` |
| random order | `pytest-randomly` is active once installed; repeat with `--randomly-seed=N`; off: `-p no:randomly` |
| safe in parallel? | `-n 0`, `-n 2`, then three random seeds; compare the number of tests, not only rc |

`--durations` hides rows under 0.005 s without `-vv`. Many tiny tests can cost more than the visible top: compare the sum with the wall time.

## Speed, by typical gain

**1. xdist: `pytest -n auto`**
- `-n auto` = physical cores; `-n logical` (Python >= 3.13 or `psutil`) for tests that wait. In a container with a CPU limit set `PYTEST_XDIST_AUTO_NUM_WORKERS`; cap with `--maxprocesses`.
- `--dist`: `load` (default), `worksteal` (docs: better for very different durations; no source gives a number: measure), `loadscope` and `loadfile` only for expensive module or class fixtures: the largest file then sets the wall time. `loadgroup` + `@pytest.mark.xdist_group("x")` keeps tests of one resource on one worker.
- Session fixtures run once PER WORKER. Once for all: `FileLock` in `tmp_path_factory.getbasetemp().parent`. Names from `worker_id` (`gw0`; `master` without xdist).
- Parameters from a `set` or generator -> "different tests were collected". `-s` shows no worker output.
- `--ramp=10s` (>= 3.9) when all workers hit one database at the start.
- Not for a suite of a few seconds: each worker imports and collects everything.

**2. Fixtures**
- Expensive and never changed (app, engine, container, schema) -> `scope="session"`; changes per test by a transaction or factory on top.
- `rg "autouse=True"` first: each test pays for it.
- pytest >= 9.2 groups tests by parameter value for wider scopes: fewer setups, other order after the upgrade. It also deprecates module and session fixtures written as instance methods.
- Test-only cost: cheapest password hash rounds, small media files, one local stub server per module, injected clock instead of `sleep`, call the function instead of a subprocess.
- Check: `SETUP    S` rows of `pytest --setup-show`, before and after.

**3. Database:** round trip, isolation, one migrated template per run: `containers.md`. Dispose the engine before the template is copied.

**4. Collection and start**
- `testpaths = ["tests"]`. `norecursedirs` REPLACES the default list: repeat the defaults.
- Heavy imports (torch, pandas, cloud SDKs) in the root `conftest.py` hit every worker: move them into the fixture.
- Bytecode cache in CI pays only with pytest >= 9.2 (checks test modules by content; before, each checkout made the cache useless) and only for large suites. App files stay by date unless compiled with `python -I -m compileall --invalidation-mode checked-hash`.
- `collect_imported_tests = false` (>= 8.4) stops tests that run twice through imports.
- `--disable-plugin-autoload` (>= 8.4) silently drops xdist, cov and asyncio unless listed with `-p`.
- pytest 9.1.0 collects slowly with many inherited fixtures of one name: move off it.
- `--import-mode=importlib` is a correctness choice, no speed gain in the docs; sibling helper imports break.

**5. Hangs and fail fast**
- `faulthandler_timeout = 120` + `faulthandler_exit_on_timeout = true` (>= 9.0) ends a hung process with a stack dump. With xdist add `--max-worker-restart=0`, else a new worker takes over and the hang goes on.
- `-x` or `--maxfail=N` for PR feedback; `--ff` needs `.pytest_cache` restored.
- `strict = true` (>= 9.0) also finds duplicate parameter ids; only with a locked pytest, new strict options join by themselves.
- `pytest-rerunfailures` is no cure: it hides order faults.

**6. Split over CI jobs** (after xdist): commit `.test_durations` from `pytest --store-durations`, then `pytest --splits 4 --group N --splitting-algorithm least_duration`. The default algorithm is incompatible with random order: tests run twice or never. Proof: sum of the groups = one full run.

**7. Changed tests only:** `pytest --testmon`, `.testmondata` restored and saved per OS and Python. Blind for data files, templates, SQL, environment, C extensions `[mech]`; jobs cannot merge results. PR feedback only, the full run stays on main. Not together with `--cov`.

## Coverage

- Branch, not line: `branch = true`. Gate on changed lines: `coverage xml`, then `diff-cover coverage.xml --compare-branch=origin/main --fail-under=90` (needs Git history).
- Core: `sysmon` is the fast one, default from Python 3.14. On 3.12 and 3.13 it cannot measure branches: use it there only for line coverage (`COVERAGE_CORE=sysmon`), else stay on `ctrace`.
- Silent loss of speed: `concurrency = greenlet` or `gevent` (usual with async SQLAlchemy) makes 3.14 fall back to `ctrace` without a word. Set `core = "sysmon"` (`[run]`, >= 7.9) and look for the warning `no-sysmon`: it is a warning, not an error.
- **Contexts need `ctrace`:** `COVERAGE_CORE=ctrace pytest --cov=PKG --cov-context=test`. On `sysmon` pytest-cov only warns (`no-sysmon-context`) and more than half of the contexts were missing in a trial: tests then look redundant that are not.
- pytest-cov >= 7 no longer measures subprocesses: `[run] patch = subprocess` (coverage >= 7.10), else the number falls after the upgrade.
- Coverage in ONE matrix leg. Shards: `COVERAGE_FILE=.coverage.N` -> `coverage combine` -> `coverage report --fail-under=N`, once. Report commands combine and DELETE the parallel files (>= 7.14); keep them with `--keep-combined` (>= 7.15).
- Redundant test: with contexts, `coverage json --show-contexts`; a test without a line of its own is a CANDIDATE, a break decides.
- Mutation: `mutmut run "pkg.module*"` on critical modules, nightly. rc is 0 even with survivors; `--exit-code` adds up 1 failed run, 2 survivor or no test, 4 timeout. `record_all_killers=true` shows which test alone kills a mutant.
- Level: pure logic -> unit with `parametrize` or `hypothesis`; queries -> real database; HTTP contract -> `schemathesis` with few examples, more at night; third party -> recorded answers.

## Install, lint, types

| Tool | Do | Trap |
|---|---|---|
| uv | `uv sync --locked`, then `uv run --no-sync pytest`; only the groups the job needs | `--frozen` does not check the lock: only where `pyproject.toml` is absent (first Docker layer) |
| `astral-sh/setup-uv` | cache is on for hosted runners, off for tags, releases, `pull_request_target`; `cache-suffix` per job group | uploads the whole cache; `prune-cache: true` drops downloaded wheels, usually faster. A self-hosted runner needs no cache action |
| pip | `setup-python` with `cache: pip` | caches downloads, not the environment |
| poetry | `poetry install --only main,test --no-root` | cached venv only with the exact Python version in the key |
| Docker | `COPY pyproject.toml uv.lock ./` -> `uv sync --frozen --no-install-project` -> `COPY . .` -> `uv sync --locked`; workspace: `--no-install-workspace` | `UV_COMPILE_BYTECODE=1` only in the production image |
| ruff | `ruff check --output-format=github`, `ruff format --check`: seconds, no cache; replaces flake8, isort, black | rules `PT` find pytest smells |
| mypy | `mypy -n auto` (>= 2.4; up to 5x with 8 workers in the changelog) | an import cycle stays on one worker; more workers = more memory; none beyond the physical cores |
| `.mypy_cache` | restore by prefix, key = mypy + Python version + commit; docs: 10x and more in large code | save on main only |
| ty, pyrefly, pyright | trial beside mypy | other findings; ty has no plugins (Django, SQLAlchemy, pydantic) |

- "Lint + types" is one job BESIDE the tests, never before them.
- PR: lowest + highest Python version; the full matrix on main or nightly.

## Delete or merge

Delete only if another test fails for the same break, or if it tests a library or a mock. Near-copies -> `parametrize`; each row still pays its function fixtures, so for cheap pure data use one loop with `subtests` (>= 9.0), which names the failing row.

## Not measured

No source gives numbers for `worksteal`, `importlib`, template databases or the bytecode cache. In a small trial ran: the xdist, split, coverage and mypy commands; the rest is read in the docs.
