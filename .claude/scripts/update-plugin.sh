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

# Updates one install, or adds a named plugin that is missing: plugin, scope, installed version, project. Never uninstalls: what fails keeps its version.
FAILED=0
update() {
  local name="$1" scope="$2" old="$3" project="$4" action=update new dir
  [[ -n "$old" ]] || action=install
  log "$name: ${old:-not installed}${project:+, $scope install of $project}"
  # The CLI finds a project or local install by its working directory.
  if (cd "${project:-.}" && run claude plugin "$action" "$name@claude-brewcode" --scope "$scope"); then
    ((!DRY_RUN)) || return 0
    new=$(market_version "$name") || new=""
    dir="$CACHE_ROOT/$name/$new"
    # rc 0 is no proof: the CLI also "skips" a version that needs a newer Claude Code.
    [[ -z "$new" || -z "$(ls -A "$dir" 2>/dev/null)" ]] || return 0
    log "  ${new:-the new version} did not arrive in $CACHE_ROOT/$name"
  fi
  log "  FAILED${old:+, $old stays installed}"
  FAILED=$((FAILED + 1))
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
  if [[ -z "$old" && "$TARGETS" == "$NAMES" ]]; then log "$name: not installed for the user, skipped"; else update "$name" user "$old" ""; fi
done <<< "$TARGETS"

while IFS=$'\t' read -r name scope version project; do
  [[ "$scope" == project || "$scope" == local ]] || continue
  if [[ -d "$project" ]]; then update "$name" "$scope" "$version" "$project"; continue; fi
  printf -v dir '%q' "$project"
  printf -v profile 'CLAUDE_CONFIG_DIR=%q' "$CONFIG_DIR"
  [[ "$CONFIG_DIR" != "$HOME/.claude" ]] || profile="env -u CLAUDE_CONFIG_DIR"
  log "Warning: $name $version is installed for a missing project. Remove it: mkdir -p $dir && cd $dir && $profile claude plugin uninstall $name@claude-brewcode --scope $scope"
done <<< "$ROWS"

PRUNE=(bash "$SCRIPT_DIR/clean-plugin-cache.sh")
if ((DRY_RUN)); then PRUNE+=(--dry-run); fi
"${PRUNE[@]}" 2>&1 | tee -a "$LOG"
[[ $FAILED -eq 0 ]] || die "$FAILED update(s) failed, see FAILED above; the installed versions still work"
if ((DRY_RUN)); then log "Dry run: nothing was changed."; else log "Done. Restart Claude Code to load the new versions. Log: $LOG"; fi
