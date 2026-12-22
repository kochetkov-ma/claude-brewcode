import { test, expect } from 'claude-code/testing'
import { PLACEHOLDER_FILES } from './parity/golden.generated'
import { bodyOf, golden } from './fixtures'

// Body sha256 + length of placeholders/*.md, front matter stripped; the kit cannot read the real files.
const SPEC_BODIES: Record<string, { sha256: string; len: number }> = {
  '+': { sha256: '4a130bdf8b2a35ff390026242c7b64e05d41f0b33ba09f817051ebae6921d9a6', len: 944 },
  '+.plan': { sha256: 'ac045761984fae0d43a6448a721f831ab565599bc149b6e1f379daf8ed2209df', len: 165 },
  a: { sha256: 'd1a58ed459471ed929aed6dfe9ae1a607dfb041ed053ecd1aff10a149a53268d', len: 724 },
  'a.plan': { sha256: 'a5e5271c1465db688aeb1ecab7b85394370c0965098e0778cd70442fe403328c', len: 217 },
  c: { sha256: 'fa1bd9f2b5a19a2e9bb627f9023ed20dacdfda1b2ff6c5affdbd1021b80dad56', len: 1164 },
  end: { sha256: '12794ca1f7925cc15206b7d79d61f152269d50d4e4e4f7ab169957ad2b422584', len: 1160 },
  go: { sha256: 'd8965161cb38710557f795e7cede767f7e45d5df971085135da16bf43571df28', len: 596 },
  'go.plan': { sha256: '6cb6e955a98fa738532e41f81ea05f5c5ba75583695b4c319fef8e56d6d4d115', len: 372 },
  m: { sha256: '817372a010b1f847567e321104532e53e0733bfb10217676292650e8e80c646f', len: 1758 },
  'm.plan': { sha256: 'd98a0c7ac1fd7948eea80ab3675dd1cd6a195b3be2fd5d8b062cd23a00a7b396', len: 828 },
  r: { sha256: '52d7d428642e4e3872c79ffc3eae3fa07cd1f9388223c0ef5f4d0a9d1943b372', len: 444 },
  rr: { sha256: 'b9976ec885e9108375d4da782a6bb482da4f1ea23b84df59d2eb0e26a71c7b7a', len: 700 },
  take: { sha256: 'e0536f22dd93f0b3f920548c2ca5dd4be7933a098ef987eb0dbd37dfc49b0384', len: 826 },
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
