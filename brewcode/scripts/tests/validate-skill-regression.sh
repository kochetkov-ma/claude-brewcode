#!/usr/bin/env bash
# validate-skill-regression.sh - offline regression for validate-skill.sh: locale-independent Cyrillic check, standalone exemption, name rule, FM size (UTF-16 units), reserved name, zsh fence traps (check 24).
# Cyrillic cases run under sh and bash x LC_ALL=C, LANG=C.UTF-8, inherited locale; rc 1 on any failure.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VALIDATE="$SCRIPT_DIR/../validate-skill.sh"

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  sed -n '2,3p' "$0" | sed 's/^# \{0,1\}//'
  exit 0
fi

WORK="$(mktemp -d)"
WORK_ROOT="${TMPDIR:-/tmp}"; WORK_ROOT="${WORK_ROOT%/}"
readonly WORK WORK_ROOT
trap 'case "$WORK" in "$WORK_ROOT"/?*|/tmp/?*) rm -rf -- "$WORK" || true ;; esac' EXIT

# make_skill <name> <ru-cell-1> <ru-cell-2> -> skill dir with a 2-mode keyword table.
make_skill() {
  local dir="$WORK/$1"
  mkdir -p "$dir"
  cat > "$dir/SKILL.md" <<MD
---
name: $1
description: Fixture skill for the locale-independent Cyrillic mode-table regression.
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [check|fix]"
allowed-tools: [Read]
---

# Fixture

## Prompt contract

| Mode | EN keyword | RU keyword | Mutates? |
|------|------------|------------|----------|
| check | check | $2 | no |
| fix | fix | $3 | yes |

PLAN — fixture:$1
INPUT: x
MODE: x
SCOPE: x
DO: x
RESULT: x
MD
  printf '%s\n' "$dir"
}

POS="$(make_skill fixture-ru 'проверь' 'исправь')"
POS_YO="$(make_skill fixture-yo 'ёж' 'ёлка')"
NEG="$(make_skill fixture-en 'check-ru' 'fix-ru')"
OK_LINE='✅ Mode table (2 modes) has Mutates? column + RU keyword'
FAIL_LINE='❌ Mode table (2 modes): missing Cyrillic (RU) keyword'

pass=0; fail=0
# expect <label> <skill-dir> <exact-line> <want-rc> <shell> [env assignments...]
expect() {
  local label="$1" dir="$2" line="$3" want="$4" shell="$5"; shift 5
  local out rc=0
  out="$(env "$@" "$shell" "$VALIDATE" "$dir" 2>&1 </dev/null)" || rc=$?
  # Here-string: `printf | grep -q` under pipefail SIGPIPEs printf on an early match -> false FAIL.
  if grep -qxF -- "$line" <<<"$out" && [ "$rc" -eq "$want" ]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL %s [%s %s]: want rc=%s + line %q; got rc=%s\n%s\n' \
      "$label" "$shell" "${*:-inherited}" "$want" "$line" "$rc" "$out" >&2
  fi
}

for shell in sh bash; do
  for loc in "LC_ALL=C" "LC_ALL=POSIX" "LC_ALL=C.UTF-8" "LANG=C.UTF-8" ""; do
    set --
    [ -z "$loc" ] || set -- -u LC_ALL -u LANG "$loc"
    expect "positive-cyrillic" "$POS" "$OK_LINE" 0 "$shell" "$@"
    expect "positive-yo" "$POS_YO" "$OK_LINE" 0 "$shell" "$@"
    expect "negative-no-cyrillic" "$NEG" "$FAIL_LINE" 1 "$shell" "$@"
  done
done

# make_bare <parent> -> contract-less skill under a marketplace root (marketplace.json, no plugin.json).
MKT="$WORK/mkt"
mkdir -p "$MKT/.claude-plugin"
printf '{}\n' > "$MKT/.claude-plugin/marketplace.json"
make_bare() {
  local dir="$MKT/$1/bare"
  mkdir -p "$dir"
  printf -- '---\nname: bare\ndescription: Fixture standalone skill without a prompt contract.\n---\n\n# Bare\n\nBody.\n' > "$dir/SKILL.md"
  (cd "$dir" && pwd)
}
for parent in skills openclaw; do
  dir="$(make_bare "$parent")"
  for shell in sh bash; do
    expect "standalone-$parent" "$dir" "✅ argument-hint exempt (standalone root skill): $dir" 0 "$shell"
  done
done
OTHER="$(make_bare other)"
for shell in sh bash; do
  expect "not-standalone-other" "$OTHER" '❌ argument-hint missing in frontmatter — prompt contract requires a prompt-first hint (section 1)' 1 "$shell"
done

# Name rule (Agent Skills spec): a-z/0-9 words joined by single hyphens; row = name|want-rc|exact line.
KEBAB_HINT='is not valid kebab-case (a-z/0-9 words joined by single hyphens)'
while IFS='|' read -r name want line; do
  dir="$(make_skill "$name" 'проверь' 'исправь')"
  for shell in sh bash; do
    expect "name-$name" "$dir" "$line" "$want" "$shell"
  done
done <<ROWS
a-b|0|✅ name: 'a-b' (3 chars)
a-|1|❌ name 'a-' $KEBAB_HINT
a--b|1|❌ name 'a--b' $KEBAB_HINT
-a|1|❌ name '-a' $KEBAB_HINT
ROWS

# Frontmatter shape: variants of a valid fixture (leading blank line; unquoted description with ': ').
mk_variant() {
  local dir="$WORK/$1"; mkdir -p "$dir"; cp "$(make_skill "src-$1" 'проверь' 'исправь')/SKILL.md" "$dir/SKILL.md"
  sed -i.bak "s/^name: src-$1/name: $1/" "$dir/SKILL.md"; rm -f "$dir/SKILL.md.bak"
  printf '%s\n' "$dir"
}
LB="$(mk_variant lead-blank)"; { printf '\n'; cat "$LB/SKILL.md"; } > "$LB/t" && mv "$LB/t" "$LB/SKILL.md"
UQ="$(mk_variant unq-desc)"; sed -i.bak 's/^description: .*/description: Creates things. Triggers: make a, make b/' "$UQ/SKILL.md"; rm -f "$UQ/SKILL.md.bak"
for shell in sh bash; do
  expect "lead-blank" "$LB" '❌ Opening --- must be line 1 of SKILL.md (else CC drops all frontmatter fields)' 1 "$shell"
  expect "unquoted-desc-warn" "$UQ" "⚠️  description is unquoted and holds ': ' or ' #' -- strict YAML parsers reject it, quote it" 0 "$shell"
done

# 2.1.340 FM size = UTF-16 units incl. trailing \n (probed: 65536 loads, 65537 fails). Cyrillic FM of
# ~70 KB bytes but ~40K chars loads; boundary pads mix ASCII, ж (1 unit), astral 𝕏 (2 units).
BIG="$(mk_variant fm-multibyte)"
awk 'NR == 1 { print; print "metadata:"; for (i = 1000; i < 2000; i++) { printf "  k%d: ", i; for (j = 0; j < 30; j++) printf "ж"; print "" }; next } 1' \
  "$BIG/SKILL.md" > "$BIG/t" && mv "$BIG/t" "$BIG/SKILL.md"
# make_fm_units <name> <units> -> fixture whose FM is exactly <units> UTF-16 units (base FM is ASCII).
make_fm_units() {
  local dir close base rest
  dir="$(mk_variant "$1")"
  close="$(grep -n '^---$' "$dir/SKILL.md" | sed -n '2s/:.*//p')"
  base="$(sed -n "2,$((close - 1))p" "$dir/SKILL.md" | LC_ALL=C wc -c | tr -d ' ')"
  # Added: 'metadata:\n' 10 + '  pad: "' 8 + 𝕏 2 + ж x100 + a x rest + '"\n' 2.
  rest=$(($2 - base - 10 - 8 - 2 - 100 - 2))
  LC_ALL=C awk -v r="$rest" 'NR == 1 { print; print "metadata:"; printf "  pad: \"𝕏"; for (i = 0; i < 100; i++) printf "ж"; for (i = 0; i < r; i++) printf "a"; print "\""; next } 1' \
    "$dir/SKILL.md" > "$dir/t" && mv "$dir/t" "$dir/SKILL.md"
  printf '%s\n' "$dir"
}
AT="$(make_fm_units fm-at-limit 65536)"
OVER="$(make_fm_units fm-over-limit 65537)"
RSV="$(make_skill computer-use 'проверь' 'исправь')"
for shell in sh bash; do
  for loc in "LC_ALL=C" "LC_ALL=C.UTF-8" ""; do
    set --
    [ -z "$loc" ] || set -- -u LC_ALL -u LANG "$loc"
    expect "fm-multibyte" "$BIG" '✅ Frontmatter 40227 chars (max 65536)' 0 "$shell" "$@"
    expect "fm-at-limit" "$AT" '✅ Frontmatter 65536 chars (max 65536)' 0 "$shell" "$@"
    expect "fm-over-limit" "$OVER" '❌ frontmatter 65537 chars, over 64 KB (65536 chars): CC 2.1.340+ does not load it (/status names it)' 1 "$shell" "$@"
  done
  expect "reserved-name-warn" "$RSV" "⚠️  name 'computer-use' is reserved (synced, anthropic-skills: claude.ai sync; computer-use: Macs with computer use on, 2.1.332+) -- the SK may not load; rename it" 0 "$shell"
done

# Check 24 zsh traps; row = label%want-rc%exact line (@F = ZSH_FAIL)%fence body (\n = newline). Fixture is 24 lines, body at 27.
ZSH_FAIL="-- shellcheck disable=SC2086 (zsh never splits \$VAR: use an array), unquoted == word (use =), \$PIPESTATUS/\$BASH_REMATCH/\$BASH_SOURCE (unset in zsh), \${A[0]} (zsh arrays are 1-based); see design-patterns.md Executable Bash"
while IFS='%' read -r label want line body; do
  dir="$(mk_variant "zsh-$label")"
  # shellcheck disable=SC2016  # literal fence markers
  printf '\n```bash\n%b\n```\n' "$body" >> "$dir/SKILL.md"
  for shell in sh bash; do
    expect "zsh-$label" "$dir" "${line/@F/$ZSH_FAIL}" "$want" "$shell"
  done
done <<'ROWS'
sc2086%1%❌ zsh-unsafe shell fence line(s) 27 @F%# shellcheck disable=SC2086\ncmd $A
eqeq%1%❌ zsh-unsafe shell fence line(s) 27,28 @F%[ "$a" == b ] && echo x\nif ! [ -n "$a" ] || [ $a == "b" ]; then :; fi
eqeq-word%1%❌ zsh-unsafe shell fence line(s) 27 @F%test "$a" == b\necho $(( 1 == 1 ))
bashonly%1%❌ zsh-unsafe shell fence line(s) 27,28,29 @F%echo "${PIPESTATUS[1]}"\nD=$(dirname "$BASH_SOURCE")\necho $BASH_REMATCH
idx0%1%❌ zsh-unsafe shell fence line(s) 28 @F%A=(x y)\necho "${A[0]}"
dbl-bracket%0%✅ No zsh-unsafe spelling in shell fences%[[ $a == b ]] && echo x
quoted%0%✅ No zsh-unsafe spelling in shell fences%[ "$a" = "==" ] && awk '{ if (NR == 1) print }' f && echo '$PIPESTATUS ${A[0]}'
comment%0%✅ No zsh-unsafe spelling in shell fences%echo hi  # not $PIPESTATUS or ${A[0]}
shebang%0%✅ No zsh-unsafe spelling in shell fences%#!/usr/bin/env bash\n[ "$a" == b ]\necho "${PIPESTATUS[0]}"
shebang-indented%0%✅ No zsh-unsafe spelling in shell fences%  #!/usr/bin/env bash\n[ "$a" == b ]
heredoc%0%✅ No zsh-unsafe spelling in shell fences%cat <<'EOF' > s.sh\necho "${A[0]}" "$BASH_SOURCE"\nEOF
multiline-sq%0%✅ No zsh-unsafe spelling in shell fences%bash -c '\n[ "$x" == y ]\n'
multiline-brackets%0%✅ No zsh-unsafe spelling in shell fences%a=b; c=d\nif [[ $a == b &&\n      $c == d ]]; then echo ok; fi\nif (( a == 1 &&\n  a == 1 )); then echo ok; fi
escaped-names%0%✅ No zsh-unsafe spelling in shell fences%bash -c "a | b; echo \\${PIPESTATUS[0]}"\necho "\\$BASH_SOURCE is bash-only" \\${A[0]}
comment-char-in-dq%1%❌ zsh-unsafe shell fence line(s) 27,28 @F%echo "a # b" && [ $a == b ]\necho "x # $PIPESTATUS"
apostrophe-in-dq%1%❌ zsh-unsafe shell fence line(s) 27 @F%echo "it's" && [ a == b ] && echo 'x'
lazy-dbl-bracket%1%❌ zsh-unsafe shell fence line(s) 27 @F%[[ -n a ]] && [ a == b ] && [[ -n c ]]
heredoc-word-in-comment%1%❌ zsh-unsafe shell fence line(s) 28 @F%# write with <<EOF\necho "${PIPESTATUS[1]}"
heredoc-word-in-string%1%❌ zsh-unsafe shell fence line(s) 28 @F%echo "use <<EOF"\necho "${PIPESTATUS[1]}"
arith-shift%1%❌ zsh-unsafe shell fence line(s) 28 @F%(( x = 1 << y ))\necho "${PIPESTATUS[1]}"
heredoc-in-cmdsub%1%❌ zsh-unsafe shell fence line(s) 31 @F%Y="$(cat <<'P'\n[ a == b ] $PIPESTATUS\nP\n)"\n[ a == b ]
ansi-c-quote%1%❌ zsh-unsafe shell fence line(s) 28 @F%echo $'it\\'s'\necho "$PIPESTATUS"
heredoc-unquoted-body%1%❌ zsh-unsafe shell fence line(s) 28 @F%cat <<EOF\n${A[0]} \\$PIPESTATUS\nEOF
ROWS

# Check 24 also scans the skill's references/**/*.md; hits are named by relative path.
REF="$(mk_variant zsh-references)"
mkdir -p "$REF/references/sub"
# shellcheck disable=SC2016  # literal fence markers
printf '# R\n\n```bash\n[ a == b ]\n```\n' > "$REF/references/sub/r.md"
for shell in sh bash; do
  expect "zsh-references" "$REF" "❌ zsh-unsafe shell fence line(s) references/sub/r.md:4 $ZSH_FAIL" 1 "$shell"
done

printf '=== validate-skill regression (Cyrillic, standalone, name, size, zsh): %s passed, %s failed ===\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
