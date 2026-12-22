import { test, expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, Register } from 'claude-code'
import { register } from '../hooks/register'

type Seen = { efforts: unknown[]; toasts: string[]; kv: Record<string, unknown>; sets: unknown[]; plugins: unknown[] }
// What the engine answers for the permission mode; undefined = a build before 2.1.333, deny = a refused read
type Mode = string | undefined | { deny: string }

const OWN = { plugin: 'brewmod-plan-effort@inline', tier: 'user' } as const
const row = (value: string) => ({ key: 'brewmod-plan-effort.planEffort', label: 'Plan effort', kind: 'choice', value, options: ['medium', 'high', 'xhigh', 'max'], provider: OWN, isLocked: false }) as never
const TOAST = 'plan mode · effort raised to xhigh'
const TOAST_NEXT = 'plan mode · effort xhigh from your next message'

const result = (e: { turnId: string; index: number }) =>
  ({ turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: null, usage: null }) as never

// bottoms: the engine's mode is read per call and its version grows with each change; own $.state is an in-memory map; ui.toast and turn.step record
const bottoms = (on: On, mode: () => Mode, onToast?: (text: string) => void): Seen => {
  const seen: Seen = { efforts: [], toasts: [], kv: {}, sets: [], plugins: [] }
  const engine = { value: undefined as string | undefined, version: 0 }
  on('state.get', (_$, e) => {
    if ((e.plugin as string) !== 'engine') return { value: { value: seen.kv[e.key], version: 1 } } as never
    if ((e.key as string) === 'plugins') return { value: { value: seen.plugins, version: 1 } } as never
    const now = mode()
    if (typeof now === 'object') return now as never
    if (now !== engine.value) Object.assign(engine, { value: now, version: engine.version + 1 })
    return { value: { ...engine } } as never
  })
  on('state.set', (_$, e) => {
    seen.kv[e.key] = e.value
    return { value: { isSet: true, version: 1 } } as never
  })
  on('ui.toast', (_$, e) => {
    ;(onToast ?? ((text: string) => seen.toasts.push(text)))(e.text)
    return { value: undefined } as never
  })
  on('turn.step', async function* (_$, e) {
    seen.efforts.push(e.effort)
    return result(e)
  })
  return seen
}

const step = async ($: Engine, effort: unknown, extra: Record<string, unknown> = {}) => {
  const input = { turnId: 't1', index: 0, model: 'm', effort, messageCount: 1, ...extra } as never
  for await (const _chunk of $.turn.step(input)) {
    // drain
  }
}

for (const m of ['default', 'acceptEdits', 'auto', 'bypassPermissions']) {
  test(`GIVEN mode ${m} WHEN a main step at high runs THEN the engine gets high`, async ($, on) => {
    const seen = bottoms(on, () => m)
    await step($, 'high')
    expect(seen.efforts, `${m} step stays at high`).toEqual(['high'])
  })
}

test('GIVEN plan mode WHEN steps run at each level THEN all below xhigh are raised to xhigh', async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  for (const effort of ['low', 'medium', 'high', 'xhigh', 'max']) await step($, effort)
  expect(seen.efforts, 'low, medium and high raised, xhigh and max unchanged').toEqual(['xhigh', 'xhigh', 'xhigh', 'xhigh', 'max'])
})

test('GIVEN plan mode WHEN a numeric or absent effort steps THEN it is untouched', async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  await step($, 3)
  await step($, undefined)
  expect(seen.efforts, 'numeric and absent effort untouched').toEqual([3, undefined])
})

test('GIVEN plan mode WHEN a subagent step runs THEN its effort is untouched, no toast shows and nothing is recorded', async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  await step($, 'high', { agentId: 'a1' })
  expect({ efforts: seen.efforts, toasts: seen.toasts, kv: seen.kv }, 'subagent steps leave effort, hint and state alone').toEqual({ efforts: ['high'], toasts: [], kv: {} })
})

for (const [planEffort, expected] of [['max', 'max'], ['high', 'high']] as const) {
  test(`GIVEN planEffort ${planEffort} WHEN a plan step at medium runs THEN the engine gets ${expected}`, { options: { planEffort } }, async ($, on) => {
    const seen = bottoms(on, () => 'plan')
    await step($, 'medium')
    expect(seen.efforts, `planEffort ${planEffort} yields ${expected}`).toEqual([expected])
  })
}

test('GIVEN planEffort turbo outside the manifest options WHEN a plan step at medium runs THEN the engine supplies the default xhigh', { options: { planEffort: 'turbo' } }, async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  await step($, 'medium')
  expect(seen.efforts, 'engine reads an unknown option as the manifest default').toEqual(['xhigh'])
})

test('GIVEN a plan step with chunks WHEN it streams THEN chunks and result pass unchanged and the bottom runs once', async ($, on) => {
  let calls = 0
  const chunks = [{ kind: 'text', index: 0, text: 'a' }, { kind: 'text', index: 0, text: 'b' }]
  on('state.get', (_$, e) => ({ value: (e.plugin as string) === 'engine' ? { value: 'plan', version: 1 } : { value: undefined, version: 0 } }) as never)
  on('state.set', () => ({ value: { isSet: true, version: 1 } }) as never)
  on('ui.toast', () => ({ value: undefined }) as never)
  on('turn.step', async function* (_$, e) {
    calls += 1
    for (const c of chunks) yield c as never
    return result(e)
  })
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'm', effort: 'high', messageCount: 1 } as never)
  const first = await stream.next()
  const second = await stream.next()
  const last = await stream.next()
  expect({ chunks: [first.value, second.value], done: [first.done, second.done, last.done], final: last.value }, 'chunks in order, then the unchanged result').toEqual({
    chunks,
    done: [false, false, true],
    final: { turnId: 't1', index: 0, answer: '', toolUses: [], stopReason: null, usage: null },
  })
  expect(calls, 'bottom called once').toBe(1)
})

test('GIVEN a plan visit WHEN several main steps run THEN one toast fires on the first raised step', async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  await step($, 'high')
  await step($, 'high')
  await step($, 'medium')
  expect(seen.toasts, 'one toast per visit').toEqual([TOAST])
})

test('GIVEN a toast already shown in state WHEN the module is reloaded and a plan step runs THEN no second toast', async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  seen.kv.toastedAt = '1'
  await step($, 'high')
  expect(seen.toasts, 'reload-safe: the visit that toasted lives in $.state').toEqual([])
})

test('GIVEN planEffort max WHEN a plan step runs THEN the toast names max', { options: { planEffort: 'max' } }, async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  await step($, 'high')
  expect(seen.toasts, 'toast carries the configured target').toEqual(['plan mode · effort raised to max'])
})

test('GIVEN a main plan step already at xhigh WHEN it runs THEN no toast and the effort is kept', async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  await step($, 'xhigh')
  expect({ toasts: seen.toasts, efforts: seen.efforts }, 'not raised, no hint').toEqual({ toasts: [], efforts: ['xhigh'] })
})

test('GIVEN a toasted plan visit WHEN numeric, absent and xhigh main steps run mid-visit THEN a later raised step does not toast again', async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  await step($, 'high')
  await step($, 3)
  await step($, undefined)
  await step($, 'xhigh')
  await step($, 'high')
  expect({ toasts: seen.toasts, toastedAt: seen.kv.toastedAt }, 'one toast, still the same visit').toEqual({ toasts: [TOAST], toastedAt: '1' })
})

test('GIVEN a throwing ui.toast handler WHEN a plan step at high runs THEN the engine still gets xhigh', async ($, on) => {
  const seen = bottoms(on, () => 'plan', () => {
    throw new Error('toast failed')
  })
  await step($, 'high')
  expect(seen.efforts, 'a failing toast does not cost the raise').toEqual(['xhigh'])
})

test('GIVEN main steps at high then medium WHEN they run THEN the last main effort is kept in state', async ($, on) => {
  const seen = bottoms(on, () => 'default')
  await step($, 'high')
  await step($, 'medium')
  expect(seen.kv.session, 'session effort tracked as the original, not the raised one').toBe('medium')
})

// ---- /plan-effort command

const call = (args: string) =>
  ({ command: 'plan-effort', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }) as never

const USAGE = '/plan-effort <level>   set the plan-mode effort\n/plan-effort           show this status'

// config bottoms: rows answers config.list, setTo answers config.set (recording the call)
const configBottoms = (on: On, seen: Seen, rows: () => unknown[], setTo: () => { value?: string; deny?: string }) => {
  on('config.list', () => ({ value: rows() }) as never)
  on('config.set', (_$, e) => {
    seen.sets.push({ key: e.key, value: e.value })
    return setTo() as never
  })
}

for (const args of ['', 'status']) {
  test(`GIVEN args '${args}' in plan mode with session high WHEN the command runs THEN the status block comes back`, async ($, on) => {
    const seen = bottoms(on, () => 'plan')
    seen.kv.session = 'high'
    configBottoms(on, seen, () => [row('xhigh')], () => ({ value: 'xhigh' }))
    const out = await $.command.run(call(args))
    expect(out.text, 'status and usage').toBe(
      ['status', 'plan effort  xhigh  (medium | high | xhigh | max)', 'session      high   -> raised to xhigh in plan mode', 'mode now     plan', USAGE].join('\n'),
    )
  })
}

test('GIVEN help in plan mode with session high WHEN the command runs THEN the head says what the mod does and the status rows follow', async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  seen.kv.session = 'high'
  configBottoms(on, seen, () => [row('xhigh')], () => ({ value: 'xhigh' }))
  const out = await $.command.run(call('help'))
  expect(out.text, 'help head, status and usage').toBe(
    ['help · in plan mode, a message below the plan effort is sent at it, and newer models keep it to the end of that turn; with the plan sidebar, the turn that /plan <request> starts; never lowered; subagents and the session effort setting are left alone', 'plan effort  xhigh  (medium | high | xhigh | max)', 'session      high   -> raised to xhigh in plan mode', 'mode now     plan', USAGE].join('\n'),
  )
})

test('GIVEN session max and a build that holds no mode WHEN status runs THEN not raised and the needed build is named', async ($, on) => {
  const seen = bottoms(on, () => undefined)
  seen.kv.session = 'max'
  configBottoms(on, seen, () => [row('xhigh')], () => ({ value: 'xhigh' }))
  const out = await $.command.run(call(''))
  expect(out.text, 'not raised, unknown mode').toBe(
    ['status', 'plan effort  xhigh  (medium | high | xhigh | max)', 'session      max    not raised, session already >= plan effort', 'mode now     unknown (needs Claude Code 2.1.333+)', USAGE].join('\n'),
  )
})

test('GIVEN no session effort seen yet WHEN status runs THEN the session line says n/a', async ($, on) => {
  const seen = bottoms(on, () => 'default')
  configBottoms(on, seen, () => [row('high')], () => ({ value: 'high' }))
  const out = await $.command.run(call('status'))
  expect(out.text, 'n/a session, plan effort from the row').toBe(
    ['status', 'plan effort  high   (medium | high | xhigh | max)', 'session      n/a until the next request', 'mode now     default', USAGE].join('\n'),
  )
})

for (const args of ['max', 'set max', 'MAX']) {
  test(`GIVEN args '${args}' WHEN the command runs THEN config.set gets the own row and the reply shows old -> new`, async ($, on) => {
    const seen = bottoms(on, () => 'default')
    configBottoms(on, seen, () => [row('xhigh')], () => ({ value: 'max' }))
    const out = await $.command.run(call(args))
    expect({ sets: seen.sets, exitCode: out.exitCode, text: out.text }, 'one set on the own key, then old -> new with the new status').toEqual({
      sets: [{ key: 'brewmod-plan-effort.planEffort', value: 'max' }],
      exitCode: undefined,
      text: ['plan effort: xhigh -> max', 'plan effort  max    (medium | high | xhigh | max)', 'session      n/a until the next request', 'mode now     default', USAGE].join('\n'),
    })
  })
}

test('GIVEN a deny from config.set WHEN a level is set THEN the deny text and the usage come back', async ($, on) => {
  const seen = bottoms(on, () => 'default')
  configBottoms(on, seen, () => [row('xhigh')], () => ({ deny: 'takes one of: medium, high, xhigh, max' }))
  const out = await $.command.run(call('high'))
  expect({ text: out.text, exitCode: out.exitCode }, 'deny verbatim + usage').toEqual({ text: `takes one of: medium, high, xhigh, max\n${USAGE}`, exitCode: 1 })
})

test('GIVEN an unknown argument WHEN the command runs THEN unknown, status and usage come back and nothing is set', async ($, on) => {
  const seen = bottoms(on, () => 'default')
  configBottoms(on, seen, () => [row('xhigh')], () => ({ value: 'xhigh' }))
  const out = await $.command.run(call('turbo'))
  expect({ sets: seen.sets, exitCode: out.exitCode, text: out.text }, 'rejected before any set').toEqual({
    sets: [],
    exitCode: 1,
    text: ["unknown 'turbo'", 'plan effort  xhigh  (medium | high | xhigh | max)', 'session      n/a until the next request', 'mode now     default', USAGE].join('\n'),
  })
})

test('GIVEN no /config row for the mod (headless) WHEN a level is set THEN a clear /config message comes back and nothing is set', async ($, on) => {
  const seen = bottoms(on, () => 'default')
  configBottoms(on, seen, () => [], () => ({ value: 'max' }))
  const out = await $.command.run(call('max'))
  expect({ sets: seen.sets, exitCode: out.exitCode, text: out.text }, 'no row, no set, /config hint').toEqual({
    sets: [],
    exitCode: 1,
    text: [
      'plan effort: cannot set it here (no /config row, e.g. under -p) · set: /config in an interactive session, or settings.json pluginConfigs',
      'plan effort  xhigh  (medium | high | xhigh | max)',
      'session      n/a until the next request',
      'mode now     default',
      USAGE,
    ].join('\n'),
  })
})

test('GIVEN another plugin row also ending in .planEffort WHEN a level is set THEN only the own row is written', async ($, on) => {
  const seen = bottoms(on, () => 'default')
  const other = { ...(row('xhigh') as object), key: 'other.planEffort', provider: { plugin: 'other@market', tier: 'user' } } as never
  configBottoms(on, seen, () => [other, row('xhigh')], () => ({ value: 'high' }))
  await $.command.run(call('high'))
  expect(seen.sets, 'own key only').toEqual([{ key: 'brewmod-plan-effort.planEffort', value: 'high' }])
})

// ---- plan-mode row above the prompt

const ROW = 'plan mode · effort xhigh for this mode · change: /plan-effort <level>'
const ROW_NEXT = 'plan mode · effort xhigh from your next message · change: /plan-effort <level>'
const SURFACES = ['terminal', 'desktop'] as const
const bandProps = (hasSurvey = false) => ({ hasSurvey, isWorking: false, maxRows: 24, bodyColumns: 100, scroll: { bodyRows: 23, offset: 0 }, view: {} })
// Stands for a plugin or the engine beneath: one BELOW text per drawing
const beneath = (on: On) => on('ui.render', ($$, e) => $$.ui.resolve(e).Text({ children: 'BELOW' }))
type Surface = (typeof SURFACES)[number]
const bandTexts = async ($: Engine, surface: Surface = 'terminal', hasSurvey = false): Promise<string[]> => {
  const ui = await $.ui.mount({ plugin: 'brewmod-plan-effort', surface, component: 'AbovePrompt', props: bandProps(hasSurvey) } as never)
  const texts = (await ui.findAll({ type: 'Text' })).map((t: { text: string }) => t.text)
  await ui.unmount()
  return texts
}
for (const surface of SURFACES) {
  test(`GIVEN a plan step at high on ${surface} WHEN the band draws THEN the plan row sits above what is beneath`, async ($, on) => {
    bottoms(on, () => 'plan')
    beneath(on)
    await step($, 'high')
    expect(await bandTexts($, surface), 'row first, beneath kept').toEqual([ROW, 'BELOW'])
  })
}

test('GIVEN a plan step at high WHEN the band draws THEN the row is in the theme plan-mode colour', async ($, on) => {
  bottoms(on, () => 'plan')
  beneath(on)
  await step($, 'high')
  const ui = await $.ui.mount({ plugin: 'brewmod-plan-effort', surface: 'terminal', component: 'AbovePrompt', props: bandProps() } as never)
  const found = await ui.findAll({ type: 'Text', text: /^plan mode/ })
  await ui.unmount()
  expect(found.map((t: { props: { color?: unknown } }) => t.props.color), 'one plan-mode row').toEqual(['planMode'])
})

for (const [effort, planEffort, text] of [
  ['max', 'xhigh', 'plan mode · effort max, already >= xhigh'],
  ['xhigh', 'xhigh', 'plan mode · effort xhigh, already >= xhigh'],
  ['medium', 'max', 'plan mode · effort max for this mode · change: /plan-effort <level>'],
  [undefined, 'xhigh', 'plan mode · effort not raised: model takes no effort level'],
  [3, 'xhigh', 'plan mode · effort not raised: 3 is not an effort level'],
] as const) {
  test(`GIVEN a plan step at ${String(effort)} and planEffort ${planEffort} WHEN the band draws THEN the row says ${text}`, { options: { planEffort } }, async ($, on) => {
    bottoms(on, () => 'plan')
    beneath(on)
    await step($, effort)
    expect(await bandTexts($), 'truthful row variant').toEqual([text, 'BELOW'])
  })
}

for (const m of ['default', 'acceptEdits', 'auto', 'bypassPermissions']) {
  test(`GIVEN a ${m} step WHEN the band draws THEN no row, only what is beneath`, async ($, on) => {
    bottoms(on, () => m)
    beneath(on)
    await step($, 'high')
    expect(await bandTexts($), 'no plan row').toEqual(['BELOW'])
  })
}

// Records the maxRows each drawing beneath was given
const sizedBeneath = (on: On): number[] => {
  const got: number[] = []
  on('ui.render', ($$, e) => {
    got.push((e.props as { maxRows: number }).maxRows)
    return $$.ui.resolve(e).Text({ children: 'BELOW' })
  })
  return got
}

test('GIVEN a plan row, no row and a survey WHEN the band draws at 24 rows THEN beneath gets 24 each time and only the plan draw carries the row', async ($, on) => {
  let m = 'plan'
  bottoms(on, () => m)
  const got = sizedBeneath(on)
  const bands: string[][] = []
  await step($, 'high')
  bands.push(await bandTexts($))
  m = 'default'
  await step($, 'high')
  bands.push(await bandTexts($))
  m = 'plan'
  await step($, 'high')
  bands.push(await bandTexts($, 'terminal', true))

  expect({ maxRows: got, bands }, 'props go down untouched; the plan row shows once, a survey yields').toEqual({ maxRows: [24, 24, 24], bands: [[ROW, 'BELOW'], ['BELOW'], ['BELOW']] })
})

test('GIVEN no step yet WHEN the band draws THEN no row', async ($, on) => {
  bottoms(on, () => 'plan')
  beneath(on)
  expect(await bandTexts($), 'row waits for the first prompt').toEqual(['BELOW'])
})

test('GIVEN a subagent plan step only WHEN the band draws THEN no row', async ($, on) => {
  bottoms(on, () => 'plan')
  beneath(on)
  await step($, 'high', { agentId: 'a1' })
  expect(await bandTexts($), 'subagent steps say nothing about the main mode').toEqual(['BELOW'])
})

test('GIVEN a plan row WHEN a survey holds the band THEN the row yields', async ($, on) => {
  bottoms(on, () => 'plan')
  beneath(on)
  await step($, 'high')
  expect(await bandTexts($, 'terminal', true), 'survey only').toEqual(['BELOW'])
})

test('GIVEN a step with no effort WHEN status runs THEN the session line says the model takes no effort level', async ($, on) => {
  const seen = bottoms(on, () => 'plan')
  configBottoms(on, seen, () => [row('xhigh')], () => ({ value: 'xhigh' }))
  await step($, undefined)
  const out = await $.command.run(call(''))
  expect(out.text, 'none, not raised').toBe(
    ['status', 'plan effort  xhigh  (medium | high | xhigh | max)', 'session      none   not raised, model takes no effort level', 'mode now     plan', USAGE].join('\n'),
  )
})

test('GIVEN the mode flips plan, default, plan WHEN the band draws before any new message THEN row, raise and toast follow each flip at once', async ($, on) => {
  let mode = 'plan'
  const seen = bottoms(on, () => mode)
  beneath(on)
  const bands: string[][] = []
  await step($, 'high')
  bands.push(await bandTexts($))
  for (const next of ['default', 'plan']) {
    mode = next
    bands.push(await bandTexts($))
    await step($, 'high')
  }
  await step($, 'high')
  expect({ efforts: seen.efforts, bands, toasts: seen.toasts }, 'raised only in plan, row on/off/promise, one toast per visit').toEqual({
    efforts: ['xhigh', 'high', 'xhigh', 'xhigh'],
    bands: [[ROW, 'BELOW'], ['BELOW'], [ROW_NEXT, 'BELOW']],
    toasts: [TOAST, TOAST],
  })
})

test('GIVEN plan mode entered inside a turn WHEN tool steps and then a new message run THEN toast and row promise the raise until the message carries it', async ($, on) => {
  let mode = 'default'
  const seen = bottoms(on, () => mode)
  beneath(on)
  const bands: string[][] = []
  await step($, 'high')
  mode = 'plan'
  for (const index of [1, 2, 0, 1]) {
    await step($, 'high', { index })
    bands.push(await bandTexts($))
  }
  expect({ efforts: seen.efforts, bands, toasts: seen.toasts }, 'every plan step asks for xhigh, only the message step claims it').toEqual({
    efforts: ['high', 'xhigh', 'xhigh', 'xhigh', 'xhigh'],
    bands: [[ROW_NEXT, 'BELOW'], [ROW_NEXT, 'BELOW'], [ROW, 'BELOW'], [ROW, 'BELOW']],
    toasts: [TOAST_NEXT],
  })
})

for (const [label, answer] of [
  ['no value (a build before 2.1.333)', undefined],
  ['a refusal', { deny: 'no' }],
] as const) {
  test(`GIVEN the engine answers ${label} for the mode WHEN a main step at high runs THEN no raise, no toast and no row`, async ($, on) => {
    const seen = bottoms(on, () => answer)
    beneath(on)
    await step($, 'high')
    expect({ efforts: seen.efforts, toasts: seen.toasts, band: await bandTexts($) }, 'unknown mode = not plan').toEqual({ efforts: ['high'], toasts: [], band: ['BELOW'] })
  })
}

test('GIVEN the module WHEN it registers its hooks THEN command.run has one registration and none for /plan', () => {
  const seen: unknown[][] = []
  const on = (event: string, matcher: unknown) => (seen.push([event, matcher]), { catch: () => undefined })
  register(on as never, { planEffort: 'xhigh' } as never)
  expect(seen.filter(([event]) => event === 'command.run'), 'a second one loses the own command from the prompt history, one on /plan loses that line (2.1.354)').toEqual([['command.run', { command: 'plan-effort' }]])
})

// ---- plan sidebar (built-in cc-plugin-plan, 2.1.346+): `/plan <request>` keeps the permission mode

// Stands for the built-in: opens its pane as recorded on 2.1.354, inside the submit of a /plan request, inside the command, or on its own
const sidebar: Register = (on) => {
  const pane = { id: 'plan', title: 'Plan' }
  on('prompt.submit', async ($, e, next) => {
    if (e.text === 'request' && e.origin.kind === 'composer') await $.ui.open(pane)
    return next(e)
  })
  on('command.run', async ($, _e) => {
    await $.ui.open(pane)
    return {}
  })
}
// Any other mod that opens a pane of its own while a prompt is taken
const otherMod: Register = (on) => {
  on('prompt.submit', async ($, e, next) => {
    if (e.text === 'show files') await $.ui.open({ id: 'files', title: 'Files' })
    return next(e)
  })
}
const typed = ($: Engine, text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
const fromPane = ($: Engine, text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'plugin', name: 'cc-plugin-plan', asUser: true } } as never)
const complete = ($: Engine, turnId: string) => $.turn.complete({ turnId, answer: '', durationMs: 1, isAborted: false, reason: 'answer' } as never)
const command = ($: Engine, name: string, args: string) => $.command.run({ command: name, args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 130 } } as never)
const SIDE_ROW = 'plan · effort xhigh for this turn · change: /plan-effort <level>'
const SIDE_TOAST = 'plan · effort raised to xhigh'

const RAISED = { effort: 'xhigh', band: [SIDE_ROW, 'BELOW'], toasts: [SIDE_TOAST] }
const KEPT = { effort: 'high', band: ['BELOW'], toasts: [] }
for (const [what, before, want] of [
  ['a /plan request', async ($: Engine) => typed($, 'request'), RAISED],
  ['a /plan request that waited for a running turn', async ($: Engine) => (await command($, 'plan', 'a search'), fromPane($, 'Plan: a search')), KEPT],
  ['a prompt that waited beside a /plan request', async ($: Engine) => (await typed($, 'and then'), command($, 'plan', 'a search')), KEPT],
  ['a prompt after a running turn that took in a /plan request', async ($: Engine) => (await typed($, 'request'), complete($, 't0')), KEPT],
  ['a prompt that opens no pane', async ($: Engine) => typed($, 'Plan: by hand'), KEPT],
  ['a prompt at which another mod opens a pane', async ($: Engine) => typed($, 'show files'), KEPT],
  ['/plan open and a click on Start', async ($: Engine) => (await command($, 'plan', ' open '), fromPane($, 'Start the plan')), KEPT],
  ['a comment in the pane', async ($: Engine) => (await command($, 'focus-pane', ''), fromPane($, 'On the plan: shorter')), KEPT],
] as const) {
  test(`GIVEN the plan sidebar WHEN ${what} starts a turn at high THEN effort, row and toast are ${want.effort}, ${want.band.length - 1}, ${want.toasts.length}`, { plugins: [{ name: 'cc-plugin-plan', tier: 'builtin', register: sidebar }, { name: 'other-mod', tier: 'user', register: otherMod }] }, async ($, on) => {
    const seen = bottoms(on, () => 'auto')
    beneath(on)
    on('ui.open', () => ({ value: { isPlaced: true } }) as never)
    on('prompt.submit', (_$, e) => ({ text: e.text }))
    on('turn.start', (_$, e) => ({ turnId: e.turnId }))
    on('turn.complete', (_$, e) => ({ text: e.answer }) as never)
    await before($)
    await $.turn.start({ text: '', turnId: 't1' })
    await step($, 'high')
    const during = { effort: seen.efforts[0], band: await bandTexts($), toasts: [...seen.toasts] }
    await complete($, 't1')
    const ended = await bandTexts($)
    await typed($, 'go on')
    await $.turn.start({ text: '', turnId: 't2' })
    await step($, 'high', { turnId: 't2' })
    expect({ during, ended, next: { effort: seen.efforts[1], band: await bandTexts($), toasts: seen.toasts.length } }, 'only the planning turn is raised, the row ends with it').toEqual({
      during: want,
      ended: ['BELOW'],
      next: { effort: 'high', band: ['BELOW'], toasts: want.toasts.length },
    })
  })
}

for (const [state, mode, line] of [
  ['enabled', 'auto', 'mode now     auto (plan sidebar: only the turn that /plan <request> starts is raised)'],
  ['disabled', 'auto', 'mode now     auto'],
  ['enabled', 'plan', 'mode now     plan'],
] as const) {
  test(`GIVEN the sidebar mod ${state} in mode ${mode} WHEN status runs THEN it says ${line}`, async ($, on) => {
    const seen = bottoms(on, () => mode)
    seen.plugins = [{ name: 'cc-plugin-plan', scope: 'builtin', state }]
    configBottoms(on, seen, () => [row('xhigh')], () => ({ value: 'xhigh' }))
    const out = await $.command.run(call(''))
    expect(out.text?.split('\n')[3], 'the status names the sidebar only where it changes what is raised').toBe(line)
  })
}
