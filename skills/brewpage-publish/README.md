# BrewPage Publish: turn a file, a page or a site into a link

Your agent wrote a report, a web page or a small site, and somebody else should see it. This skill puts it on [BrewPage](https://brewpage.app) and gives you a link that opens in any browser. It can also change a page later under the same address, and build a form that keeps what visitors enter. BrewPage is free and needs no account.

You use Claude Code? The plugin [brewdoc](https://doc-claude.brewcode.app/brewdoc/skills/publish/) has the same skill as `/brewdoc:publish`. This folder is for every other agent that loads skills.

## Install

Copy the whole folder into the skills folder of your agent. For Claude Code without the plugin:

```bash
git clone --depth 1 https://github.com/kochetkov-ma/claude-brewcode.git
mkdir -p ~/.claude/skills
cp -R claude-brewcode/skills/brewpage-publish ~/.claude/skills/
```

It runs on macOS, Linux and WSL and needs `bash`, `curl`, `jq`, Python 3 and Node.js, for a site also `zip` and `unzip`.

## Examples

| You say | You get |
|---|---|
| "Publish `report.md` for 3 days." | the Markdown file as a formatted page |
| "Create and publish a landing page for my workshop." | a new page, written and published |
| "Publish `./dist` as a site." | the whole folder under an address of its own |
| "Publish an RSVP page that saves the answers." | a page with a form; you read the answers in its Data tab |
| "Update `<link>` with `report-v2.md`." | the new content under the same link |
| "Prepare a draft of this page, local only." | a file on your computer, nothing is sent |

The first time the skill asks where to keep the owner key, and it publishes nothing before you answer. Then you get the link, who can open it and when it disappears.

If your agent has slash commands, `/brewpage-publish report.md --ttl 3` works too. With `auto` in the request it asks nothing: only people with the link can open the page, the key is saved in the project, and the report lists what was decided for you.

## Who can open it, and for how long

- **Only with the link** is the default. Whoever has the link can open the page, unless you ask for a password.
- **Public** pages, sites and files appear in the BrewPage gallery and in search engines. Say "public" to get this.
- A page lives 15 days if you say nothing; `--ttl` asks for another number of days. The answer names the real end.

The size limits of today:

```bash
curl -s --connect-timeout 10 --max-time 300 -A "ClaudeCode/8.4.1 (+https://brewpage.app)" https://brewpage.app/api/limits
```

## What it sends and what it stores

| | |
|---|---|
| Sent | the content you name, only to `https://brewpage.app` |
| Never sent | files with names such as `.env` or `credentials.json`; from a folder also no hidden files, dependencies or symlinks |
| Asked first | other files with a suspicious name such as `secrets.json`, alone or in a folder or ZIP: you see the names and decide |
| Stored | the owner key in `.claude/brewpage-history.md`, readable only by you; the skill adds the file to `.gitignore` if Git does not ignore it yet. Or in a private folder outside the project, if you say so |

Do not share or lose the owner key: whoever has it can change and delete your pages. If your agent is connected to the [BrewPage MCP server](https://github.com/kochetkov-ma/claude-brewcode/tree/main/mcp/brewpage) and signed in, a page can belong to your account instead. Without sign-in, publishing through that server can show the owner key and the private management link in the conversation: do not share that conversation.

The skill cannot see every secret. Look at the content yourself before you publish it.

## More

- [All options and content types](references/publishing.md)
- [Owner key, several owners, recovery](references/ownership.md)
- [Forms, polls and votes](references/page-data.md)
- [Your own domain](references/custom-domain.md)
- [Manual with examples](https://doc-claude.brewcode.app/brewdoc/skills/publish/)

The source is part of [claude-brewcode](https://github.com/kochetkov-ma/claude-brewcode). Something does not work? [Open an issue](https://github.com/kochetkov-ma/claude-brewcode/issues).

## License

The skill is MIT-licensed. BrewPage itself is a hosted service and not open source.
