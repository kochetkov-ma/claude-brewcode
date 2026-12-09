---
name: text-human
description: "Rewrites AI-sounding, robotic or salesy text so it reads human, adding no facts: README/docs, commit/PR text, comments, articles, reddit/slack posts; RU/EN. Use when text sounds like ChatGPT/AI, marketing or unnatural. Triggers: humanize, sound natural, less marketing-y, очеловечь, как нейросеть."
---

# Humanize text

Edit the supplied text or repository artifact in place only when authorized. Preserve technical meaning, identifiers, citations, and house style while removing repetitive phrasing, filler, and synthetic narration. Return a focused diff and do not delegate unless explicitly requested.

## Complete native workflow

Follow every phase below. When a phase delegates work, use Codex collaboration with only `task_name` and `message`; treat each "Codex delegation brief" block as role and message content, not executable syntax. Required approval: main presents a concrete, reviewable proposal in chat and waits for an actual user reply before dependent action. Existing authorization for the same scope remains valid; do not ask again. Optional clarification: use `request_user_input_async` only if exposed, or `request_user_input` only if available in the current runtime/mode, for optional choices and never approval. Otherwise ask in main chat. Delegated agents return unresolved questions to main. Silence, elapsed time and tool errors are not approval. Resolve `<skill-directory>`, `<plugin-root>`, `<project-root>`, and `<arguments>` before running commands.


# Text Humanizer

Strips validated AI tells from code comments and docs, technical docs, commit/PR messages, articles
and chat, then lightly restyles the passages it touched. Rephrases only: never adds content, never
claims to detect AI authorship. Pasted text and small prose files take the Fast path.

## Prompt contract

`<arguments>` is one free-form RU/EN prompt; flow keywords, paths and hashes may sit anywhere in it.
Phase 0 is this skill's resolution algorithm; its Flow table carries the EN/RU keywords, `Mutates?`
and the rule files each flow reads. One flag pair, not a mode: `--typos` / `--no-typos` (also "with
typos", "no typos", «с опечатками», «без опечаток»; the last one wins) forces slips on or off.

1. Flow: scope picks the target, a keyword picks the flow or sub-profile (table below); unresolved
   cases fall through Phase 0 order (keyword -> path/extension -> content sniff). A preview keyword
   (`preview`, `review`, `suggest`, `dry run`, `покажи`, `предложи`, `без правок`) makes any flow
   print suggestions only, no write. Empty -> no assumed flow: Phase 0 step 1's `main-chat user gate`
   ("What to humanize?") is the ONE scoping question. Unanswered or headless -> stop, "nothing to
   humanize", no edits.
2. Scope: prose that is not a keyword is input: `customPrompt` (Phase 0 step 1) extracts it and adds
   custom rules. Invoked implicitly mid-task, the invocation text is the prompt: the path, commit
   hash or exact text, never a summary of it.
3. Ask: outcome-changing ambiguity (several candidate targets) -> ONE `main-chat user gate` before any
   work. Phase 0.5's dirty-path gate IS that question whenever it fires and outranks the scoping
   one. Unanswered or headless -> its safest option (Phase 0.5); nothing blocks.

Print once as plain assistant text, never via Bash, at the top of the final reply (printed and
write runs alike; no pre-tool PLAN). Labels and values follow the conversation language, INPUT
verbatim; the English labels below stay in this file for `validate-skill.sh`. SCOPE names resolved
target paths; for `mixed`, the block list:

```
PLAN — brewtools:text-human
INPUT:  <arguments verbatim, or "(empty)">
MODE:   <resolved flow[/sub-profile]> — <explicit | matched keyword: X | path | content-sniff | main-chat user gate>
SCOPE:  <resolved target paths (file/commit/folder/text), fast or full path, preview or write, slips on|off, custom instructions if any>
DO:     <2-5 imperative bullets>
RESULT: <what the user ends up holding>
```

## Invariants (every flow, every pass, every delegate)

0. **PLAN on top of the final reply.** The final reply opens with the PLAN block as assistant
   text (not a Bash echo), in headless runs too: printed runs above the rewritten text, write
   runs above the report. The Phase 0.5 gate and `git diff` guard the edit, so no pre-tool PLAN.
   A final reply without it is a defect.
1. **No new content.** Every claim, number, cause, feature, example, anecdote, opinion and persona
   in the output traces to the input (for a commit message: the message or its diff). Missing
   specifics or a missing "why" stay missing; at most surface a question. Rephrase, cut, reorder
   within a paragraph; never add.
2. **Protected spans stay byte-identical:** URLs, emails, inline and fenced code, file paths, CLI
   commands and flags, numbers with their units, versions, identifiers, quoted strings, ticket ids,
   proper names. A suspicious span (odd character in a URL, unknown ticket) is surfaced, never
   edited. No hedging an exact value ("40ms" never becomes "about 40ms"). A sentence carrying a
   protected span or a fact is rewritten, never deleted; only fact-free filler and AI trailers are
   deleted whole.
3. **Language and typography stay native.** Russian prose keeps `—`, `«»`, `„“`, `…` and NBSP;
   never ASCII-normalize it. Unicode actions follow `ai-patterns.md` sec 7 per context, nothing else.
4. **Stop rule (idempotence).** Edits are allowed only for a HIGH hit, a MED cluster (3+ sec 4 or
   `ru-patterns.md` hits in one paragraph, list or comment block), a sec 7 unicode action, or an
   explicit `customPrompt` rule. PASS 2 restyles only passages PASS 1 changed, unless the user asks
   for a style or tone change. No trigger -> "No humanization required", no write. A second run on
   this skill's own output therefore makes zero edits.
5. **Public docs survive.** Never delete a doc block on a public/exported API; rewrite it from its
   own facts. A `@param`/`@return` set is complete or entirely absent, never partial.

## Fast path (pasted text, commit messages, one prose file)

Takes: inline text, a commit hash + "message", or ONE `.md/.mdx/.rst/.txt` file (or a file holding
chat/commit text) under ~150 lines, in the docs, social or article flow. Everything else (code
flow, comments/docstrings, folder, bare hash, longer files, bidi/homoglyph cases) -> full path:
Phase 0 onward. The rule card below replaces the reference reads and the conventions Glob: CC has
already loaded the project's AGENTS.md and rules. Four steps:

1. **Resolve** per Phase 0 steps 1-3 (flow from keyword, path, content sniff). Commit text also
   Globs `commitlint.config.*`, `.commitlintrc*`, `CONTRIBUTING*`.
2. **Read in one message:** in parallel the target Read (or `git log -1 --format=%B <hash>`)
   and, for a write run, the Phase 0.5 gate. Inline text needs no call.
3. **Rewrite + self-check** with the card. Trigger check first: list the HIGH hits, MED clusters,
   sec 7 actions and explicit `customPrompt` rules. None -> stop rule: the reply is the PLAN and
   `No humanization required`, nothing rewritten, no slips. A generic ask ("humanize", "sound
   natural", "make it human", «очеловечь») is not a rule and never bypasses this. Else PASS 1,
   then PASS 2 on changed passages only. Compare
   protected spans and facts of input and output; any span changed or fact added -> revert that
   edit; a slip outside its register, budget or kinds -> revert it. No card tell left in a
   rewritten sentence; nothing left that would trigger a second run.
4. **Write or print, then reply:** one `Write` (short file rewritten throughout) or targeted
   `Edit`s; inline text, commit messages and preview print. No post-write Grep. The final reply
   is exactly Output: PLAN block, rewritten text (printed runs), 1-3 report lines.

Rule card (summary of `ai-patterns.md` sec 1/2/4/6/7 and `ru-patterns.md`; the files win on conflict):

- HIGH, act on one hit: chat scaffolding and service closers ("Certainly!", "Great question!",
  "I hope this helps", "Feel free to reach out", «Отличный вопрос!», «Надеюсь, это поможет»);
  "As an AI"/«Как языковая модель»; `oaicite`/stray model markup; bot `Co-Authored-By` trailers;
  emoji bullets/headings in docs, commit, PR (keep the item text); openers "In today's fast-paced
  world", "rapidly evolving landscape", "plays a significant role in shaping"; zero-width chars,
  soft hyphen, mid-file BOM (strip).
- MED, act only on 3+ hits in one paragraph or list: leverage, utilize, robust, seamless,
  streamline, harness, embark, delve, tapestry, pivotal, testament, landscape, realm, ecosystem,
  foster, furthermore, moreover, game-changer, unlock, empower, elevate, crucial, comprehensive,
  myriad, "not just X, but Y", "whether you're X or Y", "important to note", "worth noting",
  "Let's dive in", "plays a crucial role", "a wide range of", double hedges, bold-label lists,
  headings on text under ~10 lines. RU: является, данный, осуществлять, в рамках, обеспечивает,
  позволяет, важно отметить, следует отметить, играет ключевую роль, в современном мире, «Кроме
  того»/«Более того» in a row.
- Leave alone (not tells): one buzzword, one em dash, smart quotes, a single triad, Title Case,
  a standalone "In conclusion".
- PASS 2 register: docs -- plain, imperative, second person, no `simply`/`it's easy`, no new
  examples; commit/PR -- terse subject <=50 chars (72 max), what + why only if the input has it,
  project convention for the format; social -- fragments and lowercase OK, a list becomes prose
  with the same points, emoji rare, no slang the poster would not use; article -- vary sentence
  length, keep the stance the text already takes. Never new detail.
- One name per thing, every prose register: reuse the previous sentence's noun (or an unambiguous
  pronoun) instead of cycling synonyms ("the cache ... this layer ... the store"); plain verbs
  (is/has/used/tried over serves as/boasts/utilized/attempted). Never merge two things under one word.
- Slips (deliberate human mistakes): social ON by default, article only on `--typos`, `--no-typos`
  turns them off; docs, commit/PR, code, API docs never, whatever the flag. Budget: none under 25
  words of output (count them), 25-150 words -> 1, 151-250 -> 2, more -> 3; ON adds exactly that; only in rewritten sentences, one per
  sentence, not the first or last. Scan the input first: every slip already there (any kind below,
  a missed comma included) counts against the budget, and its sentence stays as is, never fixed;
  at budget add none. The first slip is a spelling kind (a missed comma alone reads as nothing);
  mix kinds after that. EN: dont/cant/im, its<->it's, definately/seperate/recieve/untill/alot,
  missed comma. RU: missed comma before что/который or after кстати/короче, «что то», ё -> е
  (rewritten sentences, not counted), тся/ться once at most. Both: a doubled/dropped/swapped
  letter in a common word of 5+ letters. Never in a protected span (a number keeps its unit, even
  in a range: «с 12 минут до 4 минут»), a negation, a number or fact word, a heading or list item;
  never one that forms another real word with a different meaning. Report each: "+N slips
  (<word>: <kind>, ...)".
- Typography: EN and RU prose keep dashes, quotes, `…`, NBSP; RU ` - `/` -- ` between words ->
  ` — `; commit messages go ASCII (`--`, `->`, straight quotes).

## Phase 0 -- Resolve, read, plan (full path)

1. **Parse arguments.** Check every token, not only the first: an existing file/folder path ->
   scope. A hex-looking token (7-40 chars) is a commit only if
   `git rev-parse --verify --quiet <tok>^{commit}` succeeds; words like `defaced` or ticket numbers
   otherwise stay prose. The typos flag pair is read and removed. The rest is `customPrompt`; its
   rules win over flow defaults. Several
   candidate targets -> the one scoping question. No args -> `main-chat user gate` "What to humanize?"
   (commit / file / folder / paste text).
2. **Detect the flow** (priority order): intent keyword from the table (javadoc/jsdoc/kdoc/
   docstring/"api doc" select code's CLEAN-ONLY sub-profile, which only disables inject: PASS 1
   still covers every comment in the file unless the prompt says "only"; commit/PR/changelog keywords select
   docs' commit sub-profile); path (code extension -> code, `.md/.mdx/.rst/.txt` -> docs, long-form
   essay -> article, folder or bare commit hash -> mixed); content sniff (short fragmented lines ->
   social, thesis paragraphs -> article, imperative + code blocks -> docs, `type: subject` + body ->
   commit sub-profile).
3. **Commit message route.** Hash + `message`/`msg`/`сообщение`/`коммит-месседж` -> docs commit
   sub-profile on `git log -1 --format=%B <hash>`; print the result, never rewrite history. For HEAD
   name `git commit --amend -F <file>` as the user's step. A bare hash stays `mixed` (its files).
   A file or pasted text holding a commit message -> the same sub-profile on that text.
   Fast path eligible -> continue at Fast path step 2.
4. **Read the rule files** in the table's `Read before first edit` column, from
   `<skill-directory>/reference/`, in one parallel batch, before any edit. Cyrillic text (any
   flow) also reads `ru-patterns.md`. A missing file -> stop, report it, no edits.
5. **Read project conventions** not already in context, only those present (Glob first):
   `AGENTS.md`, `CONTRIBUTING*`, `commitlint.config.*`, `.commitlintrc*`. Apply their comment,
   commit and docs-style rules (comment length limits, commit format) below `customPrompt`.
   Conventions shape form only; they never license new content.
6. **PLAN** goes on top of the final reply (invariant 0); resolve its MODE and SCOPE here.

### Flow table

| Flow | EN keywords | RU keywords | Mutates? | Read before first edit | Domain |
|------|-------------|-------------|----------|------------------------|--------|
| code | `.java/.kt/.py/.ts/...` ext, javadoc, jsdoc, kdoc, docstring, "api doc" | джавадок, апи док, докстринг | yes (CLEAN-ONLY, inject OFF); no for inline text | `flows/code.md`, `ai-patterns.md`, the language ref `flows/code.md` names | source, comments, docstrings, JavaDoc/JSDoc/KDoc |
| docs | readme, docs, guide, changelog, pr, pull request, commit, commit message | документация, гайд, коммит, сообщение коммита, коммит-месседж | yes (file); no for inline text, a commit hash's message, preview | `flows/docs.md`, `ai-patterns.md`, `human-patterns.md` | README, docs, guides, PR/commit (inject restrained) |
| social | reddit, forum, slack, discord, chat | чат, форум | yes (file); no for inline text, preview | `flows/social.md`, `ai-patterns.md`, `human-patterns.md` | reddit, forum, slack, discord, chat |
| article | article, blog, essay, post | статья, эссе, блог | yes (file); no for inline text, preview | `flows/article.md`, `ai-patterns.md`, `human-patterns.md` | formal essay, published blog, long-form |
| mixed | verified commit hash, folder of mixed files | *(same: hash/folder is language-neutral)* | yes; no for preview | `flows/mixed.md` (each delegate reads its own flow's files) | commit / folder dispatcher -> routes each file to its flow |

The Read column is the full path; Fast path runs use the rule card instead.

## Phase 0.5 -- Clean-tree precondition (every flow that writes)

Files are rewritten in place with no backup; git is the only undo. Before the first edit, over
the resolved target paths only:

```bash
git status --porcelain -- '<resolved path>'
```

One single-quoted arg per target path.

- Empty -> proceed.
- Non-empty, edits on those paths not already authorized -> ONE `main-chat user gate` listing them:
  proceed on them / process only the clean ones / abort. It replaces the Phase 0 scoping question;
  `mixed` commit mode runs this gate over the commit's paths. Unanswered -> only the clean ones;
  none clean -> stop, no edits.
- Not a git repo (`git rev-parse --git-dir` fails) -> say so; proceed only on an explicit go-ahead
  (unanswered -> stop, no edits).

Inline text, a commit hash's message and preview runs skip this gate.

## Phase 1 -- Execute (full path)

- Single file or inline text -> apply the flow directly, no delegation. mixed -> follow
  `flows/mixed.md` (blocks, delegate brief, model split, merged report).
- PASS 1 STRIP per `ai-patterns.md` (+ `ru-patterns.md` for Cyrillic): HIGH acts on one instance,
  MED only on a cluster, sec 5 items are surfaced, never edited.
- PASS 2 INJECT per `human-patterns.md`, gated by the stop rule and by domain: off for code, API
  docs, formal contracts. Lexical repetition (one name per thing) on every prose register. Slips
  only per `human-patterns.md` Slips (social default ON, article on `--typos`, never elsewhere).
  Never fabricated references or new content.
- Self-check before writing: list protected spans and facts of input and output; any span changed
  or any fact added -> revert that edit. A sentence you rewrite carries no `ai-patterns.md` /
  `ru-patterns.md` hit at all (stricter than the cluster threshold). Then re-run PASS 1 detection on
  the draft: a remaining HIGH hit, MED cluster or sec 7 action -> fix it now, so the written result
  has no trigger left and a second run is a no-op. After writing, Grep the file with the tell regex
  (`ai-patterns.md` sec 4, `ru-patterns.md` sec 2): a hit in a sentence you rewrote -> rewrite it
  again; a hit in an untouched sentence below the cluster threshold stays. Nothing changed overall -> the stop rule, no write.
- Write mechanics: targeted `Edit` per changed passage; whole-file `Write` only for a short prose
  file rewritten throughout. Inline text, commit-hash messages and preview runs print only.

A custom prompt is prepended to direct processing and every delegate prompt:
```
CUSTOM INSTRUCTIONS (highest priority, override defaults; never license new content):
<customPrompt>
---
```

## Output -- report

The final reply is, in order and nothing more: the PLAN block, the rewritten text or suggestions
(printed runs), then 1-3 short lines in the conversation language. No before/after recap, no list
of every removed word, no bullet list. Labels optional, content required even under a terse
reply style:

```
<path | text | commit <hash> message> (<flow>, <written | printed | preview>): <what changed, a few words>[; +N slips (<word>: <kind>, ...)]
Surfaced: <line -- issue>, ...        (only when something was surfaced)
Review: git diff -- <path>            (written runs only)
```

mixed uses the report in `flows/mixed.md`. No trigger anywhere -> the single line
`No humanization required`.

## Error handling
| Error | Action |
|-------|--------|
| Agent failure/partial output | Keep completed edits/evidence, report incomplete block, continue others; never count unverified work done |
| File read error, binary file | Skip, note in report |
| Rule file missing | Stop before any edit, report the missing path |
| No trigger (stop rule) | Report "No humanization required", no write |

## Examples
```bash
$brewtools:text-human src/main/java/OrderService.java          # code flow, single file
$brewtools:text-human 3be67487                                 # mixed flow, commit files
$brewtools:text-human humanize the commit message of 3be67487  # docs commit sub-profile, printed
$brewtools:text-human src/main/java/services/                  # mixed flow, folder
$brewtools:text-human review this reddit reply: "<text>"       # social flow, suggestions only
$brewtools:text-human humanize this blog post: "<text>"        # article flow, printed
$brewtools:text-human clean the javadoc in PaymentApi.java     # code flow, CLEAN-ONLY
$brewtools:text-human src/ only strip AI artifacts, no inject  # custom prompt overrides
```

