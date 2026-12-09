# Standard Compression Mode

## 1. Scope

Human-readable compression. Target: **30-50% reduction**, as a guide. Unlike deep mode, the output must stay clear to human readers, not just to LLMs. Use it for READMEs, documentation, API references and user-facing docs; docs keep their prose.

Research figures below describe the cited studies, not universal gains. Measure this artifact, and preserve names, numbers, negations and scope over a target ratio.

## 2. Filler Removal Patterns

Baseline: filler removal from `rules-review.md` rule T.6. Standard mode adds:

| Pattern | Replace With |
|---------|-------------|
| "In order to" | "To" |
| "Due to the fact that" | "Because" |
| "At this point in time" | "Now" |
| "For the purpose of" | "For" |
| "In the event that" | "If" |
| "With regard to" | "About" |
| "A large number of" | "Many" |
| "Is able to" / "Has the ability to" | "Can" |
| "In spite of the fact that" | "Although" |
| Passive voice | Active voice where possible |
| "You should" / "You need to" | Imperative verb directly, when the modal strength stays the same (L.9) |

## 3. Structural Techniques

Delete before rewriting: first remove sentences and sections that lose no fact, then work on wording. Attribution-based pruning of whole units cut production prompts by 78% of their tokens with equal or better task scores (ProCut, 2508.02053).

- Dedup pass first (D.1-D.4, D.6, `rules-review.md`): merge accidental repeats before any wording work; keep a deliberate second copy only for an output or terminal constraint (D.4)
- Sentence-level zero-loss pruning: for each sentence, ask whether removing it loses any unique atomic fact, and drop the sentences that lose none before word-level edits
- Keep function words, punctuation and full sentences. Rephrase by changing syntax, and keep trigger words, domain terms and modal verbs byte-identical (A.3)
- Keep the reason clause of every rule and the verb and modal of every imperative (L.5, L.9)
- Prompt-shaped targets: delete lines that do not change behavior on the consumer model and label them `removed-default` (`rules-review.md` Ledger labels)
- Stale date stamps on permanent rules ("added on X") may go, labelled `stale-date`, using the date classes in `deep-compression.md` §5; tracking dates, deadlines, future dates and recent reminders stay
- Convert verbose paragraphs to bullet points when listing items
- Use tables for comparisons (3 or more attributes across 2 or more items); behavioral rules stay plain imperatives (T.1)
- Merge paragraphs that repeat the same idea
- Replace long examples with concise ones, keeping at least one per concept
- Convert step-by-step prose to numbered lists without reordering dependent steps
- Remove redundant section headers and combine related short sections
- Order by importance, with bulk reference content first and instructions or the query last (up to 30% better response quality on long multi-document inputs, A1). Reorder, never delete, to fix lost-in-the-middle
- Structure-aware: compress within structural units, never across them; keep headers and compress bodies, because heading structure aids retrieval

## 4. Abbreviation Rules

Use only well-known acronyms (API, URL, CLI and similar), in tables and prose alike. Never invent an abbreviation; keep full words (T.5).

## 5. Verification Checklist

After compression, verify:

- [ ] All facts preserved (names, numbers, dates, URLs, paths, versions)
- [ ] No semantic changes to rules or instructions; every modal verb at its original strength (L.9)
- [ ] Negative rules remain negative; a prohibition became positive only where both forms are equivalent (C.3)
- [ ] Every rule keeps its reason clause
- [ ] Examples still present (at least one per concept)
- [ ] Document still readable by a human unfamiliar with the topic
- [ ] Actual ratio measured; 30-50% is a guide, never a reason to lose facts
- [ ] Headers and structure still logical
- [ ] Terminology kept consistent: the same concept uses the same term throughout (no paraphrase for variety; synonym variation hurts LLM retrieval)
- [ ] Fact-inventory gate: extract atomic facts from the original and check each in the compressed text; (kept + dedup-merged) / (total - removed-default - stale-date) >= 98%. Patch any slip, one round
- [ ] Dedup-merged facts counted as preserved, not lost; no two different facts merged into one (D.6)
- [ ] `removed-default` lines listed separately for the verifier to confirm

Write the result only to the draft path the brief names (`<RUN_DIR>/draft/<rel>`), never to the target. The skill then runs `text-guard.sh verify` on the draft, an independent verifier compares `orig/` with the draft, and `text-guard.sh commit` replaces the target only after every gate passes. On a failed gate, a fresh writer patches only the listed facts in the draft and keeps every other byte; standard gets one repair round. If the draft still fails, the skill deletes it and reports the losses; the target is never touched.

## 6. What to Keep Verbatim

- Code blocks (compress the surrounding prose, not the code)
- API signatures and parameters
- Error messages (exact text matters)
- Legal and compliance text
- Version numbers, dates, URLs, model IDs (byte-exact)
- Command-line examples, CLI flags and options, thresholds and gates (`>=98%`, `30-50%`) verbatim
- Every `verbatim` block (`rules-review.md` Block classes): `<!-- nocompress -->` regions, another tool's marker blocks, frontmatter, lines that tests or scripts match literally

> Never convert config blocks to TOML for "efficiency", and never convert existing data to TSV or
> minified JSON. Keep executable and existing formats; markdown tables stay the default for small
> reference tables, because format rankings come from single-model tests (Improving Agents, 2025-09-30).

## 7. Before/After Examples

### Example 1: README Intro

**Before** (59 words):
> This project is a command-line tool that is able to help developers in order to automate the process of deploying their applications. It is important to note that the tool supports a large number of cloud providers. Due to the fact that deployment can be complex, this tool simplifies it for the purpose of reducing errors and saving time.

**After** (28 words):
> This command-line tool helps developers automate application deployment and supports many cloud providers. Because deployment can be complex, the tool simplifies it to reduce errors and save time.

Measured (`wc -w`): 59 to 28 words, -52.5%, slightly above the 30-50% guide: short, filler-heavy
prose can legitimately land higher. The sentences stay complete, and "can be complex" keeps its hedge.

### Example 2: Installation Instructions

**Before**:
> In order to install this tool, you should first make sure to have Node.js installed on your system. You need to verify that your Node.js version is 18 or higher. After you have confirmed this, you should run the following command. Please note that you may need administrator privileges.

**After**:
1. Install Node.js 18 or higher.
2. Run the install command (you may need administrator privileges):
   ```
   npm install -g tool-name@1.0.0
   ```

### Example 3: Prose Comparison to Table

**Before**:
> The free plan supports up to 3 projects and provides 1 GB of storage with community support. The pro plan supports unlimited projects and provides 50 GB of storage with email support. The enterprise plan also supports unlimited projects but provides 500 GB of storage with dedicated support.

**After**:

| Feature | Free | Pro | Enterprise |
|---------|------|-----|------------|
| Projects | 3 | Unlimited | Unlimited |
| Storage | 1 GB | 50 GB | 500 GB |
| Support | Community | Email | Dedicated |

## 8. Stop Condition

Stop compressing the moment: the next cut would touch a name, number, path, version or flag (lossless
guard, `rules-review.md`); a paragraph-to-table conversion would need to invent a category the
source never stated; a further sentence merge would combine facts with different scope, numbers or
conditions (D.6); or a rewrite would change a modal verb or drop a reason clause. The 30-50% target is
done at that point even if the actual ratio lands outside it either way: report the real number and
never force one to fit the range.
