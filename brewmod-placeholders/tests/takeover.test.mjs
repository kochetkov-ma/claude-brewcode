// takeover.mjs against invented profiles: finding the session, the brief, the odd cases. node --test takeover.test.mjs
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'takeover.mjs')
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'takeover-')))
after(() => fs.rmSync(TMP, { recursive: true, force: true }))

const OLD = 'aaaaaaaa-1111-4111-8111-111111111111'
const NEW = 'bbbbbbbb-2222-4222-8222-222222222222'
const ME = 'cccccccc-3333-4333-8333-333333333333'

// ---- Rows of a transcript

const iso = (min) => new Date(Date.UTC(2026, 0, 5, 10, min)).toISOString()
const base = (min) => ({ isSidechain: false, timestamp: iso(min), entrypoint: 'cli', version: '2.1.355' })
const user = (min, content, more = {}) => ({ ...base(min), type: 'user', message: { role: 'user', content }, origin: { kind: 'human' }, ...more })
const said = (min, content, more = {}) => ({ ...base(min), type: 'assistant', message: { role: 'assistant', content }, ...more })
const text = (t) => [{ type: 'text', text: t }]
const tool = (name, input) => [{ type: 'tool_use', id: 't', name, input }]
const queued = (min, prompt, kind) => ({ ...base(min), type: 'attachment', attachment: { type: 'queued_command', prompt, origin: { kind } } })
const jsonl = (rows) => `${rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n')}\n`

// One profile below a fresh home; `write` adds a transcript of the project folder, last changed at minute `min`.
function world(folder = 'shop') {
  const home = fs.mkdtempSync(path.join(TMP, 'home-'))
  const project = path.join(home, folder)
  fs.mkdirSync(project, { recursive: true })
  const config = path.join(home, '.claude-b')
  const dir = path.join(config, 'projects', project.replace(/[^A-Za-z0-9]/g, '-'))
  const put = (file, body) => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body))
  }
  const write = (id, rows, min) => {
    const file = path.join(dir, `${id}.jsonl`)
    put(file, jsonl(rows.map((r) => (typeof r === 'string' ? r : { sessionId: id, cwd: project, ...r }))))
    fs.utimesSync(file, new Date(iso(min)), new Date(iso(min)))
    return file
  }
  const task = (id, status, blockedBy, subject, description) =>
    put(path.join(config, 'tasks', OLD, `${id}.json`), { id: String(id), subject, description, status, blocks: [], blockedBy })
  const agent = (id, meta, rows) => {
    const name = id.includes('/') ? id : `agent-${id}`
    put(path.join(dir, OLD, 'subagents', `${name}.meta.json`), meta)
    put(path.join(dir, OLD, 'subagents', `${name}.jsonl`), jsonl(rows))
  }
  const live = (id, status, profile = config) => {
    const file = path.join(profile, 'sessions', '1.json')
    put(file, { pid: process.pid, sessionId: id, status })
    return file
  }
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, TZ: 'UTC', CLAUDE_CODE_SESSION_ID: ME }
  const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: project, encoding: 'utf8', env })
  return { home, project, config, dir, put, write, task, agent, live, run }
}

const git = (dir, ...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'ignore', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } })

// ---- One invented session that hit its limit

const PASTE = ['Discount code half written', 'Write the discount rules', 'tests for add are green']
const LIMIT = { isApiErrorMessage: true, error: 'rate_limit' }

function stopped() {
  const w = world()
  const file = w.write(OLD, [
    user(0, '++m\nBuild the discount feature by docs/plan.md. You may push.'),
    said(1, [{ type: 'thinking', thinking: 'SECRET-THOUGHT' }]),
    said(1, tool('Agent', { description: 'Write the discount rules', prompt: 'long brief' })),
    queued(2, 'Round to two digits, please', 'human'),
    queued(2, 'AGENT-NOTE', 'task-notification'),
    user(3, '<task-notification>done</task-notification>', { origin: undefined }),
    user(4, 'This session is being continued.\nSummary:\nSUMMARY-HEAD\nopen: rounding', { isCompactSummary: true, origin: undefined }),
    said(5, tool('Write', { file_path: '/nowhere/HANDOVER.md', content: 'x' })),
    said(6, text('Discount code half written, tests for add are green.')),
    said(7, text("You've hit your weekly limit"), LIMIT),
    user(7, 'AGENT-NOTE', { origin: { kind: 'task-notification' } }),
    { type: 'ai-title', aiTitle: 'Discount feature' },
  ], 7)
  w.task(1, 'completed', [], 'add', 'about add')
  w.task(2, 'in_progress', ['1'], 'discount', 'about discount')
  w.task(10, 'pending', ['2'], 'rounding', 'about rounding')
  w.agent('a1', { description: 'Write the add rules', finished: true }, [said(3, text('add is done'))])
  w.agent('a2', { description: 'Write the discount rules', finished: true }, [said(6, text('half of discount.mjs')), said(7, text('limit'), LIMIT)])
  return { ...w, file }
}

const FACTS = {
  session: /^=== Session aaaaaaaa-1111-4111-8111-111111111111 "Discount feature"$/m,
  stopped: /^Stopped by: You've hit your weekly limit$/m,
  request: /^=== First request \(line 1\)\n\+\+m\nBuild the discount feature by docs\/plan\.md\. You may push\.$/m,
  queued: /line 4\] Round to two digits, please$/m,
  tasks: /^#2 in_progress: discount \| about discount\n#10 pending after #2: rounding \| about rounding\n#1 completed: add$/m,
  summary: /line 7\)\nSUMMARY-HEAD\nopen: rounding$/m,
  cutAgent: /^a2 "Write the discount rules" NOT FINISHED .*: half of discount\.mjs$/m,
  doneAgent: /^a1 "Write the add rules" finished .*: add is done$/m,
  words: /line 9\] Discount code half written, tests for add are green\.$/m,
}
const LEAK = /SECRET-THOUGHT|AGENT-NOTE|task-notification/

for (const [name, argsOf] of [
  ['its id', () => [OLD]],
  ['the start of its id', () => ['aaaaaaaa']],
  ['its transcript', (w) => [w.file]],
  ['phrases of its screen', () => PASTE],
  ['nothing', () => []],
]) {
  test(`GIVEN a session that hit its limit WHEN asked by ${name} THEN the brief holds request, tasks, agents and last words, no thinking, no notifications`, () => {
    const w = stopped()

    const r = w.run(...argsOf(w))

    const facts = Object.entries(FACTS).map(([k, re]) => [k, re.test(r.stdout)])
    assert.deepEqual({ rc: r.status, facts, isLeaking: LEAK.test(r.stdout) }, { rc: 0, facts: Object.keys(FACTS).map((k) => [k, true]), isLeaking: false }, r.stdout + r.stderr)
  })
}

// ---- Which session

const FIRST = (r) => r.stdout.split('\n').filter((l) => l.startsWith('=== Session')).map((l) => l.split(' ')[2])

test('GIVEN a newer session that only got the paste or searched for it WHEN asked by phrases THEN the author of the phrases wins', () => {
  const w = stopped()
  const search = `grep -l "${PASTE.join('" "')}" ~/.claude*/projects/*/*.jsonl`
  w.write(NEW, [user(20, PASTE.join('\n')), said(21, tool('Bash', { command: search }))], 21)
  w.write(ME, [user(30, PASTE.join('\n')), said(31, text(PASTE.join('\n')))], 31)

  const r = w.run(...PASTE)

  assert.deepEqual(FIRST(r), [OLD], r.stdout)
})

test('GIVEN two sessions with the only phrase WHEN asked THEN both are listed, newest first, and none is told', () => {
  const w = stopped()
  w.write(NEW, [user(20, 'hi'), said(21, text(PASTE[0]))], 21)

  const lines = w.run(PASTE[0]).stdout.trim().split('\n').map((l) => l.replace(/-.*/, ''))

  assert.deepEqual(lines, ['Not clear which session, call again with one id:', '1/1  bbbbbbbb', '1/1  aaaaaaaa'], 'list')
})

test('GIVEN a busy neighbour in the folder WHEN asked by its id and by nothing THEN it is told as running, and the last session is the one that stopped', () => {
  const w = stopped()
  w.write(NEW, [user(20, 'other work'), said(21, text('on it'))], 21)
  w.live(NEW, 'busy')

  const heads = [w.run(NEW), w.run()].map((r) => /^=== Session (\S+).*\nState: (.*), last write/m.exec(r.stdout)?.slice(1))

  assert.deepEqual(heads, [[NEW, `RUNNING (pid ${process.pid}, busy)`], [OLD, 'ended, its agents too']], 'id and state')
})

test('GIVEN unknown rows, a broken line, a plan alone, a phrase nobody wrote and the id of no session WHEN asked THEN each answer says so with rc 0', () => {
  const w = world()
  w.write(OLD, [{ type: 'novel', body: 'x' }, '{broken'], 1)
  w.write(NEW, [said(1, tool('ExitPlanMode', { plan: '# PLAN-ALONE' })), said(2, text(`names ${ME}`))], 2)

  const answers = [
    [[OLD], /, 1 rows unreadable\n[\s\S]*format this script does not know/],
    [[NEW], /^=== Plan \(line 1\)\n# PLAN-ALONE$/m],
    [['never written'], /^No session contains any of these phrases\./],
    [[ME], /^No session with this id\./],
  ].map(([args, want]) => { const r = w.run(...args); return [r.status, want.test(r.stdout)] })

  assert.deepEqual(answers, Array(4).fill([0, true]), 'rc and sentence per question')
})

test('GIVEN a call with nothing WHEN the newest session is empty THEN the last one with words is told, and the first line asks for phrases of a pasted screen', () => {
  const w = stopped()
  w.write(NEW, [{ type: 'mode', mode: 'x' }, user(20, '<command-name>/effort</command-name>\n<command-args>high</command-args>')], 20)

  const lines = w.run().stdout.split('\n').slice(0, 2)

  assert.deepEqual(lines, [
    'Chosen without phrases: the last session of this folder. If the prompt holds a pasted screen, call again with phrases of it before anything else.',
    `=== Session ${OLD} "Discount feature"`,
  ], 'first lines')
})

test('GIVEN a project below a folder named projects WHEN asked by phrases THEN its own words still count as its own', () => {
  const w = world('projects/shop')
  w.write(OLD, [user(0, 'go'), said(1, text(PASTE.join('. ')))], 1)

  const first = w.run(...PASTE).stdout.split('\n')[0]

  assert.equal(first, 'Found by 3 of 3 phrases', 'first line')
})

test('GIVEN a successor that recreated the tasks WHEN asked by their three names THEN both sessions are listed', () => {
  const w = world()
  const names = ['Write the discount rules', 'Write the rounding', 'Merge the branch']
  const tasks = (min) => names.map((subject) => said(min, tool('TaskCreate', { subject })))
  w.write(OLD, [user(0, 'go'), ...tasks(1)], 1)
  w.write(NEW, [user(20, 'take over'), ...tasks(21)], 21)

  const lines = w.run(...names).stdout.trim().split('\n').map((l) => l.replace(/-.*/, ''))

  assert.deepEqual(lines, ['Not clear which session, call again with one id:', '3/3  bbbbbbbb', '3/3  aaaaaaaa'], 'list')
})

// `link` = what a second profile shares with the first; the session ran in the second one.
for (const [name, link] of [
  ['the whole folder projects', () => ''],
  ['the folder of this project', (w) => path.basename(w.dir)],
]) {
  test(`GIVEN two profiles that share ${name} by a link WHEN asked by id, phrases and nothing THEN one session is told, with the process and tasks of the profile it ran in`, () => {
    const w = world()
    const second = path.join(w.home, '.claude-c')
    w.write(OLD, [user(0, 'go'), said(1, text(PASTE.join('. ')))], 1)
    w.put(path.join(second, 'tasks', OLD, '1.json'), { id: '1', subject: 'rounding', status: 'pending', blockedBy: [] })
    const shared = path.join('projects', link(w))
    fs.mkdirSync(path.dirname(path.join(second, shared)), { recursive: true })
    fs.symlinkSync(path.join(w.config, shared), path.join(second, shared))

    const ended = w.run(OLD)
    w.live(OLD, 'idle', second)
    w.task(1, 'pending', [], 'stale copy in the first profile')
    const answers = [ended, w.run(OLD), w.run(...PASTE.slice(0, 2)), w.run()].map((r) => [FIRST(r), /^State: (\w+)/m.exec(r.stdout)?.[1], /^Profile: ([^,]*)/m.exec(r.stdout)?.[1], /^#1 .*$/m.exec(r.stdout)?.[0]])

    const told = (state) => [[OLD], state, second, '#1 pending: rounding']
    assert.deepEqual(answers, [told('unknown'), told('RUNNING'), told('RUNNING'), told('RUNNING')], 'session, state, profile, task per question')
  })
}

test('GIVEN a record of a dead session whose pid another program got WHEN told THEN the session has ended', () => {
  const w = stopped()
  const record = w.live(OLD, 'idle')
  fs.utimesSync(record, new Date(iso(7)), new Date(iso(7)))

  const state = /^State: ([^,]*)/m.exec(w.run(OLD).stdout)?.[1]

  assert.equal(state, 'ended', 'state')
})

// ---- The brief

test('GIVEN a skill command as first request, an answer in a dialog and an agent of a workflow WHEN told THEN all three are in the brief', () => {
  const w = world()
  w.write(OLD, [
    user(0, '<command-message>ship</command-message>\n<command-name>/ship</command-name>\n<command-args>build the cart, all four steps</command-args>'),
    user(1, [{ type: 'tool_result', tool_use_id: 't', content: 'answered' }], { origin: undefined, toolUseResult: { answers: { 'Which color?': 'Amber' } } }),
    said(2, text('on it')),
  ], 2)
  w.agent('workflows/wf_1/agent-w1', { description: 'Check the prices', finished: true }, [said(2, text('prices are right'))])

  const out = w.run(OLD).stdout

  const got = [/^=== First request.*\n.*$/m, /line 2\] .*$/m, /^w1 ".*" finished/m].map((re) => re.exec(out)?.[0])
  assert.deepEqual(got, ['=== First request (line 1)\n/ship build the cart, all four steps', 'line 2] Which color? -> Amber', 'w1 "Check the prices" finished'], out)
})

test('GIVEN long Cyrillic texts in every section, 90 open tasks and 40 agents WHEN told THEN the brief stays below the limit of the Bash tool and every open task is there', () => {
  const w = world()
  const long = 'длинный текст '.repeat(3000)
  const docs = Array.from({ length: 30 }, (_, i) => path.join(w.home, `документ-${i}.md`))
  docs.forEach((f) => w.put(f, 'x'))
  w.write(OLD, [
    ...Array.from({ length: 41 }, (_, i) => user(i, long)),
    said(41, tool('ExitPlanMode', { plan: `ПЛАН ${long}` })),
    ...docs.map((f) => said(41, tool('Write', { file_path: f }))),
    user(41, `Summary:\n${long}`, { isCompactSummary: true }),
    ...Array.from({ length: 9 }, (_, i) => said(42 + i, text(long))),
  ], 55)
  Array.from({ length: 90 }, (_, i) => w.task(i + 1, 'pending', [], long, long))
  Array.from({ length: 40 }, (_, i) => w.agent(`b${i}`, { description: long }, [said(1, text(long))]))

  const out = w.run(OLD).stdout

  const got = { isBelow: Buffer.byteLength(out) < 29000, open: out.match(/^#\d+ pending/gm)?.length, isBroken: out.includes('\uFFFD') }
  assert.deepEqual(got, { isBelow: true, open: 90, isBroken: false }, `${Buffer.byteLength(out)} bytes`)
})

test('GIVEN a line number WHEN added to the id THEN that row comes in full, without thinking', () => {
  const w = stopped()

  const rows = ['7', '2'].map((n) => w.run(OLD, n).stdout)

  assert.deepEqual(rows, ['This session is being continued.\nSummary:\nSUMMARY-HEAD\nopen: rounding\n', 'line 2: nothing readable\n'], 'summary row, thinking row')
})

test('GIVEN two worktrees, one named in the transcript, a successor that moved to the other and an older neighbour at work WHEN told THEN the named folders with their changes and both sessions are listed', () => {
  const w = world()
  const [named, silent] = ['shop-a', 'shop-b'].map((n) => path.join(w.home, n))
  git(w.project, 'init', '-b', 'main')
  git(w.project, 'commit', '--allow-empty', '-m', 'x')
  git(w.project, 'worktree', 'add', '-b', 'feat/a', named)
  git(w.project, 'worktree', 'add', '-b', 'feat/b', silent)
  w.put(path.join(named, 'new.txt'), 'x')
  w.write(OLD, [user(10, 'go'), said(11, tool('Bash', { command: `cd ${named} && ls` }))], 11)
  w.write(NEW, [user(20, `take over ${OLD}`), said(21, text('on it'), { cwd: silent })], 21)
  w.write('dddddddd-4444-4444-8444-444444444444', [user(5, 'long agent run')], 5)
  w.live('dddddddd-4444-4444-8444-444444444444', 'busy')

  const out = w.run(OLD).stdout

  const [folders, sessions] = ['Git folders it used', 'Other sessions in these folders'].map((h) => out.split(`=== ${h}\n`)[1]?.split('\n\n')[0].split('\n'))
  assert.deepEqual({ folders, sessions: sessions?.map((l) => l.match(/^\w+|ended|RUNNING|NAMES THIS SESSION/g)) }, {
    folders: [`${w.project}  branch main  clean`, `${named}  branch feat/a  1 uncommitted`],
    sessions: [['bbbbbbbb', 'ended', 'NAMES THIS SESSION'], ['dddddddd', 'RUNNING']],
  }, out)
})

// ---- The hand-over of the running session

// At work since minute 5: plan and spec, 12 finished tasks, two commands, timers, and agents of each state:
// a4 waits for its command, a5 was woken, a6 killed, a7 stopped while it waited, a8 woken after a stop.
function closing() {
  const w = world()
  const at = (name) => path.join(w.project, name)
  const [plan, spec, notes] = ['docs/plan.md', 'docs/cart-spec.md', 'notes.md'].map(at)
  for (const f of [plan, spec, notes]) w.put(f, 'x')
  git(w.project, 'init', '-b', 'main')
  git(w.project, 'add', '.')
  git(w.project, 'commit', '-m', 'first')
  w.put(at('заметка.md'), 'x')
  const note = (min, id, status, state) => user(min, `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>Agent "Agent ${id}" ${state}</summary>\n</task-notification>`, { origin: undefined })
  const call = (id, name, input) => said(8, [{ type: 'tool_use', id, name, input }])
  const result = (id, content, more) => user(6, [{ type: 'tool_result', tool_use_id: id, content }], { origin: undefined, ...more })
  const cron = (id, more, fields) => [call(id, 'CronCreate', { cron: '7 * * * *', prompt: `tick ${id}`, ...more }), result(id, `Scheduled ${more.recurring === false ? 'one-shot task' : 'recurring job'} ${id} (Every hour). Next run: soon.`, fields)]
  const file = w.write(OLD, [
    user(0, 'Строй корзину. Push yes, deploy no.'),
    said(1, tool('Read', { file_path: spec })),
    said(2, tool('ExitPlanMode', { plan: '# P', planFilePath: plan })),
    said(3, [{ type: 'tool_use', id: 'j1', name: 'Bash', input: { command: 'serve', description: 'Dev server', run_in_background: true } }]),
    said(3, [{ type: 'tool_use', id: 'j2', name: 'Bash', input: { command: 'build', description: 'Long build', run_in_background: true } }]),
    user(4, '<task-notification>\n<task-id>b2</task-id>\n<tool-use-id>j2</tool-use-id>\n<status>completed</status>\n</task-notification>', { origin: undefined }),
    said(5, tool('Write', { file_path: notes, content: 'x' })),
    ...[['a1', 'finished'], ['a4', 'is waiting on its own background work'], ['a5', 'finished']].map(([id, state]) => note(5, id, 'completed', state)),
    ...cron('gone', {}),
    call('d1', 'CronDelete', { id: 'gone' }),
    user(6, '++end'),
    ...cron('early', {}),
    call('d2', 'CronDelete', { id: 'early' }),
    call('b1', 'Bash', { command: `sh "run-node.sh" "${SCRIPT}" --own HANDOVER.md -` }),
    ...cron('drafted', { cron: '1 2 3 4 *', recurring: false }),
    call('d3', 'CronDelete', { id: 'drafted' }),
    ...Array.from({ length: 60 }, (_, i) => user(7, `ruling ${i + 10} ${'ж'.repeat(200)}`)),
    user(7, 'я'.repeat(2600)),
    note(6, 'a6', 'killed', 'was stopped'),
    result('s7', '{"message":"Successfully stopped task: a7 (Agent a7)"}'),
    note(5, 'a7', 'completed', 'is waiting on its own background work'),
    note(5, 'a8', 'killed', 'was stopped'),
    ...cron('live', {}),
    ...cron('fired', { recurring: false }, { toolUseResult: { nextFireAt: Date.parse(iso(7)) } }),
    { type: 'pr-link', prUrl: 'https://github.com/x/shop/pull/7' },
    { type: 'derived-from', sessions: [{ id: NEW, via: 'clear' }] },
  ], 8)
  Array.from({ length: 12 }, (_, i) => w.task(i + 1, 'completed', [], `done ${i + 1}`))
  w.task(13, 'in_progress', ['12'], 'rounding', 'about rounding')
  w.task(14, 'pending', ['13'], 'deploy', 'about deploy')
  w.put(path.join(w.config, 'sessions', '1.json'), { pid: process.pid, sessionId: OLD, status: 'busy', startedAt: Date.parse(iso(5)) })
  const ends = [['a1', { finished: true }, 5], ['a2', {}, 3], ['a3', {}, 7], ['a4', { finished: true }, 5], ['a5', { finished: true }, 6], ['a6', {}, 6], ['a7', { finished: true }, 6], ['a8', {}, 7]]
  for (const [id, meta, min] of ends) {
    w.agent(id, { description: `Agent ${id}`, ...meta }, [said(min, text(`word of ${id}`))])
    fs.utimesSync(path.join(w.dir, OLD, 'subagents', `agent-${id}.jsonl`), new Date(iso(min)), new Date(iso(min)))
  }
  const env = { PATH: process.env.PATH, HOME: w.home, USERPROFILE: w.home, TZ: 'UTC' }
  const own = (args, input = '', id = OLD) => spawnSync(process.execPath, [SCRIPT, '--own', ...args], { cwd: w.project, encoding: 'utf8', input, env: id === '' ? env : { ...env, CLAUDE_CODE_SESSION_ID: id } })
  return { ...w, file, plan, spec, notes, own }
}
const section = (out, head) => out.trimEnd().split(`### ${head}\n\n`)[1]?.split('\n\n')[0].split('\n')

// Without the variable the record of the calling process names the session.
for (const [name, id] of [['its variable', OLD], ['the record of the process above', '']]) {
  test(`GIVEN a session at work, known by ${name} WHEN it writes its hand-over with notes THEN notes, words, tasks, agents, timers, Git, plan and transcripts stand in their part and the prompt names what to read`, () => {
    const w = closing()
    const target = path.join(w.project, '.claude', 'reports', 'x_handover', 'HANDOVER.md')

    const r = w.own([path.relative(w.project, target), '-'], 'GOAL: корзина\n\n**READ IF NEEDED:**\nWhy no tax\n', id)

    const out = fs.readFileSync(target, 'utf8')
    const [must, later] = out.split('## READ IF NEEDED')
    assert.deepEqual({
      rc: r.status,
      notes: [must.includes('## MUST READ\n\nGOAL: корзина\n\n###'), later.startsWith('\n\nWhy no tax\n\n###')],
      words: section(must, 'What the user said, word for word up to a "…" that marks a cut').filter((l, i, all) => i < 3 || i > all.length - 3),
      tasks: section(must, 'Tasks').slice(1).map((l) => l.replace(/ completed:.*/, '')),
      agents: section(must.replace(/cut off at \d\d:\d\d/, 'cut off'), 'Agents running or cut off'),
      timers: section(must, 'Timers of this session, deleted at its end: create them again if the work still needs them'),
      jobs: section(must, 'Commands and timers in the background, not known to have ended'),
      git: section(must.replace(/HEAD \w+/, 'HEAD #'), 'Git'),
      plan: [section(must, 'Plan'), section(must, 'Specs and other plans'), section(later, 'Documents it wrote')],
      transcripts: section(later, 'Transcripts: never read one whole, search them').filter((l) => /^- [OT]/.test(l)),
      finished: section(later, 'What its finished agents reported'),
      prompt: r.stdout.split('\n').slice(1),
    }, {
      rc: 0,
      notes: [true, true],
      words: ['- [2026-01-05 10:00, line 1] Строй корзину. Push yes, deploy no.', `(34 left out here: lines 14, ${Array.from({ length: 33 }, (_, i) => i + 22).join(', ')})`, `- [2026-01-05 10:07, line 55] ruling 43 ${'ж'.repeat(200)}`, `- [2026-01-05 10:07, line 81] ruling 69 ${'ж'.repeat(200)}`, `- [2026-01-05 10:07, line 82] ${'я'.repeat(2500)}…`],
      tasks: ['- #13 in_progress: rounding | about rounding', '- #14 pending after #13: deploy | about deploy', ...Array.from({ length: 10 }, (_, i) => `- #${i + 3}`)],
      agents: ['- a3 "Agent a3" RUNNING: word of a3', '- a8 "Agent a8" RUNNING: word of a8', '- a5 "Agent a5" RUNNING: word of a5', '- a4 "Agent a4" RUNNING: word of a4', '- a6 "Agent a6" CUT OFF: word of a6', '- a2 "Agent a2" CUT OFF: word of a2'],
      timers: ['- 7 * * * *: tick early', '- 1 2 3 4 *, once: tick drafted', '- 7 * * * *: tick live'],
      jobs: ['- Bash (line 4): Dev server'],
      git: [`- ${w.project}  branch main  1 uncommitted, no upstream branch, HEAD # first`, '  - `?? заметка.md`', '- Pull request https://github.com/x/shop/pull/7, check whether it is open'],
      plan: [[`- ${w.plan}`], [`- ${w.spec}`], [`- ${w.notes}`]],
      transcripts: [`- Own: ${w.file}`, `- The session before this one, up to /clear: ${path.join(w.dir, `${NEW}.jsonl`)}`],
      finished: ['- a1 "Agent a1" finished: word of a1', '- a7 "Agent a7" finished: word of a7'],
      prompt: [
        'Timers still set, delete them with CronDelete: live. The hand-over keeps their text.',
        'Still running: a3 "Agent a3", a8 "Agent a8", a5 "Agent a5", a4 "Agent a4". Send this now, marked DRAFT.',
        `When the last one is back, always run this call again with ${path.join(path.dirname(target), 'HANDOVER-FINAL.md')}, only the call writes it, and send the prompt it prints, marked FINAL.`,
        '```text',
        `Read ${target} first: the hand-over of another session.`,
        `It was session ${OLD} in ${w.project}.`,
        `Must read: ${w.plan}, ${w.spec}`,
        '<further files: must read, then if needed>',
        '<2-3 notes that cannot wait: next step, traps, what not to touch>',
        'These are claims: check files and Git before you continue.',
        '```',
        '',
      ],
    }, r.stdout + r.stderr + out)
  })
}

for (const [marker, isMarker] of [['READ IF NEEDED\n', true], ['read if needed:\n', true], ['## Read if needed\n', true], ['**READ IF NEEDED**\r\n', true], ['- **Read if needed:** \n', true], ['- Read if needed docs/a.md\n', false], ['READ IF NEEDED: ', false]]) {
  test(`GIVEN notes with the line ${JSON.stringify(marker)} WHEN written THEN it parts them only if it stands alone, and without a running agent the prompt is sent once`, () => {
    const w = world()
    w.write(OLD, [user(0, 'go'), said(1, text('ok'))], 1)

    const r = spawnSync(process.execPath, [SCRIPT, '--own', 'h.md', '-'], { cwd: w.project, encoding: 'utf8', input: `GOAL\n\n${marker}- why\n`, env: { PATH: process.env.PATH, HOME: w.home, USERPROFILE: w.home, TZ: 'UTC', CLAUDE_CODE_SESSION_ID: OLD } })

    const [must, later] = fs.readFileSync(path.join(w.project, 'h.md'), 'utf8').split('## READ IF NEEDED').map((part) => part.split('### ')[0].split('## MUST READ').pop().trim())
    assert.deepEqual([must, later, r.stdout.split('\n')[1]], [isMarker ? 'GOAL' : `GOAL\n\n${marker}- why`, isMarker ? '- why' : '', 'No agent is running: send this once, marked FINAL.'], r.stdout + r.stderr)
  })
}

test('GIVEN closed tasks, no notes, a running agent and a final hand-over already there WHEN written THEN the file says why no task is there, and the answer asks for the notes and names a free file', () => {
  const w = world()
  w.write(OLD, [user(0, 'go'), said(1, tool('TaskCreate', { subject: 'add' }))], 1)
  w.agent('a1', { description: 'Agent a1' }, [said(1, text('x'))])
  const file = path.join(w.project, 'HANDOVER-FINAL.md')
  const env = { PATH: process.env.PATH, HOME: w.home, USERPROFILE: w.home, TZ: 'UTC', CLAUDE_CODE_SESSION_ID: OLD }

  const r = spawnSync(process.execPath, [SCRIPT, '--own', file, '-'], { cwd: w.project, encoding: 'utf8', input: ' \n', env })

  assert.deepEqual([r.status, section(fs.readFileSync(file, 'utf8'), 'Tasks'), ...r.stdout.split('\n').slice(1, 4)], [
    0,
    ['No open task on record. Finished ones are not kept: Claude Code empties its task folder once all are closed.'],
    `MISSING: your notes. Goal and next step stand nowhere: write them below "## MUST READ" in ${file} with your edit tool before you send the prompt.`,
    'Still running: a1 "Agent a1". Send this now, marked DRAFT.',
    `When the last one is back, always run this call again with ${path.join(w.project, 'HANDOVER-FINAL-2.md')}, only the call writes it, and send the prompt it prints, marked FINAL.`,
  ], r.stdout + r.stderr)
})

test('GIVEN fourteen worktrees named and the work gone on in the last WHEN the brief and the hand-over are written THEN both begin with that one and count what they leave out', () => {
  const w = world()
  const trees = Array.from({ length: 13 }, (_, i) => path.join(w.home, `wt${i + 10}`))
  git(w.project, 'init', '-b', 'main')
  git(w.project, 'commit', '--allow-empty', '-m', 'x')
  for (const t of trees) git(w.project, 'worktree', 'add', '--detach', t)
  w.write(OLD, [user(0, trees.join(' ')), user(1, 'here', { cwd: trees[12] })], 1)

  const outs = [w.run(OLD), spawnSync(process.execPath, [SCRIPT, '--own'], { cwd: w.project, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: w.home, TZ: 'UTC', CLAUDE_CODE_SESSION_ID: OLD } })].map((r) => r.stdout)

  const lists = [outs[0].split('=== Git folders it used\n')[1].split('\n\n')[0].split('\n'), section(outs[1], 'Git')].map((l) => [l.length, l[0].replace(/^- /, '').split('  ')[0], l[12]])
  assert.deepEqual(lists, [0, 1].map(() => [13, trees[12], '(2 more worktrees left out)']), outs.join('\n'))
})

test('GIVEN an input that says something and never ends WHEN the hand-over is written THEN it takes what came and ends by itself', async () => {
  const w = world()
  w.write(OLD, [user(0, 'go')], 1)
  const child = spawn(process.execPath, [SCRIPT, '--own', 'h.md', '-'], { cwd: w.project, stdio: ['pipe', 'ignore', 'ignore'], timeout: 120000, env: { PATH: process.env.PATH, HOME: w.home, USERPROFILE: w.home, CLAUDE_CODE_SESSION_ID: OLD } })
  child.stdin.write('GOAL half')

  const [code, signal] = await new Promise((resolve) => child.on('exit', (...end) => resolve(end)))

  assert.deepEqual([code, signal, fs.existsSync(path.join(w.project, 'h.md')) && fs.readFileSync(path.join(w.project, 'h.md'), 'utf8').includes('## MUST READ\n\nGOAL half\n')], [0, null, true], 'rc, signal of the 2 min guard, notes kept')
})

test('GIVEN no file, a file that exists, a name that is no .md and a session without a transcript WHEN the hand-over is asked for THEN the facts are printed or the reason, and nothing is written', () => {
  const w = closing()
  const before = fs.readdirSync(w.project, { recursive: true })

  const answers = [
    [w.own([]), /^# Hand-over of session aaaaaaaa[\s\S]*\nWritten nowhere\.\nMISSING: .* write them into the hand-over yourself before .*\nTimers .*: live\. .*\nStill running: .*\nWhen the last one is back, always complete the hand-over and send its prompt again, marked FINAL\.\n```text\nRead <path of the hand-over> first:/],
    [w.own(['notes.md', '-'], 'new'), /^takeover: .*notes\.md exists and stays as it is/],
    [w.own(['notes.txt']), /^takeover: --own takes one new \.md file/],
    [w.own(['new.md'], '', ME), /^takeover: the running session is unknown/],
  ].map(([r, want]) => [r.status, want.test(r.stdout)])

  assert.deepEqual({ answers, files: fs.readdirSync(w.project, { recursive: true }), notes: fs.readFileSync(w.notes, 'utf8') }, { answers: [[0, true], [1, true], [1, true], [1, true]], files: before, notes: 'x' }, 'rc and sentence per call, files')
})
