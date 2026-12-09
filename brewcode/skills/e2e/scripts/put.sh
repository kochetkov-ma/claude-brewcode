#!/bin/sh
# put.sh <path>: stdin -> owned e2e file under .claude/; CC denies Write/Edit and shell redirects there.
set -eu
[ -z "${ZSH_VERSION:-}" ] || emulate sh

err() { echo "put: $*" >&2; }

dst=${1:-}
case "$dst" in "$PWD"/*) dst=${dst#"$PWD"/} ;; esac
case "$dst" in
  *..*) err "'..' not allowed: $dst"; exit 2 ;;
  .claude/e2e/?*) ;;
  .claude/rules/e2e-*.md|.claude/agents/e2e-*.md)
    case "${dst#.claude/*/}" in */*) err "nested path not allowed: $dst"; exit 2 ;; esac ;;
  *) err "not an owned path (.claude/e2e/**, .claude/rules/e2e-*.md, .claude/agents/e2e-*.md): $dst"; exit 2 ;;
esac
case "$dst" in */) err "not a file path: $dst"; exit 2 ;; esac
p=$dst
while [ "$p" != . ]; do
  [ ! -L "$p" ] || { err "symbolic link in path: $p"; exit 2; }
  p=$(dirname "$p")
done
mkdir -p "$(dirname "$dst")"
tmp="$dst.put.$$"
trap 'rm -f "$tmp"' EXIT INT TERM
cat > "$tmp"
[ -s "$tmp" ] || { err "empty input, $dst left untouched"; exit 2; }
cat "$tmp" > "$dst"
echo "PUT $dst $(wc -c < "$dst" | tr -d ' ') bytes"
