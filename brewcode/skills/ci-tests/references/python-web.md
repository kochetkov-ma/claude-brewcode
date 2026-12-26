# Python web, tasks, LLM

Checked 2026-12-26; docs may run ahead: check a flag with `--help`; look versions up, never copy one. ">= x" = needs at least x, not "use x". `[mech]` = follows from the mechanism, no number known. Runner, coverage, install: `python.md`; database: `containers.md`.

## FastAPI, Starlette

- Start-up code runs only in `with TestClient(app) as c:`; plain `TestClient(app)` skips it. Entered per test it repeats the start: module or session fixture for an app whose state no test changes.
- `httpx.AsyncClient(transport=ASGITransport(app=app), base_url="http://test")` does NOT run start-up code either: wrap it in `async with LifespanManager(app) as manager` (`asgi_lifespan`) and pass `manager.app`.
- Newer Starlette warns when `TestClient` runs on `httpx` and wants `httpx2`: with warnings as errors the suite turns red after an upgrade.
- `app.dependency_overrides[dep] = fake` BEFORE entering the client if `dep` is resolved at start-up. Teardown: `app.dependency_overrides = {}`. This and `app.state` are the usual leaks between tests.
- `TestClient` owns another event loop than async fixtures: never share an async engine or client between them.
- A session-wide async engine needs all tests in one loop (pytest-asyncio):
```toml
[tool.pytest.ini_options]
asyncio_mode = "auto"
asyncio_default_fixture_loop_scope = "session"
asyncio_default_test_loop_scope = "session"
```
  Sign of a mismatch: `attached to a different loop`. Default for tests is `function`; an unset fixture option equals the fixture's scope today and will become `function`; `fixture-scope` (>= 1.5) keeps today's way. Leaked tasks live on in a session loop `[mech]`. Do not mix the AnyIO plugin (`@pytest.mark.anyio`) with auto mode.
- Rollback per test, SQLAlchemy >= 2.0; the app may call `commit()`:
```python
@pytest_asyncio.fixture
async def session(engine):
    async with engine.connect() as conn:
        trans = await conn.begin()
        async with AsyncSession(bind=conn, expire_on_commit=False,
                                join_transaction_mode="create_savepoint") as s:
            yield s
        await trans.rollback()
```
  Override the app's session dependency with it. Old recipes with an `after_transaction_end` listener are obsolete.
- Not for code that opens its own connection (background tasks, workers), isolation levels, parallel requests: one connection serves one coroutine at a time. There: one database per worker, emptied after a test that wrote.
- SQLite: the old driver mode breaks savepoints and leaks rows silently -> `connect_args={"autocommit": False}` (Python >= 3.12), else the `begin` event hook of the SQLAlchemy docs.
- One engine over several loops: `poolclass=NullPool` works, but connects each time.
- Test what: routes through ASGI with a real database and faked outgoing clients (`httpx.MockTransport`); rights as one table per route (401, 403, foreign object); validation once per model, not per route.

## Django

| Do | Detail | Trap |
|---|---|---|
| `setUpTestData` instead of `setUp` | once per class; each test gets a copy. Often the largest gain in old suites `[mech]` | objects must survive `deepcopy` |
| `TestCase` instead of `TransactionTestCase` | rollback instead of flushing all tables. `on_commit`: `with self.captureOnCommitCallbacks(execute=True):`, pytest: `django_capture_on_commit_callbacks` | keep the other for `select_for_update`, threads, live server. `serialized_rollback=True` is about 3x slower (docs) |
| cheap password hash | `PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]` in TEST settings only; `client.force_login()` instead of `login()` | list also the hashers that fixtures use |
| parallel | `manage.py test --parallel auto` (`tblib` for tracebacks); pytest: `-n auto`, the database suffix comes by itself | splits by test CLASS: one huge class = no gain. Not on Windows or Oracle. Cache, media, Redis need an own prefix per process |
| tables without migrations | pytest `--no-migrations`; built in: `"TEST": {"MIGRATE": False}` | skips data migrations, `RunSQL`, extensions, triggers: ONE job keeps the migrations + `makemigrations --check` |
| keep the database, local | `--reuse-db`, after a schema change `--create-db`; built in: `--keepdb`, which applies new migrations | `--reuse-db` does not see schema changes; no use on fresh runners |
| template database | session fixture `django_db_setup(worker_id)`: `name = f"test_{worker_id}"`, `settings.DATABASES["default"]["NAME"] = name`, then `CREATE DATABASE {name} TEMPLATE tpl` on a connection with `autocommit=True` | without the `NAME` line the tests run on the configured database, without the suffix workers share one. The example in the pytest-django docs lacks `autocommit` and fails with psycopg 3 |
| memory instead of disk | `InMemoryStorage` for media, `locmem` cache | the cache is NOT emptied between tests |

- Measure: `manage.py test --timing --durations 30`; order: `--shuffle`, `--reverse`.
- `pytest-django` >= 4.13 no longer sets up `django_db(transaction=True)` tests twice.
- Delete: tests of Django itself (`max_length`, admin page loads). Add: `assertNumQueries` or `django_assert_max_num_queries` on lists, rights table, own managers, data migrations.

## Flask, Celery

- Flask: app factory once per session, `app.test_client()` per test, `app.test_request_context()` for units; database as above with a sync `Session` and the same `join_transaction_mode`.
- Celery: `task_always_eager` is "not suitable for unit tests" (docs): it serializes the arguments, but has no broker and no real retry. Unit: call the task function, patch `.retry`. Integration: `pytest_plugins = ("celery.contrib.pytest",)` in the root `conftest.py`, then `celery_session_worker` with a memory broker, not `celery_worker` per test; never both.
- `pytest-celery` >= 1.0 starts Docker containers: smoke level, nightly. It is another thing than `celery.contrib.pytest`.
- Add: the same task twice, retry and give-up, arguments that serialize.

## LLM, LangChain

- Unit: `GenericFakeChatModel(messages=iter([...]))` scripts tool calls. It has no `bind_tools`: subclass that returns `self` for `create_agent`. The iterator is used up once: function scope. `FakeListChatModel(responses=[...])` starts again from the top.
- HTTP level: `pytest-recording` + `@pytest.mark.vcr`, keys removed by `filter_headers` in `vcr_config`; look into a new cassette before the commit. In CI `--record-mode=none --block-network`. An `addopts = "--record-mode=once"` from the LangChain docs calls the paid API as soon as a cassette is missing.
- `--block-network` does not stop tests marked `vcr` while recording is on.
- A changed prompt makes cassettes stale by design: record again on purpose, in one named job.
- Live tests behind a marker, off by default (`-m "not integration"`); check structure (tool name, arguments), not wording; cap the output tokens. Quality evals: nightly or by label.
- Add: broken tool arguments, 429 and timeout of the provider, empty stream, token limit: all possible with fakes.

## Not measured

No timings for any row. In a small trial ran: start-up behavior of both clients, the rollback fixture, the fake chat models, the Django template database, eager Celery. The other Django, Celery and recording rows are read in the docs.
