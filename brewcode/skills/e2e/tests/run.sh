#!/usr/bin/env bash
# Table-driven tests for scripts/detect-mode.sh: mode routing, default, rejected verbs, version hard-fail.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/../scripts/detect-mode.sh"
TMP="$(mktemp -d)"; readonly TMP
trap 'case "$TMP" in "${TMPDIR:-/tmp}"*|/tmp/*|/private/*) rm -rf -- "$TMP" ;; esac' EXIT

# Fixture cwd per row: none | agent1 (one e2e agent) | config (config.json only) | emptydir (.claude/agents, no files).
fixture() {
  local d="$TMP/$1"; mkdir -p "$d"
  case "$2" in
    agent1) mkdir -p "$d/.claude/agents" && : > "$d/.claude/agents/e2e-automation-tester.md" ;;
    config) mkdir -p "$d/.claude/e2e" && echo '{}' > "$d/.claude/e2e/config.json" ;;
    emptydir) mkdir -p "$d/.claude/agents" ;;
  esac
  echo "$d"
}

# name | fixture | prompt | rc | routing lines joined by ';' (metadata lines excluded)
ROWS=$(cat <<'T'
mode noun in target prose routes by leading verb|none|write tests for the order status page|0|MODE:create;REASON:matched keyword: write;PROMPT:write tests for the order status page;E2E_AGENTS:0;AGENTS_DIR:no
RU verb beats trailing review noun|none|напиши тесты для страницы review|0|MODE:create;REASON:matched keyword: напиши;PROMPT:напиши тесты для страницы review;E2E_AGENTS:0;AGENTS_DIR:no
RU verb beats trailing install noun|none|напиши тесты для install wizard|0|MODE:create;REASON:matched keyword: напиши;PROMPT:напиши тесты для install wizard;E2E_AGENTS:0;AGENTS_DIR:no
phrase keyword beats trailing update noun|none|add tests for the update profile flow|0|MODE:create;REASON:matched keyword: add tests;PROMPT:add tests for the update profile flow;E2E_AGENTS:0;AGENTS_DIR:no
uppercase Cyrillic phrase is lowercased|none|ДОБАВЬ тесты|0|MODE:create;REASON:matched keyword: добавь тесты;PROMPT:ДОБАВЬ тесты;E2E_AGENTS:0;AGENTS_DIR:no
explicit first token strips itself from prompt|none|Review auth tests|0|MODE:review;REASON:explicit;PROMPT:auth tests;E2E_AGENTS:0;AGENTS_DIR:no
explicit token after a flag still counts|none|--quick update|0|MODE:update;REASON:explicit;PROMPT:--quick update;E2E_AGENTS:0;AGENTS_DIR:no
tie of two mutating modes takes the first keyword|none|please review and update tests|0|MODE:review;REASON:matched keyword: review;PROMPT:please review and update tests;E2E_AGENTS:0;AGENTS_DIR:no
two-word phrase set up routes install|none|set up e2e here|0|MODE:install;REASON:matched keyword: set up;PROMPT:set up e2e here;E2E_AGENTS:0;AGENTS_DIR:no
empty prompt on fresh repo defaults to install|none||0|MODE:install;REASON:default;E2E_AGENTS:0;AGENTS_DIR:no
empty prompt with one hand-made agent defaults to status|agent1||0|MODE:status;REASON:default;E2E_AGENTS:1;AGENTS_DIR:yes
empty prompt with config only defaults to status|config||0|MODE:status;REASON:default;E2E_AGENTS:0;AGENTS_DIR:no
keyword-free prose with empty agents dir defaults to install|emptydir|checkout flow|0|MODE:install;REASON:default;PROMPT:checkout flow;E2E_AGENTS:0;AGENTS_DIR:yes
leading unsupported verb is rejected|none|uninstall everything|1|ERROR:e2e has no uninstall mode. Use: install | create | update | review | rules | status. To remove the setup, delete .claude/agents/e2e-*.md and .claude/e2e/ by hand.
unsupported noun inside a create prompt is prose|none|write tests for the purge flow|0|MODE:create;REASON:matched keyword: write;PROMPT:write tests for the purge flow;E2E_AGENTS:0;AGENTS_DIR:no
T
)

fail=0; n=0
while IFS='|' read -r name fix prompt want_rc want; do
  [ -n "$name" ] || continue
  n=$((n + 1))
  # The rejected-verb message itself contains '|': rejoin the remaining fields.
  [ "$want_rc" = 1 ] && want=$(printf '%s\n' "$ROWS" | grep -F "$name|" | cut -d'|' -f5-)
  cwd=$(fixture "row$n" "$fix")
  out=$(cd "$cwd" && sh "$SCRIPT" - <<<"$prompt" 2>&1); rc=$?
  got=$(printf '%s\n' "$out" | grep -vE '^(PLUGIN_VERSION|CONTENT_VERSION|GENERATED_BY|LAST_UPDATED):' | paste -sd';' -)
  if [ "$rc" != "$want_rc" ] || [ "$got" != "$want" ]; then
    printf 'FAIL %s\n  want rc=%s %s\n  got  rc=%s %s\n' "$name" "$want_rc" "$want" "$rc" "$got"; fail=1
  fi
done <<<"$ROWS"

# GIVEN a run WHEN it succeeds THEN the four metadata lines carry X.Y.Z versions and a YYYY-MM-DD date.
meta=$(cd "$(fixture meta none)" && sh "$SCRIPT" status | grep -E '^(PLUGIN_VERSION|CONTENT_VERSION|GENERATED_BY|LAST_UPDATED):' | paste -sd';' -)
re='^PLUGIN_VERSION:[0-9]+\.[0-9]+\.[0-9]+;CONTENT_VERSION:[0-9]+\.[0-9]+\.[0-9]+;GENERATED_BY:brewcode:e2e;LAST_UPDATED:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
[[ "$meta" =~ $re ]] || { printf 'FAIL metadata lines shape: %s\n' "$meta"; fail=1; }

# GIVEN a copy without plugin.json WHEN run THEN it hard-fails with rc 1, never a fake version.
mkdir -p "$TMP/orphan/skills/e2e/scripts" && cp "$SCRIPT" "$TMP/orphan/skills/e2e/scripts/"
orphan=$(cd "$TMP" && sh "$TMP/orphan/skills/e2e/scripts/detect-mode.sh" status 2>&1); orc=$?
[ "$orc" = 1 ] && [[ "$orphan" == "ERROR:cannot resolve plugin version (X.Y.Z) from "*" - refusing to stamp artifacts with a fake version" ]] \
  || { printf 'FAIL orphan copy must hard-fail: rc=%s %s\n' "$orc" "$orphan"; fail=1; }

[ "$fail" -eq 0 ] && echo "e2e detect-mode: $((n + 2)) passed"
exit "$fail"
