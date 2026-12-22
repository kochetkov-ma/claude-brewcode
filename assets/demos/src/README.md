# Terminal demo GIFs

Scenario JSON -> 800 px animated Claude Code terminal GIF in `assets/demos/<name>.gif` (one Chrome page, 20 fps virtual, identical frames merged).

Published in the repository README: `superreview`, `task-board`, `text-optimize`, each from a real run at 94 columns: Claude Code 2.1.355 with Sonnet 5.6, `text-optimize` 2.1.354 with Opus 5.6. To make a new one, run the skill for real, write its scenario from that transcript, record it, and show the GIF in the README.

Record: `cd "$(mktemp -d)" && npm i playwright-core@1.64.0 --no-package-lock && node <repo>/assets/demos/src/record.mjs <name|all> [--preview <t>] [--out dir] [--keep]`
Text gates only (no Chrome, CI-safe): `node assets/demos/src/record.mjs <name|all> --check`. Needs ffmpeg, gifsicle, Chrome, JetBrains Mono. Rc 0 = every gate PASS.
Only source hashes moved (`manifest-hash` fails, `facts` pass): `node assets/demos/src/record.mjs all --rehash` renews them without a new recording. It refuses when a shown line is gone from its source, or when GIF or scenario differ from the recorded ones; then record again.

Gates: bytes (<=5 MB hard, target 2.5 MB: palette/lossy ladder), width 800, duration <=20.5 s, seam SSIM first/last >=0.985, page errors 0, no clipped rows, rows <=94 cols, no Cyrillic, banned-claim (`forbid` regexes minus `forbidAllow` strings), source-strings (engine literals found in `cc-strings.capture.txt`, a real CC 2.1.354 capture), agent-numbers (time and tokens of every agent), facts (`facts[{src,has}]` still in the real skill/agent files; stale = re-record), recorded and manifest-hash (`--check` only: GIF, scenario and sources are those of the recording).

Scenario `scenarios/<name>.json` (example: `scenarios/superreview.json`); every `at`/`until`/`doneAt` is scenario seconds:
- Top level: `name`, `duration` (<=20, last 0.6 s = end card), `meta{version,model,cwd,footer,rows}` (optional `statusLine`, `placeholder`), `chapters[{at,label}]` (bar `n/N`), `captions[{at,text}]` (first = frame 0; plain text), `events[]`, `facts[]`, `forbid[]`, `forbidAllow[]`, `layout.maxCols`, `targetBytes`.
- Every block event takes `gap` (blank rows before, default 1).
- `type {at,text,cps=16}` prompt typing; `key {at,glyph,word,hold=0.9}` keycap badge; `submit {at}` sends the last typed text to the transcript.
- `print {at,lines,reveal=0,bullet}` lines: `"text"` | `["text","dim|ok|gold|warn|err|code|b|wt"]` | `{segs:[[text,cls],..]}`; `bullet` = assistant `⏺` on line 1; `reveal` = seconds per line.
- `agents {at,items[{agent,desc,secs,tokens,doneAt,now[[t,"text"]]}],doneGap=1}` background agents: launch rows, the panel under the footer with running time and tokens, `Waiting for N background agents`, and `Agent "desc" finished · Ns` at each `doneAt`. `secs` and `tokens` are the final numbers of the run.
- `ask {at,until,lines}` an open question in place of the prompt box; the lines come from the screen of the run.
- `spin {at,until,verb,secs[from,to],tokens,doneLine}` trailing spinner row.
- `card {at,title,tiles[{label,to,dec,suffix,sub,cls}|{label,text,..}],verdict{label,text,cls},note}` one final summary card (4 tiles max, count-up, `cls` gold|ok|warn; exactly one per scenario, >=1 s on screen); `print` also takes `kv` (gold-ish `Label:` colouring; `true` = orange, or a class) and inline `[[cls|text]]` markup; `skip` takes `label` (chip text override); every `submit` needs a `key` within 0.4 s before (keycap gate).
- `hl {at,hold=1.5,match}` gold pulse on a substring; `skip {at,until,factor}` title-bar chip `⏩ Nx` (mark every compressed span; `label` holds the real time where the span shows nothing); `clear {at}` empties the screen (put it at `duration-0.6` so the loop closes).
- Show only lines of the real transcript, and list the ones that stand in the skill's files in `facts`; never claim auto-fixing, never show secrets or real hosts.
- Caption "Illustrative animation" goes in the README under the GIF, not in the GIF. The docs site shows no demos.
- Files: `shell.html` + `terminal.css` (window), `engine.js` (pure `model(S,t)` + DOM render), `manifest.json` (generated: GIF bytes/sha, scenario and source hashes, tool versions). Source hashes skip the release stamps `bump-version.sh` rewrites (`brewcode-meta:` line, frontmatter `version`/`content_version`/`generated_by`/`last_updated`), so a version bump alone never fails `manifest-hash`.
