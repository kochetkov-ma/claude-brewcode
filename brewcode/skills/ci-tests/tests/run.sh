#!/usr/bin/env bash
# Tests of ci-tests: measure.sh never reads a broken run as a pass; references load and fit; the plan gate stands.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; readonly HERE
TMP="$(cd "$(mktemp -d)" && pwd -P)"; readonly TMP
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
cleanup() {
  for label in long tree; do bash "$HERE/scripts/measure.sh" stop "$TMP/log" "$label" >/dev/null 2>&1; done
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
# The same with a normal SIGINT: a parallel runner starts this suite with `&`, so SIGINT is ignored here and bash cannot undo it.
normal_int() { perl -e '$SIG{INT} = "DEFAULT"; exec @ARGV or exit 127' bash "$HERE/scripts/measure.sh" "$@"; }
# A zombie has ended: without an init process in the container nobody removes it.
lives() { kill -0 "$1" 2>/dev/null && ! { if [ -r "/proc/$1/stat" ]; then sed 's/.*) //' "/proc/$1/stat"; else ps -o stat= -p "$1"; fi 2>/dev/null; } | grep -q '^Z'; }
# A run whose processes ignore TERM; one has a group of its own. Stopped beside the other rows: the grace time is 10 s.
m start "$TMP/log" tree bash -c 'trap "" TERM; echo $$; bash -c "set -m; sleep 3001 & echo \$!; wait" & while :; do sleep 3002; done' >/dev/null
while [ "$(grep -c . "$TMP/log/tree.log")" -lt 2 ]; do sleep 0.1; done
m stop "$TMP/log" tree > "$TMP/stopped" &
plain() { sed -E "s#$TMP/log/##; s/(wall|cpu|load|cores)=[0-9.]+(->[0-9.]+)?/\1/g; s/group=[0-9]+/group/"; }

# label | started by | command | result line without its numbers | last line of the log
while IFS='|' read -r label by cmd want_line want_log; do
  # WHEN the command runs to its end THEN wait ends with 0 and the line carries the command's own rc
  "$by" start "$TMP/log" "$label" bash -c "$cmd" >/dev/null
  check "result $label" "0 $label $want_line log=$label.log; $want_log" "$(m wait "$TMP/log" "$label" | plain); $(tail -n 1 "$TMP/log/$label.log")"
done <<ROWS
fails|m|echo out; echo err >&2; exit 7|rc=7 wall cpu load cores commit=$sha dirty=no|err
interrupted|normal_int|echo up; kill -INT \$\$; echo ignored|rc=130 wall cpu load cores commit=$sha dirty=no|up
dirty|m|touch new; echo made|rc=0 wall cpu load cores commit=$sha dirty=no|made
after-dirty|m|echo x|rc=0 wall cpu load cores commit=$sha dirty=yes|x
ROWS

# GIVEN words with spaces and a NAME=value in front WHEN they are the command THEN they arrive whole
m start "$TMP/log" words 'V=a b' bash -c 'printf "<%s>" "$V" "$@"' _ 'c d' '*' >/dev/null; m wait "$TMP/log" words >/dev/null
check 'words whole' '<a b><c d><*>' "$(cat "$TMP/log/words.log")"

# GIVEN a busy grandchild WHEN it has ended THEN its CPU time is counted
m start "$TMP/log" busy bash -c 'bash -c "i=0; while [ \$i -lt 300000 ]; do i=\$((i + 1)); done"; true' >/dev/null
check 'cpu of children' yes "$(m wait "$TMP/log" busy | sed -E 's/.* cpu=([0-9.]+) .*/\1/' | awk '{ print ($1 > 0 ? "yes" : "no") }')"
m start "$TMP/log" idle sleep 1 >/dev/null
check 'waiting is wall, not cpu' yes "$(m wait "$TMP/log" idle | sed -E 's/.* wall=([0-9.]+) cpu=([0-9.]+) .*/\1 \2/' | awk '{ print ($1 >= 1 && $2 < $1 / 2 ? "yes" : "no: " $0) }')"

# GIVEN a run that is still going WHEN waited for, then killed THEN 3 without a result, then 4
m start "$TMP/log" long bash -c 'echo half; sleep 3000' >/dev/null
while [ ! -s "$TMP/log/long.log" ]; do sleep 0.1; done
check 'still running' '3 RUNNING long: half; no result' "$(m wait "$TMP/log" long 0); $([ -e "$TMP/log/long.result" ] || echo 'no result')"
kill -9 -- "-$(cat "$TMP/log/long.pid")"
check 'killed' '4 DIED long group log=long.log' "$(m wait "$TMP/log" long 20 | plain)"

# GIVEN a last log line whose 400 last bytes begin inside a character WHEN waited for in a UTF-8 locale THEN its end is shown
m start "$TMP/log" cyr bash -c 'for i in 1 2 3 4 5; do printf "%0100d" 0 | sed "s/0/ы/g"; done; printf "end"; exec sleep 3003' >/dev/null
while ! grep -aq end "$TMP/log/cyr.log"; do sleep 0.1; done
check 'line cut inside a character' '3 end' "$(LC_ALL=C.UTF-8 m wait "$TMP/log" cyr 0 | LC_ALL=C sed -E 's/^(.).*(...)$/\1 \2/')"
check 'stop, then wait' "0 STOPPED cyr log=cyr.log; 4 DIED cyr group log=cyr.log" "$(m stop "$TMP/log" cyr | plain); $(m wait "$TMP/log" cyr | plain)"
check 'stop of an ended run keeps its result' "0 fails rc=7 wall cpu load cores commit=$sha dirty=no log=fails.log" "$(m stop "$TMP/log" fails | plain)"
wait; alive=''; while read -r pid; do ! lives "$pid" || alive="$alive $pid"; done < "$TMP/log/tree.log"
check 'stop ends the whole tree' '0 STOPPED tree log=tree.log; alive:' "$(plain < "$TMP/stopped"); alive:$alive"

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
stop of an unknown label|stop|LOG|never
unknown verb|end|LOG|fails
ROWS

# GIVEN the loading table of SKILL.md WHEN compared with the folder THEN both name the same files, each within the limit
skill="$HERE/SKILL.md"
check 'references named and present' "$(awk -F'|' '/^\| Reference \|/ { t = 1 } t && !/^\|/ { exit } t { print $2 }' "$skill" | grep -oE '`[a-z-]+\.md`' | tr -d '`' | sort -u | paste -sd' ' -)" \
  "$(cd "$HERE/references" && find . -name '*.md' | sed 's#^\./##' | sort | paste -sd' ' -)"
check 'references over 12,000 bytes' '' "$(find "$HERE/references" -name '*.md' -size +12000c)"
check 'floating or pinned versions' '' "$(grep -rnE '@v[0-9]|:latest|@latest' "$HERE/references" "$skill")"

# GIVEN the gate WHEN the skill text is read THEN only a user starts it and only his answer to the plan starts the work
check 'user-only' 1 "$(grep -cx 'disable-model-invocation: true' "$skill")"
# The `auto` sentences of prompt-contract.md ("no question at all ... finish the work") made the model skip the plan.
gate='**The prompt sets the goals; it is never the yes.**|The yes is one thing: `Start` as the answer to the plan question|no edit, branch, commit, push, agent.|An empty, timed-out or cancelled answer is no yes.|skips only the questions of step 2|No `AskUserQuestion` tool: nobody can say yes, so print the plan'
section() { awk -v h="$1" '/^## / { p = index($0, h) == 1 } p' "$skill"; }
check 'gate in the contract, without the shared auto sentences' '6 parts, 0 shared' \
  "$(section '## Prompt contract' | grep -oF -- "$(printf '%s' "$gate" | tr '|' '\n')" | sort -u | wc -l | tr -d ' ') parts, $(section '## Prompt contract' | grep -c 'finish the work') shared"
check 'entry check before the first stage' yes "$(section '## 5. Work' | awk 'NF && !/^## /' | head -n 1 | grep -q '^Entry check: .* answered `Start` in this run\. No such answer -> back to step 4' && echo yes)"
check 'safety bullets' '- Required checks keep|- No job gets|- Critical = money,|- A red or|- Files, stashes, branches,' "$(section '## Safety' | grep '^- ' | cut -d' ' -f1-4 | paste -sd'|' -)"
check 'commands that never run' yes "$(section '## 3. Baseline' | grep -qF 'reaches a shared or production database or needs real credentials **never runs, also not after the yes**' && echo yes)"
check 'the turn stays open while agents work' yes "$(section '## Agents' | grep -qF '**Never end your turn while an agent works**' && echo yes)"
# Each filled example of plan.md fits the question tool and closes with its five lines.
examples="$(awk '/^```/ { if (p) { print size, "[" ends "]" } p = 0 } /^```text/ { p = 1; size = 0; ends = ""; next }
  p { size += length($0) + 1; if (/^(KEPT SAFE|NOT TOUCHED|DELIVERY|LIMIT|RISK)  ./) { split($0, w, "  "); ends = ends w[1] ";" } }' "$HERE/references/plan.md" | awk '$1 > 300')"
check 'examples in plan.md' '2 whole, 0 too long' "$(printf '%s\n' "$examples" | awk '/\[KEPT SAFE;NOT TOUCHED;DELIVERY;LIMIT;RISK;\]/ { ok++ } $1 > 1500 { long++ } END { print ok + 0 " whole, " long + 0 " too long" }')"

[ "$fail" -eq 0 ] && echo "ci-tests: $n passed"
exit "$fail"
