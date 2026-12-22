---
name: "c"
description: "Clean up: remove what this work left behind and prove that it is merged and closed"
insert: context
order: 50
header: "User typed `{token}` — Clean-up is due for this work:"
---
[DIRECTIVE: CLEAN UP AFTER YOURSELF]
Once the work is done (now, if it is) remove everything you and your agents left behind and prove that all is closed. In Plan mode change nothing: make this the plan's last step, naming what the plan will create.
Only your own things from this work, by exact name; no `prune`, no wildcard over shared places. Unsure whose it is: leave it and name it. Project rules win.
1) Remove: temp files and folders, background processes, timers; containers, volumes and networks you started; images you pulled or built only for this; extra builds; your temporary reports, unless they are still needed or an instruction keeps them.
2) Git: the work is merged into the main branch and visible on the remote. Only then delete the worktree, the local branch and the remote branch. Not merged: finish that first; not possible or not allowed: keep them and say why.
3) Close: the task on the project's board, archived as the board does it; the pull request; the issue, with a comment on the result and a link.
4) Check, never assume: git status, worktrees, branches here and on the remote, open PRs and issues of this work, containers, processes.
Report briefly: removed, closed, kept and why.
