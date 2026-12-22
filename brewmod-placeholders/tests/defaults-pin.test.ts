import { test, expect } from 'claude-code/testing'
import { PLACEHOLDER_FILES } from './parity/golden.generated'
import { bodyOf, golden } from './fixtures'

// Body sha256 + length of placeholders/*.md, front matter stripped; the kit cannot read the real files.
const SPEC_BODIES: Record<string, { sha256: string; len: number }> = {
  '+': { sha256: '7f958f074528a63dc5b28e266d98eaec16b977553f428d628629989b041a912a', len: 972 },
  '+.plan': { sha256: 'afdf6a5f91e68071c99527d67f61d63809fe8a13a4474c6359b4453713189637', len: 227 },
  a: { sha256: '800bab117329ef84889a78f08497f20a92f11850f84869b6a81766729f7a40ec', len: 757 },
  'a.plan': { sha256: 'd9207bb45cc68aa19352e3aae72c3c183d16994dc6cd63b2424f8d63ed1db03f', len: 335 },
  c: { sha256: '9551b387dee300cea21a3d21be4d233328fb425c95274a6d7495d13cd932648c', len: 1186 },
  end: { sha256: '38d5831250d132329d747715ed63569effb2640025dff60f5aa203637824c78d', len: 1102 },
  go: { sha256: '2e550c7f64f480a2af067e8381b758e56d6836e64709273acce56627d8a02a7e', len: 548 },
  'go.plan': { sha256: '8bf46fc242823459256b90baebf183fa746a2b3708a86b20bf599ec252e49f05', len: 392 },
  m: { sha256: '2b465866f9b4b9d585f81de5604ca74529386ebe2d5d0e0f021ad45de2a17615', len: 1428 },
  'm.plan': { sha256: '38cb51fcf2f2ae74337093ba6e21935811deba6adade8279851ecef29e81efa1', len: 885 },
  r: { sha256: '11749a6d6a7686900473ccb3960b6930739a3046964a15686a8878d048146d0a', len: 447 },
  rr: { sha256: '7f8ede703ae6f8c2c4057a37324018990f26ad593df8637267b2f1ab6b6b1a18', len: 738 },
  take: { sha256: '863fd41b1b8cf760621ad41790b487ab45d4fd436308ac154e3605d7eda17740', len: 860 },
}

const sha256 = async (s: string): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')

test('GIVEN the thirteen default definitions WHEN their bodies are hashed THEN each sha256 and length equals the pinned spec', async () => {
  const actual: Record<string, { sha256: string; len: number }> = {}
  for (const file of Object.keys(PLACEHOLDER_FILES)) {
    const body = bodyOf(file)
    actual[file] = { sha256: await sha256(body), len: body.length }
  }

  expect(actual, 'default body sha256 and length per file').toEqual(SPEC_BODIES)
})

const JOINS: [string, string, string][] = [
  ['m', 'spec-2', 'User typed `++m` — Manager + Plan Mode is active for this turn:'],
  ['+', 'spec-6', 'User typed `+++` in Plan mode — plan the task anti-drift cron:'],
  ['go', 'spec-10', 'User typed `++go` in Plan mode — Autonomous mode starts when the plan is approved:'],
  ['a', 'spec-11', 'User typed `++a` in Plan mode — the design is part of the plan:'],
]

test('GIVEN each body and its plan part WHEN joined under the plan header as plan mode sends them THEN the text equals its golden vector', async () => {
  const joined = JOINS.map(([name, id, header]) => [id, `${header}\n\n${bodyOf(name)}\n\n${bodyOf(`${name}.plan`)}`])

  expect(joined, 'plan-mode texts').toEqual(JOINS.map(([, id]) => [id, golden(id)]))
})
