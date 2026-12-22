# Skill review

> verified_on: 2.1.355

Review the skill at `{SKILL_PATH}`: read `SKILL.md` and every file under `references/`, `scripts/` and `tests/`.
`validate-skill.sh` already judges contract section, report line, mode table, fence spelling and the frontmatter values, `claude plugin validate <skills folder>` whether the frontmatter parses. Check what they cannot:

1. The skill carries exactly what its row in the first table of `prompt-contract.md` asks for. A skill that writes only through `Bash` and has no contract passes the validator.
2. Every mode that deletes or overwrites the user's own content is marked `yes, destructive`.
3. `description` says what the skill does; a model-invoked skill also says when to use it.
4. Every step changes what the model does, and stands once.
5. Every file named in `SKILL.md` exists. The skill's own files are addressed through `${CLAUDE_SKILL_DIR}`, never by an absolute path.
6. A reference is loaded by the mode that needs it, with a stop on "not found".
7. A shell fence keeps the exit code of the command it judges (`tee`, `tail` or `; echo` behind it hides a failure), has a shape that its `allowed-tools` rule lets through (`execution-model.md` Tool pre-approval) and passes every row of Executable Bash in `design-patterns.md`.
8. No secrets anywhere. No prompt text in shell except through the heredoc of `prompt-contract.md`, and no `eval` on external data.
9. No step reads a subagent's report before it is there: Execution modes in `agent-context-and-execution.md`.
10. Compared with the previous version, the size grew only with a new behaviour you can name.

## Severity

| Severity | Meaning | Action |
|---|---|---|
| critical | broken, a security risk, or does not start | must fix before use |
| major | a required part is missing or a mode misbehaves | should fix |
| minor | works, but not well | fix when convenient |
| nit | style | optional |

## Report

Each finding names the file relative to the skill folder, the line, and the text that proves it. Suggest only a fix you checked against the current file.

```markdown
## Review: {SKILL_NAME}

Verdict: FAIL (any critical) | PASS WITH ISSUES (any major) | PASS
Findings: N critical, N major, N minor, N nit

| # | Category | Severity | File | Line | Issue | Suggestion |
|---|---|---|---|---|---|---|
| 1 | Paths | critical | scripts/run.sh | 12 | hardcoded `/home/user` path | use `${CLAUDE_SKILL_DIR}` |
```
