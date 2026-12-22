# Convention setup

Reads your repository and writes three short documents to `.claude/convention/`: which file to copy for which work, how tests are built, where things live. Every row names a real file, and later sessions read the documents before they write code.

```text
/brewcode:convention-setup install
/brewcode:convention-setup install only src/billing, no rules
/brewcode:convention-setup upgrade, read the code again
```

| Mode | What it does |
|---|---|
| `status` | says which documents exist and what makes sessions read them |
| `install` | writes the documents and the rule `.claude/rules/convention.md` that loads them |
| `upgrade` | repairs rows whose file or symbol is gone; your wording stays |
| `enable`, `disable` | restores or parks the loading rule |
| `uninstall`, `purge` | removes the rule; `purge` also deletes the documents |

Run it before `/brewcode:teams-setup` and `/brewcode:superreview-setup`.

Full text: [convention-setup](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/). Installation: [brewcode](../../README.md).
