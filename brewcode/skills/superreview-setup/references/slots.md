# Slots of the emitted review

`generate.sh` reads the slots on stdin: a line `@@ NAME`, then the value, up to the next `@@ NAME`. The value is literal text, so nothing needs escaping.

```
@@ PROJECT_NAME
shop-api
@@ FILE_GROUP_MAP
| Group | Paths | Agent |
|---|---|---|
| api | `src/api/**` | `api-developer` |
```

Every value comes from the scan and from files you read. Name only agents, rule files, paths and commands that exist. What the project does not have is the word `none`; an empty value is refused. Each line below is complete on its own.

## One-line values

- `PROJECT_NAME`: the repository or product name, without `"` and `\`, which are refused. Example: `shop-api`.
- `ARBITER_AGENT`: the project agent for architecture or review; it settles borders between groups and validates findings. No such agent: `general-purpose`.
- `SCOPE_AGENT`: the agent that reads the task board or tracker, such as `task-tracker`. No such agent: `Explore`.
- `TRACKER_LABEL`: where requests are recorded, tier 1 of the intent check. Example: `.claude/features board and GitHub issues (read-only)`. No tracker: `none, requests arrive in chat`.
- `SPEC_LOCATION`: folders with specs, design documents or decision records, tier 2. Example: `.claude/specs/**`, `docs/adr/*.md`, `none`. For the task board: `.claude/features/tasks/*/spec*.md, .claude/features/tasks/*/design.md`; while it still has status folders such as `todo/`: `.claude/features/specs/**`.
- `PLAN_LOCATION`: plans, task board or task graph, tier 3. Example: `.claude/features/**`, `TASKS.md`, `none`.
- `POLICY_LOCATION`: project policy, tier 4: root and nested `CLAUDE.md`, rules, conventions. Example: `CLAUDE.md, .claude/rules/**, .claude/convention/**`.
- `TEAM_NOTE`: one clause, without a final period, on why a small blast radius matters here, from `git shortlog -sn --since=3.months` and the owners on the board. Example: `four people change this repository in parallel`; for a single developer: `other services consume the surfaces below`.
- `PATHSPEC`: git pathspecs of everything worth a review: sources, dependency manifests, Docker and CI files. Each in single quotes, separated by spaces. Git anchors a pathspec at the root, so a nested pattern starts with `*`. Example: `'*.py' '*requirements*.txt' '*pyproject.toml' '*Dockerfile*' '.github/workflows/*.yml'`. Markdown, `.claude/**` and `.mcp.json` are always reviewed as texts: name Markdown here only if a review of the whole project must take every document. An exclusion such as `':(exclude)vendor/**'` holds for them too.
- `BOARD_DIRS`: folders that hold one file per task, at any depth, each in single quotes, separated by spaces. Name the root of a board, never the folders in it. Example: `'.claude/features'`; there the script skips the files that are no tasks. No board: `none`.
- `TASK_ID_RE`: extended regular expression of a task id as it stands in commit subjects and task file names, without quotes. Example: `T-[0-9]+`, `[A-Z]+-[0-9]+`. No ids: `none`.

## Blocks

A table value starts with its header and separator row.

- `FILE_GROUP_MAP`: table `| Group | Paths | Agent |`, one row per source group, at most one agent per row, always under the header `Agent`. The agent is the one whose description claims these paths. A group without such an agent: `DEGRADED -> Explore`. Tests go to the test agent, build and CI files to the agent that owns them. Agents that only inspect live external systems never own a group, and `intent-guard` never does. Paths that no row claims need a last row. Instruction files and documents need a row only if an agent claims them.
- `RULE_POINTER_TABLE`: table `| File | What it decides |`, one row per real rule and convention file. Take the draft of `scan`; correct a gist that does not say what the file decides. Point to a rule, never repeat its text.
- `FOCUS_TABLE`: table `| Rank | Focus |`, the only order of importance in the emitted review. Default: 1 correctness, 2 architecture and borders, 3 reuse, 4 pinned versions, 5 business requirements. The user's wishes change the order; add a line `Emphasis: <wish>` below the table when there is one.
- `SHARED_SURFACES_TABLE`: table `| Surface | Paths | Who depends on it |`: public API and contracts, migrations, schema and registry files, CI workflows, dependency manifests, design tokens, as far as they exist here. Not the instruction files under `.claude/`, not the task board.
- `GATES`: shell lines `gate <name> <folder> <needs> <command...>`, one per real build, lint, type or test command; CI decides when several look right. `<folder>` is where the command runs, `<needs>` a file or folder in it, or a program, without which the gate reports `not run`; `-` for nothing. Take them from the candidates of `scan`. No pipes and no `cd`; quote arguments for the shell. Example: `gate lint frontend node_modules npm run lint`. No command at all: `# none`.
- `PROJECT_INVARIANTS_TABLE`: table `| Invariant | This project | Drift signal |` with five rows: planned scale (users, load, data volume, or "personal tool"), testing policy, dependency policy, file layout policy, architecture stance. Every value is a fact with its source file; unknown is `not stated in this project`, never a guess. The signal is `intent#scale`, `intent#tests`, `intent#deps`, `intent#files` or `intent#arch` with what it looks like here.
- `DRIFT_EXAMPLES_TABLE`: table `| Rule | Looks like here |` with 3-6 rows, each one `intent#<class>` in this repository's own names and paths, from its history and from what its rules forbid. Classes: scope, scale, indirection, files, tests, deps, arch, policy, skip, artifacts, naming, conflict. Example: `intent#deps`, a second HTTP client next to the one in `src/http.ts`.
- `EVIDENCE_COMMANDS_BASH`: one fenced `bash` block with cheap read-only commands, one per line, that run as written in bash and zsh, so every pattern is quoted: diff size, commit subjects, uncommitted files, added files, the diff of this project's own dependency manifest, the number of test files. No build, no test run, no path this repository does not have.
