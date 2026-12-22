# Hook Environment Variables Reference

Variables a hook process sees, path tokens, protected paths and the one project-root lookup (JS and sh). Version floor, tags, abbreviations: top of `hooks-events.md`.

Official pages: [path placeholders](https://code.claude.com/docs/en/hooks#reference-scripts-by-path), [env vars](https://code.claude.com/docs/en/env-vars) (every variable not listed here).

## Environment Variables

Set by Claude Code:

| Variable | Description | Available |
|----------|-------------|-----------|
| `$CLAUDE_PROJECT_DIR` | directory the session started in; set for every hook, empty in a Bash-tool shell. Stays put on `cd` and when Claude enters a worktree (`input.cwd` follows). After `/cd` (2.1.345+) hooks defined only in the new folder's settings get that folder | all hooks |
| `$CLAUDE_PLUGIN_ROOT` | the plugin's install folder; it changes with every update, never keep state there. In the frontmatter hook of a skill outside a plugin: that skill's own folder (probe) | plugin and skill hooks |
| `$CLAUDE_PLUGIN_DATA` | the plugin's data folder `~/.claude/plugins/data/<plugin-id>/`: survives updates, made on first use, deleted with the last uninstall unless `--keep-data` | hooks of the plugin's `hooks.json`, not its skills' hooks |
| `$CLAUDE_PLUGIN_OPTION_<KEY>` | one per plugin `userConfig` option, `<KEY>` in upper case | plugin hooks |
| `$CLAUDE_ENV_FILE` | append `export` lines: every later Bash command runs them. SS runs again on resume and compact: write lines once (`grep -qxF` before the append). What CwdChanged/FileChanged hooks wrote is cleared at the next CwdChanged. PowerShell commands get the variables only when every line is a plain assignment (no `$PATH`, `source`, `$'...'`), else none: `Session environment is not all plain assignments` in the debug log | SS, Setup, CwdChanged, FileChanged; not in a PowerShell hook |
| `$CLAUDE_CODE_SESSION_ID` | = input `session_id` | all hooks, Bash |
| `$CLAUDE_EFFORT` | = input `effort.level` | hooks whose input has `effort`, Bash |
| `$CLAUDE_CODE_REMOTE` | `true` in a cloud session, else unset | all hooks |

Set by you:

| Variable | Effect |
|----------|--------|
| `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` | consecutive Stop/SubagentStop blocks before the turn ends anyway (default 8, `0` = no cap); also caps `asyncRewake` wakes in a row (2.1.333+, changelog) |
| `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` | `1` = credentials are removed from hooks, Bash and stdio MCP servers; GitHub tokens and proxy settings stay |
| `CLAUDE_CODE_DISABLE_FILE_MENTIONS` | `1` = `@` files arrive as paths, so a `Read` gate sees them; ignored in project and local settings |

There is no `$CLAUDE_MODEL`, and an inherited `ANTHROPIC_MODEL` does not follow `/model`: read `model` from the input. Claude Code removes the `OTEL_*` exporter variables and `CLAUDE_CODE_OAUTH_TOKEN` from the hook environment.

A hook has no terminal: `/dev/tty` cannot be opened, use `terminalSequence` (`hooks-io-contract.md`). It runs in the current directory; if that was deleted, in the first that exists of session start folder, project root, home, system temp.

### Path tokens

| Token | Rule |
|-------|------|
| `${CLAUDE_PROJECT_DIR}`, `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PLUGIN_DATA}` | replaced in `command` and `args`, where the variable of that name is available. Shell form: double-quote each. A skill hook that names `${CLAUDE_PLUGIN_DATA}` does not run: `only ${CLAUDE_PLUGIN_ROOT} is available for skill hooks` (probe) |
| the same in PowerShell shell form | become `${env:NAME}`: inside double quotes, never single. A bare `$CLAUDE_PROJECT_DIR` stays and is `$null` |
| `${user_config.KEY}` | plugin hooks, exec form only; in shell form the hook fails instead of running: read `$CLAUDE_PLUGIN_OPTION_<KEY>` |
| `${CLAUDE_SKILL_DIR}` | not for hooks: stays as written, the variable is empty (probe) |

### Protected paths

Protected paths (2.1.354, [permission-modes](https://code.claude.com/docs/en/permission-modes#protected-paths)): a Write/Edit call or a Bash `>`/`tee` into one is never pre-approved by `permissions.allow`.

- Folders: `.git` `.config/git` `.vscode` `.idea` `.husky` `.cargo` `.devcontainer` `.yarn` `.mvn` `.claude`, a `--plugin-dir` folder, an enabled plugin that loads in place (2.1.339+), `~/.claude/dev-mods/`. Files: shell startup files, `.gitconfig`, `.envrc`, `.npmrc`, `.mcp.json`, `.claude.json` and more on that page.
- By mode: `default`, `acceptEdits` prompt (`-p`: refused); `auto` asks the classifier; `dontAsk` denies; `bypassPermissions` allows; `plan` allows in a terminal with bypass available, else classifier or prompt.
- Exempt under `.claude`: `worktrees/`, the session's own plan files, `jobs/<id>/tmp/`, Markdown in auto memory and `agent-memory/`.
- A hook or script that opens the file itself is not checked. So a hook writes its state itself. In auto mode the classifier also checks Claude's edits to scripts that your PTU/PR hooks run (2.1.346+, changelog).

`$CLAUDE_PLUGIN_DATA` lies under `.claude`: a hook or script writes there freely, a Write/Edit call or a Bash redirect of Claude prompts, in `-p` it is refused (probe).

### Canonical project-root resolution

`CLAUDE_PROJECT_DIR` -> nearest folder above with `.git` -> nearest with `.claude` -> cwd. A folder that is HOME or holds the active config dir is a profile, never a root. No `git` process: same answer as `git rev-parse` for repos, worktrees and submodules, right where git is wrong (dotfiles repo in HOME, `GIT_DIR` set). A skill passes the real value itself: `CLAUDE_PROJECT_DIR="${CLAUDE_PROJECT_DIR}" bash <script>`; the walk is only for runs by hand.

```js
import { existsSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function isProfileParent(dir) {
  const real = (p) => { try { return realpathSync(p); } catch { return ''; } };
  const p = real(dir), home = process.env.HOME, cfg = process.env.CLAUDE_CONFIG_DIR;
  return Boolean(p) && ((Boolean(home) && real(home) === p) || (Boolean(cfg) && real(cfg) === join(p, '.claude')));
}
export function projectRoot(cwd) {
  const env = process.env.CLAUDE_PROJECT_DIR;
  if (env && existsSync(env)) return resolve(env);
  const start = resolve(cwd || process.cwd());
  let claude = '';
  for (let dir = start; ; dir = dirname(dir)) {
    const git = existsSync(join(dir, '.git'));
    if ((git || (!claude && existsSync(join(dir, '.claude')))) && !isProfileParent(dir)) {
      if (git) return dir;
      claude = dir;
    }
    if (dirname(dir) === dir) return claude || start;
  }
}
```

```sh
is_profile_parent() {
  _pp=$(cd "$1" 2>/dev/null && pwd -P) || return 1
  [ -n "${HOME:-}" ] && [ "$_pp" = "$(cd "$HOME" 2>/dev/null && pwd -P)" ] && return 0
  [ -n "${CLAUDE_CONFIG_DIR:-}" ] && [ "$_pp/.claude" = "$(cd "$CLAUDE_CONFIG_DIR" 2>/dev/null && pwd -P)" ]
}
# rc 1 = nothing found, PWD printed: a script warns, an installer aborts before it writes.
claude_project_root() {
  if [ -n "${CLAUDE_PROJECT_DIR:-}" ] && [ -d "$CLAUDE_PROJECT_DIR" ]; then printf '%s\n' "$CLAUDE_PROJECT_DIR"; return 0; fi
  _d=$PWD _c=
  while :; do
    if [ -e "${_d%/}/.git" ] && ! is_profile_parent "$_d"; then printf '%s\n' "$_d"; return 0; fi
    if [ -z "$_c" ] && [ -d "${_d%/}/.claude" ] && ! is_profile_parent "$_d"; then _c=$_d; fi
    [ "$_d" = / ] && break
    _d=${_d%/*}; _d=${_d:-/}
  done
  if [ -n "$_c" ]; then printf '%s\n' "$_c"; return 0; fi
  printf '%s\n' "$PWD"; return 1
}
```

| Rule | Detail |
|------|--------|
| both fail | a script warns on stderr and goes on with `PWD`; an installer stops with a non-zero code and names what it looked for. Never write to a guessed root |
| hook exit code | an advisory hook fails open; an enforcement hook denies or blocks when it needs a root and has none |
| `input.cwd` | only to resolve relative paths inside `tool_input`, never for config, state or gitignore: it moves with `cd` and worktrees |
