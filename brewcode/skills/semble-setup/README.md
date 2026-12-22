# semble-setup

Code search by meaning for one project: "where do we retry failed webhooks" finds the code even if none of these words occur in it. Sets up the MCP server `semble_code` ([semble](https://pypi.org/project/semble/), exact version) in files you commit, so every clone has it.

```text
/brewcode:semble-setup install
```

Needs `uv`. Afterwards commit the changed files and start a new session.

| Mode | What it does |
|---|---|
| `status` (default) | says whether the search works here and which command fixes it |
| `install` | adds what is missing, then runs one real search |
| `upgrade` | repairs the server entry and files nobody edited |
| `enable`, `disable` | on or off for this project, files stay |
| `uninstall` | removes all of it and this project's index |

Full documentation: [semble-setup](https://doc-claude.brewcode.app/brewcode/skills/semble-setup/). License: MIT.
