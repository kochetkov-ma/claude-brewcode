import { test, expect, mock } from 'claude-code/testing'
import type { On } from 'claude-code'
import { PLUG, ROOT, bandTexts, bootBand, box, defaultsTree, memIo, type Tree } from './layer-io'
import { loadRegistry, newRegistryCache } from '../hooks/lib/defs'

// Exact user-visible strings; the engine glues "brewmod-placeholders: " in front of a toast.
const GONE = 'plugin files removed (updated?) · run /reload-plugins'
const HINT = 'more: put the caret on ++r · send as typed: ++/ · help: /placeholders help'
// Compact head over a drawn body: the description gives way to what Claude receives.
const R_PREVIEW = ['  Two-phase review: review every significant change, then dou…', ' · Claude receives these lines now:']
// Gone: the context row says why it is not sent and its description gives way (100 cells less the token and the label).
const R_GONE = ['  Two-phase review: review every significant change, then doubl…', ' (not sent: plugin files removed)']
// The band shows the sent text, so its first line is the rendered header.
const R_HEAD = 'User typed `++r` — Two-phase review discipline is active for this turn:'
const PLACEHOLDERS = `${PLUG}/placeholders/`

const removeDefaults = (tree: Tree): void => {
  for (const k of Object.keys(tree)) if (k.startsWith(PLACEHOLDERS)) delete tree[k]
}

// Band session plus a ui.invalidate recorder, an empty typeahead bottom and a clock at 10 s.
const boot = async ($: any, on: On, tree: Tree, extra: (o: On) => void = () => {}, fail?: 'list') => {
  const invalidations: string[] = []
  const clock = mock.clock(on, { now: 10_000 })
  const w = await bootBand($, on, fail === undefined ? { tree } : { tree, fail }, (o) => {
    o('ui.invalidate', (_$, e) => {
      invalidations.push(e.event)
      return { value: undefined } as never
    })
    extra(o)
    o('prompt.autocomplete', () => ({ suggestions: [] }))
  })
  return { ...w, clock, invalidations }
}
// One key: the edit, then the typeahead for the token that ends at the caret.
const key = async ($: any, input: string) => {
  const before = box.text
  await $.prompt.edit({ origin: { kind: 'composer' }, text: before, cursor: before.length, start: before.length, end: before.length, inputText: input })
  const token = box.text.slice(box.text.lastIndexOf(' ') + 1)
  if (token !== '') await $.prompt.autocomplete({ text: box.text, cursor: box.text.length, token, start: box.text.length - token.length })
}
const typeAll = async ($: any, text: string) => {
  for (const ch of text) await key($, ch)
}

test('GIVEN the plugin placeholders folder is already gone WHEN the session starts THEN one reload toast fires and the built-in names stay known', async ($, on) => {
  const tree: Tree = defaultsTree()
  removeDefaults(tree)
  const w = await boot($, on, tree)

  await typeAll($, '++r ')

  expect({ toasts: w.toasts, band: await bandTexts($) }, 'fresh load while gone').toEqual({ toasts: [GONE], band: ['placeholders 1', '++r', ...R_GONE, GONE] })
})

test('GIVEN a warm registry WHEN the plugin placeholders folder is gone and the registry reloads THEN it rejects with the reload hint and the cache keeps the old list', async () => {
  const tree: Tree = defaultsTree()
  const { io } = memIo(tree)
  const roots = { pluginRoot: PLUG, root: ROOT, configDir: '/cfg' }
  const cache = newRegistryCache()
  const warm = await loadRegistry(io, roots, cache)
  removeDefaults(tree)

  const outcome = await loadRegistry(io, roots, cache).then(
    (reg) => ({ rejected: null, names: reg.defs.map((d) => d.name) }),
    (err: Error) => ({ rejected: err.message, names: null }),
  )

  expect({ outcome, kept: cache.registry === warm, warmNames: warm.defs.map((d) => d.name) }, 'reload outcome and cache').toEqual({
    outcome: { rejected: GONE, names: null },
    kept: true,
    warmNames: ['+', '+', 'a', 'a', 'c', 'end', 'fast', 'go', 'go', 'm', 'm', 'r', 'rr', 'take'],
  })
})

test('GIVEN a running session with the built-ins loaded WHEN the plugin placeholders folder is removed and ++r is typed THEN ++r stays known, the band drops the preview for the reload hint and one toast says so', async ($, on) => {
  const tree: Tree = defaultsTree()
  const w = await boot($, on, tree)
  await typeAll($, '++r ')
  const before = await bandTexts($)
  removeDefaults(tree)
  await w.clock.advance(2000)
  box.text = ''

  await typeAll($, '++r ')
  await w.clock.advance(2000)
  await typeAll($, 'x ++r ')

  expect(before.slice(0, 5), 'precondition: known with its preview').toEqual(['placeholders 1', '++r', ...R_PREVIEW, R_HEAD])
  expect({ toasts: w.toasts, band: await bandTexts($) }, 'after the folder is gone').toEqual({ toasts: [GONE], band: ['placeholders 1', '++r', ...R_GONE, GONE] })
})

test('GIVEN the folder was gone WHEN it comes back and the typeahead re-reads THEN the preview and the normal hint return', async ($, on) => {
  const tree: Tree = defaultsTree()
  const w = await boot($, on, tree)
  const saved = { ...tree }
  removeDefaults(tree)
  await typeAll($, '++r ')
  const gone = await bandTexts($)
  Object.assign(tree, saved)
  await w.clock.advance(2000)
  box.text = ''

  await typeAll($, '++r ')
  const back = await bandTexts($)

  expect({ gone, back: [back[0], back[1], back[2], back[3], back[4], back[back.length - 1]] }, 'gone then back').toEqual({
    gone: ['placeholders 1', '++r', ...R_GONE, GONE],
    back: ['placeholders 1', '++r', ...R_PREVIEW, R_HEAD, HINT],
  })
})

test('GIVEN an inline project placeholder and the built-ins loaded WHEN the plugin folder is gone and a prompt is submitted THEN the inline text still expands from the cache and no unknown toast fires', async ($, on) => {
  const tree: Tree = { ...defaultsTree(), [`${ROOT}/.claude/placeholders/sig.md`]: '---\nname: "sig"\ninsert: inline\n---\nSIGNED' }
  const seen: string[] = []
  const w = await boot($, on, tree, (o) =>
    o('prompt.submit', (_$, e) => {
      seen.push(e.text)
      return { text: e.text } as never
    }),
  )
  removeDefaults(tree)

  await $.prompt.submit({ text: 'say ++sig ++r', origin: { kind: 'composer' }, wait: false } as never)

  expect({ seen, toasts: w.toasts }, 'submit while gone').toEqual({ seen: ['say SIGNED ++r'], toasts: [GONE] })
})

test('GIVEN the plugin folder is gone WHEN /placeholders runs THEN it answers the reload hint, with exit code 1 for a run without a terminal', async ($, on) => {
  const tree: Tree = defaultsTree()
  await boot($, on, tree)
  removeDefaults(tree)
  const ask = () => $.command.run({ command: 'placeholders', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as never)

  const open = await ask()
  await $.session.start({ cwd: ROOT, surface: null, isInteractive: false })
  const alone = await ask()

  expect({ open, alone }, 'command answers').toEqual({ open: { text: GONE }, alone: { text: GONE, exitCode: 1 } })
})

test('GIVEN a placeholder file made by hand WHEN its token is pasted in one edit and the typeahead re-reads the list THEN the band shows it known on that same edit', async ($, on) => {
  const tree: Tree = defaultsTree()
  const w = await boot($, on, tree)
  tree[`${ROOT}/.claude/placeholders/foo.md`] = '---\ndescription: "Foo thing"\n---\nFOO TEXT'
  await w.clock.advance(2000)

  await key($, '++foo')

  expect(await bandTexts($), 'band right after the last key, caret on the token').toEqual(['++foo', ' · Claude receives these lines now:', 'FOO TEXT', 'close: move the caret off ++foo · send as typed: ++/'])
})

test('GIVEN the plugin folder is gone WHEN the model calls save_placeholder THEN the reload hint comes back as an error and nothing is written', async ($, on) => {
  const tree: Tree = defaultsTree()
  const writes: string[] = []
  await boot($, on, tree, (o) =>
    o('fs.write', (_$, e) => {
      writes.push(e.path)
      return { value: undefined } as never
    }),
  )
  removeDefaults(tree)

  const out = await $.tool.call({ tool: 'mcp__brewmod-placeholders__save_placeholder', name: 'x', description: 'X', text: 'X', scope: 'project' } as never)

  expect({ out: { result: (out as any).result, isError: (out as any).isError }, writes }, 'tool answer and writes').toEqual({ out: { result: GONE, isError: true }, writes: [] })
})

const SIG = { [`${ROOT}/.claude/placeholders/sig.md`]: '---\nname: "sig"\ninsert: inline\n---\nSIGNED' }
const toolCall = ($: any, tool: string) => $.tool.call({ tool: `mcp__brewmod-placeholders__${tool}`, name: 'x', description: 'X', text: 'X', scope: 'project' } as never)

test('GIVEN every listing denied WHEN the model calls save_placeholder THEN a failed isError result comes back and nothing is written', async ($, on) => {
  const writes: string[] = []
  await boot($, on, defaultsTree(), (o) => o('fs.write', (_$, e) => (writes.push(e.path), { value: undefined }) as never), 'list').catch(() => undefined)

  const out = await toolCall($, 'save_placeholder').then(
    (r: any) => ({ threw: null, result: r.result, isError: r.isError }),
    (err: Error) => ({ threw: err.message, result: null, isError: null }),
  )

  expect({ out, writes }, 'denied listing').toEqual({ out: { threw: null, result: 'failed: brewmod-placeholders: $.fs.list: EACCES', isError: true }, writes: [] })
})

test('GIVEN the plugin placeholders folder is present but holds no .md file WHEN ++r is typed THEN it counts as gone: ++r stays known and the reload line shows', async ($, on) => {
  const tree: Tree = defaultsTree()
  const w = await boot($, on, tree)
  removeDefaults(tree)
  tree[`${PLACEHOLDERS}.keep`] = ''
  await w.clock.advance(2000)

  await typeAll($, '++r ')

  expect({ toasts: w.toasts, band: await bandTexts($) }, 'empty shipped folder').toEqual({ toasts: [GONE], band: ['placeholders 1', '++r', ...R_GONE, GONE] })
})

for (const [label, trigger] of [
  ['a submit', ($: any) => $.prompt.submit({ text: 'say ++r', origin: { kind: 'composer' }, wait: false } as never)],
  ['/placeholders', ($: any) => $.command.run({ command: 'placeholders', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as never)],
  ['a model tool call', ($: any) => toolCall($, 'list_placeholders')],
] as const) {
  test(`GIVEN a running session WHEN the plugin folder goes and ${label} sees it first THEN the band is redrawn and one reload toast fires`, async ($, on) => {
    const tree: Tree = defaultsTree()
    const w = await boot($, on, tree, (o) => o('prompt.submit', (_$, e) => ({ text: e.text }) as never))
    removeDefaults(tree)

    await trigger($)

    expect({ invalidations: w.invalidations, toasts: w.toasts }, label).toEqual({ invalidations: ['ui.render'], toasts: [GONE] })
  })
}

test('GIVEN an inline project placeholder WHEN the plugin folder is gone THEN its preview stays (it still expands) and only the context preview is dropped', async ($, on) => {
  const tree: Tree = { ...defaultsTree(), ...SIG }
  const w = await boot($, on, tree)
  removeDefaults(tree)
  await w.clock.advance(2000)

  await typeAll($, '++sig ++r ')

  expect(await bandTexts($), 'band while gone').toEqual(['placeholders 2', '++sig', '  sig', ' · Claude receives these lines now:', 'SIGNED', '++r', ...R_GONE, GONE])
})
