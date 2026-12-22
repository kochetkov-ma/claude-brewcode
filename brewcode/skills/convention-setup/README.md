# Convention setup

Reads your repository and writes three short documents to `.claude/convention/`: which file to copy for which work, how tests are built, where things live. Every row names a real file, and later sessions read the documents before they write code.

```text
/brewcode:convention-setup install
/brewcode:convention-setup install only src/billing, no rules
/brewcode:convention-setup upgrade, read the code again
/brewcode:convention-setup auto fast
```

| Mode | What it does |
|---|---|
| `status` | says which documents exist and what makes sessions read them |
| `install` | writes the documents and the rule `.claude/rules/convention.md` that loads them; with a folder named, adds rows for it. Finishes a run that was stopped |
| `upgrade` | repairs rows whose file or symbol is gone and renews the loading rule, unless you edited it; your wording stays |
| `enable`, `disable` | restores or parks the loading rule |
| `uninstall`, `purge` | removes the rule; `purge` also deletes the documents. `/brewcode:setup-status apply` then leaves the setup out, by a line in `.claude/setup-skip.txt` that `install` takes out again |

`auto` asks nothing: rules it would propose are listed in the report, not written. `fast` = one Sonnet worker, rows not checked by a second agent; `max` = the check runs on Opus.

Folders named `vendor`, `third_party`, `target`, `build`, `dist` or `generated` are not read; nor are languages the script does not know.

Run it before `/brewcode:teams-setup` and `/brewcode:superreview-setup`.

Full text: [convention-setup](https://doc-claude.brewcode.app/brewcode/skills/convention-setup/). Installation: [brewcode](../../README.md).
