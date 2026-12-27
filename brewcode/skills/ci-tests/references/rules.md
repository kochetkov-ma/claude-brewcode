# Rules that keep it this way

Checked 2026-12-27.

Without them the suite grows back and CI gets slow again: the next session copies old habits. The result of this step is short: a doctrine in the main instruction file, its details in **one** home, and no line elsewhere that says the opposite. Write what this run decided and proved, not general wisdom.

## 1. Find what is there: before the plan

Rules on tests, CI and versions stand in main files, rules, conventions, agents, skills and documents for people. Ask Git, not `rg`: an ignore list often hides `.claude/`.

```bash
git -c core.quotePath=false grep -c -i -E '(^|[^a-z])(test(s|ed|ing)?|CI|coverage|flaky|workflows?|pin(s|ned|ning)?|versions?)([^a-z]|$)' -- '*CLAUDE.md' '*AGENTS.md' '*GEMINI.md' '*.claude/*.md' '*.codex/*.md' '*.codex/*.toml' '*.agents/*.md' '*.cursor/*' '.cursorrules' '.github/*.md' '*CONTRIBUTING*' 'README.md' 'docs/*.md' 'docs/*.rst' 'docs/*.adoc' ':!*.claude/features/*' ':!*.claude/reports/*' | sort -t: -k2 -nr | head -100
```

100 lines = cut off: run it per folder. Rules in another language: add its words. It does not show links and files that Git does not have: `ls -la CLAUDE.md AGENTS.md GEMINI.md .claude`. Read the files with the most hits, the main file, and whatever they link to. Note for the plan: the home of each topic, how it is loaded, copies, lines that say the opposite of the chosen direction (a floor such as "at least 255 tests", "cover all edge cases", "two tests per change", "minimal tests" when more are wanted).

## 2. The home: edit where such rules already stand

First row that fits, for each topic (tests, CI, versions) on its own:

| The project has | Home |
|---|---|
| a file that says which tests to write, or how | that file: a section `What earns a test` near its top, or the one it has, rewritten. `.claude/convention/testing-conventions.md` counts; its setup keeps the section |
| a file on CI, deployment or versions, a table of things to avoid | that file, in its form and numbering |
| several files with parts of the topic | the one that fits the line; the others keep their part and lose the copy |
| nothing, and under about 20 tests after this run | only the lines in the main file, without the sentence on `<home>`; for "fewer" also "same steps, other data = a row" |
| nothing | one new file `.claude/rules/tests-and-ci.md`, sections only for what is needed. Git has no file under `.claude/`: `docs/tests-and-ci.md` |

- A new rule file gets `paths:` in its frontmatter with **every** folder that holds tests, `.github/workflows/**` or its counterpart, and the manifests; compare them with the list of test files. An existing `paths:` that misses a test tree is repaired. It is loaded only when such a file is read, so the main file names it as well.
- Main file = what is loaded in every session: `CLAUDE.md`, `AGENTS.md`, or both when neither includes the other. A link or an `@AGENTS.md` line: only the target. No main file: a new `CLAUDE.md`, if the plan names it.
- An existing file that Git does not have (`git ls-files '<path>'` prints nothing): change nothing there, put the finished lines under `Open:`. Never touch `~/.claude` or another profile; a project that relies on rules there gets its own line.

## 3. What is adequate here

A number copied from another project is wrong. The referee judges by this project: what this run deleted and why, the list of losses, tests added per change in the last months, the cost of a fault.

| Project | Sentence |
|---|---|
| money, health, data of many clients | each rule in <critical areas>: a row per branch and both sides of each limit; elsewhere one test per behavior |
| service or app | one test per behavior at the lowest level that proves it, one case per entry point |
| library, public API | the public contract as tables; nothing on internals |
| tool, prototype | one test per main use, one per past bug |

No target number of tests and no percentage in a rule: it ages, and a floor makes models write filler.

## 4. The main file: two or three lines

Beside its test commands, else as a section `Tests and CI`. What the main file already says (a command, a place, a home) is changed there, never said a second time. The direction the user chose, the commands, the home:

- **Fewer:** "Few tests: each alone protects a behavior or a past bug. Before you change a test, a CI job or a version, read `<home>`."
- **Keep:** "All behaviors stay tested and the suite stays fast: new tests stand at the lowest level that proves them and use the shared setup. Before ... read `<home>`."
- **More:** "A change in <critical areas> brings a test that was red once. Before ... read `<home>`."
- **CI only:** nothing on how many tests: "Before you change a CI job or a version, read `<home>`."
- **Always:** "`make test` before each push. `make test-heavy` (load, browser): only on your machine, before a release and after changes in `db/`." What CI runs and what it does not. When a command is due: as the project does it today or the prompt says, never stricter.

## 5. The home: at most 15 lines

Take only lines that hold here and that a model would get wrong without them; fill in the real names. One line each. "Always" holds also for a topic this run did not change, unless the line stands there already.

| Topic | Line | Write it if |
|---|---|---|
| Tests | "Earns its place if you can finish: fails alone when ..." with the sentence of section 3 | tests were cut or written |
| | "Few tests, not fewer checks in the code: it still refuses values out of range, and one row proves it." | fewer |
| | "Behavior changed: change its test. Behavior gone: delete its test in the same change." | always, unless CI only |
| | "Same steps, other data = a row of the existing table. One row per branch and per side of a limit, no cross product." | fewer, more |
| | "Not tested: the framework, mocks, constants, log lines, exact wording." | such tests were there |
| | "Setup: `<fixture>`. No own database, container, migration, fixed port or sleep." | this run made or found a shared setup |
| | "Critical: <areas>. A test there goes only after you broke the rule and saw another one red." | always, unless CI only |
| | "Red or flaky: find the cause. No retry, skip, longer limit or weaker assert." | always, unless CI only |
| | "Slow (over <n> s after a try to speed it up) -> `<slow command>`, in the same change." | slow tests have a place |
| CI | "A new job stands beside the longest chain and waits only for files it uses." | CI was changed |
| | "Tests in CI: <what>. Never add <what was moved out>." | the user chose the place |
| | "Names of required checks stay." | there are required checks |
| Versions | "Exact versions; actions by commit SHA with the version as comment; no `latest`, no branch." | the project pins so, or does since this run; in the form it uses, without forbidding a stricter one. A bare major tag of an action moves, it is not exact: `Open:` |
| | "Raise: look the number up in its registry, one kind per commit, before other changes; names and number of tests stay the same." | always, if the project has CI or a manifest |
| | "The version of <X> stands in <files>: change all in one commit." | it stands in several places |

- When versions are raised and by whom: only what the project does (a bot, each release) or the prompt says; else `Open:`.
- No version number, count, duration of today, date or history of this run. A limit the user agreed on may stand.
- Each line in the language and form of its file. A second run rewrites these lines, it adds none beside them.

## 6. Agents, skills, documents

Agents get the main file anyway, so most need nothing. Change only:

- **says the opposite**, or names a command, test or job that is gone: correct it;
- **carries a copy** of a rule: replace it with "Tests: `<home>`"; rules only this agent needs stay;
- **writes tests** and does not name the home: that one line;
- **reviews changes** (review agent, review skill, checklist): one check: "A new test that protects nothing of its own is a finding (`<home>`)". Direction "more": "A change in <critical areas> without a test ...".

A stamp line (`brewcode-meta`, `generated_by`, "generated by") stays as it is; a file that a generator overwrites is changed at its source.

## 7. How

1. **Referee** (`SKILL.md`, Agents), started together with the breaker; you write when both have reported (a guard the breaker found lost may change a line), the reader comes after that. No referee: you do its work. It returns per topic the home, the finished lines each with the fact behind it, and `file:line | old | new` for section 6. You write; it changes nothing.
2. Edit and Write below `.claude/` ask the user each time: every file there goes through `put.sh`, also a `.txt`. Copy the worktree's file into the log folder, edit the copy, then one command per file. `cd` stands in the same call: a worktree lies outside the project, so the next call starts in the old checkout and would write there.

```bash
cd '<worktree>' && bash "${CLAUDE_SKILL_DIR}/scripts/put.sh" '.claude/rules/tests-and-ci.md' < '<log folder>/tests-and-ci.md'
```

   Other files with Edit. `IGNORED by git` and other files there are tracked: `git add -f` that file. A `.claude/` in a subfolder: `cd` into that folder. Refused as a link: write its target. Refused otherwise: put the finished text under `Open:`.
3. Compress: each sentence stands in one file, elsewhere only its path. A line that repeats another, or that every model knows, goes. The main file grows by at most 3 lines, all files together by at most 20; where rules stood before they should shrink.
4. One commit of its own, what the reader corrects included (`proof.md` 4).

## 8. Only the rules

"Only write the rules" (the suite was cleaned earlier): no run of a suite, before or after, no install; only the project's own check of its instruction files. NOW = the number of tests and CI jobs from files, one stage: the referee, your edits, the reader as proof (`proof.md`, end of 4), then `proof.md` 11. Direction by the prompt and the last changes to tests and CI in Git, else question 1. The plan is asked all the same.
