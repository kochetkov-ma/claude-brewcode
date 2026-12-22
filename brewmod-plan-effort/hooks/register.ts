// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

import type { Register } from 'claude-code'

const RANK = ['low', 'medium', 'high', 'xhigh', 'max'] as const
const LEVELS = ['medium', 'high', 'xhigh', 'max'] as const
const NONE = 'none'
const USAGE = '/plan-effort <level>   set the plan-mode effort\n/plan-effort           show this status'
const HEADLESS = 'plan effort: cannot set it here (no /config row, e.g. under -p) · set: /config in an interactive session, or settings.json pluginConfigs'
const HELP = 'help · in plan mode, a message below the plan effort is sent at it, and newer models keep it to the end of that turn; never lowered; subagents and the session effort setting are left alone'
const session = { plugin: 'brewmod-plan-effort', key: 'session' } as const
const toastedAt = { plugin: 'brewmod-plan-effort', key: 'toastedAt' } as const
const raised = { plugin: 'brewmod-plan-effort', key: 'raised' } as const
// Permission mode as the engine holds it (2.1.333+), Team seats included; `version` changes with every mode change
const engineMode = { plugin: 'engine', key: 'mode' } as const
const NO_MODE = 'unknown (needs Claude Code 2.1.333+)'
const rank = (v: unknown): number => RANK.findIndex((r) => r === v)

// Pure: why a non-level session effort is never raised
const noLevel = (s: string): string => (s === NONE ? 'model takes no effort level' : `${s} is not an effort level`)

// Pure: the row above the prompt; undefined = no row
const rowText = (isPlan: boolean, planEffort: string, sess: string | undefined, isRaised: boolean): string | undefined => {
  if (!isPlan || sess === undefined) return undefined
  const have = rank(sess)
  if (have < 0) return `plan mode · effort not raised: ${noLevel(sess)}`
  return have < rank(planEffort) ? `plan mode · effort ${planEffort} ${isRaised ? 'for this mode' : 'from your next message'} · change: /plan-effort <level>` : `plan mode · effort ${sess}, already >= ${planEffort}`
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
    const mode = (await $.state.get(engineMode).catch(() => undefined))?.value ?? NO_MODE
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

  // Raise only: lower/equal, numeric, absent efforts and subagent steps go through untouched; one toast per plan visit
  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) return yield* next(e)
    const mode = await $.state.get(engineMode).catch(() => undefined)
    const sess = e.effort === undefined ? NONE : String(e.effort)
    if ((await $.state.get(session).catch(() => undefined))?.value !== sess) await $.state.set(session, sess).catch(() => undefined)
    const have = rank(e.effort)
    const target = have >= 0 && have < rank(options.planEffort) ? RANK[rank(options.planEffort)] : undefined
    if (target === undefined || mode?.value !== 'plan') return yield* next(e)
    // Step 0 carries the message; 5.x models drop a level sent on tool results alone, so a later step only promises it
    const isMessage = e.index === 0
    if (isMessage) await $.state.set(raised, `${mode.version} ${target}`).catch(() => undefined)
    if ((await $.state.get(toastedAt).catch(() => undefined))?.value !== mode.version) {
      $.ui.toast(`plan mode · effort ${isMessage ? `raised to ${target}` : `${target} from your next message`}`, { timeoutMs: 5000 })
      await $.state.set(toastedAt, mode.version).catch(() => undefined)
    }
    return yield* next({ ...e, effort: target })
  })

  // Plan-mode row above whatever the plugins beneath draw; reading the mode here redraws it on every mode change; yields to a survey
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const mode = await $.state.get(engineMode).catch(() => undefined)
    const sess = (await $.state.get(session).catch(() => undefined))?.value
    const mark = (await $.state.get(raised).catch(() => undefined))?.value
    const text = rowText(mode?.value === 'plan', String(options.planEffort), sess, mark === `${mode?.version} ${options.planEffort}`)
    if (text === undefined) return next(e)
    const below = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    return Box({ flexDirection: 'column', children: [Text({ color: 'planMode', wrap: 'truncate-end', children: text }), below] })
  })
}
