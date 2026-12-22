#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// Finds a Claude Code session in any profile and prints a short brief for the session that takes its work over. Reads only.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const USAGE = `usage: takeover.mjs [<session id or its start> | <file>.jsonl | "<phrase>" ...] [<line>]
no argument = last session of this folder; phrases = short pieces of its screen; a folder = one more profile to search; <line> after a session = that row in full`
// First line without phrases: a model that overlooked the pasted screen corrects itself.
const BY_DEFAULT = 'Chosen without phrases: the last session of this folder. If the prompt holds a pasted screen, call again with phrases of it before anything else.'
// Bytes: over about 30000 the Bash tool shows only a 2 KB preview.
const PAGE = 27500
const SUMMARY_MAX = 8000
const ID = /^[0-9a-f]{8}[0-9a-f-]*$/i
// A row that searches transcripts repeats the phrases without being the session they come from.
const SEARCH = /takeover\.mjs|\.jsonl|\/\.claude[^/\s]*\/projects\b/
// Bookkeeping rows, skipped before parsing; their times are not those of the work.
const NOISE = /^\{"type":"(?:api-request|data-flow|queue-op|last-prompt|session-owner|call-started|atis)/

// ---- Files

const read = (fn, or) => { try { return fn() } catch { return or } }
const has = (p) => fs.existsSync(p)
const ls = (dir) => read(() => fs.readdirSync(dir), [])
const json = (s) => read(() => JSON.parse(s), null)
const readJson = (file) => json(read(() => fs.readFileSync(file, 'utf8'), ''))
const QUIET = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 }
const inside = (dir, top) => dir === top || dir.startsWith(top + path.sep)

// Last `n` bytes of a transcript.
function endOf(s, n) {
  const buf = Buffer.alloc(Math.min(n, s.size))
  const fd = fs.openSync(s.file, 'r')
  fs.readSync(fd, buf, 0, buf.length, s.size - buf.length)
  fs.closeSync(fd)
  return buf.toString('utf8')
}

function lineEnd(buf, at) {
  const nl = buf.indexOf(10, at)
  return nl === -1 ? buf.length : nl
}

// ---- Texts; all limits are bytes, a character is never cut in half

const bytes = (s) => Buffer.byteLength(s)
const one = (s) => String(s).replace(/\s+/g, ' ').trim()
const headOf = (s, n) => Buffer.from(s).toString('utf8', 0, n).replace(/\uFFFD+$/, '')
const tailOf = (s, n) => (n > 0 ? Buffer.from(s).toString('utf8', Math.max(0, bytes(s) - n)).replace(/^\uFFFD+/, '') : '')

function time(at) {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? '?' : d.toLocaleString('sv-SE').slice(0, 16)
}

function short(s, max) {
  const t = one(s)
  return bytes(t) > max ? `${headOf(t, max)}…` : t
}

// Head and tail of a long text; the line number is the way to the rest.
function cut(s, head, tail, line) {
  const t = s.trim()
  if (bytes(t) <= head + tail + 200) return t
  const note = `[... ${bytes(t) - head - tail} bytes left out, all of it: line ${line} ...]`
  return `${headOf(t, head)}\n${note}\n${tailOf(t, tail)}`.trim()
}

// The newest lines that fit.
function newest(lines, max) {
  let n = lines.length
  for (let left = max; n > 0 && left >= bytes(lines[n - 1]); n--) left -= bytes(lines[n - 1]) + 1
  return n === 0 ? lines : [`(${n} earlier left out)`, ...lines.slice(n)]
}

// ---- Profiles and sessions

function profiles(extra) {
  const home = os.homedir()
  const known = ls(home).filter((n) => n.startsWith('.claude')).map((n) => path.join(home, n))
  const dirs = [process.env.CLAUDE_CONFIG_DIR, ...known, ...extra].filter(Boolean).map((d) => path.resolve(d))
  return [...new Set(dirs.filter((d) => has(path.join(d, 'projects'))).map((d) => fs.realpathSync(d)))]
}

// A process younger than the record has only got the pid of a dead session.
function isAlive(pid, writtenAt) {
  try {
    process.kill(pid, 0)
  } catch (e) {
    if (e.code !== 'EPERM') return false
  }
  const age = read(() => execFileSync('ps', ['-o', 'etime=', '-p', String(pid)], QUIET).trim(), '')
  const seconds = age.split(/[-:]/).reverse().reduce((sum, n, i) => sum + n * [1, 60, 3600, 86400][i], 0)
  return age === '' || Date.now() - seconds * 1000 < writtenAt + 60000
}

// Claude Code keeps <config>/sessions/<pid>.json while a session runs. Session id -> that record and its profile.
function runningIn(configs) {
  const files = configs.flatMap((config) => ls(path.join(config, 'sessions')).map((n) => ({ config, file: path.join(config, 'sessions', n) })))
  const records = files.filter(({ file }) => file.endsWith('.json')).map(({ config, file }) => ({ ...readJson(file), config, file }))
  return new Map(records.filter((o) => isAlive(o.pid, read(() => fs.statSync(o.file).mtimeMs, 0))).map((o) => [o.sessionId, o]))
}

// Set once in main: the profiles, and the sessions that run in them.
let configs = []
let running = new Map()
const processOf = (s) => running.get(s.id) || null

// Profiles can share `projects` by links. The one that ran the session holds its process, or its newest tasks.
function profileOf(id, home) {
  if (running.has(id)) return running.get(id).config
  const changed = (c) => read(() => fs.statSync(path.join(c, 'tasks', id)).mtimeMs, 0)
  return configs.filter((c) => changed(c) > 0).sort((a, b) => changed(b) - changed(a))[0] || home
}

function sessionAt(file) {
  const st = fs.statSync(file)
  const id = path.basename(file, '.jsonl')
  const project = path.dirname(fs.realpathSync(file))
  return {
    file,
    id,
    project: path.basename(project),
    config: profileOf(id, path.dirname(path.dirname(project))),
    size: st.size,
    at: st.mtimeMs,
  }
}

// All transcripts but our own, newest first, each session once, also where profiles share folders by links.
function sessions() {
  const folders = configs.flatMap((c) => ls(path.join(c, 'projects')).map((p) => path.join(c, 'projects', p)))
  const files = folders.flatMap((f) => ls(f).filter((n) => n.endsWith('.jsonl')).map((n) => path.join(f, n)))
  const all = files.map((f) => read(() => sessionAt(f), null)).filter((s) => s !== null && s.id !== process.env.CLAUDE_CODE_SESSION_ID)
  all.sort((a, b) => b.at - a.at)
  return all.filter((s, i) => all.findIndex((x) => x.id === s.id) === i)
}

function lastOf(text, key) {
  const all = [...text.matchAll(new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`, 'g'))]
  return all.length === 0 ? '' : json(all[all.length - 1][1])
}

// Title, folder and kind of a session, read from its last rows.
function card(s) {
  const tail = read(() => endOf(s, 262144), '')
  return {
    ...s,
    title: lastOf(tail, 'customTitle') || lastOf(tail, 'aiTitle'),
    cwd: lastOf(tail, 'cwd'),
    isScripted: /"entrypoint":"sdk/.test(tail),
  }
}

const row = (s) => [s.id, time(s.at), processOf(s) === null ? 'ended' : 'RUNNING', s.config, s.cwd || s.project, `"${short(s.title, 60)}"`].join('  ')
const latest = (all) => all.map(card).filter((s) => !s.isScripted).slice(0, 8).map(row).join('\n')

// ---- One transcript

function rows(buf) {
  const list = []
  let bad = 0
  for (let from = 0, n = 1; from < buf.length; n++) {
    const to = lineEnd(buf, from)
    if (to > from && !NOISE.test(buf.toString('latin1', from, Math.min(to, from + 60)))) {
      const o = json(buf.toString('utf8', from, to))
      if (o === null) bad++
      else list.push({ n, o })
    }
    from = to + 1
  }
  return { list, bad }
}

const blocks = (o) => (o.message && Array.isArray(o.message.content) ? o.message.content : [])
function textOf(content) {
  if (typeof content === 'string') return content
  return Array.isArray(content) ? content.filter((b) => b.type === 'text').map((b) => b.text).join('\n') : ''
}

// Everything of a row but thinking.
function fullOf(o) {
  const a = o.attachment || {}
  const content = (o.message && o.message.content) || a.prompt || a.planContent || ''
  if (typeof content === 'string') return content
  const show = {
    text: (b) => b.text,
    tool_use: (b) => `${b.name} ${JSON.stringify(b.input, null, 1)}`,
    tool_result: (b) => textOf(b.content),
  }
  return content.map((b) => (show[b.type] ? show[b.type](b) : '')).join('\n')
}

// The summary without the frame Claude Code puts around it.
const bare = (t) => t.replace(/^[\s\S]{0,3000}?\nSummary:\n/, '').replace(/\n\nIf you need specific details from before compaction[\s\S]*$/, '')

// What a person said: normal rows, rows typed while Claude worked (queued_command), slash commands, answers in a dialog.
function typed(o) {
  if (o.isSidechain || o.isMeta || o.isCompactSummary) return ''
  const a = o.attachment || {}
  if (o.type === 'attachment') return a.type === 'queued_command' && a.origin && a.origin.kind === 'human' ? textOf(a.prompt) : ''
  const answers = Object.entries((o.toolUseResult && o.toolUseResult.answers) || {})
  if (answers.length > 0) return answers.map(([question, answer]) => `${question} -> ${answer}`).join('\n')
  const kind = o.origin && o.origin.kind
  if (o.type !== 'user' || !o.message || (kind && kind !== 'human' && kind !== 'auto-continuation')) return ''
  const t = textOf(o.message.content)
  const cmd = /^(?:<command-message>[^<]*<\/command-message>\s*)?<command-name>([^<]*)<\/command-name>[\s\S]*?<command-args>([\s\S]*?)<\/command-args>/.exec(t)
  if (cmd !== null) return cmd[2].trim() === '' || cmd[1] === '/effort' ? '' : `${cmd[1]} ${cmd[2]}`
  return /^<(?:local-command|command-|task-notification|bash-)/.test(t) ? '' : t
}

// The facts of all rows, oldest first.
function digest(list) {
  const d = {
    typed: [], texts: [], calls: [], docs: [], cwds: [], prs: [], from: [],
    summary: null, plan: null, planFile: '', version: '', first: '', last: '', limit: '',
  }
  // Each value once, at its latest place.
  const push = (key, v) => { d[key] = [...d[key].filter((x) => x !== v), v] }
  const plan = (n, text, file) => {
    if (text) d.plan = { n, text }
    if (file) d.planFile = file
  }
  const call = (n, at, { name, input }) => {
    const i = input || {}
    if (name === 'ExitPlanMode') plan(n, i.plan, i.planFilePath)
    if (/^(?:Write|Edit)$/.test(name) && /\.md$/.test(i.file_path || '')) push('docs', i.file_path)
    const what = i.description || i.subject || i.file_path || i.command || i.prompt || JSON.stringify(i)
    d.calls.push({ n, at, text: `${name}: ${short(what, 110)}` })
  }
  for (const { n, o } of list) {
    const at = o.timestamp
    if (at) { d.first = d.first || at; d.last = at }
    if (o.version) d.version = o.version
    if (o.cwd) push('cwds', o.cwd)
    if (o.prUrl) push('prs', o.prUrl)
    if (o.type === 'derived-from') for (const x of o.sessions || []) if (x.via === 'clear') push('from', x.id)
    if (o.isCompactSummary) d.summary = { n, at, text: bare(textOf(o.message.content)) }
    if (o.attachment && o.attachment.planFilePath) plan(n, o.attachment.planContent, o.attachment.planFilePath)
    const words = typed(o)
    if (words !== '') d.typed.push({ n, at, text: words })
    if (o.type !== 'assistant' || o.isSidechain || !o.message) continue
    const said = textOf(o.message.content)
    if (o.isApiErrorMessage) d.limit = short(said, 200)
    else if (said.trim() !== '') { d.texts.push({ n, at, text: said }); d.limit = '' }
    for (const b of blocks(o)) if (b.type === 'tool_use') call(n, at, b)
  }
  return d
}

// ---- What lies beside the transcript

function tasksOf(s) {
  const dir = path.join(s.config, 'tasks', s.id)
  const files = ls(dir).filter((n) => /^\d+\.json$/.test(n))
  return files.map((n) => readJson(path.join(dir, n))).filter(Boolean).sort((a, b) => a.id - b.id)
}

// The session's agents, those of its workflows too, newest first.
function agentsOf(s) {
  const top = path.join(s.file.replace(/\.jsonl$/, ''), 'subagents')
  const flows = path.join(top, 'workflows')
  const metas = [top, ...ls(flows).map((n) => path.join(flows, n))].flatMap((dir) => ls(dir).filter((n) => n.endsWith('.meta.json')).map((n) => path.join(dir, n)))
  const agents = metas.map((metaFile) => {
    const meta = readJson(metaFile)
    if (meta === null) return null
    const file = metaFile.replace(/\.meta\.json$/, '.jsonl')
    const st = read(() => fs.statSync(file), { size: 0, mtimeMs: 0 })
    return {
      id: path.basename(file, '.jsonl').replace(/^agent-/, ''),
      what: meta.description || meta.agentType,
      isDone: meta.finished === true,
      tree: meta.worktreePath || '',
      file,
      size: st.size,
      at: st.mtimeMs,
    }
  })
  return agents.filter(Boolean).sort((a, b) => b.at - a.at)
}

// Last text of an agent. `finished` in its meta file is no proof: an agent that ends in an API error was cut off.
function lastWord(a) {
  let isCut = !a.isDone
  for (const line of read(() => endOf(a, 524288), '').split('\n').reverse()) {
    const o = line.includes('"type":"assistant"') ? json(line) : null
    if (o === null || !o.message) continue
    if (o.isApiErrorMessage) { isCut = true; continue }
    const text = textOf(o.message.content)
    if (text.trim() !== '') return { isCut, text }
  }
  return { isCut, text: '' }
}

function git(dir, ...args) {
  return read(() => execFileSync('git', ['--no-optional-locks', '-C', dir, ...args], QUIET).trimEnd(), null)
}

// Worktrees of the repositories it stood in, only those the transcript names.
function worktrees(d, agents, buf) {
  const stood = [...new Set([...d.cwds, ...agents.map((a) => a.tree)])].filter((dir) => dir !== '' && has(dir))
  const lists = stood.map((dir) => git(dir, 'worktree', 'list', '--porcelain') || '')
  const tops = lists.flatMap((l) => [...l.matchAll(/^worktree (.+)$/gm)].map((m) => m[1]))
  return [...new Set(tops)].filter((t) => has(t) && buf.includes(t)).slice(0, 12)
}

function stateOf(top) {
  const st = git(top, 'status', '--porcelain')
  const state = st === null ? 'state unknown' : st === '' ? 'clean' : `${st.split('\n').length} uncommitted`
  return `${top}  branch ${git(top, 'branch', '--show-current') || '(none)'}  ${state}`
}

// Sessions that may write there too: running in one of the folders, or newer and naming this one, as a successor does.
function others(s, d, tops, all) {
  const isNear = (x) => x.project === s.project || (x.cwd !== '' && (d.cwds.includes(x.cwd) || tops.some((t) => inside(x.cwd, t))))
  const isLive = (x) => processOf(x) !== null
  return all
    .filter((x) => x.id !== s.id && (x.at >= s.at || isLive(x)))
    .map(card)
    .filter((x) => isNear(x) && (isLive(x) || !x.isScripted))
    .map((x) => ({ x, isHeir: x.at >= s.at && read(() => fs.readFileSync(x.file).includes(s.id), false) }))
    .filter(({ x, isHeir }) => isHeir || isLive(x))
    .slice(0, 6)
    .map(({ x, isHeir }) => `${row(x)}${isHeir ? '  NAMES THIS SESSION: it may have taken the work over already' : ''}`)
}

// ---- The brief

function aboutSession(s, d, agents, bad) {
  const live = processOf(s)
  const quiet = Math.round((Date.now() - Math.max(s.at, ...agents.map((a) => a.at))) / 60000)
  let state = configs.some((c) => has(path.join(c, 'sessions'))) ? 'ended, its agents too' : 'unknown'
  if (live !== null) state = `RUNNING (pid ${live.pid}, ${live.status || 'status unknown'})`
  return [
    `=== Session ${s.id} "${card(s).title}"`,
    `State: ${state}, last write ${quiet} min ago`,
    d.limit && `Stopped by: ${d.limit}`,
    `Profile: ${s.config}, Claude Code ${d.version}, ${time(d.first)} to ${time(d.last)} local time`,
    `Transcript: ${s.file}, ${Math.round(s.size / 1e5) / 10} MB${bad > 0 ? `, ${bad} rows unreadable` : ''}`,
    `One row of it in full: same command with ${s.id} <line>`,
    d.from.length > 0 && `Continues session: ${d.from[d.from.length - 1]}`,
    d.prs.length > 0 && `Pull requests: ${d.prs.slice(-3).join(' ')}`,
  ].filter(Boolean).join('\n')
}

// Head and lines. Every open task is there: the more there are, the shorter each.
function aboutTasks(s) {
  const tasks = tasksOf(s)
  if (tasks.length === 0) return ['', []]
  const open = tasks.filter((t) => t.status !== 'completed')
  const done = tasks.filter((t) => t.status === 'completed')
  const openIds = new Set(open.map((t) => t.id))
  const room = Math.min(1500, Math.floor(5000 / Math.max(1, open.length)))
  const lines = open.map((t) => {
    const by = (t.blockedBy || []).filter((id) => openIds.has(id))
    const after = by.length > 0 ? ` after #${by.join(' #')}` : ''
    const owner = t.owner ? ` [${short(t.owner, 40)}]` : ''
    const about = t.description && t.description !== t.subject ? ` | ${t.description}` : ''
    return short(`#${t.id} ${t.status}${after}${owner}: ${t.subject}${about}`, room)
  })
  const isShortened = lines.some((l) => l.endsWith('…'))
  const more = isShortened ? `; cut ones in full: ${path.join(s.config, 'tasks', s.id)}/<number>.json` : ''
  return [
    `Tasks: ${open.length} open, ${done.length} completed${more}`,
    [...lines, ...newest(done.map((t) => `#${t.id} completed: ${short(t.subject, 80)}`), 1000)],
  ]
}

// Of the last 30: all that were cut off, and the last ones that finished.
function aboutAgents(agents) {
  const last = agents.slice(0, 30).map((a) => ({ a, ...lastWord(a) }))
  const cutOff = last.filter((x) => x.isCut).length
  const shown = last.filter((x, i) => x.isCut || i < 12 - Math.min(6, cutOff)).slice(0, 14).reverse()
  const lines = shown.map(({ a, isCut, text }) =>
    `${a.id} "${short(a.what, 60)}" ${isCut ? 'NOT FINISHED' : 'finished'} ${time(a.at)}: ${short(text, isCut ? 400 : 200)}`)
  return newest(lines, 3300)
}

function brief(s, all) {
  const buf = fs.readFileSync(s.file)
  const { list, bad } = rows(buf)
  const d = digest(list)
  const agents = agentsOf(s)
  const tops = worktrees(d, agents, buf)
  const out = [aboutSession(s, d, agents, bad)]
  const add = (head, lines) => { if (lines.join('') !== '') out.push(`=== ${head}\n${lines.join('\n')}`) }

  if (d.typed.length + d.texts.length === 0) {
    out.push('No readable messages: empty, or a format this script does not know. Search the transcript with grep, never read it whole.')
  }
  add('Git folders it used', tops.map(stateOf))
  add('Other sessions in these folders', others(s, d, tops, all))
  add(...aboutTasks(s))
  const [first, ...later] = d.typed
  if (first) add(`First request (line ${first.n})`, [cut(first.text, 3000, 0, first.n)])
  const messages = later.map((m, i) => `[${time(m.at)}, line ${m.n}] ${short(m.text, i >= later.length - 6 ? 700 : 250)}`)
  add('Later messages of the user', newest(messages, 5000))
  if (d.plan !== null && !(first && first.text.includes(d.plan.text.slice(0, 300)))) {
    const file = has(d.planFile) ? `, file ${d.planFile}` : ''
    add(`Plan (line ${d.plan.n}${file})`, [cut(d.plan.text, 2000, 0, d.plan.n)])
  }
  add('Documents it wrote, newest last', newest(d.docs.filter(has), 800))
  const summaryAt = out.length
  add(`Agents: ${agents.length}, here the last ones, newest last`, aboutAgents(agents))
  add('Last calls', newest(d.calls.slice(-10).map((x) => `[${time(x.at)}] ${x.text}`), 1200))
  const words = d.texts.slice(-5).map((x, i, five) => {
    const text = i === five.length - 1 ? cut(x.text, 1600, 0, x.n) : short(x.text, 300)
    return `[${time(x.at)}, line ${x.n}] ${text}`
  })
  add('Last words', newest(words, 2600))

  if (d.summary !== null) {
    // It takes what is left; its end (open tasks, current work) matters more than its beginning.
    const { n, at, text } = d.summary
    const left = Math.min(SUMMARY_MAX, PAGE - bytes(out.join('\n\n')) - 300)
    const body = left < 600 ? 'read that line' : cut(text, Math.floor(left * 0.35), Math.floor(left * 0.65), n)
    out.splice(summaryAt, 0, `=== Its own summary of ${time(at)} (line ${n})\n${body}`)
  }
  return out.join('\n\n')
}

function rowText(s, line) {
  const hit = rows(fs.readFileSync(s.file)).list.find((r) => r.n === line)
  return (hit === undefined ? '' : fullOf(hit.o).trim()) || `line ${line}: nothing readable`
}

// ---- Which session

// Nobody said anything in it: opened and left, or only a setting changed. A large file is never empty.
function isEmpty(s) {
  if (s.size > 262144) return false
  const d = digest(rows(fs.readFileSync(s.file)).list)
  return d.typed.length + d.texts.length === 0
}

function lastHere(all) {
  const here = process.cwd()
  const slug = here.replace(/[^A-Za-z0-9]/g, '-')
  const mine = all.map(card).filter((s) => !s.isScripted && (s.project === slug || s.cwd === here))
  if (mine.length === 0) return `No earlier session of ${here}. The latest elsewhere:\n${latest(all)}`
  // One that is at work right now is a neighbour, not the one that stopped.
  const pick = mine.find((s) => (processOf(s) || {}).status !== 'busy' && !isEmpty(s)) || mine[0]
  const rest = mine.filter((s) => s !== pick).slice(0, 5)
  return `${BY_DEFAULT}\n${brief(pick, all)}${rest.length > 0 ? `\n\n=== Other sessions of this folder\n${rest.map(row).join('\n')}` : ''}`
}

// 'own' = in the session's own words, 'quoted' = only elsewhere: it got the same paste, or searched for it.
function whose(buf, phrase) {
  let at = buf.indexOf(phrase)
  if (at === -1) return 'none'
  for (let n = 0; at !== -1 && n < 200; n++) {
    const to = lineEnd(buf, at)
    const line = buf.toString('utf8', buf.lastIndexOf(10, at) + 1, to)
    if (line.includes('"type":"assistant"') && !SEARCH.test(line)) return 'own'
    at = buf.indexOf(phrase, to)
  }
  return 'quoted'
}

function byPhrases(words, all) {
  // As they stand in a transcript: escaped like JSON.
  const phrases = words.map((w) => JSON.stringify(one(w).replace(/^"|"$/g, '')).slice(1, -1)).filter((p) => p !== '')
  const found = []
  for (const s of all) {
    const buf = read(() => fs.readFileSync(s.file), Buffer.alloc(0))
    const kinds = phrases.map((p) => whose(buf, p))
    const own = kinds.filter((k) => k === 'own').length
    const any = kinds.filter((k) => k !== 'none').length
    if (any > 0) found.push({ ...s, own, any })
  }
  if (found.length === 0) return `No session contains any of these phrases. The latest:\n${latest(all)}`
  found.sort((a, b) => b.own - a.own || b.any - a.any || b.at - a.at)
  const [best, second] = found
  const isTie = second !== undefined && second.own === best.own && second.any === best.any
  if (best.own > 0 && !isTie) return `Found by ${best.own} of ${phrases.length} phrases\n${brief(best, all)}`
  const list = found.slice(0, 8).map((s) => `${s.own}/${phrases.length}  ${row(card(s))}`)
  return `Not clear which session, call again with one id:\n${list.join('\n')}`
}

function main(args) {
  if (args[0] === '--help') return USAGE
  const extra = args.filter((a) => path.isAbsolute(a) && has(path.join(a, 'projects')))
  const words = args.filter((a) => !extra.includes(a))
  configs = profiles(extra)
  running = runningIn(configs)
  const all = sessions()
  if (words.length === 0) return lastHere(all)

  const [what, number] = words
  const line = words.length === 2 && /^\d{1,7}$/.test(number) ? Number(number) : 0
  const tell = (s) => (line > 0 ? rowText(s, line) : brief(s, all))
  if (what.endsWith('.jsonl') && has(what)) return tell(sessionAt(path.resolve(what)))
  if (ID.test(what) && (words.length === 1 || line > 0)) {
    const hits = all.filter((s) => s.id.startsWith(what.toLowerCase()))
    if (hits.length === 1) return tell(hits[0])
    if (hits.length > 1) return `Several sessions, call again with one id:\n${hits.map(card).map(row).join('\n')}`
    // A whole id is no phrase: the sessions that name it are others.
    if (what.length === 36) return `No session with this id. The latest:\n${latest(all)}`
  }
  return byPhrases(words, all)
}

try {
  process.stdout.write(`${main(process.argv.slice(2))}\n`)
} catch (e) {
  process.stdout.write(`takeover: ${e.message}\n${USAGE}\n`)
  process.exitCode = 1
}
