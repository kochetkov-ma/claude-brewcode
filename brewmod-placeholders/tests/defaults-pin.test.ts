import { test, expect } from 'claude-code/testing'
import { PLACEHOLDER_FILES } from './parity/golden.generated'
import { bodyOf, golden } from './fixtures'

// Body sha256 + length of placeholders/*.md, front matter stripped; the kit cannot read the real files.
const SPEC_BODIES: Record<string, { sha256: string; len: number }> = {
  '+': { sha256: '11d3bbdfcb0bd7606f3229a6f3f205446d566d7dabb29fc049fcb7f2e835654d', len: 982 },
  '+.plan': { sha256: 'afdf6a5f91e68071c99527d67f61d63809fe8a13a4474c6359b4453713189637', len: 227 },
  a: { sha256: '800bab117329ef84889a78f08497f20a92f11850f84869b6a81766729f7a40ec', len: 757 },
  'a.plan': { sha256: 'd9207bb45cc68aa19352e3aae72c3c183d16994dc6cd63b2424f8d63ed1db03f', len: 335 },
  c: { sha256: '344bff401439d373238d88597c7d7f4f03d92e58ecdf20ea4700aec2864cea90', len: 1213 },
  go: { sha256: '2e550c7f64f480a2af067e8381b758e56d6836e64709273acce56627d8a02a7e', len: 548 },
  'go.plan': { sha256: '8bf46fc242823459256b90baebf183fa746a2b3708a86b20bf599ec252e49f05', len: 392 },
  m: { sha256: 'e6c8e0e1c0df6ee4641d5a1eb95d2ef178eb343955e02f499ad6817cbe713785', len: 1541 },
  'm.plan': { sha256: 'd4d9b2ab97c803a3f0a299d2f02dfe0a7f75caaef7f4f83f684db2d65386c102', len: 802 },
  r: { sha256: '11749a6d6a7686900473ccb3960b6930739a3046964a15686a8878d048146d0a', len: 447 },
  rr: { sha256: '7f8ede703ae6f8c2c4057a37324018990f26ad593df8637267b2f1ab6b6b1a18', len: 738 },
  take: { sha256: '863fd41b1b8cf760621ad41790b487ab45d4fd436308ac154e3605d7eda17740', len: 860 },
}

const sha256 = async (s: string): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')

test('GIVEN the twelve default definitions WHEN their bodies are hashed THEN each sha256 and length equals the pinned spec', async () => {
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
