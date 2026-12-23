# plugin-update

Updates every installed plugin and mod of the `claude-brewcode` marketplace, each in the scope where it is installed, and asks nothing.

```text
/brewtools:plugin-update
/reload-plugins
```

The report shows the versions before and after, what changed between them, commands that failed, what to run next in this project, and which plugins are new in the marketplace or have left it. The skill never installs or removes a plugin and never edits your settings.

Files that a setup wrote into your projects are not touched. Upgrade them afterwards with `/brewcode:setup-status apply` in each project. It needs brewcode, and it also installs the setups you do not have yet; it names time and price first. To upgrade only one, run its own `upgrade`, for example `/brewtools:task-board-setup upgrade`.

Full text: [plugin-update](https://doc-claude.brewcode.app/brewtools/skills/plugin-update/). Installation: [brewtools](../../README.md).
