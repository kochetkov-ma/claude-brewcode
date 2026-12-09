#!/usr/bin/env bash
# Table-driven tests for scripts/detect-mode.sh (routing, version hard-fail) and scripts/put.sh (owned .claude/ writes).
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

# name | seed (path=body, or link:path=target) | dest (ROOT = abs project) | stdin | rc | stdout | resulting body (ABSENT = no file)
PUT_SCRIPT="$HERE/../scripts/put.sh"
PROWS=$(cat <<'T'
new config under e2e|-|.claude/e2e/config.json|{}|0|PUT .claude/e2e/config.json 2 bytes|{}
nested scenario, absolute path|-|ROOT/.claude/e2e/scenarios/auth/login.md|s|0|PUT .claude/e2e/scenarios/auth/login.md 1 bytes|s
overwrite export rules file|.claude/rules/e2e-conventions.md=old|.claude/rules/e2e-conventions.md|new|0|PUT .claude/rules/e2e-conventions.md 3 bytes|new
agent file|-|.claude/agents/e2e-reviewer.md|a|0|PUT .claude/agents/e2e-reviewer.md 1 bytes|a
foreign rules file|-|.claude/rules/avoid.md|x|2||ABSENT
nested rules path|-|.claude/rules/e2e-x/y.md|x|2||ABSENT
foreign agent|-|.claude/agents/reviewer.md|x|2||ABSENT
settings outside allowlist|-|.claude/settings.json|x|2||ABSENT
dot-dot escape|-|.claude/e2e/../settings.json|x|2||ABSENT
empty input keeps the file|.claude/e2e/e2e-rules.md=keep|.claude/e2e/e2e-rules.md||2||keep
symlinked e2e dir|link:.claude/e2e=elsewhere|.claude/e2e/config.json|x|2||ABSENT
T
)
m=0
while IFS='|' read -r name seed dest input want_rc want_out want_body; do
  [ -n "$name" ] || continue
  m=$((m + 1))
  # GIVEN a project root with the row's seed file or symlink.
  root=$(cd "$(fixture "put$m" none)" && pwd -P); mkdir -p "$root/.claude" "$root/elsewhere"
  case "$seed" in
    link:*) s=${seed#link:}; ln -s "$root/${s#*=}" "$root/${s%%=*}" ;;
    -) ;;
    *) mkdir -p "$(dirname "$root/${seed%%=*}")"; printf '%s' "${seed#*=}" > "$root/${seed%%=*}" ;;
  esac
  # WHEN put.sh gets the row's stdin.
  out=$(cd "$root" && printf '%s' "$input" | bash "$PUT_SCRIPT" "${dest/ROOT/$root}" 2>/dev/null); rc=$?
  file="$root/${dest#ROOT/}"; body=ABSENT; [ ! -f "$file" ] || body=$(cat "$file")
  # THEN rc, stdout and bytes match the row exactly.
  if [ "$rc" != "$want_rc" ] || [ "$out" != "$want_out" ] || [ "$body" != "$want_body" ]; then
    printf 'FAIL put %s\n  want rc=%s out=%s body=%s\n  got  rc=%s out=%s body=%s\n' "$name" "$want_rc" "$want_out" "$want_body" "$rc" "$out" "$body"; fail=1
  fi
done <<<"$PROWS"

# GIVEN the skill docs WHEN their .claude/ write routes are read THEN put.sh is pre-approved, every writing mode names it, no rule carries description:.
REF="$HERE/../references"
has() { grep -qF -- "$1" "$2" && echo 1 || echo 0; }
routes="$(has "'Bash(bash \${CLAUDE_SKILL_DIR}/scripts/put.sh *)'" "$HERE/../SKILL.md")"
for f in mode-install mode-rules mode-update mode-create mode-review agent-template; do routes="$routes;$(has 'scripts/put.sh' "$REF/$f.md")"; done
routes="$routes;$(has 'description: e2e-conventions' "$REF/mode-install.md")"
[ "$routes" = "1;1;1;1;1;1;1;0" ] || { printf 'FAIL write routes (allowed-tools;install;rules;update;create;review;template;export description): %s\n' "$routes"; fail=1; }

[ "$fail" -eq 0 ] && echo "e2e detect-mode + put: $((n + m + 3)) passed"
exit "$fail"
