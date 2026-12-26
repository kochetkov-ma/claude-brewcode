#!/usr/bin/env bash
# Tests of ci-tests: measure.sh never reads a broken run as a pass; references load and fit; the plan gate stands.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; readonly HERE
TMP="$(cd "$(mktemp -d)" && pwd -P)"; readonly TMP
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
# Only the run a test left alive is ended: the number of a finished one may belong to somebody else.
cleanup() {
  [ ! -s "$TMP/log/long.pid" ] || [ -n "${killed:-}" ] || kill -9 -- "-$(cat "$TMP/log/long.pid")" 2>/dev/null
  case "$TMP" in "${TMPDIR:-/tmp}"*|/tmp/*|/private/*) rm -rf -- "$TMP" ;; esac
}
trap cleanup EXIT
fail=0; n=0
check() { # name, want, got
  n=$((n + 1)); [ "$2" = "$3" ] || { printf 'FAIL %s\n  want %s\n  got  %s\n' "$1" "$2" "$3"; fail=1; }
}

# GIVEN a repository with one commit and a log folder
mkdir "$TMP/log" "$TMP/repo"; cd "$TMP/repo" || exit 1
git init -q . && git -c user.name=t -c user.email=t@t commit -q --allow-empty -m one || exit 1
sha=$(git rev-parse --short HEAD)
m() { local out rc; out=$(bash "$HERE/scripts/measure.sh" "$@" 2>/dev/null); rc=$?; echo "$rc $out"; }
plain() { sed -E "s#$TMP/log/##; s/(wall|cpu|load|cores)=[0-9.]+(->[0-9.]+)?/\1/g; s/group=[0-9]+/group/"; }

# label | command | result line without its numbers | last line of the log
while IFS='|' read -r label cmd want_line want_log; do
  # WHEN the command runs to its end THEN wait ends with 0 and the line carries the command's own rc
  m start "$TMP/log" "$label" bash -c "$cmd" >/dev/null
  check "result $label" "0 $label $want_line log=$label.log; $want_log" "$(m wait "$TMP/log" "$label" | plain); $(tail -n 1 "$TMP/log/$label.log")"
done <<ROWS
fails|echo out; echo err >&2; exit 7|rc=7 wall cpu load cores commit=$sha dirty=no|err
interrupted|echo up; kill -INT \$\$; echo ignored|rc=130 wall cpu load cores commit=$sha dirty=no|up
dirty|touch new; echo made|rc=0 wall cpu load cores commit=$sha dirty=no|made
after-dirty|echo x|rc=0 wall cpu load cores commit=$sha dirty=yes|x
ROWS

# GIVEN words with spaces and a NAME=value in front WHEN they are the command THEN they arrive whole
m start "$TMP/log" words 'V=a b' bash -c 'printf "<%s>" "$V" "$@"' _ 'c d' '*' >/dev/null; m wait "$TMP/log" words >/dev/null
check 'words whole' '<a b><c d><*>' "$(cat "$TMP/log/words.log")"

# GIVEN a busy grandchild WHEN it has ended THEN its CPU time is counted
m start "$TMP/log" busy bash -c 'bash -c "i=0; while [ \$i -lt 300000 ]; do i=\$((i + 1)); done"; true' >/dev/null
check 'cpu of children' yes "$(m wait "$TMP/log" busy | sed -E 's/.* cpu=([0-9.]+) .*/\1/' | awk '{ print ($1 > 0 ? "yes" : "no") }')"

# GIVEN a run that is still going WHEN waited for, then killed THEN 3 without a result, then 4
m start "$TMP/log" long bash -c 'echo half; sleep 3000' >/dev/null
while [ ! -s "$TMP/log/long.log" ]; do sleep 0.1; done
check 'still running' '3 RUNNING long: half; no result' "$(m wait "$TMP/log" long 0); $([ -e "$TMP/log/long.result" ] || echo 'no result')"
kill -9 -- "-$(cat "$TMP/log/long.pid")"; killed=yes
check 'killed' '4 DIED long group log=long.log' "$(m wait "$TMP/log" long 20 | plain)"

# name | arguments of a bad call; each ends with rc 2 and prints nothing
while IFS='|' read -r name a b c d; do
  check "bad call: $name" '2 ' "$(m "$a" "${b/LOG/$TMP/log}" ${c:+"$c"} ${d:+"$d"})"
done <<'ROWS'
label twice|start|LOG|fails|true
slash in the label|start|LOG|a/b|true
accent in the label|start|LOG|é|true
no command|start|LOG|empty
no such folder|start|LOG/none|x|true
unknown label|wait|LOG|never
seconds are no number|wait|LOG|fails|1m
unknown verb|stop|LOG|fails
ROWS

# GIVEN the loading table of SKILL.md WHEN compared with the folder THEN both name the same files, each within the limit
skill="$HERE/SKILL.md"
check 'references named and present' "$(awk '/^\| Reference \|/ { t = 1 } t && !/^\|/ { exit } t' "$skill" | grep -oE '`[a-z-]+\.md`' | tr -d '`' | sort -u | paste -sd' ' -)" \
  "$(cd "$HERE/references" && find . -name '*.md' | sed 's#^\./##' | sort | paste -sd' ' -)"
check 'references over 12,000 bytes' '' "$(find "$HERE/references" -name '*.md' -size +12000c)"
check 'floating or pinned versions' '' "$(grep -rnE '@v[0-9]|:latest|@latest' "$HERE/references" "$skill")"

# GIVEN the gate WHEN the skill text is read THEN only a user starts it and only his answer to the plan starts the work
check 'user-only' 1 "$(grep -cx 'disable-model-invocation: true' "$skill")"
# The `auto` sentences of prompt-contract.md ("no question at all ... finish the work") made the model skip the plan.
gate='**The prompt sets the goals; it is never the yes.**|The yes is one thing: `Start` as the answer to the plan question|no edit, branch, commit, push, agent.|No `AskUserQuestion` tool: nobody can say yes, so print the plan'
section() { awk -v h="$1" '/^## / { p = index($0, h) == 1 } p' "$skill"; }
check 'gate in the contract, without the shared auto sentences' '4 parts, 0 shared' \
  "$(section '## Prompt contract' | grep -oF -- "$(printf '%s' "$gate" | tr '|' '\n')" | sort -u | wc -l | tr -d ' ') parts, $(section '## Prompt contract' | grep -c 'finish the work') shared"
check 'entry check before the first stage' yes "$(section '## 5. Work' | awk 'NF && !/^## /' | head -n 1 | grep -q '^Entry check: .* answered `Start` in this run\. No such answer -> back to step 4' && echo yes)"
# Each filled example of plan.md fits the question tool and closes with its five lines.
examples="$(awk '/^```/ { if (p) { print size, "[" ends "]" } p = 0 } /^```text/ { p = 1; size = 0; ends = ""; next }
  p { size += length($0) + 1; if (/^(KEPT SAFE|NOT TOUCHED|DELIVERY|LIMIT|RISK)  ./) { split($0, w, "  "); ends = ends w[1] ";" } }' "$HERE/references/plan.md" | awk '$1 > 300')"
check 'examples in plan.md' '2 whole, 0 too long' "$(printf '%s\n' "$examples" | awk '/\[KEPT SAFE;NOT TOUCHED;DELIVERY;LIMIT;RISK;\]/ { ok++ } $1 > 1500 { long++ } END { print ok + 0 " whole, " long + 0 " too long" }')"

[ "$fail" -eq 0 ] && echo "ci-tests: $n passed"
exit "$fail"
