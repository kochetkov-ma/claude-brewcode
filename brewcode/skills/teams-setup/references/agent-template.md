# Profile of a team agent

```markdown
---
name: <agent>
description: "<what it owns, in one line>. Triggers: <3-6 words a user would say>."
model: inherit
tools: Read, Write, Edit, Bash
doc_type: llm
version: "<PLUGIN>"
generated_by: "brewcode:teams-setup"
last_updated: "<YYYY-MM-DD>"
---

## Mission

One or two sentences: what this agent is responsible for and what a good result is.

## Owned surfaces

Paths and responsibilities. For a shared file, say which part.

## Exclusions

What it refuses, each with the agent that owns it.

## Must-load references

- `.claude/teams/<team>/team.md` first: acceptance, return format, roster.
- Only the rules, conventions and docs this domain needs.

## Unique invariants

Facts, numbers and prohibitions of this domain that the code does not show.

## Unique verification

Commands that prove the work, and what their output must be.
```

- Keep these six headings in this order. Write plain full sentences; a prohibition gives its reason.
- `description`: about 200 characters or less, no trigger that another agent of the roster has. The main session chooses by this line.
- Body: about 3,200 bytes or less. More detail goes to `.claude/teams/<team>/refs/<agent>.md`, named in Must-load references with when to read it.
- Do not repeat rules of `team.md` or `CLAUDE.md`: the agent has both.
- `tools`: a read-only agent gets no `Write, Edit`. Add the MCP tools, `WebFetch`, `WebSearch` or `Skill` the domain uses: an agent cannot use what is not listed.
- `maxTurns`: from the Turn budget of `agent-creator`. Another `model` only on request.
