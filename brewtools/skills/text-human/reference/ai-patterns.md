# AI Tells -- Strip / Surface (PASS 1)

Tiers:
- HIGH = mechanical artifact, ~zero human FP, single hit actionable.
- MED = real LLM-skew but present in human writing, act ONLY on a cluster: 3+ hits (sec 4 rows or repeats) in one paragraph, list or comment block; never on one instance.
- weak = >50% FP folklore that mislabels non-native writers (detectors hit 61% FP on non-native English and flag the US Constitution); at most a tiebreaker inside an already-flagged passage.

Action key: strip = remove safely. rewrite = reword plainly with the facts already there (never add a specific). flag = surface to human, NEVER auto-edit (behavior-changing).

---

## 1. Universal-strip (HIGH, safe all flows)

| Pattern | Action | Scope | Src |
|---|---|---|---|
| Chat scaffolding: "Certainly!", "Absolutely!", "Great question!", "Sure, here's", "I hope this helps", "Here's the rewritten/revised" | strip | prose+chat | DeGPT |
| Sycophancy / service closers: "You're absolutely right", "Happy to help", "I'd love to share", "Feel free to reach out", "Let me know if you have any other questions" | strip | prose+chat | DeGPT |
| Emoji bullets / emoji headings (`- ✨ **Feature:**`, `## 🚀 Setup`) | strip the emoji (keep the item text) | docs, commit/PR | Netcraft |
| Self-reference: "As an AI language model", "As a large language model", knowledge-cutoff/refusal phrasing | strip | all | Wikipedia |
| Broken model markup: `oaicite`, `contentReference`, invalid DOIs, stray tokens | strip | all | Wikipedia |
| AI self-attribution comment: `// AI-generated`, `// Added by AI`, `# Claude suggestion`, `# TODO (AI)` | strip | code | Gatech |
| Co-author/bot trailer, generator banner: `Co-Authored-By: <bot>` | strip | code/commit | Gatech |
| Prompt/instruction residue as comment: `# Remember to paste...`, `// Replace with your...` placeholder narration | strip | code | Netcraft |
| Unicode artifacts | per sec 7 (context table); never inside protected spans | all | Gatech |

## 2. Prose tells

| Pattern | Action | Tier | Src |
|---|---|---|---|
| Opener "In today's fast-paced world / rapidly evolving landscape" | rewrite | HIGH | GPTZero (107x) |
| High-ratio phrases: "plays a significant role in shaping" (182x), "aims to explore" (50x), "notable works include" (120x) | rewrite | HIGH | GPTZero |
| "It's important to note / worth noting / worth mentioning" | strip/rewrite | MED-HIGH | Wikipedia |
| Trailing "-ing" significance tail: "...reshaping industries, highlighting their significance" | rewrite | MED-HIGH | Wikipedia |
| Copula avoidance: "serves as / stands as a testament" for is/are | rewrite | MED | Wikipedia |
| "Despite its... challenges" / "Challenges and Future" rigid template | rewrite | MED-HIGH | Wikipedia |
| Bold lead-in label: `**Key point:** ...` | strip-bold | MED | Wikipedia |

## 3. Code tells

| Pattern | Action | Tier | Src |
|---|---|---|---|
| Comment restates the line below, zero added info: `// Loop through users` over a `for`, `// Initialize the list`, `// Check if null` | strip | HIGH on density | Symantec |
| Comment on nearly every line / line-by-line narration | strip-redundant | HIGH density | Infosecurity |
| Tutorial framing: "Here we...", "Now we...", "First, we...", "Note that..." | strip/rewrite | MED-HIGH | Sohail |
| Emoji in comments/debug: `// 🔍 Search`, `print("✅ Done")` | strip | HIGH | Netcraft |
| Docstring/JavaDoc restates signature: `@param userId The user ID` = reworded identifier | strip-redundant | MED | Kuryuliya |
| Print/log narrating trivial steps: `print("Starting loop...")` | strip | MED | Netcraft |

> Never blanket-strip docstrings (only lines == reworded identifier): high-level JavaDoc is where AI is good.

## 4. Density-signals (MED -- act ONLY when several co-occur)

Tell regex (Grep, post-write check; a rewritten sentence must not match):
`(?i)\b(leverag\w*|utiliz\w*|robust|seamless\w*|streamlin\w*|harness\w*|embark\w*|delv\w*|tapestry|pivotal|testament|landscape|realm|ecosystem|foster\w*|furthermore|moreover|game-changer|unlock\w*|empower\w*|crucial|comprehensive|myriad|not just|more than an? \w+:|whether you're|important to note|worth noting)\b`

| Pattern | Action | Src |
|---|---|---|
| Excess-vocabulary cluster: delve, underscore, showcase, meticulous, tapestry, intricate, pivotal, testament, resonate + crucial/comprehensive/notably | rewrite | PMC |
| Spatial-metaphor set: landscape, realm, ecosystem, navigate, foster | rewrite | Dead Language Society |
| Corporate verbs: leverage, harness, utilize, robust, seamless, streamline, embark | rewrite | Decrypt |
| Promotional tone on neutral topic: "nestled in the heart of", "rich cultural heritage" | rewrite | Wikipedia |
| Transition stacking: "Furthermore, Moreover, Additionally" (esp. moreover) | rewrite | Wikipedia |
| "plays a crucial/vital/significant role" | rewrite | Wikipedia |
| "a wide range / myriad of / treasure trove of / diverse array" | rewrite | hyacinth.ai |
| Empty hedge "both approaches have merit / it depends" with no stance | strip (never supply the missing stance) | DeGPT |
| Negative parallelism "It's not X, it's Y" / "not just X, but Y" -- density only, common in humans | rewrite | Wikipedia |
| Low burstiness / metronomic cadence (sentences 18-24 words, uniform paragraphs) | flag-rewrite | duey.ai; Muñoz-Ortiz 2023 (human sentence lengths more scattered) |
| Elegant variation: one referent named 3+ different ways in a paragraph ("the tool ... the solution ... the platform"); counts as one hit | rewrite to one name (`human-patterns.md` Lexical repetition) | Wikipedia (WP:AIELEVAR) |
| Section-banner overuse `# ===== HELPERS =====` in trivial files | strip | Diatom |
| Hype verbs/nouns: game-changer, unlock, elevate, empower, supercharge, unleash | rewrite | house (2026 review) |
| Tutorial hooks / closers: "Let's dive in", "Let's delve into", "In summary", "Overall," as a closing line, "Ultimately," | rewrite/strip | house (2026 review) |
| Audience straddle: "Whether you're X or Y" | rewrite | house (2026 review) |
| Stacked adjective triads repeated ("scalable, reliable, and secure"); a single triad = leave | rewrite | house (2026 review) |
| Double hedge: "may potentially", "could possibly", "might perhaps" | rewrite (one hedge) | house (2026 review) |
| Bold-label lists `1. **Flexibility** -- ...`, `**TL;DR:**` on a short reply | strip-bold | Wikipedia |
| Over-headed markdown: H2/H3 or TL;DR on text under ~10 lines, a heading per paragraph | strip headings | house (2026 review) |

## 5. Surface-for-review (behavior-changing -- NEVER auto-strip)

| Pattern | Tier | Src |
|---|---|---|
| Hallucinated package/method/URL refs: `import superjson_utils`, fake github URLs | HIGH | CACM (>half generated URLs hallucinated) |
| Fabricated issue/ticket refs: `// Fixes BUG-001` -- only strip if ID resolves to nothing, else surface | MED | R2 |
| Try/except wrapping everything | MED | Sohail |
| Repeated defensive checks: `if (arr && arr.length>0)` repeated | MED | R2 |
| Empty/generic catch-all: `catch (Exception e) {}` | MED | Diatom |
| Placeholder TODO logic in otherwise-complete code | MED | R2 |
| Ceremonial naming: `currentLoggedInUserAuthTokenValue` | MED | Kuryuliya |
| Unnecessary helper/abstraction layers, duplicated utilities | MED-HIGH | GitHub Blog |
| Inconsistent naming drift in one unit: `userData`->`user_data`->`data` | MED | R2 |
| Tests asserting only happy path, CI gaming (`npm test \|\| true`, deleted tests) | HIGH | GitHub Blog |

## 6. DROPPED / weak-only (do NOT flag standalone)

| Pattern | Why dropped |
|---|---|
| Em-dash overuse | folklore; heavy in essayists (sec 7 covers code comments and commits only) |
| Single rule of three / tricolon | standard human device (repeated stacks: sec 4) |
| "Not only...but also" | common in humans, esp. listicles |
| Smart/curly quotes in prose | auto-inserted by Word/Docs/CMS -- tool artifact (sec 7) |
| Clean grammar, standalone "In conclusion" | classic FP (Constitution, ESL) |
| Single vocab word (one "delve") | corpus signal is statistical over millions |
| Title Case headings | also house style |
| "Picture this / Imagine this" | standard human hook |
| Sterile/"too clean" code | formatters confound; AI code "usually looks fantastic" |
| 3+ blank lines, trailing whitespace | formatters collapse; safe cosmetic but weak tell |

## 7. Unicode by context (the only unicode rule; flows point here)

Never inside protected spans (SKILL.md invariant 2): URLs, code, paths, literals, identifiers. An
artifact there -> surface. Detect with Grep (ripgrep syntax):
invisibles `[\x{00A0}\x{00AD}\x{200B}-\x{200F}\x{2028}\x{2029}\x{202A}-\x{202E}\x{2060}\x{FEFF}]`,
mixed-script words `[A-Za-z][А-Яа-яЁё]|[А-Яа-яЁё][A-Za-z]`.

| Character | Code comments, docstrings, commit messages | EN prose (docs, article, social) | RU prose |
|---|---|---|---|
| Zero-width U+200B-200D, U+2060, mid-file U+FEFF, soft hyphen U+00AD | strip | strip | strip |
| Bidi controls U+202A-202E, U+2066-2069 | surface (Trojan Source risk) | strip | strip |
| U+2028/2029 line/para separators | newline | newline | newline |
| NBSP U+00A0 | regular space | keep between number and unit; else regular space | keep (before `—`, number+unit, initials, short prepositions) |
| Homoglyph (mixed-script word) | fix to the word's script; in an identifier -> surface (bug) | fix to the word's script | fix to the word's script |
| Em/en dash as punctuation | `--` (ranges `-`) | keep; a dash cluster with other tells -> restructure the sentence (comma, colon, period, parens), never `--` | keep `—`; ASCII ` -- `/` - ` between words -> ` — ` |
| Smart quotes | `"` / `'` | keep the file's majority style | keep `«»`, `„“`; never convert to ASCII |
| Arrows `→ ←` / ellipsis `…` / bullets `•` | `->` `<-` / `...` / `-` | keep | keep |
