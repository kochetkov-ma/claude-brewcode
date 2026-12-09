# Flow: code

Source code + inline comments + docstrings/JavaDoc/JSDoc/KDoc.

## Stance
- PASS 1 STRIP: ON, heavy.
- PASS 2 INJECT: HARD-OFF. Code and API docs are formal-contract -- only strip AI tells and normalize unicode/formatting. Never inject personality, contractions, stance, or burstiness.

## Sub-profile: API-docs / JavaDoc / docstring CLEAN-ONLY
Disables inject only; PASS 1 still covers every comment and doc in the file unless the prompt narrows it with "only".
Triggered by javadoc/jsdoc/kdoc/docstring/"api doc" intent OR detecting `/** */`, `@param`/`@return`/`@throws`, KDoc, docstrings, OpenAPI descriptions.
- Keep meaningful docs at any visibility or test location; never blanket-strip private/test docs. Preserve tool/runtime-consumed docstrings, doctests and JSDoc tags.
- Strip a `@param`/`@return` line ONLY when its text == reworded identifier (`@param userId The user ID`), and only if the result keeps the set complete: drop trivial tags only when no tag in the block carries a contract; otherwise keep every `@param` (doclint needs the full set).
- Public/exported API doc blocks are never deleted: rewrite a marketing block into one plain line built from its own facts. Only non-public docs that restate a self-explanatory name are removed.
- Keep `@throws` with real conditions, contract notes, null-handling, boundaries.

## Language reference (read before the first edit)
Read the matching file from the skill's `reference/` dir:
- `*.java`, `*.kt`, `*.groovy` -> `java.md`
- `*.ts`, `*.tsx`, `*.js`, `*.jsx` -> `typescript.md`
- `*.py` -> `python.md`
- other languages (`*.go`, `*.rs`, `*.cpp`, ...) -> apply the universal code rules below; no dedicated reference.

## PASS 1 -- strip (from `ai-patterns.md`)
Functional directive/contract preservation overrides STRIP and cosmetic rules: keep lint/type/build/security/license/coverage directives byte-for-byte, including broad or unexplained suppressions. Missing reasons -> SURFACE; narrowing/removal or type-comment-to-annotation migration requires explicit scope and relevant checks.
Apply universal-strip (sec 1) on single instances:
- AI self-attribution comments, bot trailers, prompt residue.
- Unicode per `ai-patterns.md` sec 7, code-comment column (em-dash -> `--`, arrows -> `->`/`<-`, smart quotes -> `"`/`'`, bullets -> `-`, invisibles stripped) **only inside comments and docstrings**; a Cyrillic comment keeps RU typography. Executable regions are off-limits: string/char literals (incl. f-strings, template literals, heredocs, Go raw strings), regexes, identifiers, annotation/decorator arguments, and any i18n or test-fixture data. A smart quote there is quoting semantics, an em dash there is program data -- SURFACE it, never edit it. Cannot tell comment from literal on a given line -> surface, do not guess.
Apply code tells (sec 3):
- Strip comment that restates the line below (zero added info) -- on density.
- Strip line-by-line narration, tutorial framing ("Here we...", "Now we...").
- Emoji in comments/debug output: remove decoration only from non-functional comments; output is program data -> SURFACE, never change.
- Strip docstring line only when it reworded the identifier.
Density-signals (sec 4): act ONLY when several co-occur (e.g. banner overuse in a trivial file).

## Keep (WHY over WHAT)
| Remove | Keep |
|--------|------|
| `// Initialize the list` | `// Retry 3x due to flaky external API` |
| `// Loop through items` | `// Uses UTC to match database timezone` |
| `// Check if null` | `// Thread-safe: synchronized on class lock` |
| Stale `// TODO: refactor this` | `// HACK: workaround for JDK-12345` |

Surviving comments follow the project's comment limits from Phase 0 conventions (e.g. at most 2 lines): compress wording, never drop a fact or a WHY.

Preserve BDD comments: `// GIVEN`, `// WHEN`, `// THEN`, `// AND`, their `#` equivalents and Arrange/Act/Assert.

## Issue references
Keep real tickets regardless of pattern (INTELDEV-XXXXX, JIRA-XXXXX, GH-XXX, BUG-001, FIX-123, ISSUE-42); a pattern alone proves neither. Remove only IDs proved invented AND resolving to no real ticket after checking actual tracker/provenance; unavailable access or uncertainty -> SURFACE.

## Surface-for-review -- NEVER auto-edit
Report, do not change: every ai-patterns sec 5 item, plus every SURFACE case in this file.

## Formatting (safe cosmetic)
Ordinary non-functional `/* single line */` -> `// single line`; never convert JavaDoc/JSDoc/KDoc `/** */` or directives. 3+ blank lines -> max 2; trim trailing whitespace only outside literals, tool-consumed docs/doctests and directives. Heredoc/raw-string trailing spaces are data.

Indentation is NOT cosmetic. Tabs/spaces rewriting is OPT-IN: it runs only when the user asks for it in the prompt, never by default. Even then it is HARD-EXCLUDED on `*.py`, `Makefile`/`makefile`/`GNUmakefile`, `*.mk`, `*.yaml`, `*.yml`, and inside Go raw strings / heredocs / any multi-line literal -- there indentation is syntax or data, and a rewrite changes program behavior silently. Mixed indentation in an excluded file -> SURFACE for review with the line numbers, never edit.
