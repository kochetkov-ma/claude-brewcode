// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { assemble, compileMatchers, configDirOf, escapeMarkers, fillRoot, isEscaped, layerSpecs, markerOf, nameKind, parseDefinition, resolveDefs, scanTokens, validPrefix } from '../hooks/inject.mjs'

export { escapeMarkers, isEscaped, nameKind, validPrefix }

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SYNTHETIC_PROMPT = /^\s*<(?:task-notification>|agent-message\s+from=)/
const within = (root, file) => file === root || file.startsWith(root + path.sep)
const prefixOf = (prefix, env) => validPrefix(prefix ?? env.BREWMOD_PLACEHOLDERS_PREFIX)

// Resolve the worktree, not the git common directory; execFile argv keeps cwd out of shell syntax.
export function resolveProjectRoot(cwd) {
  const dir = fs.realpathSync(path.resolve(cwd))
  const env = { ...process.env }
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']) delete env[key]
  try {
    const record = execFileSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 1500, env,
    })
    return fs.realpathSync(record.endsWith('\n') ? record.slice(0, -1) : record)
  } catch {
    return dir
  }
}

// Project Markdown stays in its exact layer directory; symlinked files and path segments are skipped.
function readLayers(roots) {
  const layers = []
  let legacyNames = new Set()
  for (const spec of layerSpecs(roots)) {
    const files = new Map()
    try {
      const project = spec.id.startsWith('project')
      const layerDir = fs.realpathSync(spec.dir)
      if (project && (!within(roots.root, layerDir) || layerDir !== path.resolve(spec.dir))) {
        layers.push({ kind: spec.kind, files })
        continue
      }
      for (const entry of fs.readdirSync(spec.dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || !entry.name.endsWith('.md')) continue
        if (project && !entry.isFile()) continue
        const stem = entry.name.slice(0, -3)
        if (spec.kind === 'legacy' && !legacyNames.has(stem)) continue
        try {
          const file = fs.realpathSync(path.join(spec.dir, entry.name))
          if (project && (!within(layerDir, file) || file !== path.join(layerDir, entry.name))) continue
          if (!fs.statSync(file).isFile()) continue
          files.set(stem, fillRoot(fs.readFileSync(file, 'utf8'), roots.pluginRoot))
        } catch (error) {
          if (spec.id === 'default') throw error
        }
      }
    } catch (error) {
      if (spec.id === 'default') throw error
    }
    layers.push({ kind: spec.kind, files })
    if (spec.id === 'default') {
      legacyNames = new Set([...files.values()].map((raw) => parseDefinition(raw).meta.legacy).filter((name) => name !== undefined && name !== ''))
    }
  }
  return layers
}

// Reload per submission/editor launch: the registry is the existing Claude Markdown tree, never a copy.
export function resolveRegistry({ cwd = process.cwd(), env = process.env, configDir, prefix, pluginRoot = PLUGIN_ROOT } = {}) {
  const dir = fs.realpathSync(path.resolve(cwd))
  const root = resolveProjectRoot(dir)
  const config = configDirOf(configDir ?? env.BREWMOD_PLACEHOLDERS_CLAUDE_CONFIG_DIR, env.HOME ?? env.USERPROFILE)
  return {
    cwd: dir,
    root,
    configDir: config,
    prefix: prefixOf(prefix, env),
    defs: resolveDefs(readLayers({ pluginRoot: path.resolve(pluginRoot), root, configDir: config })),
  }
}

const compiled = new WeakMap()

// The scanner of the submit hook, compiled once per registry; at = each name's pattern, sticky.
function matchers(registry) {
  if (!compiled.has(registry)) {
    const ms = compileMatchers(registry.prefix, registry.defs)
    const at = new Map([...ms.byName].map(([name, { scan }]) => [name, new RegExp(scan.source, scan.flags.replace('g', 'y'))]))
    compiled.set(registry, { ...ms, at })
  }
  return compiled.get(registry)
}

export function matchesDraftToken(registry, text, name, start, end) {
  const pattern = matchers(registry).at.get(name)
  if (!pattern) return false
  pattern.lastIndex = start
  return pattern.exec(text)?.index === start && pattern.lastIndex === end
}

export function scanDraft(registry, text) {
  if (!text.includes(registry.prefix)) return { tokens: [] }
  const escapedBy = markerOf(registry.prefix, text)
  return { tokens: scanTokens(matchers(registry), text), ...(escapedBy === null ? {} : { isEscaped: true, escapedBy }) }
}

// Same exclusion and first-winner rules as hooks/lib/inline.ts.
export function inlineBodies(defs) {
  const context = new Set(defs.filter((def) => def.insert === 'context' && !def.isPlan).map((def) => def.name.toLowerCase()))
  const bodies = new Map()
  for (const def of defs) {
    const name = def.name.toLowerCase()
    if (def.insert === 'inline' && !def.isPlan && def.body !== '' && !context.has(name) && !bodies.has(name)) bodies.set(name, def.body)
  }
  return bodies
}

export function expandInline(registry, text) {
  if (!text.includes(registry.prefix) || isEscaped(registry.prefix, text)) return null
  const bodies = inlineBodies(registry.defs)
  let out = ''
  let at = 0
  let changed = false
  const tokens = scanDraft(registry, text).tokens.filter((token) => token.isKnown).sort((a, b) => a.start - b.start || b.end - a.end)
  for (const token of tokens) {
    if (token.start < at || !bodies.has(token.name)) continue
    out += text.slice(at, token.start) + bodies.get(token.name)
    at = token.end
    changed = true
  }
  return changed ? out + text.slice(at) : null
}

export function previewContext(registry, prompt, mode) {
  if (SYNTHETIC_PROMPT.test(prompt) || isEscaped(registry.prefix, prompt)) return ''
  return assemble(registry.defs, registry.prefix, prompt, mode)
}

export function submitContext(event, options = {}) {
  if (event?.hook_event_name !== 'UserPromptSubmit' || typeof event.prompt !== 'string') return {}
  const prefix = prefixOf(options.prefix, options.env ?? process.env)
  if (!event.prompt.includes(prefix) || SYNTHETIC_PROMPT.test(event.prompt) || isEscaped(prefix, event.prompt)) return {}
  const registry = resolveRegistry({ ...options, cwd: options.cwd ?? event.cwd ?? process.cwd() })
  const text = previewContext(registry, event.prompt, event.permission_mode)
  return text === '' ? {} : { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: text } }
}
