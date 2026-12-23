**Claude Code mods.** Type `++r` before your request and Claude simplifies each significant change, has it reviewed, double-checks every finding and fixes only the confirmed ones. [Watch it in the console (GIF)](https://brewcode.app/mods/placeholders.gif) · [Prompt placeholders](https://brewcode.app/mods/placeholders/)

❗ **Update Claude Code first:** the mods need Claude Code 2.1.333 or newer. Run `claude update`, restart Claude Code (exit, run `claude`), check with `claude --version`.

**Update with Claude: paste this prompt into Claude Code**

```text
Update my brewcode plugins to __TAG__ or newer: read https://raw.githubusercontent.com/kochetkov-ma/claude-brewcode/main/UPDATE.md and follow it.
```

How to update and use it well: [UPDATE.md](https://github.com/kochetkov-ma/claude-brewcode/blob/main/UPDATE.md) · [Recommended flow](https://doc-claude.brewcode.app/recommended-flow/)

**Update by hand:** type `/brewtools:plugin-update`, then `/reload-plugins`, then `/brewcode:setup-status apply` in each project (auto mode, no questions). Without brewtools:

```bash
claude plugin marketplace update claude-brewcode
claude plugin update <name>@claude-brewcode   # once per installed plugin: brewmod-placeholders, brewmod-plan-effort, brewmod-reminders, brewcode, brewdoc, brewtools
```

**Install** (Claude Code 2.1.333 or newer), then run `/reload-plugins`. A paste-in prompt for the same commands: [Install in 30 seconds](https://github.com/kochetkov-ma/claude-brewcode#install-in-30-seconds).

```bash
claude plugin marketplace add https://github.com/kochetkov-ma/claude-brewcode
claude plugin install brewmod-placeholders@claude-brewcode   # prompt shortcuts: ++r, ++m, your own
claude plugin install brewmod-plan-effort@claude-brewcode    # higher effort while Claude plans
claude plugin install brewmod-reminders@claude-brewcode      # durable reminders that survive sessions
claude plugin install brewcode@claude-brewcode
claude plugin install brewdoc@claude-brewcode
claude plugin install brewtools@claude-brewcode
```

**Docs:** [Getting started](https://doc-claude.brewcode.app/getting-started/) · [Mods](https://doc-claude.brewcode.app/mods/overview/) · [Prompt placeholders](https://doc-claude.brewcode.app/mods/placeholders/) · [Plan-mode effort](https://doc-claude.brewcode.app/mods/plan-effort/) · [Reminders](https://doc-claude.brewcode.app/mods/reminders/) · [brewcode.app](https://brewcode.app/)
