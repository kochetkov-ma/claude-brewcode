# setup-status

Shows which brewcode setups a project has and what they need. `apply` then does all of it: installs, repairs and upgrades every setup, one after the other, without a question.

```text
/brewcode:setup-status                 the report, changes nothing
/brewcode:setup-status brewtools       setups of one plugin
/brewcode:setup-status teams-setup     one setup

/brewcode:setup-status apply           do what the report lists
/brewcode:setup-status apply fast      quickest; `apply max` = most thorough
/brewcode:setup-status apply everything except teams
```

`apply` needs auto mode (Shift+Tab) or bypassPermissions; in any other mode it starts nothing and says so, `apply anyway` runs it with Claude Code's own questions. A small project takes about 10 to 25 minutes and 2 to 8 US dollars at API prices; before it starts it names both for the setups it will run. It commits nothing.

It leaves alone what you edited, switched off or removed; only the task board replaces its rule files as one set and saves your versions first. Interrupted? Type `apply` again, it does what is left; conventions wait until the stopped run is ten minutes old, unless you add that no other session is at work.

To keep a setup out for good, add a line to `.claude/setup-skip.txt`, for example `teams-setup not needed here`; the reason is optional. A setup you remove stays out as well.

States and special lines: [setup-status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/).

For contributors: a new setup is one object in `ROSTER` of [setup-status.mjs](scripts/setup-status.mjs) and its place in `ORDER` of [apply.mjs](scripts/apply.mjs); tests: `node tests/setup-status.test.mjs`, `node tests/apply.test.mjs`.
