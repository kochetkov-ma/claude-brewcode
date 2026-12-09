> Native applicability: preserve the named Anthropic models and cited research below. Apply model-specific advice only when the optimized artifact targets that model/configuration; it is not a Codex runtime guarantee. Other targets require their own verified guidance/evaluation.

# LLM Text Optimization and Comprehension Rules

Contents: C behavior, T tokens, S structure, D dedup, R references, P perception, L comprehension, Ledger labels, Block classes, A deep-mode deletion, V audit, PQ prompt quality, Not recommended, Compression references, Sources.

This file holds 56 numbered rules in 9 categories (C, T, S, D, R, P, L, A, V) plus 12 PQ rewrite rows. Cite IDs in reviews (for example, "violates T.1"). The IDs T.9, L.7 and PQ.11 are unused; never reassign them, so older citations keep their meaning.

Compress by deleting first: remove the sentences, sections and words that carry no fact or behavior (2508.02053; vendor guides A1, A6, O1). Medium and standard keep full sentences; deep, for strong-model readers only, then adds measured dense notation (`deep-compression.md` §4).

Model advice was checked against vendor guidance fetched 2026-12-09: Anthropic Fable 5.2, Mythos 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5 (A1); OpenAI GPT-6.2 and GPT-5.6 (O1, O2); Google Gemini 4 (G1). Resolve the consumer model per target (V.4) and apply a row that names a model only to that model/configuration; re-evaluate it on others. Research figures are measurements from the cited study, not guarantees for this artifact: measure the artifact itself.

## C - Claude Behavior

| ID | Rule | Notes |
|----|------|-------|
| C.1 | Literal Instruction Following | Claude does exactly what is asked and infers no unstated request. Write precise, explicit instructions |
| C.2 | No Forced Thinking | Delete "think step by step" and "think carefully": the model sets its own depth, and the effort setting moves it more reliably than prose. Never ask for reasoning written out in the response, because current models may decline it; ask for a short explanation or a summary of actions. Deleted lines are labelled `removed-default` (Ledger labels) |
| C.3 | Positive Framing, Equivalence-Checked | Rewrite a prohibition as a positive instruction only when both forms are logically equivalent: "Don't write in the passive voice" becomes "Write in the active voice". When the positive form changes scope, keep the prohibition: "Don't use mock data" stays, because "Use only real production data" also forbids staging and fixture data (2602.17316). A prohibition that names one observed failure pattern stays (PQ.3) |
| C.4 | Match Prompt Style to Output | Formatting in the prompt influences the response: less markdown in the prompt gives less markdown in the output. Abbreviations, arrow chains and fragments in a prompt leak into the output the same way (A1, A3) |
| C.5 | Descriptive Over Emphatic Instructions | Give the trigger and the reason, not volume: "Use this tool when..." rather than `CRITICAL: You MUST...`. Claude generalizes from a reason; a blanket "always use" or "if in doubt, use" causes overuse |
| C.6 | Overengineering Prevention | State the scope as the deliverable and what done is: without it the model widens the task at higher effort or stops early at lower effort. Add explicit constraints about minimal complexity |
| C.7 | Avoid All-Caps Emphasis | Lower inflated `CRITICAL:`, `MUST` and `NEVER` to plain words with the same modal, and state the reason instead. Allow at most one emphasized line per artifact, for a true invariant, and add a "hook candidate" note for it: a rule that cannot bend belongs in a hook or deny rule (A6). When many lines shout, none stands out; casing shifts attention without improving accuracy (2608.03711). Preserve prohibition meaning, incident-tied negatives and mandatory gates; a capitalization change needs semantic review |
| C.8 | Prompt Format Influences Output Format | C.4 applies; write the desired output format |

## T - Token Efficiency

| ID | Rule | Notes |
|----|------|-------|
| T.1 | Tables for Reference Data | Use a table for multi-attribute reference data (fields, flags, thresholds, model IDs); single-attribute data goes in bullets. Write behavioral rules as plain one-line imperatives, not table rows: table syntax costs tokens and buys no compliance (2607.19257) |
| T.2 | Bullets over Numbered | `-` (1 character) instead of `1. ` (3 characters). Keep numbers when order matters |
| T.3 | One-Line Rules | State each rule as one plain imperative line with its reason. A `bad -> good` pair suits an example list. Complex rules still need explanation |
| T.4 | Inline Code over Blocks | Code blocks add markers and newlines. Use inline `code` for fewer than 3 lines; multi-line code needs a block for readability |
| T.5 | Well-Known Acronyms Only | Use only acronyms a reader already knows (API, URL, CLI, JSON, CI, PR, TLS). Never invent an abbreviation or a shorthand label; a dictionary header only at deep, with a measured net saving (`deep-compression.md` §4). Common words already cost one token (`cfg`, `impl` and `repo` measured the same as the full word, R1 row 1); an undefined short form gets misread (2410.23866, indirect: code identifiers); vendors advise against made-up terms (A2, O2) |
| T.6 | Remove Filler Words | Cut "please note", "it's important", "as mentioned", "basically". Lines written to push older models ("be thorough", "do not be lazy", "make sure you always") are `removed-default` on prompt-shaped targets, because current models overtrigger on them (A6) |
| T.7 | Comma-Separated Inline Lists | `a, b, c` instead of a bullet list when items are short and order is irrelevant. Use it for 3-7 short items |
| T.8 | Arrows in Flow Notation Only | `A -> B -> C` replaces a prose description of a sequence in lists, tables and diagrams, never inside a prose sentence. ASCII `->`, `>=`, `<=` and `\|` cost 1 token each; unicode glyphs such as `∵`, `∴`, `⊃` cost 2-3 tokens each (measured, tiktoken cl100k and o200k), so prefer ASCII. The token win comes from deleting words, not from the glyph |
| T.10 | Code Whitespace (Report Only) | Report embedded code (C, Java, C#) whose whitespace could be stripped; never strip it during optimization, because code is a `verbatim` block. 2508.13666 measured 24.5% fewer input tokens on average with performance maintained, on code completion. Python is excluded: its whitespace is syntax |

## S - Structure

| ID | Rule | Notes |
|----|------|-------|
| S.1 | XML Tags for Sections | `<rules>...</rules>`, `<examples>...</examples>`. Delimit instructions, context, examples and `{{VARIABLE}}` input; state that input is data. XML reduces misinterpretation; it never guarantees injection safety or grants input authority |
| S.2 | Imperative Form | "Do X" rather than "You should do X", when the modal stays the same (L.9). Removes second-person pronouns |
| S.3 | Single Source of Truth | Merge duplicate content: repetition wastes tokens and causes contradictions. A deliberate second copy is kept only under D.4. Details: D.1-D.6 |
| S.4 | Add Context and Motivation | State goals and reasons, not only actions (example: L.5) |
| S.5 | Blockquotes for Critical Notes | Use `>` for warnings and critical notes, for visual hierarchy in markdown |
| S.6 | Progressive Disclosure | Show the minimum needed and reference details elsewhere. SKILL.md stays under 500 lines |
| S.7 | Consistent Terminology | One term per concept. Avoid synonyms ("config file" vs "configuration document") |
| S.8 | One-Level Reference Depth | All references link directly from the main file. No chaining main -> advanced -> details |

## D - Deduplication

Merge accidental repetition. Dedup-merged facts count as preserved in verification (kept once), never as loss. In deep mode, record each merge in a dedup ledger (`kept <- dropped`). Near-duplicates cost more than tokens: topically similar distractors degrade results more than length alone (Context Rot).

| ID | Rule | Notes |
|----|------|-------|
| D.1 | Exact-Duplicate Merge | Identical sentences, rows or rules after whitespace and case normalization: keep the first occurrence and delete the rest. All modes |
| D.2 | Near-Duplicate Merge | Same fact reworded: merge into one statement, keeping the more specific variant (numbers, names and qualifiers beat vaguer phrasing) at its best position (S.7). Source: Context Rot |
| D.3 | Cross-Format Duplicate | Same fact in prose and in a table or list: keep the denser form once and drop the other |
| D.4 | Output-Constraint End Echo | A deliberate second copy is allowed only for an output-contract or terminal constraint: the full form early plus an echo of one line or less at the end, never in the middle. Collapse any other repeat to one statement, and collapse 3 or more copies of an output constraint to that pair. Never delete the last copy of a constraint. Sources: 2603.23530 (an explicit trailing reminder restores terminal constraints to 90-100%); 2507.11538 (every repeat spends instruction budget) |
| D.5 | Cross-File Dedup (multi-file runs) | Same rule in several files: keep one canonical location (the most specific version or the topical owner) and replace the others with a pointer plus a one-line inline summary, because a bare pointer costs a context hop. Deep batches may use a bare stable-id reference when the target file is always loaded with the referrer (`deep-compression.md` §6). Respect S.8 one-level depth |
| D.6 | Wrong-Merge Guard | Before merging near-duplicates, verify they state the same fact. Different scope qualifiers, numbers, versions, conditions or modal strength (L.9) make different facts: keep both. This guards against silent contradiction and loss from over-eager dedup |

## R - Reference Integrity

| ID | Rule | Notes |
|----|------|-------|
| R.1 | Verify File Paths | Confirm each path exists on disk. Broken references cause tool failures |
| R.2 | Check URLs | Validate accessible URLs. Skip auth-gated URLs |
| R.3 | Linearize Circular References | A -> B -> C -> A becomes A -> B -> C with a forward-reference note |

## P - Perception

| ID | Rule | Notes |
|----|------|-------|
| P.1 | Examples Near Rules | Place examples inline, not in an appendix. Proximity improves pattern recognition |
| P.2 | Hierarchy via Headers | At most 3-4 levels deep. Structured documents improve retrieval |
| P.3 | Bold for Keywords | High-signal definitions only, at most 2-3 per 100 lines. Prefer XML tags or headers |
| P.4 | Standard Symbols | `->` (flow), `+` (and), `/` (or), `>=`, `<=`, `~` and `\|` belong in tables and compact lists only, where one symbol replaces a multi-token phrase; never in prose sentences (R1 row 10). Never use `!=` or `bc` as a replacement for words (T.5) |
| P.5 | Instruction Order (Anchoring) | Place critical constraints before options and examples. The first position anchors most strongly |
| P.6 | Default Over Options | Recommend one default and mention exceptions only. Too many options cause decision paralysis |

## L - LLM Comprehension

How the model perceives and processes content: comprehension quality, not token count.

| ID | Rule | Notes |
|----|------|-------|
| L.1 | Critical Info at Start or End, Not Middle | Accuracy drops for information placed in the middle of a long context (Lost in the Middle, TACL 2024). The effect is strongest while the input fills less than half the context window; beyond that, positions near the end do best (2508.07479). Put rules first and the output contract last |
| L.2 | Documents First, Query Last | Long-context ordering: documents and context first, then the query or instructions last. A query at the end improves quality by up to 30% on multi-document inputs (A1) |
| L.3 | Explicitly Request Conciseness | State the desired output length, for example "Skip preamble". Defaults vary by model. Output brevity does not constrain reasoning |
| L.4 | Quote-First Grounding | Instruct the model to extract relevant quotes before answering, so the answer rests on located content. Pattern: "Find relevant quotes, place them in `<quotes>`, then answer based only on those quotes." |
| L.5 | Add the Reason to Instructions | Claude generalizes the reason to edge cases. "Never use ellipsis because TTS won't pronounce it" makes Claude also avoid other TTS-incompatible symbols; "Never use ellipsis" alone gives no generalization. Compression keeps every reason clause |
| L.6 | Trailing Reminder for Output Constraints | Terminal and output-format constraints degrade by up to 50% when stated only early; an explicit trailing reminder restores 90-100% (2603.23530). Use it together with D.4 |
| L.8 | Preserve Scope Qualifiers | The model applies an instruction to the item it names and does not silently generalize it to the next. Scope words ("every section, not just the first", "all files", "each") are load-bearing; never strip them during compression |
| L.9 | Preserve Modal Strength | Keep every modal at its strength: "never" and "must not" stay absolute, "should not" stays "should not" or becomes "avoid", "prefer" stays "prefer". The model treats a line containing "never" as absolute, so escalating "should not" to "never" removes the exception the author left (A2, O1). Keep the verb of every imperative too |

## Ledger Labels

Every fact or line that a rewrite drops or changes gets one label in the ledger, and the verifier uses the same labels. Match % = (kept + merged) / (total - removed-default - stale-date).

| Label | Meaning | Gate effect |
|-------|---------|-------------|
| `kept` | Fact present; wording may differ | Preserved |
| `merged` | Duplicate kept once (D.1-D.5), fused (A.1), an example pruned to the canonical one, or a cross-file copy replaced by a stable-id reference, written `merged (ref <id>)` | Preserved; a reference that does not resolve or is not loaded becomes `lost` |
| `removed-default` | Standard and deep, prompt-shaped targets only: a line that does not change behavior on the consumer model, such as "think step by step", "be thorough", a generic "double-check your work" or an anti-preamble line (A2, A4, A6; R3 row 16; Wharton reports 2503.04818, 2506.07142, 2508.00614). PQ.6 sets the model scope for verification lines | Outside the fact gate and listed in the report. The verifier confirms each one as default behavior for the consumer model; an unconfirmed one becomes `lost` |
| `stale-date` | Standard and deep: a date nothing depends on, such as an "added on" stamp on a permanent rule (`deep-compression.md` §5). Never a tracking date, deadline, future date or recent reminder | Outside the fact gate. The verifier confirms each one; an unconfirmed one becomes `lost`. Only this label lets commit ack the date's `num:<date>` finding |
| `elided-known` | Deep only: an A.4 elision | Counts as loss against the gate |
| `lost` | Fact absent | Loss |
| `distorted` | Fact present with changed meaning: scope, number, negation, modal strength or reason | Loss; fails the 100% sub-gate when it touches a guarded item |

**Lossless guard (every mode; A.2 and A.4 never target these):** numbers, dates, versions and model IDs byte-exact (`claude-sonnet-5-5`, never "Sonnet 5.5"); CLI flags and options verbatim (`-x`, `--deep`); thresholds, gates and percentages exactly as stated (`>=95%`, `>=98%`); URLs, file paths, ports, sizes and named entities; negations in any spelling (`never`, `not`, `no`, `!=`, `NEVER`); scope qualifiers (L.8); modal verbs and the verb of every imperative (L.9); the reason clause of every rule (L.5). A drop that touches these is a defect caught by the 100% sub-gate, not an A.2 or A.4 result.

## Block Classes

Phase 1 tags every block with one class. Every mode leaves `verbatim` blocks untouched; deep applies the limits below.

| Class | Content | Size cut (deep) | Rules |
|---|---|---|---|
| `verbatim` | Fenced code, inline code spans, URLs, `<!-- nocompress -->` regions, another tool's marker blocks (`<!-- BEGIN x -->` to `<!-- END x -->`), leading frontmatter, lines that tracked tests or scripts match literally | 0% | No change at all |
| `strict` | Safety, ask-before, irreversible actions, preferences, counter-default rules (2604.07192: counter-default constraints fail 10-100%, conventional ones reach 99%+), output contracts, user-facing templates | No cap | One rule per line, never fused; modal word unchanged; condition, scope and reason kept (a reason may shrink to a short clause); "Never X; Y." only for an absolute original; never `!=` |
| `normal` | Everything else | Free | Dependent procedures (step sequences, tool contracts) keep every step in its order |

Sources: vidanov/context-compress (R3 row 6, 2026-05-23: a 54% cut of safety bullets dropped asking permission to 1 of 3 runs; n of 3 or fewer on Sonnet 4, weak but the only behavioral data); CompressAgent 2608.01056 (section-based compression held 67.9% success at 50% retention, generic rewriting 37.8%).

## A - Deep-Mode Deletion (deep only)

Deletion techniques for deep mode only. A.1 and A.3 results count as preserved (kept or merged). A.2 is word-level and gate-neutral: drops go in the loss ledger (`dropped -> reason`) but do not move the fact-level ratio; if an A.2 drop changes a fact's meaning, the verifier labels that fact `distorted`. A.4 elisions count as `elided-known` loss and appear in the loss ledger. D.6, L.8 and L.9 always win over A rules. A.1 never applies to a `strict` block, and no A rule touches a `verbatim` block.

| ID | Rule | Notes |
|----|------|-------|
| A.1 | Line Fusion | Merge related short lines or sentences about one subject into one sentence or a comma list. Never fuse several rules into one line. Fused facts count as preserved |
| A.2 | Low-Value Word Drop | Drop decorative adjectives and adverbs, politeness and meta-commentary. Keep function words and punctuation inside sentences (2502.15007), except at deep, whose strong readers get the §4 function-word drop on every non-verbatim line (`deep-compression.md`) unless V.4 resolves a small model. Never drop negations, numbers, named entities, scope qualifiers (L.8), modal verbs (L.9) or reason clauses (L.5) |
| A.3 | Syntax Paraphrase | Rewrite a phrase or sentence into a shorter equivalent by changing its syntax. Keep the author's trigger words, domain terms and modal verbs byte-identical and never swap a term for a synonym (2602.17316, 2603.13285). A meaning-preserving paraphrase counts as preserved |
| A.4 | Explanation Elision | Delete explanations and textbook definitions any current model already knows. Never delete a requirement the output depends on, even a generic-sounding one: models infer unstated requirements only 41.1% of the time (2505.13360), so state it compactly instead. Keep project-specific deltas: names, numbers, paths, versions, prohibitions, deviations from defaults. Every elision goes to the loss ledger. If unsure whether it is generic, keep it |

Examples (before, then after):

- A.1: "The server listens on port 8443. The server has TLS enabled." becomes "The server listens on port 8443 with TLS enabled."
- A.2: "Carefully review the extremely important production configuration file." becomes "Carefully review the production configuration file."
- A.3: "In the event that the build process runs longer than 30 minutes, notify the team." becomes "If the build process runs longer than 30 minutes, notify the team."
- A.4: "A unit test checks one function in isolation. The coverage gate is 85% (jacoco); the build fails below it." becomes "The coverage gate is 85% (jacoco); the build fails below it." The textbook definition goes to the ledger as `elided-known`; the requirement stays.

## V - Audit (report only)

Report these findings to the owner; never resolve them during optimization.

| ID | Rule | Notes |
|----|------|-------|
| V.1 | Rule Count | Count distinct imperatives before and after, and report both next to the token figures. Instruction count drives failure more than wording: at 40 rules, Sonnet 5 returned a fully compliant response 23.8% of the time (2607.19257; 2507.11538) |
| V.2 | Contradiction Scan | List conflicting rule pairs as `path:line` against `path:line`, within the file and across files in the run (D.5 scope). Never auto-resolve one: picking a side loses a fact, and the choice belongs to the owner. Pairwise conflicts cut follow rates from about 96% to 20% (2608.02639); vendors name contradictions as a source of arbitrary choices (A7, O1) |
| V.3 | Size Flags | Flag a AGENTS.md over 200 lines (A7) or any instruction file over 40 imperatives (2607.19257) as a split or progressive-disclosure candidate. Suggest only: splitting is outside in-place compression |
| V.4 | Consumer Model | Read the consumer model from the target's `model:` frontmatter, otherwise use the session default. Apply a row that names a model (PQ.6, C.7, verification lines) only to that model (A1, A8) |

## PQ - Prompt-Quality Rewrite

Separate from the 56 numbered rules above: a rewrite pass for prompt-shaped targets (system prompt, agent `.md`, skill `SKILL.md`, hook prompt text, AGENTS.md), in every mode. Lossless per the guard above: PQ governs shape and emphasis, never facts.

| ID | Basis | Transformation | Bad -> Good |
|----|-------|-----------------|-------------|
| PQ.1 | An unstated return shape gets a default one | Role in one sentence, Return contract next, Scope/Never after, all before procedure detail | Role buried after 3 paragraphs of scope -> "You are a code reviewer. Return: findings list, `path:line`, verdict first." then Scope/Never as its own heading |
| PQ.2 | S.3 | State the same instruction once; delete a cross-section repeat | "Never invent scope" stated, then restated 2 sentences later in other words -> keep the sharper phrasing once |
| PQ.3 | C.3 | Prohibition -> positive imperative only when both forms are logically equivalent (C.3); a prohibition that guards a named, previously observed failure stays as written | "Don't write in the passive voice" -> "Write in the active voice". Keep the snapshot prohibition "never re-run `text-guard.sh snapshot`" as written (BT-F15 regression) |
| PQ.4 | C.5, C.7 | Lower scattered all-caps to plain words with the same modal; keep at most one true invariant (an irreversible action) emphasized, with a hook-candidate note | 4 `MUST`/`CRITICAL` lines in one file -> 1 emphasized line on the irreversible action (edit without a snapshot) plus "hook candidate: block edits before a snapshot"; the other 3 become plain imperatives with the same modal |
| PQ.5 | C.2 | Delete redundant "think step by step", bare "verify" and "be careful" filler as `removed-default`; keep steps that define real workflow dependencies and evaluation. Do not suppress model reasoning | "Think step by step and double-check" -> delete, or state the goal only |
| PQ.6 | Opus over-verifies when told to (official Opus 5 guidance; do not generalize to Sonnet/Fable) | Remove carried-over generic self-verification instructions; keep specific gated protocols/thresholds/independent reviews. Haiku 5.5 at low/medium effort and Sonnet 5.5 at low effort sometimes report done without running a check: there the generic line becomes exactly one concrete check (named command or criterion, pass/fail, what to report when it cannot run). Other models require their own guidance/evaluation | "Double-check your output before returning" (generic) -> delete. A named gate (`>=95% match, 100% sub-gate`) is not this pattern — keep it |
| PQ.7 | Each spawn multiplies cost and time | An agent that itself delegates states an explicit delegate-only-when criterion and a low spawn count | "delegate as needed" -> "delegate only for large independent parallelizable work; never to verify your own output" |
| PQ.8 | C.1, L.8 | State scope explicitly; never rely on the model generalizing a rule to similar items | "apply this rule" -> "apply this rule to every file matching X, not just the first" |
| PQ.9 | T.1, T.2 | Reference data (fields, flags, thresholds, model IDs) -> table. Dependent procedure -> numbered steps in the original order. Behavioral rules -> plain one-line imperatives, never table rows (2607.19257). Never mix the shapes | A flag matrix written as prose -> table; a create-in-order procedure stays numbered prose; 6 behavioral rules stay 6 imperative lines |
| PQ.10 | P.1 | A concrete example or named reference file beats an adjective ("clean", "thorough", "professional") | "write clean code" -> "follow the pattern in `skill-creator.md`" or a 2-line before/after |
| PQ.12 | Repeated harness text can read as a prompt injection (recommendation: check the hook's own miss-rate first) | Recurring reminder text: once at session start or compaction; throttle or drop the per-turn copy | A reminder injected on every `UserPromptSubmit` and at session start or after compaction -> keep the structural-checkpoint copies, narrow the per-turn one |
| PQ.13 | Parallel calls are already the default | State "run independent tool calls in parallel" once per artifact, never per section | 3 sections each repeating the parallel-call instruction -> state it once, delete the other 2 |

## Rules Not Recommended

| Avoid | Reality |
|-------|---------|
| Remove all emojis | Status emojis are dense and meaningful |
| Compress everything | Domain terms need their full form the first time |
| Remove all examples | Claude generalizes better with examples (P.1) |
| Overload single prompts | Multiple tasks in one prompt divide attention and lead to hallucination |
| Over-focus on wording | Structure and format matter more than specific word choice |
| Strip function words or punctuation | Punctuation and function words carry context memory (2502.15007); delete whole words, clauses and sections instead. Deep telegraph fact-lines for strong readers are the one exception |
| Blind merge; delete every repeated constraint | D.6: different scope, numbers or conditions are different facts. D.4: keep the end echo of an output constraint; never delete the last copy |
| Abbreviation lists, priority labels (IMP, CRIT), `!=` or `bc` as encodings, a dictionary header without a measured net saving | They cost the same tokens as the full word or more (CRIT costs 2, R1 row 1), add decode ambiguity and leak into output (A2, A3, O2) |
| Repeat the whole prompt | Doubles input tokens; the evidence covers non-reasoning models only (2512.14982) |
| Convert prompt data to TSV or minified JSON | Format rankings come from a single-model test (Improving Agents, GPT-4.1-nano); keep the existing format, with markdown tables as the default for small reference tables |
| Fixed compression multipliers | In an RCT on Claude Sonnet 4.5, a 0.5 ratio cut total cost by 27.9% while 0.2 raised it by 1.8% (2603.23525); stop at the first budget breach instead |

## Compression References

Each opens with its target and techniques: `references/standard-compression.md` (Standard), `references/deep-compression.md` (Deep). Light and max are retired: `-l` routes to medium, `-x` and `--max` to deep. Rule sets per mode and the dedup scope per mode (D.5 only by the orchestrator's decision list, never per file): skill `SKILL.md` mode table and dedup pass.

## Sources

Vendor guidance, fetched 2026-12-09 (R2); pages are undated unless a date is shown:
- A1 [Claude prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices)
- A2 [Prompting Claude Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2)
- A3 [Prompting Claude Fable 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5)
- A4 [Prompting Claude Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5); 5.5 family: same path ending `-opus-5-5`, `-sonnet-5-5`, `-haiku-5-5`
- A6 [Claude Code best practices](https://code.claude.com/docs/en/best-practices)
- A7 [Claude Code memory](https://code.claude.com/docs/en/memory)
- A8 [Agent Skills best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices)
- A9 [Effective context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), 2025-09-29
- O1 [GPT-5.6 prompt guidance](https://developers.openai.com/api/docs/guides/prompt-guidance-gpt-5p6.md)
- O2 [Latest-model prompting guide, GPT-6.2](https://developers.openai.com/api/docs/guides/latest-model.md)
- G1 [Gemini prompting strategies](https://ai.google.dev/gemini-api/docs/prompting-strategies)

Research, arXiv IDs checked against the arXiv API on 2026-12-09 (R1, R3):
- 2410.23866 abbreviation expansion of code identifiers (2024-10); 2502.15007 LLM-Microscope (2025-02); 2503.04818, 2506.07142, 2508.00614 Wharton Prompting Science Reports (2025-03, 2025-06, 2025-08)
- 2505.13360 Underspecification (2025-05); 2507.11538 IFScale (2025-07); 2508.02053 ProCut (2025-08); 2508.07479 Positional Biases Shift (2025-08); 2508.13666 code whitespace (2025-08); 2512.14982 Prompt Repetition (2025-12)
- 2602.17316 Same Meaning, Different Scores (2026-02); 2603.13285 Brittlebench (2026-02); 2603.23525 compression RCT (2026-03); 2603.23530 prospective memory (2026-03); 2604.07192 Compact Constraint Encoding (2026-04)
- 2607.19257 Prompt Design at Scale (2026-07); 2608.01056 CompressAgent (2026-08, abstract); 2608.02639 Instruction Stacking Collapse (2026-07); 2608.03711 Attention is Case-Sensitive (2026-08)
- [Lost in the Middle (TACL 2024)](https://direct.mit.edu/tacl/article/doi/10.1162/tacl_a_00638/119630)
- [Context Rot (Chroma)](https://research.trychroma.com/context-rot), 2025-07-14

Community, label as such (R1, R3):
- [Improving Agents: best input data format](https://www.improvingagents.com/blog/best-input-data-format-for-llms), 2025-09-30, GPT-4.1-nano only
- [vidanov/context-compress](https://github.com/vidanov/context-compress), 2026-05-23, MIT
