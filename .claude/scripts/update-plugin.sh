#!/usr/bin/env bash
# update-plugin.sh [<plugin>|all] [--dry-run] - update one profile's claude-brewcode plugins (user, project, local installs), then prune its cache.
# Profile = $CLAUDE_CONFIG_DIR, unset = ~/.claude (from another profile: env -u CLAUDE_CONFIG_DIR bash update-plugin.sh). Exit 0 ok, 1 failure, 2 usage.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CONFIG_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
CONFIG_DIR="${CONFIG_DIR%/}"
# Once the variable is set, even to ~/.claude, the CLI reads <dir>/.claude.json instead of ~/.claude.json.
[[ "$CONFIG_DIR" != "$HOME/.claude" ]] || unset CLAUDE_CONFIG_DIR
PLUGINS_ROOT="${CLAUDE_CODE_PLUGIN_CACHE_DIR:-$CONFIG_DIR/plugins}"
CACHE_ROOT="$PLUGINS_ROOT/cache/claude-brewcode"

NAMES=$(jq -r '.plugins[].name' "$SCRIPT_DIR/../../.claude-plugin/marketplace.json")
TARGETS="$NAMES" DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    all) ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) sed -n '2,3s/^# //p' "$0"; exit 0 ;;
    *)
      grep -qxF -- "$arg" <<< "$NAMES" || { echo "Unknown argument '$arg'. Use all, --dry-run or one of: ${NAMES//$'\n'/, }" >&2; exit 2; }
      TARGETS="$arg" ;;
  esac
done

LOG="${BREWCODE_UPDATE_LOG:-${TMPDIR:-/tmp}/brewcode-update.log}"
: > "$LOG"
log() { printf '%s\n' "$*" | tee -a "$LOG"; }
die() { log "ERROR: $*" >&2; exit 1; }

# Runs a command and logs its output; a dry run only prints it. No stdin: the caller's loop reads its rows from there.
run() {
  local out rc=0
  if ((DRY_RUN)); then log "  would run: $*"; return 0; fi
  out=$("$@" 2>&1 < /dev/null) || rc=$?
  [[ -z "$out" ]] || log "  $out"
  return "$rc"
}

# Version of plugin $1 in the marketplace copy the CLI has just refreshed; this checkout may hold another release.
market_version() {
  local copy
  copy=$(jq -r '."claude-brewcode".installLocation' "$PLUGINS_ROOT/known_marketplaces.json") &&
    jq -r --arg name "$1" '.plugins[] | select(.name == $name) | .version' "$copy/.claude-plugin/marketplace.json"
}

# Fallback when an update leaves the new version out of the cache. Uninstalling drops options and the disabled flag: read both first.
reinstall() {
  local id="$1" settings="$CONFIG_DIR/settings.json" options line disabled
  local -a config=()
  [[ -f "$settings" ]] || settings=/dev/null
  options=$(jq -r --arg id "$id" '.pluginConfigs[$id].options // {} | to_entries[]
    | "\(.key)=\(.value | if type == "string" then . else tojson end)"' "$settings") || die "cannot read $settings; $id was not reinstalled"
  disabled=$(jq -r --arg id "$id" '.enabledPlugins[$id] == false' "$settings")
  while IFS= read -r line; do [[ -z "$line" ]] || config+=(--config "$line"); done <<< "$options"
  run claude plugin uninstall "$id" --scope user --keep-data || true
  run claude plugin install "$id" --scope user ${config[@]+"${config[@]}"} || die "$id: install failed"
  [[ "$disabled" != true ]] || run claude plugin disable "$id" || log "Warning: $id was disabled and is now enabled"
}

update_user() {
  local id="$1@claude-brewcode" old="$2" action=update new dir rc=0
  [[ -n "$old" ]] || action=install
  if ((DRY_RUN)); then log "$1: ${old:-not installed}"; run claude plugin "$action" "$id" --scope user; return 0; fi
  new=$(market_version "$1") || new=""
  [[ -n "$new" ]] || die "$1: no version in the refreshed marketplace"
  dir="$CACHE_ROOT/$1/$new"
  log "$1: ${old:-not installed} -> $new"
  if [[ "$action" == install ]]; then
    run claude plugin install "$id" --scope user || die "$1: install failed"
  else
    run claude plugin update "$id" --scope user || rc=$?
    # The new version is in the cache and the update still failed: a reinstall would not help.
    [[ $rc -eq 0 || ! -d "$dir" ]] || die "$1: update failed (exit $rc)"
    if [[ ! -d "$dir" ]]; then log "  $new is not in the cache, reinstalling"; reinstall "$id"; fi
  fi
  [[ -n "$(ls -A "$dir" 2>/dev/null)" ]] || die "$1: $dir is missing or empty after the update"
}

log "Profile: $CONFIG_DIR"
[[ -d "$CONFIG_DIR" ]] || die "no such profile; a mistyped CLAUDE_CONFIG_DIR would create an empty one"
# One row per install: name, scope, version, project. Unknown state stops the run: a guess would install the opt-in mods.
ROWS=$(claude plugin list --json 2>> "$LOG" < /dev/null | jq -r --arg names "$TARGETS" '
  if type == "array" then .[] else error("not an array") end
  | select(.id | endswith("@claude-brewcode")) | (.id | rtrimstr("@claude-brewcode")) as $name
  | select($names | split("\n") | index($name)) | [$name, .scope, .version // "?", .projectPath // "-"] | @tsv' 2>> "$LOG") ||
  die "cannot read 'claude plugin list --json' (details: $LOG); nothing was changed"

log "Marketplace: claude-brewcode"
run claude plugin marketplace update claude-brewcode || die "marketplace update failed"

while IFS= read -r name; do
  old=$(awk -F '\t' -v name="$name" '$1 == name && $2 == "user" { print $3 }' <<< "$ROWS")
  if [[ -z "$old" && "$TARGETS" == "$NAMES" ]]; then log "$name: not installed for the user, skipped"; else update_user "$name" "$old"; fi
done <<< "$TARGETS"

# The CLI finds a project or local install by its working directory.
FAILED=0
while IFS=$'\t' read -r name scope version project; do
  [[ "$scope" == project || "$scope" == local ]] || continue
  id="$name@claude-brewcode"
  if [[ ! -d "$project" ]]; then
    printf -v dir '%q' "$project"
    log "Warning: $name $version is installed for a missing project. Remove it: mkdir -p $dir && cd $dir && claude plugin uninstall $id --scope $scope"
    continue
  fi
  log "$name: $version, $scope install of $project"
  if ! (cd "$project" && run claude plugin update "$id" --scope "$scope"); then log "  FAILED"; FAILED=$((FAILED + 1)); fi
done <<< "$ROWS"

PRUNE=(bash "$SCRIPT_DIR/clean-plugin-cache.sh")
if ((DRY_RUN)); then PRUNE+=(--dry-run); fi
"${PRUNE[@]}" 2>&1 | tee -a "$LOG"
[[ $FAILED -eq 0 ]] || die "$FAILED project update(s) failed; their old versions stay in the cache"
if ((DRY_RUN)); then log "Dry run: nothing was changed."; else log "Done. Restart Claude Code to load the new versions. Log: $LOG"; fi
