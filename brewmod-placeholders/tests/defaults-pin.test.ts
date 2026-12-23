import { test, expect } from 'claude-code/testing'
import { PLACEHOLDER_FILES } from './parity/golden.generated'
import { bodyOf, golden } from './fixtures'

// Body sha256 + length of placeholders/*.md, front matter stripped; the kit cannot read the real files.
const SPEC_BODIES: Record<string, { sha256: string; len: number }> = {
  '+': { sha256: 'd4562f369fbf686497caba53b1676c9b6e97f354db10c8aa73cc8c1630bd0b9c', len: 808 },
  '+.plan': { sha256: 'e41c0498898501eb2ee60786bdd8f126806c8087e9647b60cc9543e3fb621c55', len: 133 },
  a: { sha256: 'fa60b51350dd27ce02c23439919fb79052d51b00e0570382c421d2baf8020429', len: 618 },
  'a.plan': { sha256: 'b80bc3765fe118d371d522488d5f44d756ef1dea98b8533348d814cb164afed6', len: 211 },
  c: { sha256: 'ede52200e684490627fd99e028d78a668497f84c4601eb1241de026243c523dd', len: 1100 },
  end: { sha256: '962e0832afba28d4b861fa60b9de390f483a57dfedc160d67bbdade638a1d2a7', len: 1268 },
  go: { sha256: 'd8965161cb38710557f795e7cede767f7e45d5df971085135da16bf43571df28', len: 596 },
  'go.plan': { sha256: '6cb6e955a98fa738532e41f81ea05f5c5ba75583695b4c319fef8e56d6d4d115', len: 372 },
  m: { sha256: '2fe4ab22ef9bf0102178dc1fe0cb79881e7c558d6e10fe1f957e295b5be3647f', len: 1983 },
  'm.plan': { sha256: '45d641b4266b300489b6c305e599cddb6523224f4213dfe02c526a15d9398ad3', len: 881 },
  r: { sha256: '38805d06ab3770d6cfaf2b7f6c6344f653af4400c64accd754e85e1322e5fc41', len: 597 },
  rr: { sha256: 'f5ea6dde5ba88bca7a098541896a745fcf90df4e2be0fb60e7db0dbb8407c6bf', len: 793 },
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
