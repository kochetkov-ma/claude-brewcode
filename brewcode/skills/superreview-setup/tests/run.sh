#!/usr/bin/env bash
# run.sh [suite...]: ShellCheck on the scripts, then every tests/suite-*.mjs or only the named ones; rc 1 when one fails.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1
CLAUDE_CONFIG_DIR=$(mktemp -d) # never the live profile
export CLAUDE_CONFIG_DIR
trap 'rm -rf -- "$CLAUDE_CONFIG_DIR"' EXIT

failed=0
if command -v shellcheck >/dev/null 2>&1; then
  shellcheck -S warning ../scripts/*.sh run.sh || failed=1
else
  echo "shellcheck is not installed: skipped"
fi
[ $# -gt 0 ] || set -- suite-*.mjs
for suite in "$@"; do
  suite="${suite%.mjs}"
  printf '\n=== %s\n' "${suite#suite-}"
  node "suite-${suite#suite-}.mjs" || failed=1
done
exit "$failed"
