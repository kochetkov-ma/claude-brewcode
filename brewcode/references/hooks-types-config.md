# Hook Types & Configuration Reference

The 5 hook types with every handler field, where a hook can live (merge, trust, reload, policy switches) and the `if` field. Variables and path tokens: `hooks-env.md`. Version floor, tags, abbreviations: top of `hooks-events.md`.

Official pages: [configuration](https://code.claude.com/docs/en/hooks#configuration), [prompt hooks](https://code.claude.com/docs/en/hooks#prompt-based-hooks), [settings keys](https://code.claude.com/docs/en/settings-reference#hooks-and-automation).

## Hook Types

| Type | What it does | Timeout | Use case |
|------|--------------|---------|----------|
| `command` | runs a program: event JSON on stdin, result by exit code and stdout | 600 s | logic, file access, external tools |
| `http` | POSTs the same JSON to a URL and reads a 2xx JSON body as hook output | 600 s | remote service, audit |
| `mcp_tool` | calls a tool of a configured MCP server and reads its text content like the stdout of a `command` hook | 600 s | an MCP tool as gate or injector |
| `prompt` | one LLM call answers allow or block with a reason; adds no context | 30 s | judgment from the hook input alone |
| `agent` | subagent with tools (Bash, Edit and Write included), up to 50 turns, same verdict as `prompt`. Runs in `dontAsk` mode: a command it needs must have an allow rule. Experimental: prefer `command` in production | 60 s | a condition that needs files or test output |

> `prompt`/`agent` = gates only. `command`, `http` and `mcp_tool` can gate and inject context.

- `mcp_tool` hooks are skipped on `Setup` and on SS at launch (`--continue` and `--resume` too): MCP servers are not connected yet. They run on SS after `/clear` and a compaction.
- On an event that can block, an `mcp_tool` hook waits for a connecting server within both `MCP_TIMEOUT` and its own `timeout`; on observational events it does not wait. Hooks never start an OAuth login.
- Prompt and agent hooks: at most 24 at a time per session (subagents incl.) plus 12 overdue, the rest queue; `timeout` below 1 s counts as 1 s (2.1.312+, changelog; the docs still say 12 per event). Each `timeout` counts from the hook's own start.

### Type support by event

| Supported types | Events |
|---|---|
| all five | PermissionDenied (ignores prompt and agent output), PostToolBatch, PostToolUse, PostToolUseFailure, PreToolUse, Stop, SubagentStop, TaskCompleted, TaskCreated, TeammateIdle, UserPromptExpansion, UserPromptSubmit |
| `command`, `http`, `mcp_tool`, `prompt` | PermissionRequest: agent hooks are skipped, a prompt hook's `ok:false` has no effect |
| `command`, `mcp_tool` | SessionStart |
| `command` | Setup |
| `command`, `http`, `mcp_tool` | every other event in `hooks-events.md`. On PreSkillShellCommand a prompt or agent hook blocks every matched command |

### `prompt`/`agent` output schema

Config keys: `prompt` (`$ARGUMENTS` = the hook input JSON, appended when absent; `\$` = a literal `$`; write a rule about what to block, or a condition that must hold) and `model`. Both types return `{"ok": boolean, "reason": string}`: `ok:false` blocks or denies, `reason` is required then.

| Field | Only on | Effect |
|-------|---------|--------|
| `impossible` (output) | `prompt` on Stop, SubagentStop | `true` beside `ok:false` lets the turn end instead of blocking |
| `continueOnBlock` (config, default `false`) | `prompt` on PTU, POT, TeammateIdle, teammate-triggered TaskCompleted | `false` ends the turn on a block; `true` feeds the reason back and work goes on. Elsewhere it changes nothing: PostToolBatch, UserPromptSubmit and UserPromptExpansion end the turn, PostToolUseFailure, TaskCreated and TaskCompleted on `TaskUpdate` continue. `agent` always behaves as `true` |

- `model`: alias or ID (aliases in `prompt` hooks: 2.1.330+). Omitted: the model for background work, not the session model; behind a custom `ANTHROPIC_BASE_URL` it is the session model unless `ANTHROPIC_DEFAULT_HAIKU_MODEL` is set (probe). An unavailable model falls back to the caller's (changelog).
- A timeout lets the action through without a word, and `onFailure` does not apply to these types (probe): a hard invariant needs a `command` hook.
- The agent's own tool calls pass through PTU/POT `*` hooks with `agent_id: "hook-agent-<uuid>"`, no `agent_type`, `permission_mode: "dontAsk"`: a guard that denies them leaves the agent without evidence. Its verdict call passes through none (probe).

### `mcp_tool` config fields

| Field | Req | Description |
|-------|:---:|-------------|
| `server` | yes | name of a configured MCP server; a plugin-bundled one only as `plugin:<plugin-name>:<server-name>` |
| `tool` | yes | tool to call |
| `input` | no | arguments; strings take `${...}` from the hook input, e.g. `"${tool_input.file_path}"` |

### Common fields

Same shape in every settings file and a plugin's `hooks/hooks.json`; skill and agent frontmatter take the `hooks:` map as YAML:

```json
{"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/guard.mjs"],"onFailure":"block"}]}]}}
```

`matcher`: `hooks-events.md`, Matcher Patterns.

| Field | Req | Description |
|-------|:---:|-------------|
| `type` | yes | one of the five types |
| `if` | no | one permission rule: "Conditional `if` field" below |
| `timeout` | no | seconds before cancellation, default per type above. Lower: 30 on UserPromptSubmit, PreModelSwitch, PostModelSwitch, Interrupt; 10 on MessageDisplay; SessionEnd hooks share 1.5 s, raised to the highest `timeout` in settings files (max 60 s; never by a plugin's) or by `CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS`. Not enforced on `async: true`, enforced on `asyncRewake` |
| `onFailure` (`command` + `http`, v2.1.295+; `mcp_tool` v2.1.328+) | no | `"continue"` (default) or `"block"`: `hooks-io-contract.md`, Failed hook |
| `statusMessage` | no | spinner text while the hook runs |
| `once` | no | `true` removes the hook after its first successful run; a failure, an exit-2 block or a timeout keeps it. Only in skill frontmatter, ignored in settings files and agent frontmatter |

### `command`-only fields

| Field | Req | Description |
|-------|:---:|-------------|
| `command` | yes | shell command; with `args`, the one executable to start (`node script.js` there fails to spawn) |
| `args` | no | argument list -> **exec form**: `command` is found on the `PATH` Claude Code starts with (a GUI launch has no version manager's `node`) and started without a shell, each element is one argument as written. `[]` counts too: `command` is then the script itself (shebang + `chmod +x`) |
| `async` | no | `true` = background, never blocks; its output reaches Claude on the next turn. Ignored on Interrupt. `hooks-events.md`, Async Hooks |
| `asyncRewake` | no | `true` = background, exit 2 wakes Claude even when idle; same section. Ignored on Interrupt |
| `shell` | no | shell form only: `"bash"` (default; runs `sh -c` on macOS and Linux, Git Bash on Windows) or `"powershell"` (default on Windows without Git Bash) |

Use exec form whenever the command names a path placeholder, as above. Use shell form for pipes, `&&` and globs, with each placeholder in double quotes: `"command":"node \"${CLAUDE_PLUGIN_ROOT}\"/scripts/format.js --fix"`.

Windows: exec form needs a real executable; npm `.cmd`/`.bat` shims do not spawn -> `"command":"node","args":["<script>.js"]`. PowerShell gate: exit 2 blocks from 2.1.309; set `"shell":"powershell"` and `onFailure:"block"`.

### `http`-only fields

`url` (required), `headers`, and `allowedEnvVars`: the names `headers` may use as `$VAR` or `${VAR}`, an unlisted one becomes an empty string. With the Bash sandbox on, add the host to `sandbox.network.allowedDomains`.

```json
{"type":"http","url":"http://localhost:8080/hooks/pre-tool-use","timeout":30,"headers":{"Authorization":"Bearer $MY_TOKEN"},"allowedEnvVars":["MY_TOKEN"]}
```

## Declaration locations

Hooks merge across user, project, local, plugin and frontmatter: no override chain, every matching handler runs, in parallel. An identical handler in more than one settings file runs once; the copy of a plugin or skill stays separate. `disableAllHooks`: Policy switches.

**Settings trust**: an interactive session holds back the hooks of every settings file, your own included, until the folder or a parent is trusted. `-p` and the SDK treat the folder as trusted: a repo's hooks run there although nobody trusted it. **All switches** = `disableAllHooks`, `allowManagedHooksOnly`, `strictPluginOnlyCustomization` with `hooks`, `--safe-mode`, `--bare` (`CLAUDE_CODE_SIMPLE=1`).

| Location | Scope and lifetime | Takes effect | Trust | Stopped by |
|---|---|---|---|---|
| `~/.claude/settings.json` (`$CLAUDE_CONFIG_DIR/settings.json`) | all your projects; cloud sessions do not read it | live | settings trust | all switches |
| `.claude/settings.json` | project, committable; read only in the folder the session starts in, no parent fallback; `/cd` switches to the new folder's file, the old project's hooks stop | live | settings trust | all switches, `--setting-sources user` |
| `.claude/settings.local.json` | project, personal, gitignored; read from the git root, in a worktree the main checkout's; from the start folder outside git, on Windows or when HOME is the root. So its hooks also run in subfolders and worktrees, where `${CLAUDE_PROJECT_DIR}` is another folder: name the script by absolute path | live | settings trust | same |
| `--settings <file-or-json>` | one session; for `disableAllHooks` above project and local, below managed | launch | - | `disableAllHooks`, `--safe-mode`, `--bare` |
| managed settings: `managed-settings.json` + `managed-settings.d/`, MDM, server-managed | organization; only the highest-ranked source applies unless `managedSourcesBehavior:"merge"` | launch; a server-managed change waits for user approval | - | managed `disableAllHooks`; runs under `--safe-mode` |
| plugin `hooks/hooks.json` + manifest `hooks` | while the plugin is enabled | session load; edits need `/reload-plugins` | project `@skills-dir` plugin: exact folder | all switches; plugins force-enabled in managed `enabledPlugins` are spared by the first two, and the third stops only skills-dir plugins |
| skill or custom-command frontmatter `hooks:` | from the first use until you exit, `/clear` or `/resume` | first use, `/hooks` lists them only then | settings trust, `-p` included | `disableAllHooks`, `--bare`, `strictPluginOnlyCustomization` (spares plugin, bundled and managed-dir skills); `allowManagedHooksOnly`: docs silent |
| subagent frontmatter `hooks:` | while that agent runs, also as main session (`--agent`); `Stop` becomes `SubagentStop` in a subagent | spawn | project agent: exact folder, a trusted parent and `-p` do not count; `~/.claude/agents/` and `--agents` are exempt | all switches; ignored in plugin agents (ship `hooks/hooks.json`) |
| Agent SDK callbacks | in the embedding app | registration | - | `--bare`; spared by `disableAllHooks` and `allowManagedHooksOnly`; a timeout on PTU or UserPromptSubmit blocks |
| mods: `modules` in `hooks/hooks.json` | plugin | plugin load | - | `disableAllHooks`, `allowManagedHooksOnly`, `allowManagedModsOnly`, `--safe-mode`, `--bare`; `mods-*.md` |

| Rule | Detail |
|---|---|
| subagents | settings, managed and plugin hooks fire inside them too, with `agent_id`/`agent_type` in the input |
| skill limits | per source (repo, own folder, each plugin) at most 1,024 hooks and 16,384 matcher characters a session (2.1.304+); over it the skill registers none (debug log: `registers none of its hooks`) |
| scheduled runs | `/loop` and scheduled tasks ask before a skill that declares hooks or `allowed-tools`: allow `Skill(name)` (2.1.325+, changelog) |
| hooks file | `hooks/hooks.json` wraps the event map in a top-level `"hooks"`, a bare event map fails to load; `description` and `$schema` are optional |
| manifest `hooks` | a `.json` path, an inline event map without wrapper, or an array of both; merges with `hooks/hooks.json` |
| marketplace entry `hooks` | inline object only. With a `plugin.json`: its matchers replace the manifest's per event; under `strict: false` the plugin fails to load (`has conflicting manifests`) |
| plugin paths | a hook must not leave its plugin folder with `../`: only that folder is copied |
| same-name plugins | one copy registers its hooks; the other shows `Its hooks.json hooks do not run` in `/plugin` |
| bad entry in a settings file | malformed (array `matcher`, wrong value or type, no inner `hooks`) under PTU, PR or PreSkillShellCommand: the whole file is off, permission rules included; `-p` only warns on stderr (probe). Malformed elsewhere, or an unknown event name: only that entry is off. `claude doctor` lists each under `Invalid settings` |
| mods present | other PTU hooks run after the last mod calls `next`, a mod that answers `tool.call` skips them; managed PTU hooks run first. A gate that must survive a user's mod: managed hook or permission rule |
| `-p` over a foreign repo | `--bare`, `--setting-sources user` or `--settings '{"disableAllHooks":true}'`; the user file alone still loses to a foreign `settings.local.json` |

Reload: settings files are watched; not in `/hooks` after a few seconds -> restart. A plugin updated mid-session runs hooks from the previous version's folder until `/reload-plugins`.

### Policy switches

| Key | Effect |
|-----|--------|
| `disableAllHooks` | any file, value after settings precedence, except: from 2.1.353 `true` in user settings also beats `false` in a project's `.claude/settings.json`, not in `settings.local.json` (probe; the docs still state the old rule). Same exception: `disableSkillShellExecution`, `"skipWebFetchPreflight": false`. Managed `true`: everything off but SDK callbacks. Elsewhere: managed, SDK and force-enabled plugin hooks still run |
| `allowManagedHooksOnly` | managed only: runs managed and SDK hooks and plugins force-enabled in managed `enabledPlugins` (full `plugin@marketplace` match); stops every other hook (a skill's: docs silent) and mod and other plugins' monitors (2.1.310+) |
| `strictPluginOnlyCustomization` | managed only, `true` or an array with `"hooks"`: stops user, project and local settings hooks and the frontmatter hooks of personal and project skills, commands and agents. A personal or project skill that declares `hooks` also loses its `allowed-tools` pre-approval, except under `context: fork` |
| `allowedHttpHookUrls` | any file, arrays merge, `*` wildcard: an HTTP hook runs only if its URL matches; `[]` = none runs |
| `httpHookAllowedEnvVars` | any file, arrays merge: outer limit on every `allowedEnvVars` |

`disableAllHooks` and `allowManagedHooksOnly` also turn off or narrow to managed the custom status line and `@` file suggestion. For both HTTP lists a managed list covers managed hooks, any other file the rest (2.1.326+).

### Conditional `if` field

The handler runs only when the tool call matches ONE permission rule, `ToolName(pattern)`: `"if":"Bash(git *)"`, `"if":"Edit(*.ts)"`.

| Rule | Detail |
|------|--------|
| one rule = one tool | `Edit(**/*.md)` drops every `Write` call: one handler per tool, same `command`, own `if`. No `&&`, `\|\|`, list or `Edit\|Write(...)` syntax |
| malformed rule | turns the handler off without error or warning: pin the literal in a test (probe) |
| path anchor | `**/*.md` and `*.md` match any `.md`, also outside the project; `./` follows the live cwd and drifts after `cd`; `/` anchors at the project root (probe) |
| `dir/**` | only `<cwd>/dir`; any depth = `**/dir/**` |
| Bash | leading `VAR=value` is stripped; every subcommand and `$()` or backtick body is checked; a pattern longer than the command name (`Bash(git push *)`) runs on any `$()`, backtick or `$VAR` it cannot resolve (`$HOME` and one set in the same command it can); a command that cannot be split runs the hook |
| events | evaluated ONLY on PTU, POT, PostToolUseFailure, PR, PermissionDenied, PreSkillShellCommand (2.1.332); on any other event a hook with `if` never runs |
| strength | best effort, fails open: hard allow or deny = permission rule |
