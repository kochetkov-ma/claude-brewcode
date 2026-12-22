# Plugin update

Updates every installed plugin and mod of the `claude-brewcode` marketplace, each in the scope where it is installed, and asks nothing.

```text
/brewtools:plugin-update
/reload-plugins
```

The report shows the versions before and after, what changed between them, commands that failed, what to run next in this project, and which plugins are new in the marketplace or have left it. The skill never installs or removes a plugin and never edits your settings.

Files that a setup wrote into your projects are not touched: run `/brewcode:setup-status apply` in each project afterwards. It upgrades them without questions.

Full text: [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/). Installation: [brewtools](../../README.md).
