// Pure placeholder matching: precompiled regexes, draft scan -> tokens. Zero I/O; bit-identical to brewtools for prefix `++`.

export const DEFAULT_PREFIX = '++'

// One token per name: `++ar` = `++a` [0,3) and `++r` [3,4), text as each would be typed alone; only parts of one codeword touch.
export type PlaceholderToken = { text: string; name: string; isKnown: boolean; start: number; end: number }
// Same shape as types/index.d.ts PlaceholderView: escapedBy = the first escape marker, set with isEscaped.
export type PlaceholderView = { tokens: PlaceholderToken[]; isEscaped?: true; escapedBy?: string }
export type PrefixCheck = { prefix: string; warning: string | null }
export type NameKind = 'word' | 'symbol'

export type Matcher = { name: string; kind: NameKind; scan: RegExp }
// words = word names that may stand in a combination, longest first; run = prefix, an optional symbol name, a word run.
export type Matchers = { prefix: string; byName: ReadonlyMap<string, Matcher>; words: readonly string[]; run: RegExp; escape: RegExp }

const PREFIX_FIX = '/config -> Placeholder prefix'
const PREFIX_RE = /^[!-/:-@[-^`{-~]{2,8}$/
const WORD_NAME = /^[A-Za-z0-9_]{1,32}$/
const SYMBOL_NAME = /^[!-/:-@[-^`{-~]+$/

// Invalid prefix -> `++` plus a warning; a leading `/` is allowed but warned (slash-command clash).
export function validatePrefix(raw: unknown): PrefixCheck {
  if (raw === undefined) return { prefix: DEFAULT_PREFIX, warning: null }
  if (typeof raw !== 'string' || !PREFIX_RE.test(raw)) {
    return { prefix: DEFAULT_PREFIX, warning: `prefix must be 2-8 ASCII punctuation characters (not _), using ${DEFAULT_PREFIX} · change: ${PREFIX_FIX}` }
  }
  return { prefix: raw, warning: raw.startsWith('/') ? `prefix starting with / clashes with slash commands · change: ${PREFIX_FIX}` : null }
}

export function nameKind(name: string): NameKind | null {
  if (WORD_NAME.test(name)) return 'word'
  if (SYMBOL_NAME.test(name)) return 'symbol'
  return null
}

const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const escClass = (s: string): string => s.replace(/[\\\][^-]/g, '\\$&')
// Class of what glues to a symbol token or a marker: letters, digits, marks, `_` and `chars`.
const glue = (chars: string): string => `[\\p{L}\\p{N}\\p{M}_${escClass([...new Set(chars)].join(''))}]`

function build(prefix: string, name: string, kind: NameKind): Matcher {
  const token = escRe(prefix + name)
  if (kind === 'word') {
    const src = `(?<![\\w${escClass(prefix)}])${token}(?![\\w])`
    return { name, kind, scan: new RegExp(src, 'gi') }
  }
  const cls = glue(prefix + name)
  const src = `(?<!${cls})${token}(?!${cls})`
  return { name, kind, scan: new RegExp(src, 'gu') }
}

// Names are keyed lowercase; a name that is neither word nor symbol is skipped. single = names that never combine (inline ones).
export function compileMatchers(prefix: string, names: Iterable<string>, single: ReadonlySet<string> = new Set()): Matchers {
  const byName = new Map<string, Matcher>()
  for (const raw of names) {
    const name = raw.toLowerCase()
    const kind = nameKind(name)
    if (kind === null || byName.has(name)) continue
    byName.set(name, build(prefix, name, kind))
  }
  const joint = [...byName.values()].filter((m) => !single.has(m.name)).sort((a, b) => b.name.length - a.name.length)
  const heads = joint.filter((m) => m.kind === 'symbol').map((m) => `(?<!${glue(prefix + m.name)})${escRe(prefix + m.name)}`)
  const run = new RegExp(`(?:${[`(?<![\\w${escClass(prefix)}])${escRe(prefix)}`, ...heads].join('|')})(\\w+)`, 'gu')
  return { prefix, byName, words: joint.filter((m) => m.kind === 'word').map((m) => m.name), run, escape: escapeScan(prefix) }
}

// A word run cut into names without a rest, the longest first; null = it does not come out even. From the right, so linear in the run.
export function splitRun(words: readonly string[], run: string): string[] | null {
  const at: (string | undefined)[] = Array(run.length)
  for (let i = run.length - 1; i >= 0; i--) at[i] = words.find((w) => (i + w.length === run.length || at[i + w.length] !== undefined) && run.startsWith(w, i))
  const out: string[] = []
  for (let i = 0; i < run.length; ) {
    const w = at[i]
    if (w === undefined) return null
    out.push(w)
    i += w.length
  }
  return out
}

// `P/` and `P\`: either one anywhere in a message sends it as typed, every placeholder off.
export const escapeMarkers = (prefix: string): [string, string] => [`${prefix}/`, `${prefix}\\`]

// A marker glued on its left to a letter, digit, mark, `_` or a prefix char is none (`c++/java`, `+++/`).
export const escapeScan = (prefix: string): RegExp => new RegExp(`(?<!${glue(prefix)})(?:${escapeMarkers(prefix).map(escRe).join('|')})`, 'gu')

// First escape marker in a text, null = not escaped; compiled matchers reuse their regex (`match`, never `exec`: it is `g`).
export function markerOf(src: Matchers | string, text: string): string | null {
  const prefix = typeof src === 'string' ? src : src.prefix
  if (!text.includes(prefix)) return null
  return text.match(typeof src === 'string' ? escapeScan(prefix) : src.escape)?.[0] ?? null
}

export const isEscaped = (src: Matchers | string, text: string): boolean => markerOf(src, text) !== null

// Draft -> known and unknown tokens sorted by start; a defined name wins, then a combination of names, else `P\w+` is unknown.
export function scanDraft(ms: Matchers, text: string): PlaceholderView {
  if (!text.includes(ms.prefix)) return { tokens: [] }
  const tokens: PlaceholderToken[] = []
  for (const m of ms.byName.values()) {
    for (const hit of text.matchAll(m.scan)) {
      const start = hit.index ?? 0
      tokens.push({ text: hit[0], name: m.name, isKnown: true, start, end: start + hit[0].length })
    }
  }
  for (const hit of text.matchAll(ms.run)) {
    const start = hit.index ?? 0
    const end = start + hit[0].length
    const name = (hit[1] ?? '').toLowerCase()
    const symbol = hit[0].slice(ms.prefix.length, hit[0].length - name.length)
    if (symbol === '' && ms.byName.has(name)) continue
    const words = ms.byName.has(name) && !ms.words.includes(name) ? null : splitRun(ms.words, name)
    if (words === null) {
      if (symbol === '') tokens.push({ text: hit[0], name, isKnown: false, start, end })
      continue
    }
    let at = start
    for (const part of symbol === '' ? words : [symbol, ...words]) {
      const to = (at === start ? start + ms.prefix.length : at) + part.length
      tokens.push({ text: at === start ? text.slice(at, to) : ms.prefix + text.slice(at, to), name: part, isKnown: true, start: at, end: to })
      at = to
    }
  }
  return { tokens: tokens.sort((a, b) => a.start - b.start) }
}
