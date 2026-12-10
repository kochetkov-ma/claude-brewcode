# SK Design Patterns and Structure

## Anatomy

```
skill-name/
├── SKILL.md         # REQ: frontmatter + instructions
├── references/      # OPT: detailed docs (load on demand)
├── examples/        # OPT: working code examples
├── scripts/         # OPT: executable utilities
├── assets/          # OPT: templates, images
└── agents/          # OPT: SA prompts (convention, NOT auto-discovered)
```

> A root-level `SKILL.md` with no `skills/` subdir also surfaces as a valid PLG SK (v2.1.142+); set its
> `name`, else a marketplace install names it after its cache dir (`frontmatter-fields.md` Discovery).

## Pattern catalog

| Pattern | When | Effect |
|---|---|---|
| **Progressive Disclosure** | Always | 3 levels: L1 listing metadata (~100 tokens when offered; DMI SKs excluded), L2 SKILL.md (<500 lines, on invocation), L3 refs/scripts/agents (on demand, bounded by context) |
| **REF Splitting** | Multi-mode: 2+ modes, >50 lines/mode, >300 lines total | Detect mode -> Read `references/{mode}.md`. Guard: "not found -> ERROR + STOP" |
| **Agents-as-REFs** | SK-coordinator + multi-step workflow + 2+ roles needing context isolation | Prompt `.md` in SK `agents/`; coordinator passes path, SA reads body. Coordinator pays path/brief tokens, not the prompt body. `agents/` is convention, NOT native |
| **Dynamic CTX** | Need live data before launch (git diff, PR info, env) | `` !`command` `` executes BEFORE content reaches Claude |
| **Skill fork** | Standalone task, no conversation history; 1-4 phases is a BC heuristic | `context: fork` -> regular isolated SA, background by DEF since v2.1.218 (`execution-model.md` Context modes); !=a conversation fork. 5+ phases suggests durable state, !=a platform memory-loss threshold |
| **Executable Bash** | Bash blocks must execute | Template under Executable Bash below. Without the `**EXECUTE**` keyword, bash is examples only |
| **SK Chaining** | SK invokes another SK | `Skill(skill="name", args="...")`; no `allowed-tools` needed for availability. Runtime SA skills supported upstream; DMI SKs cannot be model-invoked on their own initiative (a user-typed mid-message `/name` permits it). BC chains distributed SKs from main |
| **Background Knowledge** | Claude needs context, user needs no slash cmd | `user-invocable: false`. Description stays in context |
| **Pushy Description** | LLM-invocable skills | Action verb + `Use when <situation>.` + `Triggers: phrase1, phrase2` (`activation-and-troubleshooting.md` Description optimization). Best odds of auto-load; no published rate |
| **Preloaded Skills** | SA must follow conventions/patterns | `skills: [name]` in agent frontmatter: full SK injected at startup, first 32 names. Only `disable-model-invocation: false` SKs — a DMI SK (every distributed brewcode SK but the exceptions in `frontmatter-fields.md` Invocation Control) can't be preloaded (docs; a missing/disabled entry is skipped with a debug warning) |

## Agents-as-REFs detail

Pattern from the official Anthropic skill-creator plugin.

| Native agents `.claude/agents/` | "Agents" in SK `agents/` |
|---|---|
| Auto-discovered, visible in `/agents` | Reached via Read by path only |
| Definition controls model/tools/memory; a PLG AG's own FM `hooks`/`mcpServers`/`permissionMode`/`initialPrompt` are ignored (docs verified 2.1.340; plugin `hooks/hooks.json` hooks still apply) | Prompt file alone sets no runtime config; caller selects the spawned AG's definition |
| YAML frontmatter + Markdown | Plain Markdown (prompt) |
| Public API | SK implementation detail |

## REF splitting strategy

| Location | Content |
|---|---|
| SKILL.md | Overview, instructions, examples, resource refs |
| references/ | Patterns, API docs, policies |
| scripts/ | Python, JS, Bash (pre-installed packages only) |
| assets/ | Templates, images (not loaded into context) |

When to split — ALL of these true: 2+ modes with different knowledge; >50 lines per mode; >300
lines of reference content combined; <30% of that content is shared across modes.

Loading patterns: conditional/lazy for multi-mode (detect mode -> Read `references/{mode}.md`,
e.g. `superreview-setup`); unconditional single Read for one reference <200 lines (e.g.
`brewtools:text-optimize` always reads `references/rules-review.md`).

3-step pattern: DETECT mode from `$ARGUMENTS`/project analysis -> READ the matching
`${CLAUDE_SKILL_DIR}/references/{mode}.md` -> VALIDATE: not found -> ERROR "Missing REF for
{mode}", STOP.

Anti-patterns: loading ALL refs regardless of mode; mode-specific content >50 lines inlined in
SKILL.md; Read with no not-found guard; generic ref names like `ref1.md` (name by mode:
`references/jvm.md`).

## Resource path resolution — one rule, three cases

| Case | Form | Why |
|---|---|---|
| Prose pointer to a bundled doc ("see X for details") | Markdown link, relative: `[reference.md](reference.md)` | Upstream's own shape |
| Anything EXECUTED or Read at runtime — scripts, templates, refs the SK opens | `${CLAUDE_SKILL_DIR}` (CSD) | CWD is the session shell's and moves with `cd`; CSD resolves identically every time and is substituted in `allowed-tools` Bash rules too |
| Resource in the plugin but OUTSIDE this SK's dir, or a path handed to an agent | `${CLAUDE_PLUGIN_ROOT}` (BPR) — plugin SKs only, stays literal in a project/personal SK | CSD is the SK subdir, not the plugin root; an agent gets no CSD at all |

Never a hardcoded absolute path — it breaks on every other install.

```yaml
# Executed -> CSD; "$ARGS" = quoted-heredoc copy of the prompt (execution-model.md)
bash "${CLAUDE_SKILL_DIR}/scripts/validate.sh" "$ARGS"
# Read at runtime -> CSD
Read `${CLAUDE_SKILL_DIR}/references/api-spec.md` before generating the client.
# Prose pointer -> markdown link
For complete API details, see [references/api-spec.md](references/api-spec.md).
```

Path handed to an agent (no CSD there): `Agent(subagent_type="general-purpose", prompt="Read
${CLAUDE_PLUGIN_ROOT}/skills/my-skill/references/rules.md then...")`.

## Executable Bash

Template: `**EXECUTE** using Bash tool:` label, a fenced bash block ending
`&& echo "✅" || echo "❌ FAILED"`, then `> **STOP if ❌** — fix before continuing.`

Fences run in the Bash tool's login shell: `$SHELL` when it is bash or zsh (zsh is the macOS default),
any other `$SHELL` -> zsh or bash; `CLAUDE_CODE_SHELL` overrides. Write every fence for both bash and
zsh: `bash -n` and `zsh -n` miss each zsh row below, ShellCheck flags only the unquoted `$A` (SC2086)
(zsh 5.9, bash 3.2).

| Rule | Bad | Good |
|---|---|---|
| Paths | `${CLAUDE_PLUGIN_ROOT}/skills/x/scripts/y.sh`, or a bare relative `scripts/y.sh` | `${CLAUDE_SKILL_DIR}/scripts/y.sh` — it's executed, so CSD |
| Substituted text | A bare `$1`, a spliced `$ARGUMENTS` or an unbraced path token in the fence — CC rewrites the fence as text before the shell sees it | The safe spellings in `execution-model.md` String substitutions |
| Multi-word args | `A="all --json"` then `cmd $A` or `for x in $A`, with or without `# shellcheck disable=SC2086` — zsh never word-splits `$A`: `cmd` gets ONE arg, the loop runs once | Array `A=(all --json)`, then `cmd "${A[@]}"` / `for x in "${A[@]}"`; never disable SC2086. Keep fence arrays non-empty literals, else `${A[@]+"${A[@]}"}`: empty `"${A[@]}"` under `set -u` dies in bash 3.2 (macOS `/bin/bash`). Unquoted `$(cmd)` splits in both |
| String test | `[ "$a" == b ]` — zsh aborts `= not found` | `[ "$a" = b ]` (`[[ $a == b ]]` works in both) |
| Globs | Unquoted pattern meant for the callee (`--include=*.py`) or one that may match nothing (`ls d/*.log`) — zsh `no matches found`: the command never runs, in a `for` list the fence stops | Quote callee patterns (`--include='*.py'`); maybe-empty file list -> `find d -name '*.log'` |
| Array index | `${A[0]}` — zsh arrays start at 1: empty | `"${A[@]}"`; first element `${A[@]:0:1}` |
| Bash-only vars | `$PIPESTATUS`, `$BASH_REMATCH`, `$BASH_SOURCE` — unset in zsh: empty | Unpiped rc: `cmd > out.log 2>&1; rc=$?`; else move the logic into a `bash` script |
| Empty number | `[ "$N" -eq 0 ]` with `N` empty — zsh: true (bash: error) | Default it `[ "${N:-1}" -eq 0 ]`, or check the producing command's rc |
| Variable names | Assigning `status` (zsh read-only: aborts), `path` (tied to `PATH`: every later command not found), `options`, `commands` | A neutral name (`st`, `dir`); other zsh specials such as `argv` (rewrites `$1`) are unsafe too |

Brewcode repo gate: `bash .claude/scripts/check-skill-fences.sh` (bash -n, zsh -n and a zsh static pass on every
shell fence in skills, references, agents, openclaw skills; `--exec` also runs fences under sandboxed zsh, macOS only).
Static pass covers Multi-word args (incl. for-in), String test, Array index, Bash-only vars; fences tagged `zsh` skip
the split and for-in rules; Globs, Empty number, Variable names stay manual. A line whose callee re-splits a string on
purpose ends `# zsh-split-ok: <reason>` (waives only the split-var and for-in hits on that line). `validate-skill.sh`
check 24 (SKILL.md + references) fails SC2086 disables, any unquoted `==` word outside `[[ ]]`/`(( ))`,
`$PIPESTATUS`/`$BASH_REMATCH`/`$BASH_SOURCE`, `${A[0]}`; fences starting with `#!` exempt.

## Location priority

| Scope | Path | Git |
|---|---|---|
| Enterprise | Managed settings | N/A |
| Personal | `~/.claude/skills/` | No |
| Project | `.claude/skills/` | Yes |
| Plugin | `<plugin>/skills/` | Yes |

Priority: Enterprise > Personal > Project. Plugin skills invoke as `/plugin-name:skill-name`. Hide
bundled skills via `disableBundledSkills` setting or `CLAUDE_CODE_DISABLE_BUNDLED_SKILLS` env
(v2.1.169+).

> **BC output policy:** SK outputs -> project `.claude/<subdir>/`. A Write/Edit into any `.claude/` dir
> (incl. `.claude/skills|commands|agents`) is a protected-path write: prompts in default/acceptEdits,
> classifier in auto, denied in dontAsk and `-p`, allowed in bypassPermissions; `allow` rules never
> pre-approve. Exempt: `.claude/worktrees/`, session plan files, auto-memory `*.md`, `.claude/agent-memory/`
> markdown (permission-modes#protected-paths; `agent-scope-and-tools.md` Write targets; probe 2.1.309).

## Unit test skeleton (Step 8)

For each script in `scripts/`, generate `tests/test-{script-name}.sh` from this skeleton
(replace `SKILL_DIR` with the actual skill dir path), plus script-specific assertions.

```bash
#!/bin/bash
pass=0; fail=0
check() {
  local name="$1"; shift
  if "$@" >/dev/null 2>&1; then
    echo "PASS: $name"; pass=$((pass+1))
  else
    echo "FAIL: $name"; fail=$((fail+1))
  fi
}
check "script exists" test -f "${SKILL_DIR}/scripts/foo.sh"
check "script executable" test -x "${SKILL_DIR}/scripts/foo.sh"
check "runs --help" "${SKILL_DIR}/scripts/foo.sh" --help
echo "pass=$pass fail=$fail"; [ "$fail" -eq 0 ]
```

Run all tests, fix failures, max 2 cycles:

```bash
find "${SKILL_DIR}/tests" -maxdepth 1 -name 'test-*.sh' | sort | while IFS= read -r t; do
  bash "$t" < /dev/null && echo "OK $(basename "$t")" || echo "FAIL $(basename "$t")"
done
```

STOP after 2 fix cycles -- document failures, proceed to the next step.

## Common creation mistakes

| Mistake | Fix |
|---|---|
| Hardcoded secrets/tokens in scripts or body | Use MCP / environment injection, never a literal |
| Multipurpose skill trying to cover unrelated jobs | Split into focused, single-purpose skills |
