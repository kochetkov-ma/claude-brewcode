# Mods API Reference

> The live types file is the authority for shapes. This file holds what it does not say or what authors got wrong. Build: `verified_on` in `mods-symbols.md`; oldest build covered: 2.1.333.

## Event Catalog

Every hook is `($, e, next)`. `e` is frozen at every depth: to rewrite, pass a copy to `next`. A hook that throws, overruns its budget or answers a wrong shape is skipped: the hooks beneath run in its place, or the result of its last `next(e)` stands. A hook that refuses answers in its `.catch`: `mods-patterns.md` "Guards". All events: `EngineEventOf`.

| Event | What authors must know |
|---|---|
| `turn.step` | Only an `async function*` loads; end with `return yield* next(e)`. Only `model` (alias or full id) and `effort` can change, for one step. 5.x models take a level only on a step with input (`index` 0) and keep it for that turn, also after an approved plan. `effort` is absent on a model without effort. `agentId` is absent on main |
| `turn.start`, `turn.complete` | Subagents raise both: return `next(e)` first when `e.agentId !== undefined`. `turn.complete` may return `{ text }`, shown beneath the answer |
| `prompt.edit` | Runs on every edit. `{ text: e.text, cursor: e.cursor }` without `next` consumes the key. `decorations` stand until the next edit's answer |
| `prompt.change` | The box changed without an edit. Observe only: the answer cannot decorate, repaint through `$.prompt`. `origin.kind`: `history` (also stepping back out), `undo`, `clear` (submit, Esc Esc, stash), `plugin` (a `$.prompt.fill`), `engine` (Tab accept, dictation, prefill, a collapsed paste) |
| `prompt.autocomplete` | `token` is the run without whitespace that ends at the cursor; match `{ token: /^#/ }`. |
| `prompt.submit` | `next({ ...e, context: [...(e.context ?? []), block] })` adds hidden text for the model; added after `next` it is lost. `{ drop: reason }` stops the prompt. A new `text` is not applied when `command` is set or an `isMeta` prompt starts a turn |
| `prompt.attachment` | `{ text: null }` leaves the row out. An answer is kept, on resume too, until `$.ui.invalidate('prompt.attachment')`. Plan mode: types `plan_mode`, `plan_mode_reentry`, `plan_mode_exit`, facts in `detail`, which can be absent |
| `ui.render` | Match `{ component: 'AbovePrompt' }` or `{ component: 'Pane', requestId }`. An invalid tree fails its own hook only, but the final tree is checked whole: if that fails, the engine draws its own |
| `tool.call` | The tool's input fields sit on `e` (`e.file_path`), not on `e.input`. `{ deny }` refuses, `{ result, context? }` answers; for a built-in tool `result` is that tool's output object (Bash: `{ stdout, stderr, interrupted }`), else the model reads an error. Runs before the permission dialog. Core sets `isError`: read it after `await next(e)`. Your own tool answered here raises no prompt; if that hook throws, the call goes on to the prompt |
| `tool.check` | Only `{ decision: 'deny', reason }` refuses; `{ deny }` does nothing here. A hook's `ask` goes to a person (dialog, host callback, `PermissionRequest` hook), never to the classifier, and is a deny when nobody can be asked (`approver` absent). Read an absent `isReadOnly` as a write |
| `tool.run` | The allowed call, pinned; `next(e)` runs the tool once. Your own answer after `next(e)` drops what the tool sent beside its result (a skill's text). No glob hears it, name it |
| `command.run` | `next({ ...e, args })` rewrites. `text` prints under the plugin's name. `context` starts no turn, it goes with the next prompt: the place for instructions the person need not see in a hand-off, beside the short text that `$.prompt.submit` sends. `$.prompt.submit` inside: "Work That Outlives A Dispatch". It decides what the prompt history keeps (probes, 2.1.354; `validate` and tests are silent). Register it once per mod, `{ command: ['mymod', 'other'] }` and a branch on `e.command`: with two registrations, whatever the second names, Up does not bring back the mod's own command. Hook only commands your mod answers: any hook on a command that another mod answers, also a built-in mod (`/plan` with the plan sidebar), drops that line, even if it only passes `next(e)`; so does a hook without a matcher |
| `session.start` | Awaited before the first prompt; the place to register commands, tools and agents. Fires again after every reload, not after `/clear`. `on()` works inside it (2.1.335) |
| `session.end` | `clear`: the process goes on under a new id. `other`: also a restart (`/tui`). `unload`: only this plugin was turned off. A reload raises nothing. Save first, time is short (Limits) |
| `session.load` | Before a resume, clear, branch, `/btw`, rewind or plan swaps the conversation. `{ skip: reason }` before `next` vetoes |
| `session.state` | Observe `busy`, `waiting` (`waitingFor`), `idle`, on a change only; a burst folds into the latest |
| `agent.offer` | `{ isOffered: false }` hides a type from the model, listing and dispatch; a plugin's `$.agent.spawn` still starts it |
| `settings.read` | The engine raises it too: a changed answer works like a changed settings file, so answer from `layers` and `next` only. Keys that choose which plugins load apply from the next load |
| `ui.open` | A pane opens. `next.origin.plugin` names who opened it, set by the host: how one mod hears another (`cc-plugin-plan`: "plan sidebar" below) |
| `ui.key` | A key at the prompt, in a `Pane` or the band. Match `{ component, key }`. `{}` takes the key, `next({ ...e, action })` swaps it. Never raised under the engine's own dialog or menu, in a full pane, for Ctrl+C, Ctrl+D, Ctrl+Z, a bound chord, a paste or keys read at once (fast typing): no safe way to block a letter. Raised for unbound chords (2.1.337) and over the typeahead (`action` `autocomplete:next`, `autocomplete:dismiss`). No glob hears it |
| `ui.offer` | Match `{ place: 'toast' }` for toasts; also raised for a prompt suggestion (kind `suggestion`, place `prompt`), whose answer is not kept (2.1.348) |
| `classic.UserPromptSubmit` | A prompt typed during a turn fires once, when it is queued, before its own turn. `source` is absent in `-p`: never filter on it |
| `classic.PostToolBatch`, `classic.PostToolUse` | Once per batch of calls, before the next model request; once per call |
| `classic.SessionStart`, `classic.PreToolUse` | No permission mode: `undefined` in the first; the second is a `ToolCallEnvelope` without base fields |

`classic.*` order: managed settings hooks, then hooks modules, then the other settings hooks. `additionalContext` is `string[]`, one entry per hook, settings hooks before plugin hooks. `agent_id` is set only inside a subagent; `agent_type` also on main under `--agent`.

## Org-Managed Installs (Team/Enterprise)

On a Team or Enterprise login, or with managed settings or a `managed-mcp.json`, the built-in `cc-plugin-sec-default` runs outermost and sends the events below past every mod a person installed. `validate` and `plugin test` never show it. Debug: `cc-plugin-sec-default@builtin seated outermost: the organization is team`, `<plugin>: <event> bypassed by cc-plugin-sec-default (tier user); beneath runs`. stderr of `-p`: `<plugin>: its <event> hook was skipped. "cc-plugin-sec-default" runs first and sent the event on past it.` A plugin copied from a remote marketplace stays a person's, unless managed settings turn it on in `enabledPlugins` and declare its marketplace in `extraKnownMarketplaces` (`prependPlugins`, `appendPlugins` only set the order).

| A person's mod | On a Team seat (guard source; `live` = also seen) |
|---|---|
| `classic.*` (live), `prompt.attachment` (live), `prompt.section/context/compose`, `attribution.text`, `skill.prompt`, `session.compact`, `session.append` doors `attachment` (live), `hook-context`, `compaction` and a skill's `tool-message`, `settings.*`, `session.info`, `session.redact`, `telemetry.log` with `{ to: 'collector' }` (live) | skipped |
| `agent.spawn/offer/report`, `tool.describe`, `tool.offer`, `command.describe` | skipped only for an agent, tool or command the organization delivers; runs for built-in ones and the person's own (live) |
| `$.session.identity()` | refused |
| `tool.register` | works, refused while policy holds `allowedMcpServers` or the name reads as an org server's tool |
| `tool.check` | may tighten; a looser answer than a rule, hook or org ceiling is reverted |
| `turn.*`, `prompt.submit` (`text`, `context`), `prompt.edit/autocomplete`, `ui.render`, `command.run`, `tool.call`, `session.start/end`, `$.config.set`, `$.state` incl. engine values, own `$.session.append` (door `note`), a command hook in `hooks/hooks.json` | runs |

## Mod Or Classic Hook

| Need | Use | Limit |
|---|---|---|
| draw, answer a slash command or a tool in process, rewrite `model` or `effort`, gate tool calls, share state | mod | the Team table above |
| hidden context, also one that depends on the mode | mod: `prompt.submit` `context` | needs no Node, runs on a Team seat |
| hidden context that must work without the module or in another runtime | command hook in `hooks/hooks.json`, beside `"modules"` | plain Node, no UI. `disableAllHooks` stops it, `allowManagedHooksOnly` too unless managed settings force-enable the plugin. A `PreToolUse` hook here is skipped when a mod answers `tool.call` without `next` |
| a rule no mod can pass | managed settings hook | runs above every mod and ends the chain; other settings hooks run beneath the mods |
| one machine, one repo, one skill or one subagent | settings or frontmatter `hooks:` | `hooks-types-config.md` "Declaration locations" |

Policy: `hooks-types-config.md` "Policy switches". For mods: `allowManagedModsOnly` refuses a person's module at load and leaves settings hooks; under `allowManagedHooksOnly` a force-enabled plugin keeps its command hooks, but its module only in the organization's tier.

That command hook gets `CLAUDE_PLUGIN_ROOT` (the folder of `$.plugin.root`), `CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_DATA`, and `CLAUDE_PLUGIN_OPTION_<KEY>` for stored values only: a manifest default is not exported. On any error it prints `{}` and exits 0.

## Nouns on `$`

All calls are async, except in `$.ui`: `status`, `toast`, `log`, `notice`, `invalidate`, `resolve`. Each call is also an event (`fs.read`, `process.run`) that other mods hook and tests stub.

| Noun | What authors must know |
|---|---|
| `$.fs` | A shipped file is under `$.plugin.root`. `read` rejects when missing or over 4 MiB: read parts with `{ offset, length }`. `write` creates folders. `remove`, `rename` and `copy` exist. `stat(path, { resolve: true })` gives `realPath`: a guard denies when it is absent |
| `$.process` | `run(argv)`: no shell, CLI only; any exit code resolves. Rejects at the timeout, 30 s by default, 10 min at most. Each stream is cut at 4,194,304 bytes. `hookEnv()` answers the environment a command hook gets |
| `$.env` | The name is a string literal, else `validate` refuses it. `CLAUDE_PROJECT_DIR` and `CLAUDE_PLUGIN_DATA` are `undefined` in a mod: use `$.session.root()` and `$.process.hookEnv()`. `set` can resolve `{ deny }`: check it |
| `$.state` | Refs are literals, `{ plugin, key } as const`; helpers `atom`, `read`, `update` come from `'claude-code'`. `/clear` empties it and `session.start` does not run: fill it there and also in `session.load` after `await next(e)`. Values survive a hot reload, so new code meets old ones: declare the key `Shaped<T>` and change the tag of `atom(ref, initial, { shape: 'calls-1' })` with the fields; a value under another tag reads as `initial`. `set` is refused while a `ui.render` hook draws and for another plugin's key. `{ lasts: 'transcript' }` follows resume, fork, rewind and compaction. Read-only engine values, `{ plugin: 'engine', key }`: `mode`, `rules`, `servers`, `plugins`, `focus`, `cellPixels` (`undefined` in tmux) |
| `$.store` | JSON kept between sessions and shared by all sessions of one `CLAUDE_CONFIG_DIR`, 4 MiB in all; a `--plugin-dir` copy has a store of its own. `ifVersion` is compare-and-set, as on `$.fs.write` and `$.fs.remove` |
| `$.session` | `root()` is the launch directory, not the git root; `/cd` and a worktree move it. `append({ message: { type, content }, agentId? })` adds a real row: `user` is read by the model, not shown as typed; `system` is a notice the model never reads. Text blocks only. Anything else rejects (`refused: no running loop is <id>`); `{ deny }` is a plugin's refusal |
| `$.ui` | The band shows on the terminal, desktop and VS Code (docs). `resolve` works only inside `ui.render`. `toast` stays 4000 ms by default; `{ place: 'bar', key }` is one nameless line; `position` is app and web only. `notify` answers `{ isSent: false, reason }`: `disabled`, `no-channel`, `no-surface` (as in `-p`), `refused`. `open` caps `columns` at 45% of the terminal |
| `$.command` | Name: letters, digits, `_`, `-`, up to 64; a built-in's name is refused |
| `$.tool` | Serve `mcp__<plugin>__<name>` with `on('tool.call', { tool })`; the model sees it from the next request after `register`. It waits behind ToolSearch, so name its trigger in the first sentence of the description; `isDeferred: false` puts the schema in every session's prompt. `$.tool.call` opens no dialog: every ask becomes an allow, and deny rules do not cover it |
| `$.agent` | `register`: type `<plugin>:<name>`, from the next turn. `spawn` answers `{ agentId }` or `{ deny }`; the reply is that agent's `turn.complete` |
| `$.clock` | `sleep` is the only `$` call that spends the hook's budget: pass `{ signal: next.signal }`. `after` and `every` outlive the hook, until `cancel()` or a reload |
| `$.prompt` | `read()` is one reading, `{ text: '', cursor: 0 }` where there is no box (`-p`, SDK). `fill` leaves the caret at the end (after the text for `insert`) unless `cursor`, an integer offset into the whole draft, says otherwise. `paint({ text, decorations })` changes only the decorations and answers `isPainted: false` when the draft is no longer `text` or another plugin hooks its read |
| `$.config` | Your row is `<plugin>.<field>`. In `-p` it does not exist and `set` rejects: `no /config row with key <key>`. Setting your own row reloads the module |
| `$.model` | `complete` and `fork` resolve `{ isAnswered: true, text, usage }` or `{ isAnswered: false, reason }`: `api-error`, `empty-reply`, `aborted`, for `fork` also `nothing-to-fork` (before the first request, after `/clear`). Only a request the engine refuses to send rejects; `classify` rejects on any failure. `maxTokens`: 1024 by default, 64,000 at most. `fork` has the main transcript, without tools; `complete` and `stream` have no history unless `from` names a conversation. Calls count in `/cost` and `--max-budget-usd`, and are aborted with the dispatch |
| `$.mcp` | `call(server, tool, args, { asApp: true })` reaches app-only tools (2.1.353). No permission prompt |

## Work That Outlives A Dispatch

`$.prompt.submit({ text })` waits for an idle session and resolves when its turn starts. Without `asUser: true` the model reads `The <plugin> plugin sent a message: ...`. `wait: false` enters the running turn at its next step. `consent` makes it the person's turn, once per press or typed command, not with `wait: false`. The mod's own `prompt.submit` hook hears it when another of its hooks made the call (`command.run`, `turn.complete`, `ui.key`, `turn.step`), not when a timer, an `onPress` or a detached loop did: filter on `e.origin.kind === 'plugin' && e.origin.name === $.plugin.name`.

Inside `command.run` it needs `consent` and a command typed in the terminal; otherwise (SDK host) it rejects: `called from a command.run hook, it would wait on the turn this hook is holding`. `$.clock.after(250, ...)` without `consent` works in both, never in plain `-p`.

It is refused with that message, also with `wait: false`, in every hook the turn waits for: `prompt.submit`, `tool.call`, `tool.run`, `classic.*` of a prompt, a call or Stop, and in a timer that fires while one of them runs. From `turn.step` with `wait: false` it enters the next step's request, or starts a turn when there is none. To react to a tool's result in the same turn, let `tool.call` answer, after `const r = await next(e)`: `r.isError === true ? { ...r, context: [...(r.context ?? []), 'text'] } : r`. A denied result takes no `context`: TS2345.

A `$.process.spawn({ argv })` child lives as long as the loop over it: leaving it, `next.signal` or an unload kills it, the hook's return does not. For a whole session: `void (async () => { for await (...) })()` in `session.start`.

When the hooks worker is lost, the hook runs again in a fresh copy, timers and locals gone. A `$.prompt.submit`, `$.command.run` or `$.agent.spawn` made while it ran is not repeated; one made after it returned is.

## Manifest And Config Shapes

```json
{ "name": "x", "version": "0.1.0", "description": "...", "author": { "name": "..." }, "engines": { "claude-code": ">=2.1.333" },
  "types": "./types/index.d.ts", "userConfig": { "key": { "type": "string", "title": "T", "description": "D", "options": ["a","b"], "default": "a" } } }
```

| Rule | Message or effect |
|---|---|
| `engines["claude-code"]` states the oldest build: outside the range the plugin is not installed, updated or loaded (`--plugin-dir` ignores it). A `$` call the build lacks throws a TypeError only where it is made | an unknown key such as `minClaudeVersion`: `Claude Code ignores it at load time` |
| An event the build lacks turns the whole module off | `"<event>" is not an event`. An unknown noun is a type error (TS2345); behind a cast only the load fails: `registered foo.bar, but no loaded plugin provides $.foo` |
| One hook per event without a matcher; a second needs one (`{ cwd: /^/ }`); `command.run` always one (Event Catalog) | `registered twice without a matcher` |
| `modules` is an array with one path | `expected array, received string`; `names one hooks module per plugin; a second entry is refused` |
| `userConfig` `type`: `string`, `number`, `boolean`, `directory`, `file`. `title` and `description` are required. `options` makes a picker, only for `string` without `multiple` or `sensitive` | `expected one of ...`; `default must be one of the options`; `Unrecognized key` |
| A changed value | reloads the module, is stored in `pluginConfigs["<plugin>@<marketplace>"].options` and reaches command hooks from the next prompt |
| `types/index.d.ts` holds only types and `declare module 'claude-code' { interface PluginState { '<plugin>': {...} } }`, no `export {}`. A mod that adds a `$` noun ships its types here; dependents list it under `dependencies` | `a contract exports types and nothing else` |

## Budgets And Limits

| Fact | Value |
|---|---|
| a hook's own time per event (`next` and `$` calls aside) | 40 s, `.catch` 15 s (before 2.1.339: 10 s, 1 s); `prompt.edit` 50 ms (docs, the types do not say it): no I/O there; all `ui.key` hooks of one press 50 ms, `$` included; all `session.end` hooks 1.5 s wall clock |
| time a hook may wait in `$` calls | `ui.render`, `tool.list` 30 s; `plugin.register` 10 s (`$.ui.ask` aside); `tool.call`, `tool.check`, `tool.judge`, `tool.run`, `classic.PreToolUse` 20 min, paused during `next`, `$.ui.ask`, `$.tool.call`, `$.agent.call`, `$.agent.spawn`, `$.mcp.call`; no cap on `tool.call` and `tool.run` for your own tool |
| nesting in one module file | 2,000 scopes, else `code nested too deep to scan` |
| hidden context | `prompt.submit` `context`: 100,000 characters an entry, 200,000 together, then only a head and a path |
| drawn text | `status`, `toast`, `log`: first 2,000 characters on the terminal. A tree: first 100,000; past 20,000 nodes or 32 levels it is refused. A name past its length refuses the tree: 10,000 (`path`, `language`, `module`, `value`), 2,048 (`Link`), 131,072 (`Svg`). A rewritten prop over 100,000 or nested past 32 deep is drawn as it was |
| `Client` tree | past 20,000 nodes, 32 levels or 100,000 characters it unmounts |
| band (`AbovePrompt`) | `maxRows`: in fullscreen what is left of half the screen; else the terminal's height with the prompt and footer (about 8 rows) not subtracted, so top rows are lost. Budget: fullscreen (`e.viewport?.isFullscreen === true`) `min(30, maxRows)`, else `max(6, min(30, maxRows - 12))`; while your own typeahead shows rows, at most `max(3, floor(maxRows/2) - 6)`, decided in `prompt.edit` because `prompt.autocomplete` is too late. Esc on that menu raises no `prompt.*` event, only `ui.key`. Wrap lines yourself at `bodyColumns - 2`, count the wrapped rows, draw each with `wrap="truncate-end"`, end a cut with `... +K lines` |
| band shared by mods | Each mod draws a row of its own, so `next(e)` in an `AbovePrompt` hook tells nothing of the others. `maxRows` is one number for all rows together (fullscreen: 7, 10, 15, 20 at 24, 30, 40, 50 terminal rows). What the others take: `on('ui.render', { component: 'AbovePromptList' }, ...)`, `e.props.rows` = `{ plugin, tree }[]`. Count it per `e.surface`, `$.ui.invalidate('ui.render')` only when it changed, pass `next(e)`; subtract it from your budget (2.1.354) |
| band `Button` | `hotkey` (digit, lowercase letter or punctuation) works while the band has focus (ctrl+x tab, a click). A bare digit in an empty prompt presses it too: prefer letters. Two on one hotkey: the later wins; from two plugins, neither. `action` names an existing engine action, not a new chord. VS Code ignores both |
| `Box` `hover` | styles only, seen in fullscreen. The hidden Box has no `key` and sits in a visible Box with one, in the same hook's answer, or shares its `scope` |
| permission mode | `$.state.get({ plugin: 'engine', key: 'mode' } as const)` -> `{ value, version }`; seen: `default`, `acceptEdits`, `plan`, `auto`. Known in `session.start` and every `turn.step`, follows Shift+Tab and an approved plan at once, also on a Team seat. Read inside a `ui.render` hook, the engine redraws on each change. `version` grows with each change: one value per plan visit. `on('state.set', { plugin: 'engine', key: 'mode' }, ...)` hears a change. No mode field on `turn.step`, `prompt.submit`, `AbovePrompt` |
| plan sidebar | Built-in mod `cc-plugin-plan` (2.1.346): `/plan <request>` and Shift+Tab leave the mode as it is, so engine `mode`, `plan_mode` attachments and `ExitPlanMode` say nothing. Only in fullscreen from 110 columns on; seen with Sonnet 5.6 and Opus 5.6, not with Haiku 5.5: support both ways. On: engine key `plugins` lists it as `enabled`. A request for a plan = `ui.open` with `next.origin.plugin === 'cc-plugin-plan'` while a `prompt.submit` runs; the turn that follows is the planning turn. A request that waited behind a turn opens the pane earlier, inside its `command.run`, and only a hook there tells it: not worth the lost history line. The same event at any other time is not a request. A comment on the plan and a mouse click on Start are `prompt.submit` with origin `{ kind: 'plugin', name: 'cc-plugin-plan' }`, not told apart; Enter on Start arrives as `{ kind: 'composer' }` with the text `Start the plan`, like typed text |
| effort shown | footer, spinner and `classic.*` `effort.level` keep the session's level. Proof: `mods-testing.md` "Live headless", not the debug file |
| `ExitPlanMode` | `tool.call` runs before its dialog and `next(e)` waits for the answer. Rejected: `isError: true`, never `deny`. Approved: `deny === undefined && isError !== true`. Both plan tools exist in the TUI and with `--permission-prompt-tool stdio`, not in plain `-p` |
| module `let` | lives through the turns of a session, resets on a reload and on `--resume` |
