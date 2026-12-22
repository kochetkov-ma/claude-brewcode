# Skill activation, listing, symptoms, try-out

> verified_on: 2.1.355

Tags: (probe) = seen live, not in the docs; (changelog) = release note only; no tag = official docs.

## Description

At most 400 characters (house limit, `validate-skill.sh` warns), one line, third person.

- **User-only skill:** one English sentence without triggers, for the reader of the `/` menu.
- **Model-invoked skill:** `"<Verb phrase with the key use>. Use when <situation>. Triggers: <3-5 phrases>."` The sentence is English, the triggers are the words users type, in their languages. Concrete nouns decide: "Deploys the app to Kubernetes", not "Helps with deployment". An opening such as "Use this skill when" or "I can help" wastes the part that is read first; "proactively" has no effect.

```yaml
description: "Creates slide decks with company branding. Use when the user needs a presentation. Triggers: create presentation, make slides, build deck."
```

Loading by Claude is best effort, and nobody publishes a rate. What must run at a certain moment is user-only and typed as `/name`.

## `/name` does not run when

- it is not at the start of the message: after plain text it only permits Claude to run the skill for that message;
- it is the second of several skills in `claude -p` or the SDK, which load only the first; the terminal expands up to six and stops at a fork;
- `user-invocable: false`, or `skillOverrides` says `"off"`;
- a skill of a higher level has the same name, or the name is refused or reserved (`frontmatter-fields.md` Discovery);
- the skill is nested and no file of its subdirectory was touched yet.

## `skillOverrides`

A settings key per skill name, for skills whose file you do not want to edit. `/skills` writes it to `.claude/settings.local.json`. In a Git repository that file also counts in subfolders. `.claude/settings.json` counts only in a session started in its folder: from a subfolder a skill hidden there is open to Claude again (probe). Marketplace plugin skills ignore it: use `/plugin`.

| Value | Claude sees | In the `/` menu |
|---|---|---|
| `"on"` (no entry) | name and description | yes |
| `"name-only"` | name | yes |
| `"user-invocable-only"` (`user-only` in `/skills`) | nothing | yes |
| `"off"` | nothing | no |

## Listing budget

The listing of all skills may take 1% of the context window (`skillListingBudgetFraction`, or a fixed number of characters in `SLASH_COMMAND_TOOL_CHAR_BUDGET`). Names always stay; over the budget the descriptions of the least used skills go first, and their triggers with them. `/doctor` estimates the cost, `/skill-doctor` shows cost and use per skill. To free space: `"name-only"` for rare skills, shorter descriptions, user-only for skills Claude need not start.

## Symptoms

| Symptom | Cause | Fix |
|---|---|---|
| Claude never picks the skill | its description fell out of the listing | see Listing budget |
| | the description lacks the user's words | rewrite it, add the exact phrases to `Triggers:` |
| | the file does not match `paths` (`frontmatter-fields.md`) | for a file in another folder start there or `/cd`; after `/add-dir` ask Claude to `cd` there |
| Claude picks it too often | the description is too wide | narrow it, or make the skill user-only |
| A new or edited skill is missing | the top-level `skills` folder is new | it counts from the user's next message (`-p` with stream-json input: the one after), or after `/reload-skills`. In an existing folder a skill is callable as soon as it is saved (2.1.345, probe). A `SessionStart` hook that installs skills returns `reloadSkills: true` |
| A skill is missing in every session | frontmatter too large or broken, or the name refused | `/status`, `claude plugin validate`, `claude --debug` |
| Claude stops following it | compaction keeps the first 5,000 tokens of each used skill, 25,000 in total, newest first | important rules first; type `/name` again. A rule that must always hold becomes a hook in settings or a plugin |
| It follows only once | the body is read once, not every turn | word it for the whole task: "run the tests after every edit" |
| Its hooks never fire | not used yet in this session, a plugin-only policy, or more than 1,024 hooks from one source | `/hooks` after the first use; debug log: `registers none of its hooks` |

## Validation tools

`validate-skill.sh` and `claude plugin validate` are both the gate.

- `claude plugin validate <dir>` takes a plugin or a `skills` or `agents` folder and exits 1 on frontmatter that does not parse or is too large. A single skill folder or `SKILL.md` gives rc 1 even when it is right; a symlinked skill is not read.
- `/doctor prompt-audit [path]`: instructions written for older models in skills, agents, commands and CLAUDE.md, from 2.1.354 also in saved memories. It also flags general style rules such as "be concise" or "drop articles" (probe: its bundled guide): limit a style rule to one named kind of text.
- `claude plugin eval`: runs prompts with and without the plugin and scores them. It takes `<name>@inline` for a `--plugin-dir` plugin (2.1.349), and uses the claude.ai login after you declined an `ANTHROPIC_API_KEY` (2.1.346, changelog).

## Try a skill headless

```bash
SKILL=/path/to/my-skill
T=$(mktemp -d) && mkdir -p "$T/.claude/skills" && cp -R "$SKILL" "$T/.claude/skills/" && cd "$T" && git init -q
timeout 300 claude -p '/my-skill the prompt' --permission-mode acceptEdits > out.log 2>&1; rc=$?
echo "rc=$rc"; find . -type f -not -path './.git/*'
```

- Never use a session scratchpad as the project: CLAUDE.md, rules and AGENTS.md in it are not loaded, nor the user's CLAUDE.md and rules from a `CLAUDE_CONFIG_DIR` there. Skills and agents still load, so only the debug log says so: `[CLAUDE.md] not loading <path>` (probe).
- Nobody answers a prompt in `-p`: grant what the skill needs with `--permission-mode` or `--allowedTools`.
- Judge by the files written and by rc, not by words such as "error" or "fail" in the log.
- With `--output-format json` read `result` and `earlier_results`: background work starts another turn, and the earlier answers stand there (2.1.353).
- A plugin skill: `--plugin-dir <plugin>` and `/<plugin>:<name>`.
- Model-invoked: send a realistic prompt without the name, in a fresh session each time, once with the skill and once without it (`"off"`, or `claude plugin eval` for a plugin).
- No `timeout` on an older macOS: `gtimeout` from coreutils.

Sources: [skills](https://code.claude.com/docs/en/skills), [plugin evals](https://code.claude.com/docs/en/plugin-evals), [headless](https://code.claude.com/docs/en/headless).
