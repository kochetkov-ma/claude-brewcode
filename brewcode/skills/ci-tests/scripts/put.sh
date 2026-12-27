#!/bin/sh
# Write and Edit under `.claude/` ask the user in most permission modes and are refused in `dontAsk` and in `-p` outside auto mode.
# Usage: put.sh <path> < file: writes one whole instruction text under .claude/. Permission facts: brewcode/references/hooks-env.md.
set -eu
[ -z "${ZSH_VERSION:-}" ] || emulate sh

err() { echo "put: $*" >&2; exit 2; }

dst=${1:-}
case "$dst" in "$PWD"/*) dst=${dst#"$PWD"/} ;; esac
case "$dst" in
  *..*) err "'..' not allowed: $dst" ;;
  .claude/CLAUDE.md) ;;
  .claude/rules/?*.md|.claude/convention/?*.md|.claude/agents/?*.md|.claude/skills/?*.md|.claude/commands/?*.md) ;;
  *) err "no instruction text of the project: $dst" ;;
esac
p=$dst
while [ "$p" != . ]; do
  [ ! -L "$p" ] || err "symbolic link in path: $p"
  p=$(dirname "$p")
done
[ ! -d "$dst" ] || err "not a file path: $dst"
mkdir -p "$(dirname "$dst")"
tmp="$dst.put.$$"
trap 'rm -f "$tmp"' EXIT INT TERM
[ ! -f "$dst" ] || cp -p "$dst" "$tmp" # keeps the mode
cat > "$tmp"
[ -s "$tmp" ] || err "empty input, $dst left untouched"
mv -f "$tmp" "$dst" # in one step: a kill leaves the old text or the new one
echo "PUT $dst $(wc -l < "$dst" | tr -d ' ') lines"
if git check-ignore -q "$dst" 2>/dev/null; then echo "IGNORED by git: commit it with 'git add -f $dst', else a clone does not have it"; fi
