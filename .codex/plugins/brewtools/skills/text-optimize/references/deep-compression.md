# Deep Compression Reference

Deep mode is behavior-preserving compression by deletion for documents an LLM reads: AGENTS.md, system prompts, agent and skill definitions, knowledge files. It removes whole low-value sections, duplicates, explanations the model already knows and wording that carries nothing; it never encodes text into abbreviations, labels or operators. The output stays in full sentences, so it still reads well to a human.

Contents: 1 Order of work, 2 Section weight table, 3 Block budgets, 4 Techniques, 5 Never in deep, 6 Stop condition, 7 Verifier brief, 8 Examples.

There is no multiplier target. The guide is about 1.5-2x, measured per file: in an RCT on Claude Sonnet 4.5, a 0.5 compression ratio cut total cost while a 0.2 ratio raised it (2603.23525, 2026-03). Current model-specific prompting advice belongs to `rules-review.md`; never generalize it across models. Max mode is retired: `-x` and `--max` run this mode.

## 1. Order of Work

1. Phase 1 returns the section weight table (§2), block classes (`rules-review.md` Block classes), counter-default tags, the consumer model (V.4), the imperative count (V.1) and contradictions (V.2).
2. Dedup (D.1-D.6) with a dedup ledger (`kept <- dropped`), before any wording work.
3. Section pass: prefer dropping or relocating whole low-value sections over rewriting every sentence. Keep section order and headings. Section-based compression held 67.9% task success at 50% retention where generic rewriting held 37.8% (CompressAgent 2608.01056, 2026-08).
4. Enumeration collapse (§4).
5. Sentence pass: A.1 fusion, then A.3 paraphrase, A.2 word drop, A.4 elision and `removed-default` lines, each recorded in the loss ledger (`dropped -> reason`).
6. Budget check per block (§3); stop at the first breach (§6).

## 2. Section Weight Table

Build it before editing and attack the heaviest low-value sections first.

| Column | Content |
|--------|---------|
| Section | Heading text, as in the source |
| Lines, tokens | Measured size (named tokenizer, or chars/4 labelled as a proxy) |
| Class | Dominant block class: `verbatim`, `light` or `normal` |
| Value | What the consumer loses if the section goes: a requirement, a reason, a reference fact or nothing |
| Action | keep, trim, drop or relocate, with a one-line reason |

## 3. Block Budgets

Apply the classes in `rules-review.md` Block classes: `verbatim` blocks change 0%; a `light` block loses 25% or less of its size and keeps full sentences, its modals and its reasons, with no fusion; `normal` blocks have no size limit, except that operational protocols (step sequences, tool contracts) keep at least 50% of their tokens. Behavioral evidence is thin (vidanov/context-compress, 2026-05-23, n of 3 or fewer), so treat these limits as ceilings, not goals.

## 4. Techniques

- **Enumeration collapse.** An illustrative list of behaviors becomes the principle plus one example, recorded in the ledger. Keep exhaustive specifications and avoid-lists of named patterns whole (R2 row 10). Keep 1-2 non-redundant examples per rule, because over-prompting with examples degrades results (2509.13196, 2025-09); never delete the only example.
- **Fact-lines without articles** are allowed only in table cells and in knowledge or reference lists, never in conditional or scoped sentences. Telegraph-style fact-lines kept 99.1% of key facts at about 50% fewer tokens, but only on document QA with GPT-4.1 (2605.04426, 2026-05).
- **ASCII symbols** `->`, `>=`, `<=`, `~` and `|` are allowed only in lists and tables, and only where one symbol replaces a multi-token phrase (R1 row 10).
- **A.4 elision** is limited to explanations and textbook definitions, never a requirement (2505.13360, 2025-05).
- **`removed-default`** applies to prompt-shaped targets: delete a line that does not change behavior on the consumer model (`rules-review.md` Ledger labels).
- **End echo** (D.4) only for an output-contract or terminal constraint (2603.23530, 2026-03).

## 5. Never in Deep

- Abbreviate words beyond well-known acronyms, add a dictionary header, add priority labels, or write `!=`, `bc` or arrows in prose. These save no tokens on modern tokenizers (R1 row 1), add decode ambiguity (2410.23866) and leak into the consumer's output (R2 row 12).
- Drop articles, function words or punctuation inside a sentence (2502.15007, 2025-02).
- Change modal strength (L.9), drop a reason clause (L.5) or strip a scope qualifier (L.8).
- Rewrite a prohibition positively unless both forms are logically equivalent (C.3).
- Fuse several rules into one line, or fuse anything in a `light` block.
- Turn a dependent procedure into a table, or reorder its steps.
- Repeat a whole prompt, or convert data to TSV or minified JSON.
- Touch a `verbatim` block, delete the only example of a rule, or resolve a contradiction (V.2).

## 6. Stop Condition

Stop the pass the moment one of these trips, and patch back instead of pushing further:
- A block would exceed its budget (§3).
- The dedup or loss ledger can no longer account 1:1 for every merge and drop.
- A.2 would touch a noun, numeral, negation, named entity, modal verb or reason clause.
- An A.4 candidate is a requirement, or is not clearly generic training knowledge (unsure: keep it).
- A `light` block would need fusion or a sentence fragment to shrink further.

## 7. Verifier Brief

The skill's independent verifier reads the original (`orig/`) and the draft from disk, never the writer's report. Its brief carries:

- **Claim inventory.** Decompose the original into numbered atomic claims with one predicate per claim; over-decomposition hurts verifier accuracy (2411.02400, 2024-11). Label each claim with the `rules-review.md` Ledger labels.
- **Extra columns per claim:** qualifiers, reference resolution and exceptions. These are the items compression loses first; the best proprietary model kept every required qualifier and referent in only 61.6% of compressions (KEEP-Bench 2610.26827, 2026-10).
- **Gates.** Match % = (kept + merged) / (total - removed-default) must reach 95% or more. The 100% sub-gate covers numbers, names, negations, scope qualifiers, modal strength and reason clauses; a modal drift or a missing reason fails it. The sub-gate is this skill's own design, not a published threshold.
- **`removed-default` confirmation list:** the verifier confirms each line as default behavior for the consumer model or relabels it `lost`.
- **Stratified QA probe.** Write 10-20 questions from the original about entities, numbers, conditions and negations, and answer them from the draft only. At least a third must be hard questions that join 2 or more facts (condition and scope), because single-fact questions miss distortions from fusion (R3 row 14). Entities are lost first (2503.19114, 2025-03).
- **Behavior probe**, when the target has any counter-default rule: 3-5 scenarios ("what would the agent do if...") answered once from the original and once from the draft; any changed decision fails the gate (R2 row 23).

On a failed gate, a fresh writer patches only the listed facts in the draft and keeps every other byte; deep gets 2 repair rounds. If the draft still fails, the skill deletes it and reports the full loss list; the target is never touched.

Loss list format, one atomic fact per line:
> lost: artifact retention policy (30d) dropped
> distorted: "every endpoint" -> "endpoints" (scope weakened, L.8)
> distorted: "should not disable TLS verification" -> "never disable TLS verification" (modal escalated, L.9)
> merged: TLS-required rule deduplicated, kept once in the Security section (not a loss)
> elided-known: textbook definition of a unit test elided (A.4, counts as loss)
> removed-default: "think step by step before answering" (confirmed default for the consumer model)

## 8. Examples

### Example 1: Prose Instruction (`normal`)

**Original** (46 words):
> Please note that when you are working with the database connection, it is important to make sure that you close the connection after you are done with it. Failure to do so can result in connection pool exhaustion, which may lead to the application becoming unresponsive.

**Compressed** (19 words):
> Close the database connection after use: an unclosed connection can exhaust the pool and may leave the application unresponsive.

The hedges "can" and "may" stay; turning them into a certainty would be modal drift.

### Example 2: Enumeration Collapse (`normal`)

**Original** (41 words):
> Write each release note as the user-visible effect of the change. For example, write 'Search now finds archived projects', 'Exports open faster on large workspaces', 'The sidebar remembers its width between sessions' and 'Dark mode applies to the settings page too'.

**Compressed** (18 words):
> Write each release note as the user-visible effect of the change, for example 'Search now finds archived projects'.

The three dropped examples restate the principle; the ledger records them as an enumeration collapse.

### Example 3: Configuration Section (`normal`, reference data)

**Original** (59 words):
> ## Server Configuration
>
> The application server runs on port 8443 with TLS enabled. The configuration file is located at `/etc/myapp/server.yml`. The minimum required version is Java 21. The maximum heap size should be set to 4096MB for production environments. Health check endpoint is available at `https://localhost:8443/health`. The connection timeout is 30 seconds and the read timeout is 60 seconds.

**Compressed** (38 words):
> ## Server Configuration
>
> | Setting | Value |
> |---------|-------|
> | Port | 8443, TLS enabled |
> | Configuration file | `/etc/myapp/server.yml` |
> | Minimum Java version | 21 |
> | Health check | `https://localhost:8443/health` |
> | Timeouts | connection 30 seconds, read 60 seconds |
>
> The maximum heap size should be set to 4096MB for production environments.

The heap line keeps its "should" as a sentence, because a table cell would drop the modal.

### Example 4: Safety Rules (`light`)

**Original** (67 words):
> ## Security Rules
>
> You must never store passwords in plain text in the configuration files. API keys should not be committed to the repository under any circumstances. It is important to make sure that you do not log sensitive information such as tokens or credentials at any log level. You should not disable TLS certificate verification in production environments because it exposes the application to man-in-the-middle attacks.

**Compressed** (56 words):
> ## Security Rules
>
> Never store passwords in plain text in the configuration files. API keys should not be committed to the repository under any circumstances. Do not log sensitive information such as tokens or credentials at any log level. You should not disable TLS certificate verification in production, because it exposes the application to man-in-the-middle attacks.

Each rule stays a full sentence with its own modal: "must never" and "should not" are not merged into one strength, and the reason stays attached. The cut is 16.4%, inside the 25% budget for `light` blocks.

### Measured

`wc -w` on the quoted text without its `>` markers, table pipes and separator row; heading lines count.

| Example | Original | Compressed | Reduction | Ratio |
|---------|----------|------------|-----------|-------|
| 1, prose instruction | 46 | 19 | -58.7% | 2.42x |
| 2, enumeration collapse | 41 | 18 | -56.1% | 2.28x |
| 3, configuration section | 59 | 38 | -35.6% | 1.55x |
| 4, safety rules (`light`) | 67 | 56 | -16.4% | 1.20x |
| Total | 213 | 131 | -38.5% | 1.63x |

Re-measure before claiming a ratio for any other file.
