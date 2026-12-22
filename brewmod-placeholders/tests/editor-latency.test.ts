import { test, expect } from 'claude-code/testing'
import { EMPTY_VIEW, caretFocus, highlight, isMenuOpen, sameView } from '../hooks/lib/editor'
import { editorMatchers, getEditorEntries } from '../hooks/lib/editor-state'

const BASE = [{ start: 0, end: 1, bold: true }]
const WARMUP = 100
const SAMPLES = 60

const fill = (chunk: string) => (chars: number) => chunk.repeat(Math.ceil(chars / chunk.length)).slice(0, chars)

// Own-handler cost of one keystroke: matcher lookup, scan, decorate, merge, view diff, caret focus, menu.
function once(text: string, shown: { view: typeof EMPTY_VIEW }): number {
  const h = highlight(editorMatchers('++'), text)
  const merged = [...BASE, ...h.decorations]
  const changed = !sameView(h.view, shown.view)
  shown.view = h.view
  const focus = caretFocus(h.view, text, text.length)
  const menu = isMenuOpen('++', text, text.length, getEditorEntries())
  return merged.length + (changed ? 1 : 0) + (focus.name === null ? 0 : 1) + (menu ? 1 : 0)
}

// Fastest warmed sample in ms: machine load stalls some samples, slower code slows every one.
function minOf(text: string): number {
  const shown = { view: EMPTY_VIEW }
  for (let i = 0; i < WARMUP; i++) once(text, shown)
  let min = Infinity
  for (let i = 0; i < SAMPLES; i++) {
    const t0 = performance.now()
    once(text, shown)
    min = Math.min(min, performance.now() - t0)
  }
  return min
}

// Budget 2 ms at 4,000 characters, 8 ms at 20,000; five times the text costs about 5x when linear, 25x when quadratic.
for (const [name, draft] of [
  ['a realistic draft', fill('Refactor the billing module and keep tests green ++m then ++rr, mention ++nope here. ')],
  ['a token-dense draft', fill('++m ++zz ++rr ++q +++ ')],
  ['a draft with a combination in every third word', fill('fix the ++arm part now +++rrgo then test ++armx and also ++rrrr ')],
  ['one long codeword that comes out uneven', (chars: number) => `++${'r'.repeat(chars - 3)}x`],
  ['one long word at the caret', (chars: number) => `++m ${'x'.repeat(chars - 4)}`],
  ['one long word before the caret', (chars: number) => `++m ${'x'.repeat(chars - 5)} `],
] as const) {
  test(`GIVEN ${name} of 4000 and 20000 characters WHEN the handler path runs THEN its fastest sample stays in budget and grows linearly`, { timeoutMs: 60000 }, async () => {
    const [small, large] = [minOf(draft(4000)), minOf(draft(20000))]

    expect({ small: small < 2, large: large < 8, growth: large / small < 10 }, `${small} / ${large} ms`).toEqual({ small: true, large: true, growth: true })
  })
}
