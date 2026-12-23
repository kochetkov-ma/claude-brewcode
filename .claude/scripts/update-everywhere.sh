#!/usr/bin/env bash
# update-everywhere.sh [--check] [<ssh host>...] - update claude-brewcode in every Claude profile here and on each host, then read the versions back; --check only reads.
# Exit 0 = every install has its version from marketplace.json on GitHub main, 1 = some profile or host has not, 2 usage. Needs gh here, jq and claude on every host.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CHECK="" ON_HOST=0 HOSTS=(this-mac)
for arg in "$@"; do
  case "$arg" in
    --check) CHECK=--check ;;
    --on-host) ON_HOST=1 ;; # internal: this copy was sent to the host, with the marketplace.json of main
    -h|--help) sed -n '2,3s/^# //p' "$0"; exit 0 ;;
    -*|'') echo "Unknown argument '$arg'. Use --check, --help or ssh hosts" >&2; exit 2 ;;
    *) HOSTS+=("$arg") ;;
  esac
done

# With a template: macOS mktemp ignores TMPDIR otherwise.
WORK=$(mktemp -d "${TMPDIR:-/tmp}/update-everywhere.XXXXXX") && [[ -d "$WORK" ]] || { echo "ERROR: mktemp failed" >&2; exit 1; }
trap 'rm -rf -- "${WORK:?}"' EXIT

# Runs function $1 once per further argument, all at the same time; prints the outputs in order. rc 1 if one failed.
side_by_side() {
  local job="$1" pids=() i rc=0
  shift
  for arg in "$@"; do "$job" "$arg" > "$WORK/$job.${#pids[@]}" 2>&1 & pids+=($!); done
  for i in "${!pids[@]}"; do
    wait "${pids[$i]}" || rc=1
    cat "$WORK/$job.$i"
  done
  return "$rc"
}

# Updates the profile folder $1 unless --check, then compares each of its installs with marketplace.json.
profile() {
  local name="${1##*/}" log="$WORK/${1##*/}.log" rc=0 state
  if [[ -z "$CHECK" ]]; then
    CLAUDE_CONFIG_DIR="$1" BREWCODE_UPDATE_LOG="$log" bash "$SCRIPT_DIR/update-plugin.sh" > /dev/null 2>> "$log" || rc=$?
  fi
  state=$(jq -r --slurpfile market "$SCRIPT_DIR/../../.claude-plugin/marketplace.json" '
    ($market[0].plugins | map({key: .name, value: .version}) | from_entries) as $want
    | [.plugins | to_entries[] | select(.key | endswith("@claude-brewcode")) | (.key | rtrimstr("@claude-brewcode")) as $name | .value[]
      | {name: $name, have: (.version // "?"), want: ($want[$name] // "not in the marketplace"), project: (if .projectPath then " (\(.projectPath))" else "" end)}]
    | map(select(.have != .want)) as $old
    | if $old == [] then "PASS \(map(.have) | unique | join(", ")), installs: \(length)"
      else "FAIL " + ($old | map("\(.name) \(.have) -> \(.want)\(.project)") | join(", ")) end' "$1/plugins/installed_plugins.json") || state="FAIL cannot read installed_plugins.json"
  if ((rc)); then
    echo "FAIL $name: ${state#* }; update rc $rc, its log:"
  else
    echo "${state%% *} $name: ${state#* }"
    [[ "$state" != PASS* ]] || return 0
  fi
  [[ ! -f "$log" ]] || sed 's/^/  /' "$log"
  return 1
}

if ((ON_HOST)); then
  # A shell started by ssh has no ~/.local/bin in its PATH.
  export PATH="$PATH:$HOME/.local/bin"
  PROFILES=()
  for dir in "$HOME/.claude" "$HOME"/.claude-*; do
    if grep -qs '@claude-brewcode"' "$dir/plugins/installed_plugins.json"; then PROFILES+=("$dir"); fi
  done
  [[ ${#PROFILES[@]} -gt 0 ]] || { echo "FAIL no profile has claude-brewcode installed"; exit 1; }
  side_by_side profile "${PROFILES[@]}"
  exit
fi

# Every host, this Mac too, runs the same copy: the scripts of this checkout and the marketplace.json of main.
mkdir -p "$WORK/send/.claude/scripts" "$WORK/send/.claude-plugin"
cp "$SCRIPT_DIR"/{update-everywhere,update-plugin,clean-plugin-cache}.sh "$WORK/send/.claude/scripts/"
MARKET="$WORK/send/.claude-plugin/marketplace.json"
gh api -H 'Accept: application/vnd.github.raw+json' 'repos/kochetkov-ma/claude-brewcode/contents/.claude-plugin/marketplace.json?ref=main' > "$MARKET" &&
  jq -e '.plugins[0].version' "$MARKET" > /dev/null || { echo "ERROR: cannot read marketplace.json on GitHub main; nothing was changed" >&2; exit 1; }

# shellcheck disable=SC2016 # expands on the host
UNPACK='d=$(mktemp -d "${TMPDIR:-/tmp}/update-everywhere.XXXXXX") && [ -d "$d" ] || exit 1; tar -xf - -C "$d" && bash "$d/.claude/scripts/update-everywhere.sh" --on-host '"$CHECK"'; rc=$?; rm -rf -- "${d:?}"; exit "$rc"'

host() {
  local rc=0
  if [[ "$1" == this-mac ]]; then
    bash "$WORK/send/.claude/scripts/update-everywhere.sh" --on-host ${CHECK:+"$CHECK"} 2>&1
  else
    tar -C "$WORK/send" -cf - .claude .claude-plugin 2> /dev/null | ssh -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 "$1" "$UNPACK" 2>&1
  fi | while IFS= read -r line; do printf '%s: %s\n' "$1" "$line"; done || rc=$?
  [[ $rc -ne 255 ]] || echo "$1: FAIL no answer over ssh, or the connection broke (rc 255)"
  return "$rc"
}
side_by_side host "${HOSTS[@]}"
