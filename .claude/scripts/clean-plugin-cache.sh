#!/usr/bin/env bash
# clean-plugin-cache.sh [--dry-run] [--all] - prune old claude-brewcode versions from one profile's plugin cache. --all also retires a newest version nobody installed.
# Profile = $CLAUDE_CONFIG_DIR, unset = ~/.claude. Grace = $BREWCODE_CACHE_GRACE_DAYS, default 14. Exit 0 ok, 1 failure, 2 usage or unreadable install list.
set -euo pipefail

CONFIG_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
PLUGINS_ROOT="${CLAUDE_CODE_PLUGIN_CACHE_DIR:-$CONFIG_DIR/plugins}"
CACHE_ROOT="$PLUGINS_ROOT/cache/claude-brewcode"
GRACE_DAYS="${BREWCODE_CACHE_GRACE_DAYS:-14}"
DRY_RUN=0 KEEP_NEWEST=1
# Other names are never touched: Claude Code installs through `<version>.linking-<pid>` dirs.
VERSION_RE='^[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.-]+)?$'

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --all) KEEP_NEWEST=0 ;;
    -h|--help) sed -n '2,3s/^# //p' "$0"; exit 0 ;;
    *) echo "Unknown argument '$arg'. Use --dry-run, --all or --help" >&2; exit 2 ;;
  esac
done
[[ "$GRACE_DAYS" =~ ^[0-9]{1,4}$ ]] || { echo "BREWCODE_CACHE_GRACE_DAYS must be whole days 0-9999, got: $GRACE_DAYS" >&2; exit 2; }
GRACE_DAYS=$((10#$GRACE_DAYS)) NOW=$(date +%s)
command -v jq > /dev/null || { echo "jq is required" >&2; exit 2; }

# Installs of every profile, one "<real version dir>TAB<scope and project>" per line. A broken list would turn installed versions into orphans.
INSTALLED=""
for list in "$PLUGINS_ROOT/installed_plugins.json" "$CONFIG_DIR/plugins/installed_plugins.json" "$HOME"/.claude*/plugins/installed_plugins.json; do
  [[ -f "$list" ]] || continue
  rows=$(jq -rs 'if length == 1 and (.[0].plugins | type) == "object" then .[0].plugins[][] else error("shape") end
    | [.installPath // "-", .scope // "user", .projectPath // ""] | @tsv' "$list" 2> /dev/null) ||
    { echo "Cannot read $list as one JSON object with a plugins map: fix or remove it; nothing was marked or deleted" >&2; exit 2; }
  while IFS=$'\t' read -r dir scope project; do
    if [[ -d "$dir" ]]; then INSTALLED+="$(cd "$dir" && pwd -P)"$'\t'"$scope${project:+ $project}"$'\n'; fi
  done <<< "$rows"
done

row() { echo "| $PLUGIN | $VERSION | $1 |"; }

# Live sessions pin a version with <version>/.in_use/<pid>. An unreadable dir, a name that is no pid or a failing ps counts as live.
in_use() {
  local pins pin rc
  [[ -d "$1/.in_use" ]] || return 1
  pins=$(ls -A "$1/.in_use" 2> /dev/null) || return 0
  while IFS= read -r pin; do
    [[ -n "$pin" ]] || continue
    [[ "$pin" =~ ^[0-9]+$ ]] || return 0
    rc=0; ps -p "$pin" > /dev/null 2>&1 || rc=$?
    [[ $rc -eq 1 ]] || return 0
  done <<< "$pins"
  return 1
}

# Version dir nobody installed: mark it on first sight, delete it after the grace. Claude Code's own sweep uses the same marker.
retire() {
  local dir="$1" marker="$1/.orphaned_at" marked days
  if [[ ! -f "$marker" ]]; then
    if ((DRY_RUN)); then row "would mark as orphaned, then keep $GRACE_DAYS days"
    elif { printf '%s000' "$NOW" > "$marker"; } 2> /dev/null; then row "marked as orphaned, kept $GRACE_DAYS days"
    else row "kept: cannot write .orphaned_at"; fi
    return 0
  fi
  marked=$(date -r "$marker" +%s)
  days=$(((NOW - marked) / 86400))
  if ((days < GRACE_DAYS)); then row "kept: orphaned for $days of $GRACE_DAYS days"
  elif in_use "$dir"; then row "kept: a live session uses it"
  elif ((DRY_RUN)); then row "would delete, orphaned for $days days"
  else
    rm -rf -- "${dir:?}"
    row "deleted, orphaned for $days days"
  fi
}

echo "Cache: $CACHE_ROOT"
echo "| Plugin | Version | Decision |"
echo "|--------|---------|----------|"
for plugin_dir in "$CACHE_ROOT"/*; do
  [[ -d "$plugin_dir" && ! -L "$plugin_dir" ]] || continue
  PLUGIN=${plugin_dir##*/}
  versions=$(find "$plugin_dir" -mindepth 1 -maxdepth 1 -type d -exec basename {} \; | sort -V)
  versions=$(grep -E "$VERSION_RE" <<< "$versions") || continue
  newest=${versions##*$'\n'}
  while IFS= read -r VERSION; do
    dir="$plugin_dir/$VERSION"
    pins=$(awk -F '\t' -v dir="$(cd "$dir" && pwd -P)" '$1 == dir && !seen[$2]++ { printf "%s%s", sep, $2; sep = ", " }' <<< "$INSTALLED")
    if [[ -n "$pins" ]]; then
      row "kept: installed ($pins)"
      # A stale marker would cut the grace short the next time this version is orphaned.
      ((DRY_RUN)) || rm -f -- "$dir/.orphaned_at"
    elif ((KEEP_NEWEST)) && [[ "$VERSION" == "$newest" ]]; then row "kept: newest"
    else retire "$dir"; fi
  done <<< "$versions"
done
