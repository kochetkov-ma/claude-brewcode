# text-human

Rewrites text that sounds like a chatbot or an advertisement so that it reads as if a person wrote it, in English and Russian. It adds no facts, and it leaves links, code, numbers, names and quotes letter for letter.

| Type | What you get |
|---|---|
| `/brewtools:text-human README.md` | the file, edited in place |
| `/brewtools:text-human preview docs/guide.md` | the new text, printed only |
| `/brewtools:text-human make this reply sound natural: <text>` | the new text, printed |

It takes text, a file, a folder or a commit. Files are edited in place, and Git is the undo: for a file with changes that Git does not hold it asks first; with `auto` it asks nothing and only prints that rewrite. If nothing sounds artificial, nothing changes.

A rewritten personal chat reply gets a few harmless typos; `--no-typos` switches them off, `--typos` switches them on for posts and mails. Documentation, commits and code never get one.

Full text: [text-human](https://doc-claude.brewcode.app/brewtools/skills/text-human/). Installation: [brewtools](../../README.md).
