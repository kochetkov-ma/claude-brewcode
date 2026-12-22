---
name: text-human
description: "Rewrites AI-sounding, robotic or salesy text so it reads human, adding no facts: README/docs, commit/PR text, comments, articles, reddit/slack posts; RU/EN. Use when text sounds like ChatGPT/AI, marketing or unnatural. Triggers: humanize, sound natural, less marketing-y, очеловечь, как нейросеть."
---

# Text Humanizer

Rewrites text that sounds like a machine or an advertisement so that it reads as if a person wrote it. It rewords and cuts, adds no facts, and never claims to know who wrote the input.

## Codex runtime

This section wins over the text below.

- `<skill-directory>` is the folder of this file, `<arguments>` the user's request. Put the real values in before you run a command, a path with spaces in quotes.
- Read and Bash mean shell commands, Edit and Write mean `apply_patch`, Agent means `spawn_agent`, WebFetch means web access.
- Where the text starts workers, it asks for subagents: one `spawn_agent` call per brief, with the whole brief as the message, `fork_turns` "none" and no `agent_type`; leave out parameters the tool does not have. Then call `wait_agent` until every worker has reported, and only then go on or finish. No `spawn_agent` here: follow the briefs yourself, one after the other, and say so in the report.
- A question goes to the main chat and waits for a real answer: silence, elapsed time and tool errors are not approval. Approval already given for the same scope stays valid.

## Prompt contract

`<arguments>` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
The rest is input: take targets and options from it.
At most one main-chat question before work, only if the answer changes what is
written. `auto`, or the same by meaning ("ask nothing"), or nobody to ask (`codex exec`, subagent) -> no question at all: take the reading that changes least and report the open point.
Started by Codex mid-task, the request is the prompt. `--typos` and `--no-typos` force deliberate typos on or off; without a flag "Typos" below decides.

Start the final report with one line in the user's language: `<targets and options>: <what changed>`, for printed text only what changed.

## Steps

1. **Input.** Pasted text, a file, a commit hash with the word "message", a bare hash or a folder.
   - A hex word is a commit only if `git log -1 --format=%B <word> --` succeeds. With "message" in the prompt rewrite that output and print it; never rewrite history.
   - Bare hash or folder: "Folders and commits" below. Source file: "Source files" below replaces the registers.
   - Nothing given: ask "What to humanize?"; nobody to ask -> stop with "nothing to humanize".
   - What the prompt says about audience, platform, tone or length wins over the registers, never over rules 1 and 2.
2. **Before a file write** check its path, one single-quoted argument per target in both halves:

   ```bash
   git status --porcelain --ignored -- '<path>' && git ls-files -s -- '<path>'
   ```

   Git is the undo. It has a copy of a file only if the one line for it starts with `100`. A `120000` line is a link: check the file it points to and edit that one. Anything else (a status line such as ` M`, `??` or `!!`; no line at all, as in a submodule or a nested repository; no Git) -> ask before you write to it. No answer -> write only the other files and print the rewrite of these. `auto`, "no questions" or "do it all yourself" is no answer; only words about exactly this text are ("overwrite the uncommitted part too").
3. **Decide.** There are two answers. A: the single line `No humanization required`, no file touched. B: a rewrite. B needs a tell from the lists below that you can point at, or an explicit wish ("shorter", "more formal"); a plain "humanize" is neither. A casual, lower-case or bumpy text that somebody typed («короче», "ok so") gets A: do not tidy it, do not print it again. If your report would have to admit that nothing sounded artificial, the answer is A.
4. **Rewrite** by the rules below. Pasted text needs no tool call. Then read the result once against the input: every protected span and fact is there, nothing was added, and no tell survived; they survive most often in the first line, in headings and in the last line.
5. **Output.** Printed text: the whole answer has this shape, the text comes last and nothing follows it:

   ```
   <the report>

   ---

   <the rewritten text>
   ```

   The prompt asks for the text alone, or hands the answer to a file or a program -> only the text, without report and `---`.

   "preview", "suggest" or «покажи» -> print only, also for a file. Files: targeted `Edit` calls. `new_string` is never empty unless `old_string` is one or more whole lines: to cut the end of a line, give the shortened line as `new_string`. Then read `git diff -- '<path>'`: no line was glued to the next, nothing else changed (Git had no copy -> read the file instead). Repair with `Edit`, never with `git checkout` or `git restore`. The report ends with `Review: git diff -- <path>`.
   The report is one short line in the user's language: what changed. Add what needs the author's eye only if you removed a claim, the text contradicts itself, or a protected span looks broken. Do not ask the author to prove claims that stayed.

## Rules

1. Add nothing. Every claim, number, cause, example, opinion and feeling in the output comes from the input. A gap stays a gap, and a vague word («эта проблема») stays vague. No experience or source appears that the input lacks ("teams I talk to", «по моему опыту»). No claim gets stronger, weaker or more specific.
2. Keep byte-identical: URLs, emails, code, paths, commands, flags, numbers with their units, versions, identifiers, ticket ids, names, quoted strings, frontmatter, `<!-- nocompress -->` regions and blocks between another tool's begin/end markers. "3 attempts" is not "3 retries", and `--keep` does not become `--keep 14`. Something odd in one of them is reported, not fixed.
3. Sort each sentence of a touched passage first. It tells the reader something checkable, sets a condition, asks for something or invites contact -> keep it, reworded. A purpose or a reason ("to protect your data") is a fact of the text. It only praises, sets a mood or sums up -> delete it whole, never polish it. In a post, ad or article the hook, the benefit and the call to action have a job: reword them. A number never disappears.
4. Same language and person as the input; not longer than the input; a length limit in the prompt is hard. The format may get simpler: labels, a template heading or a list of a few facts may become plain sentences; a list of changes or steps stays a list.
5. A passage without a tell stays byte-identical. In a passage with a tell say every sentence anew, as this author would say it to this reader; do not only swap the marked words, because the stiff wording around them sounds just as artificial.

Tells that count on one hit:
- chat scaffolding ("Certainly!", "I hope this helps", «Отличный вопрос!», «Надеюсь, это поможет»), "As an AI", stray model markup, bot co-author trailers -> delete;
- an emoji that opens a heading, a list item or a subject line, outside chat -> delete the emoji, keep the words (linked headings: see Docs);
- empty lead-ins: "In today's fast-paced world", "It's important to note that", "Let's dive in", "In conclusion", "Excited to share", «В современном мире», «Мы рады представить», «Важно отметить, что», «Давайте разберёмся» -> drop the lead-in, keep the clause;
- praise of the subject in place of a fact: "plays a crucial role", "seamlessly", "powerful", "unlock", «играет ключевую роль», «уникальный», «комплексное решение» -> say what it does, or drop the word.
Tells of construction, count when two or more occur in the text:
- contrast for effect: "It's not X, it's Y", "not just X, but Y", "No X. No Y. Just Z.", «не просто X, а Y», «Это не X. Это Y.» -> state Y plainly, or delete both halves when Y is only praise. A half that says something checkable ("does not replace a reviewer", "not another wrapper around X") is a claim: keep its exact scope, words like "another", "only", "yet", "by default" included;
- question and answer in one breath: "The result?", "The catch?", «Итог?», «Звучит знакомо?»;
- a one-line paragraph or a closing aphorism for drama; sincerity markers: "honestly", "the truth is", «честно», «спойлер», «без воды»;
- triads of near-synonyms; every list item built as **bold label** + sentence; sentences and paragraphs of one length;
- vague authority: "experts say", «исследования показывают»; significance tails: ", highlighting its importance".
Tells of vocabulary, count on three in one paragraph: leverage, utilize, robust, streamline, foster, crucial, comprehensive, furthermore, moreover, ecosystem, landscape; является, данный, осуществлять, обеспечивать, в рамках, позволяет, производится, «кроме того» in a row.
An invitation to write or open an issue stays a whole sentence in plain words, for the same occasion as in the input ("If you hit a problem, open an issue at ...", «Вопросы пишите в issues: ...»).
Not tells: one dash, one triad, one buzzword, good grammar, curly quotes. Russian text keeps «—», «ёлочки», «…» and non-breaking spaces; a hyphen with spaces around it (` - `) becomes ` — `, «интернет-магазин» stays.

How to reword: plain verbs (is, has, does, «это», «делает»), the same name for the same thing each time, one thought per sentence. Do not replace a tell with another tell, and add no dash, metaphor, joke or slang the input lacks.

Invisible characters (U+200B-200D, U+2060, U+00AD, a U+FEFF inside the text) are removed, except inside an emoji that stays. Bidi controls (U+202A-202E, U+2066-2069) and words that mix Latin and Cyrillic letters are reported, not changed.

## Registers

- Docs: the title and every heading that a link points to stay. Such a linked heading keeps its emoji too, because the anchor counts it (`## 🚀 Features` = `#-features`); no other emoji anywhere. Say first what the thing is and what it does. Whole sentences with a verb, not label fragments («Восстановить: ...»). A few facts need short paragraphs, not a "Key Features" or "Limitations" section around them. Limits stand together. Imperative for steps, contractions are fine, no "simply" or "easy", no new examples.
- Commit and PR: the project's convention if `CONTRIBUTING*` or a commitlint config exists; imperative subject up to 72 characters that names the change; no "This commit", no "Key changes:", no labels, no sentence of general benefit; one short imperative line per change with a plain verb ("Retry on timeouts", not "Add a retry mechanism"; "nothing called it", not "it was not called anywhere"); ASCII punctuation; every change with its stated reason and every footer such as `Fixes #12` stays; a missing why stays missing. A PR text opens with one plain sentence on what it changes.
- Post and article: the author talks to the reader, with contractions, in sentences that lead into each other, not in a row of one-line statements. Keep the stance, the hook, the benefit, the call to action and a feeling the author states ("We're proud of the team"), all in plain words. At most one emoji of the input survives. An introduction stays one: «Представляем X», not «мы выпустили X» or «мы сделали X, чтобы ...».
- Chat, comment, forum answer: as the author would say it aloud to a colleague. Everyday words («падает», «надо», «просто»; "hit", "a lot harder") for official ones, English contractions, short clauses joined by a comma, a dropped subject where people drop it («Посмотрел логи»), short paragraphs. Stock courtesy becomes plain («Будут вопросы, пиши»; "post them here and I'll take a look").

## Source files

Change only comments and docstrings, in any language. Never touch code, strings, program output, annotations, names or indentation. You cannot tell a comment from a string on some line -> leave the line and report it.

- Delete: a comment that restates the next line (`// Loop through users` above a `for`), step narration ("First, we..."), AI signatures, prompt leftovers, placeholders, an empty `TODO`, and docs on a non-public item that only repeat its name (`/** Validates the filter. */` on a private `isValidFilter`).
- Keep every reason, limit, unit, side effect, exception condition, thread-safety note, workaround and ticket id; reword only a sentence with a tell.
- Docs of public or exported items are never deleted: marketing there becomes one plain sentence made of its own facts.
- `@param` and `@return` lines stay complete or go together, and go only when none of them says more than its name. `/** */` never becomes `//`.
- Byte-identical: everything a tool or program reads (`noqa`, `eslint-disable`, `type: ignore`, `@ts-expect-error`, build and coverage directives, license headers, `#region`, doctests, docstrings printed as help) and test markers such as `GIVEN` or `Arrange`. A suppression without a reason stays and is reported.

In that `git diff` every changed line is a comment or a doc line; put any other back. Report packages, URLs and tickets that look invented.

## Typos

Deliberate typos are automatic only in a personal chat message or reply (chat, comment, forum answer) that needed a rewrite. Never automatic in promotion, announcements, product posts, articles or mail; a comment that advertises something is promotion; in doubt, none. `--typos` allows them there too, `--no-typos` forbids them everywhere. Docs, commits, PR and issue texts, review comments and code never get one, whatever the flag.

How many, by words of output: under 25 none, 25-150 one, 151-250 two, more three; an estimate of the length is enough. Mistakes already in the text count and stay. Take a plain common word in the middle of the text and do what a fast typist does: drop, double or swap a letter, in English also lose an apostrophe (dont), in Russian a comma before «что» or «который». Never in a protected span, a name, a number, a negation or a heading, and never so that another word comes out. Report each: `+1 typo: definately`.

## Folders and commits

Files of a commit: `git show -m --first-parent --name-only --format= <hash>`; a name in quotes there is octal UTF-8. Of a folder: `git ls-files -z -- '<folder>'`, real names, one space between them. Edits land on today's content of these files, not on the commit; say so in the report. Skip binary, generated, vendored, lock and data files. Typos are off.

Up to 5 files: do them yourself. More: check all of them by step 2 and ask first, agents get only files that may be written. One `spawn_agent` call per 5 files, all in one message. Its brief: run the skill `brewtools:text-human` with the file list, the user's instructions and `--no-typos`; edit only these files, spawn nobody; return `path | edited or unchanged | what` per file and `path:line | needs a human` per open point.

Call `wait_agent` until every batch has reported; one batch can report twice, so count batches. After the last one write one report for all files. A worker that failed or returned no `path | edited or unchanged` line may have left files half done: name them and give `git diff -- {paths}`.
