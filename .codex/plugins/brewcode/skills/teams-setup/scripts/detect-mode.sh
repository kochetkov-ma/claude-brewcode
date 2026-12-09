#!/bin/sh
set -eu

ARGS="${1:-}"
TEAMS_DIR=".codex/teams"

# Plugin version by SELF-LOCATION (scripts/ -> <plugin root>): dev checkout + cache; NEVER hardcoded.
# `|| true`: under `set -e` failing command substitution aborts script.
SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
PLUGIN_JSON="$SCRIPT_DIR/../../../.codex-plugin/plugin.json"
PLUGIN_VERSION=""
if [ -f "$PLUGIN_JSON" ]; then
  if command -v jq >/dev/null 2>&1; then
    PLUGIN_VERSION=$(jq -r '.version // empty' "$PLUGIN_JSON" 2>/dev/null || true)
  else
    PLUGIN_VERSION=$(sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$PLUGIN_JSON" 2>/dev/null | head -1 || true)
  fi
fi
# HARD FAIL, no placeholder: `unknown` evades setup-status PLACEHLD -> `sort -V` says `AHEAD unknown > X.Y.Z`.
# Unreadable manifest = broken install; skill treats `ERROR:` as STOP before writing team.md/agents.
case "$PLUGIN_VERSION" in
  [0-9]*.[0-9]*.[0-9]*) : ;;
  *) printf 'ERROR:cannot resolve plugin version (X.Y.Z) from %s - refusing to stamp artifacts with a fake version\n' "$PLUGIN_JSON"; exit 1 ;;
esac
PLUGIN_VERSION=$(grep -aoE 'brewcode-meta: version=[0-9]+\.[0-9]+\.[0-9]+' "$SCRIPT_DIR/../SKILL.md" 2>/dev/null | head -1 | sed 's/.*version=//' || true)
case "$PLUGIN_VERSION" in
  [0-9]*.[0-9]*.[0-9]*) : ;;
  *) printf 'ERROR:cannot resolve source plugin version (X.Y.Z) from %s\n' "$SCRIPT_DIR/../SKILL.md"; exit 1 ;;
esac

# content_version self-location: this skill's OWN marker in SKILL.md -- the artifact whose
# stamp bump-version.sh moves via git-diff. NEVER copied from PLUGIN_VERSION, never invented.
SKILL_MD="$SCRIPT_DIR/../SKILL.md"
CONTENT_VERSION=""
if [ -f "$SKILL_MD" ]; then
  CONTENT_VERSION=$(grep -aoE 'content_version=[0-9]+\.[0-9]+\.[0-9]+' "$SKILL_MD" 2>/dev/null | head -1 | sed 's/^content_version=//' || true)
fi
case "$CONTENT_VERSION" in
  [0-9]*.[0-9]*.[0-9]*) : ;;
  *) printf 'ERROR:cannot resolve content_version from %s - refusing to stamp artifacts with a fake content_version\n' "$SKILL_MD"; exit 1 ;;
esac

# 0 = a valid team name; prints nothing, so callers choose between ERROR and the prose route.
# Explicit ASCII list: under bash 3.2 and a UTF-8 locale an a-z range also matches accented letters.
name_ok() {
  case "$1" in
    ''|-*|*[!ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-]*) return 1 ;;
  esac
  return 0
}

validate_name() {
  case "$1" in
    -*) printf 'ERROR:invalid team name (must not start with a dash)\n'; exit 1 ;;
    "") printf 'ERROR:empty team name\n'; exit 1 ;;
  esac
  name_ok "$1" || { printf 'ERROR:invalid team name (alphanumeric, dash, underscore only)\n'; exit 1; }
}

# Existing team dirs, sorted (never find's order); a bare mode uses the only one.
TEAMS_NL=$(find "$TEAMS_DIR" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | sed 's|.*/||' | LC_ALL=C sort || true)
TEAM_COUNT=$(printf '%s\n' "$TEAMS_NL" | grep -c . || true)
TEAMS=$(printf '%s\n' "$TEAMS_NL" | tr '\n' ' ' | sed 's/ *$//')
# 0 teams -> `default`; 1 -> that team; several -> empty name, the skill lists or asks.
implicit_team() {
  case "$TEAM_COUNT" in
    0) printf 'default' ;;
    1) printf '%s' "$TEAMS" ;;
    *) printf '' ;;
  esac
}

# Flags sit anywhere and the skill reads them itself: drop them before the positional parse,
# else `--skip-review install x` named a team `--skip-review`. awk splits: no glob, any shell.
ARGS=$(printf '%s' "$ARGS" | awk '
  { for (i = 1; i <= NF; i++) if ($i != "--skip-review" && $i != "--review" && $i != "--unattended") out = out (out == "" ? "" : " ") $i }
  END { print out }')

# Parse first word (shell expansion, no sed regex injection)
FIRST=""
REST=""
if [ -n "$ARGS" ]; then
  TRIMMED=$(printf '%s' "$ARGS" | sed 's/^[[:space:]]*//')
  FIRST=$(printf '%s' "$TRIMMED" | cut -d' ' -f1)
  REST="${TRIMMED#"$FIRST"}"
  REST=$(printf '%s' "$REST" | sed 's/^[[:space:]]*//')
fi

is_keyword() {
  case "$1" in
    status|install|upgrade|enable|disable|uninstall|purge) return 0 ;;
    *) return 1 ;;
  esac
}

# Extract second word and remainder from REST (shell expansion, no sed)
second_word() { printf '%s' "$REST" | cut -d' ' -f1; }
after_second() {
  _sw=$(second_word)
  _r="${REST#"$_sw"}"
  printf '%s' "$_r" | sed 's/^[[:space:]]*//'
}

MODE=""
TEAM_NAME=""
PROMPT=""

PROSE=0
# A dash-led first word is a mistyped flag, never prose.
case "$FIRST" in -*) validate_name "$FIRST" ;; esac
if [ -z "$FIRST" ]; then
  if [ "$TEAM_COUNT" -gt 0 ]; then MODE="status"; else MODE="install"; fi
  TEAM_NAME=$(implicit_team)
elif is_keyword "$FIRST" && { [ "$FIRST" = "install" ] || [ -z "$(after_second)" ]; }; then
  # `<mode> [name]`; only `install` takes trailing words (its description), else the input is a sentence.
  MODE="$FIRST"
  if [ -n "$REST" ]; then
    TEAM_NAME=$(second_word)
    if [ "$MODE" = "install" ]; then
      PROMPT=$(after_second)
    fi
  elif [ "$MODE" = "install" ]; then
    TEAM_NAME="default"
  else
    TEAM_NAME=$(implicit_team)
  fi
elif name_ok "$FIRST" && { [ -z "$REST" ] || { [ -z "$(after_second)" ] && is_keyword "$(second_word)"; }; }; then
  TEAM_NAME="$FIRST"
  # Bare `<name> <mode>` pair: an explicit mode token wins, else `billing enable` ran `install`.
  if [ -n "$REST" ]; then
    MODE=$(second_word)
  elif [ -d "$TEAMS_DIR/$TEAM_NAME" ]; then
    MODE="status"
  else
    MODE="install"
  fi
else
  # Prose (sentence, RU/non-ASCII word): the skill resolves mode + name from its keyword table, then re-runs.
  PROSE=1
fi

# Validate team name (skip for "default" and the several-teams empty name)
if [ "$PROSE" -eq 0 ] && [ "$TEAM_NAME" != "default" ] && { [ -n "$TEAM_NAME" ] || [ "$TEAM_COUNT" -lt 2 ]; }; then
  validate_name "$TEAM_NAME"
fi

if [ "$PROSE" -eq 1 ]; then
  printf 'PROSE:1\n'
else
  printf 'MODE:%s\n' "$MODE"
  printf 'TEAM_NAME:%s\n' "$TEAM_NAME"
  [ -n "$PROMPT" ] && printf 'PROMPT:%s\n' "$PROMPT"
fi
[ -n "$TEAMS" ] && printf 'TEAMS:%s\n' "$TEAMS"
# The three metadata scalars every artifact this run writes must carry. Emitted here so the skill
# never has to guess a version or invent a date spelling.
printf 'PLUGIN_VERSION:%s\n' "$PLUGIN_VERSION"
printf 'CONTENT_VERSION:%s\n' "$CONTENT_VERSION"
printf 'GENERATED_BY:brewcode:teams-setup\n'
printf 'LAST_UPDATED:%s\n' "$(date +%F)"

exit 0
