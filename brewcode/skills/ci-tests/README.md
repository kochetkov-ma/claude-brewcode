# ci-tests

Makes CI and tests faster, leaner or more thorough: you say which. It measures first, shows a plan with the numbers of your project, and changes nothing before you answer `Start`. Works with the tools your project already has, in any stack.

| Example | What it does |
|---|---|
| `/brewcode:ci-tests` | asks for the goal, then measures and plans |
| `/brewcode:ci-tests faster CI, keep every test` | shared setup, CI graph, caches; no test deleted |
| `/brewcode:ci-tests fewer tests, slow ones local` | cuts copies and tests of nothing; another agent breaks the code to prove that the rest still notices |
| `/brewcode:ci-tests more tests for billing` | tests for the riskiest gaps; each one fails once when its rule is broken |

Only `Start` begins the work: not `auto`, which skips the questions about the goal, and no "do not ask" in the prompt. In `claude -p` you get the plan and nothing is changed.
The limit is 8 agents, and 3 hours for the work before the proof, unless you name another. After its first agent has reported, Claude Code may ask for permissions again, least in auto mode. It delivers as far as you choose: branch, pull request, merge or release.

Full text: [ci-tests](https://doc-claude.brewcode.app/brewcode/skills/ci-tests/). Installation: [brewcode](../../README.md).
