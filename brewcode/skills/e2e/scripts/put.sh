#!/bin/sh
# Write and Edit under `.claude/` ask the user in most permission modes and are denied in `dontAsk` and headless runs, so files there go through `put.sh`.
# Usage: put.sh <path> < file: writes the whole file under .claude/e2e/. Permission facts: brewcode/references/hooks-env.md.
set -eu
[ -z "${ZSH_VERSION:-}" ] || emulate sh

err() { echo "put: $*" >&2; exit 2; }

dst=${1:-}
case "$dst" in "$PWD"/*) dst=${dst#"$PWD"/} ;; esac
case "$dst" in
  *..*) err "'..' not allowed: $dst" ;;
  */) err "not a file path: $dst" ;;
  .claude/e2e/?*) ;;
  *) err "not under .claude/e2e/: $dst" ;;
esac
p=$dst
while [ "$p" != . ]; do
  [ ! -L "$p" ] || err "symbolic link in path: $p"
  p=$(dirname "$p")
done
mkdir -p "$(dirname "$dst")"
tmp="$dst.put.$$"
trap 'rm -f "$tmp"' EXIT INT TERM
cat > "$tmp"
[ -s "$tmp" ] || err "empty input, $dst left untouched"
cat "$tmp" > "$dst"
echo "PUT $dst $(wc -c < "$dst" | tr -d ' ') bytes"
if git check-ignore -q "$dst" 2>/dev/null; then echo "IGNORED by git: 'git add -f .claude/e2e', else a clone has no scenarios"; fi
