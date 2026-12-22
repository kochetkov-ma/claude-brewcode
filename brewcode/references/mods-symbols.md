# Mods Symbol Index

> verified_on: 2.1.354 | input of `scripts/mods-ref-check.mjs`, not for reading: what a symbol does is in `mods-api.md`, its exact shape in the live types file.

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
| field | AbovePromptList.rows | `rows: readonly AbovePromptRow[];` |
| field | AbovePrompt.bodyColumns | `bodyColumns: number;` |
| field | HookBudget.ms | `readonly ms: 10_000 \| 40_000;` |
| field | HookBudget.catchMs | `readonly catchMs: 1_000 \| 15_000;` |
| option | userConfig string options picker | `Readonly<Record<string, string \| number \| boolean \| readonly string[]>>;` |
| option | test options | `options?: PluginOptions;` |
| option | process.run timeoutMs | `timeoutMs?: number;` |
| option | fs.stat resolve | `options?: FsStatOptions` |
