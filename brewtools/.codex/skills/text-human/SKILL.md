---
name: text-human
description: "Humanizes AI-sounding text in files, commits or pasted text: comments/javadoc, docs, commit/PR, articles, chat; RU/EN. Triggers: humanize, de-AI, ai artifacts, unicode fix, очеловечь."
---

# Humanize text

Edit the supplied text or repository artifact in place only when authorized. Preserve technical meaning, identifiers, citations, and house style while removing repetitive phrasing, filler, and synthetic narration. Return a focused diff and do not delegate unless explicitly requested.

## Complete native workflow

Follow every phase below. When a phase delegates work, use Codex collaboration with only `task_name` and `message`; treat each "Codex delegation brief" block as role and message content, not executable syntax. Required approval: main presents a concrete, reviewable proposal in chat and waits for an actual user reply before dependent action. Existing authorization for the same scope remains valid; do not ask again. Optional clarification: use `request_user_input_async` only if exposed, or `request_user_input` only if available in the current runtime/mode, for optional choices and never approval. Otherwise ask in main chat. Delegated agents return unresolved questions to main. Silence, elapsed time and tool errors are not approval. Resolve `<skill-directory>`, `<plugin-root>`, `<project-root>`, and `<arguments>` before running commands.


# Text Humanizer

Strips validated AI tells from code comments and docs, technical docs, commit/PR messages, articles
and chat, then lightly restyles the passages it touched. Rephrases only: never adds content, never
claims to detect AI authorship. Every run shows the PLAN block as text before its first edit.

## Prompt contract

`<arguments>` is one free-form RU/EN prompt; flow keywords, paths and hashes may sit anywhere in it.
There are no mode flags: Phase 0 is this skill's resolution algorithm; its Flow table carries the
EN/RU keywords, `Mutates?` and the rule files each flow reads.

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

Print once as plain assistant text (never via Bash), at Phase 0 step 6, before the first edit
(labels literal, values English, INPUT verbatim). SCOPE names resolved target paths; for `mixed`,
the block list:

```
PLAN — brewtools:text-human
INPUT:  <arguments verbatim, or "(empty)">
MODE:   <resolved flow[/sub-profile]> — <explicit | matched keyword: X | path | content-sniff | main-chat user gate>
SCOPE:  <resolved target paths (file/commit/folder/text), preview or write, custom instructions if any>
DO:     <2-5 imperative bullets; the first one: Read <rule files of this flow>>
RESULT: <what the user ends up holding>
```

## Invariants (every flow, every pass, every delegate)

0. **PLAN first.** Emit the PLAN block as an assistant text message (not a Bash echo, not only in
   the final report) before your first Write/Edit/native agent calls, in headless runs too: that interim
   text is required, not narration. Right before each Write/Edit: no PLAN text yet -> print it
   first. Printed-only runs show it above the result. A run without it is a defect.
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

## Phase 0 -- Resolve, read, plan

1. **Parse arguments.** Check every token, not only the first: an existing file/folder path ->
   scope. A hex-looking token (7-40 chars) is a commit only if
   `git rev-parse --verify --quiet <tok>^{commit}` succeeds; words like `defaced` or ticket numbers
   otherwise stay prose. The rest is `customPrompt`; its rules win over flow defaults. Several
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
4. **Read the rule files** in the table's `Read before first edit` column, from
   `<skill-directory>/reference/`, before any edit. Cyrillic text (any flow) also reads
   `ru-patterns.md`. A missing file -> stop, report it, no edits.
5. **Read project conventions** of the target's repo, only those present (Glob first): `AGENTS.md`,
   `AGENTS.md`, `.codex/rules/*.md`, `CONTRIBUTING*`, `commitlint.config.*`, `.commitlintrc*`.
   Apply their comment, commit and docs-style rules (comment length limits, commit format) below
   `customPrompt`. Conventions shape form only; they never license new content.
6. **Print PLAN** (Prompt contract) as plain text, in a message of its own, then continue with the
   next tool call. No Write/Edit/native agent calls before it.

### Flow table

| Flow | EN keywords | RU keywords | Mutates? | Read before first edit | Domain |
|------|-------------|-------------|----------|------------------------|--------|
| code | `.java/.kt/.py/.ts/...` ext, javadoc, jsdoc, kdoc, docstring, "api doc" | джавадок, апи док, докстринг | yes (CLEAN-ONLY, inject OFF); no for inline text | `flows/code.md`, `ai-patterns.md`, the language ref `flows/code.md` names | source, comments, docstrings, JavaDoc/JSDoc/KDoc |
| docs | readme, docs, guide, changelog, pr, pull request, commit, commit message | документация, гайд, коммит, сообщение коммита, коммит-месседж | yes (file); no for inline text, a commit hash's message, preview | `flows/docs.md`, `ai-patterns.md`, `human-patterns.md` | README, docs, guides, PR/commit (inject restrained) |
| social | reddit, forum, slack, discord, chat | чат, форум | yes (file); no for inline text, preview | `flows/social.md`, `ai-patterns.md`, `human-patterns.md` | reddit, forum, slack, discord, chat |
| article | article, blog, essay, post | статья, эссе, блог | yes (file); no for inline text, preview | `flows/article.md`, `ai-patterns.md`, `human-patterns.md` | formal essay, published blog, long-form |
| mixed | verified commit hash, folder of mixed files | *(same: hash/folder is language-neutral)* | yes; no for preview | `flows/mixed.md` (each delegate reads its own flow's files) | commit / folder dispatcher -> routes each file to its flow |

## Phase 0.5 -- Clean-tree precondition (every flow that writes)

Order: the PLAN text message first, then this command. Files are rewritten in place with no backup; git is the only undo. Before the first edit, over the
resolved target paths only:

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

## Phase 1 -- Execute

Precondition: the PLAN block (invariant 0) is already in your reply text; if not, print it now.

- Single file or inline text -> apply the flow directly, no delegation. mixed -> follow
  `flows/mixed.md` (blocks, delegate brief, model split, merged report).
- PASS 1 STRIP per `ai-patterns.md` (+ `ru-patterns.md` for Cyrillic): HIGH acts on one instance,
  MED only on a cluster, sec 5 items are surfaced, never edited.
- PASS 2 INJECT per `human-patterns.md`, gated by the stop rule and by domain: off for code, API
  docs, formal contracts. Never typos, errors, fabricated references or new content.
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

Single file or text (labels may be translated to the conversation language):

```
Humanized: <path | inline text | commit <hash> message> (flow <name>[/<sub-profile>], <written | printed | preview>)
Stripped:  <N> -- <short list>
Injected:  <N> -- <short list>
Unicode:   <N> -- <list>
Surfaced (not applied): <line -- issue>, ...
Review:    git diff -- <path>
```

Printed runs put the rewritten text (or suggestions) above the report. mixed uses the report in
`flows/mixed.md`. No trigger anywhere -> the single line `No humanization required`.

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

