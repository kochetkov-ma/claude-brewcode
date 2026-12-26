# Prompt contract v3

> verified_on: 2.1.355

For every skill that has modes or writes anything, in any scope, and for every skill template a setup emits.
A skill loads alone and never sees this file: its own section carries the rules.

## Which skill carries what

| Skill | `argument-hint` | Section | Mode table |
|---|---|---|---|
| 2+ modes | `"[prompt] [mode1\|mode2] [extras]"` | yes | yes |
| no modes, writes | `"[prompt] [extras]"` | yes, without the mode sentences; report line without `<mode> (...)` | no |
| no modes, writes nothing | no | no | no |
| shared with Codex or another runtime | no | optional; without `argument-hint` | optional |

In the hint write targets and levels in `<...>`, flags with `-`: `[<session|branch|all>]`. A bare `[a|b]` declares modes, except the sizes `[fast|max]`.
The last two rows lose nothing: Claude Code appends the prompt as `ARGUMENTS: <value>` to a skill without `$ARGUMENTS`.
Shared = the same `SKILL.md` is read by several runtimes (symlink or plain copy). Its frontmatter holds only `name`, `description` (no `<` or `>`), `license`, `allowed-tools`, `metadata`: Codex `quick_validate.py` rejects every other key, `user-invocable` and `disable-model-invocation` included. To keep it user-only: Claude `skillOverrides: {"<name>": "user-invocable-only"}` (`activation-and-troubleshooting.md`: `.claude/settings.json` counts only in a session started in its folder), Codex `policy.allow_implicit_invocation: false` in `agents/openai.yaml`.

## The section: first body section of `SKILL.md`

Copy it, fill the `<slots>`, then add only rules this skill alone has. Never restate it elsewhere in the file.

~~~md
## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `<default>`. The rest is input: take targets and options from it.
At most one `AskUserQuestion` call before work, only if the answer changes what is written. Never guess a destructive mode: ask.
`auto`, or the same by meaning ("ask nothing"), or no `AskUserQuestion` tool -> no question at all: take the answer you would
recommend, finish the work, end the report with `Decided for you:` and `Open:`. A destructive mode still needs the user's yes, and `auto` is none: without it delete nothing.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <targets and options>`.
~~~

- `<default>` may carry a condition. Every setup: `status` if installed, else `install`.
- `auto` and sizes are words, no modes: in the hint after the modes, `[auto] [fast|max]`, never in the table. The model cannot see whether somebody is there, only whether it has the question tool.
- Each question names its recommended answer, else `auto` has none to take. What an answer would write into files of the owner (his rules, his documents) is not taken: it goes under `Open:`.
- A size only where it changes something, one line under the mode table: ``Size, by meaning too: `fast` = <what falls away>; `max` = <what is added>; no word = standard.`` `fast` still ends complete, `max` deletes and moves nothing.
- `purge` deletes also what the user wrote or collected, `uninstall` keeps that. Only a mode that loses something of the user's is `yes, destructive`.
- A mode name inside the description of a target is not a command: "write tests for the order status page" is `create`.
- A skill whose every run needs a yes writes its own `auto` rule instead of the two sentences: "no question at all ... finish the work" beats a gate below it. With "full authorization, do not ask" Opus skipped the plan question in 2 of 2 terminal runs (2.1.358, probe). Copy `ci-tests`: "the prompt is never the yes" plus an entry check before the first write.
- No plan before the first write: text before a tool call reaches the user as one sentence or not at all (2.1.354, terminal and `-p`). What he must see before he decides goes into the question or its options, the rest into the final report.
- Give an option only `label` and `description`: the tool takes a `preview` in some sessions only (types files of 2.1.354 and 2.1.355). In the others it fails with `InputValidationError`, as a text above about 2,000 characters does, and the user sees `Invalid tool parameters` (2.1.354, probe). Put a longer diff into a file outside the repository and its path into the question.
- The one question covers mode and scope. A later confirmation (delete, per-file review) is the skill's own. Put a question last in the reply: calls planned beside it do not run (2.1.345).

## Mode table

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | reports what is installed | no |
| `install` | writes the rule and the hooks | yes |
| `purge` | deletes everything, user files included | yes, destructive |

One table per skill, in `SKILL.md` or in one `references/*.md` the section names. Extra columns go before `Mutates?`; the first may be called `Verb`, `Action` or `Flow`. No keyword columns: a mode whose name does not tell when it applies says so in `What it does`. Flags and targets are not modes.

## `$ARGUMENTS` in a shell fence

Claude Code pastes the raw prompt over every `$ARGUMENTS`, fences included. Name it once, in the first line of the section, and write "the prompt" elsewhere. Resolve mode and targets yourself and pass scripts plain words (`script.sh upgrade payments`). Only a script that needs the text verbatim reads it, from stdin:

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/x.sh" put <<'__SKILL_ARGS__'
$ARGUMENTS
__SKILL_ARGS__
```

Nothing behind the heredoc word: `&& echo ok` there is refused under a scoped rule (2.1.355). With bare `Bash` in `allowed-tools` also as a variable: `IFS= read -r -d '' ARGS <<'__SKILL_ARGS__' || true`, the same two lines, then `"$ARGS"`. `validate-skill.sh` (checks 7-10, 19, 20) sees whether the parts are there; whether the rules are right you judge. (Run in `/bin/bash` 3.2 and `zsh -f` with quotes, backticks, `$(...)`, Cyrillic and two lines: nothing executed, text equal plus one newline at the end.)
