#!/usr/bin/env bash
# Offline suite for brewcode/scripts: suite-*.mjs + validate-skill regression; MODS_TYPES=<types.d.ts> adds suite-live, else SKIP.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
command -v node >/dev/null || { echo "need node >= 20" >&2; exit 2; }
# Suites never see the live profile: empty temp CLAUDE_CONFIG_DIR; EXIT deletes it and the log only.
CLAUDE_CONFIG_DIR="$(mktemp -d)"; export CLAUDE_CONFIG_DIR
LOG="$(mktemp)"
TMP_ROOT="${TMPDIR:-/tmp}"; TMP_ROOT="${TMP_ROOT%/}"
readonly CLAUDE_CONFIG_DIR LOG TMP_ROOT
trap 'rm -f -- "$LOG"; [ -z "$TMP_ROOT" ] || case "$CLAUDE_CONFIG_DIR" in "$TMP_ROOT"/?*) rm -rf -- "$CLAUDE_CONFIG_DIR" || true ;; esac' EXIT

suites=()
for suite in "$SCRIPT_DIR"/suite-*.mjs; do
  [ -f "$suite" ] || continue
  [ "$(basename "$suite")" = suite-live.mjs ] || suites+=("$suite")
done
[ "${#suites[@]}" -gt 0 ] || { echo "no suite-*.mjs found in $SCRIPT_DIR" >&2; exit 1; }
if [ -z "${MODS_TYPES:-}" ]; then
  echo "SKIP live check: MODS_TYPES unset"
elif [ -f "$MODS_TYPES" ]; then
  suites+=("$SCRIPT_DIR/suite-live.mjs")
else
  echo "MODS_TYPES is not a file: $MODS_TYPES" >&2; exit 2
fi

rc=0
node --test --test-reporter=tap "${suites[@]}" > "$LOG" 2>&1 || rc=$?
grep -E '^# (tests|pass|fail) ' "$LOG" || true
[ "$rc" -eq 0 ] || { cat "$LOG" >&2; echo "FAIL node suites rc=$rc" >&2; }

reg=0
bash "$SCRIPT_DIR/validate-skill-regression.sh" || reg=$?
[ "$reg" -eq 0 ] || { echo "FAIL validate-skill regression rc=$reg" >&2; rc=1; }
exit "$rc"
