# Text Humanizer

Strips AI surface artifacts (chat scaffolding, sycophancy, emoji bullets, invisible unicode, trivial docs that restate a name) from code, docs, commits, articles and chat text in English and Russian, and fits the register. It only rephrases: no new facts, protected spans (URLs, numbers, code, paths, quoted strings) stay byte-identical, and a second run on its own output changes nothing. It does not claim to detect AI authorship.

## Install

```bash
claude plugin install brewtools@claude-brewcode
```

Model-invocable: ask in plain words ("this README sounds like ChatGPT", "make this reddit post sound natural", "less marketing-y", "очеловечь", "чтобы не звучало как нейросеть") or type `/brewtools:text-human ...`, the sure path. Prefer it over a plain "rewrite this": an unaided rewrite tends to invent sections, examples and backstory, this skill keeps only the input's facts. Empty input asks once; a headless run stops with "nothing to humanize".

Pasted text, a commit message (hash + "message") and one short prose file take a fast path (rules built into the skill, no reference reads); code, folders and a bare commit hash (its changed files) take the full path.

## Usage

```text
/brewtools:text-human [path|commit|folder|text] [--typos|--no-typos] [custom instructions]
```

| Input shape | Result |
|-------------|--------|
| File path | One file, flow picked from path and content |
| Commit hash (verified with `git rev-parse`) | Mixed flow over all changed files (current worktree content) |
| Commit hash + "message" | Rewritten commit message printed, history untouched |
| Folder | Mixed flow, parallel blocks |
| Free text | Flow inferred from text and intent |
| Path + prompt | Scope plus custom rules; the path may sit anywhere in the prompt |
| `preview` / `review` / `покажи` | Suggestions only, no write |
| `--typos` / `--no-typos` (`с опечатками` / `без опечаток`) | Force deliberate slips on or off (see below) |
| No args | Interactive fallback |

```text
/brewtools:text-human src/main/java/com/example/OrderService.java
/brewtools:text-human 3be67487 also drop all @author tags
/brewtools:text-human humanize the commit message of 3be67487
/brewtools:text-human src/ only strip AI artifacts, no inject
```

Flows: code (inject OFF), docs, social, article, mixed. Edits are in place with no backup: a dirty target asks first, and git is the undo.

Two passes: STRIP removes validated AI tells (HIGH-tier on single hits, MED only on clusters of 3+ in a paragraph); INJECT restyles only the passages STRIP changed, hard-off for code and API docs. No trigger means "No humanization required" and no write. Russian keeps its typography (`—`, `«»`). Project conventions (CLAUDE.md, AGENTS.md, commitlint) shape comment and commit form. The reply is the rewritten text (if printed) plus 1-3 report lines; review written files with `git diff`. Hallucinated refs and fabricated tickets are surfaced for review, never auto-edited. WHY comments, public API docs and real tickets are kept.

Human signals it adds: one name per thing (it repeats the noun from the previous sentence instead of cycling synonyms, a known AI tell), plain verbs, varied sentence length. In reddit/forum/chat text it also adds a few plausible slips: a missing apostrophe, `its`/`it's`, a common misspelling, a missed comma; in Russian a missed comma, `что то`, `е` for `ё`. One slip for 25-150 words, two up to 250, three at most, none under 25 words, never inside URLs, code, numbers, names or quotes, never one that changes meaning. Articles get them only with `--typos`; docs, commits, code and API docs never, even with the flag. `--no-typos` turns them off. The report line lists every slip added (`+2 slips (...)`), and a re-run adds none.

## Tests

`bash tests/run.sh` runs the static contract suites (frontmatter, invariants, slips gating). `bash tests/trigger-eval.sh` is an opt-in, paid headless check that 6 natural phrasings fire the skill and 2 near-misses do not.

## Documentation

Full docs: [text-human](https://doc-claude.brewcode.app/brewtools/skills/text-human/)
