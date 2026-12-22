---
name: semble-setup
description: "Installs, repairs, checks, turns on or off, or removes semble semantic code search (MCP server semble_code) in this project."
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall] [auto]"
allowed-tools: [Read, Bash, AskUserQuestion]
license: MIT
---

# semble-setup

semble finds code by meaning: `mcp__semble_code__search` answers "where / how is X done". One script does all the work, in this project only: `scripts/semble.mjs <mode>`. Never edit its files by hand, never run `semble install` or `claude mcp add` for it.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `status` if installed, else `install`. The rest is input: take targets and options from it.
At most one `AskUserQuestion` call before work, only if the answer changes what is written. Never guess a destructive mode: ask.
`auto`, or the same by meaning ("ask nothing"), or no `AskUserQuestion` tool -> no question at all: take the answer you would
recommend, finish the work, end the report with `Decided for you:` and `Open:`. A destructive mode still needs the user's yes, and `auto` is none: without it delete nothing.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <project root>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | says whether search works here and which command fixes it | no |
| `install` | adds what is missing: `.sembleignore`, server in `.mcp.json`, approval and permissions in `.claude/settings.json`, rule, semble tools in project agents except the task board's | yes |
| `upgrade` | repairs the server entry, updates files nobody edited, removes parts of older versions (an edited hook becomes `<file>.bak.<epoch>`); adds nothing the user removed | yes |
| `enable`, `disable` | turns the project's server and the rule on or off, files stay; a server in the user's profile (installs up to 6.16.1) runs on until it is turned off in `/mcp` | yes |
| `uninstall` | removes everything above and this project's index. What the user edited stays: rule, old hooks and server entry as `<file>.bak.<epoch>`, `.sembleignore` in place. The copy `.mcp.json.bak.<epoch>` holds the entry's `env`, keys included: the user moves it out of the project or deletes it, never commit it; the uv package cache stays too | yes |

## Run

1. `status`: run the block with `ARGS=(status)`, report, stop.
2. Any other mode: run it with `ARGS=(<mode> --dry-run)`. It writes nothing. No `WILL` line: `disable`, `uninstall` -> say that nothing needs to change, stop; `install`, `upgrade`, `enable` -> still do step 3, only its real search proves the server.
   These three search before they register or change anything; after `FAIL server` at most `.sembleignore` is new.
3. Run it with `ARGS=(<mode>)`, Bash timeout 600000: `install`, `upgrade` and `enable` may download about 400 MB once (Python packages, a small model).

**EXECUTE** using Bash tool:
```bash
ARGS=(status)   # or (install --dry-run), then (install)
CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}" node "${CLAUDE_SKILL_DIR}/scripts/semble.mjs" "${ARGS[@]}"; RC=$?
echo "RC=$RC"; [ "$RC" -eq 0 ] && echo "✅" || echo "❌ FAILED"
```

> **STOP if ❌** and act on RC:
> - `1`: show the `FAIL` line. "nothing written" in it means the project is unchanged; else run `status` and report what is there. A build error or `no answer in time`: if `uv python find '>=3.10,<3.15'` ends in `t`, that Python has no ready packages; the user runs `uv python upgrade 3.14`, then repeat. After fixing the cause repeat the same mode; do not follow the `TODO` of `status` after an unfinished `uninstall`, it installs again.
> - `2`: wrong arguments, fix the call.
> - `3`: `uvx` is missing, nothing written. Ask once, with `auto` never install it, report it as open: `brew install uv` (without Homebrew print `curl -LsSf https://astral.sh/uv/install.sh | sh` for the user to run). Then repeat the step.

## Report

In the user's language, from the script's lines only, no invented results:

- `STATE`: `ready`, `disabled`, `absent`, `outdated` or `broken`, with the reason. `ready` means nothing is broken, not that the server starts; `TODO ... run install to add` lines name missing parts; only `NOTE semble_code answered a real search` proves the search.
- `ABOVE=`: installed in a folder above; Claude Code finds that server here too and asks once to approve it -> say so and ask before a second install; never install by default.
- `DID` / `WILL`: what changed or would change. `KEPT`: a file or line the user edited and the script left alone; give its `diff` command.
- `TODO`: steps for the user, every one, commands unchanged. After any change: start a new session in this project; if Claude Code asks about `semble_code`, approve it; `/mcp` shows the server. `claude -p` ignores the search permission in a folder nobody has trusted: open the project once in a terminal and trust it.
- The changed files are normal project files: commit them, then clones and worktrees have search too.
- If the project's `CLAUDE.md` orders `grep` or `rg` for every search, quote that line and suggest a change; do not edit it.
