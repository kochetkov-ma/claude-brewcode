# Prompt placeholders in Codex CLI

The `++` words of this mod also work in Codex: a hook sends their text along with your prompt, and `Ctrl+G` opens an editor with a list of them and a preview. Codex itself is not changed.

Tested with Codex CLI **0.169.0** and Node.js **24.15.0** on macOS and Linux.

## Set it up

1. Clone this repository and use its path below instead of `/path/to/claude-brewcode`.
2. Print the hook:

   ```sh
   node /path/to/claude-brewcode/brewmod-placeholders/codex/launch.mjs --print-hook-json
   ```

3. Save the output as `~/.codex/hooks.json`. If that file exists, do not overwrite it: add the printed group to its `hooks.UserPromptSubmit` list. `--print-hook` prints the same for `config.toml`; use one of the two.
4. Start Codex from your project folder, open `/hooks`, review the hook and enable it. In Desktop: **Settings > Hooks**. Codex asks again after the command or the file changes.
5. Send `++r check the diff`. Codex now gets the review text with your prompt.

If the hook fails, your prompt goes out without the text and without an error: test with a word you know.

## Pick from a list with Ctrl+G

The input box of Codex shows no list and no preview. For these start Codex with the launcher:

```sh
cd /path/to/project
node /path/to/claude-brewcode/brewmod-placeholders/codex/launch.mjs -- --no-alt-screen
```

Type a draft, press `Ctrl+G`, then `++`:

| Key | What it does |
|---|---|
| Up, Down, `Tab` | Choose a word, insert it |
| `F2` | The whole text of the word; arrows and Page keys scroll, `F2` or `Esc` closes it |
| `Ctrl+S` | Saves and goes back to Codex. Sending is a separate step there |
| `Esc`, `Ctrl+C` | Leaves without a change |
| `Alt+Up`, `Alt+Down` | Moves the cursor while the list is open |
| `Ctrl+R` | Reads the files again; this also happens every second |

## Launcher options

They stand before `--`; everything after it goes to Codex.

| Option | What it does |
|---|---|
| `--home <folder>` | Uses another Codex home, for example `--home "$HOME/.codex-work"`. Each home needs its own hook. Without it `CODEX_HOME` or `~/.codex` counts. It is not the same as `--profile` of Codex |
| `--codex /path/to/codex` | If `codex` is not on your `PATH`; aliases do not count |

The launcher sets `VISUAL` for this one Codex process. Codex started without it keeps your editor, and the hook still works.

## What is different from Claude Code

| Topic | In Codex |
|---|---|
| Your own words | The same files: `~/.claude/placeholders/`, and `.claude/placeholders/` at the root of the Git worktree. Claude Code takes the folder it was started in. Symbolic links in the project folder are skipped |
| `insert: inline` | Replaced only when you save in the `Ctrl+G` editor, not in the input box |
| Plan mode | The part for plan mode is sent when Codex reports the mode `plan`. The editor does not know the mode and shows it as an extension |
| `++take` | Finds sessions of Claude Code, not of Codex |
| `++end` | Its script reads a running Claude Code session. In Codex the call says so, and Codex writes the hand-over by hand |
| `+++` | Sets a timer only if the session has the tools for it |
| Another project | The editor stays in the folder where you started: after `/cd` or with `-C` start again from the right folder |

`BREWMOD_PLACEHOLDERS_PREFIX` changes the `++`, `BREWMOD_PLACEHOLDERS_CLAUDE_CONFIG_DIR` the folder `~/.claude`.

## Remove

Disable or delete the hook group, and start Codex without the launcher. Your placeholder files stay.

## For contributors

`bridge.mjs` reads the shared placeholder files, `submit.mjs` is the hook, `editor.mjs` the editor and `launch.mjs` the launcher. The hook sets `additionalContextLimit: 0`, so that Codex does not move the text into a file; the limit of 9,000 characters still counts. Codex splits `VISUAL` like a POSIX shell and adds its draft file as the last argument; the launcher quotes both paths.

Sources: [external editor](https://github.com/openai/codex/blob/rust-v0.169.0/codex-rs/tui/src/external_editor.rs), [configuration schema](https://github.com/openai/codex/blob/rust-v0.169.0/codex-rs/core/config.schema.json), [hooks](https://learn.chatgpt.com/docs/hooks).
