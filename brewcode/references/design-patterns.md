# Skill structure: splitting, paths, executable Bash

> verified_on: 2.1.355

## Splitting

The body of a used skill stays in the context, a reference costs only the run that reads it.

- Two or more modes with more than 50 lines each: every mode gets its own `references/<mode>.md`. `SKILL.md` keeps the choice of the mode, the steps all modes share and one line per mode: Read `${CLAUDE_SKILL_DIR}/references/<mode>.md`; not found -> stop with `Missing reference for <mode>`. `allowed-tools` lists `Read`.
- Read only the file of the chosen mode. What every run needs stays in `SKILL.md`.
- A reference has at most 12 KB. Count KB, not lines: Read returns up to 25,000 tokens a call however many lines that is, and fails on a file over 256 KB (seen on 2.1.354).
- A step that must give the same result every time becomes a script in `scripts/`; files the skill copies go to `assets/`.
- Unrelated jobs become separate skills. Secrets come from the environment or an MCP server, never from a file of the skill.

## Resource paths

| Use | Form | Why |
|---|---|---|
| The skill runs or reads its own file | `${CLAUDE_SKILL_DIR}/scripts/x.sh` | the working directory moves with `cd`, this path does not |
| A file elsewhere in the plugin | `${CLAUDE_PLUGIN_ROOT}/<path>`, plugin skills only | `CLAUDE_SKILL_DIR` is the skill's folder, not the plugin root |
| Prose names a file for the reader | relative link `[api-spec.md](references/api-spec.md)` | nothing is executed |

Both tokens are absolute paths by the time Claude reads the body, so a prompt for a subagent can carry them. An agent's own file has no `CLAUDE_SKILL_DIR`. Never write an absolute path by hand: it breaks on every other machine.

Output goes to `.claude/<folder>/` of the project. That is a protected path, which no allow rule or `allowed-tools` pre-approves: `hooks-env.md` Protected paths.

## Executable Bash

A block that Claude must run looks like this; without the label it reads as an example:

~~~md
**EXECUTE** using Bash tool:

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/check.sh" "src/main" && echo "✅"
```

> **STOP without ✅**: report the exit code, fix before continuing.
~~~

With `allowed-tools: Bash(bash "${CLAUDE_SKILL_DIR}/scripts/check.sh" *)` this runs without a question, and a failing script gives a failed call with its own exit code. A `|| echo "❌"` behind it would turn the failure into a success. A scoped rule refuses many other shapes, the array and `rc=$?` forms below among them: `execution-model.md` Tool pre-approval.

Fences run in the Bash tool's login shell: `$SHELL` when it is bash or zsh (zsh is the macOS default), any other `$SHELL` -> zsh or bash; `CLAUDE_CODE_SHELL` overrides. Write every fence for both. `bash -n` and `zsh -n` find none of the zsh traps below, ShellCheck only the unquoted `$A` (SC2086).

| Rule | Bad | Good |
|---|---|---|
| Paths | a bare relative `scripts/y.sh` | the forms in Resource paths |
| Substituted text | a bare `$1`, a spliced `$ARGUMENTS` or an unbraced path token: Claude Code rewrites the fence as text before the shell sees it | the spellings in `execution-model.md` String substitutions |
| Multi-word args | `A="all --json"` then `cmd $A` or `for x in $A`, with or without `# shellcheck disable=SC2086`: zsh never splits `$A`, so `cmd` gets one argument and the loop runs once | array `A=(all --json)`, then `cmd "${A[@]}"` or `for x in "${A[@]}"`; never disable SC2086. An array that may be empty: `${A[@]+"${A[@]}"}`, because `"${A[@]}"` under `set -u` dies in bash 3.2 (macOS `/bin/bash`). Unquoted `$(cmd)` splits in both |
| String test | `[ "$a" == b ]`: zsh aborts with `= not found` | `[ "$a" = b ]`; `[[ $a == b ]]` works in both |
| Globs | an unquoted pattern meant for the command (`--include=*.py`) or one that may match nothing (`ls d/*.log`): zsh prints `no matches found` and does not run the command; in a `for` list the whole fence stops | quote it (`--include='*.py'`); for a list that may be empty `find d -name '*.log'` |
| Array index | `${A[0]}`: zsh arrays start at 1, the result is empty | `"${A[@]}"`; first element `${A[@]:0:1}` |
| Bash-only vars | `$PIPESTATUS`, `$BASH_REMATCH`, `$BASH_SOURCE`: empty in zsh | exit code without a pipe: `cmd > out.log 2>&1; rc=$?`; or move the logic into a `bash` script |
| Empty number | `[ "$N" -eq 0 ]` with empty `N`: true in zsh, an error in bash | `[ "${N:-1}" -eq 0 ]`, or check the exit code of the command that sets `N` |
| Variable names | assigning `status`, `options`, `commands` (zsh aborts), `path` (tied to `PATH`: later commands are not found), `argv` (rewrites `$1`) | a neutral name such as `st` or `dir` |

`validate-skill.sh` check 24 fails SC2086 disables, an unquoted `==` outside `[[ ]]` and `(( ))`, the three Bash-only variables and `${A[0]}`, in `SKILL.md` and `references/`; a fence that starts with `#!` is exempt. Globs, Empty number and Variable names have no check: read for them.

In the Brewcode repo `bash .claude/scripts/check-skill-fences.sh` must also exit 0; `--exec` runs the fences in a sandbox (macOS). A line whose command splits a string on purpose ends with `# zsh-split-ok: <reason>`, which waives only the split and `for` rules on that line.
