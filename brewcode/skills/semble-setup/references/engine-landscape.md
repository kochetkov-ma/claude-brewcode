# Engine landscape: semantic / structural code search

Decision record: why `semble` is the engine, what each alternative lacks, and the numbers behind it. Snapshot
2026-08-08 (GitHub API, source reading, PyPI/npm), semble rows refreshed 2026-12-09. Stars, releases and cadence
decay: before a switch re-check `curl -s https://api.github.com/repos/<owner>/<repo> | jq -r .stargazers_count`
and `.../releases?per_page=30`. Stars != fitness (graphify leads on stars with no embeddings at all).

## Decision

| Engine | Type | Verdict |
|--------|------|---------|
| `MinishLab/semble` (5,845 stars 2026-08-08) | static model2vec embeddings, CPU-only, offline, lazy index, no daemon | **chosen**: best NDCG@10 and token cost; real sentence queries |
| `DeusData/codebase-memory-mcp` (38,149) | one C binary: graph + FTS5 + int8 embeddings, watcher + shared daemon | watch: structural features semble lacks, but `semantic_query` takes a keyword array (a sentence is rejected, `src/mcp/mcp.c:444-447`), and an out-of-project word becomes hash noise with no error (`vs_fill_sparse_random`, `src/store/store.c:8207`) |
| `oraios/serena` (27,739) | LSP symbol retrieval + symbol editing | complement, not a substitute: zero semantics ("where is auth handled" needs the symbol name); its hooks `deny` Grep/Read as a resetting rate limit |
| `zilliztech/claude-context` (12,323) | embeddings + Milvus/Zilliz | rejected: network + API key mandatory, paid embedding, own eval F1 0.40 -> 0.40 (only tokens -39.4%, calls -36.3%) |
| `Graphify-Labs/graphify` (104,234) | structural graph, no embeddings ("Not a vector index", `README.md:32`) | rejected: vocabulary mismatch silently returns 0 hits (their `query.md:25`); ~1.5 releases/day |

## semble facts this skill depends on

| Fact | Detail |
|------|--------|
| Tools | `search(query, repo, top_k, max_snippet_lines, content)`, `find_related(file_path, line, repo, content)` -> `file_path`, `start_line`, `end_line`, `score`, `content` |
| Build | lazily inside the tool call; revalidation behind `_MIN_REVALIDATE_FACTOR = 3` (3x the last build time), so a large repo can stay stale |
| Corpus | `--content code docs config`; `docs` is required for `.md` (`markdown` in `_DOC_LANGUAGES`). Never indexed: `.json/.json5/.csv/.tsv/.psv`, `.mdx`, `.txt` |
| Variants | since 0.5.5 one hashed repo dir holds exact-selection leaves: code-only `index`, else `index-<sorted scope>`; ours is `index-code-config-docs` |
| Cache | upstream default `.../Caches/semble`; this skill sets one shared `SEMBLE_CACHE_LOCATION` (`semble-code`) |
| `semble install` | writes a floating `semble` MCP entry, a `~/.claude/CLAUDE.md` block and `~/.claude/agents/semble-search.md`: never run it |
| 0.5.5 -> 0.6.2 | drop-in: same leaf, `cache_version` 1, `chunk_size` 750, same argv and tool names; per-file `mtime_ns` staleness |
| 0.6.2 -> 0.9.0 (pinned 2026-12-09) | CLI argv, tool names, suffix map and cache naming unchanged. Persisted index changed: `bm25_index` -> `sparse_index`, `cache_version` 1 -> 3, embedding model `potion-code-16M-v2` -> `blink-code-16M-int8` plus sparse model `shimmer`, so a 0.6.x index is rebuilt on first use. The walker also reads the root `.git/info/exclude`. Our cache readers accept both layouts; the coverage walker ports the exclude |

## Measured numbers

semble's own benchmark (`benchmarks/README.md`; its harness, not independent): NDCG@10 / cold index / warm p50.

| Method | NDCG@10 | Index | Query p50 |
|--------|--------:|------:|----------:|
| semble | 0.854 | 518 ms | 0.91 ms |
| CodeRankEmbed | 0.839 | 116 s | 16 ms |
| BM25 | 0.673 | 47 ms | 0.17 ms |
| codebase-memory-mcp (`fast` mode = vector pass off) | 0.630 | 454 ms | 46 ms |
| ripgrep | 0.126 | - | 14 ms |

Tokens per query (1251 queries, `cl100k_base`): ripgrep + read file 45,587 vs semble 348 (99% fewer). Recall at a
500-token budget: semble 0.842, ripgrep + read 0.001.

Our own retrieval split (semble 0.5.4, k=5): semble took behaviour / vocabulary-mismatch questions 8 of 9; `rg` took
exhaustive enumeration (semble lost 2 of 5) and exact identifiers.

## Hook evidence (ours)

Same-profile A/B, 36 sessions per run: pooled semble share 42% with the 6.4.0 hooks and 42% with the repaired 6.5.0
ones; `none` arm 38% / 54% (1 rep per cell, direction only). The `PreToolUse` reminder fired 0 times and prefetch
candidates never held the answering file, so 6.5.0 retired `semble-reminder.mjs` and `semble-prefetch.mjs`
(`semble-explore.mjs` earlier, replaced by `semble-subagent.mjs`). The remaining hooks are insurance, not a measured
adoption mechanism: SessionStart and SubagentStart deliver text, `semble-stats.mjs` only observes.

## Rule budget

The shipped rule stays <= 45 lines and <= 2000 bytes (test J9); rationale lives here, never in the rule.
