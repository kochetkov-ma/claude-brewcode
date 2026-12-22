# Prompt contract v2

> verified_on: 2.1.354

For every skill that has modes or writes anything, in any scope, and for every skill template a setup emits.
A skill loads alone and never sees this file: its own section carries the rules.

## Which skill carries what

| Skill | `argument-hint` | Section | Mode table |
|---|---|---|---|
| 2+ modes | `"[prompt] [mode1\|mode2] [extras]"` | yes | yes |
| no modes, writes | `"[prompt] [extras]"` | yes, without the mode sentences; report line without `<mode> (...)` | no |
| no modes, writes nothing | no | no | no |
| shared with Codex or another runtime | no | optional; without `argument-hint` | optional |

In the hint write targets and levels in `<...>`, flags with `-`: `[<session|branch|all>]`. A bare `[a|b]` declares modes.
The last two rows lose nothing: Claude Code appends the prompt as `ARGUMENTS: <value>` to a skill without `$ARGUMENTS`.
Shared = the same `SKILL.md` is read by several runtimes (symlink or plain copy). Its frontmatter holds only `name`, `description` (no `<` or `>`), `license`, `allowed-tools`, `metadata`: Codex `quick_validate.py` rejects every other key, `user-invocable` and `disable-model-invocation` included. To keep it user-only: Claude `skillOverrides: {"<name>": "user-invocable-only"}`, Codex `policy.allow_implicit_invocation: false` in `agents/openai.yaml`.

## The section: first body section of `SKILL.md`

Copy it, fill the `<slots>`, then add only rules this skill alone has. Never restate it elsewhere in the file.

~~~md
## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `<default>`. The rest is input: take targets and options from it.
Never guess a destructive mode: ask. At most one `AskUserQuestion` call before work, only if the answer changes what is
written; nobody to ask (`-p`, subagent) -> take the non-destructive reading and report the open point.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <targets and options>`.
~~~

- `<default>` may carry a condition: `status` if installed, else `install`.
- A mode name inside the description of a target is not a command: "write tests for the order status page" is `create`.
- No plan before the first write: text before a tool call reaches the user as one sentence or not at all (2.1.354, terminal and `-p`). What he must see before he decides goes into the question or its options, the rest into the final report.
- An option has only `label` and `description`: a `preview`, or a text above about 2,000 characters, fails with `InputValidationError`, and the user sees `Invalid tool parameters` (2.1.354, probe). Put a longer diff into a file outside the repository and its path into the question.
- The one question covers mode and scope. A later confirmation (delete, per-file review) is the skill's own. Put a question last in the reply: calls planned beside it do not run (2.1.345).

## Mode table

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | reports what is installed | no |
| `install` | writes the rule and the hooks | yes |
| `purge` | deletes everything, user files included | yes, destructive |

One table per skill, in `SKILL.md` or in one `references/*.md` the section names. Extra columns go before `Mutates?`; the first may be called `Verb`, `Action` or `Flow`. No keyword columns: a mode whose name does not tell when it applies says so in `What it does`. Flags and targets are not modes.

## `$ARGUMENTS` in a shell fence

Claude Code pastes the raw prompt over every `$ARGUMENTS`, fences included. Name it once, in the first line of the section, and write "the prompt" elsewhere. Resolve mode and targets yourself and pass scripts plain words (`script.sh upgrade payments`). Only a script that needs the text verbatim reads it, in exactly this form:

```bash
IFS= read -r -d '' ARGS <<'__SKILL_ARGS__' || true
$ARGUMENTS
__SKILL_ARGS__
ARGS=${ARGS%$'\n'}
```

then `"$ARGS"`; or the same heredoc as a script's stdin. `validate-skill.sh` checks 7-10, 19 and 20 enforce this file. (Run in `/bin/bash` 3.2 and `zsh -f` with quotes, backticks, `$(...)`, Cyrillic and two lines: equal, nothing executed.)
