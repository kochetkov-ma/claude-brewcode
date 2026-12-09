#!/bin/sh
set -eu
# zsh does not word-split unquoted expansions: run it as sh.
[ -z "${ZSH_VERSION:-}" ] || emulate sh

# `-` = read the prompt from stdin (SKILL.md passes it via a quoted heredoc: no shell parsing).
if [ "${1:-}" = "-" ]; then ARGS=$(cat); else ARGS="${1:-}"; fi

# Plugin version, self-located (scripts/ -> e2e/ -> skills/ -> plugin root); never a placeholder.
SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
PLUGIN_JSON="$SCRIPT_DIR/../../../.claude-plugin/plugin.json"
PLUGIN_VERSION=""
if [ -f "$PLUGIN_JSON" ]; then
  if command -v jq >/dev/null 2>&1; then
    PLUGIN_VERSION=$(jq -r '.version // empty' "$PLUGIN_JSON" 2>/dev/null || true)
  else
    PLUGIN_VERSION=$(sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$PLUGIN_JSON" 2>/dev/null | head -1 || true)
  fi
fi
# HARD FAIL: `unknown` would evade setup-status PLACEHLD and never clear; the skill treats ERROR: as STOP.
case "$PLUGIN_VERSION" in
  [0-9]*.[0-9]*.[0-9]*) : ;;
  *) printf 'ERROR:cannot resolve plugin version (X.Y.Z) from %s - refusing to stamp artifacts with a fake version\n' "$PLUGIN_JSON"; exit 1 ;;
esac

# content_version from own SKILL.md brewcode-meta marker (stamped by bump-version.sh), never PLUGIN_VERSION.
SKILL_MD="$SCRIPT_DIR/../SKILL.md"
CONTENT_VERSION=""
if [ -f "$SKILL_MD" ]; then
  CONTENT_VERSION=$(grep -m1 'brewcode-meta:' "$SKILL_MD" 2>/dev/null | sed -n 's/.*content_version=\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\).*/\1/p' || true)
fi
case "$CONTENT_VERSION" in
  [0-9]*.[0-9]*.[0-9]*) : ;;
  *) printf 'ERROR:cannot resolve content_version (X.Y.Z) from %s - refusing to stamp artifacts with a fake version\n' "$SKILL_MD"; exit 1 ;;
esac

# Unicode lowercase (Cyrillic too) via perl; tr fallback (ASCII-only on GNU tr). Punctuation -> spaces (ASCII bytes only).
lower() {
  if command -v perl >/dev/null 2>&1; then perl -CS -pe '$_=lc'; else tr '[:upper:]' '[:lower:]'; fi
}
TRIMMED="${ARGS#"${ARGS%%[![:space:]]*}"}"
WORDS=$(printf '%s' "$TRIMMED" | lower | LC_ALL=C tr '\n\t,.;:!?()"' '          ')
set -f
# shellcheck disable=SC2086
set -- $WORDS
set +f

# Mode a keyword (or the phrase "PREV WORD") scores for; nothing when none.
keyword_mode() {
  case "$2 $1" in
    "set up") echo install; return ;;
    "add tests"|"new scenario"|"добавь тесты") echo create; return ;;
    "sync tests") echo update; return ;;
  esac
  case "$1" in
    status|check|show|статус|проверь|покажи) echo status ;;
    install|setup|init|настрой|установи|поставь) echo install ;;
    create|write|создай|напиши) echo create ;;
    update|refresh|обнови|актуализируй) echo update ;;
    review|quorum|validate|ревью|провалидируй) echo review ;;
    rules|conventions|правила|конвенции) echo rules ;;
  esac
}

is_mode_token() {
  case "$1" in install|create|update|review|rules|status) return 0 ;; *) return 1 ;; esac
}

# Verbs e2e does not implement: without this they would fall through to a full INSTALL.
is_unsupported() {
  case "$1" in uninstall|purge|upgrade|enable|disable) return 0 ;; *) return 1 ;; esac
}

FIRST=""
UNSUPPORTED=""
SEEN=" "
PREV=""
POS=0
BEST=""
BEST_SCORE=0
BEST_POS=0
BEST_WORD=""
for W in "$@"; do
  case "$W" in -*) PREV=""; continue ;; esac
  POS=$((POS + 1))
  [ "$POS" -eq 1 ] && FIRST="$W"
  [ -z "$UNSUPPORTED" ] && is_unsupported "$W" && UNSUPPORTED="$W"
  K=$(keyword_mode "$W" "$PREV")
  # A phrase hit counts from the position of its first word.
  P="$POS"; KW="$W"
  case "$PREV $W" in "set up"|"add tests"|"new scenario"|"добавь тесты"|"sync tests") P=$((POS - 1)); KW="$PREV $W" ;; esac
  PREV="$W"
  [ -n "$K" ] || continue
  case "$SEEN" in *" $K:$KW "*) continue ;; esac
  SEEN="$SEEN$K:$KW "
  eval "SC_$K=\$((\${SC_$K:-0} + 1))"
  eval "[ -n \"\${FP_$K:-}\" ] || { FP_$K=$P; FW_$K=\"\$KW\"; }"
done
# Own tie rule (no destructive mode here): the keyword that comes first wins, status included.
for M in status install create update review rules; do
  eval "S=\${SC_$M:-0}; P=\${FP_$M:-0}; FW=\${FW_$M:-}"
  [ "$S" -gt 0 ] || continue
  if [ "$S" -gt "$BEST_SCORE" ] || { [ "$S" -eq "$BEST_SCORE" ] && [ "$P" -lt "$BEST_POS" ]; }; then
    BEST="$M" BEST_SCORE="$S" BEST_POS="$P" BEST_WORD="$FW"
  fi
done

# Installed = any e2e agent or the config; the prerequisite for create/update/review/rules is stricter (SKILL Phase 3).
AGENT_COUNT=$(find .claude/agents -maxdepth 1 -type f -name 'e2e-*.md' 2>/dev/null | wc -l | tr -d ' ')
AGENTS_DIR=no; [ -d .claude/agents ] && AGENTS_DIR=yes

PROMPT="$TRIMMED"
if is_unsupported "$FIRST" || { [ -z "$BEST" ] && [ -n "$UNSUPPORTED" ]; }; then
  [ -n "$UNSUPPORTED" ] || UNSUPPORTED="$FIRST"
  printf 'ERROR:e2e has no %s mode. Use: install | create | update | review | rules | status. To remove the setup, delete .claude/agents/e2e-*.md and .claude/e2e/ by hand.\n' "$UNSUPPORTED"
  exit 1
elif is_mode_token "$FIRST"; then
  # Explicit token = the FIRST non-flag word only; elsewhere a mode name is target prose and only scores.
  MODE="$FIRST"; REASON="explicit"
  RAW_FIRST="${TRIMMED%%[[:space:]]*}"
  case "$RAW_FIRST" in -*) : ;; *) PROMPT="${TRIMMED#"$RAW_FIRST"}"; PROMPT="${PROMPT#"${PROMPT%%[![:space:]]*}"}" ;; esac
elif [ -n "$BEST" ]; then
  MODE="$BEST"; REASON="matched keyword: $BEST_WORD"
elif [ "$AGENT_COUNT" -ge 1 ] || [ -f .claude/e2e/config.json ]; then
  MODE="status"; REASON="default"
else
  MODE="install"; REASON="default"
fi

printf 'MODE:%s\n' "$MODE"
printf 'REASON:%s\n' "$REASON"
[ -n "$PROMPT" ] && printf 'PROMPT:%s\n' "$PROMPT"
printf 'E2E_AGENTS:%s\n' "$AGENT_COUNT"
printf 'AGENTS_DIR:%s\n' "$AGENTS_DIR"
# Metadata scalars every artifact this run writes must carry: the skill never guesses a version or date.
printf 'PLUGIN_VERSION:%s\n' "$PLUGIN_VERSION"
printf 'CONTENT_VERSION:%s\n' "$CONTENT_VERSION"
printf 'GENERATED_BY:brewcode:e2e\n'
printf 'LAST_UPDATED:%s\n' "$(date +%F)"

exit 0
