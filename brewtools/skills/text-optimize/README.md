# Text Optimizer

<p align="center"><img src="../../../assets/demos/text-optimize.gif" width="800" alt="Terminal animation: /brewtools:text-optimize -s README.md, docs/guide.md prints a PLAN, snapshots both files, runs one optimizer agent per file, then shows before and after metrics and a summary card."><br><sub>Illustrative animation: prompt → snapshot, one optimizer agent per file → measured before/after report → summary card.</sub></p>

Compress prompts and docs for LLM token efficiency in 3 modes: medium for sensitive text, standard by default, deep for files only strong models read. Files are replaced only after a snapshot and a passing gate, and every result is checked against a per-mode loss budget.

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
| Mode | Flag | Best For | What Changes |
|---|---|---|---|
| **Medium** | `-m` (`-l` is an alias) | Sensitive text: legal, safety, production prompts | Filler removal, reference checks, then tables, bullets and merged sections with zero fact loss |
| **Standard** | _(default)_, `-s` | README, docs, anything humans read | 30-50% compression that stays readable: filler removal, paragraphs to bullets, prose to tables. 1 verification round |
| **Deep** | `-d` (`-x`, `--max` are aliases) | CLAUDE.md, rules, system prompts, agent/skill defs read by strong models | Readability does not count: removes default-behavior lines, extra examples, stale dates and cross-file duplicates, factors shared conditions, writes key: value and telegraph lines. Safety and ask-first rules keep one line each and their exact modal. Gated at >=95% semantic match plus a 100% sub-gate and behavior probe. Up to 2 repair rounds. `--to-en` opts in to RU->EN translation for that run |

Light and max are retired: `-l` runs medium, `-x` and `--max` run deep.

No flag: compression requests on `CLAUDE.md`, rules, agents or skills auto-detect deep; `README.md` and `docs/**` get standard; unknown or mixed -> one question; unanswered or headless -> standard.

## Documentation

Full docs: [text-optimize](https://doc-claude.brewcode.app/brewtools/skills/text-optimize/)
