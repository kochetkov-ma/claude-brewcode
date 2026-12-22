# publish

Puts a file, a text or a built site on [BrewPage](https://brewpage.app) and gives you the link. Can also write the page first, update a page that is already online, or only prepare a draft. No account needed.

```text
/brewdoc:publish report.md --ttl 1
/brewdoc:publish dist/ --entry index.html
```

| Option | Meaning |
|--------|---------|
| `--ttl N` | days until the page disappears, 15 by default |
| `--entry filename` | start page of a site |
| `--delivery-mode path\|subdomain` | kind of address |
| `--state JSON` | the page saves what visitors enter ([recipe](references/page-data.md)) |
| `--domain hostname` | your own domain ([recipe](references/custom-domain.md)) |

Everybody with the link can open the page, unless you ask for a password or a public listing. The key for changing it later is saved in `.claude/brewpage-history.md`, readable only by you.

Uses the BrewPage MCP server if connected, else a bundled script that introduces itself as `ClaudeCode/6.16.1 (+https://brewpage.app)`.

Full text: [publish](https://doc-claude.brewcode.app/brewdoc/skills/publish/). Installation: [brewdoc](../../README.md). Tests: `bash brewdoc/skills/publish/tests/run.sh`.
