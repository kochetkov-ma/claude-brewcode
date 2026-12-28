# Install a team

`<skill>` is this skill's folder, the one above `references/`. Commands run in the project root.

Give every `Agent` call `run_in_background: false`. Result says `Async agent launched successfully` -> end the turn and go on when every agent has reported. Else the call waited: go on at once; the report stands in the result or, in auto mode, in the message of the agent that the result names.

With that turn this skill's `model` and tool approval end too, so every `Agent` call below names its `model`.

## An unfinished team

If the team exists, run `verify <team>`. Agents with the line `no file` were never written, or the owner deleted them. Ask Git about each: `git log --oneline -1 -- '.claude/agents/<agent>.md*'` and `git ls-tree --name-only HEAD -- .claude/teams/<team>/team.md` both print a line -> the owner deleted it: do not write it again, its `no file` line stays, and the report names it with the two ways out, a new profile on request or deleting its row.

The others are left to do: keep `team.md`, read their domains yourself, skip steps 2 to 4 and do the rest for them only, `intent-guard` in step 6. A finished profile that names a missing file under `.claude/teams/<team>/refs/` was cut off too: have that file written. Nothing left to do: write nothing, name `upgrade` and another team name in the report.

## 1. Facts

Read the root instructions, the rules and the existing agents in `.claude/agents/` and `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/agents`. Spawn two `Explore` agents (`model: "opus"`) in one message: one for the code domains and their borders, one for tests, CI, deployment, docs and operations. Read a small repo yourself. No source code yet: install nothing and say so.

Collect per domain: its paths; files it shares with another domain; rules, limits and numbers the code does not show, each with its source file; the commands that build, test and check it. Collect for the project: where requirements, specs, plans and policy live, the planned scale, the testing and dependency policy. What nobody found is `none`, never a guess.

## 2. Roster

One agent per domain the code really has, usually 4-12; wishes in the prompt win. No two agents own the same files. Names have lowercase letters, digits and hyphens. An existing agent that covers a domain keeps it: no member for that domain. A name from the user folder is taken too, because the project agent would hide that one.

Check all names: `node "<skill>/scripts/team.mjs" owners <agent>...`. Only `FREE` names go on. `TEAM <t>`: choose another name, two teams cannot share one file. `FOREIGN` or `PARKED`: that agent keeps its name and domain.

## 3. The one question

`auto`: no question, create your roster with `intent-guard`; the names and domains go into the report as decided. No domain without an agent: write no team and say so.

The user approves only what he can read there, so the question text itself holds the roster, one line per agent: `<agent> - <domain>`, then the names you changed and why, and that outside auto mode the agents will often ask for permission. Options: create / only the core N, named in the option / change it. Show `intent-guard` as a fixed review-only member that compares what was asked with what was delivered; the user may decline it. If the project instructions name two different report folders, ask that in the same call.

## 4. Contract and roster

```bash
node "<skill>/scripts/team.mjs" init <team> --guard required --reports <dir> --apply <<'ROWS'
<agent>|<domain>|<mission>
ROWS
```

- One line per agent, without `intent-guard`: the script adds it. Keep the cells short; every agent reads this file on every task, and the profile holds the detail.
- `--guard legacy-absent` if the user declined `intent-guard`.
- `<dir>`: the report folder the project instructions name, else `.claude/reports`.

This runs before step 5, so that no profile ever points to a missing contract.

## 5. Writers

One `brewcode:agent-creator` (`model: "opus"`, for `fast` `"sonnet"`) per up to three neighbouring domains, all in one message. `<PLUGIN>` is the `Version` row of `team.md`. A model the user asked for the team goes into CONTEXT.

```text
GOAL: write the profiles <names> for team <team>. They are loaded on every task of that domain, so each line must change what the agent does.
ROLE: you own .claude/agents/{<names>}.md and .claude/teams/<team>/refs/{<names>}.md only. Others write the remaining agents now. No git, no further agents. Read with Read, change files with Write and Edit; a Bash call is one plain command without loop, variable or script, because any other stops to ask the user.
SCOPE: read <domain paths>, <rules, conventions, docs>, .claude/teams/<team>/team.md. Not team.md itself, not project code.
CONTEXT: roster <name: domain, for all agents>. Findings: <facts of these domains>.
CONSUMER: the main session picks an agent by its description; the agent works from its profile.
DONE: files follow <abs path>/references/agent-template.md; every path, command and number was checked in the repo; nothing trimmed to reach a size; version <PLUGIN>. Every profile and refs file gets the freshness fields as .claude/freshness.md says, without that file as <abs path>/../freshness-setup/references/freshness.md says. Return per file: path, description, open doubts.
```

Go on when every writer has reported. A profile that is missing gets one more writer. If that fails too, delete its row from `team.md` and say so in the report. Every writer refused by the permission mode: `remove <team> --undo --apply` if this run created the team, else leave it as it is; report that it needs auto mode, stop.

## 6. intent-guard

Skip this under `legacy-absent`. Read what belongs into the three blocks, then emit the agent; an unknown fact is `none`:

```bash
grep -E 'PROJECT_INVARIANTS_TABLE|DRIFT_EXAMPLES_TABLE|EVIDENCE_COMMANDS_BASH' "<skill>/../superreview-setup/references/slots.md"
```

```bash
PROJECT_NAME='<name>' TRACKER_LABEL='<where requirements live>' SPEC_LOCATION='<specs>' PLAN_LOCATION='<plans, board>' POLICY_LOCATION='<CLAUDE.md, rules>' \
bash "<skill>/../superreview-setup/scripts/generate.sh" emit-agent --slots <<'SLOTS'
@@ PROJECT_INVARIANTS_TABLE
<rows>
@@ DRIFT_EXAMPLES_TABLE
<rows>
@@ EVIDENCE_COMMANDS_BASH
<commands>
SLOTS
```

`INTENT_GUARD: REUSE`: the existing file stays as it is. If the command fails, stop and show its output; never write this file by hand.

## 7. Check

Run `verify <team>`, then `claude plugin validate .claude/agents`. Fix every `FAIL` except `no file` of an agent the owner deleted, and what the second command says about files of this team.

## 8. Review

Skip it if the user declined it or the size is `fast`. One `general-purpose` agent (`model: "opus"`) reads the new profiles with their `refs/`, `team.md` and the code they name, and changes nothing. Its brief has the sentence on Read and Bash from step 5. `intent-guard` and agents outside the team are not its subject. It returns, each with `path:line` and a fix:

- two agents that own the same path or share a trigger;
- a path, command or number the repo contradicts;
- a border that names no neighbour;
- a tool the domain needs and lacks, or has and must not have;
- a line that repeats `team.md` or would fit any project.

Check each finding against the file, fix the real ones with Edit in one round, then repeat step 7.

## 9. Report

Agents with domain and file, names changed, open doubts of the writers, findings left open. Tell the user to commit `.claude/agents/` and `.claude/teams/`: by Git a later `install` tells an agent he deleted from one that was never written. The agents can be used from the user's next message on, without a restart: describe a task, or name the agent.
