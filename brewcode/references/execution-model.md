# Skill execution: context, pre-approval, substitutions

> verified_on: 2.1.355

Tags: (probe) = seen live, not in the docs; (changelog) = release note only; no tag = official docs.

## Context modes

**Inline** (no `context`) runs in the main conversation with its full history. Use it for guidelines and for every flow that needs the history, asks the user or spawns subagents. A long flow keeps its state in a file.

**Fork** (`context: fork`) starts a regular subagent with the body as its prompt: for a bounded task that stands alone, such as research over many files. It sees nothing of the conversation, so the body must be a complete task: guidelines alone return nothing useful. It is not a conversation fork (`/subtask`), and it cannot use `AskUserQuestion`. Agent type and the two failure notes: `agent` row in `frontmatter-fields.md`.

A fork runs in the background by default. Set `background: false` when it
- writes files: `/rewind` does not undo the edits of a background fork, only Git does;
- needs a tool outside the background pool (`agent-scope-and-tools.md`): there the tool is absent without an error.

Do not build on "it returns at once": Claude Code waits anyway in `-p`, the SDK and the VS Code panel, with `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`, while an earlier run of the same skill is active, in a session-scoped scheduled task and inside a dynamic workflow.

A skill that spawns subagents itself: `agent-context-and-execution.md` Execution modes, `agent-scope-and-tools.md` for tools and models.

## Tool pre-approval

`allowed-tools` approves the listed calls for the turn that invokes the skill, in its subagents too, background ones included. The next user message or the first task notification that starts a new turn, of an agent or a background command, ends the grant, also for agents still at work, and the skill's `model` (2.1.354, probe), while the instructions stay. A notification that arrives while the turn goes on leaves the grant: a flow that waited for the report files of its agents with foreground Bash calls had 0 questions in 5 of 5 terminal runs, the same flow that ended its turn had 10 (2.1.358, probe). Pattern: a foreground call such as `sleep 90; date; echo 'still out: <agents>'`, repeated until all have reported. A report that arrives ends the wait at once: the call moves to the background and the report is there (`e2e` 16 questions before, 0 after; `convention-setup` 5 and 0). A flow that ends its turn gives every `Agent` call the model it needs and `run_in_background: false`, which keeps the turn open in `-p` and the SDK, and runs no command in the background there. In a terminal its later commands may ask: keep them few and plain, and name the narrow rule that ends the question. The dialog offers a lasting yes for the exact command or for a prefix (`node *` and `python3 *` cover every script), and none for a command the checker cannot parse (probe). It restricts nothing: every other tool stays callable under the normal permissions, and deny and ask rules win. It applies even in `-p` in a folder nobody trusted. In auto mode the classifier can still refuse a listed command.

- These need a grant: `Bash` and `Monitor` except read-only commands, `Write`, `Edit`, `NotebookEdit`, `WebFetch`, `WebSearch`, `Workflow`, every MCP tool, `Skill` only for the skills named below, and `Read` outside the working directory (probe). `Agent` and `AskUserQuestion` never prompt. `Edit(/docs/**)` covers `Write` too.
- Every skill that reads files of its own lists `Read`. Its folder lies outside the working directory for a plugin or personal skill, and for a project skill in a session started in a subfolder: without the entry `Read` and `cat` of its references are refused in `-p`. A bare `Read` lets only the `Read` tool through, `'Read(/${CLAUDE_SKILL_DIR}/**)'` also `cat`, `head` and `grep` (probe).
- A bare `Bash`, `Write` or `Edit` approves every call of the turn, destructive ones included, but no `Write` or `Edit` below `.claude/` (Protected paths in `hooks-env.md`). A script run through `Bash` may write there (probe).
- To remove a tool use `disallowed-tools`; a skill that must never stop for input lists `AskUserQuestion` there. For a whole session or for all skills use permission rules in the settings.
- The rule must match the command as it is typed, quotes included (probe): `Bash("${CLAUDE_SKILL_DIR}/scripts/run.sh" *)` approves only the quoted spelling, `Bash(bash ${CLAUDE_SKILL_DIR}/scripts/run.sh *)` only the unquoted one. Use one spelling in the rule and in the body.
- In `[...]` put single quotes around an entry with `${...}`: one unquoted entry loses the whole list (probe). A `- ` list or a comma string needs none.
- Tell Claude to run one plain command under 10,000 characters with single-quoted values. In a chain or a pipe each part needs its own approval, which read-only parts such as `echo` have. Shapes around a call that a scoped rule matches (probe):
  - They pass: `&& echo "text"`, `|| true`, `2>&1`, `| tail -20`, `> /dev/null`, `timeout 60 <call>`, `if <call>; then echo a; else echo b; fi`, and a heredoc as its stdin.
  - They are refused in `-p` and asked in a terminal: `{ ...; }`, `$(...)`, `$?`, any other variable or array, `X=1 <call>`, text behind the opening heredoc word, a longer command, and outside `acceptEdits` a redirect into a file. Put such logic into the script.
- `Bash(rm *)` and `Bash(sed *)` do not cover the command behind `xargs` (2.1.347, probe; the refusal says `but not through xargs`): loop, or pass the list to one call.
- When Claude runs a skill that declares `allowed-tools`, `disallowed-tools` or `hooks`, that `Skill` call itself asks, and is refused in `-p`, unless `Skill(<name>)` is in `permissions.allow` of the user or of a trusted project. In auto mode the classifier decides instead (probe). Scheduled tasks and `/loop` ask too (2.1.325, changelog).
- Managed `allowManagedPermissionRulesOnly` switches the field off for project and personal skills; `/status` lists them.

## `!` injection

`` !`command` `` runs before Claude sees the body, and its output takes its place. It counts only at the start of a line or after whitespace (`` KEY=!`cmd` `` stays literal). Several lines: a fence opened with ` ```! `. The output is not scanned again.

- **Failure.** Any non-zero exit aborts the whole skill with `Shell command failed for pattern "..."`; `claude -p` exits 1 (2.1.346, probe; before: 0, match that text). Exit 1 of a search or comparison command is normal. Append `|| true` where another failure is expected.
- **Permission.** It never prompts: outside auto mode a command that is neither read-only nor allowed aborts the skill with `Shell command permission check failed for pattern "..."`. List the exact command in `allowed-tools`. In auto mode Claude runs it afterwards itself, except in a fork that sets `agent`.
- **Piped arguments.** Arguments piped into `claude -p` beyond one plain word: the line is not run, the body gets `[shell command not run: it reads arguments that were piped in, ...]` (2.1.348, probe). Pass them in the prompt string.
- **Switched off.** `disableSkillShellExecution: true` leaves `[shell command execution disabled by policy]`. `true` in user settings beats a project's `settings.json` (2.1.353, probe), not its `settings.local.json`.
- **Control characters.** One in any `!` line stops all of them: `No shell command in <name> was run`.
- **Environment.** The working directory is that of the session shell: build paths from the tokens below. stderr is part of the output, the timeout is 2 minutes, long output arrives as a file path and a preview.
- **Hooks.** `PreToolUse` does not see these commands, `PreSkillShellCommand` does (`hooks-events.md`).

## String substitutions

Claude Code replaces these tokens as text in the whole `SKILL.md` when it loads: prose, inline code, fences; the path tokens also in the Bash rules of `allowed-tools`. As shell variables they are unset in the Bash tool, except `$CLAUDE_EFFORT` (probe), and files opened later (`references/*.md`) are not rewritten.

| Token | Becomes |
|---|---|
| `$ARGUMENTS` | the prompt as typed. If no placeholder receives an argument, it is appended as `ARGUMENTS: <value>` |
| `$ARGUMENTS[N]`, `$0`-`$9` | argument by 0-based index, shell-style quoting, unfilled stays literal. `$N` is one digit (2.1.347, probe): `$10` and `$20` stay literal, the 11th argument is `$ARGUMENTS[10]` |
| `$name` | argument declared in `arguments`; unfilled = empty |
| `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PROJECT_DIR}` | folder of this `SKILL.md`; folder the session started in |
| `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PLUGIN_DATA}` | plugin skills only, literal elsewhere: install folder; data folder that survives updates |
| `${user_config.KEY}` | plugin skills only: a `userConfig` value, unset = its default; a sensitive one becomes a placeholder |
| `${CLAUDE_SESSION_ID}`, `${CLAUDE_EFFORT}` | session ID; `low` to `max` |

A `${CLAUDE_*}` token inside the user's prompt is expanded as well: treat the prompt as untrusted text.

| Written | Result | Write instead |
|---|---|---|
| `$1` in a fence or a price | replaced once enough words are passed, also after lower case or three capitals (`xy$1`, `ABC$1`); one or two capitals protect it (`US$1`, 2.1.347, probe) | awk `$(1)`, shell `${1}`, prose `\$5`. `$NF`, `$@`, `$#` are safe |
| `"$ARGUMENTS"` in a fence | the raw prompt becomes shell source: its quotes, `$(...)` and `;` run | the heredoc in `prompt-contract.md` |
| `$CLAUDE_SKILL_DIR`, `${CLAUDE_SKILL_DIR:-x}` | not replaced and unset in Bash: an empty path | the exact braces |
| a braced token in prose | replaced by the path, a backslash does not help | the name without dollar and braces: `CLAUDE_SKILL_DIR` |

`@path` in the body attaches that file; the word `ultrathink` asks for deeper reasoning.

## Skill tool

`Skill(skill: "<plugin>:<name>", args: "...")` needs no `allowed-tools` entry to be callable. It reaches `/init` and `/security-review`, not `/compact`. Permission rules: `Skill` = all, `Skill(name)` = exact, `Skill(name *)` = prefix. An allow rule matches only the skill's own name and the name used in the call. A deny rule also covers the bundled skill behind an alias and nested `apps/web:<name>`; `Skill(skill:<name>)` covers every name of the skill.

Sources: [skills](https://code.claude.com/docs/en/skills), [permissions](https://code.claude.com/docs/en/permissions).
