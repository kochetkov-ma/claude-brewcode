import { test, expect } from 'claude-code/testing'
import { PLACEHOLDER_FILES } from './parity/golden.generated'
import { bodyOf, golden } from './fixtures'

// Body sha256 + length of placeholders/*.md, front matter stripped; the kit cannot read the real files.
const SPEC_BODIES: Record<string, { sha256: string; len: number }> = {
  '+': { sha256: '959231f709a7faeb9796b0134c2538892d430a273f5e83352966274ab248190f', len: 789 },
  '+.plan': { sha256: 'e41c0498898501eb2ee60786bdd8f126806c8087e9647b60cc9543e3fb621c55', len: 133 },
  a: { sha256: '27a38fadd1ab742a76302b1324dee4ab3826ab26f73df7608267f54f7ab2656f', len: 582 },
  'a.plan': { sha256: 'b80bc3765fe118d371d522488d5f44d756ef1dea98b8533348d814cb164afed6', len: 211 },
  c: { sha256: '0d469fe137d18ebb094d6852a13c9e5b54cc4ae96925a5d67996ca0d762b75c8', len: 1086 },
  end: { sha256: '962e0832afba28d4b861fa60b9de390f483a57dfedc160d67bbdade638a1d2a7', len: 1268 },
  fast: { sha256: 'b009f43566cbcba0b202e7eb1e3026462a85206e54659cf1308da373b6cb9d47', len: 1681 },
  go: { sha256: 'd8965161cb38710557f795e7cede767f7e45d5df971085135da16bf43571df28', len: 596 },
  'go.plan': { sha256: '6cb6e955a98fa738532e41f81ea05f5c5ba75583695b4c319fef8e56d6d4d115', len: 372 },
  m: { sha256: 'e4747824d819c5149d9c26fb67cb1793148e0387c91f1afb8c29bd44eaf4eafb', len: 1986 },
  'm.plan': { sha256: '5eacb01b3c26f9a716bc3ce885378723ec169cea19879df58487fb6f3590d265', len: 893 },
  r: { sha256: '146eded0ca6371b98d91c7049804ae7ebcebbc6eb83802f4348676e18e7cc90c', len: 599 },
  rr: { sha256: '86f3fa56380f26fc128a3868b2bda1b54271ad095e98b0b3447dfbb8e8cdcafa', len: 809 },
  take: { sha256: 'e0536f22dd93f0b3f920548c2ca5dd4be7933a098ef987eb0dbd37dfc49b0384', len: 826 },
}

const sha256 = async (s: string): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')

test('GIVEN the fourteen default definitions WHEN their bodies are hashed THEN each sha256 and length equals the pinned spec', async () => {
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
