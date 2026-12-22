#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// Finds a Claude Code session in any profile and prints a short brief for the session that takes its work over.
// --own: the same facts of the running session as a hand-over. Writes nothing but the one new file named there.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const USAGE = `usage: takeover.mjs [<session id or its start> | <file>.jsonl | "<phrase>" ...] [<line>]
no argument = last session of this folder; phrases = short pieces of its screen; a folder = one more profile to search; <line> after a session = that row in full
       takeover.mjs --own [<new file>.md [-]]
the hand-over of the session that calls: printed, or written to a new file; - = your notes from standard input go into it`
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
    typed: [], texts: [], calls: [], docs: [], seen: [], cwds: [], prs: [], from: [], jobs: [],
    summary: null, plan: null, planFile: '', home: '', version: '', first: '', last: '', limit: '',
  }
  // Each value once, at its latest place.
  const push = (key, v) => { d[key] = [...d[key].filter((x) => x !== v), v] }
  const plan = (n, text, file) => {
    if (text) d.plan = { n, text }
    if (file) d.planFile = file
  }
  const call = (n, at, { id, name, input }) => {
    const i = input || {}
    if (name === 'Read' && /\.md$/.test(i.file_path || '')) push('seen', i.file_path)
    if (i.run_in_background === true ? name === 'Bash' : /^(?:CronCreate|Monitor|ScheduleWakeup)$/.test(name)) d.jobs.push({ n, id, name, what: i.description || i.command || i.prompt || i.reason || '' })
    if (name === 'ExitPlanMode') plan(n, i.plan, i.planFilePath)
    if (/^(?:Write|Edit)$/.test(name) && /\.md$/.test(i.file_path || '')) push('docs', i.file_path)
    const what = i.description || i.subject || i.file_path || i.command || i.prompt || JSON.stringify(i)
    d.calls.push({ n, at, text: `${name}: ${short(what, 110)}` })
  }
  for (const { n, o } of list) {
    const at = o.timestamp
    if (at) { d.first = d.first || at; d.last = at }
    if (o.version) d.version = o.version
    if (o.cwd) { d.home = d.home || o.cwd; push('cwds', o.cwd) }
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
  return read(() => execFileSync('git', ['--no-optional-locks', '-c', 'core.quotePath=false', '-C', dir, ...args], QUIET).trimEnd(), null)
}

// Worktrees of the repositories it stood in, only those the transcript names; where it stood last comes first.
function worktrees(d, agents, buf) {
  const stood = [...new Set([...d.cwds.slice().reverse(), ...agents.map((a) => a.tree)])].filter((dir) => dir !== '' && has(dir))
  const lists = stood.map((dir) => git(dir, 'worktree', 'list', '--porcelain') || '')
  const tops = lists.flatMap((l) => [...l.matchAll(/^worktree (.+)$/gm)].map((m) => m[1]))
  const named = [...new Set(tops)].filter((t) => has(t) && buf.includes(t))
  const topOf = (dir) => named.filter((t) => inside(dir, t)).sort((a, b) => b.length - a.length)[0]
  return [...new Set([...stood.map(topOf).filter(Boolean), ...named])]
}

function aboutTrees(tops, about) {
  return [...tops.slice(0, 12).flatMap(about), ...(tops.length > 12 ? [`(${tops.length - 12} more worktrees left out)`] : [])]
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
  add('Git folders it used', aboutTrees(tops, stateOf))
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

// ---- The hand-over of the session that calls

// The environment names it; without that the record of the claude process above this one does.
function ownId() {
  if (process.env.CLAUDE_CODE_SESSION_ID) return process.env.CLAUDE_CODE_SESSION_ID
  const byPid = new Map([...running.values()].map((o) => [String(o.pid), o.sessionId]))
  let pid = String(process.ppid)
  while (Number(pid) > 1 && !byPid.has(pid)) pid = read(() => execFileSync('ps', ['-o', 'ppid=', '-p', pid], QUIET).trim(), '')
  return byPid.get(pid) || ''
}

function ownSession() {
  const id = ownId()
  const folders = configs.flatMap((c) => ls(path.join(c, 'projects')).map((p) => path.join(c, 'projects', p)))
  const file = id === '' ? undefined : folders.map((f) => path.join(f, `${id}.jsonl`)).find(has)
  if (file === undefined) throw new Error('the running session is unknown: no CLAUDE_CODE_SESSION_ID and no transcript; write the hand-over by hand')
  return sessionAt(file)
}

// The latest word on each agent by its time: it came back, waits for a command of its own, or was stopped.
function returns(list) {
  const notes = new Map()
  const set = (id, at, state) => { if (!notes.has(id) || notes.get(id).at <= at) notes.set(id, { at, ...state }) }
  for (const { o } of list) {
    const at = Date.parse(o.timestamp)
    const note = textOf((o.attachment && o.attachment.prompt) || (o.message && o.message.content))
    const id = /^<task-notification>[\s\S]*?<task-id>([^<]+)</.exec(note)
    if (id !== null && note.includes('<status>')) set(id[1], at, { isStopped: note.includes('<status>killed<'), isWaiting: /<summary>[^<]* is waiting on its own background work/.test(note) })
    for (const b of blocks(o)) {
      const stop = b.type === 'tool_result' && /^\{"message":"Successfully stopped task: (\S+)/.exec(textOf(b.content))
      if (stop) set(stop[1], at, { isStopped: true, isWaiting: false })
    }
  }
  return notes
}

// Session timers that still run, and those deleted to end the session: in the turn of a hand-over, before or after its call.
function timersOf(list) {
  const asked = new Map()
  const timers = new Map()
  const handOvers = new Set()
  let turn = 0
  for (const { n, o } of list) {
    if (typed(o) !== '') turn++
    for (const b of blocks(o)) {
      const i = b.input || {}
      if (b.type === 'tool_use' && b.name === 'CronCreate') asked.set(b.id, i)
      if (b.type === 'tool_use' && b.name === 'Bash' && /takeover\.mjs["']? --own/.test(i.command || '')) handOvers.add(turn)
      if (b.type === 'tool_use' && b.name === 'CronDelete' && timers.has(i.id)) timers.get(i.id).deletedIn = turn
      const id = b.type === 'tool_result' && asked.has(b.tool_use_id) && /^Scheduled [^(]*?(\S+) \(/.exec(textOf(b.content))
      // One that fires once is gone after its time.
      const next = (o.toolUseResult || {}).nextFireAt
      const { cron, prompt, recurring } = asked.get(b.tool_use_id) || {}
      if (id && !(recurring === false && next < Date.now())) timers.set(id[1], { id: id[1], text: `- ${cron}${recurring === false ? ', once' : ''}: ${cut(one(prompt), 3000, 0, n)}` })
    }
  }
  return [...timers.values()].filter((t) => t.deletedIn === undefined || t.deletedIn === turn || handOvers.has(t.deletedIn))
}

// Background commands and monitors without a word that they ended.
function openJobs(d, list) {
  const ended = new Set()
  const started = new Map()
  for (const { o } of list) {
    const note = textOf((o.attachment && o.attachment.prompt) || (o.message && o.message.content))
    if (/^<task-notification>/.test(note) && /<status>|Monitor expired/.test(note)) for (const m of note.matchAll(/<(?:task-id|tool-use-id)>([^<]+)</g)) ended.add(m[1])
    for (const b of blocks(o)) {
      if (b.type === 'tool_use' && /^(?:TaskStop|CronDelete)$/.test(b.name)) Object.values(b.input || {}).forEach((v) => ended.add(v))
      if (b.type === 'tool_result') started.set(b.tool_use_id, textOf(b.content))
    }
  }
  const isOver = (j) => ended.has(j.id) || [...ended].some((id) => (started.get(j.id) || '').includes(id))
  const last = new Map(d.jobs.filter((j) => j.name !== 'CronCreate').map((j) => [j.id, j]))
  return [...last.values()].filter((j) => !isOver(j)).map((j) => `- ${j.name} (line ${j.n}): ${short(j.what, 160)}`)
}

function gitOf(top) {
  const changed = (git(top, 'status', '--porcelain') || '').split('\n').filter(Boolean)
  const ahead = git(top, 'rev-list', '--count', '@{upstream}..HEAD')
  const pushed = ahead === null ? 'no upstream branch' : `${ahead} commits not pushed`
  return [`- ${stateOf(top)}, ${pushed}, HEAD ${short(git(top, 'log', '-1', '--format=%h %s') || '(none)', 90)}`, ...changed.slice(0, 15).map((l) => `  - \`${l}\``), changed.length > 15 && `  - and ${changed.length - 15} more`].filter(Boolean)
}

function ownTasks(s, d) {
  const dir = path.join(s.config, 'tasks', s.id)
  const all = tasksOf(s)
  const open = all.filter((t) => t.status !== 'completed')
  const changed = (t) => read(() => fs.statSync(path.join(dir, `${t.id}.json`)).mtimeMs, 0)
  const done = all.filter((t) => t.status === 'completed').sort((a, b) => changed(a) - changed(b) || a.id - b.id)
  const openIds = new Set(open.map((t) => t.id))
  const line = (t, max) => {
    const by = (t.blockedBy || []).filter((id) => openIds.has(id))
    const about = t.description && t.description !== t.subject ? ` | ${t.description}` : ''
    return `- #${t.id} ${t.status}${by.length > 0 ? ` after #${by.join(' #')}` : ''}: ${short(t.subject + about, max)}`
  }
  const room = Math.min(500, Math.floor(6000 / Math.max(1, open.length)))
  if (all.length === 0) {
    return d.calls.some((c) => c.text.startsWith('TaskCreate: ')) ? ['No open task on record. Finished ones are not kept: Claude Code empties its task folder once all are closed.'] : []
  }
  return [`${open.length} open, ${done.length} completed${done.length > 10 ? ', here the last 10 of them' : ''}. In full: ${dir}/<number>.json`, ...open.map((t) => line(t, room)), ...done.slice(-10).map((t) => line({ ...t, description: '' }, 120))]
}

const PLANS = /(?:^|[^a-z])(?:plan|spec|design|architecture|adr|rfc)/i
// The line where the second part of the notes begins; without it all of them must be read.
const LATER = /^[#*>\t -]*read if needed[:*\t ]*$/im

// The first message, the last three with more room, and the newest of the others that fit; limits are characters.
function messages(typed) {
  const line = (m, max) => {
    const text = [...one(m.text)]
    return `- [${time(m.at)}, line ${m.n}] ${text.slice(0, max).join('')}${text.length > max ? '…' : ''}`
  }
  const between = typed.slice(1, -3).map((m) => line(m, 800))
  let from = between.length
  for (let left = 6000; from > 0 && left >= between[from - 1].length; from--) left -= between[from - 1].length
  const out = typed.slice(1, from + 1).map((m) => m.n)
  return [
    ...typed.slice(0, 1).map((m) => line(m, 3000)),
    ...(out.length > 0 ? [`(${out.length} left out here: lines ${out.join(', ')})`] : []),
    ...between.slice(from),
    ...typed.slice(1).slice(-3).map((m) => line(m, 2500)),
  ]
}

// The hand-over as Markdown, and what the prompt for the next session needs from it.
function handOver(s, notes) {
  const buf = fs.readFileSync(s.file)
  const { list } = rows(buf)
  const d = digest(list)
  const agents = agentsOf(s)
  const since = (processOf(s) || {}).startedAt || 0
  const states = agents.map((a) => ({ a, ...lastWord(a) }))
  const back = returns(list)
  const timers = timersOf(list)
  // `finished` is also set while an agent waits for its own command, stays set when a message wakes it, and is never set by a stop.
  const isAtWork = (a) => {
    const note = back.get(a.id)
    if (a.at < since) return false
    if (note === undefined) return !a.isDone
    return a.at > note.at + 5000 || (!note.isStopped && (note.isWaiting || !a.isDone))
  }
  const atWork = states.filter((x) => isAtWork(x.a))
  const cutOff = states.filter((x) => x.isCut && !atWork.includes(x)).slice(0, 10)
  const over = states.filter((x) => !x.isCut && !atWork.includes(x)).slice(0, 10)
  const plan = has(d.planFile) ? d.planFile : ''
  const papers = [...new Set([...d.seen, ...d.docs])].filter((f) => has(f) && f !== plan)
  const specs = papers.filter((f) => PLANS.test(path.basename(f)) && !/\/\.claude[^/]*\/(?:plugins|skills)\//.test(f)).slice(-8)
  const mark = LATER.exec(notes)
  const must = mark === null ? notes : notes.slice(0, mark.index)
  const later = mark === null ? '' : notes.slice(mark.index + mark[0].length)
  const out = []
  const add = (head, lines) => { if (lines.length > 0) out.push(`### ${head}\n\n${lines.join('\n')}`) }
  const agent = (x, state) => `- ${x.a.id} "${short(x.a.what, 80)}" ${state}${x.a.tree ? `, worktree ${x.a.tree}` : ''}: ${short(x.text, 300)}`

  out.push(`# Hand-over of session ${s.id}\n\nProject ${d.home || s.project}. Facts below were read from its records at ${time(Date.now())} local time.\n\n## MUST READ`)
  if (must.trim() !== '') out.push(must.trim())
  add('What the user said, word for word up to a "…" that marks a cut', messages(d.typed))
  add('Tasks', ownTasks(s, d))
  add(`Agents running or cut off at ${time(Date.now()).slice(11)}`, [...atWork.map((x) => agent(x, 'RUNNING')), ...cutOff.map((x) => agent(x, 'CUT OFF'))])
  add('Timers of this session, deleted at its end: create them again if the work still needs them', [...new Set(timers.map((t) => t.text))])
  add('Commands and timers in the background, not known to have ended', openJobs(d, list).slice(-10))
  add('Git', [...aboutTrees(worktrees(d, agents, buf), gitOf), ...d.prs.slice(-5).map((p) => `- Pull request ${p}, check whether it is open`)])
  if (plan !== '') add('Plan', [`- ${plan}`])
  else if (d.plan !== null) add(`Plan (line ${d.plan.n}, no file holds it)`, [cut(d.plan.text, 8000, 0, d.plan.n)])
  add('Specs and other plans', specs.map((f) => `- ${f}`))
  out.push('## READ IF NEEDED')
  if (later.trim() !== '') out.push(later.trim())
  add('Documents it wrote', newest(d.docs.filter((f) => has(f) && !specs.includes(f)).map((f) => `- ${f}`), 1500))
  add('Transcripts: never read one whole, search them', [
    `- Own: ${s.file}`,
    `  - One row in full: \`node "${fs.realpathSync(process.argv[1])}" ${s.id} <line>\``,
    d.typed.length > 0 && `  - The user's messages: the lines named above`,
    d.summary !== null && `  - Its own summary of everything before ${time(d.summary.at)}: line ${d.summary.n}`,
    d.plan !== null && `  - The plan: line ${d.plan.n}`,
    d.texts.length > 0 && `  - Its last answers: lines ${d.texts.slice(-5).map((x) => x.n).join(', ')}`,
    d.from.length > 0 && `- The session before this one, up to /clear: ${path.join(path.dirname(s.file), `${d.from[d.from.length - 1]}.jsonl`)}`,
    agents.length > 0 && `- Agents: ${path.join(s.file.replace(/\.jsonl$/, ''), 'subagents')}/agent-<id>.jsonl`,
  ].filter(Boolean))
  add('What its finished agents reported', over.reverse().map((x) => agent(x, 'finished')))
  return { text: `${out.join('\n\n')}\n`, atWork, timers: timers.filter((t) => t.deletedIn === undefined), isBare: must.trim() === '', must: [plan, ...specs].filter(Boolean), project: d.home || s.project }
}

// A free name beside the hand-over.
function finalOf(file) {
  const name = (n) => path.join(path.dirname(file), `HANDOVER-FINAL${n > 1 ? `-${n}` : ''}.md`)
  let n = 1
  while (has(name(n))) n++
  return name(n)
}

function promptOf(s, file, { atWork, timers, isBare, must, project }) {
  const first = [
    isBare && `MISSING: your notes. Goal and next step stand nowhere: write them ${file === '' ? 'into the hand-over yourself' : `below "## MUST READ" in ${file} with your edit tool`} before you send the prompt.`,
    timers.length > 0 && `Timers would wake this session, and it would take the work up again. Delete each now with CronDelete: ${timers.map((t) => t.id).join(', ')}. The hand-over keeps their text.`,
  ].filter(Boolean).map((l) => `${l}\n`).join('')
  const state = atWork.length > 0
    ? `Still running: ${atWork.map((x) => `${x.a.id} "${short(x.a.what, 60)}"`).join(', ')}. Send this now, marked DRAFT.
When the last one is back, always ${file === '' ? 'complete the hand-over and send its prompt again' : `call again with ${finalOf(file)} and send that prompt`}, marked FINAL.`
    : 'No agent is running: send this once, marked FINAL.'
  return `${first}${state}
\`\`\`text
Read ${file || '<path of the hand-over>'} first: the hand-over of another session.
It was session ${s.id} in ${project}.
${must.length > 0 ? `Must read: ${must.join(', ')}\n` : ''}<further files: must read, then if needed>
<2-3 notes that cannot wait: next step, traps, what not to touch>
These are claims: check files and Git before you continue.
\`\`\``
}

// Standard input can be a socket that never ends: ten silent seconds are its end.
function input() {
  return new Promise((resolve) => {
    let all = ''
    const end = () => { clearTimeout(timer); process.stdin.destroy(); resolve(all) }
    let timer = setTimeout(end, 10000)
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (part) => { all += part; clearTimeout(timer); timer = setTimeout(end, 10000) })
    process.stdin.on('end', end)
    process.stdin.on('error', end)
  })
}

async function own([name, dash, ...rest]) {
  if (rest.length > 0 || (dash !== undefined && dash !== '-') || (name !== undefined && !name.endsWith('.md'))) throw new Error('--own takes one new .md file and, after it, -')
  configs = profiles([])
  running = runningIn(configs)
  const s = ownSession()
  const file = name === undefined ? '' : path.resolve(name)
  if (file !== '' && has(file)) throw new Error(`${file} exists and stays as it is: update it with your edit tool, or name a new file`)
  const facts = handOver(s, dash === '-' ? await input() : '')
  if (file === '') return `${facts.text}\nWritten nowhere.\n${promptOf(s, file, facts)}`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, facts.text, { flag: 'wx' })
  return `Written: ${file}, ${bytes(facts.text)} bytes\n${promptOf(s, file, facts)}`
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

const args = process.argv.slice(2)
Promise.resolve().then(() => (args[0] === '--own' ? own(args.slice(1)) : main(args))).then((text) => {
  process.stdout.write(`${text}\n`)
}).catch((e) => {
  process.stdout.write(`takeover: ${e.message}\n${USAGE}\n`)
  process.exitCode = 1
})
