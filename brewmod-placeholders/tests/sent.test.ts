import { test, expect } from 'claude-code/testing'
import type { On, Register } from 'claude-code'
import { ROOT, bandTexts, bootBand, defaultsTree, mountBand, textsOf, typed, type Tree } from './layer-io'
import { def, defaultDefs, golden } from './fixtures'
import type { Def } from '../hooks/lib/defs'
import { compileDefs } from '../hooks/lib/compiled'
import { PLAN_LABEL, assembleDraft, injectedContext, planContext, planParts, sentText } from '../hooks/lib/sent'

// Sent texts come from the golden vectors, never from the parser under test.
const vec = (id: string): string => golden(id) ?? `NULL ${id}`
const R_SENT = vec('spec-4')
const RR_SENT = vec('spec-5')
const M_SENT = vec('spec-1')
const M_PLAN_SENT = vec('spec-2')
const PLUS_SENT = vec('spec-6')
const PLUS_DEFAULT_SENT = vec('x07-cron-default')
const M_HEAD = 'User typed `++m` — Manager mode is active for this turn:'
const MP_HEAD = 'User typed `++m` — Manager + Plan Mode is active for this turn:'
const M_BODY = M_SENT.slice(M_HEAD.length + 2)
const ADDITION = M_PLAN_SENT.slice(MP_HEAD.length + 2 + M_BODY.length + 2)
// Compact head over a drawn body: the description gives way to what Claude receives.
const R_DESC = ['  Two-phase review: review every significant change, then dou…', ' · Claude receives these lines now:']
const JOINER = '\n\n---\n\n'
const CUT_NOTE = '\n...[truncated]'
const foot = (token: string) => `more: put the caret on ${token} · send as typed: ++/ · help: /placeholders help`
// Band rows of spec-4 (++r) in a 100-cell band: its source lines as sent, each under 98 cells, the blank line drawn as ' '.
const R_ROWS = [
  'User typed `++r` — Two-phase review discipline is active for this turn:',
  ' ',
  'Every significant change gets a round in this order: simplify, review, fix.',
  '1) Simplify, always: cut over-engineering, needless code; same behavior.',
  '2) Review by several matching agents, else general-purpose; a big one by area.',
  '   Finding = defect with path:line, evidence (failing command or input).',
  '   Double-check: someone other than its finder reproduces each finding.',
  '3) Fix confirmed findings only, re-check; much code changed: whole round again.',
  'In Plan mode put these steps into the plan. Brief each agent with goal,',
  'area, acceptance and what is covered; it returns the verdict first.',
]
// Same for spec-5 (++rr).
const RR_ROWS = [
  'User typed `++rr` — Anti-regression review discipline is active for this turn:',
  ' ',
  'Every significant phase gets a round in this order: simplify, review, fix.',
  '1) Simplify, always: cut over-engineering, needless code; same behavior.',
  '2) One review by a matching agent, else general-purpose; a large one by area.',
  '   Axes: no regression (primary), project conventions and patterns, new',
  '   functionality works. Finding = defect on an axis with path:line and evidence',
  '   (failing command or input, broken caller).',
  '   Double-check: someone other than its finder reproduces each finding.',
  '3) Fix confirmed findings only, re-check; much code changed: whole round again.',
  'After several phases: a last round on the whole change, a cross-review,',
  'regression first.',
  'In Plan mode put these steps into the plan. Brief each agent with goal,',
  'area, acceptance and what is reviewed; it returns the verdict first.',
]
const D = defaultDefs()

// ---- sent.ts: per token and per draft

test('GIVEN ++r and ++rr of one group WHEN the draft is assembled THEN ++r is not sent with the winner named and ++rr sends its header and body', async () => {
  expect(assembleDraft('check ++r ++rr', D, '++', false), 'draft').toStrictEqual({
    prompt: 'check ++r ++rr',
    context: RR_SENT,
    tokens: [
      { token: '++r', name: 'r', kind: 'context', text: '', isSent: false, reason: 'not sent: ++rr wins' },
      { token: '++rr', name: 'rr', kind: 'context', text: RR_SENT, isSent: true, reason: null },
    ],
  })
})

test('GIVEN ++m with a plan variant WHEN its text is asked outside and inside plan mode THEN each mode gives its own header and body', async () => {
  expect([sentText('m', D, '++', false), sentText('++M', D, '++', true)], 'm both modes').toStrictEqual([
    { token: '++m', name: 'm', kind: 'context', text: M_SENT, isSent: true, reason: null },
    { token: '++m', name: 'm', kind: 'context', text: M_PLAN_SENT, isSent: true, reason: null },
  ])
})

// ---- plan-mode parts: a `<name>.plan.md` part is always added to its normal def in plan mode

const withM = (body: string): Def[] => D.map((d) => (d.name === 'm' && !d.isPlan ? { ...d, body } : d))

test('GIVEN a user m.md override, an old full-text m.plan override and an empty m.md WHEN ++m is asked in plan mode THEN both parts are joined, the old text is added, the empty body silences ++m', async () => {
  const old = D.map((d) => (d.name === 'm' && d.isPlan ? { ...d, body: 'OLD FULL' } : d))

  expect([sentText('++m', withM('MY M'), '++', true), sentText('++m', old, '++', true), sentText('++m', withM(''), '++', true)], 'plan mode ++m').toStrictEqual([
    { token: '++m', name: 'm', kind: 'context', text: `${MP_HEAD}\n\nMY M\n\n${ADDITION}`, isSent: true, reason: null },
    { token: '++m', name: 'm', kind: 'context', text: `${MP_HEAD}\n\n${M_BODY}\n\nOLD FULL`, isSent: true, reason: null },
    { token: '++m', name: 'm', kind: 'context', text: '', isSent: false, reason: 'not sent: empty' },
  ])
})

test('GIVEN a part without a header, a part without a normal context def and two empty parts WHEN asked in plan mode THEN normal header, the inline normal text, not sent', async () => {
  const xs = [def({ name: 'x', header: 'N {token}', body: 'X' }), def({ name: 'x', isPlan: true, body: 'ADD' })]
  const inl = [def({ name: 'y', insert: 'inline', body: 'INL' }), def({ name: 'y', isPlan: true, body: 'ADD' })]
  const empty = [def({ name: 'e', body: '' }), def({ name: 'e', isPlan: true, body: '' })]

  expect([sentText('x', xs, '++', true), sentText('x', xs, '++', false), sentText('y', inl, '++', true), sentText('e', empty, '++', true)], 'texts').toStrictEqual([
    { token: '++x', name: 'x', kind: 'context', text: 'N ++x\n\nX\n\nADD', isSent: true, reason: null },
    { token: '++x', name: 'x', kind: 'context', text: 'N ++x\n\nX', isSent: true, reason: null },
    { token: '++y', name: 'y', kind: 'inline', text: 'INL', isSent: true, reason: null },
    { token: '++e', name: 'e', kind: 'context', text: '', isSent: false, reason: 'not sent: empty' },
  ])
})

test('GIVEN an add part with its own order and group WHEN a plan-mode draft is assembled THEN the normal def order and group priority decide', async () => {
  const defs = [
    def({ name: 'x', order: 5, group: 'g', priority: 2, body: 'X' }),
    def({ name: 'x', isPlan: true, order: 99, body: 'ADD' }),
    def({ name: 'y', order: 1, group: 'g', priority: 1, body: 'Y' }),
    def({ name: 'w', order: 7, body: 'W' }),
  ]

  expect(assembleDraft('++w ++y ++x', defs, '++', true), 'draft').toStrictEqual({
    prompt: '++w ++y ++x',
    context: `X\n\nADD${JOINER}W`,
    tokens: [
      { token: '++w', name: 'w', kind: 'context', text: 'W', isSent: true, reason: null },
      { token: '++y', name: 'y', kind: 'context', text: '', isSent: false, reason: 'not sent: ++x wins' },
      { token: '++x', name: 'x', kind: 'context', text: 'X\n\nADD', isSent: true, reason: null },
    ],
  })
})

test('GIVEN the shipped defs and keyed variants WHEN plan parts are read THEN a non-empty part over a normal context def adds, anything else (an empty part too) is none, never a shared prefix', async () => {
  const x = (body: string, extra: Partial<Def> = {}) => def({ name: 'x', isPlan: true, body, ...extra })
  const kinds = [
    [def({ name: 'x', body: 'A' }), x('C')],
    [def({ name: 'x', body: 'A' }), x('', { header: 'H' })],
    [def({ name: 'x', body: '' }), x('C')],
    [def({ name: 'x', insert: 'inline', body: 'A' }), x('C')],
    [def({ name: 'x', body: 'A' })],
    [def({ name: 'xy', body: 'A' }), def({ name: 'xy', isPlan: true, body: 'C' })],
  ].map((defs) => planParts(defs, 'x'))

  expect({ m: planParts(D, 'M', '++'), emptyM: planParts(withM(''), 'm'), r: planParts(D, 'r'), plus: planParts(D, '+'), kinds }, 'plan parts').toStrictEqual({
    m: { normal: M_SENT, plan: ADDITION, kind: 'add' },
    emptyM: { normal: '', plan: '', kind: 'none' },
    r: { normal: R_SENT, plan: '', kind: 'none' },
    plus: { normal: PLUS_DEFAULT_SENT, plan: PLUS_SENT.slice(PLUS_SENT.lastIndexOf('\n\nStay read-only: create no cron now.') + 2), kind: 'add' },
    kinds: [
      { normal: 'A', plan: 'C', kind: 'add' },
      { normal: 'A', plan: '', kind: 'none' },
      { normal: '', plan: '', kind: 'none' },
      { normal: '', plan: '', kind: 'none' },
      { normal: 'A', plan: '', kind: 'none' },
      { normal: '', plan: '', kind: 'none' },
    ],
  })
})

test('GIVEN +++ WHEN its text is asked outside and inside plan mode THEN outside it sends the cron text, inside the cron text plus its plan part', async () => {
  expect([sentText('+++', D, '++', false), sentText('+', D, '++', true)], 'plus both modes').toStrictEqual([
    { token: '+++', name: '+', kind: 'context', text: PLUS_DEFAULT_SENT, isSent: true, reason: null },
    { token: '+++', name: '+', kind: 'context', text: PLUS_SENT, isSent: true, reason: null },
  ])
})

test('GIVEN a normal def, an unknown name and a custom prefix WHEN texts are asked THEN plan mode sends the def, the name is unknown and the header carries the prefix', async () => {
  const defs = [...D, def({ name: 'np', body: 'NP' })]

  expect([sentText('np', defs, '++', true), sentText('zz', defs, '++', false), sentText('@@r', D, '@@', false).text.split('\n')[0]], 'three asks').toStrictEqual([
    { token: '++np', name: 'np', kind: 'context', text: 'NP', isSent: true, reason: null },
    { token: '++zz', name: 'zz', kind: 'none', text: '', isSent: false, reason: 'unknown placeholder' },
    'User typed `@@r` — Two-phase review discipline is active for this turn:',
  ])
})

test('GIVEN an empty ++rr override WHEN ++r ++rr is assembled THEN the empty winner still holds the group and nothing is sent', async () => {
  const defs = D.map((d) => (d.name === 'rr' ? { ...d, body: '' } : d))

  expect(assembleDraft('++r ++rr', defs, '++', false), 'draft').toStrictEqual({
    prompt: '++r ++rr',
    context: '',
    tokens: [
      { token: '++r', name: 'r', kind: 'context', text: '', isSent: false, reason: 'not sent: ++rr wins' },
      { token: '++rr', name: 'rr', kind: 'context', text: '', isSent: false, reason: 'not sent: empty' },
    ],
  })
})

test('GIVEN inline defs WHEN drafts are assembled THEN always-inline text replaces the token, a plan inline stays, an empty one is dropped and a context twin wins', async () => {
  const defs = [
    def({ name: 'sig', insert: 'inline', body: 'SIGNED' }),
    def({ name: 'pl', insert: 'inline', isPlan: true, body: 'PL' }),
    def({ name: 'nil', insert: 'inline', body: '' }),
    def({ name: 'dual', insert: 'inline', body: 'DUAL INLINE' }),
    def({ name: 'dual', insert: 'context', body: 'DUAL CONTEXT' }),
  ]

  expect(assembleDraft('hi ++sig ++pl ++nil ++dual', defs, '++', false), 'draft').toStrictEqual({
    prompt: 'hi SIGNED ++pl ++nil ++dual',
    context: 'DUAL CONTEXT',
    tokens: [
      { token: '++sig', name: 'sig', kind: 'inline', text: 'SIGNED', isSent: true, reason: null },
      { token: '++pl', name: 'pl', kind: 'inline', text: '', isSent: false, reason: 'stays as typed' },
      { token: '++nil', name: 'nil', kind: 'inline', text: '', isSent: false, reason: 'not sent: empty' },
      { token: '++dual', name: 'dual', kind: 'context', text: 'DUAL CONTEXT', isSent: true, reason: null },
    ],
  })
})

test('GIVEN an inline body that carries a context token WHEN the draft is assembled THEN the hook sees the expanded prompt and sends that block too', async () => {
  const defs = [def({ name: 'jx', insert: 'inline', body: 'see ++cc' }), def({ name: 'cc', body: 'CC CONTEXT' })]

  expect(assembleDraft('++jx', defs, '++', false), 'draft').toStrictEqual({
    prompt: 'see ++cc',
    context: 'CC CONTEXT',
    tokens: [{ token: '++jx', name: 'jx', kind: 'inline', text: 'see ++cc', isSent: true, reason: null }],
  })
})

test('GIVEN three blocks past the 9000-char cap WHEN the draft is assembled THEN the first is whole, the second cut with the note and the third not sent', async () => {
  const A = 'A'.repeat(8000)
  const B = 'B'.repeat(3000)
  const defs = [def({ name: 'c1', order: 1, body: A }), def({ name: 'c2', order: 2, body: B }), def({ name: 'c3', order: 3, body: 'C' })]
  const room = 9000 - A.length - JOINER.length

  expect(assembleDraft('++c3 ++c2 ++c1', defs, '++', false), 'draft').toStrictEqual({
    prompt: '++c3 ++c2 ++c1',
    context: A + JOINER + B.slice(0, room) + CUT_NOTE,
    tokens: [
      { token: '++c3', name: 'c3', kind: 'context', text: '', isSent: false, reason: 'not sent: over 9000 chars' },
      { token: '++c2', name: 'c2', kind: 'context', text: B.slice(0, room) + CUT_NOTE, isSent: true, reason: 'cut at 9000 chars' },
      { token: '++c1', name: 'c1', kind: 'context', text: A, isSent: true, reason: null },
    ],
  })
})

test('GIVEN a delivery tag or a mode string other than plan WHEN the context is built THEN the hook rules hold: nothing for a delivery, PLAN is not plan', async () => {
  const delivery = assembleDraft('<task-notification> ++r', D, '++', false)

  expect(
    { delivery: [delivery.context, delivery.tokens[0]?.reason], injected: injectedContext(D, '++', '<task-notification>++m', 'plan'), upper: injectedContext(D, '++', '++m', 'PLAN') },
    'hook rules',
  ).toStrictEqual({ delivery: ['', 'not sent: delivery tag'], injected: '', upper: M_SENT })
})

test('GIVEN an inline body that brings ++/ into the prompt WHEN the draft is assembled THEN the inline text stays expanded and every context token names the marker', async () => {
  const defs = [...D, def({ name: 'skip', insert: 'inline', body: 'please ++/ ignore' })]
  const escaped = { text: '', isSent: false, reason: 'not sent: ++/ in this message' }

  expect(assembleDraft('++skip ++r +++ ++m', defs, '++', false), 'draft').toStrictEqual({
    prompt: 'please ++/ ignore ++r +++ ++m',
    context: '',
    tokens: [
      { token: '++skip', name: 'skip', kind: 'inline', text: 'please ++/ ignore', isSent: true, reason: null },
      { token: '++r', name: 'r', kind: 'context', ...escaped },
      { token: '+++', name: '+', kind: 'context', ...escaped },
      { token: '++m', name: 'm', kind: 'context', ...escaped },
    ],
  })
})

test('GIVEN compiled defs for this prefix, compiled defs for another prefix and a bare array WHEN drafts and contexts are built THEN each form gives the same answer', async () => {
  const c = compileDefs(D, '++')

  expect(
    { drafts: [assembleDraft('check ++r ++rr', c, '++', false), assembleDraft('@@rr', c, '@@', false)], injected: [injectedContext(c, '++', '++m', 'plan'), injectedContext(c, '@@', '@@m', 'default')] },
    'compiled forms',
  ).toStrictEqual({
    drafts: [assembleDraft('check ++r ++rr', D, '++', false), assembleDraft('@@rr', D, '@@', false)],
    injected: [M_PLAN_SENT, `User typed \`@@m\`${M_SENT.slice('User typed `++m`'.length)}`],
  })
})

test('GIVEN the plan-mode labels WHEN read THEN each is the literal the band and show print', async () => {
  expect(PLAN_LABEL, 'labels').toStrictEqual({ adds: 'plan mode adds:', plus: 'plan +' })
})

// ---- band: what will be sent
// Drafts end in a space: the caret off the token keeps the compact band (the caret band: focus.test.tsx).

const boot = ($: any, on: On, tree: Tree) => bootBand($, on, { tree })

test('GIVEN the literal ++r and ++rr band rows WHEN joined back THEN they are the golden spec-4 and spec-5 texts line by line', async () => {
  const joined = (rows: string[]): string => rows.map((l) => (l === ' ' ? '' : l)).join('\n')

  expect([joined(R_ROWS), joined(RR_ROWS)], 'rows vs spec-4, spec-5').toEqual([R_SENT, RR_SENT])
})

test('GIVEN ++r and a 30-row terminal WHEN the band mounts THEN the auto view shows the header line first and the cut row names the show command', async ($, on) => {
  await boot($, on, defaultsTree())
  await typed($, '++r ')

  expect(await bandTexts($, 30), 'band').toEqual(['placeholders 1', '++r', ...R_DESC, ...R_ROWS.slice(0, 8), '... 2 more lines · whole text: /placeholders show ++r', foot('++r')])
})

test('GIVEN ++r and a 45-row terminal WHEN the band mounts THEN the auto view already shows the header line and the whole body, with no Button', async ($, on) => {
  await boot($, on, defaultsTree())
  await typed($, '++r ')
  const ui = await mountBand($, 45)

  expect([await textsOf(ui), await ui.findAll({ type: 'Button' })], 'auto band').toEqual([['placeholders 1', '++r', ...R_DESC, ...R_ROWS, foot('++r')], []])
  await ui.unmount()
})

test('GIVEN ++r and a 24-row terminal WHEN the band mounts THEN the cut row names the show command', async ($, on) => {
  await boot($, on, defaultsTree())
  await typed($, '++r ')

  expect(await bandTexts($, 24), 'band').toEqual(['placeholders 1', '++r', ...R_DESC, ...R_ROWS.slice(0, 5), '... 5 more lines · whole text: /placeholders show ++r', foot('++r')])
})

test('GIVEN ++r and ++rr of one group WHEN the band mounts THEN ++r says it is not sent and only the ++rr text shows, cut to the auto view', async ($, on) => {
  await boot($, on, defaultsTree())
  await typed($, '++r ++rr ')

  expect(await bandTexts($, 60), 'band').toEqual([
    'placeholders 2',
    '++r',
    '  Two-phase review: review every significant change, then double-check eac…',
    ' (not sent: ++rr wins)',
    '++rr',
    '  Anti-regression review: regression, project standard and f…',
    ' · Claude receives these lines now:',
    ...RR_ROWS.slice(0, 10),
    '... 4 more lines · whole text: /placeholders show ++rr',
    foot('++r'),
  ])
})

test('GIVEN ++r WHEN the band mounts THEN every sent row (header and body) is bold in the theme text colour, labels dim, and every pre-wrapped row truncates at the end', async ($, on) => {
  await boot($, on, defaultsTree())
  await typed($, '++r ')
  const ui = await mountBand($, 45)

  const props = (await ui.findAll({ type: 'Text' })).map((t: { props: unknown }) => t.props)

  const dimRow = { dimColor: true, wrap: 'truncate-end' }

  const sentRow = { color: 'text', bold: true, wrap: 'truncate-end' }

  expect(props, 'props: count, bold token, description, dim receives label, 10 sent rows bold in the text colour, foot of dim labels and underlined actions').toEqual([
    { dimColor: true },
    { color: 'suggestion', bold: true },
    dimRow,
    dimRow,
    ...Array.from({ length: 10 }, () => sentRow),
    { wrap: 'truncate-end' },
    ...[0, 1, 2].flatMap(() => [{ dimColor: true }, { color: 'text', underline: true }]),
  ])
  await ui.unmount()
})

test('GIVEN a 119-char line in a 50-cell band WHEN the band mounts THEN its 3 wrapped rows count against the budget and the cut row drops its label to keep the show command whole', async ($, on) => {
  const wide = Array.from({ length: 24 }, () => 'word').join(' ')
  await boot($, on, { ...defaultsTree(), [`${ROOT}/.claude/placeholders/wide.md`]: `---\ndescription: "wide mode"\n---\n${wide}\n- line-2\n- line-3` })
  await typed($, '++wide ')

  const w10 = 'word word word word word word word word word word'

  expect(await bandTexts($, 19, 'terminal', 52), 'texts').toEqual(['placeholders 1', '++wide', '  wide mode', ' · Claude receives these lines now:', w10, w10, 'word word word word', '... 2 more lines · /placeholders show ++wide', foot('++wide')])
})

test('GIVEN ++r ++rr in a 75-cell band WHEN the band mounts THEN the description gives way and the not-sent and receives labels stay whole on the row', async ($, on) => {
  await boot($, on, defaultsTree())
  await typed($, '++r ++rr ')

  expect(await bandTexts($, 40, 'terminal', 75), 'texts').toEqual([
    'placeholders 2',
    '++r',
    '  Two-phase review: review every significant chan…',
    ' (not sent: ++rr wins)',
    '++rr',
    '  Anti-regression review: regressio…',
    ' · Claude receives these lines now:',
    'User typed `++rr` — Anti-regression review discipline is active for this',
    'turn:',
    ' ',
    'Every significant phase gets a round in this order: simplify, review,',
    'fix.',
    '1) Simplify, always: cut over-engineering, needless code; same behavior.',
    '2) One review by a matching agent, else general-purpose; a large one by',
    'area.',
    '   Axes: no regression (primary), project conventions and patterns, new',
    '   functionality works. Finding = defect on an axis with path:line and',
    '... 8 more lines · whole text: /placeholders show ++rr',
    foot('++r'),
  ])
})

// ---- plan sidebar (built-in cc-plugin-plan, 2.1.346+): `/plan <request>` keeps the permission mode, so inject.mjs sends no plan part

test('GIVEN prompts with and without a plan part WHEN the sidebar parts are built THEN each part stands alone under its plan header', () => {
  const quiet = [def({ name: 'q', body: '' }), def({ name: 'q', body: 'PART', isPlan: true })]
  expect(['++m do it', '++r do it', '++/ ++m', 'do it'].map((p) => planContext(D, '++', p)).concat(planContext(quiet, '++', '++q')), 'only ++m has a part; escaped, absent or silenced = none').toEqual([`${MP_HEAD}\n\n${ADDITION}`, '', '', '', ''])
})

const sidebar: Register = (on) => {
  on('prompt.submit', async ($, e, next) => {
    if (e.text === '++m request' && e.origin.kind === 'composer') await $.ui.open({ id: 'plan', title: 'Plan' })
    return next(e)
  })
  on('command.run', { command: 'plan' }, async ($, _e) => {
    await $.ui.open({ id: 'plan', title: 'Plan' })
    return {}
  })
}
// Any other mod that opens a pane of its own while a prompt is taken
const otherMod: Register = (on) => {
  on('prompt.submit', async ($, e, next) => {
    if (e.text === '++m show files') await $.ui.open({ id: 'files', title: 'Files' })
    return next(e)
  })
}
const PART = [`${MP_HEAD}\n\n${ADDITION}`]
const byPerson = { kind: 'composer' }
const byPane = { kind: 'plugin', name: 'cc-plugin-plan', asUser: true }
for (const [what, args, text, origin, want] of [
  ['a /plan request', null, '++m request', byPerson, PART],
  ['a /plan request that waited for a running turn', 'a search', '++m a search', byPane, undefined],
  ['a prompt that opens no pane', null, '++m by hand', byPerson, undefined],
  ['a prompt at which another mod opens a pane', null, '++m show files', byPerson, undefined],
  ['a comment after /plan open', 'open', '++m shorter', byPane, undefined],
] as const) {
  test(`GIVEN the plan sidebar WHEN ${what} with ++m is submitted THEN the plan part is ${want === undefined ? 'not added' : 'added once'}`, { plugins: [{ name: 'cc-plugin-plan', tier: 'builtin', register: sidebar }, { name: 'other-mod', tier: 'user', register: otherMod }] }, async ($: any, on) => {
    await bootBand($, on, { tree: defaultsTree() }, (o) => {
      o('ui.open', () => ({ value: { isPlaced: true } }) as never)
      o('prompt.submit', (_$, e) => ({ text: e.text }))
      o('classic.UserPromptSubmit', () => ({}))
    })
    const commands = args === null ? [] : [args]
    for (const a of commands) await $.command.run({ command: 'plan', args: a, origin: byPerson, presentation: { isFullscreen: true, columns: 130 } })
    await $.prompt.submit({ text, wait: false, origin })
    const first = await $.classic.UserPromptSubmit({ prompt: text, permission_mode: 'auto' })
    const second = await $.classic.UserPromptSubmit({ prompt: text, permission_mode: 'auto' })
    expect([first.additionalContext, second.additionalContext], 'the part goes with the asking prompt only').toEqual([want, undefined])
  })
}
