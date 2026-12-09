# Text Humanizer

Strips AI surface artifacts (chat scaffolding, sycophancy, emoji bullets, invisible unicode, trivial docs that restate a name) from code, docs, commits, articles and chat text in English and Russian, and fits the register. It only rephrases: no new facts, protected spans (URLs, numbers, code, paths, quoted strings) stay byte-identical, and a second run on its own output changes nothing. It does not claim to detect AI authorship.

## Install

```bash
claude plugin install brewtools@claude-brewcode
```

Model-invocable: ask in plain words ("this README sounds like ChatGPT", "make this reddit post sound natural", "less marketing-y", "очеловечь", "чтобы не звучало как нейросеть") or type `/brewtools:text-human ...`, the sure path. Prefer it over a plain "rewrite this": an unaided rewrite tends to invent sections, examples and backstory, this skill keeps only the input's facts. Empty input asks once; a headless run stops with "nothing to humanize".

Pasted text and one short prose file take a fast path (rules built into the skill, no reference reads); code, folders and commits take the full path.

## Usage

```text
/brewtools:text-human [path|commit|folder|text] [custom instructions]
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
| No args | Interactive fallback |

```text
/brewtools:text-human src/main/java/com/example/OrderService.java
/brewtools:text-human 3be67487 also drop all @author tags
/brewtools:text-human humanize the commit message of 3be67487
/brewtools:text-human src/ only strip AI artifacts, no inject
```

Flows: code (inject OFF), docs, social, article, mixed. Edits are in place with no backup: a dirty target asks first, and git is the undo.

Two passes: STRIP removes validated AI tells (HIGH-tier on single hits, MED only on clusters of 3+ in a paragraph); INJECT restyles only the passages STRIP changed, hard-off for code and API docs. No trigger means "No humanization required" and no write. Russian keeps its typography (`—`, `«»`). Project conventions (CLAUDE.md, AGENTS.md, commitlint) shape comment and commit form. The reply is the rewritten text (if printed) plus 1-3 report lines; review written files with `git diff`. Hallucinated refs and fabricated tickets are surfaced for review, never auto-edited. WHY comments, public API docs and real tickets are kept.

## Tests

`bash tests/run.sh` runs the static contract suites. `bash tests/trigger-eval.sh` is an opt-in, paid headless check that 6 natural phrasings fire the skill and 2 near-misses do not.

## Documentation

Full docs: [text-human](https://doc-claude.brewcode.app/brewtools/skills/text-human/)
