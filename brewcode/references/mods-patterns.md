# Mods Patterns Reference

Recipes for Claude Code 2.1.333+; every block passes `claude plugin validate --strict`. Lines before the first `on(` go to the top of the module, the rest inside `register`. Events, nouns, limits: `mods-api.md`; stubs: `mods-testing.md`.

## Hidden context

First choice is the module: it runs on a Team seat and needs no Node.

```ts
on('prompt.submit', async ($, e, next) => {
  const isPerson = e.origin.kind === 'composer' || e.origin.kind === 'sdk' // sdk = `claude -p`, Agent SDK
  if (!isPerson || e.command !== undefined || e.isMeta) return next(e)
  return next({ ...e, context: [...(e.context ?? []), 'Answer in British English.'] })
})
```

Add a command hook beside `modules` only when the text must also arrive without the module or in another runtime. A Team seat runs it too. Never inject the same block from both.

```json
{ "modules": ["./register.ts"],
  "hooks": { "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "/bin/sh",
    "args": ["${CLAUDE_PLUGIN_ROOT}/hooks/run-node.sh", "${CLAUDE_PLUGIN_ROOT}/hooks/inject.mjs"], "timeout": 5 }] }] } }
```

- Never a bare `"command": "node"`: a GUI launch has no version-manager `PATH`, and every prompt shows `Executable not found in $PATH: "node"`. Copy `run-node.sh` from a shipped `brewmod-*`: it finds Node and exits 0 when there is none.
- Input and output: `hooks-io-contract.md`. On any error print `{}` and exit 0. A prompt typed mid-turn fires the hook once, when queued.
- Its environment: `mods-api.md` "Mod Or Classic Hook". Share files through `CLAUDE_PLUGIN_DATA`, kept across updates; the module gets it from `$.process.hookEnv()`.
- No UI, no TypeScript: logic both sides need is ported to `.mjs` and held equal by a test (`brewmod-placeholders/tests/inject-parity.mjs`).

## Permission mode

The engine holds it; values and redraws: `mods-api.md` "Budgets And Limits".

```ts
const engineMode = { plugin: 'engine', key: 'mode' } as const
on('turn.step', async function* ($, e, next) {
  if (e.agentId !== undefined) return yield* next(e) // subagents keep their own effort
  const mode = await $.state.get(engineMode).catch(() => undefined)
  return yield* next(mode?.value === 'plan' && isBelow(e.effort) ? { ...e, effort: 'xhigh' } : e)
})
```

For one toast per plan visit, keep the `mode.version` already noted in `$.state`; a reload clears module variables.

## Raise the effort

```ts
const RANK = ['low', 'medium', 'high', 'xhigh', 'max']
const isBelow = (v: unknown): boolean => typeof v === 'string' && RANK.includes(v) && RANK.indexOf(v) < RANK.indexOf('xhigh')
```

- Only raise. A number, an unknown word and an absent effort (the model takes none) pass untouched.
- Only an `async function*` hook loads on `turn.step`; `return yield* next(e)` forwards chunks and result.
- It holds for one request; footer and spinner keep showing the session effort, so say it with a toast or a band row. A model without `xhigh` may lower it silently.

## Decorations and band

Contract in `types/index.d.ts`: `declare module 'claude-code' { interface PluginState { mymod: { tokens: string[] } } }`.

```tsx
import { atom, read, update } from 'claude-code'
const tokens = atom({ plugin: 'mymod', key: 'tokens' } as const, [])
const runs = (text: string) => [...text.matchAll(/\+\+\w+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length, color: 'suggestion' as const, underline: true }))
const words = (text: string) => runs(text).map((r) => text.slice(r.start, r.end))
let last = ''

on('prompt.edit', async ($, e, next) => {
  const r = await next(e)
  const now = words(r.text)
  if (now.join(' ') !== last) { last = now.join(' '); await update($, tokens, () => now) }
  return { ...r, decorations: [...(r.decorations ?? []), ...runs(r.text)] }
})
on('prompt.change', async ($, e, next) => {
  const { text } = await $.prompt.read()
  last = words(text).join(' ')
  await update($, tokens, () => words(text))
  if (last !== '') await $.prompt.paint({ text, decorations: runs(text) })
  return next(e)
})
on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
  const list = await read($, tokens)
  if (e.props.hasSurvey || list.length === 0) return next(e)
  const { Text } = $.ui.resolve(e)
  return <Text wrap="truncate-end">{list.join(' ')}</Text>
})
```

- `prompt.edit` runs on each key and on caret moves by key (`inputText: ''`, `start` = `end` = the new caret), not on a click. No I/O there; write `$.state` only when the view changed.
- Tab-accept, Esc Esc, submit, history recall and undo raise only `prompt.change`, whose result cannot decorate. `$.prompt.paint` does, for a module that also calls `$.prompt.read` (else `isPainted: false`), while the box still holds `text`.
- Offsets are UTF-16 units, clamped.
- Write `$.state` from `onPress` or another event, never while drawing. An atom read while drawing redraws on change; `$.ui.invalidate('ui.render')` is for the rest. Redraws fold to 10 a second (30 for a shown pane, an expanded band, the prompt hint).
- Rows, `hover`: `mods-api.md` "Budgets And Limits".
- Find the word at the caret by walking back: `/\S*$/` took 210 ms on 20,000 characters.

## Autocomplete

```ts
const NAMES = ['++review', '++release']
on('prompt.autocomplete', { token: /^\+\+/ }, async ($, e, next) => {
  const r = await next(e)
  const end = /\s/.test(e.text.charAt(e.cursor)) ? '' : ' '
  const rows = NAMES.filter((n) => n.startsWith(e.token) && n !== e.token)
  return { suggestions: [...r.suggestions, ...rows.map((n) => ({ text: n + end, label: n }))] }
})
```

The matcher is a literal: for a configurable prefix match `/^[^\w\s]{2}/` and check it in code. `e.token` is the run of non-space characters that ends at the caret; `text` replaces all of it and is never empty. Tab on a row with a trailing space closes the menu, and the hook is not asked again.

## Slash command

Code: "Status command with model hand-off" below. Register in `session.start`: it runs again after every reload, and registering twice is harmless.

`{ text }` is a transcript row the model reads too. The engine puts `<plugin>: ` before it and before a toast: never repeat the name. It is Markdown: keep line 1 plain, fence a table with more backticks than any run inside; a line that starts with `+`, `-`, `*` or `1)` becomes a list.

## Pickers

```json
"userConfig": { "level": { "type": "string", "title": "Level", "description": "Effort in plan mode",
  "options": ["high", "xhigh", "max"], "default": "xhigh" } }
```

There is no `enum`: `string` with `options` is the picker, `default` one of them. A value that is unset or outside `options` reads as `default`: no fallback in code. Free text (a prefix, a color) needs a check and a toast on a bad value.

## Guards

A failing hook (throw, overrun, wrong shape) is skipped and the chain goes on; what its `next(e)` had answered stands. So a hook that observes or rewrites needs no `try/catch`, except to keep partial work. A hook that refuses answers in its `.catch`:

```ts
on('tool.call', { tool: 'Bash' }, ($, e, next) => (/\brm -rf\b/.test(e.command) ? { deny: 'mymod: no rm -rf' } : next(e)))
  .catch(($, e, next) => (next.called ? next(e) : { deny: 'mymod: guard failed' }))
```

Refusals: `{ deny: 'why' }` for `tool.call` and `config.set`, `{ decision: 'deny', reason: 'why' }` for `tool.check` (in `.catch` too, whether or not `next` was called), `{ drop: 'why' }` for `prompt.submit`, `{ text: 'why' }` for `command.run`.

A value nested past 28,000 levels cannot cross to a module hook; the action is then refused (changelog).

## Shipped files

A module cannot import JSON or Markdown: ship the file and read it.

```ts
on('command.run', { command: 'mymod' }, async ($) => {
  const file = `${$.plugin.root}/data/default.md`
  return { text: (await $.fs.exists(file)) ? String(await $.fs.read(file)) : 'no default' }
})
```

- `mtimeMs` from `$.fs.list` is a cheap change check.
- Project files start at `await $.session.root()`: launched in a subfolder, the mod does not see a file at the git root. Config folder: `$.env.get('CLAUDE_CONFIG_DIR')`, else `~/.claude`.
- An update or a cache cleaner can delete the plugin folder under a running session. The module stays loaded: a missing or empty shipped folder means "files gone", so keep the cached data and toast `plugin files removed (updated?) · run /reload-plugins`. Its command hook stops: `Plugin directory does not exist: <root>`.

## Delete a file

`$.fs.remove` takes a file, a link itself or an empty folder. Resolve first and stay inside the mod's own folder:

```ts
on('command.run', { command: 'mymod' }, async ($, e) => {
  const dir = `${await $.session.root()}/.claude/mymod`
  const real = (p: string) => $.fs.stat(p, { resolve: true }).then((s) => s.realPath, () => undefined)
  const root = await real(dir)
  const file = `${dir}/${e.args}.md`
  if (root === undefined || !(await real(file))?.startsWith(`${root}/`)) return { text: 'refused' }
  await $.fs.remove(file)
  return { text: 'removed' }
})
```

A missing path rejects: `ENOENT`. Never delete shipped defaults.

## Status command with model hand-off

`/mymod` prints the state, `/mymod <level>` sets the mod's own option, other text goes to Claude, who asks once and saves through a mod tool.

```ts
const LEVELS = ['high', 'xhigh', 'max']
on('session.start', async ($, e, next) => {
  await $.command.register({ name: 'mymod', description: 'Show or change mymod', argumentHint: '[level | text]' }).catch(() => undefined)
  const inputSchema = { type: 'object', properties: { name: { type: 'string' }, text: { type: 'string' } } }
  await $.tool.register({ name: 'save_note', description: 'Save a mymod note.', inputSchema }).catch(() => undefined)
  return next(e)
})
on('command.run', { command: 'mymod' }, async ($, e) => {
  const word = e.args.trim()
  const row = (await $.config.list()).find((r) => r.key.endsWith('.level') && r.provider.plugin.startsWith($.plugin.name))
  if (word === '') return { text: `level ${row?.value ?? options.level} · /mymod <level> · /mymod <text>` }
  if (LEVELS.includes(word)) {
    if (row === undefined) return { text: 'no /config row here (-p)' }
    const set = await $.config.set({ key: row.key, value: word })
    return { text: set.deny ?? `${row.value} -> ${word} from the next request` }
  }
  await $.prompt.submit({ text: `Draft a mymod note: ${word}. Ask me once, then call save_note.`, asUser: true, consent: 'Typed /mymod' })
  return { text: 'asking Claude' }
}).catch(($, e, next) => (next.called ? next(e) : { text: 'mymod failed' }))
on('tool.call', { tool: /^mcp__mymod__/ }, async ($, e) => {
  const { name, text } = e as unknown as { name: string; text: string }
  if (!/^\w{1,32}$/.test(name)) return { result: 'bad name', text: 'bad name', isError: true }
  await $.fs.write(`${await $.session.root()}/.claude/mymod/${name}.md`, text)
  return { result: 'saved', text: 'saved' }
})
```

- **Option.** Find the row's key, never hardcode it. A set reloads the module: locals reset, and this handler's `options` keep the old value. A bad value answers `deny`: `takes one of: high, xhigh, max`.
- **Submit.** Without `consent` it is refused here: `called from a command.run hook, it would wait on the turn this hook is holding; submit from a later event`. A mod acting on its own submits from `$.clock.after`, without `consent`. Without `asUser` the model reads `The <plugin> plugin sent a message: ...`. The mod's own `prompt.submit` hook does not hear it. Under `-p` no hand-off reaches the model. Fallback: `$.prompt.fill({ text })`, the person presses Enter.
- **Dialog.** One `AskUserQuestion` call: the draft with "Save as drafted (Recommended)" and "Change it", plus where to save if the request does not say. Free-text questions per field failed. Name what the tool does not accept.
- **Mod tool.** Answered in `tool.call` it raises no permission prompt; the model's own Write into `.claude/` does. A hook that throws falls through to the MCP path, which asks. Trigger words come first in the description, long rules in the first result. A refusal says what to do (`...; do not run it, tell the user`): a small model ignored a bare one.

## Hints

- One-time note: `$.ui.toast(text, { timeoutMs: 5000 })`, no transcript row. Lasting state: `$.ui.status(text)`, the row `⚠ <plugin>: ...` until `undefined` clears it; make it opt-in.
- Full text of a token: caret focus (`prompt.edit` writes the token under the caret to an atom, the band draws its text) and a command that prints it. What is sent now is plain, every explanation dim. `ctrl+o` does not show hidden context; the session JSONL does.
- A band `Button` takes `ctrl+x`, `Tab` within 3 s, `Enter`; `Esc` returns to the prompt, nothing is submitted. Real users could not trigger the chord: prefer caret focus and a command.
- Key hint in a label: `[ Show text  ctrl+x → tab → enter ]`; people read `·` as "or". `hotkey` works only while the band has the focus: never the only way.
