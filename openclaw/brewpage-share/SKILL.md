---
name: brewpage-share
description: "Publish one text, Markdown or HTML page, or one file on brewpage.app and get a link to share. Asks first, no account needed. Use for: share this as a link."
version: 1.0.0
homepage: https://brewpage.app
user-invocable: true
metadata: {"openclaw": {"requires": {"bins": ["curl", "jq"]}}}
license: MIT
---

## Prompt contract

The request is free text in any language: take the content, the lifetime and the receipt file from it.
Publish only when the user asked to put this content online, and only after a yes to the question in step 3. A request that already names the content and the receipt file and says "do not ask" is that yes.
`auto` alone, or nobody there to answer -> publish nothing and list what is missing under `Open:`.

Start the final report with one line in the user's language: `<content>: <lifetime>, <receipt file>`.

## What publishing does

- It sends the content and its file name to `https://brewpage.app`, a public web host, and to no other address.
- Anyone who has the link can open the page. It is unlisted: not in the BrewPage gallery, no password.
- BrewPage deletes the page when its lifetime ends: 15 days, or 1 to 30 days if the user names a number. No number named is no open question, take 15.
- The answer of BrewPage holds the link, an owner key and a management link. Whoever has the key or the management link can change or delete the page, and BrewPage cannot restore them. The command writes this answer to one receipt file that only the user's account can read. The skill stores nothing else, except a text file from step 1.

## Steps

1. **Content:** exactly one file. For text from the chat, save it unchanged with the file-writing tool as a new `.md`, `.html` or `.txt` file in the workspace folder, never over an existing file. Never put content into a shell command.
2. **Check:** read the content. If it holds a password, a key, a token or personal data, publish nothing, say where it stands and wait for a clean version. If you cannot read the format, say so in the question.
3. **Ask once:** "Publish `<file>` on brewpage.app for `<days>` days? Anyone with the link can open it. The owner key goes into `<receipt>`, which only you can read." Suggest a new file in the user's home folder, outside every project, such as `brewpage-<name>-<date>.json`. No yes: publish nothing.
4. **Publish:** fill the three slots and run this one command. Both paths are absolute. If a path holds a quote mark, a backslash or a line break, ask for another name.

   ```bash
   (umask 077 && set -C && curl -q -sS --connect-timeout 10 --max-time 300 -A "OpenClawShare/1.0.0 (+https://brewpage.app)" -F 'file=@"{file}"' 'https://brewpage.app/api/files?ttl={days}&verbatim=true' > '{receipt}')
   ```

   `set -C` keeps an existing file: the command then stops before it sends anything, so choose a new receipt name.
5. **Read the result** with this command only. Never open or print the receipt: it holds the owner key.

   ```bash
   jq '{link, expiresAt, message}' '{receipt}'
   ```

6. **Report** what the receipt says:
   - A `link`: give it unchanged, with the expiry date, who can open it, and the path of the receipt. To change or delete the page, the user opens the `manageUrl` from the receipt in a browser. The link is the proof, do not fetch it.
   - A `message` without a `link`: BrewPage refused, nothing was published. Report the message.
   - `curl: (6)` or `curl: (7)`: no connection, nothing was sent.
   - Any other error, or an empty receipt: the page may exist without a known link. Say so and do not send it again.

Not part of this skill: updates, folders and sites, forms, passwords, public listing. The skill [brewpage-publish](https://clawhub.ai/kochetkov-ma/skills/brewpage-publish) does these.
