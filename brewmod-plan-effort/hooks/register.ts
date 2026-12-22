// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

import type { Register } from 'claude-code'

const RANK = ['low', 'medium', 'high', 'xhigh', 'max'] as const
const LEVELS = ['medium', 'high', 'xhigh', 'max'] as const
const NONE = 'none'
const USAGE = '/plan-effort <level>   set the plan-mode effort\n/plan-effort           show this status'
const HEADLESS = 'plan effort: cannot set it here (no /config row, e.g. under -p) · set: /config in an interactive session, or settings.json pluginConfigs'
const HELP = 'help · in plan mode, a message below the plan effort is sent at it, and newer models keep it to the end of that turn; with the plan sidebar, the turn that /plan <request> starts; never lowered; subagents and the session effort setting are left alone'
const session = { plugin: 'brewmod-plan-effort', key: 'session' } as const
const toastedAt = { plugin: 'brewmod-plan-effort', key: 'toastedAt' } as const
const raised = { plugin: 'brewmod-plan-effort', key: 'raised' } as const
// Permission mode as the engine holds it (2.1.333+), Team seats included; `version` changes with every mode change
const engineMode = { plugin: 'engine', key: 'mode' } as const
// Turn that writes a plan for the sidebar; '' = none
const planTurn = { plugin: 'brewmod-plan-effort', key: 'planTurn' } as const
// Built-in mod of the plan sidebar (2.1.346+): with it `/plan <request>` keeps the permission mode, so the mode alone misses that turn
const SIDEBAR = 'cc-plugin-plan'
const SIDEBAR_NOTE = ' (plan sidebar: only the turn that /plan <request> starts is raised)'
const NO_MODE = 'unknown (needs Claude Code 2.1.333+)'
const rank = (v: unknown): number => RANK.findIndex((r) => r === v)

// Pure: why a non-level session effort is never raised
const noLevel = (s: string): string => (s === NONE ? 'model takes no effort level' : `${s} is not an effort level`)

type Visit = { id: string; label: 'plan mode' | 'plan'; span: 'mode' | 'turn' }

// Pure: the planning under way: a visit to plan mode, or one sidebar turn; undefined = none
const visitOf = (mode: { value?: unknown; version: number } | undefined, turn: string | undefined): Visit | undefined =>
  mode?.value === 'plan' ? { id: String(mode.version), label: 'plan mode', span: 'mode' } : turn ? { id: turn, label: 'plan', span: 'turn' } : undefined

// Pure: the row above the prompt; undefined = no row
const rowText = (visit: Visit | undefined, planEffort: string, sess: string | undefined, mark: string | undefined): string | undefined => {
  if (visit === undefined || sess === undefined) return undefined
  const have = rank(sess)
  if (have < 0) return `${visit.label} · effort not raised: ${noLevel(sess)}`
  if (have >= rank(planEffort)) return `${visit.label} · effort ${sess}, already >= ${planEffort}`
  return `${visit.label} · effort ${planEffort} ${mark === `${visit.id} ${planEffort}` ? `for this ${visit.span}` : 'from your next message'} · change: /plan-effort <level>`
}

// Pure: head line (the engine glues the plugin name to it) + aligned status rows + usage
const block = (head: string, planEffort: string, levels: readonly string[], sess: string | undefined, mode: string): string => {
  const have = rank(sess)
  const s =
    sess === undefined
      ? 'n/a until the next request'
      : have < 0
        ? `${sess.padEnd(7)}not raised, ${noLevel(sess)}`
        : `${sess.padEnd(7)}${have < rank(planEffort) ? `-> raised to ${planEffort} in plan mode` : 'not raised, session already >= plan effort'}`
  return [head, `plan effort  ${planEffort.padEnd(7)}(${levels.join(' | ')})`, `session      ${s}`, `mode now     ${mode}`, USAGE].join('\n')
}

export const register: Register = (on, options) => {
  // Re-fires after every reload (a config set reloads the module): register is idempotent
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'plan-effort', description: 'Show or set the plan-mode effort', argumentHint: '[status|help|medium|high|xhigh|max]' }).catch(() => undefined)
    return next(e)
  })

  on('command.run', { command: 'plan-effort' }, async ($, e, next) => {
    const words = e.args.trim().split(/\s+/).filter((w) => w !== '')
    if (words[0] === 'set') words.shift()
    const arg = words[0]?.toLowerCase()
    const rows = await $.config.list().catch(() => [])
    const row = rows.find((r) => r.key.endsWith('.planEffort') && r.provider.plugin.startsWith($.plugin.name))
    const levels = row?.options ?? LEVELS
    let target = typeof row?.value === 'string' ? row.value : String(options.planEffort)
    const plugins = (await $.state.get({ plugin: 'engine', key: 'plugins' }).catch(() => undefined))?.value ?? []
    const now = (await $.state.get(engineMode).catch(() => undefined))?.value ?? NO_MODE
    const mode = now !== 'plan' && plugins.some((p) => p.name === SIDEBAR && p.state === 'enabled') ? now + SIDEBAR_NOTE : now
    const held = (await $.state.get(session).catch(() => undefined))?.value
    const status = (head = 'status'): string => block(head, target, levels, held, mode)
    if (arg === undefined || arg === 'status') return { text: status() }
    if (arg === 'help') return { text: status(HELP) }
    if (!levels.includes(arg)) return { text: status(`unknown '${words[0]}'`) }
    const res = row === undefined ? undefined : await $.config.set({ key: row.key, value: arg }).catch(() => undefined)
    if (res === undefined) return { text: status(HEADLESS) }
    if (res.deny !== undefined) return { text: `${res.deny}\n${USAGE}` }
    const old = target
    target = arg
    return { text: status(`plan effort: ${old} -> ${arg}`) }
  })

  // The sidebar mod opens its pane while it takes `/plan <request>`: at the submit, or in the command when that waited for a running turn.
  let isTaking = false
  let isAsked = false
  on('command.run', { command: 'plan' }, async (_$, e, next) => {
    isAsked = false
    isTaking = !['', 'open'].includes(e.args.trim())
    try {
      return await next(e)
    } finally {
      isTaking = false
    }
  })
  on('prompt.submit', async (_$, e, next) => {
    // Its own prompts: the queued request (asked above), a comment or a click on Start (not asked)
    if (e.origin.kind === 'plugin' && e.origin.name === SIDEBAR) return next(e)
    isAsked = false
    isTaking = true
    try {
      return await next(e)
    } finally {
      isTaking = false
    }
  })
  on('ui.open', (_$, e, next) => {
    if (isTaking && next.origin.plugin === SIDEBAR) isAsked = true
    return next(e)
  })
  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    await $.state.set(planTurn, isAsked ? e.turnId : '').catch(() => undefined)
    isAsked = false
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await $.state.set(planTurn, '').catch(() => undefined)
    return next(e)
  })

  // Raise only: lower/equal, numeric, absent efforts and subagent steps go through untouched; one toast per plan visit
  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) return yield* next(e)
    const mode = await $.state.get(engineMode).catch(() => undefined)
    const sess = e.effort === undefined ? NONE : String(e.effort)
    if ((await $.state.get(session).catch(() => undefined))?.value !== sess) await $.state.set(session, sess).catch(() => undefined)
    const have = rank(e.effort)
    const target = have >= 0 && have < rank(options.planEffort) ? RANK[rank(options.planEffort)] : undefined
    const turn = (await $.state.get(planTurn).catch(() => undefined))?.value
    const visit = visitOf(mode, turn === e.turnId ? turn : undefined)
    if (target === undefined || visit === undefined) return yield* next(e)
    // Step 0 carries the message; 5.x models drop a level sent on tool results alone, so a later step only promises it
    const isMessage = e.index === 0
    if (isMessage) await $.state.set(raised, `${visit.id} ${target}`).catch(() => undefined)
    if ((await $.state.get(toastedAt).catch(() => undefined))?.value !== visit.id) {
      $.ui.toast(`${visit.label} · effort ${isMessage ? `raised to ${target}` : `${target} from your next message`}`, { timeoutMs: 5000 })
      await $.state.set(toastedAt, visit.id).catch(() => undefined)
    }
    return yield* next({ ...e, effort: target })
  })

  // Plan row above whatever the plugins beneath draw; reading the mode here redraws it on every mode change; yields to a survey
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const mode = await $.state.get(engineMode).catch(() => undefined)
    const sess = (await $.state.get(session).catch(() => undefined))?.value
    const mark = (await $.state.get(raised).catch(() => undefined))?.value
    const text = rowText(visitOf(mode, (await $.state.get(planTurn).catch(() => undefined))?.value), String(options.planEffort), sess, mark)
    if (text === undefined) return next(e)
    const below = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    return Box({ flexDirection: 'column', children: [Text({ color: 'planMode', wrap: 'truncate-end', children: text }), below] })
  })
}
