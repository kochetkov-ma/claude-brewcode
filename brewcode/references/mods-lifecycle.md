# Mods Lifecycle Reference

Binding rules: `agents/mod-creator.md` Hard rules.

## The Road

| Phase | Command or action | Pass |
|---|---|---|
| scaffold | `.claude-plugin/plugin.json`, `hooks/hooks.json`, `hooks/register.ts[x]`, `tests/*.test.ts[x]`, `LICENSE`, `README.md`, `types/index.d.ts` when `$.state` is used, named in `plugin.json` `"types"`. Not `claude plugin init`: another kind of plugin | files exist |
| module | `export const register: Register = (on, options) => {...}` with `import type { Register } from 'claude-code'`; elements come from `$.ui.resolve(e)`. A path `../` out of the plugin folder fails in cloud sessions (changelog) | |
| validate | `claude plugin validate --strict <mod dir>`. Type-checks module and tests: a finding gives rc 1. Lists hooks, `$` calls, state reads and writes; `gating hook with .catch` or `without .catch` is a fact, not a warning. The "Plugin directory checks" change rc only with `--profile directory`. Not seen: a refused tree, a hook skipped on a Team seat, an unknown noun in a cast | rc 0 |
| tsc | "Type check" below | rc 0 |
| test | `claude plugin test <mod dir>`: `mods-testing.md` | rc 0, unpiped; a test per behaviour asked |
| run | `claude --plugin-dir <mod dir>` (repeatable). Without a flag (desktop app, SDK): `CLAUDE_CODE_PLUGIN_DIRS`, absolute paths (`~` allowed) split by `:` (`;` on Windows), from the process environment or `env` of `~/.claude/settings.json`, never a project's settings. An interactive session reloads on save, after the turn that edited; a long-lived headless one with `CLAUDE_CODE_PLUGIN_DIR_WATCH=1`. `/reload-plugins` re-reads installed plugins | the "module loaded" line |
| debug | "Debug lines" below | no `did not load`, `refused`, `skipped` |
| live | `mods-testing.md` "Live headless"; for hidden context or the mode also `mods-testing.md` "Team seat without a Team account" | effect seen in the request |

### Type check

An interactive load writes `<mod dir>/.claude-plugin/types/` and a root `tsconfig.json`: then `npx -y -p typescript@7.1.2 tsc -p <mod dir>`. `-p` and SDK hosts write nothing: keep this `tsconfig.json` outside the mod folder.

```json
{ "compilerOptions": { "target": "es2023", "lib": ["es2023"], "types": [],
  "module": "esnext", "moduleResolution": "bundler", "strict": true,
  "noUncheckedIndexedAccess": true, "noEmit": true, "skipLibCheck": true,
  "jsx": "react", "jsxFactory": "h", "jsxFragmentFactory": "Fragment" },
  "include": ["<types file>", "<mod>/hooks", "<mod>/types", "<mod>/tests"] }
```

TypeScript 5.4 or newer, pinned exactly. A relative import with a `.ts` suffix passes `validate` and fails here: TS5097.

### Debug lines

`unset CLAUDECODE; claude -p "say ok" --plugin-dir <dir> --debug-file <abs file> < /dev/null` (without `< /dev/null` it waits 3 s for stdin). A load is proved by the debug file only; the transcript shows failures. Take a new file per run: `--debug-file` appends, and an old `loaded` line is no proof. A missing `--plugin-dir` path shows only there: `Plugin path does not exist: <path>`, empty stderr, rc 0.

| Situation | Line |
|---|---|
| module loaded | `hooks module <name>@inline loaded (worker, environment N, tier user); events: <list>` |
| module not loaded | stderr of `-p` in text mode and debug: `<name>: hooks module did not load: <file>, compiled line N ...: <reason>`, or `cannot import "<spec>" (from <file>): no such file under <dir>`. The session runs on and `-p` exits 0: grep for the line |
| hook skipped | `<name>: <event> hook skipped: threw Error: <message>` or `returned the wrong shape (...)`: stderr of `-p` (first failure of each event only), transcript of a session that hot-reloads the folder, debug. Debug adds `hook failed: <name>: errorKind=Error errorChars=N (<event>; skipped; its last next() run's result stands)` or `... what is below it ran in its place)` |
| tree refused | `<name>: ui.render hook skipped: returned the wrong shape (a tree <Component> refuses: <reason>)`. The final tree: `<name>: ui.render (<Component>) refused: <reason>; the engine drew its own` or `nothing was drawn`; debug `the chain settled on a tree that does not validate` |
| options | `plugin <name>: no pluginConfigs["<name>" or "<name>@inline"].options in user, --settings or managed settings ...; every option is its default`; after a set `<name>: options changed — reloaded` |
| time | `hooks module <name>@inline <event> settled in N ms (worker hop, next() included)` |
| command hook | `Hooks: UserPromptSubmit [node <path>] (plugin <p>@<m>) finished with status 0`, `Hook UserPromptSubmit (...) provided additionalContext (N chars)` |
| no Team seat | `cc-plugin-sec-default@builtin not seated: no managed settings and not a Team or Enterprise organization (<plan>)`; seated: `mods-api.md` "Org-Managed Installs (Team/Enterprise)" |

### Ship

- **This repo.** `marketplace.json` entry shaped like `brewmod-placeholders`, no `hooks` key in the entry (`validate --strict` fails on it). README and docs page by `.claude/rules/docs.md`, without a version row. Versions, gates and release: `AGENTS.md` "Checks" and "Release".
- **Own repository**, only when asked: the mod is the root, `.claude-plugin/marketplace.json` = `{ name, owner, plugins: [{ name, source: "./" }] }`. Run `mcp__plugin-authoring__scan_secrets` before the first commit, then `gh repo create`. README line: `/plugin install <mod> --marketplace <owner>/<repo>`.
- **Floor.** The highest build any used event or call needs, proved on that npm build in `-p` and in the TUI; README and manifest `description` state it, plus "early access". `engines["claude-code"]` in `plugin.json` blocks install, update and load below it: set it when the mod cannot work there (`brewmod-plan-effort`). A mod that only loses a feature documents the loss.
- **Install check.** `Installed <mod>. Plugin is now active.`: a mod without other parts runs at once. After a shell install an open session needs `/reload-plugins`. A marketplace added from a local folder runs in place: it tests neither the installed copy nor `engines`.

### Maintain

Only in a claude-brewcode checkout:

1. Types path from `plugin-authoring`, then `node brewcode/scripts/mods-ref-check.mjs <types> brewcode/references`.
2. Per DRIFT row read the live declaration, fix the fragment in `mods-symbols.md`, then the row that uses it.
3. Read the hooks-module changelog lines since `verified_on`; what an author must do differently edits the row it belongs to, no history rows.
4. Changed behaviour: scratch mod, `validate --strict`, `plugin test`, live run.
5. `verified_on` and `CLAUDE_CODE_VERSION` in `.github/workflows/validate.yml` get the same build; step 1 again: rc 0, no `MISMATCH`. Delete before you add.
