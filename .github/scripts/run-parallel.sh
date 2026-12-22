#!/usr/bin/env bash
# run-parallel.sh - runs one command per stdin line (`[VAR=val ...] cmd args`, word-split, no eval), JOBS at a time.
# Prints each log with rc and seconds, then one line per command; rc 1 when any command fails or none is given.
set -uo pipefail

# Apple silicon: performance cores only.
JOBS="${JOBS:-$(sysctl -n hw.perflevel0.logicalcpu 2>/dev/null || nproc 2>/dev/null || sysctl -n hw.ncpu)}"
LOGS="$(mktemp -d)"
trap 'rm -rf -- "$LOGS"' EXIT
# Read loop, not mapfile: macOS /bin/bash 3.2 has no mapfile; keeps an unterminated last line.
LINES=()
while IFS= read -r line || [ -n "$line" ]; do LINES+=("$line"); done < <(grep -vE '^[[:space:]]*(#|$)' || true)
[ "${#LINES[@]}" -gt 0 ] || { echo "::error::run-parallel.sh: no commands on stdin"; exit 1; }

# Polling, not wait: bash 3.2 has no wait -n, and waiting on the oldest job left slots empty.
wait_slot() { sleep 0.2; }

launch() {
  local i="$1" start rc
  read -ra argv <<< "${LINES[$i]}"
  start=$(date +%s)
  env "${argv[@]}" < /dev/null > "$LOGS/$i.log" 2>&1
  rc=$?
  printf '%s %s\n' "$rc" "$(( $(date +%s) - start ))" > "$LOGS/$i.rc"
}

for i in "${!LINES[@]}"; do
  while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do wait_slot; done
  launch "$i" &
done
wait

fail=0 table=""
for i in "${!LINES[@]}"; do
  # A job whose shell was killed leaves no .rc file: that is a failure, not the previous job's result.
  rc=1 secs=0
  read -r rc secs < "$LOGS/$i.rc"
  echo "::group::[rc=$rc ${secs}s] ${LINES[$i]}"
  cat "$LOGS/$i.log"
  echo "::endgroup::"
  [ "$rc" -eq 0 ] || { echo "::error::failed (rc=$rc): ${LINES[$i]}"; fail=1; }
  table+=$(printf '%4ss rc=%s  %s' "$secs" "$rc" "${LINES[$i]}")$'\n'
done
printf '%s' "$table"
exit "$fail"
