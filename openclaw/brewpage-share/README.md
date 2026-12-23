# BrewPage Share: a link for one page or file

Your agent wrote a report, a table or a small web page, and somebody else should see it. This OpenClaw skill puts it on [BrewPage](https://brewpage.app) and gives you a link that opens in any browser. BrewPage hosts pages and files, is free and needs no account.

The skill does one thing: one text, one Markdown or HTML page, or one file becomes one link. It has no scripts of its own, only two commands that you can read in [SKILL.md](SKILL.md).

## Install

```bash
openclaw skills install @kochetkov-ma/brewpage-share
```

It needs `curl` and `jq` on macOS, Linux or WSL.

## Examples

| You say | You get |
|---|---|
| "Share `report.md` as a link." | the Markdown file as a formatted page |
| "Put `demo.html` online for 3 days, I want to show it to a client." | the HTML page as it is, with the lifetime you asked for |
| "Publish your summary of this chat as a page." | the text, saved as a file first and then published |
| "Give me a link for `slides.pdf`." | a page that shows the PDF and lets people download it |

The skill asks before it publishes:

> Publish `report.md` on brewpage.app for 3 days? Anyone with the link can open it. The owner key goes into `/home/you/brewpage-report.json`, which only you can read.

After your yes you get the link, the date on which the page ends, and the path of the receipt file.

## What it sends and what it stores

| | |
|---|---|
| Sent | the content and its file name, only to `https://brewpage.app` |
| Who can open the page | anyone who has the link; the page is unlisted and has no password |
| Lifetime | temporary: the question names it, and you can choose another one |
| Stored on your computer | one receipt file with the answer of BrewPage, readable only by you, where you want it; text from the chat is also saved as a file |
| Not used | accounts, API keys, environment variables, background processes |

The receipt file holds the owner key and a management link (`manageUrl`). Open that link in a browser to change or delete the page. Do not share or lose the file: whoever has it controls the page, and BrewPage cannot restore the key.

The agent looks for passwords, keys and personal data before it asks, and publishes nothing if it finds some. It can miss something, so look at the content yourself before you say yes.

## When you need more

The skill [brewpage-publish](https://clawhub.ai/kochetkov-ma/skills/brewpage-publish) also updates pages, publishes whole sites and builds forms that save what visitors enter.

## Who makes it

BrewPage and this skill come from the same author. The source is in the repository [claude-brewcode](https://github.com/kochetkov-ma/claude-brewcode), together with our tools for Claude Code and Codex; [brewcode.app](https://brewcode.app) shows what else we build. Something does not work? [Open an issue](https://github.com/kochetkov-ma/claude-brewcode/issues).

The source of this skill is MIT-licensed, ClawHub hands it out under MIT-0. BrewPage itself is a hosted service and not open source.
