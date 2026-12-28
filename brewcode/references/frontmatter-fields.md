# Skill frontmatter fields

> verified_on: 2.1.355

Tags: (probe) = seen live, not in the docs; (changelog) = release note only; no tag = official docs.

`SKILL.md` has 20 native fields, all optional; they stand in the tables from Core to Additional fields. Claude Code ignores any other key without an error. A claude.ai upload, the Skills API and `package_skill.py` accept only `name`, `description`, `license`, `compatibility`, `metadata` and `allowed-tools` and fail on every other key.

- The opening `---` is line 1; otherwise the whole file is skill content.
- YAML that does not parse: the skill loads with no fields. `/name` works, but the description and `disable-model-invocation` are lost: Claude sees the first body line and may start a user-only skill.
- Field names are exact and hyphenated, except `when_to_use`. Booleans: write `true` or `false`.
- A skill, command or agent of a project or plugin whose frontmatter is over 65536 UTF-16 units, trailing newline included, or whose YAML aliases expand past that, does not load. `/status` names the file.
- The file is called `SKILL.md`. macOS also loads `skill.md`, a case-sensitive disk does not (probe).
- `.claude/commands/*.md` (legacy) takes the same fields except `name` and `paths`.

## Core

| Field | Default | Rule |
|---|---|---|
| `name` | folder name | House rule, checked by `validate-skill.sh`: equal to the folder name, lowercase letters, digits and single hyphens, at most 64 characters, no plugin prefix (Claude Code adds `<plugin>:`) |
| `description` | first non-empty body line | One quoted line: an unquoted `: ` or ` #` breaks strict YAML parsers. Uploads allow 1024 characters. The listing cuts `description` plus `when_to_use` at 1536 (`skillListingMaxDescChars`) and shows `<`, `>` as `&lt;`, `&gt;`. How to write it: `activation-and-troubleshooting.md` |

A folder name with a hidden, direction-changing or unusual blank character, `<` or `>` stops the skill from loading; in a plugin the characters become hyphens. In frontmatter such a `name` is ignored. `claude --debug`, search `[names]`, shows refused names.

## Discovery

| Source | Rule |
|---|---|
| Project | `.claude/skills/` in the start folder and every parent up to the repo root; after `/cd` the new folder's too. A worktree without `.claude/skills` loads those of the main checkout |
| Nested `<subdir>/.claude/skills/` | loads at the first read or edit of a file in `<subdir>`, or after `/add-dir <subdir>`; with the Bash sandbox on only after a start or `/cd` there. Name clash: `/deploy` = root, `/apps/web:deploy` = nested |
| `--add-dir`, `/add-dir`, SDK `additionalDirectories` | load that folder's skills, commands and agents. `permissions.additionalDirectories` does so only from `.claude/settings.local.json` (2.1.349: Git repo, file never tracked, folder outside the working dirs, both trusted), never from `settings.json`. That folder's CLAUDE.md is not loaded. Name clash: local wins, the added one runs as `/<folder>:<name>` |
| Plugin | `<plugin>/skills/<name>/SKILL.md`, always `/<plugin>:<name>`. Manifest `skills` paths add to that folder. A single `SKILL.md` in the plugin root needs `name`, else an install names it after its cache folder. The plugin root's `CLAUDE.md` is not loaded. A plugin monitor can wait for the skill: `"when": "on-skill-invoke:<skill>"` |
| MCP servers | serve skills too (2.1.353), not in `-p` or the SDK. On cloud providers, and until 2027-01-21 on Team and Enterprise logins, only with managed `disableDirectMcpSkills: false`. `!` lines, `@` files and the fields for tools, model, context, hooks and paths are ignored in them |
| Same name | enterprise over personal over project. Your skill replaces a bundled skill or a built-in command, not its aliases; picking a built-in in the `/` menu runs the built-in (2.1.346, changelog). A skill wins over a `.claude/commands/` file |
| Cloud, Cowork | `~/.claude/skills` and plugins enabled only in user settings are absent. Cloud: commit to `.claude/skills/`; both: enable the skill on claude.ai |
| Managed `strictPluginOnlyCustomization` for skills | project, personal, `--add-dir` and synced skills stop loading; plugin, bundled and managed ones stay |

A skill folder may be a symlink. A folder that holds `.claude-plugin/plugin.json` is a plugin named `<name>@skills-dir`; in a project it needs workspace trust.

**Reserved names:** folder `synced`, `anthropic-skills`, `anthropic-skills:*`; `computer-use` on Macs with computer use on; `ship`, `ship-local`, `steward` where the bundled `/ship` exists. None of them loads. An enterprise, personal or project skill named `verify` or `simplify` runs before every commit that changes more than docs or tests, unless it has `disable-model-invocation: true`. `anthropic` or `claude` inside a name fails only an upload.

## Invocation

| Field | Default | Rule |
|---|---|---|
| `disable-model-invocation` | `false` | `true` = user-only. The description is not in the context; no `skills:` preload, no session-scoped scheduled task. A call by Claude is refused and tells it to ask the user for `/name` and not to imitate the workflow |
| `user-invocable` | `true` | `false` = only Claude runs it, a typed `/name` is refused: background knowledge |
| `when_to_use` | none | trigger text appended to `description` in the listing |
| `argument-hint` | none | shown after `/name`; form and use: `prompt-contract.md` |

Never set `disable-model-invocation: true` together with `user-invocable: false`: nobody can run that skill.
Claude may run a user-only skill when the user's plain message names it as `/name`, a separate word without punctuation. This does not hold for a subagent, for a name in the arguments or the body of another skill, or, outside auto mode, after the first task notification (probe). The `Skill` call can still ask: `execution-model.md` Tool pre-approval.
Distributed Brewcode skills set `disable-model-invocation: true` and leave `user-invocable` at its default. Model-invocable by owner ruling, `disable-model-invocation: false`: `brewcode:freshness-setup`, `brewdoc:memory-sync-setup`, `brewdoc:publish`, `brewtools:text-optimize`, `brewtools:text-human`.

## Execution

| Field | Default | Rule |
|---|---|---|
| `allowed-tools` | none | space or comma string, or a YAML list; what it grants and how rules match: `execution-model.md` Tool pre-approval |
| `disallowed-tools` | none | same syntax; refuses these tools for the rest of the turn; with `context: fork`, inside the fork |
| `model` | session model | alias (`opus`, `sonnet`, `haiku`, `fable`), full ID or `inherit`. Acts for one turn; a task notification that starts a new one ends it (`execution-model.md` Tool pre-approval), and only when the user types `/name`; a skill Claude runs keeps the session model. With `context: fork` it picks the subagent's model. Keep the alias even where an organization or cloud provider offers only an older version: that version runs (2.1.354, changelog) |
| `effort` | session level | `low`, `medium`, `high`, `xhigh`, `max`, for the turn or the fork. `CLAUDE_CODE_EFFORT_LEVEL` and `maxEffortLevel` win |
| `context` | inline | `fork` is the only value: `execution-model.md` Context modes |
| `background` | `true` | acts only in a fork; `false` = the invoking turn waits for the result |
| `agent` | `general-purpose` | acts only in a fork: `Explore` or `Plan` (read-only, start without CLAUDE.md), `general-purpose`, or a custom agent. Not loaded -> `general-purpose` runs and the result opens with `NOTE: the agent '<x>' that this skill names is not loaded`; `NOTE: this agent stopped at its N-turn limit` = not done (2.1.349, probe) |
| `hooks` | none | Hooks field detail below |

## Additional fields

| Field | Rule |
|---|---|
| `arguments` | string or list of names for `$name` substitution, in order; the first 64, each up to 64 characters. House skills take one free-form prompt instead |
| `paths` | globs, comma string or list: the skill is offered only once Claude works on a matching file. Relative to the primary working directory: `src/**` matches a `src` at any depth, `/src/**` and `src/**/*.txt` only the top one, `./src/**` nothing (probe). Files outside it match only after Claude did `cd` into an added folder |
| `shell` | `bash` or `powershell` for `!` lines; PowerShell needs its tool on (macOS, Linux: `CLAUDE_CODE_USE_POWERSHELL_TOOL=1`) |
| `metadata` | map for your own data, ignored; any other type is dropped. Do not reuse field names such as `paths` as keys |
| `license`, `compatibility` | SPDX ID; environment needs, up to 500 characters. Claude Code ignores both. House: `license: MIT` as the last key |

## House keys

Brewcode convention: `validate-skill.sh` accepts them, Claude Code ignores them. A skill host outside Claude Code reads `cli` and `version`.

| Key | Rule |
|---|---|
| `cli` | string or list, each token `/^[\w.-]{1,42}$/`: the command the skill owns when it is not spelled like the folder. Never taken from `allowed-tools`, never one of `sh bash zsh ls cat stat mv rm cp mkdir df du curl wget python python3 node npm git echo grep sed awk find head tail chmod chown` |
| `version` | required when the behaviour lives outside the skill folder (binary on PATH, wrapper in an image, remote service): a new value changes the folder's content hash. Free-form, no order |
| `content_version`, `generated_by`, `last_updated`, `doc_type`, `surface_files`, `refs_cksum` | written by release tooling and generators; do not edit or invent more |
| `last_updated`, `update_every`, `update_mode`, `update_compress`, `update_protocol` | freshness fields, only in skills of a project: when the file was last compared with the code, how often and how. Defined in `skills/freshness-setup/references/freshness.md` |

## Hooks field detail

A skill's hooks are for behaviour that must hold every time while it is in use; behaviour for every session belongs in a plugin's `hooks.json`. Format, events, outputs: `hooks-types-config.md`, `hooks-events.md`, `hooks-io-contract.md`.

- Active from the first use until exit, `/clear` or `/resume`, also in turns after the skill's own.
- `once: true` stands on the hook entry (`hooks.<Event>[].hooks[].once`) and removes the hook after its first successful run.
- Paths: exec form, `command: bash` with `args: ["${CLAUDE_PLUGIN_ROOT}/skills/<name>/scripts/x.sh"]`; in a project skill `${CLAUDE_PROJECT_DIR}/.claude/skills/<name>/...`. `CLAUDE_SKILL_DIR` stays literal there and is unset in the hook's shell (probe). A hook that contains the braced `CLAUDE_PLUGIN_DATA` token does not run at all: `hooks-env.md` Path tokens.
- `allow` from such a hook is ignored in auto mode (2.1.345); `deny` holds. An approval hook goes to settings or a plugin.
- A managed plugin-only policy for hooks drops them, and the `allowed-tools` of a personal or project skill that declares them. Fix: move the skill into a plugin.

Sources: [skills](https://code.claude.com/docs/en/skills), [MCP skills](https://code.claude.com/docs/en/mcp), [skill hooks](https://code.claude.com/docs/en/hooks), [added folders](https://code.claude.com/docs/en/permissions).
