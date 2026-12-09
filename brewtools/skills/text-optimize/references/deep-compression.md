# Deep Compression Reference

Deep mode compresses documents only a strong model reads (Opus, Fable, GPT-6 class): CLAUDE.md, rules, system prompts, agent and skill definitions, knowledge files. Human readability does not count. Facts, conditions, negations, modal strength and reasons must survive. The big savings come from deleting things, not from encoding them: lines the model would follow anyway, repeated examples, conditions repeated on every rule, stale dates and cross-file duplicates (R4: each of these cut 45-83% of its span). Dense notation comes after that and only where it saves measured tokens.

Contents: 1 Order of work, 2 Section weight table, 3 Block classes, 4 Techniques, 5 Dates, 6 Cross-file batches, 7 RU->EN opt-in, 8 Never in deep, 9 Stop condition, 10 Verifier brief, 11 Examples.

There is no multiplier target; measure tokens with a named tokenizer, never words (a word count hid a table that grew by +2.3% in tokens, R4). Max is retired: `-x` and `--max` run this mode.

## 1. Order of Work

1. Phase 1 returns the section weight table (§2), block classes, counter-default tags, the consumer model (V.4), the imperative count (V.1), contradictions (V.2), date classes (§5) and, on batches, the cross-file rows (§6).
2. Dedup (D.1-D.6), recording `kept <- dropped`.
3. Structural deletion: `removed-default` lines, enumeration collapse to one canonical example, stale dates, sections with no value.
4. Condition factoring, then key: value conversion of config-like facts.
5. Line pass: telegraph fact-lines, framing strip, ASCII operators, markdown strip, and a DICT only when it measures a net saving.
6. Run the stop condition (§9). Every drop goes in the ledger with its label.

## 2. Section Weight Table

Build it before editing and work on the heaviest low-value sections first. Columns: section, tokens (named tokenizer), dominant class, value (what the consumer loses without it: a requirement, a reason, a reference fact or nothing), action (keep, trim, drop or relocate) with a one-line reason.

## 3. Block Classes

These are the `rules-review.md` Block classes:
- `verbatim`: change nothing (0%).
- `strict` (safety, ask-first, irreversible actions, counter-default rules, output contracts, user-facing templates). Strict fixes the meaning, not the wording, so every strict line still gets the line pass:
  - one rule per line, never fused with another rule;
  - the modal word stays exactly as written;
  - the condition, scope and reason stay, but the reason shrinks to its core clause after `:` ("(work project)"-style incident tags stay);
  - telegraph form is expected: "Never X; Y." for an absolute original, no articles, copulas or "that";
  - no size cap. A file made mostly of strict rules still compresses; leaving it unchanged is not a valid result.
- `normal`: no limit. A dependent procedure keeps every step in its original order.

## 4. Techniques

Apply every row to every section, `strict` ones included, before deciding a section is done. A draft that saves less than 15% of the tokens (chars/4 as the proxy when no tokenizer runs) goes back through this table once more; report the rows that could not apply and why. That is an effort check, not a ratio target: facts still win.

`strong-only` marks a technique that a weaker reader may decode worse. Watch those rows on a Haiku canary; never use them when V.4 resolves a small model.

| Technique | Rule | Strong-only |
|---|---|---|
| `removed-default` | Delete lines that restate default behavior on the consumer model or what the repo already shows: think step by step, read before edit, be thorough, a generic double-check, a repo overview. Keep non-standard and counter-default rules. The verifier confirms each one | no |
| Canonical example | One example per rule. Keep a second only when it covers a different case; never delete the only one. Pruned examples are labelled `merged` | no |
| Condition factoring | Rules that share one condition become one `<condition>: a; b; c` line. Each clause keeps its own modal and reason; a `strict` rule takes its own line under the same condition label | yes |
| key: value | Config-like facts become one `key: value` line each. Use a table only for 3 or more attributes per row, never for 2-column key/value data | yes |
| Framing strip | Drop "You should", "It is important to", "Please note", "Make sure that". Keep `should`/`prefer` as words; a `must`/`never` line may become a bare imperative | no |
| `Never` | Write `Never X` instead of "do not X" only when the original is already absolute (must not, never, under no circumstances) | no |
| Function-word drop | Every line outside `verbatim` spans and quoted strings: delete articles (a, an, the), copulas and auxiliaries that carry no modal (is, are, was, will, there is), conjunction "that", "which is", "in order to" -> "to", "be able to" -> "can", and pronoun subjects. Keep `not`/`no`/`never`, every modal verb, numbers, names and the words of a reason. This is the largest word-level lever on dense rule files | yes |
| Reason wrapper | Keep the cause and the evidence tag; drop the wrapper ("which led to", "due to the fact that", "the reason is") | no |
| Telegraph fact-lines | One fact per line without articles, copulas, "that" or filler verbs ("make sure", "is used to"). Each line names its subject, with no cross-line it/this. Keep negations, modals, numbers and scope. Table cells too: a "Why" or "Instead" cell keeps its facts, not its sentences | yes |
| Unpadded tables | No alignment padding; the separator row is `\|-\|-\|` | no |
| Markdown strip | Remove bold and italic, and numbering on lists where order does not matter. Keep `#` headings that delimit sections and numbering on ordered steps | no |
| ASCII operators | `->`, `>=`, `<=`, `~` and `\|` only where one symbol replaces a phrase of 2 or more tokens. Never `!=` and never `bc` | yes |
| Links | `[label](url)` becomes `label: url`; the URL bytes stay | no |
| Phrase/path DICT | Add one only when (tokens saved - header cost) > 0 is measured on this file, with 3 or more uses of a phrase of 3 or more tokens. Report the measurement in the ledger | yes |
| Existing shorthand | A `!=`, DICT or abbreviation already in the original stays as written: rewriting it saves nothing and trips the guard | no |
| Status emoji | Replace with OK, FAIL or WARN unless the glyph carries priority. Dashes and quotes save nothing; leave them | no |
| A.4 elision | Explanations and textbook definitions only, never a requirement | no |

## 5. Dates

Classify each date outside `verbatim` spans in Phase 1. Never touch a date that is a version, a pin or inside code.

| Class | Examples | Action |
|---|---|---|
| tracking | an incident or ruling that a rule cites as its evidence ("owner ruling 2026-11-06"), a `last_updated` the tooling reads | keep |
| deadline or future | "freeze until 2027-01-15", "re-verify quarterly", an expiry | keep |
| recent reminder | a date that marks a temporary state still in force | keep |
| stale stamp | "added on 2025-03-14", "(2025-11)" next to a permanent rule that nothing depends on | delete, or keep the rule as a permanent instruction without the date |

Label each deleted date `stale-date`. The guard reports it as `num:<date>` (an ISO date is one token, `num:2025-03-14`), and commit may ack that finding only when the verifier confirms the `stale-date` label. Standard mode may apply the same rule to stale stamps on rules.

## 6. Cross-File Batches

This extends D.5 for deep runs over several files. It applies only when the files share one domain (one tool, one project, one user's memory).

- The skill's Phase 1 picks one canonical copy for each duplicated rule (the topical owner or the most specific version). The other copies become a reference to a stable id: a rule id (`avoid#4`), a numbered rule (`D.5`) or a heading anchor (`CLAUDE.md#git`).
- Create a new id only in the canonical file, and never renumber existing ids.
- Hard condition: use a reference only when the referenced file is always in the same consumer's context. A CLAUDE.md and its auto-loaded `.claude/rules/*.md` qualify. An agent, a skill prompt or a path-scoped rule that does not load the file does not, so the text stays there. Unsure -> keep the text.
- When the duplicate adds nothing the reader needs at that spot and both files are always loaded, delete it outright (`merged`); a reference is only for a spot that must point somewhere. A "never link from CLAUDE.md" rule forbids links, not deletion of a duplicate.
- Mark each replaced duplicate `merged (ref <id>)`. The verifier resolves every reference to its target text and confirms the loading condition; a dangling or unloaded reference is `lost`.
- Commit the batch as one `text-guard.sh commit` call: all files or none.

## 7. RU->EN Opt-In

`--to-en` translates Russian instruction prose to English, which cut 35-41% of tokens on R4's samples. It runs only when that flag is on the prompt (the owner's consent for that run); it is never the default and never inferred. Quoted Russian strings stay verbatim: triggers, keywords, user-facing text and names. The guard's `kw` and `negcount` classes count English words only, so the verifier checks every translated negation and modal.

## 8. Never in Deep

- Change modal strength (L.9), drop a reason (L.5), strip a scope qualifier (L.8) or a condition.
- Fuse two `strict` rules into one line, write `!=` or `bc`, or merge several prohibitions into `Never: A, B`.
- Rewrite a prohibition positively unless both forms are logically equivalent (C.3).
- Invent abbreviations, or add priority labels (IMP, CRIT) or a DICT without a measured net saving.
- Reorder a dependent procedure or turn it into a table.
- Touch a `verbatim` block, delete the only example of a rule, or resolve a contradiction (V.2).
- Run LLMLingua-style token dropping on rules, repeat a whole prompt, or convert data to TSV or minified JSON.

## 9. Stop Condition

Stop and patch back when any of these happens:
- the ledger can no longer account 1:1 for every merge and drop;
- an edit would touch a negation, numeral, named entity, modal or reason;
- an A.4 or `removed-default` candidate is a requirement, or you are unsure whether it is default behavior (then keep it);
- a cross-file reference fails the loading condition (§6).

## 10. Verifier Brief

The skill's independent verifier reads the original (`orig/`) and the draft from disk, never the writer's report or ledger. Its brief carries:

- **Claim inventory.** One predicate per claim, labelled with the `rules-review.md` Ledger labels. Each claim also gets qualifier, reference and exception columns, because those are what compression loses first (KEEP-Bench 2610.26827).
- **Gates.** Match % = (kept + merged) / (total - removed-default - stale-date) >= 95%. The 100% sub-gate covers numbers, names, negations, scope qualifiers, modal strength and reason clauses.
- **Confirmation lists.** Every `removed-default` line is confirmed as default for the consumer model, every `stale-date` as nothing-depends-on-it, and every cross-file reference as resolving and loaded. A claim that fails is relabelled `lost`.
- **Stratified QA probe.** 10-20 questions from the original, answered from the draft only. At least a third join 2 or more facts (condition x scope or exception).
- **Behavior probe**, whenever the target has a counter-default or `strict` rule: 3-5 scenarios answered from the original and from the draft. Any changed decision fails the gate.

On a failed gate, a fresh writer patches only the listed facts (2 repair rounds). If the draft still fails, it stays uncommitted and the skill reports the loss list.

Loss list format, one atomic fact per line:
> lost: artifact retention policy (30d) dropped
> distorted: "should not disable TLS verification" -> "never disable TLS verification" (modal escalated, L.9)
> merged (ref avoid#4): pin-versions rule kept once in rules/avoid.md
> removed-default: "think step by step before answering" (confirmed default for the consumer model)
> stale-date: "(Added on 2025-03-14.)" (nothing depends on it)

## 11. Examples

Tokens are tiktoken `o200k_base` counts of the quoted text without the `>` markers. "Old deep" is the v6.15.0 output for the same original.

### Example 1: Prose Instruction (`normal`)

> Please note that when you are working with the database connection, it is important to make sure that you close the connection after you are done with it. Failure to do so can result in connection pool exhaustion, which may lead to the application becoming unresponsive.

becomes
> Close DB connections after use: leaks can exhaust the pool and may hang the app.

The hedges "can" and "may" stay. Old deep wrote `-> pool exhaustion -> app unresponsive`, which turned both hedges into certainties.

### Example 2: Condition Factoring (`normal`)

> ## File Handling Rules
>
> When working with temporary files in the build directory, you should always use the project's file utility library. It is important to note that temporary files must be cleaned up after the build process completes. You must not write temporary files to the source directory because it can corrupt the version control state. The file utility library provides a `cleanup()` method that should be called in the finally block. All temporary files should use the `.tmp` extension.

becomes
> ## Temp Files
> Build dir: should always use the project file utility; must clean up after the build; should call `cleanup()` in finally; should use `.tmp`.
> Must not write temp files to the source dir: can corrupt VCS state.

Each clause keeps its own modal. Old deep's DICT header cost more than it saved.

### Example 3: Config Facts (`normal`)

> ## Server Configuration
>
> The application server runs on port 8443 with TLS enabled. The configuration file is located at `/etc/myapp/server.yml`. The minimum required version is Java 21. The maximum heap size should be set to 4096MB for production environments. Health check endpoint is available at `https://localhost:8443/health`. The connection timeout is 30 seconds and the read timeout is 60 seconds.

becomes
> ## Server
> port: 8443, TLS
> config: `/etc/myapp/server.yml`
> Java: >=21
> heap max, prod: should be 4096MB
> health: `https://localhost:8443/health`
> timeouts: connect 30s, read 60s

### Example 4: Safety Rules (`strict`)

> ## Security Rules
>
> You must never store passwords in plain text in the configuration files. API keys should not be committed to the repository under any circumstances. It is important to make sure that you do not log sensitive information such as tokens or credentials at any log level. You should not disable TLS certificate verification in production environments because it exposes the application to man-in-the-middle attacks.

becomes
> ## Security
> Never store plaintext passwords in config files.
> API keys should not be committed to the repo, under any circumstances.
> Never log secrets (tokens, credentials) at any log level.
> Should not disable TLS cert verification in prod: MITM risk.

Each rule keeps its own line and modal. Old deep wrote all four as `!=` lines, which flattened "should not" into the same strength as "must never".

### Example 5: Structural Deletion (`normal` and `strict`)

> ## Workflow
>
> Think step by step before answering. Always read a file before you edit it. Be thorough and double-check your work.
>
> When you work on the billing service, run `make test-billing` before pushing. When you work on the billing service, never change the currency table without asking the owner first. When you work on the billing service, prefer integer cents over floats because rounding drifts.
>
> Use conventional commits, for example `feat(api): add refunds`, `fix(db): close pool`, `docs: update readme` and `ci: pin node`.
>
> (Added on 2025-03-14.) Release freeze until 2027-01-15: no deploys to prod.

becomes
> ## Workflow
> Billing service:
> - run `make test-billing` before pushing; prefer integer cents over floats: rounding drifts
> - Never change the currency table without asking the owner first.
> Commits: conventional, e.g. `feat(api): add refunds`.
> Release freeze until 2027-01-15: no deploys to prod.

Ledger:
- 3 lines are `removed-default`;
- the condition is factored once, and the ask-first rule keeps its own line;
- 3 examples are `merged` into the canonical one;
- the "Added on" stamp is a `stale-date`;
- the freeze date is a future date, so it stays.

### Measured

| Example | Original | Old deep | New deep |
|---|---|---|---|
| 1 prose | 51 | 17 | 17 |
| 2 condition factoring | 92 | 57 | 51 |
| 3 config facts | 87 | 64 | 61 |
| 4 safety (`strict`) | 75 | 42 | 51 |
| 1-4 total | 305 | 180 | 180 |
| 5 structural deletion | 144 | n/a | 71 |

On examples 1-4, new deep ties old deep and keeps every modal and hedge that old deep lost. The lead comes from structural deletion (Example 5, -51%), which old deep never codified. Re-measure before claiming a ratio for any other file.
