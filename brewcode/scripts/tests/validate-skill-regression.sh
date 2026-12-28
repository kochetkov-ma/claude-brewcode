#!/usr/bin/env bash
# validate-skill-regression.sh - offline regression for validate-skill.sh: contract table, the `auto` rule of shipped skills, emitted skills, awk crash, name rule, description, FM size (UTF-16 units), zsh fence traps.
# Every row runs once under sh, one also under bash; rc 1 on any failure.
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

# variant <name> [sed program] -> skill dir: the valid 19-line fixture (2 modes, one writes), edited.
variant() {
  local dir="$WORK/$1"
  mkdir -p "$dir"
  sed -e "s/^name: .*/name: $1/" -e "${2:-}" > "$dir/SKILL.md" <<'MD'
---
name: x
description: Fixture skill for the validator regression.
user-invocable: true
disable-model-invocation: true
argument-hint: "[prompt] [check|fix]"
allowed-tools: [Read]
---

# Fixture

## Prompt contract

| Mode | What it does | Mutates? |
|------|--------------|----------|
| `check` | reports | no |
| `fix` | repairs | yes |

Start the final report with one line in the user's language: `<mode> (<why>): <targets>`.
MD
  printf '%s\n' "$dir"
}

pass=0; fail=0
# expect <label> <skill-dir> <exact output line(s), in order> <want-rc> [shell] [env assignments...]
expect() {
  local label="$1" dir="$2" lines="$3" want="$4" shell="${5:-sh}" out rc=0
  shift $(($# < 5 ? $# : 5))
  out="$(env "$@" "$shell" "$VALIDATE" "$dir" 2>&1 </dev/null)" || rc=$?
  if [ "$(grep -xF -- "$lines" <<<"$out")" = "$lines" ] && [ "$rc" -eq "$want" ]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL %s [%s %s]: want rc=%s + %q; got rc=%s\n%s\n' \
      "$label" "$shell" "${*:-inherited}" "$want" "$lines" "$rc" "$out" >&2
  fi
}

# Rows of the applicability table in prompt-contract.md; row = label%want-rc%exact line%sed program.
NONE='/^argument-hint/d;/^## Prompt/d;/^|/d;/^Start/d'
SHARED="$NONE;/^user-inv/d;/^disable-/d"
SECTION_FAIL='❌ ## Prompt contract section missing, required by:'
TAB="$(printf '\t')"
NO_RULE="⚠️  the section has no rule for a run without questions: copy the \`auto\` sentences of prompt-contract.md"
ASK='s/Read/Read, AskUserQuestion/'
NO_CONTRACT='✅ No prompt contract (right only without modes and writes, or for a skill shared with other runtimes)'
CLEAN_ROW='=== Result: 23 passed, 0 failed, 0 warned ==='; CLEAN_SIZES='=== Result: 22 passed, 0 failed, 0 warned ==='
while IFS='%' read -r label want line prog; do
  expect "$label" "$(variant "$label" "$prog")" "$line" "$want"
done <<ROWS
modes-write%0%✅ Mode table (2 modes, 1 mutating)%
no-section%1%$SECTION_FAIL argument-hint (prompt-contract.md)%/^## Prompt/d
no-section-no-hint%1%$SECTION_FAIL mode table (prompt-contract.md)%/^## Prompt/d;/^argument-hint/d
no-table%1%❌ Mode table missing: the hint declares modes, add | Mode | What it does | Mutates? |%/^|/d
no-report-line%1%❌ Report line missing: 'Start the final report with one line ...' (prompt-contract.md)%/^Start/d
plan-block%1%❌ PLAN block: text before a tool call is condensed, use the report line%s/^# Fixture/PLAN — fixture/
keyword-table%0%⚠️  mode table has keyword columns: the contract chooses by meaning, drop them%s/What it does/EN keywords/
ask-no-rule%0%$NO_RULE%$ASK
ask-v2%0%$NO_RULE%$ASK;s/^Start/nobody to ask (-p) -> take the non-destructive reading.\\n&/
ask-auto-alone%0%$NO_RULE%$ASK;s/^Start/\`auto\` -> no question at all, do everything.\\n&/
ask-named-in-section%0%$NO_RULE%s/^Start/At most one \`AskUserQuestion\` call.\\n&/
ask-in-list%0%$NO_RULE%s/^allowed-tools.*/allowed-tools:\\n  - AskUserQuestion/
ask-v3%0%$CLEAN_ROW%$ASK;s/^Start/\`auto\`, or no \`AskUserQuestion\` tool -> no question.\\n&/
ask-own-words%0%$CLEAN_ROW%$ASK;s/^Start/Nobody answers, or the prompt says \`auto\`: go on.\\n&/
ask-disallowed%0%$CLEAN_ROW%s/^allowed-tools.*/&\\ndisallowed-tools: [AskUserQuestion]/
sizes-no-modes%0%$CLEAN_SIZES%s/check|fix/auto] [fast|max/;/^|/d
single-write%0%✅ Report line present%s/check|fix/<quick|full>] [--dry-run|-n/;/^|/d
hyphen-mode%1%❌ Mode table missing: the hint declares modes, add | Mode | What it does | Mutates? |%s/check/re-check/;/^|/d
write-grant%1%$SECTION_FAIL Write/Edit in allowed-tools (prompt-contract.md)%$NONE;s/Read/Read, Write/
bare%0%$NO_CONTRACT%$NONE
shared%0%✅ \$ARGUMENTS in prose only at the canonical slot%$SHARED;s/^# Fixture/# Do \$ARGUMENTS/
shared-write%0%$NO_CONTRACT%$SHARED;s/Read/Read, Write/
price%0%✅ No bare positional \$N in the body%s/^# Fixture/# Costs \$20/
positional%1%❌ Positional \$N at line(s) 10 is substituted at load -- write shell \${1}, awk \$(1), prose \\\$1%s/^# Fixture/# Costs \$5/
user-only-triggers%0%⚠️  description lists triggers, but disable-model-invocation: true keeps it from the model: use one plain sentence%s/^description: .*/description: "Makes a. Triggers: make a"/
path-token%1%❌ Path token at line(s) 10 is not the exact \${CLAUDE_PLUGIN_ROOT} or \${CLAUDE_SKILL_DIR} -- not substituted, unset in Bash%s/^# Fixture/# In \$CLAUDE_SKILL_DIR/
tab-indent%1%❌ Tab indents a frontmatter line -- CC may drop all fields, disable-model-invocation included; use spaces%s/^allowed-tools/$TAB&/
stamp%0%✅ All frontmatter keys recognized%s/^user-invocable: .*/refs_cksum: 1/
freshness%0%$CLEAN_ROW%s/^name: .*/&\\nlast_updated: "2026-12-28"\\nupdate_every: 14d\\nupdate_mode: ask\\nupdate_compress: none\\nupdate_protocol: "Commands first, the script decides."/
verify%0%⚠️  name 'verify': Claude runs this skill before every commit; rename it or set disable-model-invocation: true%/^disable-/d
ROWS
# Shipped skills that may ask carry the `auto` sentences of the contract word for word. Three have their own: publish,
# text-human without modes, and ci-tests, where "finish the work" made the model skip the plan question.
AUTO="$(sed -n '/^`auto`, or the same by meaning/,/delete nothing\.$/p' "$SCRIPT_DIR/../../references/prompt-contract.md")"
own=""
for file in "$SCRIPT_DIR"/../../../brew{code,doc,tools}/skills/*/SKILL.md; do
  section="$(awk '/^## / { p = ($0 ~ /^## Prompt contract/) } p' "$file")"
  skill="$(basename "$(dirname "$file")")"
  case "$section" in *"$AUTO"*) continue ;; *AskUserQuestion*) ;; *) continue ;; esac
  own="$own $skill"
done
if [ "$own" = " ci-tests publish text-human" ]; then pass=$((pass + 1)); else
  fail=$((fail + 1)); printf 'FAIL auto-sentences: want own wording in: ci-tests publish text-human; got:%s\n' "$own" >&2
fi
# Skills the setups emit, slots unfilled; row = skill name|template from the repo root.
while IFS='|' read -r name template; do
  mkdir "$WORK/$name"; cp "$SCRIPT_DIR/../../../$template" "$WORK/$name/SKILL.md"
  expect "emitted-$name" "$WORK/$name" '✅ ## Prompt contract section present' 0
done <<'ROWS'
superreview|brewcode/skills/superreview-setup/references/SKILL.md.template
task-board|brewtools/skills/task-board-setup/templates/skill.md
task-spec|brewtools/skills/task-board-setup/templates/task-spec.md
memory-sync|brewdoc/skills/memory-sync-setup/references/SKILL.md.template
ROWS
# No shipped or emitted skill lacks the rule for a run without questions.
noisy=""
for dir in "$SCRIPT_DIR"/../../../brew{code,doc,tools}/skills/*/ "$WORK"/{superreview,task-board,task-spec,memory-sync}/; do
  [ -f "$dir/SKILL.md" ] || continue
  out="$(sh "$VALIDATE" "$dir" 2>&1)" || noisy="$noisy rc:$dir"
  case "$out" in *"$NO_RULE"*) noisy="$noisy $dir" ;; esac
done
if [ -z "$noisy" ]; then pass=$((pass + 1)); else
  fail=$((fail + 1)); printf 'FAIL shipped-rule: want no warning about questions, got:%s\n' "$noisy" >&2
fi
expect "modes-write" "$WORK/modes-write" '✅ Mode table (2 modes, 1 mutating)' 0 bash
REF_TABLE="$(variant table-in-reference '/^|/d')"
mkdir "$REF_TABLE/references"; grep '^|' "$WORK/modes-write/SKILL.md" > "$REF_TABLE/references/modes.md"
expect "table-in-reference" "$REF_TABLE" '✅ Mode table (2 modes, 1 mutating)' 0
LONG="$(printf 'ж%.0s' {1..401})"
expect "long-description" "$(variant long-description "s/^description: .*/description: $LONG/")" \
  '⚠️  description is 401 chars, house limit 400' 0 sh LC_ALL=C

# A crashed awk is a failure and prints no ✅ for the checks it feeds; row = failing call (0 = all)%lost ✅ rows%failures%lines.
CRASH="$(variant awk-crash 's/check|fix/--dry-run/;/^|/d')"
mkdir "$CRASH/references" "$WORK/bin"; printf '# R\n' > "$CRASH/references/r.md"
CLEAN="$(sh "$VALIDATE" "$CRASH" | sed -n 's/^=== Result: \([0-9]*\) passed, 0 failed, 0 warned ===$/\1/p')"
cat > "$WORK/bin/awk" <<SHIM
#!/bin/sh
n=\$((\$(cat "$WORK/calls") + 1)); echo "\$n" > "$WORK/calls"
case "\$AWK_FAIL_AT" in 0|"\$n") exit 3 ;; esac
exec $(command -v awk) "\$@"
SHIM
chmod +x "$WORK/bin/awk"
while IFS='%' read -r call lost failed lines; do
  echo 0 > "$WORK/calls"
  expect "awk-crash-$call" "$CRASH" "$(printf '%b' "$lines")
=== Result: $((CLEAN - lost)) passed, $failed failed, 0 warned ===" 1 sh "PATH=$WORK/bin:$PATH" "AWK_FAIL_AT=$call"
done <<'ROWS'
1%0%1%❌ mode table scan crashed: awk rc 3
2%1%1%❌ positional scan crashed: awk rc 3
3%1%1%❌ path-token scan crashed: awk rc 3
4%6%1%❌ fence scan (checks 19-24) crashed: awk rc 3
5%6%1%❌ fence scan (checks 19-24) crashed: awk rc 3
0%8%4%❌ mode table scan crashed: awk rc 3\n❌ positional scan crashed: awk rc 3\n❌ path-token scan crashed: awk rc 3\n❌ fence scan (checks 19-24) crashed: awk rc 3
ROWS

# Name rule (Agent Skills spec): a-z/0-9 words joined by single hyphens; row = name|want-rc|exact line.
KEBAB_HINT='is not valid kebab-case (a-z/0-9 words joined by single hyphens)'
while IFS='|' read -r name want line; do
  expect "name-$name" "$(variant "$name")" "$line" "$want"
done <<ROWS
a-b|0|✅ name: 'a-b' (3 chars)
a-|1|❌ name 'a-' $KEBAB_HINT
a--b|1|❌ name 'a--b' $KEBAB_HINT
-a|1|❌ name '-a' $KEBAB_HINT
ship|0|⚠️  name 'ship' is reserved -- the skill may not load; rename it
ROWS

# Frontmatter shape: leading blank line; unquoted description with ': '.
LB="$(variant lead-blank)"; { printf '\n'; cat "$LB/SKILL.md"; } > "$LB/t" && mv "$LB/t" "$LB/SKILL.md"
expect "lead-blank" "$LB" '❌ Opening --- must be line 1 of SKILL.md (else CC drops all frontmatter fields)' 1
expect "unquoted-desc-warn" "$(variant unq-desc 's/^description: .*/description: Creates things. Also: more things/')" \
  "⚠️  description is unquoted and holds ': ' or ' #' -- strict YAML parsers reject it, quote it" 0

# 2.1.340 FM size = UTF-16 units incl. trailing \n (probed: 65536 loads, 65537 fails); pads mix ASCII, ж (1 unit), astral 𝕏 (2 units).
# make_fm_units <name> <units> -> fixture whose FM is exactly <units> UTF-16 units (base FM is ASCII).
make_fm_units() {
  local dir close base rest
  dir="$(variant "$1")"
  close="$(grep -n '^---$' "$dir/SKILL.md" | sed -n '2s/:.*//p')"
  base="$(sed -n "2,$((close - 1))p" "$dir/SKILL.md" | LC_ALL=C wc -c | tr -d ' ')"
  # Added: 'metadata:\n' 10 + '  pad: "' 8 + 𝕏 2 + ж x30000 + a x rest + '"\n' 2.
  rest=$(($2 - base - 10 - 8 - 2 - 30000 - 2))
  LC_ALL=C awk -v r="$rest" 'NR == 1 { print; print "metadata:"; printf "  pad: \"𝕏"; for (i = 0; i < 30000; i++) printf "ж"; for (i = 0; i < r; i++) printf "a"; print "\""; next } 1' \
    "$dir/SKILL.md" > "$dir/t" && mv "$dir/t" "$dir/SKILL.md"
  printf '%s\n' "$dir"
}
AT="$(make_fm_units fm-at-limit 65536)"
OVER="$(make_fm_units fm-over-limit 65537)"
for loc in "LC_ALL=C" ""; do
  set --
  [ -z "$loc" ] || set -- "$loc"
  expect "fm-at-limit" "$AT" '✅ Frontmatter 65536 chars (max 65536)' 0 sh "$@"
  expect "fm-over-limit" "$OVER" '❌ frontmatter 65537 chars, over 64 KB (65536 chars): CC 2.1.340+ does not load it (/status names it)' 1 sh "$@"
done

# Checks 19 (`args-*`) and 24 zsh traps; row = label%want-rc%exact line (@F = ZSH_FAIL)%fence body (\n = newline). Fixture is 19 lines, body at 22.
ZSH_FAIL="-- shellcheck disable=SC2086 (zsh never splits \$VAR: use an array), unquoted == word (use =), \$PIPESTATUS/\$BASH_REMATCH/\$BASH_SOURCE (unset in zsh), \${A[0]} (zsh arrays are 1-based); see design-patterns.md Executable Bash"
while IFS='%' read -r label want line body; do
  dir="$(variant "zsh-$label")"
  # shellcheck disable=SC2016  # literal fence markers
  printf '\n```bash\n%b\n```\n' "$body" >> "$dir/SKILL.md"
  expect "zsh-$label" "$dir" "${line/@F/$ZSH_FAIL}" "$want"
done <<'ROWS'
args-stdin%0%✅ $ARGUMENTS in shell fences only via the canonical heredoc (or absent)%bash x.sh put <<'__SKILL_ARGS__'\n$ARGUMENTS\n__SKILL_ARGS__
args-quoted%1%❌ $ARGUMENTS in a shell fence at line(s) 22 outside the canonical form -- bash "<script>" <<'__SKILL_ARGS__' / $ARGUMENTS / __SKILL_ARGS__, one line each; with bare Bash in allowed-tools also IFS= read -r -d '' ARGS <<'__SKILL_ARGS__' || true (prompt-contract.md)%bash x.sh put "$ARGUMENTS"
sc2086%1%❌ zsh-unsafe shell fence line(s) 22 @F%# shellcheck disable=SC2086\ncmd $A
eqeq%1%❌ zsh-unsafe shell fence line(s) 22,23 @F%[ "$a" == b ] && echo x\nif ! [ -n "$a" ] || [ $a == "b" ]; then :; fi
eqeq-word%1%❌ zsh-unsafe shell fence line(s) 22 @F%test "$a" == b\necho $(( 1 == 1 ))
bashonly%1%❌ zsh-unsafe shell fence line(s) 22,23,24 @F%echo "${PIPESTATUS[1]}"\nD=$(dirname "$BASH_SOURCE")\necho $BASH_REMATCH
idx0%1%❌ zsh-unsafe shell fence line(s) 23 @F%A=(x y)\necho "${A[0]}"
dbl-bracket%0%✅ No zsh-unsafe spelling in shell fences%[[ $a == b ]] && echo x
quoted%0%✅ No zsh-unsafe spelling in shell fences%[ "$a" = "==" ] && awk '{ if (NR == 1) print }' f && echo '$PIPESTATUS ${A[0]}'
comment%0%✅ No zsh-unsafe spelling in shell fences%echo hi  # not $PIPESTATUS or ${A[0]}
shebang%0%✅ No zsh-unsafe spelling in shell fences%#!/usr/bin/env bash\n[ "$a" == b ]\necho "${PIPESTATUS[0]}"
shebang-indented%0%✅ No zsh-unsafe spelling in shell fences%  #!/usr/bin/env bash\n[ "$a" == b ]
heredoc%0%✅ No zsh-unsafe spelling in shell fences%cat <<'EOF' > s.sh\necho "${A[0]}" "$BASH_SOURCE"\nEOF
multiline-sq%0%✅ No zsh-unsafe spelling in shell fences%bash -c '\n[ "$x" == y ]\n'
multiline-brackets%0%✅ No zsh-unsafe spelling in shell fences%a=b; c=d\nif [[ $a == b &&\n      $c == d ]]; then echo ok; fi\nif (( a == 1 &&\n  a == 1 )); then echo ok; fi
escaped-names%0%✅ No zsh-unsafe spelling in shell fences%bash -c "a | b; echo \\${PIPESTATUS[0]}"\necho "\\$BASH_SOURCE is bash-only" \\${A[0]}
comment-char-in-dq%1%❌ zsh-unsafe shell fence line(s) 22,23 @F%echo "a # b" && [ $a == b ]\necho "x # $PIPESTATUS"
apostrophe-in-dq%1%❌ zsh-unsafe shell fence line(s) 22 @F%echo "it's" && [ a == b ] && echo 'x'
lazy-dbl-bracket%1%❌ zsh-unsafe shell fence line(s) 22 @F%[[ -n a ]] && [ a == b ] && [[ -n c ]]
heredoc-word-in-comment%1%❌ zsh-unsafe shell fence line(s) 23 @F%# write with <<EOF\necho "${PIPESTATUS[1]}"
heredoc-word-in-string%1%❌ zsh-unsafe shell fence line(s) 23 @F%echo "use <<EOF"\necho "${PIPESTATUS[1]}"
arith-shift%1%❌ zsh-unsafe shell fence line(s) 23 @F%(( x = 1 << y ))\necho "${PIPESTATUS[1]}"
heredoc-in-cmdsub%1%❌ zsh-unsafe shell fence line(s) 26 @F%Y="$(cat <<'P'\n[ a == b ] $PIPESTATUS\nP\n)"\n[ a == b ]
ansi-c-quote%1%❌ zsh-unsafe shell fence line(s) 23 @F%echo $'it\\'s'\necho "$PIPESTATUS"
heredoc-unquoted-body%1%❌ zsh-unsafe shell fence line(s) 23 @F%cat <<EOF\n${A[0]} \\$PIPESTATUS\nEOF
ROWS

# Check 19, grants: `read` or text behind the heredoc word needs bare Bash; row = label%allowed-tools%warned (0 or 1)%first line.
while IFS='%' read -r label tools warned first; do
  dir="$(variant "grant-$label" "s/^allowed-tools: .*/allowed-tools: $tools/")"
  # shellcheck disable=SC2016  # literal fence and token
  printf '\n```bash\n%s\n$ARGUMENTS\n__SKILL_ARGS__\n```\n' "$first" >> "$dir/SKILL.md"
  line="=== Result: 23 passed, 0 failed, 0 warned ==="
  [ "$warned" -eq 0 ] || line="⚠️  \$ARGUMENTS heredoc at line(s) 23 is refused under a scoped Bash rule -- no \`read\`, nothing behind the heredoc word: give it to the script as stdin (prompt-contract.md)"
  expect "grant-$label" "$dir" "$line" 0
done <<'ROWS'
read-scoped%[Bash(bash x.sh *)]%1%IFS= read -r -d '' ARGS <<'__SKILL_ARGS__' || true
behind-scoped%[Bash(bash x.sh *)]%1%bash x.sh put <<'__SKILL_ARGS__' && echo ok
stdin-scoped%[Bash(bash x.sh *)]%0%bash x.sh put <<'__SKILL_ARGS__'
read-bare%[Bash, Bash(bash x.sh *)]%0%IFS= read -r -d '' ARGS <<'__SKILL_ARGS__' || true
ROWS

# Check 24 also scans the skill's references/**/*.md; hits are named by relative path.
REF="$(variant zsh-references)"
mkdir -p "$REF/references/sub"
# shellcheck disable=SC2016  # literal fence markers
printf '# R\n\n```bash\n[ a == b ]\n```\n' > "$REF/references/sub/r.md"
expect "zsh-references" "$REF" "❌ zsh-unsafe shell fence line(s) references/sub/r.md:4 $ZSH_FAIL" 1

printf '=== validate-skill regression (contract, awk crash, name, size, zsh): %s passed, %s failed ===\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
