# Mods Testing Reference

## Kit

`import { test, expect, describe, mock, tier } from 'claude-code/testing'`. `claude plugin test <mod dir>` runs each `*.test.ts[x]` in a child process without files, network or processes. Judge by the rc: 1 on a failing test.

| Item | Fact |
|---|---|
| `test` | `test(name, body)` or `test(name, { options, plugins, timeoutMs }, body)`, body `($, on) => ...`; 5000 ms by default. No `test.each`: loop a `const CASES = [...] as const` table |
| `$` | the engine's side: raises events (`$.classic.<Event>`, `$.turn.step`, `$.command.run`, `$.tool.call`) and has `$.ui.mount`. No `$.plugin`, `$.fs`, `$.process`, `$.store`, `$.env`, `$.clock`, `$.state` (TypeError): stub the noun and raise the event that reaches it, or parse in a pure function of strings |
| `on` | hooks beneath every plugin, so it stands for the engine; call it before the first call on `$` |
| no stub | `no implementation for fs.exists`; the mod's hook is skipped, listed under `the engine reported:`. The kit itself answers `$.state`, `$.session.append` and `next(e)` of `ui.render` (a node `{ type: 'engine' }`) |
| mod throws after `await next(e)` | the call resolves to the stub's answer: assert it. A missing or malformed stub gives `HooksError: no implementation for <event>` |
| `options` | values as stored in settings: defaults filled in; a value outside the picker's `options` reads as the default |
| `tier` | `tier('prepend')`, `append` or `builtin`, once at the top of the file; default `user` |
| `expect` | `expect(value, 'message')`; `toEqual` ignores `undefined` keys, `toStrictEqual` does not |
| `mock` | only `clock`, `store`, `env`, `session`. Timers wait until the test calls `clock.advance(ms)`; `mock.session(on).appended()` holds the rows |

`validate --strict` type-checks tests too: `got[0]` may be `undefined` (TS2322, TS2345), though the test passes.

## Stub bottoms

A call on a noun is an event: the stub answers `{ value }` or `{ deny }`.

| Mod calls | Stub |
|---|---|
| `$.fs.read(p)` | `on('fs.read', (_$, e) => ({ value: 'text' }))`. `e.path` is absolute (relative paths start at the plugin folder): match with `endsWith` |
| `$.fs.exists`, `$.fs.list` | `({ value: true })`, `({ value: [{ name, kind: 'file', size, mtimeMs, isLink: false }] })` |
| `$.fs.stat(p, { resolve: true })` | `({ value: { kind: 'file', size: 0, mtimeMs: 0, isLink: false, realPath } })` |
| `$.fs.write`, `$.fs.remove` | `() => ({ value: undefined })` |
| `$.process.run(argv)` | `({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })` |
| engine mode | `on('state.get', { plugin: 'engine', key: 'mode' }, () => ({ value: { value: 'plan', version: 1 } }) as never)`; without it the value is `undefined` |
| a value an older version stored | `on('state.get', () => ({ value: { value: <old>, version: 1 } }))` |
| the prompt box | `on('prompt.read', () => ({ value: { text, cursor } }))` |
| a failure | `() => ({ deny: 'ENOENT' })`: the mod's promise rejects with `<plugin>: $.fs.read: ENOENT`. Never throw in a stub: it is skipped |

## Raising events

| Event | Call |
|---|---|
| classic | `await $.classic.UserPromptSubmit({ prompt, permission_mode: 'plan' })` with a stub `on('classic.UserPromptSubmit', () => ({}))`; `PreToolUse` goes through `$.tool.call` |
| `turn.step` | stub `on('turn.step', async function* (_$, e) { seen = e.effort; return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: null, usage: null } })`; call `const s = $.turn.step({ turnId: 't', index: 0, model: 'm', effort: 'high', messageCount: 1 }); let r = await s.next(); while (r.done !== true) r = await s.next()`, result in `r.value`. A subagent: add `agentId: 'a1'`. A text chunk is `{ kind: 'text', index, text }` |
| `command.run` | the whole input: `{ command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }` |
| `prompt.edit`, `prompt.change`, `prompt.autocomplete` | not typed on the test's `$`: `await ($.prompt as any).edit({ origin: { kind: 'composer' }, text, cursor, start, end, inputText })` |
| `tool.call` | `await $.tool.call({ tool: 'Bash', command })`. A hooked `tool.check` runs as for a background subagent: an ask gives `Permission to use Bash has been denied` with `isError: true`, unless a stub `on('classic.PermissionRequest', () => ({ decision: { behavior: 'allow' } }))` answers |
| `tool.check` | `await $.tool.check({ tool, input })`; the mod's ask comes back with `plugin: '<mod>'`. Only here can a test set `isReadOnly` |

## `ui.mount`

`const ui = await $.ui.mount({ plugin, surface, component, props })`, then `find({ key, type, text })`, `findAll`, `drawn()`, `press({ key })`, `input({ key, text })`, `unmount()`. Loop the body over `['terminal', 'desktop'] as const`.

- `AbovePrompt` props: `{ hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 24, bodyColumns: 100, scroll: { bodyRows: 23, offset: 0 }, view: {} }`, optional `isFocused`. Without `isCollapsed` the test runs, but `validate --strict` fails: TS2741.
- A mount draws your mod's row only, never `AbovePromptList`: test the count of the neighbours' rows as a function, prove the stack in tmux with a second mod.
- A neighbour (`plugins: { ... }` of the test) runs in a scope of its own: constants it needs go inside its `register`.
- A tree the surface refuses fails the mount and names the reason.
- `press` resolves after the handler and its unawaited work. `$.state` lives through the mounts of one test: reset it before the next surface.
- The kit never paints: assert `props.hover` and `decorations`, prove the look in tmux. Drawn roots carry `part: { plugin }`: drop it before comparing whole trees.

## Test style

GIVEN/WHEN/THEN names, one full-object comparison with a message, exact values, no `if` in a body. Assert what the stub received (`seen = e`). Cover each mode, a number and an absent effort, a subagent step, a denied read, an option outside the picker, chunks passed unchanged. A command hook is plain Node: `node --test` with `spawnSync(process.execPath, [script], { input, env })`, exact stdout, and `{}` with rc 0 for empty stdin and `null`.

## Latency

Own code only. Load stalls single samples, a regression slows all: take the MINIMUM of 60 warmed single samples at 4,000 and 20,000 characters; assert the budget (2 ms, 8 ms) and growth `min20k / min4k < 10` (linear 5, quadratic 25). Never a maximum or p99.

## Live headless

```bash
unset CLAUDECODE
claude -p "$PROMPT" --plugin-dir "$MOD_DIR" --permission-mode plan \
  --output-format stream-json --verbose --debug-file "$DEBUG_FILE" < /dev/null > out.jsonl 2> err.txt
```

- Always pass `--permission-mode`: a profile may start in another mode. Lines to look for: `mods-lifecycle.md` "Debug lines".
- The session id is in the `system` `init` row; the transcript is `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects/<cwd, every non-alphanumeric character as a dash>/<sid>.jsonl`, subagents in `<sid>/subagents/agent-<id>.jsonl`.
- Hidden context: rows with `attachment.type` = `hook_additional_context`, `hookName` = `prompt.submit` for a module, `UserPromptSubmit` for a command hook. Count the blocks inside, not raw matches.
- Effort: `effort` of the assistant rows, or `params.output_config.effort` of the `api-request` rows. Compare with a run without the mod.
- An installed copy of the same plugin loads beside the folder: switch it off with `--settings '{"enabledPlugins":{"<plugin>@<market>":false}}'`.
- `-p` has no dialogs, `/config` rows or band: use tmux.
- To see a value: `$.ui.log('TAG ...', { to: 'debug' })`, then grep the debug file.

## Team seat without a Team account

Run with `CLAUDE_CONFIG_DIR` = an empty folder holding made-up logins (never copy a real profile): `.credentials.json` = `{"claudeAiOauth":{"accessToken":"x","refreshToken":"x","expiresAt":4102444800000,"scopes":["user:inference","user:profile"],"subscriptionType":"team","rateLimitTier":"default"}}`, `.claude.json` = `{"hasCompletedOnboarding":true,"oauthAccount":{"accountUuid":"<uuid>","emailAddress":"a@example.com","organizationUuid":"<uuid>","organizationName":"x","organizationType":"claude_team"}}`, `ANTHROPIC_BASE_URL` = a local mock of the Messages API, and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`.

Without that last variable the made-up login is refreshed against the real service and refused (`Login expired`, `-p` rc 1). On macOS it then moves from the file into the login Keychain and stays there after the folder is deleted. The folder is unusable from then on, with the variable too: take a new one and run `security delete-generic-password -s "Claude Code-credentials-<first 8 hex digits of the sha256 of the folder path>"`. Check the hash first: the person's own logins have the same name with another hash or none.

The run counts only if debug has `seated outermost: the organization is team`; `--managed-settings` does not seat the guard. Checks: the `bypassed by` lines are the ones you expect, the module loaded, the effect is in the request the mock saved (`output_config.effort`, hidden context).

## tmux

- `tmux -L <name> new-session -d -x 150 -y 45 '<command>'`, `send-keys`, `capture-pane -p` (`-e` for styles). End with `tmux -L <name> kill-server`; without the private socket `-L` that ends the user's sessions.
- Type with `send-keys -l`: a paste of four or more lines or over 800 characters (at 45 rows) collapses to `[Pasted text #n]` and never reaches `prompt.edit`. `Esc Esc` clears a draft, on an empty prompt it opens Rewind. After a slash command wait for the typeahead, then `Enter`.
- A key hint goes into a label only after this proof: one key, one capture; focus on the control, state toggled, draft not submitted, back at the prompt after `Esc`.
- A new folder shows the trust dialog first and stays listed in `.claude.json`. Restore every setting you changed.
