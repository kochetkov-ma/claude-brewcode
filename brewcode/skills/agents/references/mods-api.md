# Mods API Reference

> verified_on: 2.1.340

Symbol index (drift input), event + `$` noun catalog, manifest shapes, limits of Claude Code mod API (hooks-module plugins, early access). Engine types are authority; this file is map.

`src` column: `T:n` = line `n` of live types file: 2.1.306 file, except rows citing `D309` (2.1.309 file; lines past ~T:7648 shift +1..+81 between them) or `D340` (2.1.340 file, 31,905 lines: find by symbol) (path per-build, ephemeral: load `plugin-authoring`, never store it; lines shift per build, find by symbol) | `D309` = 2.1.306 -> 2.1.309 line diff of types, `reference.md` and examples | `D340` = 2.1.340 types read by symbol + CL 2.1.310-2.1.340 + the 2.1.340 `plugin-authoring` skill text | `SX340` = scratch-mod probe on 2.1.340 (`validate --strict`, `-p --permission-mode plan/default`, `next.budget` read in `session.start` and a `.catch`; `.claude/reports/20261209-093834_mod-creator/probe-mode/`) | `CL` = official changelog `https://code.claude.com/docs/en/changelog` | `GH` = sec-default README `https://github.com/anthropics/claude-code/tree/main/mods/sec-default` (main, read 2026-10-23) | `SX` = scratch-mod probes on 2.1.309 (validate, tsc, `plugin test`, `-p`, Team `-p`, npm-build bisect; `.claude/reports/20261023-142922_mod-creator/scratch/`) | `OD` = official "Mods reference" `https://code.claude.com/docs/en/plugins/mods/reference` (per-feature floors, no single baseline; types win on conflict) | `D306` = 2.1.306 types and `reference.md` read directly | `R:n` = line of skill's `reference.md` | `Dn` = plan decision | `P` = plan section "Re-verification on CC 2.1.300" | `S` = T2.1 spikes | `V` = `claude plugin validate` output | `T11` = T1.1 probe | `X` = live probe on 2.1.300 (scratch mods, `claude -p`/`plugin test`) | `T6P` = `artifacts/T6P-install.md` (git-source marketplace install proof) | `W` = TA.7 re-probe (2.1.296 via `npx -y @anthropic-ai/claude-code@2.1.296`) | `AB` = T2.5 live A/B | `TTY` = T2.10 tmux run | `R3` = T2.R rev3 tmux probes | `LR` = live run 2026-10-21, brewmod-reminders on 2.1.306 (Team seat `~/.claude-work`, control `~/.claude-e`, floor bisect on exact npm builds; evidence `.claude/reports/20261021-live-reminders/`: `r10-*`, `floor-*`, `tui-*`) | `F1` = Team-org spike on 2.1.300 (`.claude/tasks/20261014_201227_brewcode-mods_task/artifacts/F1/F1-findings.md`, raw logs beside it; `claude plugin validate` note, debug lines) | `PE` / `PH` = 2.1.300 live probes of `/plan-effort` and `/placeholders` (`.claude/reports/20261015-151408_mod-commands/probe-plan-effort.md`, `probe-placeholders.md`: `Q<n>` verdict rows, evidence dirs, PNGs) | `IPH` = 2.1.300 live proof of the shipped `brewmod-placeholders` (band key sequence, mod tools, confirm dialog on Opus 5.5; `.claude/reports/20261015-151408_mod-commands/impl-placeholders/`: `report.md`, PNG + `.ansi` 01-17) | `MF` = 2.1.300 live proof of the deleted-root fix and the 1-2 token toggle (`.claude/reports/20261015-175741_docs-verify/mods-fix/`: captures `NN-*.txt` + `.ansi.txt` 02-29, `live-debug.log`) | `SB` / `S2` / `S3` / `S4` = scope-preview live runs, CC 2.1.301, in the reports archive `/Users/maximus/Archives/claude-brewcode-reports/20261015-193500_scope-preview/{s1,s2,s3,s4}/` (captures `NN-*.txt` + `.ansi.txt`, `live/` logs): `SB` = `s1/` (band body, sent text, budgets), `S2` = `s2/` (caret focus, plan-mode variant), `S3` = `s3/` (`/placeholders` commands, P1 hand-off `08a-08c`, `live-debug.log`), `S4` = `s4/` (headless hand-off `live/p1.stream.jsonl`, scope dialog `b02-b05`, `h05`) | `C41` / `C43` = commits `41c20910` (plan-effort) / `4372322f` (placeholders). Every row has a source.

## Symbol Index

One row = one fact pack relies on. `fragment` must occur in live types after whitespace collapse; `mods-ref-check.mjs` enforces it (rc 0 clean, 1 drift, 2 error).

<!-- mods-symbols:begin -->
| kind | symbol | fragment |
|---|---|---|
| event | turn.step | `'turn.step': TurnStepInput;` |
| event | turn.start | `'turn.start': TurnStartInput;` |
| event | turn.complete | `'turn.complete': TurnCompleteInput;` |
| event | prompt.edit | `'prompt.edit': PromptEditInput;` |
| event | prompt.change | `'prompt.change': PromptChangeInput;` |
| event | prompt.autocomplete | `'prompt.autocomplete': PromptAutocompleteInput;` |
| event | prompt.submit | `'prompt.submit': PromptSubmitInput;` |
| event | prompt.attachment | `'prompt.attachment': PromptAttachmentInput;` |
| event | ui.render | `'ui.render': RenderInput;` |
| event | tool.call | `'tool.call': ToolCallInput;` |
| event | tool.check | `'tool.check': ToolCheckInput;` |
| event | command.run | `'command.run': CommandRunInput;` |
| event | session.start | `'session.start': SessionStartInput;` |
| event | session.end | `'session.end': SessionEndInput;` |
| event | agent.offer | `'agent.offer': AgentOfferInput;` |
| event | settings.read | `'settings.read': SettingsReadInput;` |
| event | session.load | `'session.load': SessionLoadInput;` |
| event | session.state | `'session.state': SessionState;` |
| event | ui.key | `'ui.key': UiKeyInput;` |
| event | tool.run | `'tool.run': ToolCallInput;` |
| event | classic.UserPromptSubmit | `hook_event_name: 'UserPromptSubmit';` |
| event | classic.PostToolBatch | `hook_event_name: 'PostToolBatch';` |
| event | classic.PostToolUse | `hook_event_name: 'PostToolUse';` |
| event | classic.SessionStart | `hook_event_name: 'SessionStart';` |
| event | classic.PreToolUse | `'classic.PreToolUse'` |
| event | classic.* wrappers | `[E in ClassicHookEvent as` |
| noun | $.plugin | `plugin: { /**` |
| noun | $.fs.read | `read: FsReadCall;` |
| noun | $.fs.list | `list: (path?: string) => Promise<FsEntry[]>;` |
| noun | $.fs.exists | `exists: (path: string) => Promise<boolean>;` |
| noun | $.fs.stat | `stat: (path: string, options?: FsStatOptions) => Promise<FsStat>;` |
| noun | $.process.run | `run: (argv: readonly string[], init?: ProcessRunInit) => Promise<ProcessRunResult>;` |
| noun | $.process.spawn | `spawn: (request: ProcessSpawnRequest)` |
| noun | $.ui.status | `status: (text: string` |
| noun | $.ui.toast | `toast: (text: string \| undefined, options?: ToastOptions) => void;` |
| noun | $.ui.log | `log: (text: string, options?: UiLogOptions) => void;` |
| noun | $.ui.notify | `notify: (text: string, options?: NotifyOptions) => Promise<UiNotifyResult>;` |
| noun | $.ui.copy | `copy: (args: UiCopyArgs) => Promise<UiCopyResult>;` |
| noun | $.ui.view | `view: (view: SiteView) => Promise<UiViewResult>;` |
| noun | $.ui.selection | `selection: () => Promise<UiSelection \| undefined>;` |
| noun | $.ui.invalidate | `invalidate: (event: InvalidatableEventName, loop?: {` |
| noun | $.ui.open | `open: (pane: PaneOpenArgs) => Promise<UiOpenResult>;` |
| noun | $.ui.resolve | `resolve: <E extends ResolveInput>` |
| noun | $.state.get | `ref: StateRef<P, K>) => Promise<StateRead<StateValue<P, K>>>;` |
| noun | $.state.set | `options?: StateSetOptions) => Promise<StateSetResult>;` |
| noun | $.store.set | `set: StoreSetCall;` |
| noun | $.env.get | `get: (name: string) => Promise<string` |
| noun | $.env.set | `set: (name: string, value: string \| undefined) => Promise<EnvSetResult>;` |
| noun | $.command.register | `register: (command: CommandSpec)` |
| noun | $.command.run | `run: EventCalls['command']['run'];` |
| noun | $.config.list | `list: () => Promise<ConfigRow[]>;` |
| noun | $.config.set | `set: EventCalls['config']['set'];` |
| noun | $.tool.register | `register: (tool: ToolSpec)` |
| noun | $.tool.call | `call: EventCalls['tool']['call'];` |
| noun | $.session.cwd | `cwd: () => Promise<string>;` |
| noun | $.session.root | `root: () => Promise<string>;` |
| noun | $.session.append | `append: (args: SessionAppendArgs) => Promise<SessionAppendResult>;` |
| noun | $.session.version | `version: () => Promise<SessionVersion>;` |
| noun | $.clock.every | `every: TimerCall;` |
| noun | $.clock.after | `after: TimerCall;` |
| noun | $.model.complete | `complete(request: ModelCompleteRequest \| ModelPrefixRequest, options?: ModelCompleteOptions): Promise<ModelCompleteResult>;` |
| noun | $.model.fork | `fork: (request: ModelForkRequest, options?: ModelCompleteOptions) => Promise<ModelForkResult>;` |
| noun | $.agent.register | `register: (spec: AgentSpec) => Promise<{` |
| noun | $.agent.spawn | `spawn: EventCalls['agent']['spawn'];` |
| noun | $.prompt.submit | `submit: EventCalls['prompt']['submit'];` |
| noun | $.prompt.fill | `fill: (input: PromptFillArgs) => Promise<PromptFilled>;` |
| noun | $.settings.read | `read: SettingsReadOverloads;` |
| noun | $.classic (testing) | `classic: EngineClassic;` |
| noun | $.ui.mount (testing) | `mount: <P extends RenderSurface` |
| type | Register | `export type Register = (on: On, options: PluginOptions) => unknown;` |
| type | PluginOptions | `export type PluginOptions = Readonly<Record<string, string` |
| type | On | `export type On = {` |
| type | Next | `export type Next<N extends EventName = EventName` |
| type | StreamHook | `export type StreamHook<N extends StreamingEventName>` |
| type | StreamingEventName | `export type StreamingEventName = 'turn.step'` |
| type | CatchHandler | `export type CatchHandler<F>` |
| type | HookBudget | `export type HookBudget = {` |
| type | Frozen | `export type Frozen<T>` |
| type | TIERS | `const TIERS: readonly ["prepend", "user", "append", "builtin", "core"];` |
| type | TargetTier | `export type TargetTier = Exclude<Tier, 'prepend'>;` |
| type | HookFailure.kind | `readonly kind: 'throw' \| 'timeout';` |
| field | tool.check.approver | `approver?: ToolCheckApprover;` |
| field | ToolCheckResult.plugin | `plugin?: string; /** * The most permissive verdict` |
| type | ToolSpec.isDeferred | `isDeferred?: ToolDeferral;` |
| type | SettingsReadArgs | `export type SettingsReadArgs = {` |
| type | SettingsLayer | `type SettingsLayer = {` |
| type | EngineState | `type EngineState = { /** * The permission mode, as settings spell it` |
| type | SessionEndReason | `export type SessionEndReason = ClassicHookInputs['SessionEnd']['reason'] \| 'unload';` |
| type | ToolCallResult | `export type ToolCallResult<Name extends string = string> = {` |
| type | TurnStepResult | `export type TurnStepResult = {` |
| type | PromptDecoration | `export type PromptDecoration = {` |
| type | PromptEditResult | `export type PromptEditResult = PromptBox & {` |
| type | PromptAutocompleteSuggestion | `export type PromptAutocompleteSuggestion = {` |
| type | PromptOrigin | `export type PromptOrigin = {` |
| type | ClassicResult | `export type ClassicResult = {` |
| type | CommandSpec | `export type CommandSpec = {` |
| type | BoxHoverProps | `export type BoxHoverProps = {` |
| type | PluginState | `export interface PluginState {` |
| type | StateFamily | `export type StateFamily<T> = {` |
| type | PermissionMode (setMode only) | `type PermissionMode = 'default'` |
| type | mock (testing) | `export const mock: Mock;` |
| type | test (testing) | `export const test: (name: string, ...rest: TestRest) => void;` |
| type | tier (testing) | `export const tier: (tier: PluginTier) => void;` |
| type | TestOptions (testing) | `export type TestOptions = {` |
| type | atom | `export const atom: AtomFunction` |
| type | read | `export const read: ReadFunction` |
| type | update | `export const update: UpdateFunction` |
| type | Shaped | `export type Shaped<T> = {` |
| type | EngineToolCall (testing) | `export type EngineToolCall = {` |
| field | turn.step.effort | `effort?: 'low'` |
| field | turn.step.agentId | `agentId?: string; };` |
| field | turn.step.messageCount | `messageCount: number;` |
| field | TurnStepResult.stopReason | `stopReason: TurnStopReason;` |
| field | classic.permission_mode | `permission_mode?: string;` |
| field | classic.agent_id | `agent_id?: string;` |
| field | classic.effort | `effort?: { /**` |
| field | ClassicResult.additionalContext | `additionalContext?: string[];` |
| field | prompt.edit.inputText | `inputText: string;` |
| field | PromptEditResult.decorations | `decorations?: PromptDecoration[];` |
| field | PromptDecoration.bold | `bold?: boolean;` |
| field | PromptDecoration.virtualText | `virtualText?: string;` |
| field | PromptFillArgs.cursor | `decorations?: PromptDecoration[]; /** * Where the caret stands after the write, counted as PromptFilled` |
| field | prompt.autocomplete.token | `token: string;` |
| field | prompt.submit.origin | `origin: PromptOrigin;` |
| field | prompt.submit.context | `context?: readonly string[];` |
| field | PromptOrigin.asUser | `asUser?: true;` |
| field | prompt.submit.command | `command?: PromptSubmitCommand;` |
| field | prompt.submit.isMeta | `isMeta?: true;` |
| field | command.run.presentation | `presentation: CommandPresentation;` |
| field | session.start.isInteractive | `isInteractive: boolean;` |
| field | attachment plan_mode | `plan_mode: PlanModeDetail;` |
| field | attachment plan_mode_reentry | `plan_mode_reentry: PlanModeReentryDetail;` |
| field | attachment plan_mode_exit | `plan_mode_exit: PlanModeExitDetail;` |
| field | tool EnterPlanMode input | `EnterPlanMode: {}` |
| field | tool ExitPlanMode result | `planWasEdited?: boolean` |
| field | tool.check.isReadOnly | `isReadOnly?: true;` |
| field | Button.hotkey | `hotkey?: string;` |
| field | Box.hover | `hover?: BoxHoverProps;` |
| field | BoxHoverProps.display | `display?: 'flex';` |
| field | AbovePrompt.hasSurvey | `hasSurvey: boolean;` |
| field | AbovePrompt.bodyColumns | `bodyColumns: number;` |
| field | HookBudget.ms | `readonly ms: 10_000 \| 40_000;` |
| field | HookBudget.catchMs | `readonly catchMs: 1_000 \| 15_000;` |
| option | userConfig string options picker | `Readonly<Record<string, string \| number \| boolean \| readonly string[]>>;` |
| option | test options | `options?: PluginOptions;` |
| option | process.run timeoutMs | `timeoutMs?: number;` |
| option | fs.stat resolve | `options?: FsStatOptions` |
<!-- mods-symbols:end -->

## Event Catalog

Hook shape `($, e, next)`; `e` frozen to every depth (`T:4992`); rewrite = copy passed to `next` (`T:6717`). Failing hook (throw, overrun, wrong shape) is skipped, chain goes on; after `await next(e)` its last `next` result stands (`T:4064-4065`; `W`: debug `skipped; its last next() run's result stands`); `.catch(($, e, next) => ...)` answers in its place (`R:78-79`, `T:1208`). A module that fails to load leaves the session running, `claude -p` rc 0 (`X`). Catalog = events this pack uses; full list (`session.stop`, `tool.judge`, `ui.focus`, ...) = types `Events` (D340).

| Event | Input (key fields) | Result / rewrite | src |
|---|---|---|---|
| `turn.step` (streaming) | `turnId, index, model, effort?, messageCount, agentId?` (absent on main) | `async function*`, `return yield* next({ ...e, effort })`; only `model`/`effort` rewritable, rest pinned; `model` by alias (`haiku`) or full id, an alias failed every request before 2.1.309 (live 2.1.309: `haiku` -> `claude-haiku-5-5`); `effort` = `'low'`..`'max'`, number, or absent (model without effort); result `TurnStepResult` (`answer, toolUses, stopReason, usage`) | T:4597, 14366-14430 (D309); CL; SX |
| `turn.start` / `turn.complete` | `agentId?` on both | observe; `turn.complete` may return `{ text }` shown beneath answer | T:4588, 4609 |
| `prompt.edit` | `origin{kind:'composer'}, key?, text, cursor, start, end, inputText` | `{ text, cursor, decorations? }` (`PromptEditResult`); `{ text: e.text, cursor: e.cursor }` without `next` consumes key | T:4264, 8854-8928 |
| `prompt.change` | `text, cursor, origin{kind}`: `history` (recall, step back out), `clear` (submit, Esc Esc, stash), `undo`, `plugin{name}` (a `$.prompt.fill`), `engine` (Tab-accept, dictation, prefill), `app` | observe only (`PromptChangeResult` = `{ text }`: cannot decorate). Refresh own state; paint via `$.prompt.fill({ text, mode: 'replace', decorations })` when `e.cursor === e.text.length` (patterns #4). Floor 2.1.300 (Manifest) | T:4275, 8520-8601, 8943-8998; R3; W |
| `prompt.autocomplete` | `text, cursor, token` (non-whitespace run ending at cursor), `start` | `{ suggestions: { text, label?, description? }[] }`; rows join beneath engine's, unhighlighted; matcher `{ token: /^re/ }` | T:4287, 8432-8496 |
| `prompt.submit` | `text, command?, isMeta?, attachments?, context?, turnId?, wait, origin` | `next({ ...e, text })`, `context` = hidden blocks after prompt (limits: Budgets), `{ drop: reason }`; `text` rewrite NOT applied when `command` is set or `isMeta` starts turn; runs on Team orgs (`context` and `text` both reach the model) | T:4228, 9478-9528; R:168; F1 |
| `prompt.attachment` | `type, text, origin, detail?`; types with `detail`: `plan_mode` (`reminder: 'full'/'sparse', planFilePath, hasPlan`), `plan_mode_reentry`, `plan_mode_exit` | `{ text: string \| null }`; answer cached per attachment for process | T:4332, 8343-8359, 7759-7808 |
| `ui.render` | `component, surface, requestId, props, viewport?`; matcher `{ component: 'AbovePrompt' }`, `{ component: 'Pane', requestId }` | tree, `next(e)`, or `next({ ...e, props })`; 2.1.307+ (npm bisect: 2.1.306 refused the whole tree; 2.1.307-2.1.309 per hook; no CL entry): a tree that does not validate fails its hook like a wrong shape (skipped alone, `.catch` asked, its `next(e)` result or the next handler stands, other plugins' parts drawn); the final tree is checked whole, else the engine draws its own | T:4108, 9812; R:134-166; D309 |
| `tool.call` | `tool` + that tool's input fields, `tool_use_id`; matcher `{ tool: 'Bash' }` | `{ deny }`, `{ result, context? }`; a `$.tool.register` tool answered here (`{ result, text }`) raises no permission prompt in `default` (PH 4b); its input fields sit on `e` (`e.name`), not `e.input`; a throwing hook falls to the MCP path and prompts; `isError: true` (set by core, needs `result`) is read after `await next(e)`, which blocks while permission dialog is open | T:4082, 13536-13624; R:79 |
| `tool.check` | `tool, input, tool_use_id?, agentId?` (subagent only), `ceiling?` (org's `ask`), `approver?` (2.1.307+, pinned: `host` = a host's permission callback, `person` = dialog or pane card, absent = nobody can be asked), `isReadOnly?: true` (engine's, pinned; absent = cannot say, read as a write; the tool's word, an MCP tool's unproven) | `{ decision: 'allow'\|'ask'\|'deny', reason?, rule?, hook?, setting?, plugin? }`; only `{ decision: 'deny', reason }` refuses here, `{ deny }` refuses nothing; every hook `ask` is a person's (2.1.307+; `decider` gone, a written one is dropped): dialog, host callback or a `PermissionRequest` hook answers, no classifier allow settles it, its block still refuses, nobody to ask = deny; `plugin` = engine-stamped asker (a hook's write dropped); `$.tool.check` args = `tool, input` only | T:4096, 13655-13800; R:79-81; D309; SX |
| `command.run` | `command, args, origin, presentation{isFullscreen, columns}`; matcher `{ command: 'x' }` | `{ text?, context?, exitCode?, ref? }`; `next({ ...e, args })` rewrites args; `{ context }` starts NO turn (hidden note rides the next typed prompt); `$.prompt.submit` called synchronously inside is refused, defer it (patterns #11); runs on Team orgs | T:4378, 1828-1903; PH Q1, Q2; PE Q6 |
| `session.start` | `cwd, surface, isInteractive` (NO permission mode) | `{ cwd }` echoed; awaited before first prompt; place for `$.command.register`/`$.tool.register` | T:4473, 12274-12291; R:183 |
| `session.end` | `reason` (`clear`, `resume`, `logout`, `prompt_input_exit`, `other` incl. CC restarting itself as on `/tui`, `unload` = this plugin alone turned off or uninstalled while the session goes on; last two 2.1.333), `sessionId`, `resume` | `{ sessionId }` echoed, own value changes nothing; `clear` = a `/clear`: conversation ends, process goes on under a new id, NO `session.start`; the whole chain (hooks, their `$` waits, core) shares ONE wall-clock bound, 1.5 s by default: read `next.budget`, at it `next.signal` aborts (a `$` in flight too), only a process a command let go of outlives it, so save state early and fast; 2.1.306 types | T:11588-11610, 4560, 4977; D306; D340; CL; OD Limits |
| `agent.offer` | `agent` (type name, matcher key), `description`, `source`, `provider` | `{ isOffered: false }` hides the type from the model (listing + dispatch); a plugin's own `$.agent.spawn` is no offer (`agent.spawn` governs it) | T:206-240, 4216; D306 |
| `settings.read` | `source?`, `layers` (`{ source: 'plugin'\|'user'\|'project'\|'local'\|'flag'\|'policy', settings }[]`, lowest precedence first) | settings object; answer must be a function of `layers` + `next`'s; raised by a plugin's `$.settings.read` AND by the engine for its own merge (`next.origin` = engine): a changed answer takes effect like a changed settings file; keys that decide which plugins load apply from the load after | T:7359, 12395-12500; D306 |
| `session.load` | swap about to happen: `/resume`, `/clear`, `/branch`, `/btw`, `/rewind`, a plan or a `$.session.load`; `e` pinned | `{ skip: reason }` before `next` vetoes; `next(e)` -> `{ id }` once bound; a failing guard is skipped and the swap runs: `.catch(($, e, next) => next.called ? next(e) : { skip: 'no' })`; 2.1.333 | D340; CL |
| `session.state` | `status`: `busy`, `waiting` (`waitingFor`), `idle` | observe, `next(e)` echoes `{ status }`; only on a change, a burst folds to the latest; `*`/`session.*` hooks hear it too; 2.1.333 | D340; CL |
| `ui.key` | terminal key at the prompt, in a `Pane` or the band, before the screen handles it; matcher `{ component, key }` | `next(e)` passes, `next({ ...e, action })` swaps the action, `{}` takes it; all `ui.key` hooks of one press share 50 ms, `$` included, then the key goes on (OD); never under the engine's own dialog/menu, Ctrl+C/D/Z, a bound chord, a paste; 2.1.333 (unbound chords 2.1.337) | D340; CL; OD |
| `tool.run` | the call as allowed (after `tool.call`, PreToolUse, `tool.check`), all pinned | `next(e)` runs the tool, once; `{ result, context?, content?, isEnd? }` answers in its place (`content`/`isEnd` 2.1.333); `{ deny }` = the call's error; an own answer after `next(e)` drops the tool's side text (a skill's text, allowed tools); a failing guard is skipped and the tool runs: `.catch(($, e, next) => next.called ? next(e) : { deny: 'no' })` | D340; CL |
| `classic.<Event>` | classic hook's whole stdin: base fields below + event fields | `ClassicResult` subset per event (`ClassicResultFields`); NOT run for a user-installed mod on Team/Enterprise orgs: bundle a command hook ("Org-Managed Installs") | T:1265-1428; F1 |

Classic base fields (`BaseHookInput`, T:853-880): `session_id, transcript_path, cwd, prompt_id?, permission_mode?: string, agent_id?, agent_type?, effort?: { level }`. `agent_id` present ONLY inside subagent (absent on main, also in `--agent` sessions). `permission_mode` typed `string`; union with `'plan'` (`PermissionMode`) exists only for the `setMode` permission update (T:7689, 7734).

| Classic event | Extra input | Result fields | Note |
|---|---|---|---|
| `classic.UserPromptSubmit` | `prompt, source?` (`user/sdk/system/loop_wakeup/schedule_wakeup/poll_event`; `source` absent in `-p`: never filter on it); a prompt typed mid-turn fires it once, at QUEUE time (TTY: 14 s before its turn ran) | `additionalContext?: string[]`, `sessionTitle`, `suppressOriginalPrompt`, `block` | T:15591-15598, 1397; S |
| `classic.PostToolBatch` | `tool_calls[]` | `additionalContext` | once per batch, before next model request; carries `permission_mode` (T:8041; P) |
| `classic.PostToolUse` | per-tool | `additionalContext, updatedToolOutput` | T:8068 |
| `classic.SessionStart` | `source, model?, ...` | `additionalContext, initialUserMessage, watchPaths, reloadSkills` | `permission_mode` key present, value always undefined; mode first appears at `classic.UserPromptSubmit` (T11 Q4; X) |
| `classic.PreToolUse` | `ToolCallEnvelope` only | `PreToolUseResult` (`allow/ask/deny`) | no `permission_mode` (T:1282, 13496) |

Chain order (T:1280): `[managed settings hooks, ...hooks modules, the other settings hooks as core]`; `r.additionalContext` is `string[]`, one entry per hook (blocks joined by `\n\n---\n\n` are ONE entry); settings-hook entries precede plugin-hook entries; keys of `r` = `["additionalContext"]` only (`S`; recipes: `mods-patterns.md` #1). Under organization-managed Claude Code the module's `classic.*`, `prompt.attachment` and more are bypassed: table below.

## Org-Managed Installs (Team/Enterprise)

On a Team/Enterprise login, or a machine with managed settings or a `managed-mcp.json`, the built-in `cc-plugin-sec-default` is seated at tier `prepend` (managed `prependPlugins` replaces that tier: the guard runs only where it lists `sec-default@builtin`; OD; GH) and, on its listed events, calls `next.to(e, <lower tier>)`: every `user` hook (a mod a person installs) is skipped, `beneath runs`. Tiers outermost first: `prepend` (admin-listed), `user` (everything a person installs), `append`, `builtin`, `core`; `next.to` never skips a tier with more authority, so no user hook skips the org's; `next.to(e, 'user')` only from a prepend hook, skipping its peers (`TargetTier`, D340). Debug: `cc-plugin-sec-default@builtin seated outermost: the organization is team`, `... loaded (native, environment 1, tier prepend)`, `<plugins>: <event> bypassed by cc-plugin-sec-default (tier user); beneath runs`; control (Max): `not seated: no managed settings and not a Team or Enterprise organization (max)`. No setting or manifest field changes a user plugin's tier; only an org's own mod runs the bypassed events: managed `enabledPlugins` = `true` AND managed settings name the plugin's marketplace as an absolute local directory AND the marketplace lists the plugin by a relative path (loaded in place); a plugin copied into the cache (any GitHub/git/URL/npm marketplace, so every shipped `brewmod-*`) counts as a user's even when force-enabled, unless (2.1.325+) managed settings declare its marketplace, enable it and list it in `prependPlugins`/`appendPlugins` (the org's then; `pluginDigests` ignored; CL; OD admin): `allowManagedModsOnly` refuses it, `allowManagedHooksOnly` keeps its module from loading while its force-enabled command hooks still run (OD admin) (T:13427-13445, 6717-6770, 13101; F1 §1). Re-proven on Team 2.1.309: `seated outermost`, `classic.UserPromptSubmit` and `prompt.attachment` `bypassed by cc-plugin-sec-default (tier user)` (SX).

| Event of a user-installed mod | Team org | src |
|---|---|---|
| `classic.*` (UserPromptSubmit, Stop, SessionStart/End, PreToolUse, PostToolUse, PostToolBatch, MessageDisplay) | BYPASSED | F1 §2 (0 fires vs 1 on control); SX |
| `session.append`, doors `attachment` and `hook-context` | BYPASSED (`plan_mode*` rows with them); GH also lists doors `compaction`, `tool-message` (a Skill body) and an org plugin's notes (not exercised) | F1 §2; GH |
| `session.append`, doors `prompt`, `response`, `tool-result` | runs | F1 §2 |
| `prompt.section`, `prompt.context`, `prompt.compose`, `prompt.attachment`, `attribution.text` | BYPASSED | F1 §2 |
| `skill.prompt`, `session.compact` | bypassed per `validate` note (<= 2.1.303) and GH, not exercised live | V; F1; GH |
| `tool.check` tighten-only | a user mod's verdict that loosens what a `deny` rule, an `ask` rule, a classic hook, a setting's check or the org's ceiling holds is reverted; a mod can only tighten (option `allowModsToOverrideDenyRules` lifts the deny part); any blocking `PreToolUse` hook also beats a mod's approval | OD admin; GH (not exercised live) |
| `tool.register` | a `user`-tier caller is refused by name while managed settings hold `allowedMcpServers` (set at all, empty included), or when `mcp__<plugin>__<tool>` reads as a tool of an org-delivered server: the `mod tool` row below may not run | GH (not exercised live) |
| `prompt.submit` (`context`, `text`), `turn.start/step/complete`, `tool.call/check`, `session.start/measure/end`, `command.run`, `$.config.set` (own row: `{ value }`, reload, next `command.run` shows it) | runs; `turn.step` `effort` rewrite reaches the request; proven live on Team 2.1.306 (brewmod-reminders, 2026-10-21): a deferred `$.prompt.submit` hand-off from `command.run` (`/remind ...` -> model turn) and `$.tool.register` tools answered in `tool.call` without `next`, no permission prompt in `default` (add preview, AskUserQuestion, confirmed save); `$.session.append` own call (door `note`) on a Team seat: UNVERIFIED | F1 §2, §4; PE Q6; LR r10-saved |
| `prompt.edit`, `prompt.autocomplete`, `ui.render` (`AbovePrompt`, `PromptHint`) | runs (tmux: band, typeahead, `/placeholders list`); AbovePrompt band also proven live on Team 2.1.306 (brewmod-reminders, 2026-10-21) | F1 §2; LR r10-band |
| classic COMMAND hook in `hooks/hooks.json` beside `"modules"` | runs, never bypassed; `validate --strict` accepts the mix (reports only the module); Team 2.1.306: a bundled `UserPromptSubmit` hook's `additionalContext` reached the model (reply to `hi` named the due reminders, debug `remind.mjs finished with status 0`) | F1 §1, §5; C41; C43; LR r10-ask, t1.debug |

`validate` printed it through 2.1.303: "hooks on prompt.section, prompt.context, prompt.compose, prompt.attachment, skill.prompt, attribution.text, session.compact, classic.* do not run in a plugin a person installs where an organization manages Claude Code" (V; F1). 2.1.304-2.1.309 print no such note (exact npm builds, same module; SX): nothing in `validate` flags a bypassed hook, the bypass holds. Recipes: `mods-patterns.md` #1 (bundled command hook), #2 (state file read by `turn.step`).

| Command-hook fact (shipped `inject.mjs`, `mode.mjs`) | src |
|---|---|
| stdin = classic payload (`session_id`, `permission_mode`, `prompt`, `cwd`, `agent_id` inside subagents); stdout `{}` or `{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"..."}}` -> transcript attachment `hook_additional_context` (same shape as a settings hook) | F1 §3; C43 |
| env: `CLAUDE_PLUGIN_ROOT` (== `$.plugin.root`, versioned cache dir), `CLAUDE_PLUGIN_OPTION_<KEY>`, `CLAUDE_PROJECT_DIR`; `CLAUDE_PLUGIN_DATA` set for the hook but `$.env.get('CLAUDE_PLUGIN_DATA')` is `undefined` in the module: rendezvous = `<$.plugin.root>/.state/` | F1 §4; C41; C43 |
| plain Node `.mjs`, no TypeScript, no UI (`$.ui.toast` only from a module hook); fail open: any error -> `{}`, rc 0 | C41; C43 |

## Mod Or Classic Hook

Pick per behaviour; one plugin may ship both (`mods-patterns.md` #1). Classic hook details: `hooks-types-config.md` (locations), `hooks-io-contract.md`. `SR` = settings reference `https://code.claude.com/docs/en/settings-reference` (`allowManagedHooksOnly`, `disableAllHooks`; read 2026-10-23).

| Need | Use | Limit / why | src |
|---|---|---|---|
| draw (band, pane, toast, status, prompt decorations, typeahead), slash command answered in-process, mod tool, `turn.step` model/effort rewrite, in-process `tool.call`/`tool.check` gate, `$.state` | mod (hooks module) | runs on Team orgs (table above); floor 2.1.287 + highest event, rollout flag (Manifest); band only on terminal + desktop | above; Manifest; OD |
| hidden context that depends on `permission_mode`, a block that must hold against the Team guard | plugin `hooks/hooks.json` COMMAND hook (in a mod: beside `"modules"`) | not bypassed by the Team guard (a module `classic.*` hook is); NOT proof against `allowManagedHooksOnly` (unless the plugin is force-enabled in managed `enabledPlugins`) or `disableAllHooks`; on Team/Enterprise only the command hook sees `permission_mode` (module `classic.*` carries it elsewhere); plain hidden context needs no command hook (module `prompt.submit` `context`, patterns #2); plain Node, no UI | F1 §5; SX; patterns #1, #2; SR |
| one machine or one repo, nothing to ship; org policy | settings hook (`~/.claude/settings.json`, `.claude/settings[.local].json`, managed) | chain `[managed settings hooks, ...hooks modules, other settings hooks as core]`: a managed block ends it above every module; non-managed settings and plugin `hooks/hooks.json` PreToolUse hooks run after the last mod's `next` (a mod answering `tool.call` without `next` skips them) | T:1280; OD events; `hooks-types-config.md` |
| only while one skill or subagent runs | skill / agent frontmatter `hooks:` | `once` only in a skill; agent-frontmatter hooks ignored in PLUGIN agents | `hooks-types-config.md` skill / subagent frontmatter rows |
| org restricts hooks | admin force-enables the plugin in managed `enabledPlugins` (else nothing a person installs runs) | managed `allowManagedHooksOnly`: user/project/local hooks, other plugins' hooks AND mods, agent-frontmatter hooks blocked; force-enabled plugins' hooks run (their mod only if the org's, see above); guard option `allowManagedModsOnly`: a person's hooks module refused at load, settings hooks still run; `strictPluginOnlyCustomization: ["hooks"]`: user/project/local settings hooks and skill/agent/command frontmatter hooks stop, managed hooks and plugin hooks (incl. mods) keep running; `disableAllHooks`: outside managed settings it stops user/project/local/plugin hooks but managed hooks, SDK hooks and plugins force-enabled in managed `enabledPlugins` keep running; in managed settings it stops every configured hook (SDK in-process hooks stay); built-in mods run in both cases | T:2780; SR; OD; GH |

## Nouns on `$`

Every call async except `$.ui.status/toast/log/notice/invalidate/resolve` (sync, T:2382-2513, 2396); each hookable by name (`'fs.read'`, `'process.run'`, ...), test kit stubs them that way (`mods-testing.md`). `$.env.get/set` and `$.state` refs take literals only (Hard Rules, `mods-lifecycle.md`).

| Noun | Surface verified | Limits / notes | src |
|---|---|---|---|
| `$.plugin` | `{ name, root }`, `root` absolute; shipped file lives under `$.plugin.root` | not on test's `$` | T:2355-2366, 3317-3319; X |
| `$.fs` | `read(path, {as})` text or `{ base64 }`; `write(path, text)`; `list(path?)` -> `{name,kind,size,mtimeMs,isLink}[]`; `exists`; `stat(path, {resolve:true})` -> `{kind,size,mtimeMs,isLink,realPath?}`; `ancestors` | read rejects when missing or over 4 MiB; paths cwd-relative or absolute; NO `delete`, no `mkdir` (write creates dirs) | T:3312-3436, 5156, 5084 |
| `$.process` | `run(argv, {cwd,env,stdin,timeoutMs})` -> `{exitCode, stdout, stderr}`; `spawn(...)` stream | no shell; CLI only; 30 s default, 10 min max; output cut at 4,194,304 bytes | T:3587-3651 |
| `$.env` | `get(name)`, `set(name, value\|undefined)` -> `{}` or `{ deny?: string }` (`EnvSetResult`, 2.1.306) | name MUST be string literal (validate refuses variable); `CLAUDE_PROJECT_DIR` is `undefined` in mod: use `$.session.root()`; in a session whose settings come from an organization the engine HOLDS a write a non-built-in plugin stands behind that a person's own settings file could not set: resolves `{ deny }` (check it), while a hook's own `{ deny }` REJECTS the caller | T:3692-3726, 4851-4863; S; X; D306 |
| `$.state` | `get(ref)`, `set(ref, v, {ifVersion})`; refs `{ plugin, key } as const`, literals; contract in `types/index.d.ts` (`interface PluginState`) | survives hot reload, so new code meets old values: `atom(ref, initial, { shape: 'calls-1' })` on a key declared `Shaped<T>` reads a value stored under another tag (or none) as `initial`; change the tag when the value's fields change; `set` refused while a `ui.render` hook draws; only owner writes; use `atom/read/update` from `'claude-code'`; `set(..., { lasts: 'transcript' })` follows resume, fork, rewind, compaction (2.1.333); engine's read-only values under `{ plugin: 'engine', key }`: `mode`, `rules`, `servers`, `plugins`, `focus` (`EngineState`, 2.1.333; Budgets row permission mode) | T:3473-3516, 7989 (D309), 710-750, 12536-12550; R:143, 154; D309 (examples `pane.tsx`) |
| `$.store` | `get/set/delete/keys`, JSON only; `get(key, { isVersioned: true })` -> `{ value, version }`, `set`/`delete` with `{ ifVersion }` = compare-and-set -> `{ isSet, version }` (2.1.333) | across sessions, shared on machine, 4 MiB total | T:3440-3471; D340; CL |
| `$.session` | `cwd()`, `root()`, `model()`, `version()` -> `{ version, base?, builtAt? }`, `messages()`, `id()`, `surface()`, `identity()`, `usage()`, `append({ message: { type, content }, agentId? })`, `compact`, `send` | `root()` = launch dir, not git root; follows `/cd` and worktree moves; `append` REALLY appends: `type: 'user'` = user-role row the person does not see as typed (model reads it, stored `isMeta`) or `'system'` = notice (model never reads it), text blocks only, to main or a running subagent (`agentId`), origin `{ kind: 'plugin', name }`, door `note`, resolves `{ message }` as stored, `{ deny }` when a plugin above refused it, REJECTS any other row/block, an `agentId` naming no running loop, or a run no plugin may shape; hook side = event `session.append` (doors `prompt command response tool-result tool-message delivery attachment hook-context note compaction notice queue`; Team: `attachment`/`hook-context` bypassed, own-call door `note` on a Team seat UNVERIFIED) | T:2794-2993, 2955-2962, 11071-11110, 12367; R:171-181; S; D306 |
| `$.ui` | `status(text\|undefined)` (one per plugin, 2000 chars), `toast`, `log(text,{to:'debug'})`, `notice`, `open({id,title,...})`, `close`, `invalidate`, `resolve(e)`, `view`, `selection`, `copy`, `notify`, `blit` | `resolve` only inside `ui.render`; band = terminal and desktop only; `invalidate('ui.render')` redraws from another hook (a `$.state` write while drawing is refused); `toast` and `command.run` `text` show under the plugin's name: never repeat it; `toast(text, {timeoutMs})` = one-shot dim footer line, default 4000 ms, no transcript row; `{ place: 'bar', key?, priority?: 'low'\|'medium' }` (2.1.333) = one line on the notification bar, no plugin name, same `key` replaces, `undefined` text removes; `invalidate(event, { agentId }?)` (`loop` only with `tool.offer`); `status` = persistent yellow `⚠ <plugin>: ...` row until cleared (PE Q5) ; `notify(text,{title})` -> `{ isSent: true, channel }` or `{ isSent: false, reason: disabled\|no-channel\|no-surface\|refused }` (no surface under `-p`/SDK/desktop); `copy({ text, surface })` -> `{ isCopied }` (`e.surface` from a press hook; `false` + `no-clipboard`/`no-surface`); `selection()` -> mouse selection or `undefined` (fullscreen only); `view({ agentId })` = show an agent transcript, only while answering the person's own input; `open({ columns })` = requested dock width, capped at 45% of terminal columns, at least 24 (CL 2.1.305; 2.1.309 types only reword the doc) | T:2369-2643, 2396, 2468, 2501-2639, 1866, 2479, 7648-7656; R3; PE Q5; R:198; D306; D309 |
| `$.command` | `register(spec)` in `session.start`; `run(...)`; `list()` | built-in's name refused; `name` = letters, digits, `_`, `-`, up to 64 (no colon); re-registered after every module reload (`session.start` re-fires): idempotent; second unmatched registration fails load (web docs, research 01 row 9) | T:3142-3182, 1922-1931; PE Q2 |
| `$.tool` | `register(spec)` -> `mcp__<plugin>__<name>`; `call(...)`; `check(...)`; `list()` | serve with `on('tool.call', { tool: 'mcp__...' })`; register in `session.start` (visible ~0.4-3 s later); `isDeferred` left out = behind ToolSearch like an MCP tool (model sees the name, loads the schema when it asks); `isDeferred: false` puts the schema in the prompt's tool list from turn one (costs its tokens in every session; shipped mods leave it out and name the trigger in the description's first sentence); a `tool.describe` hook's `isDeferred` is read first; recipe patterns #11 | T:3089-3141, 13996-14020, 4340-4366; R:255-262; PH 4b; D306 |
| `$.clock` | `now`, `sleep(ms,{signal})`, `after(ms, fn)`, `every(ms, fn)` -> `{ cancel }` | timers run until `cancel()` or module reload (reload cancels them); a hook refusing a period ends an `every`; `sleep` counts in hook budget (pass `next.signal`) | T:3515-3556, 13452-13461 |
| `$.settings` | `read()` merged object incl. `enabledPlugins`; `read({ source })` one source (`user`, `project`, `local`, `flag`, `policy`); `read({ key })` that key's value (`undefined` when none; `unknown`, 2.1.306) | the RESULT is a frozen snapshot, but `read` is NOT read-only for hooks: `settings.read` is a hookable event over `layers`, and a hook's answer is what every reader of the merged settings sees (see catalog) | T:3652-3697, 12395-12500, 7359; D306 |
| `$.prompt` | `read()` -> `{ text, cursor }`; `fill({ text, mode?, decorations?, cursor? })` -> `{ isFilled, refusal?, text, cursor }` | `read` one-shot, not subscribed (research 01 row 8), `{ text: '', cursor: 0 }` with no box (-p, SDK, remote); `fill` caret: past the text for `insert`, at the END for `replace`/`append`, unless `cursor` (2.1.309: offset into the whole draft after the write, clamped, non-integer refused; a `prompt.fill` hook sees and may rewrite it); `decorations` last until the next edit's `prompt.edit` answer; tests stub `on('prompt.read')`; `submit({ text, asUser? })`: starts a turn in the person's place (patterns #11) | T:3021-3035, 4889; D309 (T:8936-9046, 9387-9401, R:254); R3; PH Q1; SX |
| `$.config` | `list()` -> rows `{ key, label, kind, value, options?, provider, isLocked }` the `/config` menu draws; `set({ key, value })` -> `{ value }` or `{ deny }`; own userConfig row key = `<plugin>.<field>` (provider `<plugin>@inline` or `<plugin>@<marketplace>`); recipe patterns #11 | in `-p` NO plugin rows and `set` of an own key THROWS (`no /config row with key`); rows 49 interactive vs 37-39 in `-p`; a set of an unknown key rejects; runs on a Team seat | T:3183-3208, 2028, 2113; PE Q1, Q2, Q6 |
| `$.model` | `complete({ model, prompt, system?, maxTokens?, effort?, timeoutMs?, tools?, schema?, thinking?, from? }, { signal }?)` (`prompt` = text, blocks or `ApiMessage[]`; `from` continues a cached prefix, `model` optional with it, 2.1.339; `schema`/`thinking` 2.1.333), `stream` (same args, piecewise, 2.1.333), `fork({ prompt, effort? })` (`effort` 2.1.318), `classify(text, labels)` | `complete`/`fork` always resolve `{ isAnswered: true, text, usage }` or `{ isAnswered: false, reason: 'api-error'\|'empty-reply'\|'aborted' }` (`fork` adds `nothing-to-fork` before the first request and after `/clear`); only a request the engine refuses to send rejects; `maxTokens` default 1024, up to 64,000 (OD); the `$` wait is free of hook budget; counted in `/cost` and `--max-budget-usd` (2.1.325); a usage limit returns the API error at once (2.1.327); `classify` -> label or `undefined`, REJECTS on failure | T:2644-2713, 6356-6420; R:198; OD; D306; D340; CL |
| `$.agent` | `register(spec)` -> `{ agent, dispose }` named `<plugin>:<name>` (`dispose` 2.1.333, also on `$.command.register`/`$.tool.register`); `spawn({ prompt, subagentType?, model?, ... })` -> `{ agentId }` or `{ deny }`; `list()` | `register`: from the next turn, re-registered replaced, unloaded removed, rejects until the session binds; `agent.offer` `{ isOffered: false }` hides it from the model only (runner-only type spawned by the mod's own tool); a plugin's `spawn` answers to `agent.spawn` hooks; `status` = `pending running waiting idle completed failed killed` | T:3252-3308, 251-262, 7158, 4216; D306 |
| `$.http`, `$.audio`, `$.mcp`, `$.telemetry`, `$.turn` | unused by both brewcode mods | | T:2714-3308 |

## Work That Outlives A Dispatch

A hook's own time is bounded (`Budgets And Limits`); these calls keep working after it returns (`R:198`, types doc comments; 2.1.306 `D306`).

| Need | Call | Rule | src |
|---|---|---|---|
| timer | `$.clock.after(ms, fn)`, `$.clock.every(ms, fn)` -> `{ cancel }` | `fn` may call `$`; runs until `cancel()` or module reload | T:3515-3556 |
| wake a quiet session | `$.prompt.submit({ text, asUser?, wait?, consent? })` | queued, own turn once the session is idle; resolves when that turn STARTS; `wait: false` enters the running main turn at its next step instead, `consent` (person's own act, once) makes it their turn (both 2.1.333); refused inside `command.run` (defer: patterns #11; types now say a `consent` call there resolves as queued: not re-probed) | T:3021-3035; R:198; D340; CL |
| one-off model call | `$.model.complete` / `fork` / `classify` | no history (`fork` = the main transcript's cached prefix, no tools); result arms in the `$.model` row; aborted when the dispatch is abandoned | T:2644-2713 |
| UI side effect | `$.ui.notify`, `copy`, `view`, `selection` | results in the `$.ui` row; none start a turn | T:2501-2639 |
| child process | `$.process.spawn({ argv, cwd, env, input })` | async iterable of `{ stream, text }` then `{ code, signal }`; the child lives while the loop runs: leaving it, `next.signal` or module unload kills it, a hook's return does not (`void (async () => { for await (...) })()` in `session.start` keeps one for the session) | T:3600-3650 |
| worker lost mid-session | hook runs again in a fresh copy, timers and locals gone | a `$.prompt.submit`, `$.command.run` or `$.agent.spawn` with the same input made while the hook was still running resolves to the first call's result, not made twice; one made after the hook returned is made again | R:198 |

## Manifest And Config Shapes

`plugin.json` (`V`, `X`):

```json
{ "name": "x", "version": "0.1.0", "description": "...", "author": { "name": "..." },
  "types": "./types/index.d.ts", "userConfig": { "key": { "type": "string", "title": "T", "description": "D", "options": ["a","b"], "default": "a" } } }
```

| Rule | Evidence |
|---|---|
| `author` missing -> warning; `--strict` turns it into rc 1 | V (X rerun 2.1.300; S.4 on 2.1.296) |
| unknown top-level key (`minClaudeVersion`) -> warning "Claude Code ignores it"; NO min-version field: guard behaviour with `$.session.version()` | V; P |
| hook name the build lacks -> `validate` rc 1 `"<event>" is not an event`; `claude -p` rc 0, stderr `hooks module did not load`; whole module off, NO gating (literal name): a newer event sets the mod's minimum build. Floors (exact npm builds, `validate --strict` + `-p --plugin-dir`): mods on from 2.1.287; `prompt.autocomplete` 2.1.292 (2.1.287-2.1.291 refuse); `prompt.change` 2.1.300 (2.1.299 refuses); mod floor = highest of its events. Old validators list only the FIRST error. `plugin test` kit lacks a default `session.append` before 2.1.293 (`no implementation for session.append`, test-only) | W; probe L17 |
| second unmatched `on(event, hook)` of one event (`session.start`, `classic.UserPromptSubmit`) -> validate rc 1 `registered twice without a matcher`; one owner per event, or a literal matcher on the extra (`{ cwd: /^/ }` validates) | W; V |
| `hooks/hooks.json` (Hard Rules): bare string -> `modules: Invalid input: expected array, received string`; second entry -> "names one hooks module per plugin; a second entry is refused". Module suffix `.ts .tsx .jsx .js .mjs .cjs .mts .cts`, ES module, `import` declarations only | V (X); S.4 on 2.1.296; R:14 |
| relative imports: extensionless, `.js`, `.ts` suffixes all validate and load; only extensionless/`.js` tsc-clean under header tsconfig (`.ts` needs `allowImportingTsExtensions`); missing file -> validate rc 1 | S; X |
| `userConfig.<k>.type` in `string number boolean directory file`; NO `enum` (-> `expected one of ...`); `title` + `description` required; `options` (string list; only for `type:string`, not `multiple`/`sensitive`) = picker in `/config`; `default` must be one of `options`; accepted extras: `min max multiple sensitive required`; unknown key -> `Unrecognized key` error | V (X); R:74; T:7855-7860 |
| `register(on, options)` gets values with defaults filled; a stored value outside `options`, or none, counts as unset and `default` applies (code-side fallback for a picker option is dead: the `turbo` -> `xhigh` plan-effort test passes without it); `/config` change (or `$.config.set`) persists to `pluginConfigs["<plugin>@inline" or "<plugin>@<marketplace>"].options` of the active profile's settings, reloads the module (locals reset, `session.start` re-fires, transcript row `options changed - reloaded`, not suppressible), survives restart; classic hook commands get `CLAUDE_PLUGIN_OPTION_<KEY>` from the NEXT prompt, only for stored values (defaults not exported: the hook falls back to the manifest default itself); old closures keep the old value | T:7860; PE Q2 |
| `types/index.d.ts` contract: top-level `export type`/`interface` and `declare module 'claude-code' { interface PluginState { '<plugin>': {...} } }`; top-level `export {}` refused ("a contract exports types and nothing else") | V (X); S |
| `.claude-plugin/types/` written by engine on hot-reloaded loads (own `.gitignore`); `claude -p --plugin-dir` writes nothing into mod folder | R:50, 112; X. Per `dependencies` plugin the engine also lays that plugin's contract at `.claude-plugin/types/<plugin>/index.d.ts` (a plugin adding a noun in `engine.create` ships one self-contained `.d.ts`, `declare module 'claude-code' { interface EngineInterface { <noun>: ... } }`, named in its `plugin.json` `types`; dependents list it under `dependencies`, never copy the file; `validate` checks it), so the noun is typed on the dependent's `$` (R:66; D306). Interactive hot-reloaded load also writes mod-root `tsconfig.json` (`extends` the types one), NOT ignored: gitignore it too (T11 Q6) |

Floors for a module importing a `$`-taking helper (`update($, atom)` from `claude-code`), exact npm builds, `-p --plugin-dir`, brewmod-reminders (LR):

| Build | Result | src |
|---|---|---|
| 2.1.260, 2.1.270 | module not loaded: `rollout flag (tengu_plugin_hooks_modules) is off` (GrowthBook disk cache); `/remind` unknown; no `validate` run kept | LR floor-2.1.260/270 |
| 2.1.280 | `-p`: `hooks module did not load`, `$ is passed to "update", imported from "claude-code"` (no `validate` file kept: "`validate` refuses" NOT confirmed) | LR floor-2.1.280 |
| 2.1.281-2.1.283, 2.1.285 (2.1.284 not run) | `validate --strict` passes; module loads in `-p` only with `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS=1`, else `hooks module not loaded: hooks modules are not turned on for installed plugins` (2.1.281 with the env var loaded; only 2.1.281 was run with it) | LR floor-2.1.281..285 |
| 2.1.286-2.1.290, 2.1.296-2.1.301 | loads by default in `-p` (rollout flag `tengu_plugin_hooks_modules` can still be served off: `installed plugins' hooks modules not loaded: rollout flag ... is off` in the 2.1.286 TUI run, f1.debug:64; 2.1.289 first run only `held 137ms ... flag payload landed`, floor-2.1.289.debug:150) | LR floor-2.1.286..301 |
| TUI band (`ui.render` `AbovePrompt`) | text capture with the band on 2.1.290 and 2.1.301; 2.1.286-2.1.289 only debug `module loaded` (no capture kept), 2.1.296 capture empty: stable TUI floor 2.1.290 | LR tui-2.1.290/301 |

Caveat: a mod floor also takes the highest event (rows above) and the engine rollout flag; re-bisect after changing imports.

## Budgets And Limits

| Fact | Value | src |
|---|---|---|
| hook budget (own time; `next`/`$` waits free) | 40,000 ms per dispatch, every hook incl. `prompt.edit` (`HookBudget.ms`; 10,000 in a JIT build); `.catch` handler 15,000 ms (`catchMs`; 1,000 JIT); mods run without JIT from 2.1.339 (CL); live on 2.1.340 `-p`, macOS: `next.budget.ms` 40000 in a hook, 15000 in its `.catch`. `$` calls hold a hook (in all, then fail it): `tool.list`/`ui.render` 30 s; `plugin.register` 10 s (`$.ui.ask` aside); `tool.call`/`tool.check`/`tool.judge`/`tool.run`/`classic.PreToolUse` 20 min (paused while `next`, `$.ui.ask`, `$.tool.call`, `$.agent.call`/`spawn`, `$.mcp.call` run); no cap for a `tool.call`/`tool.run` hook on its own plugin's tool. CONFLICT: official Limits (OD) say 10 s, 50 ms for a `prompt.edit` hook, `.catch` 1 s; 2.1.306-2.1.340 types carry no `prompt.edit` carve-out. Types and live win, but a per-keystroke hook must still assume 50 ms: zero I/O, own budget below | T:5268-5287; OD; D306; D309; D340; CL; SX340 |
| module nesting | at most 2,000 scopes (functions, blocks, loops) open inside one another per module file: `validate` rc 1 and `-p` `hooks module did not load: <file>, compiled line N ...: code nested too deep to scan: more than 2000 scopes`; 2.1.309 names the file (a bare stack overflow before) | OD; CL; SX |
| `session.end` exception | the hook budget does not apply: one shared 1.5 s wall-clock bound for the whole chain, `$` waits included (row `session.end` above) | T:11588-11591, 4560; OD |
| streaming hook budget | counts only own code: per piece, summed over a `turn.step` response | T:5268 |
| `additionalContext` entries from mod | 12,000 and 60,000 chars arrive intact, no 10,000-char cap on mod output; settings-command output cap: not checked | S |
| `prompt.submit.context` entry | 100,000 chars each, 200,000 together, then head + path | T:9517-9518 |
| `$.ui.status/toast/log` text | first 2000 chars drawn on terminal | T:2513; R:155 |
| hook `ui.render` tree | first 100,000 chars of its texts drawn, cut text ends with a note; names held to 10,000 (`language`/`path`/`key`/`module`/`value`), 2,048 (`Link`), 131,072 (`Svg` source); rewritten prop over 100,000 chars or nested past 32 deep: engine's own drawn | R:155 |
| `Client` surface-module tree | 20,000 nodes, 32 deep, 100,000 characters serialized, else instance unmounts | T:1442-1443, 1471 |
| AbovePrompt band | fullscreen: bottom slot capped at half the rows; default TUI: `maxRows` = terminal height, NOT less the prompt box and footer (~8 rows measured: 45 rows -> 37 fit, 38 clip at the TOP into scrollback); the engine scrolls (`↓ n more`) only trees taller than `maxRows`, so in the default view rows above the top are LOST, never scrolled to; no band on VS Code/mobile | T:10781-10841 (maxRows 10800-10812; viewport 10945-10951); S; R3; TTY; MF 13, 19; S2 |
| AbovePrompt budget | from `e.props.maxRows`: fullscreen (`e.viewport?.isFullscreen === true`) `min(30, maxRows)`, else `max(6, min(30, maxRows - 12))` | T:10781-10841 (maxRows 10800-10812; viewport 10945-10951); S; R3; TTY; MF 13, 19; S2 |
| AbovePrompt wrapping | count WRAPPED rows: pre-wrap each line at `bodyColumns - 2` and draw every row `wrap="truncate-end"` (the engine never adds a row), cut with `... +K lines` | T:10781-10841 (maxRows 10800-10812; viewport 10945-10951); S; R3; TTY; MF 13, 19; S2 |
| AbovePrompt typeahead reserve | an open typeahead menu reserves rows under the box that `maxRows` does not subtract (50-row pane: 26 blank rows for one `++rr` row): while the mod's own typeahead has rows cap the band at `max(3, floor(maxRows/2) - 6)` (80x24: 6, 120x40: 14; head stays visible), known synchronously in `prompt.edit` (`prompt.autocomplete` lands too late); an Esc that closes the menu fires no event | T:10781-10841 (maxRows 10800-10812; viewport 10945-10951); S; R3; TTY; MF 13, 19; S2 |
| Box `hover` | declarative style only, no callback; reveals only in fullscreen TUI (mouse tracking); hidden Box MUST be un-keyed inside visible keyed Box (or share a `scope` with the trigger: T:895-898, 939-944), and that keyed Box must sit in the same hook's answer (a tree is judged as its hook answered it), else the tree fails: 2.1.307+ skips that hook alone (2.1.306: engine refused the whole band) | T:889-957; S; X; R:163-166 (D309) |
| permission mode | 2.1.333+: read-only engine value `$.state.get({ plugin: 'engine', key: 'mode' } as const)` -> `{ value, version }`, value as settings spell it (2.1.340 `-p --permission-mode plan`/`default`, Max seat: exact; `validate` lists `state reads: engine.mode`); changes heard by `on('state.set', { plugin: 'engine', key: 'mode' }, ...)` [unproven: change hook, TUI Shift+Tab and Team seat not run]; still NO field on `turn.step`/`prompt.submit`/`AbovePrompt`. Below 2.1.333, and until Team is proven: command-hook state file (`mods-patterns.md` #2) | D340; CL; SX340; F1 §4 |
| effort indicator | no API overrides it; footer (`● high · /effort`) and spinner show SESSION level, never the per-request override; `$.ui.status` only channel; `classic.*` `effort.level` stays session level | P; T:10599-10640; T11 Q7 |
| rejected `ExitPlanMode` | `await next(e)` blocks while dialog is open; reject = `isError: true` (`text` = rejection message), never `deny`; approve = no `isError`, no `deny`; `deny === undefined && isError !== true` separates them | T11 Q3 |
| `turn.step` rewrite reaches API request `output_config.effort` | YES (main loop; subagent step stays at session level). Only session JSONL `api-request` rows record it: neither `--debug-file` nor `classic.PostToolBatch` `effort.level` shows it | T11 Q2; X |
| module `let` | persists across turns of one session; RESETS on hot reload (`session.start` fires again) and on `--resume`; `$.state`/`$.store` survive | T11 Q5; X |
| Shift+Tab | fires NO hooked event (no `tool.call`; engine `mode` `state.set` 2.1.333+ unproven); mode first seen at next `classic.PostToolBatch` (mid-turn) or `classic.UserPromptSubmit` (between turns); a visit between two checkpoints is invisible. FRAGILE text signal, never primary: `ui.render` `PromptHint` re-runs per cycle, `e.props.hint` carries `manual mode on` / `accept edits on` / `plan mode on` / `auto mode on` (terminal + desktop only, text-parsed, intermediate renders lack the label, `SessionMode.modes` is `[]`, none in `-p`); 2.1.300 re-probe: `e.props.hint` at a press carries the label of the mode being LEFT (entering plan shows `accept edits on`, `plan mode on` arrives one press later): never a mode signal | T11 Q7; P; X (tmux, TA.R M5); T:10739-10781; PE Q5 |
| band `Button` | `hotkey` (one digit or lowercase letter) presses while the plugin's site holds focus (ctrl+x, Tab, a click, `open({ focus })`; never from the composer) EXCEPT a bare digit typed alone into an EMPTY composer, which answers a band Button (OD: after a pause; only a Button wholly inside the band's scroll window, `maxRows` remark: a digit that is also the first character of a real prompt can fire one, so choose letters or accept it); two Buttons on one hotkey: the later wins; VS Code ignores `hotkey`/`action`; `action` binds an EXISTING engine action name (the person's chord), no custom chord; engine's `[-]` at the band's right is its collapse mark, not a mod button; key hint in label or dim row is mandatory; proven sequence ctrl+x, Tab (within 3 s), Enter, Esc: `mods-patterns.md` #12 (real users could not trigger the chord: prefer caret focus + slash command, #12 lesson) | T:1086-1135, 9848-9859; PH 8a-8c; IPH |

## Tool Names For Plan Mode

`EnterPlanMode` input `{}`, result `{ message }`; `ExitPlanMode` input `{ allowedPrompts? }` (deprecated), result `{ plan: string | null, isAgent, filePath?, hasTaskTool?, planWasEdited?, awaitingLeaderApproval?, requestId? }` (T:17235, 17242, 21579-21601). `tool.call` hook runs before permission dialog; Shift+Tab never reaches it. Both are absent in plain `-p`, present in TTY and with `--permission-prompt-tool stdio` (T11 Q3; X).
