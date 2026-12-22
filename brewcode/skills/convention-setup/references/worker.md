# Write one part of the convention documents

Your brief names the documents, your part number N and the files to start from. A later session reads the finished rows instead of the code, so a wrong row costs more than a missing one.

## How to work

1. Read every file of your `WORKER` block; of a file with `bytes` above 30000 only its outline (`rg` for the definitions) and the parts you need, 30 KB at most. `churn` = commits in 12 months, `fanin` = files whose import lines contain its name as a word, a hint only: another module of that name counts too. Open neighbours to see whether a pattern repeats and which copy is the best one.
2. For each candidate row run the four checks below. Count with `rg -c`, do not estimate.
3. Write each document of your brief with one `put` call from the project root, fed the whole part by a quoted heredoc; above 8,000 characters `put` the first tables and send the rest with `add`, the same call with another word, because Claude Code asks about longer commands. Write and Edit ask the user under `.claude/` or are refused there. A document without rows gets no file: say "zero rows" in your report.
4. Do not run `build`: the main session does that when every worker has reported.

# What earns a row

All four must hold. Fail one -> leave it out.

1. A capable model that opened one neighbouring file would still get it wrong or miss it.
2. CLAUDE.md, the rules in your context and the ENFORCED tools do not already say or check it.
3. You saw it in 3 or more files, or it is a stated decision, or the file is the single owner of a concern.
4. It names a real `path::symbol` (config and data files: `path`). No line numbers, no code copies: both go stale.

One exception to check 1, the form of a test: sessions read neighbours that all had it and still left it out. If most tests share a form (name pattern, GIVEN/WHEN/THEN comments, docstring or none) that no rule, CLAUDE.md or linter states for them, it is the first row of `testing-conventions`: `| Form of every test | <a clean file> | <the form, with its count> |`.

General language or framework advice never earns a row. A short document is a good result; zero rows is allowed.

| Row | Verdict |
|---|---|
| New endpoint / `src/api/orders.ts::createOrder` / validate before `withTx`; a throw inside it keeps the lock 30 s | keep: the neighbour shows the call, not the reason |
| Money / `src/lib/money.ts::Cents` / single owner; never a float, 14 callers | keep: single owner, counted |
| New service / `src/api/orders.ts` / use dependency injection, name it `*Service` | drop: general advice, and any neighbour shows the name |
| Logging / `src/lib/log.ts::logger` / no `console.log` | drop when a lint rule in ENFORCED or CLAUDE.md says it |

# Shapes (tables only, one line per row, no intro text, no frontmatter, no H1)

```
reference-patterns:   ## <area>  | Work | Copy from | Keep / trap |      then ## Do not copy  | Seen in | Why | Instead |
testing-conventions:  ## Bases and helpers  | Need | Copy from | Trap |  then ## Do not copy
project-architecture: ## Where things live  | Surface | Path | Note |    ## Build, generated code, migrations  | What | Path | Trap |
                      ## Naming (only where it differs from the language norm)  | Kind | Example | Rule |
                      ## Deliberate deviations  | Path | Why it stays |
```

Each table has its head and separator line. Put every path in backticks, from the project root, with the full file name: `build` rejects a row without a path, a path or symbol that does not exist, and a short path that fits several files. A folder ends with `/`. "Do not copy" names living code that a newcomer would take for the pattern.

# Budget

Per part: reference 40 rows, or 25 if your brief names another worker for the same documents, testing 20, architecture 25. The best counterpart per kind of work, not every example. A joined document may not exceed 12 KB, so keep a cell to one or two short clauses.

# ALWAYS candidates

Return them in your report as well; the row stays, nobody may accept the rule. At most 4: a rule that must hold even when nobody opens the documents, because breaking it breaks the build, data, security or a release. `avoid | instead | why | path`.

# UPDATE run (the brief says UPDATE)

Read the existing document first. Existing rows are frozen. Write only rows for work the document does not cover yet.
