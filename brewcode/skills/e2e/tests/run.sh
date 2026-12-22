#!/usr/bin/env bash
# Table-driven tests: scripts/put.sh writes only under .claude/e2e/; the references keep the rule ids user projects cite.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TMP="$(mktemp -d)"; readonly TMP
export GIT_CONFIG_GLOBAL=/dev/null XDG_CONFIG_HOME="$TMP" # the ignore list of this machine may name .claude/
trap 'case "$TMP" in "${TMPDIR:-/tmp}"*|/tmp/*|/private/*) rm -rf -- "$TMP" ;; esac' EXIT

# name | seed (path=body, link:path=target, or git:<ignored>) | dest (ROOT = abs project) | stdin | rc | stdout | resulting body (ABSENT = no file)
ROWS=$(cat <<'T'
new file|-|.claude/e2e/rules/project.md|{}|0|PUT .claude/e2e/rules/project.md 2 bytes|{}
nested scenario, absolute path|-|ROOT/.claude/e2e/scenarios/auth/login.md|s|0|PUT .claude/e2e/scenarios/auth/login.md 1 bytes|s
overwrite|.claude/e2e/a.md=old|.claude/e2e/a.md|new|0|PUT .claude/e2e/a.md 3 bytes|new
path outside .claude/e2e|-|.claude/agents/e2e-reviewer.md|x|2||ABSENT
dot-dot escape|-|.claude/e2e/../settings.json|x|2||ABSENT
folder instead of a file|-|.claude/e2e/scenarios/|x|2||ABSENT
empty input keeps the file|.claude/e2e/a.md=keep|.claude/e2e/a.md||2||keep
symlinked e2e folder|link:.claude/e2e=elsewhere|.claude/e2e/a.md|x|2||ABSENT
folder that git ignores|git:.claude/|.claude/e2e/a.md|x|0|PUT .claude/e2e/a.md 1 bytes; IGNORED by git: 'git add -f .claude/e2e', else a clone has no scenarios|x
git ignores something else|git:build/|.claude/e2e/a.md|x|0|PUT .claude/e2e/a.md 1 bytes|x
T
)
fail=0; n=0
while IFS='|' read -r name seed dest input want_rc want_out want_body; do
  n=$((n + 1))
  # GIVEN a project root with the row's seed file or symlink
  mkdir -p "$TMP/$n/.claude" "$TMP/$n/elsewhere"; root=$(cd "$TMP/$n" && pwd -P)
  case "$seed" in
    link:*) s=${seed#link:}; ln -s "$root/${s#*=}" "$root/${s%%=*}" ;;
    git:*) git init -q "$root"; echo "${seed#git:}" > "$root/.gitignore" ;;
    -) ;;
    *) mkdir -p "$(dirname "$root/${seed%%=*}")"; printf '%s' "${seed#*=}" > "$root/${seed%%=*}" ;;
  esac
  # WHEN put.sh gets the row's stdin
  out=$(cd "$root" && printf '%s' "$input" | bash "$HERE/../scripts/put.sh" "${dest/ROOT/$root}" 2>/dev/null); rc=$?; out=${out//$'\n'/; }
  file="$root/${dest#ROOT/}"; body=ABSENT; [ ! -f "$file" ] || body=$(cat "$file")
  # THEN rc, stdout and bytes match the row exactly
  if [ "$rc|$out|$body" != "$want_rc|$want_out|$want_body" ]; then
    printf 'FAIL put %s\n  want %s\n  got  %s\n' "$name" "$want_rc|$want_out|$want_body" "$rc|$out|$body"; fail=1
  fi
done <<<"$ROWS"

# GIVEN a file with mode 600 WHEN put.sh is killed at its last step, then runs again THEN the old text is whole, the new one keeps the mode
mkdir -p "$TMP/kill/.claude/e2e" "$TMP/bin"; printf 'the owner wrote this' > "$TMP/kill/.claude/e2e/a.md"; chmod 600 "$TMP/kill/.claude/e2e/a.md"
printf '#!/bin/sh\nkill -9 $PPID\n' > "$TMP/bin/mv"; chmod +x "$TMP/bin/mv"
put() { (cd "$TMP/kill" && printf new | PATH="$1$PATH" bash "$HERE/../scripts/put.sh" .claude/e2e/a.md >/dev/null 2>&1); echo "$? $(cat "$TMP/kill/.claude/e2e/a.md")"; }
got="$(put "$TMP/bin:" 2>/dev/null); $(put ''); $(find "$TMP/kill/.claude/e2e/a.md" -perm 600 | wc -l | tr -d ' ')"
[ "$got" = '137 the owner wrote this; 0 new; 1' ] || { printf 'FAIL killed write\n  got  %s\n' "$got"; fail=1; }

# GIVEN the references user projects cite by path WHEN their rule ids are read THEN every frozen id is one table row, and the architecture cites the same four
ids() { grep -oE "$1" "$HERE/../references/$2" | tr -d '| ' | paste -sd' ' -; }
got="rows: $(ids '^\| [A-Z][0-9]+ \|' e2e-rules.md); mentions: $(ids '\b[SDIARP][0-9]+\b' e2e-rules.md); architecture: $(ids '\b[SDIARP][0-9]+\b' e2e-architecture.md | tr ' ' '\n' | sort -u | paste -sd' ' -)"
all='S1 S2 S3 S4 S5 S6 D1 D2 D3 D4 D5 I1 I2 I3 A1 A2 A3 A4 A5 A6 A7 A8 R1 R2 R3 R4 R5 P1 P2 P3'
want="rows: $all; mentions: $all; architecture: A8 D2 D5 R5"
[ "$got" = "$want" ] || { printf 'FAIL frozen rule ids\n  want %s\n  got  %s\n' "$want" "$got"; fail=1; }

[ "$fail" -eq 0 ] && echo "e2e: $((n + 2)) passed"
exit "$fail"
