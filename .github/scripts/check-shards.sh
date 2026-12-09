#!/usr/bin/env bash
# check-shards.sh [suite-list] - every tests/run.sh suite, native test glob, `node --test` file and fixed gate is in the full local suite.
# .codex/plugins/** runners are skipped: validate-compat.mjs proves them byte-equal to <plugin>/.codex/skills/**.
set -uo pipefail
wf="${1:-.claude/scripts/test-full.sh}"
cd "$(dirname "$0")/../.." || exit 2
fail=0
missing() { echo "::error file=$wf::not in any shard: $1"; fail=1; }
# Active lines only, trimmed: run-parallel and the shell both skip `#` lines, so a commented suite never counts.
active() { grep -vE '^[[:space:]]*#' "$1" | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//'; }
body=$(active "$wf")
[ -n "$body" ] || { echo "::error::cannot read $wf" >&2; exit 2; }

while IFS= read -r runner; do
  lines=$(grep -E "bash ${runner//./\\.}( |\$)" <<< "$body" || true)
  [ -n "$lines" ] || { missing "$runner"; continue; }
  grep -qE "bash ${runner//./\\.}\$" <<< "$lines" && continue
  for suite in "$(dirname "$runner")"/suite-*.mjs; do
    name=$(basename "$suite" .mjs); name=${name#suite-}
    grep -qE " ${name}( |\$)" <<< "$lines" || missing "$runner $name"
  done
done < <(find brewcode brewdoc brewtools .claude/scripts .claude/skills -path '*/fixtures/*' -prune -o -path '*/tests/run.sh' -print | LC_ALL=C sort)

# Fixed gates and loops matched as whole lines; the `$x` in echo lines is literal text, not an expansion.
# shellcheck disable=SC2016
required=(
  'bash .github/scripts/validate-release.sh'
  'bash .claude/scripts/test-full.sh docs-csp'
  'bash .claude/scripts/check-skill-fences.sh'
  'node brewmod-placeholders/tests/check-defaults.mjs'
  'node brewmod-placeholders/tests/inject-parity.mjs'
  'for mod in ./brewmod-*/; do'
  'echo "claude plugin test $mod"'
  'for test in .codex/tests/*.test.mjs; do'
  'echo "node $test"'
  'for test in brewmod-placeholders/codex/*.test.mjs; do'
  'echo "node --test $test"'
  'for test in .codex/tests/*.test.py; do'
  'echo "python3 -B $test"'
)
for part in 0 1 2 3 4 5 6 7; do
  for skill in brewcode/skills brewcode/.codex/skills; do
    required+=("TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=$part bash $skill/teams-setup/tests/run.sh agent-profile-contract")
  done
done
for line in "${required[@]}"; do
  grep -qxF -- "$line" <<< "$body" || missing "$line"
done

while IFS= read -r node_test; do
  grep -qE "node --test ${node_test//./\\.}( |\$)" <<< "$body" || missing "$node_test"
done < <(find .github/scripts/tests brewmod-*/tests -maxdepth 1 -name '*.test.mjs' | LC_ALL=C sort)

[ "$fail" -eq 0 ] && echo "all suites are sharded"
exit "$fail"
