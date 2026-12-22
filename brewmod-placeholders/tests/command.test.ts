import { test, expect, mock } from 'claude-code/testing'
import { block, definitionFile, handoffText, listTool, normalizeName, removeTool, saveTool, type CmdIo } from '../hooks/lib/command'
import { register } from '../hooks/register'
import { CFG, PLUG, ROOT, ROOTS, TOOL, boot, cmdRig, regOf, run, wireAll, type Rig, type RigOpts, type Tree, type WireOpts } from './layer-io'

const P_DIR = `${ROOT}/.claude/placeholders`
const G_DIR = `${CFG}/placeholders`
const P_LEGACY = `${ROOT}/.claude/brewtools/manager/prompts`

const fm = (fields: string, body: string): string => `---\n${fields}\n---\n${body}`
const defaults = (): Tree => ({
  [`${PLUG}/placeholders/m.md`]: fm('name: "m"\ndescription: "Manager mode"\nlegacy: full', 'MGR'),
  [`${PLUG}/placeholders/m.plan.md`]: fm('name: "m"\ndescription: "Manager plan"\nplan: add\nlegacy: planmode', 'MGR+PLAN'),
  [`${PLUG}/placeholders/a.md`]: fm('name: "a"\ndescription: "Architect"\nlegacy: architect', 'ARCH'),
})

// The command tests' small defaults (m, its plan part, a) under the extra files.
const rig = (extra: Tree, opts: RigOpts = {}): Rig => cmdRig({ ...defaults(), ...extra }, opts)

// ---- block

test('GIVEN a backtick run in the lines WHEN a block is built THEN the fence is longer than the run', async () => {
  expect(block('h', ['x ```` y'], ['f']), 'block').toBe(['h', '`````', 'x ```` y', '`````', 'f'].join('\n'))
})

// ---- hand-off text and tool descriptions

test('GIVEN a request without a scope WHEN the hand-off text is built THEN it is four short lines naming the request, the ask-first rule, the scope rule and the tools', async () => {
  expect(handoffText('I want one for release checklists', '++'), 'hand-off').toBe(
    `Placeholder helper. My request: <request>I want one for release checklists</request>\nAsk first: no save_placeholder or remove_placeholder call before I answered your one AskUserQuestion about that exact change in this turn, even if my request is explicit (only a remove of a name with files: none skips it).\nScope: not given; infer it from my words outside the placeholder text, else ask "Where to save?" in the same dialog, Global first; a change keeps its layer, a remove uses the layer that holds it.\nUse the ${TOOL}* tools (list_placeholders first); a placeholder is inserted into prompts as ++name (not in this message: ++/).`,
  )
})

// ---- normalizeName, definitionFile

test('GIVEN names WHEN normalized THEN words, symbol runs and .plan stems pass lowercased, everything else is null', async () => {
  expect(['Rel_1', '+++', 'm.plan', '../x', 'a b', '', 'x'.repeat(33), '.plan'].map(normalizeName), 'normalized').toEqual(['rel_1', '+++', 'm.plan', null, null, null, null, null])
})

test('GIVEN a description with quotes and a plain text WHEN the file is built THEN front matter and body come back exactly', async () => {
  expect(definitionFile('Say "hi"', ' hello \n'), 'file').toBe('---\ndescription: "Say \\"hi\\""\n---\nhello\n')
})

test('GIVEN plan add WHEN the file is built THEN the plan line follows the description and no when line is written', async () => {
  expect(definitionFile('d', 'T', 'add'), 'file').toBe('---\ndescription: "d"\nplan: add\n---\nT\n')
})

test('GIVEN a fence marker or empty text WHEN the file is built THEN it is refused (a fence pair reads back as its inside)', async () => {
  expect([definitionFile('d', 'a\n```\nb\n```\nc'), definitionFile('d', '  ')], 'files').toEqual([null, null])
})

// ---- list tool

test('GIVEN the defaults WHEN the list tool runs THEN one entry per name prints layer, files, plan kind, description, text and plan-mode text', async () => {
  const r = rig({})

  const out = await listTool(r.io, ROOTS, await regOf(r), '++')

  expect(out, 'list').toEqual({
    text: '## ++a · layer: plugin · files: none · plan: none · Architect\nARCH\n\n## ++m · layer: plugin · files: none · plan: add · Manager mode\nMGR\n### plan mode adds · layer: plugin\nMGR+PLAN',
    registry: null,
  })
})

// ---- save tool

test('GIVEN a new name WHEN save runs THEN the project file holds front matter and body and the registry knows it', async () => {
  const r = rig({})

  const out = await saveTool(r.io, ROOTS, { name: '++Rel', description: 'Release checklist', text: 'Check the notes.', scope: 'project' }, '++')

  expect([out.text, r.writes, out.registry?.defs.map((d) => d.name)], 'text, writes, names').toEqual([
    'saved ++rel (project): .claude/placeholders/rel.md',
    [[`${P_DIR}/rel.md`, '---\ndescription: "Release checklist"\n---\nCheck the notes.\n']],
    ['a', 'm', 'm', 'rel'],
  ])
})

test('GIVEN a plugin default WHEN save changes it THEN an own-layer override is written and wins', async () => {
  const r = rig({})

  const out = await saveTool(r.io, ROOTS, { name: 'a', description: 'Architect v2', text: 'NEW ARCH', scope: 'project' })

  expect([out.registry?.defs.find((d) => d.name === 'a'), out.registry?.sources.get('a')], 'effective def and layer').toEqual([
    { name: 'a', body: 'NEW ARCH', insert: 'context', order: 100, priority: 0, header: '', legacy: 'architect', description: 'Architect v2', isPlan: false },
    'project',
  ])
})

test('GIVEN texts that hold the path of the plugin folder WHEN save runs THEN both files hold {plugin_root} and the registry the path', async () => {
  const r = rig({})

  const out = await saveTool(r.io, ROOTS, { name: 'x', description: 'd', text: `run ${PLUG}/a`, planText: `plan ${PLUG}/b`, scope: 'project' })

  expect([r.writes.map(([, raw]) => raw.split('---\n')[2]), out.registry?.defs.filter((d) => d.name === 'x').map((d) => d.body)], 'saved bodies, loaded bodies').toEqual([
    ['run {plugin_root}/a\n', 'plan {plugin_root}/b\n'],
    [`run ${PLUG}/a`, `plan ${PLUG}/b`],
  ])
})

test('GIVEN a global file shadowed by a project file WHEN save runs with scope global THEN the note names the winning layer', async () => {
  const r = rig({ [`${P_DIR}/x.md`]: 'PX' })

  const out = await saveTool(r.io, ROOTS, { name: 'x', description: 'd', text: 'GX', scope: 'global' })

  expect(out.text, 'text').toBe(`saved ++x (global): ${G_DIR}/x.md; note: the project layer wins over global`)
})

test('GIVEN a .plan name without a normal text anywhere WHEN save runs THEN it is refused like a planText-only save and nothing is written', async () => {
  const r = rig({ [`${P_DIR}/orph.plan.md`]: fm('plan: add', 'OLD ORPHAN') })

  const outs = [
    await saveTool(r.io, ROOTS, { name: 'rel.plan', description: 'Plan release', text: 'PLAN IT', scope: 'project' }),
    await saveTool(r.io, ROOTS, { name: 'orph.plan', description: 'd', text: 'NEW', scope: 'project' }),
    await saveTool(r.io, ROOTS, { name: 'orph', description: 'd', planText: 'NEW', scope: 'project' }),
  ]

  expect({ outs, writes: r.writes }, 'results and writes').toEqual({
    outs: [
      { text: '++rel has no text yet: save name rel with text and planText', registry: null, isError: true },
      { text: '++orph has no text yet: save name orph with text and planText', registry: null, isError: true },
      { text: '++orph has no text yet: send text too', registry: null, isError: true },
    ],
    writes: [],
  })
})

test('GIVEN db.md WHEN save runs with the name db.plan THEN db.plan.md gets plan: add and the reply names the plan-mode part of ++db', async () => {
  const r = rig({ [`${P_DIR}/db.md`]: 'DB' })

  const out = await saveTool(r.io, ROOTS, { name: 'db.plan', description: 'Db plan', text: 'STEPS', scope: 'project' })

  expect([out.text, r.writes, out.registry?.issues], 'text, writes, issues').toEqual([
    'saved the plan-mode part of ++db (project): .claude/placeholders/db.plan.md',
    [[`${P_DIR}/db.plan.md`, '---\ndescription: "Db plan"\nplan: add\n---\nSTEPS\n']],
    [],
  ])
})

test('GIVEN an inline normal text WHEN save runs with the name x.plan THEN it is refused as needing a context text', async () => {
  const r = rig({ [`${P_DIR}/x.md`]: fm('insert: inline', 'X') })

  const out = await saveTool(r.io, ROOTS, { name: 'x.plan', description: 'd', text: 'P', scope: 'project' })

  expect([out, r.writes], 'result and writes').toEqual([{ text: 'a plan-mode part needs a normal text that is not inline', registry: null, isError: true }, []])
})

test('GIVEN a stale when argument WHEN save runs THEN it is ignored and the file has no when line', async () => {
  const r = rig({})

  const out = await saveTool(r.io, ROOTS, { name: 'ok', description: 'd', text: 'T', when: 'never', scope: 'project' } as never)

  expect([out.text, out.isError, r.writes], 'text, flag, writes').toEqual(['saved ++ok (project): .claude/placeholders/ok.md', undefined, [[`${P_DIR}/ok.md`, '---\ndescription: "d"\n---\nT\n']]])
})

test('GIVEN bad input WHEN save runs THEN a readable error comes back and nothing is written', async () => {
  const r = rig({})
  const bad = [
    await saveTool(r.io, ROOTS, { name: '../x', description: 'd', text: 'T', scope: 'project' }),
    await saveTool(r.io, ROOTS, { name: 'ok', description: 'd', text: '  ', scope: 'project' }),
    await saveTool(r.io, ROOTS, { name: 'ok', description: '', text: 'T', scope: 'project' }),
    await saveTool(r.io, ROOTS, { name: 'ok', description: 'd', text: 'T', scope: 'team' }),
    await saveTool(r.io, ROOTS, { name: 'ok', description: 'd', text: 'a\n```\nb\n```\nc', scope: 'project' }),
    await saveTool(r.io, { pluginRoot: PLUG, configDir: CFG }, { name: 'ok', description: 'd', text: 'T', scope: 'project' }),
    await saveTool(r.io, ROOTS, { name: 'ok', description: 'd', text: 'T' }),
  ]

  expect([bad.map((b) => b.text), bad.map((b) => b.isError), r.writes], 'errors, flags, writes').toEqual([
    [
      'bad name: use lowercase letters, digits, underscore (1-32) or punctuation only, optional .plan suffix',
      'text is empty',
      'description is empty',
      "scope must be 'project' or 'global'",
      'that text holds a ``` or ~~~ fence marker or opens with a --- line, which the definition format cannot carry',
      'no project root for this session',
      "scope is required: 'global' or 'project'",
    ],
    [true, true, true, true, true, true, true],
    [],
  ])
})

test('GIVEN roots without a config dir WHEN save runs with scope global THEN it is refused and nothing is written', async () => {
  const r = rig({})

  const out = await saveTool(r.io, { pluginRoot: PLUG, root: ROOT }, { name: 'ok', description: 'd', text: 'T', scope: 'global' })

  expect({ out, writes: r.writes }, 'result and writes').toEqual({ out: { text: 'no config directory (CLAUDE_CONFIG_DIR and HOME are unset)', registry: null, isError: true }, writes: [] })
})

test('GIVEN an existing symlink or directory under the target name WHEN save runs THEN it is refused and nothing is written', async () => {
  const r = rig({ [`${P_DIR}/ln.md`]: { raw: 'L', isLink: true }, [`${P_DIR}/dr.md/inner.md`]: 'D' })

  const outs = [await saveTool(r.io, ROOTS, { name: 'ln', description: 'd', text: 'T', scope: 'project' }), await saveTool(r.io, ROOTS, { name: 'DR', description: 'd', text: 'T', scope: 'project' })]

  expect([outs.map((o) => o.text), outs.map((o) => o.isError), r.writes], 'texts, flags, writes').toEqual([
    [`refused, ${P_DIR}/ln.md is not a plain file`, `refused, ${P_DIR}/dr.md is not a plain file`],
    [true, true],
    [],
  ])
})

test('GIVEN a write that fails WHEN save runs THEN the failure text comes back and the registry stays null', async () => {
  const r = rig({})
  const broken: CmdIo = { ...r.io, write: async () => Promise.reject(new Error('EROFS')) }

  const out = await saveTool(broken, ROOTS, { name: 'x', description: 'd', text: 'T', scope: 'project' })

  expect(out, 'result').toEqual({ text: 'failed: EROFS', registry: null, isError: true })
})

// ---- remove tool

test('GIVEN a global own file WHEN remove runs with scope global THEN that file goes', async () => {
  const r = rig({ [`${G_DIR}/g.md`]: 'G' })

  const out = await removeTool(r.io, ROOTS, { name: '++g', scope: 'global' }, '++')

  expect([out.text, r.removed], 'text and removed').toEqual([`removed ++g (global): ${G_DIR}/g.md · ++g is no longer defined`, [`${G_DIR}/g.md`]])
})

test('GIVEN a default, a legacy file, a file in the other layer and an unknown name WHEN remove runs THEN each is refused and nothing is removed', async () => {
  const r = rig({ [`${P_LEGACY}/full.md`]: 'L', [`${G_DIR}/a.md`]: 'GA' })
  const outs = [
    await removeTool(r.io, ROOTS, { name: 'm.plan' }),
    await removeTool(r.io, ROOTS, { name: 'm' }),
    await removeTool(r.io, ROOTS, { name: 'a', scope: 'project' }),
    await removeTool(r.io, ROOTS, { name: 'nope' }),
    await removeTool(r.io, ROOTS, { name: 'x y' }),
  ]

  expect([outs.map((o) => o.text), r.removed], 'texts and removed').toEqual([
    [
      '++m is built in and cannot be removed · change what it sends: /placeholders change ++m ...',
      `++m comes from a brewtools file (${P_LEGACY}/full.md) · delete it by hand if you no longer need it`,
      '++a has no project file; it is in the global layer',
      'unknown placeholder ++nope',
      'bad name',
    ],
    [],
  ])
})

test('GIVEN both parts in project and no other normal text WHEN remove runs with part normal THEN it is refused, since the plan part would be sent in every mode, and nothing is removed', async () => {
  const r = rig({ [`${P_DIR}/db.md`]: 'DB', [`${P_DIR}/db.plan.md`]: fm('plan: add', 'STEPS') })

  const out = await removeTool(r.io, ROOTS, { name: 'db', part: 'normal' })

  expect({ out, removed: r.removed }, 'result and removed').toEqual({
    out: {
      text: 'removing only the normal text of ++db would leave its plan-mode part alone, and that part would then be sent in every mode · remove both parts (part all), or change the normal text instead',
      registry: null,
      isError: true,
    },
    removed: [],
  })
})

test('GIVEN a global db.md under a project db.md and db.plan.md WHEN remove runs with part normal THEN the project normal file goes and the global text is served', async () => {
  const r = rig({ [`${G_DIR}/db.md`]: 'GDB', [`${P_DIR}/db.md`]: 'DB', [`${P_DIR}/db.plan.md`]: fm('plan: add', 'STEPS') })

  const out = await removeTool(r.io, ROOTS, { name: 'db', part: 'normal', scope: 'project' })

  expect({ text: out.text, removed: r.removed }, 'text and removed').toEqual({
    text: 'removed ++db (project): .claude/placeholders/db.md · the global ++db is served now',
    removed: [`${P_DIR}/db.md`],
  })
})

test('GIVEN a project db.md and a global db.plan.md WHEN remove runs on the project layer THEN the reply says the plan-mode part is now sent in every mode', async () => {
  const r = rig({ [`${G_DIR}/db.plan.md`]: fm('plan: add', 'STEPS'), [`${P_DIR}/db.md`]: 'DB' })

  const out = await removeTool(r.io, ROOTS, { name: 'db', scope: 'project' })

  expect({ text: out.text, removed: r.removed, issues: out.registry?.issues }, 'text, removed, issues').toEqual({
    text: 'removed ++db (project): .claude/placeholders/db.md · its plan-mode part is now sent in every mode',
    removed: [`${P_DIR}/db.md`],
    issues: ['global/db.plan.md: no db.md; sent in every mode'],
  })
})

test('GIVEN an invalid part or scope WHEN remove runs THEN each is refused with its own text and nothing is removed', async () => {
  const r = rig({ [`${P_DIR}/db.md`]: 'DB' })

  const outs = [await removeTool(r.io, ROOTS, { name: 'db', part: 'both' }), await removeTool(r.io, ROOTS, { name: 'db', scope: 'team' })]

  expect({ outs, removed: r.removed }, 'results and removed').toEqual({
    outs: [
      { text: "part must be 'all', 'normal' or 'plan'", registry: null, isError: true },
      { text: "scope must be 'project' or 'global'", registry: null, isError: true },
    ],
    removed: [],
  })
})

test('GIVEN a real path outside the own dir or a symlink WHEN remove runs THEN it is refused and rm never runs', async () => {
  const tree = { [`${P_DIR}/a.md`]: 'MINE', [`${P_DIR}/b.md`]: 'B' }
  const escape = rig(tree, { real: { [`${P_DIR}/a.md`]: '/outside/a.md' } })
  const link = rig(tree, { links: [`${P_DIR}/b.md`] })

  const a = await removeTool(escape.io, ROOTS, { name: 'a' })
  const b = await removeTool(link.io, ROOTS, { name: 'b' })

  expect([a.text, b.text, escape.removed, link.removed], 'texts and removed').toEqual([`refused, ${P_DIR}/a.md is not a plain file inside ${P_DIR}`, `refused, ${P_DIR}/b.md is not a plain file inside ${P_DIR}`, [], []])
})

test('GIVEN an rm that exits non-zero WHEN remove runs THEN the failure text comes back', async () => {
  const r = rig({ [`${P_DIR}/a.md`]: 'MINE' }, { rmExit: 1, rmErr: 'busy\n' })

  const out = await removeTool(r.io, ROOTS, { name: 'a' })

  expect(out, 'result').toEqual({ text: 'rm failed (exit 1): busy', registry: null, isError: true })
})

// ---- through the hooks: registration, command.run, tool.call

const lines = (t: string | undefined): string[] => (t ?? '').split('\n')

test('GIVEN a started session WHEN session.start runs THEN the command and the four tools are registered', async ($, on) => {
  const ops = wireAll(on, { ...defaults() })

  await boot($)

  expect([ops.cmds, ops.tools.map((t: any) => [t.name, t.isDeferred])], 'command and tools').toEqual([
    [{ name: 'placeholders', description: 'Show, list or explain your placeholders; or say in any words what to add, change or remove', argumentHint: '[show ++<names> | list | help | any words]' }],
    [['list_placeholders', undefined], ['save_placeholder', undefined], ['remove_placeholder', undefined], ['placeholders_help', undefined]],
  ])
})

test('GIVEN prefix @@ WHEN session.start registers the command and the tools THEN every token they name uses @@ and none uses ++', { options: { prefix: '@@' } }, async ($, on) => {
  const ops = wireAll(on, { ...defaults() })

  await boot($)
  const rules = ((await $.tool.call({ tool: `${TOOL}list_placeholders` } as never)).text ?? '').split('\n\n').at(-1) ?? ''

  expect(
    {
      hint: (ops.cmds[0] as any)?.argumentHint,
      counts: [...ops.tools.map((t: any) => [t.name, t.description]), ['list rules', rules]].map(([n, d]) => [n, d.split('++').length - 1, d.split('@@').length - 1]),
      question: rules.match(/"Save \S+ as drafted\?"/)?.[0] ?? null,
    },
    'prefixed specs',
  ).toEqual({
    hint: '[show @@<names> | list | help | any words]',
    counts: [['list_placeholders', 0, 2], ['save_placeholder', 0, 1], ['remove_placeholder', 0, 1], ['placeholders_help', 0, 4], ['list rules', 0, 7]],
    question: '"Save @@<name> as drafted?"',
  })
})

test('GIVEN a tool registration that is refused WHEN session.start runs THEN the session still starts', async ($, on) => {
  wireAll(on, { ...defaults() }, { denyTools: true })

  const out = await boot($)

  expect(out, 'session.start result').toEqual({ cwd: ROOT })
})

test('GIVEN no args WHEN command.run runs THEN the status comes back and nothing is handed off', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const ops = wireAll(on, { ...defaults() })
  await boot($)

  const out = await run($, '')
  await clock.advance(1000)

  expect([lines(out.text)[0], ops.submits], 'head and submits').toEqual(['2 placeholders · type ++name anywhere in a prompt', []])
})

const REQUEST = 'I want one for release checklists'
const REFUSED = 'nothing was done: a change is confirmed in a dialog, and this run cannot open one · in claude -p leave out /placeholders, name global or project and add "save it without asking"'
const handed = { head: ['asking Claude to help with your placeholder ...', '2 placeholders · type ++name anywhere in a prompt'], code: undefined, early: 0, texts: [handoffText(REQUEST, '++')] }
const askers = [
  { who: 'an open session', isInteractive: true, noDialog: true, want: handed },
  { who: 'a host that can open a dialog', isInteractive: false, noDialog: false, want: handed },
  { who: 'plain claude -p', isInteractive: false, noDialog: true, want: { head: [REFUSED], code: 1, early: 0, texts: [] as string[] } },
]
for (const { who, isInteractive, noDialog, want } of askers) {
  test(`GIVEN ${who} WHEN command.run gets a request THEN ${want.code === 1 ? 'it refuses with exit code 1 and submits nothing' : 'the ack returns and the hand-off is submitted as the user after 250 ms'}`, async ($, on) => {
    const clock = mock.clock(on, { now: 0 })
    const ops = wireAll(on, { ...defaults() }, { noDialog })
    await $.session.start({ cwd: ROOT, surface: null, isInteractive })

    const out = await run($, REQUEST)
    const early = ops.submits.length
    await clock.advance(250)

    expect({ head: lines(out.text).slice(0, 2), code: out.exitCode, early, texts: ops.submits.map((x) => x.text), origins: ops.submits.map((x) => x.origin) }, who).toEqual({
      ...want,
      origins: want.texts.map(() => ({ kind: 'plugin', name: 'brewmod-placeholders', asUser: true })),
    })
  })
}

// `code` = what a run without a terminal ends with; an open session gets the same text and no code.
const ends: { args: string; first: string; code?: 1; opts?: WireOpts }[] = [
  { args: 'add ++db: use staging', first: '2 placeholders · type ++name anywhere in a prompt', code: 1, opts: { denyTools: true } },
  { args: 'show ++zz', first: '++zz · full text as sent · plan mode off', code: 1 },
  { args: 'show ++a ++zz', first: '++a, ++zz · full text as sent · plan mode off', code: 1 },
  { args: 'list', first: 'failed: brewmod-placeholders: $.fs.exists: EACCES', code: 1, opts: { fail: 'exists' } },
  { args: 'show ++a', first: '++a · full text as sent · plan mode off' },
  { args: 'list', first: '2 placeholders · full text as sent · plan mode off' },
  { args: '', first: '2 placeholders · type ++name anywhere in a prompt' },
  { args: 'help', first: 'placeholders help · a placeholder is a short token (++name) that adds saved text to your prompt' },
]
for (const { args, first, code, opts } of ends) {
  test(`GIVEN an open session and a run without a terminal WHEN "/placeholders ${args}" runs${opts === undefined ? '' : ` with ${JSON.stringify(opts)}`} THEN the text is one and only the run without a terminal gets the exit code`, async ($, on) => {
    mock.clock(on, { now: 0 })
    wireAll(on, { ...defaults() }, opts)
    const answer = async (isInteractive: boolean) => {
      await $.session.start({ cwd: ROOT, surface: null, isInteractive })
      return run($, args)
    }

    const open = await answer(true)
    const alone = await answer(false)

    expect({ first: lines(open.text)[0], open: open.exitCode, alone: { text: alone.text, exitCode: alone.exitCode } }, args).toEqual({ first, open: undefined, alone: { text: open.text, exitCode: code } })
  })
}

test('GIVEN a text that starts with a removed subcommand WHEN command.run runs THEN it goes to the model too', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const ops = wireAll(on, { ...defaults() })
  await boot($)

  await run($, 'rm a')
  await clock.advance(250)

  expect(ops.submits.map((s: any) => s.text), 'submitted').toEqual([handoffText('rm a', '++')])
})

test('GIVEN a submit that is refused WHEN the hand-off fires THEN the text is put into the prompt box instead', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const ops = wireAll(on, { ...defaults() }, { denySubmit: true })
  await boot($)

  await run($, 'x')
  await clock.advance(250)

  expect(ops.fills, 'fills').toEqual([{ text: handoffText('x', '++'), mode: 'replace', origin: { kind: 'plugin', name: 'brewmod-placeholders' } }])
})

test('GIVEN no tools on this build WHEN command.run gets a request THEN the status and the version note come back and nothing is submitted', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const ops = wireAll(on, { ...defaults() }, { denyTools: true })
  await boot($)

  const out = await run($, 'I want one')
  await clock.advance(1000)

  expect([lines(out.text).slice(-1), ops.submits], 'last line and submits').toEqual([['changing placeholders by words needs Claude Code 2.1.333+ · meanwhile: edit the <name>.md files by hand'], []])
})

test('GIVEN the save tool called by the model WHEN the hook answers THEN the file is written, the text returns and the typeahead knows the name', async ($, on) => {
  const ops = wireAll(on, { ...defaults() })
  on('prompt.autocomplete', () => ({ suggestions: [] }))
  await boot($)
  const ask = () => ($.prompt as any).autocomplete({ text: '++fr', cursor: 4, token: '++fr', start: 0 })

  const before = await ask()
  const out = await $.tool.call({ tool: `${TOOL}save_placeholder`, name: 'fresh', description: 'Fresh one', text: 'hello there', scope: 'project' } as never)
  const after = await ask()

  expect([before, out.text, ops.writes, after], 'typeahead before, text, writes, typeahead after').toEqual([
    { suggestions: [] },
    'saved ++fresh (project): .claude/placeholders/fresh.md',
    [[`${P_DIR}/fresh.md`, '---\ndescription: "Fresh one"\n---\nhello there\n']],
    { suggestions: [{ text: '++fresh ', label: '++fresh', description: 'Fresh one' }] },
  ])
})

test('GIVEN the config dir under HOME WHEN the model saves global and project and removes the global one THEN the lines show ~ and the project-relative path, the files use absolute ones', async ($, on) => {
  const ops = wireAll(on, { ...defaults() }, { env: { HOME: '/home/u' } })
  await boot($)
  const tool = (name: string, input: object) => $.tool.call({ tool: `${TOOL}${name}`, ...input } as never)

  const texts = [
    (await tool('save_placeholder', { name: 'db', description: 'Staging DB', text: 'use the staging DB', scope: 'global' })).text,
    (await tool('save_placeholder', { name: 'lint', description: 'Lint first', text: 'run the linter', scope: 'project' })).text,
    (await tool('remove_placeholder', { name: 'db' })).text,
  ]

  expect({ texts, writes: ops.writes.map((w) => w[0]), ran: ops.ran }, 'shown and real paths').toEqual({
    texts: [
      'saved ++db (global): ~/.claude/placeholders/db.md',
      'saved ++lint (project): .claude/placeholders/lint.md',
      'removed ++db (global): ~/.claude/placeholders/db.md · ++db is no longer defined',
    ],
    writes: ['/home/u/.claude/placeholders/db.md', `${P_DIR}/lint.md`],
    ran: [['rm', '--', '/home/u/.claude/placeholders/db.md']],
  })
})

test('GIVEN the list tool called by the model WHEN the hook answers THEN the effective placeholders come back', async ($, on) => {
  wireAll(on, { ...defaults() })
  await boot($)

  const out = await $.tool.call({ tool: `${TOOL}list_placeholders` } as never)

  expect((out.text ?? '').split('\n\n')[0], 'first entry').toBe('## ++a · layer: plugin · files: none · plan: none · Architect\nARCH')
})

test('GIVEN the file system denies a call WHEN command.run runs THEN the catch handler answers readable text', async ($, on) => {
  wireAll(on, { ...defaults() }, { fail: 'exists' })

  const out = await run($, '')

  expect(out.text, 'failure text').toBe('failed: brewmod-placeholders: $.fs.exists: EACCES')
})

test('GIVEN the module WHEN it registers its hooks THEN command.run has one registration and none for /plan', () => {
  const seen: unknown[][] = []
  const on = (event: string, matcher: unknown) => (seen.push([event, matcher]), { catch: () => undefined })
  register(on as never, {} as never)
  expect(seen.filter(([event]) => event === 'command.run'), 'a second one loses the own command from the prompt history, one on /plan loses that line (2.1.354)').toEqual([['command.run', { command: 'placeholders' }]])
})
