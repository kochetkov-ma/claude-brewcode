---
name: freshness-setup
description: "Installs, changes or removes the freshness check of a project: files Claude reads (agents, skills, rules, CLAUDE.md, documentation) get a date and a period, and after a long task the overdue ones are compared with the code. Triggers: keep CLAUDE.md up to date, freshness, how often are files checked, stale instructions."
user-invocable: true
disable-model-invocation: false
argument-hint: "[prompt] [status|install|upgrade|enable|disable|uninstall] [auto] [files]"
allowed-tools: [Read, Bash, AskUserQuestion]
model: sonnet
license: MIT
---

<!-- brewcode-meta: version=8.6.1 content_version=8.6.0 generated_by=brewcode:freshness-setup -->

# Freshness setup

A file takes part when its frontmatter has `update_every`. At the end of a long task in auto mode a hook of this plugin hands the overdue files to the session, which compares them with the code and corrects them. This setup writes the fields, the instruction `.claude/freshness.md` and one rule line that makes Claude keep the fields in new files. It checks no file itself.

`scripts/freshness.mjs` does all of it. Never type a list of files, a field or a template yourself, and never edit these files by hand.

## Prompt contract

`$ARGUMENTS` is a free-form prompt in any language; mode words and flags may stand anywhere in it.
A mode named as a command wins; else choose by meaning; else `install`: a run on an existing install takes the files that came since. The rest is input: take targets and options from it.
At most one `AskUserQuestion` call before work, only if the answer changes what is written. Never guess a destructive mode: ask.
`auto`, or the same by meaning ("ask nothing"), or no `AskUserQuestion` tool -> no question at all: take the answer you would
recommend, finish the work, end the report with `Decided for you:` and `Open:`. A destructive mode still needs the user's yes, and `auto` is none: without it delete nothing.

Start the final report with one line in the user's language: `<mode> (<named in the prompt | by meaning | default>): <project, place, file with the rule line>`.

| Mode | What it does | Mutates? |
|---|---|---|
| `status` | says what is installed, which files take part, which do not and why | no |
| `install` | gives the fields to files that lack them; the first time also writes the instruction and the rule line; changes mode or days of files that have them | yes |
| `upgrade` | renews our text in `freshness.md`; your two tables and a text edited here stay | yes |
| `enable`, `disable` | switches the check on or off, everything stays | yes |
| `uninstall` | removes the instruction and the rule line; the fields stay and do nothing; an edited instruction that Git does not hold is kept as `.bak.<epoch>` | yes |

Every mode is this call, a dry run until `--apply`:

```bash
ARGS=(status)   # or (install), (install --how auto --apply), (disable --apply)
node "${CLAUDE_SKILL_DIR}/scripts/freshness.mjs" "${ARGS[@]}" --root "${CLAUDE_PROJECT_DIR}"; echo "rc=$?"
```

rc 1: show the `FAIL` line and stop, nothing was forced. rc 2: wrong arguments, fix the call.

## install

**`auto`:** `(install --how auto --apply)`, nothing else: this project, the rule line in `CLAUDE.md`, every file without a question, also where `/memory-sync` exists; with a global install only the fields. Then the report, also if there was nothing to add.

**Else:**

1. Run `(install)`. `NEW` counts the files without fields by kind, `MEMORY-SYNC` says whether `/memory-sync` can take some. `WILL write` = first install.
2. One `AskUserQuestion` call, without what the prompt answers already. The first question names the numbers of the `NEW` line: "These files can keep themselves up to date: <numbers>. After a long task Claude checks the overdue ones, about 0.15 USD each with Sonnet. How?"

   | Option | Description | Call |
   |---|---|---|
   | `Recommended split`, only if `MEMORY-SYNC takes` more than 0 | `/memory-sync` takes <n> files, Claude checks the others by itself | `--how recommended` |
   | `All automatic`, recommended without the row above | Claude checks and corrects every file by itself | `--how auto` |
   | `Ask me first` | one question per session before anything is checked | `--how ask` |
   | `Only tell me` | one line names the overdue files, nothing is changed | `--how notify` |

   `NEW 0 files` and no `WILL` line, and the prompt names no change: ask instead "All files have the fields already. How shall they be checked?" with `Keep it as it is` first and recommended, then the rows above, at most four options; the call is `(install --change --how <mode> --apply)`, `Keep it as it is` writes nothing.

   The second question only at the first install: "Where does it apply?"

   | Option | Description | Call |
   |---|---|---|
   | `This project, whole team`, recommended | the rule line goes into CLAUDE.md | `--line project` |
   | `This project, line only for me` | the rule line goes into CLAUDE.local.md; the fields stand in shared files | `--line local` |
   | `All my projects` | instruction and rule line go beside your global CLAUDE.md; the fields only into this project | `--scope global` |

   `MEMORY-SYNC old`: say in the first question that `/brewdoc:memory-sync-setup upgrade` has to run before `/memory-sync` can take files.
3. Run it with the options and `--apply`.

Other wishes, alone or beside these options; paths are separated by commas, a folder ends in `/`:

| The user wants | Call |
|---|---|
| different modes for different files | one call per group with `--files .claude/rules/ --how ask`, the rest last without `--files` |
| a document that the plan leaves out for its place or because there are more than 100 | `--files design/seo.md` or `--files docs/api/` |
| to leave files out for good | `--never docs/contracts/,notes.md`: a row under Never, fields that are there go |
| another mode or period for files that have the fields | `--change --files <paths> --how <mode>`, `--change --files <paths> --days 7`; 5 to 14 days, another number the user writes into `update_every` himself |
| a skill of his own for some files | `--files <paths> --how skill:<name>` |

A request for a file that stands under Never is refused: name its row, only the user changes that list. An `update_protocol` is no work of this setup.

## upgrade, enable, disable, uninstall

Run the mode with `--apply`; the request is the consent. With only a global install `disable` switches it off in this project; the global one itself needs `--scope global`, as do `enable` and `uninstall` of it. After `uninstall` say that `.claude/setup-skip.txt` keeps `/brewcode:setup-status apply` from installing it again; `install` takes that line out.

## Report

In the user's language: the table as printed, whole and with its paths; the `Left out` lines with their reasons; `KEPT`, `NO-FILE` and `Overdue now`; each `OPEN` line as a point under `Open:`. `FAIL` after `--apply`: also what it lists as changed before. After an `install` add, once: the check runs only in auto mode and bypassPermissions, never in `claude -p`, and costs about 0.15 USD per file with Sonnet; the periods stand in the first table of `freshness.md`, a change there counts for files that get their fields later. Nothing was committed.
