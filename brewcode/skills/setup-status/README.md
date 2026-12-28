# setup-status

Shows which brewcode setups a project has and what they need. `apply` then does all of it, one after the other, without a question: it installs, repairs and upgrades the setups of all brewcode plugins you have installed. Needs Node.js 20 or newer.

| You type | What happens |
|---|---|
| `/brewcode:setup-status` | the report, changes nothing |
| `/brewcode:setup-status brewtools`, `/brewcode:setup-status teams-setup` | the report for one plugin or one setup |
| `/brewcode:setup-status apply` | does what the report lists |
| `/brewcode:setup-status apply fast` | quickest; `apply max` is the most thorough |
| `/brewcode:setup-status apply everything except teams` | your own words work, in any language |

`apply` needs auto mode (Shift+Tab) or bypassPermissions; `apply anyway` runs it in any other mode, with Claude Code's own questions. About 13 minutes and 3 US dollars at API prices in a project of up to 300 files, 40 minutes and 19 dollars at 700; `fast` is cheaper ([Time and price](https://doc-claude.brewcode.app/brewcode/skills/setup-status/#time-and-price)). Before it starts it names both for the setups it will run. It commits nothing.

One of the setups goes on working by itself: after [freshness-setup](https://doc-claude.brewcode.app/brewcode/skills/freshness-setup/) Claude corrects outdated instruction files after long tasks, without asking, and that costs tokens. `apply everything except freshness` leaves it out.

It leaves alone what you edited, switched off or removed; only the task board replaces its rule files as one set and saves your versions first. Interrupted? Type `apply` again, it does what is left.

To keep a setup out for good, add a line to `.claude/setup-skip.txt`, for example `teams-setup not needed here`; the reason is optional. A setup you remove stays out as well.

Full text: [setup-status](https://doc-claude.brewcode.app/brewcode/skills/setup-status/). Installation: [brewcode](../../README.md).
