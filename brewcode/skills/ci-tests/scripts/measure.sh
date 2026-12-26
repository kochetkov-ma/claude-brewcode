#!/usr/bin/env bash
# measure.sh start <dir> <label> [NAME=value...] <command...> | wait <dir> <label> [seconds, 540]
# wait: rc 0 result line, 3 RUNNING, 4 DIED (never a pass), 2 bad call. CPU of daemons and containers is not in cpu=.
set -u

err() { echo "measure: $*" >&2; exit 2; }
load() { if [ -r /proc/loadavg ]; then cut -d' ' -f1 /proc/loadavg; else uptime | sed -E 's/.*load averages?: *([0-9]+)[.,]([0-9]+).*/\1.\2/'; fi; }

mode=${1:-} dir=${2:-} label=${3:-}
case "$label" in ''|*[!ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-]*) err "label needs A-Za-z0-9._-: '$label'" ;; esac
dir=$(cd -- "${dir:?}" 2>/dev/null && pwd) || err "no such folder: ${2:-}"
base="$dir/$label"
shift 3

case "$mode" in
  start)
    [ $# -gt 0 ] || err "no command"
    (set -C; : > "$base.log") 2>/dev/null || err "label already used: $label"
    # set -m: own process group, and SIGINT stays as the tests expect it; a plain background job ignores it.
    ( set -m; bash "$0" run "$dir" "$label" "$@" </dev/null >/dev/null 2>&1 & echo "$!" > "$base.pid" )
    echo "STARTED $label log=$base.log" ;;
  run)
    commit=none dirty=none
    if c=$(git rev-parse --short HEAD 2>/dev/null); then
      commit=$c dirty=no; [ -z "$(git --no-optional-locks status --porcelain)" ] || dirty=yes
    fi
    cores=$(nproc 2>/dev/null || sysctl -n hw.ncpu); before=$(load); TIMEFORMAT='%R %U %S'
    { time env -- "$@" >"$base.log" 2>&1; } 2>"$base.time"; rc=$?
    times=$(tr , . < "$base.time" | LC_ALL=C awk 'END { printf "wall=%.1f cpu=%.1f", $(1), $(2) + $(3) }')
    echo "$label rc=$rc $times load=$before->$(load) cores=$cores commit=$commit dirty=$dirty log=$base.log" > "$base.tmp"
    mv -f "$base.tmp" "$base.result" ;;
  wait)
    [ -e "$base.log" ] || err "unknown label: $label"
    limit=${1:-540}; case "$limit" in *[!0123456789]*) err "seconds: $limit" ;; esac
    pid=$(cat "$base.pid" 2>/dev/null); SECONDS=0
    while :; do
      gone=no; kill -0 "${pid:-x}" 2>/dev/null || gone=yes # asked before the result: a run may end in between
      if [ -e "$base.result" ]; then cat "$base.result"; exit 0; fi
      [ "$gone" = no ] || { echo "DIED $label group=${pid:-none} log=$base.log"; exit 4; }
      [ "$SECONDS" -lt "$limit" ] || break
      sleep 1
    done
    echo "RUNNING $label: $(tail -c 400 "$base.log" | tr '\r' '\n' | grep . | tail -n 1)"; exit 3 ;;
  *) err "usage: measure.sh start|wait <dir> <label> ..." ;;
esac
