#!/usr/bin/env bash
# check-shards.sh [suite-list] - every tests/run.sh suite, native test glob and `node --test` file is in the full local suite.
# .codex/plugins/** runners are skipped: validate-compat.mjs proves them byte-equal to <plugin>/.codex/skills/**.
set -uo pipefail
wf="${1:-.claude/scripts/test-full.sh}"
cd "$(dirname "$0")/../.." || exit 2
fail=0
missing() { echo "::error file=$wf::not in any shard: $1"; fail=1; }

while IFS= read -r runner; do
  lines=$(grep -E "bash ${runner//./\\.}( |\$)" "$wf" || true)
  [ -n "$lines" ] || { missing "$runner"; continue; }
  grep -qE "bash ${runner//./\\.}\$" <<< "$lines" && continue
  for suite in "$(dirname "$runner")"/suite-*.mjs; do
    name=$(basename "$suite" .mjs); name=${name#suite-}
    grep -qE " ${name}( |\$)" <<< "$lines" || missing "$runner $name"
  done
done < <(find brewcode brewdoc brewtools .claude/scripts .claude/skills -path '*/fixtures/*' -prune -o -path '*/tests/run.sh' -print | LC_ALL=C sort)

for glob in '.codex/tests/*.test.mjs' '.codex/tests/*.test.py' 'brewmod-placeholders/codex/*.test.mjs'; do
  pattern=${glob//./\\.}
  pattern=${pattern//\*/\\*}
  grep -qE "^[[:blank:]]*for test in $pattern; do[[:blank:]]*$" "$wf" || missing "$glob"
done

while IFS= read -r node_test; do
  grep -qE "node --test ${node_test//./\\.}( |\$)" "$wf" || missing "$node_test"
done < <(find .github/scripts/tests brewmod-*/tests -maxdepth 1 -name '*.test.mjs' | LC_ALL=C sort)

[ "$fail" -eq 0 ] && echo "all suites are sharded"
exit "$fail"
