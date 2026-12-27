# The plan question

Header, options, size and default limit: `SKILL.md`, step 4. The text of the question is the whole plan.

## 1. Shape

Lines of up to 96 characters. Plain text with line breaks and spaces; no Markdown, no table.

1. **Headline:** project, direction, "Nothing is changed yet."
2. **NOW:** number of tests; local wall time (CPU, load of cores); CI median and its longest job. Unknown = "not measured", never a guess.
3. **Stages**, numbered, in the order of the work. Each: name and what happens to the number of tests; `-` one concrete change with a fact found in this project; `->` rough aim.
4. **Five closing lines, none left out:** KEPT SAFE (the critical areas by name), NOT TOUCHED, DELIVERY (the last step, and what does not happen), LIMIT (the most agents, not the expected number; hours for the stages before RULES and PROOF), RISK (one honest sentence).

## 2. Filled: fewer tests

```text
Plan for shop-api: fewer tests, faster CI, slow tests on your machine. Nothing is changed yet.

NOW  2,140 tests | local 9:40 (CPU 14:10, load 3 of 16) | CI 12:10, longest: test 10:50

1. SHARED SETUP  no test deleted
   - migrate one database, copy it per worker (now: 214 migrations)
   - use all cores, 7 fixed ports removed
   -> local about 3-4 min
2. CI
   - tests and image build side by side, package cache, stop outdated runs
   -> about 5-6 min
3. SLOW TESTS LOCAL
   - 41 load and browser tests -> `make test-heavy`, before each release
4. FEWER TESTS  2,140 -> about 1,200
   - out: copies, tests of mocks and of the framework
5. RULES FOR LATER  `.claude/rules/testing.md`: what earns a test; CLAUDE.md +2 lines
   - "cover all cases" in 2 agents goes, as do lines like it
6. PROOF
   - another agent breaks the code on purpose, old against new tests

KEPT SAFE  payments, sign-in, order data, public API
NOT TOUCHED  versions, required checks; a bug found is fixed in its own commit
DELIVERY  pull request; no merge, no release
LIMIT  8 agents; stages 1-4 stop after 3 hours, 5 and 6 always follow
RISK  a rare guard can get lost; every deleted test stays in Git
```

## 3. Filled: more tests

```text
Plan for ledger-web: more tests where mistakes cost most, CI not slower. Nothing is changed yet.

NOW  312 tests, 61 % of branches | local 1:05 (CPU 3:20, load 2 of 8) | CI 4:30, longest: test

1. SHARED SETUP  no test deleted
   - page tests share one browser environment (now: one per file)
   -> room for the new tests
2. NEW TESTS  about +90
   - refunds and rounding: 14 of 22 branches untested
   - who may see which invoice: no test for a foreign account
   - import of bank files: broken and empty files
3. CI
   - runs all of them; fails if a changed line has no test
   -> stays under 4:30
4. RULES FOR LATER  new `.claude/rules/tests-and-ci.md`, CLAUDE.md +2 lines
   - a change in refunds or access brings a test
5. PROOF
   - each new test must fail once when its rule is broken

KEPT SAFE  all 312 existing tests stay
NOT TOUCHED  versions, page design; a bug found is fixed in its own commit
DELIVERY  pull request; no merge, no release
LIMIT  8 agents; stages 1-3 stop after 3 hours, 4 and 5 always follow
RISK  new tests can show real bugs; big ones are listed, not fixed
```

## 4. Text

- The user's language, the labels too; their order stays. Words a non-specialist knows: "stop outdated runs", not "concurrency groups"; "jobs side by side", not "DAG".
- Every number comes from this project. Derived instead of measured -> the word "estimate" beside it. Aims are ranges in minutes; no percentages, no "x times faster".
- What leaves CI is called moved, with the command and when it is due.
- Its own line, because the yes covers only what is written: tests deleted, versions raised (own first stage), production code made faster, a new tool or dependency (a plugin for random order too), a paid or live service, an upload, a check renamed, a project rule changed, merge, release.
- DELIVERY with a release: "release by <the project's way>". The project has no release process: no release, and say so; never invent a tag. If the plan also changes the publishing steps: "the new steps are tried without upload first, then the release", or "it stops before the release".
- Fewer and Keep: no stage and no line with new tests; only a lost guard comes back.
- RULES FOR LATER: the home by path (new or existing) for tests, CI and how versions are raised, what the main file gets, the rules that change because they say the opposite. More of the same kind may turn up in the work: say "and lines like it". Answered No: no such stage, and NOT TOUCHED names "project rules, except names of deleted tests".
- A project rule the prompt overrides: its file and the new text.
- KEPT SAFE names what you found in this code, not a general list.
- Keep: no stage for cuts; PROOF = the same test names before and after. CI only: NOT TOUCHED starts with "tests". Two directions: one stage each, with its area in the name.
- LIMIT too small for a breaker and a reader (two agents): say so in its line, and offer no cuts, merges or new tests; speed and CI remain.
- Drop a stage without a real finding. Three stages are a good plan.

Too long? Shorten in this order: small items into "and 6 smaller ones"; facts in brackets; second aims. Never NOW, a line on deleting or moving tests, or the closing lines.

## 5. The answer

| Option | Description, in the user's language |
|---|---|
| `Start` | "<direction in five words>; runs to the end without more questions. If you write in between, Claude Code may ask for permissions" |
| `Change it` | "I ask you what. Or type it into the free text row" |
| `Stop` | "Nothing is changed" |

- `Change it` carries no text: ask once what to change, with likely answers as options. Free text is the change itself.
- Adjust also the lines that depend on it (aim, KEPT SAFE, LIMIT, RISK) and show the whole plan again. "Yes, but no pull request" is a change, not a start.

## 6. Special projects

| Case | In the plan |
|---|---|
| No CI | NOW: "no CI". Offer a stage "one job: lint, types, tests" only if CI is in the direction; else leave it out |
| No tests | NOW: "no tests". Stage 1: a runner that fits the stack, one test through a public entry; then the ranked list of `more.md` |
| No remote or no `gh` login | DELIVERY "branch with commits, not pushed"; CI times "not measured" |
| Tests already red | NOW: "17 fail today". First stage: find the cause; they are neither deleted nor counted as a gain |
| No full baseline yet | stage 1 starts with "measure the full run" |
| Loaded machine | NOW shows the load; add "times are rough, old and new are compared in turns" |
| CI has no tests or was cut lately | say it; put the work into the local command |
| Others work here now | NOT TOUCHED names their files or branches |
