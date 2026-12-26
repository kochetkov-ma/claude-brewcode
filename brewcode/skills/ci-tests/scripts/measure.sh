#!/usr/bin/env bash
# measure.sh start <dir> <label> [NAME=value...] <command...> | wait <dir> <label> [seconds, 540] | stop <dir> <label>
# wait: rc 0 result line, 3 RUNNING, 4 DIED (never a pass), 2 bad call. stop: rc 0 all ended, 1 some left. cpu= lacks daemons, containers.
set -u

err() { echo "measure: $*" >&2; exit 2; }
# pid, parent, group, state of every process; /proc because small images have no ps.
procs() {
  if [ -r /proc/self/stat ]; then cat /proc/[0-9]*/stat 2>/dev/null | sed -E 's/^([0-9]+) \(.*\) (.) ([0-9]+) ([0-9]+) .*/\1 \3 \4 \2/'
  else ps -Ao pid=,ppid=,pgid=,stat=; fi
}
# Living pids of group $1, of the known pids $2 and of all their descendants, also those with a group of their own.
members() {
  procs | awk -v g="$1" -v known=" $2 " '$(4) !~ /^Z/ { up[$(1)] = $(2); grp[$(1)] = $(3) }
    END { for (p in up) for (q = p; q in up && q > 1; q = up[q]) if (grp[q] == g || index(known, " " q " ")) { printf "%s ", p; break } }'
}
# A dead run stays a zombie where PID 1 reaps nothing (container without init): it exists, but it has ended.
alive() {
  kill -0 "${1:-x}" 2>/dev/null || return 1
  case "$(if [ -r "/proc/$1/stat" ]; then sed -E 's/^.*\) (.).*/\1/' "/proc/$1/stat"; else ps -o stat= -p "$1"; fi 2>/dev/null)" in Z*) return 1 ;; esac
}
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
    # set -m: own process group and a normal SIGINT, unless the caller already ignores it (a script that starts this with `&`).
    ( set -m; bash "$0" run "$dir" "$label" "$@" </dev/null >/dev/null 2>&1 & echo "$!" > "$base.pid" )
    echo "STARTED $label log=$base.log" ;;
  run)
    commit=none dirty=none
    if c=$(git rev-parse --short HEAD 2>/dev/null); then
      commit=$c dirty=no; [ -z "$(git --no-optional-locks status --porcelain)" ] || dirty=yes
    fi
    cores=$(nproc 2>/dev/null || sysctl -n hw.ncpu); before=$(load); TIMEFORMAT='%R %U %S'
    { time env -- "$@" >"$base.log" 2>&1; } 2>"$base.time"; rc=$?
    times=$(tr , . < "$base.time" | LC_ALL=C awk 'END { printf "wall=%.1f cpu=%.2f", $(1), $(2) + $(3) }')
    echo "$label rc=$rc $times load=$before->$(load) cores=$cores commit=$commit dirty=$dirty log=$base.log" > "$base.tmp"
    mv -f "$base.tmp" "$base.result" ;;
  wait)
    [ -e "$base.log" ] || err "unknown label: $label"
    limit=${1:-540}; case "$limit" in *[!0123456789]*) err "seconds: $limit" ;; esac
    pid=$(cat "$base.pid" 2>/dev/null); SECONDS=0
    while :; do
      gone=no; alive "$pid" || gone=yes # asked before the result: a run may end in between
      if [ -e "$base.result" ]; then cat "$base.result"; exit 0; fi
      [ "$gone" = no ] || { echo "DIED $label group=${pid:-none} log=$base.log"; exit 4; }
      [ "$SECONDS" -lt "$limit" ] || break
      sleep 1
    done
    echo "RUNNING $label: $(tail -c 400 "$base.log" | LC_ALL=C tr '\r' '\n' | LC_ALL=C grep -a . | tail -n 1)"; exit 3 ;;
  stop)
    [ -e "$base.log" ] || err "unknown label: $label"
    if [ -e "$base.result" ]; then cat "$base.result"; exit 0; fi
    pid=$(cat "$base.pid" 2>/dev/null); [ -n "$pid" ] || err "no process id: $label"
    if [ -r "/proc/$pid/cmdline" ]; then args=$(tr '\0' ' ' < "/proc/$pid/cmdline"); else args=$(ps -o args= -p "$pid" 2>/dev/null); fi
    # A living leader with another command = the number was given to somebody else, so nothing of the run is left.
    case "$args" in ''|*" run $dir $label "*) left=$(members "$pid" '') ;; *) left='' ;; esac
    for sig in TERM KILL; do
      [ -n "$left" ] || break
      read -r -a pids <<< "$left"; kill -"$sig" "${pids[@]}" 2>/dev/null; SECONDS=0
      while left=$(members "$pid" "$left"); [ -n "$left" ] && [ "$SECONDS" -lt 10 ]; do sleep 0.2; done
    done
    [ -z "$left" ] || { echo "LEFT $label pids: ${left}log=$base.log"; exit 1; }
    echo "STOPPED $label log=$base.log" ;;
  *) err "usage: measure.sh start|wait|stop <dir> <label> ..." ;;
esac
