# Text Optimizer

<p align="center"><img src="../../../assets/demos/text-optimize.gif" width="800" alt="Terminal animation: /brewtools:text-optimize -s README.md, docs/guide.md prints a PLAN, snapshots both files, runs one optimizer agent per file, then shows before and after metrics and a summary card."><br><sub>Illustrative animation: prompt → snapshot, one optimizer agent per file → measured before/after report → summary card.</sub></p>

Compress prompts and docs for LLM token efficiency in 4 modes, from light cleanup to deep section-level deletion. Files are edited in place after a snapshot, and every result is checked against a per-mode loss budget.

## Install

```bash
claude plugin install brewtools@claude-brewcode
```

Model-invocable: type `/brewtools:text-optimize ...` or ask Claude mid-task ("compress this prompt"). Claude-started runs must name target files; `--allow-dirty` authorizes uncommitted ones.

## Usage

```bash
/brewtools:text-optimize CLAUDE.md
/brewtools:text-optimize -s README.md,docs/guide.md
```

| Mode | Flag | Best For | What Changes |
|------|------|----------|--------------|
| **Light** | `-l` | Critical files, production prompts | Filler removal, tone fixes, reference checks — structure untouched |
| **Medium** | _(default)_ | General docs, agents, skills | Tables, bullets, merged sections, full rule set |
| **Standard** | `-s` | README, docs, user-facing content | 30-50% compression preserving human readability. Filler removal, paragraph→bullets, prose→tables. 1 verification round |
| **Deep** | `-d` (`-x`, `--max` are aliases) | CLAUDE.md, system prompts, agent/skill defs | About 1.5-2x for LLM-read files by deletion: low-value sections, duplicates, known facts; never encodes text, keeps full sentences. Lossy pass (line fusion, word drop, paraphrase, known-fact elision) gated at >=95% semantic match plus a 100% sub-gate and behavior probe. Up to 2 repair rounds |

Max mode is retired: `-x` and `--max` run deep.

No flag auto-detects: `CLAUDE.md`, rules, agents, skills -> deep; `README.md`, `docs/**` -> standard; unknown or mixed -> asks one question; unanswered or headless -> medium.

## Documentation

Full docs: [text-optimize](https://doc-claude.brewcode.app/brewtools/skills/text-optimize/)
