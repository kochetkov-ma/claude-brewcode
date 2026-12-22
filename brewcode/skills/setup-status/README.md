# setup-status

One read-only table of all brewcode setups in a project: installed or not, outdated, broken or off, and the command that fixes each. It changes nothing.

```text
/brewcode:setup-status                 all setups
/brewcode:setup-status brewtools       setups of one plugin
/brewcode:setup-status teams-setup     one setup
```

Run the printed commands yourself, one per session, `broken` rows before `stale` ones.

States and special lines: [setup-status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/).

For contributors: a new setup is one object in `ROSTER` of [setup-status.mjs](scripts/setup-status.mjs); tests: `node tests/setup-status.test.mjs`.
