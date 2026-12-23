# publish

Puts a file, a text or a built site on [BrewPage](https://brewpage.app) and gives you the link. Can also write the page first, update a page that is already online, or only prepare a draft. No account needed.

```text
/brewdoc:publish report.md --ttl 1
/brewdoc:publish dist/ --entry index.html
/brewdoc:publish change the soup in menu.md and update the page
```

| Option | Meaning |
|--------|---------|
| `--ttl N` | days until the page disappears, 15 by default |
| `--entry filename` | start page of a site |
| `--delivery-mode path\|subdomain` | kind of address |
| `--state JSON` | the page saves what visitors enter ([recipe](references/page-data.md)) |
| `--domain hostname` | your own domain ([recipe](references/custom-domain.md)) |
| `auto` | asks nothing: link-only page, key saved in this project, the report says what was decided |

Everybody with the link can open the page unless you set a password; a public page is also listed. The first time Claude asks where to save the key for changing it later: in `.claude/brewpage-history.md`, readable only by you, or in a private folder outside the project. To keep the file in the project out of Git, the skill adds the missing lines to your `.gitignore`.

Type the command, or let Claude start it: outside auto mode it asks you first, and `claude -p` refuses that start unless your settings allow `Skill(brewdoc:publish *)`.

Needs `bash`, `curl`, `jq`, Python 3 and Node.js, for a site also `zip` and `unzip`. Uses a bundled script, or the BrewPage MCP server for a connected account and when you ask for it. The script introduces itself as `ClaudeCode/8.4.0 (+https://brewpage.app)`.

Full text: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/). Installation: [brewdoc](../../README.md). Tests: `bash brewdoc/skills/publish/tests/run.sh`.
