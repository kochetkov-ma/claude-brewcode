#!/usr/bin/env bash
# brewdoc:memory-sync-setup: writes and maintains the project-local .claude/skills/memory-sync/; modes: usage() at the end.
set -euo pipefail
export LC_ALL=C

SKILL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REFS="$SKILL_DIR/references"
TARGET=.claude/skills/memory-sync
BODY="$TARGET/SKILL.md"
PARKED="$BODY.disabled"
# The only file of the project itself; all others are byte copies.
CARD="$TARGET/references/project.md"
OWNER="brewdoc:memory-sync-setup"
OLD_NAMES="memory-guide.md agent-audit.md prompting-guide.md hard-sync.md verify.sh"
# In the order they are written: without SKILL.md, the last one, Claude Code sees no skill.
FILE_NAMES="writer.md checker.md docs-guide.md $OLD_NAMES SKILL.md"
# Texts of 6.3.0-7.0.1, for installs without a record of their own.
OLD_SUMS="memory-guide.md:2864546515 memory-guide.md:3901842796 agent-audit.md:1870952370 agent-audit.md:713904818 agent-audit.md:2858094142
agent-audit.md:3908270847 prompting-guide.md:118892730 prompting-guide.md:322917630 prompting-guide.md:2159458741 hard-sync.md:3563823822"
# verify.sh of 6.16, of 7.0 and of a build that kept no sum of it.
OLD_SCRIPTS="verify.sh:3628045740 verify.sh:2475650473 verify.sh:864214730"
FILES=('(' -type f -o -type l ')')

die() { printf '❌ FAILED: %s\n' "$*" >&2; exit 1; }

NEW=
TMP=$(mktemp -d "${TMPDIR:-/tmp}/memory-sync-setup.XXXXXX") || die "cannot create a temp folder"
trap 'rm -rf -- "$TMP"; [ -z "$NEW" ] || rm -f -- "$NEW"' EXIT

VERSION=$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$SKILL_DIR/../../.claude-plugin/plugin.json" 2>/dev/null | head -n 1 || true)
CONTENT_VERSION=$(sed -n 's/.*brewcode-meta:.* content_version=\([0-9][0-9.]*\).*/\1/p' "$SKILL_DIR/SKILL.md" 2>/dev/null | head -n 1 || true)
# The line for CLAUDE.md stands once, here. AGENTS.md is read by other tools too.
LINE='After every finished large task run `/memory-sync`.'
LINE_AGENTS="${LINE%.} (Claude Code only)."
LINE_HOMES="CLAUDE.md .claude/CLAUDE.md AGENTS.md .claude/AGENTS.md"
need_plugin() {
  if [ -z "$VERSION" ] || [ -z "$CONTENT_VERSION" ]; then die "cannot read the plugin version or the content_version of $SKILL_DIR/SKILL.md: reinstall brewdoc"; fi
  for _n in $FILE_NAMES; do [ -f "$(src "$_n")" ] || die "missing $(src "$_n"): reinstall brewdoc"; done
}

# ── project root: CLAUDE_PROJECT_DIR -> nearest .git -> nearest .claude; a profile folder is never a root ──
is_profile_parent() {
  _pp=$(cd "$1" 2>/dev/null && pwd -P) || return 1
  [ -n "${HOME:-}" ] && [ "$_pp" = "$(cd "$HOME" 2>/dev/null && pwd -P)" ] && return 0
  [ -n "${CLAUDE_CONFIG_DIR:-}" ] && [ "$_pp/.claude" = "$(cd "$CLAUDE_CONFIG_DIR" 2>/dev/null && pwd -P)" ]
}
# rc 1 = nothing found, PWD printed.
claude_project_root() {
  if [ -n "${CLAUDE_PROJECT_DIR:-}" ] && [ -d "$CLAUDE_PROJECT_DIR" ]; then printf '%s\n' "$CLAUDE_PROJECT_DIR"; return 0; fi
  _d=$PWD _c=
  while :; do
    if [ -e "${_d%/}/.git" ] && ! is_profile_parent "$_d"; then printf '%s\n' "$_d"; return 0; fi
    if [ -z "$_c" ] && [ -d "${_d%/}/.claude" ] && ! is_profile_parent "$_d"; then _c=$_d; fi
    [ "$_d" = / ] && break
    _d=${_d%/*}; _d=${_d:-/}
  done
  if [ -n "$_c" ]; then printf '%s\n' "$_c"; return 0; fi
  printf '%s\n' "$PWD"; return 1
}
enter_root() {
  ROOT=$(claude_project_root) || die "no project at $ROOT: no .git or .claude folder here or above. Set CLAUDE_PROJECT_DIR=<abs path>"
  if is_profile_parent "$ROOT"; then die "$ROOT holds a Claude profile, it is not a project"; fi
  cd "$ROOT"
  # Claude Code also loads the skills of every folder up to the Git top: the nearest one with /memory-sync is the project.
  _d=. _up=$(git rev-parse --show-cdup 2>/dev/null || true)
  while [ ! -f "$_d/$BODY" ] && [ ! -f "$_d/$PARKED" ] && [ -n "$_up" ]; do _d=$_d/..; _up=${_up#../}; done
  if [ "$_d" != . ] && { [ -f "$_d/$BODY" ] || [ -f "$_d/$PARKED" ]; } && ! is_profile_parent "$_d"; then cd -P "$_d"; fi
  ROOT=$PWD
}
in_git() { git rev-parse --git-dir >/dev/null 2>&1; }

# ── reading and writing one file ────────────────────────────────────────────────
src() { case "$1" in verify.sh) echo "$REFS/verify.sh" ;; SKILL.md) echo "$REFS/SKILL.md.template" ;; *) echo "$REFS/$1" ;; esac; }
dst() { case "$1" in verify.sh) echo "$TARGET/scripts/verify.sh" ;; SKILL.md) echo "${body:-$BODY}" ;; *) echo "$TARGET/references/$1" ;; esac; }

# The file behind a chain of links.
follow() {
  _l=$1
  while [ -L "$_l" ] && [ -e "$_l" ]; do _t=$(readlink "$_l"); case "$_t" in /*) _l=$_t ;; *) _l=$(dirname "$_l")/$_t ;; esac; done
  printf '%s\n' "$_l"
}
# $1 -> $2 in one step: a stop leaves the old text or the new one, never half of it. Links and file modes stay.
save() {
  local _l
  if [ -f "$2" ] && cmp -s "$1" "$2"; then return 0; fi
  _l=$(follow "$2")
  mkdir -p "$(dirname "$_l")" || die "cannot write to $ROOT/$(dirname "$2")"
  NEW="$_l.memory-sync-new"
  if [ -f "$_l" ]; then cp -p "$_l" "$NEW" || die "cannot write $2"; fi
  { cat "$1" > "$NEW" && mv -f "$NEW" "$_l"; } || die "cannot write $2"
  NEW=''
}

# Line of the closing `---`; nothing without a frontmatter.
fm_end() { awk 'NR == 1 && !/^---[[:space:]]*$/ { exit } NR > 1 && /^---[[:space:]]*$/ { print NR; exit }' "$1" || die "awk cannot read $1"; }
# One frontmatter value without quotes; nothing when the key or the block is absent.
fm() {
  awk -v k="$2" '
    NR == 1 && !/^---[[:space:]]*$/ { exit }
    NR > 1 && /^---[[:space:]]*$/ { exit }
    index($0, k ":") == 1 { sub(/^[^:]*:[[:space:]]*/, ""); sub(/[[:space:]]+$/, ""); gsub(/^"|"$/, ""); print; exit }
  ' "$1" || die "awk cannot read $1"
}
# One frontmatter list, key $2: inline value verbatim, a block list as `["a", "b"]`; none -> empty.
fm_list() {
  awk -v k="$2" '
    NR == 1 { if ($0 !~ /^---[[:space:]]*$/) exit; next }
    /^---[[:space:]]*$/ { exit }
    inlist && /^[[:space:]]*(#.*)?$/ { next }
    inlist && /^[[:space:]]*-([[:space:]]|$)/ {
      v = $0; sub(/^[[:space:]]*-[[:space:]]*/, "", v); sub(/[[:space:]]+$/, "", v)
      items = items (n++ ? ", " : "") v; next
    }
    inlist { exit }
    index($0, k ":") == 1 {
      v = substr($0, length(k) + 2); sub(/^[[:space:]]*/, "", v); sub(/[[:space:]]+$/, "", v)
      if (v != "") { print v; exit }
      inlist = 1
    }
    END { if (n) print "[" items "]" }
  ' "$1" || die "awk cannot read $1"
}
# File $1 gets the frontmatter value $3 for key $2, in its place, else as the last key; $1 is replaced in one step.
set_key() {
  local _end _kv
  _end=$(fm_end "$1") || exit 1
  _kv="$2: \"$3\""; [ "$2" != doc_type ] || _kv="$2: $3"
  if [ -z "$_end" ]; then { printf -- '---\n%s\n---\n' "$_kv"; cat "$1"; } > "$TMP/key"
  else
    head -n $((_end - 1)) "$1" | awk -v k="$2" -v kv="$_kv" 'index($0, k ":") == 1 { if (!n++) print kv; next } { print } END { if (!n) print kv }' > "$TMP/key" || die "awk cannot read $1"
    tail -n "+$_end" "$1" >> "$TMP/key" # every byte of the text as it is
  fi
  save "$TMP/key" "$1"
}
touch_card() { set_key "$CARD" last_updated "$(date +%F)"; }

# ── the installed files ─────────────────────────────────────────────────────────
# Sets `body` (live, else parked, else empty) and `is`: new, old = the form with batches and phases, own = the project wrote this skill itself.
find_body() {
  local _g _n
  body='' is=''
  if [ -f "$BODY" ]; then body=$BODY; elif [ -f "$PARKED" ]; then body=$PARKED; else return 0; fi
  _g=$(fm "$body" generated_by) || exit 1
  case "$_g" in brewdoc:memory-sync*) is=old; return 0 ;; esac
  _g=''; [ ! -f "$CARD" ] || _g=$(fm "$CARD" generated_by) || exit 1
  if [ "$_g" = "$OWNER" ] || [ -n "$(meta "$body")" ]; then is=new; return 0; fi
  is=own
  for _n in $OLD_NAMES; do if [ -f "$(dst "$_n")" ]; then is=old; fi; done
}
need_install() {
  find_body
  [ -n "$body" ] || die "not installed: no $BODY in $ROOT"
  [ "$is" != own ] || die "$body is the project's own skill, not written by this setup: nothing was changed"
}
need_live() { need_install; [ "$body" = "$BODY" ] || die "memory-sync is disabled, not missing: run 'generate.sh enable' first"; }
need_card() {
  need_live
  [ "$is" = new ] || die "$BODY has the old form: 'emit old' converts it, 'update keep' leaves it"
  [ -f "$CARD" ] || die "$CARD is missing: restore it from Git, or write it with 'emit again'"
}

# `version content_version` of our stamp line.
meta() { sed -n "s/^<!-- brewcode-meta: version=\([0-9.]*\) content_version=\([0-9.]*\) generated_by=$OWNER.*/\1 \2/p" "$1" | head -n 1; }
older() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n -k3,3n | head -n 1)" = "$1" ]; }
# Written by a later release: whoever has this one must not step back.
newer_install() { local _m _s; _m=$(meta "$body"); _s=$(meta "$(src SKILL.md)"); [ -n "$_m" ] && older "${_s% *}" "${_m% *}"; }

# Checksum without our stamp line: a new release stamp alone is no content change.
sum_of() { _s=$(sed '/^<!-- brewcode-meta: /d' "$1" | cksum) || die "cannot checksum $1"; echo "${_s%% *}"; }
# name:sum of every text we wrote here, from project.md and from a body of 7.0.
recorded() {
  _r=''
  if [ -f "$CARD" ]; then _r=$(fm "$CARD" files_cksum) || exit 1; fi
  if [ -n "$body" ]; then _b=$(fm "$body" refs_cksum) || exit 1; _r="$_r $_b"; fi
  if [ -z "${_r// /}" ]; then _r=$(echo $OLD_SUMS); fi
  printf '%s\n' "$_r"
}
# Does one of our texts still tell to read $1?
named() { for _o in "$body" "$(dst writer.md)" "$(dst checker.md)"; do if [ -f "$_o" ] && grep -qF -- "$1" "$_o"; then return 0; fi; done; return 1; }
# ok | outdated (a text we wrote) | edited | missing (one of our texts names it) | dropped
state_of() {
  _f=$(dst "$1")
  if [ ! -f "$_f" ]; then if named "$1"; then echo missing; else echo dropped; fi; return 0; fi
  if cmp -s "$(src "$1")" "$_f"; then echo ok; return 0; fi
  _have=$(sum_of "$_f") || exit 1; _want=$(sum_of "$(src "$1")") || exit 1; _rec=$(recorded) || exit 1
  case " $_rec $OLD_SCRIPTS $1:$_want " in *" $1:$_have "*) echo outdated ;; *) echo edited ;; esac
}
# Is our text of $1 one that this install has not seen yet?
unseen() { local _want _rec; _want=$(sum_of "$(src "$1")") || exit 1; _rec=$(recorded) || exit 1; case " $_rec " in *" $1:$_want "*) return 1 ;; esac; }
# The record of a run that takes $1, or all files: our current sums, and the older ones of files that still hold them or are edited.
new_record() {
  _all=$(recorded) || exit 1; _out=''
  for _n in $FILE_NAMES; do
    _state=$(state_of "$_n") || exit 1; _new=$(sum_of "$(src "$_n")") || exit 1; _have=''
    if [ -f "$(dst "$_n")" ]; then _have=$(sum_of "$(dst "$_n")") || exit 1; fi
    if [ -n "${1:-}" ] && [ "$_n" != "$1" ]; then _state=edited; _new=''; fi
    for _e in $_all; do case "$_state $_e $_out " in
      "$_state $_n:$_new "* | *" $_e "*" $_e "*) ;;
      "edited $_n:"* | "outdated $_n:$_have "*) _out="$_out $_e" ;;
    esac; done
    [ -z "$_new" ] || _out="$_out $_n:$_new"
  done
  printf '%s\n' "${_out# }"
}
# Before the files and again after them: a stop in between never makes our own text look edited.
save_record() { local _sums; _sums=$(new_record "${1:-}") || exit 1; set_key "$CARD" files_cksum "$_sums"; }

# Of file $1: clean = HEAD holds exactly these bytes | dirty | ignored = Git does not know the file
git_state() {
  if in_git && git cat-file -e "HEAD:./$1" 2>/dev/null; then
    if git cat-file --filters "HEAD:./$1" 2>/dev/null | cmp -s - "$1"; then echo clean; else echo dirty; fi
  elif in_git && ! git check-ignore -q -- "$1"; then echo dirty
  else echo ignored; fi
}
# How our text can still replace the edited file $1.
offer() {
  if [ "$(git_state "$(dst "$1")")" = clean ]; then echo "Git holds this text, 'update $1' takes ours"
  else echo "Git does not hold this text, only after the user's yes 'update $1 replace' takes ours"; fi
}

# New texts cannot call an edited old script: ours takes its place, and the text of the project stays beside it where Git does not hold it.
put_script() {
  local _to _old
  _to=$(dst verify.sh); _old=$_to.old
  if [ "$1" = edited ]; then
    if [ "$(git_state "$_to")" = clean ]; then echo "REPLACED $_to, edited here: Git holds your text"
    else
      if [ -e "$_old" ] && ! cmp -s "$_to" "$_old"; then _old=$_old.$(sum_of "$_to") || exit 1; fi
      cp "$_to" "$_old" || die "cannot write $_old"; echo "REPLACED $_to, edited here: your text is $_old"
    fi
  fi
  save "$(src verify.sh)" "$_to"
}

# The last-sync record: $1 = new -> of this verify.sh, old -> of the old form. Below the Git top the name carries the folder.
state_files() {
  _p=$(git rev-parse --show-prefix 2>/dev/null || true); _p=${_p%/}; _p="memory-sync${_p:+@${_p//\//@}}"
  if [ "$1" = old ]; then
    if [ -f "$TARGET/.sync-state.files" ]; then printf '%s\n' "$TARGET/.sync-state" "$TARGET/.sync-state.files"; fi
    if in_git; then _s=$(git rev-parse --git-path "$_p.state"); printf '%s\n' "$_s" "$_s.files"; fi
  elif in_git; then printf '%s/%s.tsv\n' "$(git rev-parse --path-format=absolute --git-common-dir)" "$_p"
  else echo "$TARGET/.sync-state"; fi
}
drop_state() { state_files "$1" | while IFS= read -r _f; do if [ -f "$_f" ]; then rm -f -- "$_f"; echo "REMOVED $_f"; fi; done; }

# ── the line in CLAUDE.md; `claude_line:` = none (never possible) | <path> | parked <path> | yours | removed ──
set_line() { set_key "$CARD" claude_line "$1"; }
has_line() {
  local _rc=0
  awk -v a="$LINE" -v b="$LINE_AGENTS" '{ sub(/\r$/, "") } $0 == a || $0 == b { f = 1; exit } END { exit !f }' "$1" || _rc=$?
  [ "$_rc" -le 1 ] || die "awk cannot read $1"
  return "$_rc"
}
# These two print nothing when there is none.
ours() { for _f in $LINE_HOMES; do if [ -f "$_f" ] && has_line "$_f"; then echo "$_f"; return 0; fi; done; }
# First place that names the command, not a path that ends like it; behind it a hint when that is not our own line.
mention() {
  _f=$(ours) || exit 1
  if [ -n "$_f" ]; then awk -v f="$_f" -v a="$LINE" -v b="$LINE_AGENTS" '{ sub(/\r$/, "") } $0 == a || $0 == b { print "is there: " f ":" NR ":" $0; exit }' "$_f" || die "awk cannot read $_f"; return 0; fi
  for _f in $LINE_HOMES CLAUDE.local.md; do
    [ -f "$_f" ] || continue
    _m=$(awk -v f="$_f" '{ sub(/\r$/, "") } /(^|[^A-Za-z0-9_.\/-])\/memory-sync([^A-Za-z0-9_\/-]|$)/ { print "yours: " f ":" NR ":" $0; exit }' "$_f") || die "awk cannot read $_f"
    if [ -n "$_m" ]; then printf '%s\n' "$_m"; return 0; fi
  done
}
# The file Claude Code loads at the start: CLAUDE.md, else AGENTS.md. Never created: a new CLAUDE.md would switch AGENTS.md off.
home_file() { for _f in $LINE_HOMES; do if [ -f "$_f" ]; then echo "$_f"; return 0; fi; done; }
real_file() { _l=$(follow "$1"); echo "$(cd "$(dirname "$_l")" && pwd -P)/$(basename "$_l")"; }
# Why $1 cannot be written; nothing = it can.
line_refused() {
  _l=$(real_file "$1")
  case "$_l" in "$(pwd -P)"/*) [ -w "$_l" ] || echo "$1 is not writable" ;; *) echo "$1 is a link out of the project" ;; esac
}
line_put() {
  local _why _l _text _nl
  _why=$(line_refused "$1")
  if [ -n "$_why" ]; then set_line none; echo "LINE not added: $_why"; return 0; fi
  _l=$(real_file "$1"); _text=$LINE; _nl=$'\n'
  case "$_l" in */AGENTS.md) _text=$LINE_AGENTS ;; esac
  case "$(head -n 1 "$_l")" in *$'\r') _nl=$'\r\n' ;; esac
  # No newline at the end of the file: none after the line either, so that taking it out gives the same bytes back.
  if [ ! -s "$_l" ]; then _text=$_text$_nl; elif [ -n "$(tail -c 1 "$_l")" ]; then _text=$_nl$_nl$_text; else _text=$_nl$_text$_nl; fi
  printf '%s' "$_text" >> "$_l" || die "cannot write $1"
  set_line "$1"; echo "LINE added: $1"
  if in_git && ! git ls-files --error-unmatch -- "$_l" >/dev/null 2>&1; then echo "NOTE $1 is not in Git: the line counts in this checkout only"; fi
}
# Our line and the blank one that line_put wrote before it.
line_cut() {
  local _l _nl
  _l=$(real_file "$1"); _nl=1; if [ -n "$(tail -c 1 "$_l")" ]; then _nl=0; fi
  awk -v a="$LINE" -v b="$LINE_AGENTS" -v nl="$_nl" '
    { l[NR] = $0; t[NR] = $0; sub(/\r$/, "", t[NR]) }
    END {
      for (i = 1; i <= NR; i++) if (t[i] == a || t[i] == b) { no[i] = 1; if (i > 1 && t[i - 1] == "" && (i == NR || t[i + 1] == "")) no[i - 1] = 1 }
      for (i = 1; i <= NR; i++) if (!(i in no)) { if (n++) printf "%s\n", last; last = l[i]; at = i }
      if (!n) exit
      if (nl) print last; else { if (at < NR) last = t[at]; printf "%s", last }
    }' "$_l" > "$TMP/cut" || die "awk cannot read $1"
  save "$TMP/cut" "$_l"
}
line_row() { case "$_m" in yours:*) echo "LINE $_m (if it does not tell Claude to run the sync: 'line add-again')" ;; *) echo "LINE $_m" ;; esac; }
line_add() { # [again]
  local _was _m _f
  _was=$(fm "$CARD" claude_line) || exit 1
  _m=$(mention) || exit 1
  case "$_m|$_was|${1:-}" in
    '|'* | yours:*'|parked '* | yours:*'|again') ;;
    *) case "$_was" in '' | none | removed | parked*) _f=$(ours) || exit 1; set_line "${_f:-yours}" ;; esac
      line_row; return 0 ;;
  esac
  case "$_was" in
    '' | none | parked*) ;;
    *) if [ "${1:-}" != again ]; then set_line removed; echo "LINE removed by you: it stays out"; return 0; fi ;;
  esac
  _f=${_was#parked }; case "$_was" in parked*) [ -f "$_f" ] || _f=$(home_file) ;; *) _f=$(home_file) ;; esac
  if [ -n "$_f" ]; then line_put "$_f"
  else set_line none; echo "LINE not added: no CLAUDE.md or AGENTS.md. Create one, then run upgrade"; fi
}
line_remove() { # [park]
  local _hit _h _why _m
  _hit=''
  for _h in $LINE_HOMES; do
    if [ ! -f "$_h" ] || ! has_line "$_h"; then continue; fi
    _why=$(line_refused "$_h")
    if [ -n "$_why" ]; then echo "LINE kept: $_why"
    else
      if [ "${1:-}" = park ] && [ -z "$_hit" ]; then set_line "parked $_h"; fi
      line_cut "$_h"; echo "LINE removed: $_h"
    fi
    _hit=$_h
  done
  if [ -z "$_hit" ]; then _m=$(mention) || exit 1; if [ -n "$_m" ]; then echo "LINE kept, your wording: ${_m#yours: }"; else echo "LINE none"; fi; fi
}
line_status() {
  local _was _m
  _was=''; [ ! -f "$CARD" ] || _was=$(fm "$CARD" claude_line) || exit 1
  _m=$(mention) || exit 1
  if [ -n "$_m" ]; then line_row
  else case "$_was" in '' | none) echo "LINE never added" ;; parked*) echo "LINE $_was" ;; *) echo "LINE removed by you" ;; esac; fi
}
# rc 0: nobody decided about the line yet and there is a file for it.
line_due() {
  local _was _f _m
  _was=$(fm "$CARD" claude_line) || exit 1; _m=$(mention) || exit 1
  case "$_was" in '' | none) ;; *) return 1 ;; esac
  _f=$(home_file); [ -z "$_m" ] && [ -n "$_f" ] && [ -z "$(line_refused "$_f")" ]
}

# ── project.md ──────────────────────────────────────────────────────────────────
# Text of $1 below its frontmatter.
text_of() { _end=$(fm_end "$1") || exit 1; tail -n "+$((${_end:-0} + 1))" "$1"; }
read_text() { # standard input -> $TMP/text
  if [ -t 0 ]; then die "the text comes on standard input"; fi
  awk '{ print } /[^[:space:]]/ { n = 1 } END { exit !n }' > "$TMP/text" || die "no text on standard input: nothing was written"
}
lines_of() { awk 'END { print NR }' "$1"; }
# One row per pattern of the table `## Files`: line, treatment, owner, pattern; `-` = empty. Cells as verify.sh splits them.
card_rows() {
  awk '
    function flush() { if (row != "") printf "%s", row; row = "" }
    /^## / { flush(); on = ($0 ~ /^## Files/); next }
    !on || !/^\|/ { flush(); next }
    /^\|[ :-]*-[ |:-]*$/ { row = ""; next }
    { flush(); n = split($0, c, "|"); t = c[3]; o = c[4]; gsub(/^[ `]+|[ `]+$/, "", t); gsub(/^[ `]+|[ `]+$/, "", o)
      if (t == "") t = "-"; if (o == "") o = "-"; s = c[2]; if (s !~ /`[^`]+`/) s = "`-`"
      while (match(s, /`[^`]+`/)) { row = row NR "\t" t "\t" o "\t" substr(s, RSTART + 1, RLENGTH - 2) "\n"; s = substr(s, RSTART + RLENGTH) } }
    END { flush() }' "$CARD" || die "awk cannot read $CARD"
}
documentation() { _t=$(sed -n 's/^Documentation:[[:space:]]*//p' "$CARD" | head -n 1); case "$_t" in included*) echo included ;; 'context only'*) echo "context only" ;; *) echo "not stated" ;; esac; }
memory_choice() { _t=$(card_rows) || exit 1; printf '%s\n' "$_t" | awk -F'\t' '$4 == "kind=memory" { if ($2 != "out") r = 1; exit } END { print r ? "in" : "out" }'; }

# Backticked words and own frontmatter keys of the old body $1 that stand neither in project.md nor in our files.
not_taken() {
  awk -v card="$CARD" -v refs="$REFS" -v names="$FILE_NAMES" '
    BEGIN {
      n = split(names, f, " "); f[++n] = ""; pool = "references/" names; gsub(/ /, " references/", pool)
      for (i = 1; i <= n; i++) { p = f[i] == "" ? card : refs "/" f[i] (f[i] == "SKILL.md" ? ".template" : ""); while ((getline s < p) > 0) { pool = pool "\n" s; if (f[i] == "SKILL.md" && s ~ /^[a-z-]+:/) { sub(/:.*/, "", s); ours[s] = 1 } } close(p) }
      split("doc_type version content_version generated_by last_updated surface_files refs_cksum", k, " "); for (i in k) ours[k[i]] = 1
    }
    NR == 1 && /^---/ { head = 1; next }
    head && /^---/ { head = 0; next }
    head { k1 = $0; sub(/:.*/, "", k1); if (/^[A-Za-z_-]+:/ && !(k1 in ours)) print "NOT-TAKEN " $0; next }
    { s = $0; while (match(s, /`[^`]+`/)) { t = substr(s, RSTART + 1, RLENGTH - 2); s = substr(s, RSTART + RLENGTH); if (t ~ /[^ ]/ && !seen[t]++ && !index(pool, t)) print "NOT-TAKEN " t } }' "$1" || die "awk cannot read $1"
}

emit() { # '' | old | old replace | again
  local _was _end _done _git _sums _name _to _state
  case "$*" in '' | old | 'old replace' | again) ;; *) usage ;; esac
  find_body
  if [ -n "$body" ]; then need_live; fi
  read_text
  # A frontmatter in the text is dropped: only this script writes it.
  text_of "$TMP/text" > "$TMP/raw"; mv "$TMP/raw" "$TMP/text"
  if [ "$*" = again ]; then
    [ "$is" = new ] || die "'emit again' replaces project.md, this install has none"
    _was=0; if [ -f "$CARD" ]; then _was=$(lines_of "$CARD"); _end=$(fm_end "$CARD") || exit 1; head -n "${_end:-0}" "$CARD" > "$TMP/card"; else : > "$TMP/card"; fi
    cat "$TMP/text" >> "$TMP/card"
    set_key "$TMP/card" doc_type llm; set_key "$TMP/card" generated_by "$OWNER"; set_key "$TMP/card" last_updated "$(date +%F)"
    save "$TMP/card" "$CARD"; echo "WROTE $CARD, $_was -> $(lines_of "$CARD") lines"; return 0
  fi
  # An install that lacks only the last step is completed, any other one is refused.
  _done=''; if [ "$is" = new ] && [ -f "$CARD" ]; then _done=$(fm "$CARD" claude_line) || exit 1; fi
  if [ -n "$_done" ]; then die "$BODY exists: use upgrade. 'emit again' replaces only $CARD"; fi
  if [ "$is" = old ]; then
    [ -n "$*" ] || die "$BODY has the old form: use upgrade, it converts it"
    _git=$(git_state "$body"); if [ "$_git" != clean ] && [ "$*" != 'old replace' ]; then die "OLD=$_git: Git does not hold this text of $BODY. Only after the user's yes: 'emit old replace'"; fi
  elif [ -n "$*" ] && [ -z "$is" ]; then die "no $BODY of the old form: use emit"; fi

  if [ -f "$CARD" ]; then
    cp "$CARD" "$TMP/card"
    if ! text_of "$CARD" | cmp -s - "$TMP/text"; then echo "KEPT $CARD (it was there; 'emit again' replaces it with your text)"; fi
  else { printf -- '---\nclaude_line: ""\n---\n'; cat "$TMP/text"; } > "$TMP/card"; echo "WROTE $CARD"; fi
  set_key "$TMP/card" doc_type llm; set_key "$TMP/card" generated_by "$OWNER"; set_key "$TMP/card" last_updated "$(date +%F)"
  _sums=$(new_record) || exit 1; set_key "$TMP/card" files_cksum "$_sums"
  save "$TMP/card" "$CARD"
  if [ "$is" = old ]; then not_taken "$body"; fi
  for _name in $FILE_NAMES; do
    _to=$(dst "$_name"); _state=missing
    if [ -f "$_to" ] && { [ "$_name" != SKILL.md ] || [ "$is" = new ]; }; then _state=$(state_of "$_name") || exit 1; fi
    if [ "$_name" = verify.sh ]; then put_script "$_state"
    elif [ "$_state" = edited ]; then echo "KEPT $_to (edited here; $(offer "$_name"))"; continue
    else save "$(src "$_name")" "$_to"; fi
    echo "WROTE $_to"
  done
  find_body; save_record
  drop_state old
  note_removal 0
  line_add
}

more() {
  local _was
  need_card; read_text
  # The heading of the last section and the table head behind it stand there already: rows go on in that table, other text below it.
  { awk '{ print }' "$CARD"; awk 'FILENAME == ARGV[1] { old[$0]; if (/^## /) last = $0; next } on { print; next } $0 == last { h = 1; gap = ""; next }
      $0 == "" { gap = gap "\n"; next } h && ($0 in old) { next } { on = 1; printf "%s", /^\|/ ? (h ? "" : gap) : (gap == "" ? "\n" : gap); print }' "$CARD" "$TMP/text"; } > "$TMP/card" || die "awk cannot read $CARD"
  _was=$(lines_of "$CARD"); save "$TMP/card" "$CARD"; echo "WROTE $CARD, $_was -> $(lines_of "$CARD") lines"
}

set_choice() { # documentation included|context only, memory in|out
  local _v _end _at _r
  need_card
  _v="$*"; _v=${_v#* }
  if [ "$*" = "memory $(memory_choice)" ]; then echo "SET memory: $_v, as before"; return 0; fi
  case "$*" in
    'documentation included' | 'documentation context only')
      _end=$(fm_end "$CARD") || exit 1
      _at=$(awk -v end="${_end:-0}" 'NR > end && /^Documentation:/ { print NR; exit }' "$CARD") || die "awk cannot read $CARD"
      # No such line: after the first heading, else at the top.
      if [ -n "$_at" ]; then awk -v at="$_at" -v v="$_v" 'NR == at { $0 = "Documentation: " v } { print }' "$CARD"
      else awk -v end="${_end:-0}" -v v="$_v" 'NR > end && !n++ { if (/^# /) print $0 "\n\nDocumentation: " v; else print "Documentation: " v "\n" $0; next } { print }' "$CARD"; fi > "$TMP/card" || die "awk cannot read $CARD" ;;
    'memory in' | 'memory out')
      _r=$(card_rows) || exit 1
      _at=$(printf '%s\n' "$_r" | awk -F'\t' '$4 == "kind=memory" { print $1; exit }')
      if [ -n "$_at" ] && [ "$(printf '%s\n' "$_r" | awk -F'\t' -v at="$_at" '$1 == at { n++ } END { print n }')" != 1 ]; then die "line $_at of $CARD takes other files too: change it with 'emit again'"; fi
      awk -v at="${_at:-0}" -v v="$_v" '
        NR == at { next }
        /^## / { on = ($0 ~ /^## Files/) }
        { print }
        on && /^\|[ :-]*-[ |:-]*$/ && !n++ && v == "in" { print "| `kind=memory` | edit | - | the user agreed |" }
        END { exit v == "in" && !n }' "$CARD" > "$TMP/card" || die "$CARD has no table below '## Files': write it with 'emit again'" ;;
    *) usage ;;
  esac
  save "$TMP/card" "$CARD"; touch_card
  echo "SET $1: $_v"
}

# ── update ──────────────────────────────────────────────────────────────────────
# An edited SKILL.md gets our current stamp line and no other change.
stamp_body() {
  local _want _end
  _want=$(grep -m 1 '^<!-- brewcode-meta: ' "$REFS/SKILL.md.template") || die "no stamp line in $REFS/SKILL.md.template: reinstall brewdoc"
  _end=$(fm_end "$BODY") || exit 1
  awk -v s="$_want" -v end="${_end:-0}" -v has="$(meta "$BODY")" '
    has != "" && /^<!-- brewcode-meta: / && !n++ { $0 = s }
    { print }
    has == "" && NR == end { print s }' "$BODY" > "$TMP/body" || die "awk cannot read $BODY"
  if ! cmp -s "$TMP/body" "$BODY"; then save "$TMP/body" "$BODY"; echo "STAMPED $BODY"; fi
}
keep_old() {
  need_live
  [ "$is" = old ] || die "$BODY does not have the old form: use update"
  if cmp -s "$(src verify.sh)" "$(dst verify.sh)"; then die "a conversion stopped half way, the old text cannot call the new verify.sh: finish it with 'emit old'"; fi
  [ -n "$(fm_end "$BODY")" ] || die "$BODY has no YAML frontmatter to stamp: nothing was written"
  cp "$BODY" "$TMP/body"
  set_key "$TMP/body" version "$VERSION"; set_key "$TMP/body" content_version "$CONTENT_VERSION"
  set_key "$TMP/body" generated_by "$OWNER"; set_key "$TMP/body" last_updated "$(date +%F)"
  save "$TMP/body" "$BODY"
  echo "KEPT $BODY (the old form, only its stamp is new; 'emit old' converts it)"
}
update() { # '' | keep | <file of ours to take> [replace]
  local _one _plan _changed _name _state _p _to
  case "$#${2:-}" in 0 | 1 | 2replace) ;; *) usage ;; esac
  if [ "$*" = keep ]; then keep_old; return 0; fi
  need_card
  if newer_install; then die "$BODY comes from a newer brewdoc ($(meta "$BODY")): update the plugin, nothing was changed"; fi
  _one=${1:-}; _one=${_one##*/}
  if [ -n "$_one" ]; then case " $FILE_NAMES " in *" $_one "*) ;; *) die "not a file of this setup: $1 ($FILE_NAMES)" ;; esac; fi
  # Every state is read before the first write.
  _plan=''; _changed=''
  for _name in ${_one:-$FILE_NAMES}; do
    _state=$(state_of "$_name") || exit 1
    if [ -n "$_one" ] && [ "$_state" = edited ] && [ $# = 1 ] && [ "$(git_state "$(dst "$_one")")" != clean ]; then die "$(dst "$_one") is edited here: $(offer "$_one")"; fi
    if [ -n "$_one" ] && [ "$_state" != ok ]; then _state=taken; elif [ "$_state" = edited ] && ! unseen "$_name"; then _state=known; fi
    _plan="$_plan $_name=$_state"
  done
  # Before the record names our new script: after a stop in between the edited one would count as known.
  case "$_plan " in *" verify.sh=edited "*) put_script edited ;; esac
  save_record "$_one"
  for _p in $_plan; do
    _name=${_p%%=*}; _to=$(dst "$_name")
    case "${_p#*=}" in
      ok | known) ;;
      edited) if [ "$_name" = verify.sh ]; then echo "UPDATED $_to"; _changed=1
        else echo "KEPT $_to (edited here, ours is newer; $(offer "$_name"); compare: diff -u $(src "$_name") $_to)"; fi ;;
      dropped) echo "DROPPED $_to (removed here)" ;;
      missing) save "$(src "$_name")" "$_to"; echo "RESTORED $_to"; _changed=1 ;;
      *) save "$(src "$_name")" "$_to"; echo "UPDATED $_to"; _changed=1 ;;
    esac
  done
  if [ -n "$_changed" ]; then save_record "$_one"; touch_card; fi
  if [ -n "$_one" ]; then return 0; fi
  stamp_body
  drop_state old
  line_add
}

# ── validate ────────────────────────────────────────────────────────────────────
# path<TAB>rw or ro<TAB>name of every agent of the project.
agents() {
  if [ ! -d .claude/agents ]; then return 0; fi
  find -H .claude/agents "${FILES[@]}" -name '*.md' -print | sort | while IFS= read -r _p; do
    [ -f "$_p" ] || continue
    _t=$(fm_list "$_p" tools) || exit 1; _x=$(fm_list "$_p" disallowedTools) || exit 1; _rw=rw
    if [ -n "$_t" ] && ! printf '%s\n' "$_t" | grep -qE '(^|[^A-Za-z])(Edit|\*)([^A-Za-z]|$)'; then _rw=ro; fi
    if printf '%s\n' "$_x" | grep -qE '(^|[^A-Za-z])(Edit|\*)([^A-Za-z(]|$)'; then _rw=ro; fi
    printf '%s\t%s\t%s\n' "$_p" "$_rw" "$(fm "$_p" name)"
  done
}
validate() {
  local _bad _name _state _t _at _o _p _rw
  need_live; _bad=0
  if [ "$is" = old ]; then echo "✅ $BODY of the old form is kept as it is; 'emit old' converts it"; return 0; fi
  wrong() { echo "❌ $*"; _bad=1; }
  [ -f "$CARD" ] || die "$CARD is missing: restore it from Git, or write it with 'emit again'"
  for _name in $FILE_NAMES; do
    _state=$(state_of "$_name") || exit 1
    if [ "$_state" = missing ]; then wrong "$(dst "$_name") is missing: run 'generate.sh update'"; fi
  done
  _t=$(documentation); if [ "$_t" = "not stated" ]; then wrong "$CARD has no line 'Documentation: included' or 'Documentation: context only'"; fi
  card_rows > "$TMP/rows"; agents > "$TMP/agents"
  while IFS=$'\t' read -r _at _t _o _p; do
    case "$_t" in edit | check | people | model | out) ;; *) wrong "line $_at: unknown treatment '$_t', one of edit, check, people, model, out" ;; esac
    if [ "$_p" = - ]; then wrong "line $_at: no pattern in backticks, the row takes nothing"; fi
    case "$_o" in - | general-purpose) continue ;; esac
    _rw=$(awk -F'\t' -v o="$_o" '$3 == o { print $2; exit }' "$TMP/agents")
    case "$_rw $_t" in
      rw*) ;;
      ro*' check' | ro*' out') ;;
      ro*) wrong "line $_at: the agent '$_o' cannot edit" ;;
      *) wrong "line $_at: no agent '$_o' in .claude/agents/" ;;
    esac
  done < "$TMP/rows"
  _at=$(H="${HOME:-}" R="$ROOT" C="${CLAUDE_CONFIG_DIR:-}" P="$(pwd -P)" awk '
    function has(d,   i) { i = length(d) > 1 ? index($0, d) : 0; return i && substr($0, i + length(d), 1) !~ /[A-Za-z0-9_-]/ }
    has(ENVIRON["H"]) || has(ENVIRON["R"]) || has(ENVIRON["C"]) || has(ENVIRON["P"]) || /\/projects\/-[A-Za-z0-9]/ { printf "%s%s", (n++ ? " " : ""), NR }' "$CARD") || die "awk cannot read $CARD"
  if [ -n "$_at" ]; then wrong "$CARD holds a path of this machine, line $_at: the file is committed"; fi
  bash "$REFS/verify.sh" list docs > "$TMP/list" || die "verify.sh cannot list the files"
  sed -n '/^NOTE /p' "$TMP/list"
  [ "$_bad" -eq 0 ] || exit 1
  echo "✅ validate PASSED"
}

# ── scan and status: read-only ──────────────────────────────────────────────────
# Never guesses `main`.
derive_branch() {
  in_git || { echo none; return 0; }
  for _r in origin $(git remote); do
    _b=$(git symbolic-ref --short "refs/remotes/$_r/HEAD" 2>/dev/null || true)
    [ -z "$_b" ] || { printf '%s\n' "${_b#*/}"; return 0; }
  done
  _heads=$(git for-each-ref --format='%(refname:short)' refs/heads)
  case "$_heads" in
    '') git symbolic-ref --short HEAD 2>/dev/null || echo UNDERIVABLE ;; # no commit yet
    *$'\n'*) echo UNDERIVABLE ;;
    *) printf '%s\n' "$_heads" ;;
  esac
}
scan() {
  echo "TARGET=$ROOT"
  printf '\n--- What /memory-sync takes without a row: kind, treatment, path, reason ---\n'
  bash "$REFS/verify.sh" list docs || die "verify.sh cannot list the files"
  printf '\n--- Agents: path :: name :: description ---\n'
  agents > "$TMP/agents"; [ -s "$TMP/agents" ] || echo "(none)"
  while IFS=$'\t' read -r _p _rw _t; do
    _x=''; if [ "$_rw" = ro ]; then _x=" (read-only)"; fi
    # Cut at 160 bytes, never inside a letter outside ASCII.
    fm "$_p" description | awk -v h="$_p :: $_t$_x :: " '{ if (length($0) > 160) { $0 = substr($0, 1, 160); sub(/[\200-\377]+$/, "") } print h $0; n = 1; exit } END { if (!n) print h }'
  done < "$TMP/agents"
  printf '\n--- Values ---\nMEMORY_DIR=%s\nDEFAULT_BRANCH=%s\n' "$(bash "$REFS/verify.sh" memory-dir)" "$(derive_branch)"
}

status() {
  local _left _n _v _cv _lu _m _s _late _state _verdict
  find_body; _n_drift=0
  drift() { echo "DRIFT=$*"; _n_drift=$((_n_drift + 1)); }
  echo "TARGET=$ROOT"
  echo "PLUGIN=$VERSION content_version=$CONTENT_VERSION"
  _left=''; for _n in project.md $FILE_NAMES; do if [ -f "$(dst "$_n")" ]; then _left="$_left $_n"; fi; done
  if [ -z "$body" ]; then
    echo "INSTALLED=no"
    [ -z "$_left" ] || echo "LEFT=${_left# } (install completes it and keeps edited files)"
    echo "VERDICT=NOT INSTALLED"; return 0
  fi
  if [ "$is" = own ]; then echo "INSTALLED=own"; echo "VERDICT=OWN SKILL, $body was not written by this setup"; return 0; fi
  if [ "$body" = "$PARKED" ]; then echo "INSTALLED=parked"; else echo "INSTALLED=yes"; fi
  echo "BODY=$is"
  if [ "$is" = old ]; then
    _v=$(fm "$body" version); _cv=$(fm "$body" content_version); _lu=$(fm "$body" last_updated)
    echo "OLD=$(git_state "$body")"
    echo "STAMP=${_v:-none} content_version=${_cv:-none} last_updated=${_lu:-none}"
    line_status
    if [ -f "$CARD" ]; then echo "LEFT=project.md (a conversion stopped half way, 'emit old' completes it)"; fi
    drift "the old form: upgrade converts it"
  else
    _m=$(meta "$body"); _s=$(meta "$(src SKILL.md)"); _lu=''; [ ! -f "$CARD" ] || _lu=$(fm "$CARD" last_updated) || exit 1
    _v=${_m% *}; _cv=${_m#* }
    echo "STAMP=${_v:-none} content_version=${_cv:-none} last_updated=${_lu:-none}"
    if [ -f "$CARD" ]; then
      _state=$(memory_choice) || exit 1
      echo "DOCUMENTATION=$(documentation)"; echo "MEMORY=$_state"; line_status
    fi
    _late=''; if newer_install; then _late=1; fi
    for _n in $FILE_NAMES; do
      _state=$(state_of "$_n") || exit 1; echo "FILE $_n=$_state"
      [ -z "$_late" ] || continue
      case "$_state" in
        outdated | missing) drift "$_n is $_state: upgrade" ;;
        edited) if unseen "$_n"; then drift "$_n is edited here and ours is newer: upgrade $([ "$_n" = verify.sh ] && echo "takes ours and keeps your text beside it" || echo "keeps yours or takes ours")"
          elif [ "$_n" = SKILL.md ] && [ "$_m" != "$_s" ]; then drift "the stamp of SKILL.md is ${_v:-missing}: upgrade"; fi ;;
      esac
    done
    if [ ! -f "$CARD" ]; then echo "FILE project.md=missing"; drift "project.md is missing: restore it from Git, or write it with 'emit again'"
    elif line_due; then drift "the line in $(home_file) was never added: upgrade"; fi
    if [ -n "$_late" ]; then echo "VERDICT=NEWER THAN THIS PLUGIN: update brewdoc, change nothing here"; return 0; fi
  fi
  if [ "$_n_drift" -eq 0 ]; then _verdict="IN SYNC"; else _verdict="STALE ($_n_drift drifts)"; fi
  if [ "$body" = "$PARKED" ]; then _verdict="PARKED - $_verdict"; fi
  echo "VERDICT=$_verdict"
}

# ── enable, disable, files, uninstall, purge ────────────────────────────────────
# Claude Code finds a skill only through SKILL.md: the rename hides it and changes no byte.
toggle_skill() {
  local _to
  need_install
  if [ -f "$BODY" ] && [ -f "$PARKED" ]; then die "$BODY and $PARKED both exist: delete the one you do not want"; fi
  if [ "$1" = disable ]; then _to=$PARKED; else _to=$BODY; fi
  if [ "$body" = "$_to" ]; then echo "✅ already ${1}d"
  else mv "$body" "$_to" || die "cannot rename $body"; echo "MOVED $body -> $_to"; body=$_to; fi
  # Also when already done: the run before may have stopped between the two steps.
  if [ ! -f "$CARD" ] || [ "$is" = old ]; then return 0; fi
  if [ "$1" = disable ]; then line_remove park; else line_add; fi
}
# Files that uninstall deletes, one per line.
owned() {
  for _f in "$BODY" "$PARKED" "$CARD"; do if [ -f "$_f" ]; then echo "$_f"; fi; done
  for _n in $FILE_NAMES; do _f=$(dst "$_n"); if [ "$_n" != SKILL.md ] && [ -f "$_f" ]; then echo "$_f"; fi; done
  { state_files new; state_files old; } | while IFS= read -r _f; do if [ -f "$_f" ]; then echo "$_f"; fi; done | sort -u
}
added() { if [ -d "$TARGET" ]; then owned > "$TMP/owned"; find -H "$TARGET" ! -type d -print | sort | { grep -vxF -f "$TMP/owned" || true; }; fi; }
find_ours() { find_body; if [ -n "$body" ]; then need_install; fi; }
files() {
  find_ours
  _all=$(owned)
  if [ -z "$_all" ]; then echo "nothing to delete: memory-sync is not installed in $ROOT"; return 0; fi
  printf '%s\n' "$_all" | sed 's/^/DELETE /'
  _f=$(ours) || exit 1; [ -z "$_f" ] || echo "LINE goes: $_f"
  added | sed 's/^/ADDED /; s/$/ (only purge deletes it)/'
}
# `setup-status apply` leaves a setup named here alone: a removal adds the line, `emit` takes it out. $1 = 1: removed.
note_removal() {
  local _skip=.claude/setup-skip.txt _own='^[[:space:]]*memory-sync-setup([[:space:]]|$)' _rc=0
  : > "$TMP/skip"
  if [ -f "$_skip" ]; then
    if [ "$1" = 0 ] && ! grep -qE "$_own" "$_skip"; then return 0; fi
    grep -vE "$_own" "$_skip" > "$TMP/skip" || _rc=$?
    [ "$_rc" -le 1 ] || die "grep cannot read $_skip"
  elif [ "$1" = 0 ]; then return 0; fi
  [ "$1" = 0 ] || echo "memory-sync-setup removed $(date +%F)" >> "$TMP/skip"
  if [ -s "$TMP/skip" ]; then save "$TMP/skip" "$_skip"; else rm -f "$_skip"; fi
}
remove_skill() {
  find_ours
  owned > "$TMP/all"
  if [ ! -d "$TARGET" ] && [ ! -s "$TMP/all" ]; then echo "nothing to $1: memory-sync is not installed in $ROOT"; return 0; fi
  line_remove
  note_removal 1
  while IFS= read -r _f; do rm -f -- "$_f"; echo "REMOVED $_f"; done < "$TMP/all"
  if [ "$1" = purge ]; then rm -rf -- "$TARGET"; echo "REMOVED $TARGET/ with every file in it"; return 0; fi
  rmdir "$TARGET/references" "$TARGET/scripts" "$TARGET" 2>/dev/null || true
  added | sed 's/^/KEPT /'
}

usage() {
  cat <<'USAGE'
usage: generate.sh <mode>, run for the project in CLAUDE_PROJECT_DIR (else the nearest folder with .git or .claude),
or for the nearest folder above it, up to the Git top, that already holds the skill
  status     KEY=value rows, writes nothing
  scan       what /memory-sync takes without a row, agents, memory folder, default branch; writes nothing
  emit [old [replace] | again]   text of project.md on standard input. emit: the whole install; old: over a body of the old
             form, `replace` when Git does not hold that body; again: only project.md
  more       appends standard input to project.md
  update [keep | <file> [replace]]   takes our newer files, keeps edited ones; keep: leaves a body of the old form; <file>: takes ours,
             `replace` when Git does not hold the edited one
  set documentation included | "context only",  set memory in | out
  line add-again
  validate   rc 1 with the cause per line
  files      what uninstall and purge delete, writes nothing
  enable | disable       rename SKILL.md.disabled <-> SKILL.md, the line in CLAUDE.md with it
  uninstall              delete our files, the record and the line, list what stays
  purge                  delete the whole folder
USAGE
  exit 2
}

MODE="${1:-}"
case "$MODE" in status | scan | emit | more | update | set | line | validate | files | enable | disable | uninstall | purge) shift ;; *) usage ;; esac
need_plugin
enter_root
case "$MODE" in
  status) status ;;
  scan) scan ;;
  emit) emit "$@" ;;
  more) more ;;
  update) update "$@" ;;
  set) set_choice "$@" ;;
  line) [ "$*" = add-again ] || usage; need_card; line_add again ;;
  validate) validate ;;
  files) files ;;
  enable|disable) toggle_skill "$MODE" ;;
  uninstall|purge) remove_skill "$MODE" ;;
esac
