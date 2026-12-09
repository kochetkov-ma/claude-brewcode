# Human-Injection Patterns by Domain (PASS 2)

Gated, separate from strip. Classify register FIRST -- misclassification is the main failure mode. Human-ness = burstiness (sentence-length variance) + one name per thing (lexical repetition, not synonym cycling) + plain verbs + keeping the concrete detail already present + the stance the author already takes + register fit. NOT new content; deliberate slips only per the Slips section (social by default, article only with `--typos`, never in formal contracts, legal text or docs).

---

## GLOBAL HARD-GUARDS (apply before any domain rule)

0. NO NEW CONTENT (SKILL.md invariant 1). Every claim, number, cause, feature, example, anecdote, opinion and persona traces to the input. A vague input stays vague in facts; only its wording changes. A missing "why" stays missing (surface a question at most). No invented persona, no fabricated quotes, no "my example" details.
1. Slips (deliberate typos, missed commas) ONLY per the Slips section below: social by default, article only on `--typos`. FORBIDDEN in code, comments, docstrings, docs, API, commit/PR, formal contracts, legal text, and inside any protected span, whatever the flag says. A slip in a command/path/identifier breaks correctness.
2. API / formal contracts / legal = STRIP-ONLY, inject DISABLED. Detect `/** */`, `@param`/`@return`/`@throws`, KDoc, docstrings, OpenAPI descriptions, legal text -> turn off inject, run strip-only.
3. NEVER fabricate references -- tickets, URLs, package names, citations. Omitting beats inventing.
4. Tune by weight, not on/off. Burstiness HIGH for essay/reddit, LOW for commit/API. Emoji incidental-only in chat. Hedges reddit-only, on real claims.

---

## Lexical repetition, not elegant variation (every prose register)

LLMs cycle synonyms for one referent ("the fire ... the blaze ... the inferno"; "the tool ... the
solution ... the platform"): a repetition-penalty artifact (WP:AIELEVAR). People reuse the word.
- In a sentence you rewrite, name a thing the way the previous sentence named it: same noun, or a
  pronoun when it is unambiguous. "The cache ... the cache" beats "the cache ... this layer".
- Not back to back: a pronoun or a dropped subject is fine when the referent is clear; never the
  same content word twice in one clause unless it is a term.
- Terms, product and proper names are fixed already (protected spans); this rule is about common
  nouns and verbs. Never merge two different things under one word -- that changes meaning.
- Plain verbs over stiff synonyms, where the input means the same: is/has over serves as/boasts,
  used over utilized, tried over attempted (WP:AISYNTAX). Leave human-common filler alone: "in
  order to", "the fact that", "really", "pretty", "one of the best" are not tells.

## Slips (deliberate human mistakes) -- gated: social by default, article only with `--typos`

Default and override (a flag or phrase anywhere in the prompt; the last one wins):

| Register | Default | `--typos` / with typos / с опечатками | `--no-typos` / no typos / без опечаток |
|---|---|---|---|
| social (reddit, forum, chat) | ON | ON | OFF |
| article (blog, essay) | OFF | ON | OFF |
| docs, commit/PR, code, API docs | OFF | OFF (forbidden; report "slips: forbidden in <flow>") | OFF |
| mixed (folder, commit files) | OFF | per file: social/article ON, rest OFF | OFF |

Budget by words of output (count them): under 25 -> 0, 25-150 -> 1, 151-250 -> 2, more -> 3 (~1 per
100 words, capped).
ON adds exactly the budget (minus existing slips); fewer only when no rewritten sentence qualifies.
The first slip is a spelling kind (apostrophe, its/it's, misspelling; RU «что то», тся/ться): a
missed comma alone is invisible to readers. Mix kinds after that. Place them only
in sentences PASS 2 rewrote, never two in one sentence, never in the first or last sentence.
Scan the input first: every slip already there (the kinds below, a missed comma included, plus
any misspelled common word) counts against the budget and its sentence stays as is: at or over the
budget -> add none. Never fix an existing slip (the author's or an earlier run's) unless the
prompt asks. A generic ask ("humanize", "sound natural", «очеловечь») never bypasses the stop rule.

Plausible kinds only (one edit a real typist makes; RAID's misspelling attack used a dictionary of
common misspellings for the same reason):

| EN | RU |
|---|---|
| missing apostrophe in a contraction: dont, cant, doesnt, im | missed comma before что/который/чтобы or after a вводное слово (кстати, короче, в общем) |
| its <-> it's | lowercase sentence start (chat register; not counted against the budget) |
| a known common misspelling: definately, seperate, recieve, occured, untill, wierd, alot | дефис -> пробел: что то, как то, кто то |
| a doubled or dropped letter, or two adjacent letters swapped, in a common word of 5+ letters (realy, exisiting) | the same in RU (кэширутся, сеичас); ё -> е in rewritten sentences (selective ё is the norm, not a slip; not counted) |
| missed comma after an intro word or before "but" | тся/ться in one common verb, at most once per text |

Never: inside a protected span (URL, email, code, path, command, flag, number, unit, version,
identifier, quote, ticket id, proper or product name); on a negation (not/never/не/ни), a number
word or a word that carries a fact; a change that yields another real word with a different
meaning (form/from, then/than, тся/ться where both forms read as a different sentence); inside a
heading or a list item. Meaning must survive a literal read.

Report every slip you add: the report line ends with "+N slips (<word>: <kind>, ...)", so the user
sees and can undo each one.
Idempotence: slips ride on the stop rule -- a run with no trigger adds none, and a re-run counts
the slips already there, so it adds nothing new.

## reddit / forum
ADD: lowercase sentence starts; slips per the Slips section; `imo`/`tbh` (lowercase=casual); hedges `imo/ymmv/afaik` on claims already made; lead with the poster's own anecdote if the input has one; parenthetical asides built from input facts; high burstiness, fragments OK.
AVOID: essay intros/conclusions, "In conclusion", balanced both-sides, marketing polish, uniform sentences.
GUARD: don't manufacture slang the poster wouldn't use, nor details (versions, features, prices) the input lacks.

## slack / discord / chat
ADD: fragments; no capitalization; slips per the Slips section; one thought per line; emoji sparingly+naturally (reaction not decoration); heavy contractions; clipped ("on it", "lgtm", "wfm").
AVOID: greetings/sign-offs, full paragraphs, numbered lists for a quick reply, emoji on every line.
GUARD: emoji density IS the tell -- over-injection reads bot-like.

## technical docs / README
ADD: clear imperative ("Click Submit", "Run the build"); move existing runnable examples forward (never write new ones); conversational-but-restrained, contractions OK, second person; varied sentence lengths.
AVOID: marketing/buzzwords, false-simplicity (`simply`, `it's easy`, `that simple`), `please` in instructions, slang, cutesy tone.
GUARD: No fake stance, no new capability claims. Humanize via tone and order only.

## commit / PR
ADD: terse subject (<=50 chars, 72 max), blank line, body ~72 cols; body = what + why when the input gives the why (never supply one), not how; real ticket refs in footer; PR = short "What changed / Why / How to test", answerable <1 min, each section only from content the input has.
AVOID: fluff, "fixes stuff", restating the diff, padding, two-page templates.
GUARD: NO fake tickets; no personality -- terseness IS the human signal; exact values unchanged (40ms stays 40ms); a stated why stays, a missing why stays missing.

## formal essay / published blog
ADD: high burstiness (mix lengths by choice; read-aloud test; a short sentence next to a long one); slips only on `--typos`; sharpen the thesis the text already states -- drop a hedging "it depends" only if the text takes a side elsewhere; keep its specifics up front; contractions, idiom, less-predictable word choice.
AVOID: symmetric both-sides + "ultimately it depends", uniform rhythm, abstraction-stacking, "Moreover/Furthermore" chains.
GUARD: Burstiness + stance are the levers.

## JavaDoc / API docs -- CLEAN-ONLY (inject DISABLED)
ADD (precision, not personality): third-person imperative ("Gets the foo", "Returns the bar" -- NOT "Get the foo"); explicit contract (null-handling, boundaries, ranges, corner cases); `@param`/`@return` lowercase, no trailing period; `@throws` conditional ("if the file could not be found"); lean, precise.
AVOID: explaining common terms, restating trivial impl, marketing, narrative voice, opinion.
GUARD (strongest): NEVER inject informality, contractions, stance, asides, burstiness-for-flavor, lowercase, typos.

---

## Per-domain weight matrix

| Signal | reddit | chat | tech-docs | commit/PR | essay/blog | API/formal |
|---|---|---|---|---|---|---|
| Burstiness | high | high | med | low | high | OFF |
| Contractions | high | high | OK | low | high | FORBIDDEN |
| Stance/opinion | high | med | none | grounded-why | high | FORBIDDEN |
| Emoji | rare | incidental | no | no | no | no |
| Hedges (imo/ymmv) | yes (real claims) | rare | no | no | no | no |
| Concrete specifics (keep, never add) | high | med | high (examples) | high (why) | high | high (contract) |
| Lexical repetition (one name per thing) | yes | yes | yes | yes | yes | terms only (already fixed) |
| Slips (Slips section) | ON | ON | OFF | OFF | `--typos` only | FORBIDDEN |
| Inject stage | ON | ON | ON | ON (terse) | ON | OFF |
