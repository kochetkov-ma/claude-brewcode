# Convention Setup

Extracts architecture, coding and testing conventions from your repository and installs
reversible loading guidance, before you create project agents.

## Install

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewcode@claude-brewcode
```

Then `/reload-plugins`. Run after semantic search and before `/brewcode:teams-setup`.

```text
/brewcode:convention-setup install
```

A bare invocation defaults to `install`; use `status` for a read-only check.

## Usage

Prefix each mode with `/brewcode:convention-setup`.

| Mode | Behavior |
|------|----------|
| `status` | Report installation state without writing |
| `install` (default) | Extract conventions, validate documents, create or refresh loading guidance |
| `upgrade` | Stamp-only refresh in seconds when templates are unchanged; else re-analyze changed layers and edit docs in place; preserve local wording and disabled state |
| `enable` | Restore the parked loading rule with its body unchanged |
| `disable` | Park only the loader as `.claude/rules/convention.md.disabled` |
| `uninstall` | Remove the owned loader; keep convention documents |
| `purge` | Remove the owned loader and the three owned generated documents |

Extraction modes: `full` (= `install`), `conventions` (documents only, no extra rules), `rules`
(from existing documents), `paths src/a,src/b` (scoped evidence). Flags: `--optimize` (text-optimize
the three docs), `--reextract` (`upgrade` re-analyzes changed layers). `argument-hint`:
`[prompt] [status|install|upgrade|enable|disable|uninstall|purge|full|conventions|rules|paths <p1,p2>] [--optimize] [--reextract]`.

## Pipeline

| Phase | Agents | Runs |
|-------|--------|------|
| P0 `setup` + `layers` (one scan, per-agent file lists) | 0 | seconds |
| P2 layer analysis | only agents whose layers hold files, one message | parallel |
| P4 three writers (sonnet), each picks its etalons | 3 | parallel |
| P5 text-optimize | only with `--optimize` | opt-in |
| P7 rules: one organizer worker per rule-file pair (haiku) | 1-2 | parallel |
| P8 validate + loader | 0 | seconds |

`upgrade` runs `restamp` first: stamps only, in seconds, unless the emitted templates changed.

## Installed artifacts

| Path | Purpose |
|------|---------|
| `.claude/convention/reference-patterns.md` | Reference implementations, patterns, anti-patterns |
| `.claude/convention/testing-conventions.md` | Test structure, data, assertions |
| `.claude/convention/project-architecture.md` | Architecture, dependencies, layout |
| `.claude/rules/convention.md` | Loader: read the relevant document before implementation or review |

Disable, uninstall and purge never touch accepted project rules, CLAUDE.md or unrelated files.

## Related

- [Full documentation](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/)
- [Setup Status](../setup-status/README.md)
- [Skill source](SKILL.md)
