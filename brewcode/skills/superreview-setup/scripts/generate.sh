#!/bin/bash
# brewcode:superreview-setup generator. Works on the project in the current directory; without a command it prints its usage.
# rc 0: done, the printed lines are the result (CONFLICT and NO-BASELINE included). rc 1: refused or failed, reason on stderr.
set -euo pipefail

SKILL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REFS="$SKILL_DIR/references"
PLUGIN_JSON="$SKILL_DIR/../../.claude-plugin/plugin.json"

TARGET=.claude/skills/superreview
PARKED="$TARGET/SKILL.md.disabled"
# Both are tracked: `.baseline` = gzip tar of the raw templates the live files came from, `slots.txt` = their values.
BASELINE="$TARGET/.baseline"
SLOTS="$TARGET/slots.txt"
IG=.claude/agents/intent-guard.md
OWNER=brewcode:superreview-setup
IG_BLOCKS='PROJECT_INVARIANTS_TABLE DRIFT_EXAMPLES_TABLE EVIDENCE_COMMANDS_BASH'
TODAY="$(date +%F)"

# <template in references/>|<name in the baseline>
EMIT_SET='SKILL.md.template|SKILL.md
agent-prompt.md|references/agent-prompt.md
report-template.md|references/report-template.md
scope.md.template|references/scope.md
validator.md|references/validator.md
review.sh.template|scripts/review.sh
intent-guard.md.template|intent-guard.md'
KEYS="$(printf '%s\n' "$EMIT_SET" | cut -d'|' -f2)"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

die() { echo "❌ $*" >&2; exit 1; }

usage() {
  cat <<'USAGE'
Usage: generate.sh <command>, in the project root
  scan | status | validate | enable | disable | uninstall | purge
  install            slots on stdin (references/slots.md); refuses a live or disabled install
  slot NAME          new value on stdin: stored in slots.txt and merged into the files that use it
  upgrade [--apply]  without --apply: the lines below and a diff, nothing is written
  accept FILE [--stdin]  the live text, or the one on stdin, stands; the current template becomes its baseline; refused without .baseline
  emit-agent --slots  creates .claude/agents/intent-guard.md or leaves an existing one; its three blocks on stdin, facts from
                      the environment (PROJECT_NAME TRACKER_LABEL SPEC_LOCATION PLAN_LOCATION POLICY_LOCATION)
Lines: SAME | UPDATE f +A -D (never edited: replaced) | MERGE f +A -D (your edits kept) | CONFLICT f k hunks (untouched)
  | NO-BASELINE f (untouched) | NEW f | NEEDS-SLOT NAME for f (f untouched) | ORPHAN f (no longer part of the review)
USAGE
}

# --- files ---
# Path of an emitted file in the project; a disabled SKILL.md keeps taking part under its parked name.
live() {
  case "$1" in
    intent-guard.md) echo "$IG" ;;
    SKILL.md) if [ ! -f "$TARGET/SKILL.md" ] && [ -f "$PARKED" ]; then echo "$PARKED"; else echo "$TARGET/SKILL.md"; fi ;;
    *) echo "$TARGET/$1" ;;
  esac
}

versions() { # sets the versions to stamp
  VERSION="$(sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([0-9]*\.[0-9]*\.[0-9]*\)".*/\1/p' "$PLUGIN_JSON" | sed -n 1p)" || true
  CONTENT="$(sed -n 's/.*brewcode-meta:.*content_version=\([0-9]*\.[0-9]*\.[0-9]*\).*/\1/p' "$SKILL_DIR/SKILL.md" | sed -n 1p)" || true
  [ -n "$VERSION" ] && [ -n "$CONTENT" ] || die "no version in $PLUGIN_JSON or no content_version in $SKILL_DIR/SKILL.md: broken plugin install"
}

# Shipped templates -> $TMP/new/<name>, without the comment for template authors.
shipped() {
  local t k
  versions
  mkdir -p "$TMP/new/references" "$TMP/new/scripts"
  while IFS='|' read -r t k; do
    [ -f "$REFS/$t" ] || die "template not found: $REFS/$t"
    awk '/^<!-- TEMPLATE HEADER/ { h = 1 }
      h == 1 { if (/-->[ \t]*$/) h = 2; next }
      h == 2 { h = 0; if ($0 == "") next }
      { print } END { exit (h == 1) }' "$REFS/$t" >"$TMP/new/$k" || die "TEMPLATE HEADER is not closed in $REFS/$t"
  done <<<"$EMIT_SET"
}

unpack() {
  mkdir -p "$TMP/base"
  [ ! -f "$BASELINE" ] || tar -xzf "$BASELINE" -C "$TMP/base" || die "cannot read $BASELINE: restore it from git"
  cp -R "$TMP/base" "$TMP/was"
}

# Same templates -> file stays, so an upgrade without changes leaves git clean. No user names, no macOS side files inside.
pack() {
  if [ -f "$BASELINE" ] && diff -r "$TMP/was" "$TMP/base" >/dev/null; then return 0; fi
  (cd "$TMP/base" && find . -type f | LC_ALL=C sort >"$TMP/list" && COPYFILE_DISABLE=1 tar --format=ustar --numeric-owner -cf - -T "$TMP/list") |
    gzip -n9 >"$TMP/baseline"
  mkdir -p "$TARGET"
  cp "$TMP/baseline" "$BASELINE"
}

keep_baseline() { mkdir -p "$(dirname "$TMP/base/$1")"; cp "$TMP/new/$1" "$TMP/base/$1"; }

# --- slots ---
# stdin -> $1: checked, blank lines around values dropped.
read_slots() {
  awk '
    function bad(m) { print "❌ " m > "/dev/stderr"; rc = 1 }
    function done() { if (name != "" && !body) bad("empty slot: " name " (write none)") }
    /^@@/ {
      done(); name = substr($0, 4); body = 0; blank = ""
      if ($0 !~ /^@@ [A-Z][A-Z_]*$/) bad("bad slot line: " $0)
      if (seen[name]++) bad("slot given twice: " name)
      print; next
    }
    /^[ \t]*$/ { if (body) blank = blank "\n"; next }
    name == "" && /^#/ { next } # the first line of a kept slots.txt
    name == "" { bad("text before the first @@ NAME: " $0); exit }
    name == "PROJECT_NAME" && /["\\]/ { bad("PROJECT_NAME stands in a quoted YAML value: leave out \" and \\") }
    { printf "%s%s\n", blank, $0; blank = ""; body = 1 }
    END { done(); exit rc }' >"$1" || exit 1
}

names() { sed -n 's/^@@ //p' "$@" | LC_ALL=C sort -u; }

# {{NAME}} tokens of the given files, one per line.
tokens() {
  awk '{ s = $0
    while (match(s, /[{][{][A-Z_]+[}][}]/)) { print substr(s, RSTART + 2, RLENGTH - 4); s = substr(s, RSTART + RLENGTH) } }' "$@" |
    LC_ALL=C sort -u
}

# --- stamps ---
stamp_slots() { # version, content_version, last_updated
  printf '@@ PLUGIN_VERSION\n%s\n@@ CONTENT_VERSION\n%s\n@@ GENERATED_BY\n%s\n@@ LAST_UPDATED\n%s\n' "$1" "$2" "$OWNER" "$3" >"$TMP/stamps"
}

# Sets V, C, L from the frontmatter or the `brewcode-meta:` line of $1; `-` = absent.
live_stamps() {
  # shellcheck disable=SC2034  # G only takes the generated_by column
  read -r V C G L < <(awk '
    NR == 1 && $0 == "---" { fm = 1; next }
    fm == 1 && $0 == "---" { fm = 2 }
    fm == 1 && /^(version|content_version|last_updated):/ { k = $1; sub(/:$/, "", k); x = $2; gsub(/"/, "", x); v[k] = x }
    !fm && /brewcode-meta:/ { for (i = 1; i <= NF; i++) if ((e = index($i, "=")) > 0) v[substr($i, 1, e - 1)] = substr($i, e + 1) }
    function got(k) { return (k in v) && v[k] != "" ? v[k] : "-" }
    END { print got("version"), got("content_version"), "x", got("last_updated") }' "$1")
}

# $1 file, $2 version, $3 content_version, $4 last_updated: frontmatter keys and the one-line stamps, nothing else.
restamp() {
  awk -v V="$2" -v C="$3" -v L="$4" -v G="$OWNER" '
    function quartet() { if (!q++) printf "version: \"%s\"\ncontent_version: \"%s\"\ngenerated_by: \"%s\"\nlast_updated: \"%s\"\n", V, C, G, L }
    function put(k, x) { if (match($0, "[ ]" k "[ =][^ ]+")) $0 = substr($0, 1, RSTART + length(k) + 1) x substr($0, RSTART + RLENGTH) }
    NR == 1 && $0 == "---" { fm = 1; print; next }
    fm == 1 && /^(version|content_version|generated_by|last_updated):/ { quartet(); next }
    fm == 1 && $0 == "---" { quartet(); fm = 2 }
    fm != 1 && index($0, G) && /brewcode-meta:|^<!-- generated_by:/ { put("version", V); put("content_version", C); put("last_updated", L) }
    { print }' "$1" >"$TMP/stamped"
  cmp -s "$TMP/stamped" "$1" || cp "$TMP/stamped" "$1"
}

# --- render and merge ---
# Template $1 with slots file $2 -> $3. Values are literal text; an unknown token stays; a later file wins over an earlier one.
render() {
  awk '
    FNR == 1 { k = "" }
    mode == "v" && /^@@ [A-Z_]+$/ { k = substr($0, 4); v[k] = ""; n[k] = 0; next }
    mode == "v" { if (k != "") v[k] = v[k] (n[k]++ ? "\n" : "") $0; next }
    { out = ""; s = $0
      while (match(s, /[{][{][A-Z_]+[}][}]/)) {
        t = substr(s, RSTART + 2, RLENGTH - 4); pre = substr(s, 1, RSTART - 1); s = substr(s, RSTART + RLENGTH)
        if (n[t] > 1 && (out pre s) ~ /[^ \t]/) { print "❌ slot " t " must be one line" > "/dev/stderr"; rc = 1 }
        out = out pre ((t in v) ? v[t] : "{{" t "}}")
      }
      print out s }
    END { exit rc }' mode=v "$2" "$TMP/stamps" mode=t "$1" >"$3" || exit 1
}

# $TMP/out still holds a token -> says so and succeeds: the file cannot be written yet.
needs_slot() { # $1 live path
  local left
  left="$(tokens "$TMP/out")" || die "cannot read the rendered text of $1"
  [ -n "$left" ] || return 1
  printf '%s\n' "$left" | sed "s|.*|NEEDS-SLOT & for $1|"
}

# Prints "<word $1> <live path $2> +A -D" for $TMP/out and keeps the diff for the end of the output.
report_diff() {
  local rc=0
  diff -u -L "a/$2" -L "b/$2" "$2" "$TMP/out" >"$TMP/one" || rc=$?
  [ "$rc" -le 1 ] || die "diff failed on $2"
  awk -v w="$1" -v f="$2" 'NR > 2 && /^[+]/ { a++ } NR > 2 && /^-/ { d++ } END { print w, f, "+" a + 0, "-" d + 0 }' "$TMP/one"
  cat "$TMP/one" >>"$TMP/diffs"
}

# Live file $1, old render $2, new render $3 -> line, WORD and the text in $TMP/out. $4 = 1: a conflict leaves a copy with
# markers outside the project, for `accept --stdin`.
merge_file() {
  local rc=0 k
  WORD=UPDATE
  if cmp -s "$1" "$2"; then cp "$3" "$TMP/out"
  else
    git merge-file -p --diff3 -L yours -L 'old template' -L 'new template' "$1" "$2" "$3" >"$TMP/out" 2>"$TMP/err" || rc=$?
    WORD=MERGE
    if [ "$rc" -ne 0 ]; then
      k="$(grep -c '^<<<<<<< yours$' "$TMP/out" || true)"
      [ "$k" -gt 0 ] || die "git merge-file failed on $1, rc $rc: $(cat "$TMP/err")"
      WORD=CONFLICT
      echo "CONFLICT $1 $k hunks"
      awk -v f="$1" 'BEGIN { print "=== " f ", hunks in conflict" } /^<<<<<<< yours$/ { p = 1 } p { print } /^>>>>>>> new template$/ { p = 0 }' \
        "$TMP/out" >>"$TMP/diffs"
      git merge-file -p --ours "$1" "$2" "$3" >"$TMP/clean"
      if ! cmp -s "$TMP/clean" "$1"; then
        echo "=== $1, new parts that fit beside the conflict and come with it" >>"$TMP/diffs"
        diff -u -L "a/$1" -L "b/$1" "$1" "$TMP/clean" >>"$TMP/diffs" || true
      fi
      if [ "$4" = 1 ]; then
        [ -n "$MARKED" ] || MARKED="$(mktemp -d "${TMPDIR:-/tmp}/superreview-merge.XXXXXX")"
        cp "$TMP/out" "$MARKED/${1##*/}"
        echo "=== $1, whole file with markers: $MARKED/${1##*/}" >>"$TMP/diffs"
      fi
      return 0
    fi
  fi
  if needs_slot "$1"; then WORD=NEEDS-SLOT; else report_diff "$WORD" "$1"; fi
}

# A reference or script belongs to the review only while SKILL.md ($2) names it: a kept older SKILL.md needs none that came later.
unused() { case "$1" in */*) ! grep -qsF -- "$1" "$2" ;; *) return 1 ;; esac; }

write_out() { # $1 live path, then the three stamps
  mkdir -p "$(dirname "$1")"
  cp "$TMP/out" "$1"
  restamp "$@"
}

ours() { grep -Eq "^(<!-- )?generated_by: \"?$OWNER" "$1"; }

# Our agent of another release that `upgrade` cannot merge: it was there before the install.
old_guard() {
  if [ ! -s "$IG" ] || ! ours "$IG"; then return 0; fi
  if [ -d "$TARGET" ] && [ ! -f "$BASELINE" ]; then return 0; fi # `upgrade` writes nothing there, the clean start names the agent
  case "$(tar -tzf "$BASELINE" 2>/dev/null || true)" in *./intent-guard.md*) return 0 ;; esac
  live_stamps "$IG"
  [ "$C" = "$CONTENT" ] || echo "⚠️ $IG has the text of version $V and stays. For the current text note its project facts and delete it: 'install' or 'upgrade --apply' writes the new one"
}

# The way out of an install without a baseline. Values and owner rules are read by a person or a model, no script can tell them apart.
clean_start() {
  echo "If git has $BASELINE, restore it and run 'upgrade'. Else a clean start that keeps your values and rules:"
  echo "  1. Commit $TARGET and $IG: only git keeps the old text. If git ignores them, copy them out of the project."
  if [ -f "$SLOTS" ]; then echo "  2. Copy $SLOTS out of the folder, it is the input of 'install'; note every rule the owner added to the files."
  else echo "  2. Take from the old files the values that references/slots.md lists, and every rule the owner added: what differs from $TARGET/.template-baseline/, if it is there, else from the commit that added the files."; fi
  echo "  3. 'uninstall', delete $IG if it is generated_by $OWNER, 'install' with these values."
  echo "  4. Put each owner rule into the new file with 'accept FILE --stdin': from then on upgrades keep it."
}

# Installs up to 6.16.1 have no tracked baseline: say what can be done, compare nothing.
no_baseline() {
  local key f
  for key in $KEYS; do
    f="$(live "$key")"
    if [ "$key" != intent-guard.md ] && [ -e "$f" ]; then echo "NO-BASELINE $f"; fi
  done
  echo "Nothing was compared or written: this install has no $BASELINE."
  clean_start
}

begin() { # everything a merge needs
  [ -d "$TARGET" ] || die "not installed: no $TARGET"
  shipped; unpack
  : >"$TMP/diffs"
  MARKED=""
  if [ -f "$SLOTS" ]; then cp "$SLOTS" "$TMP/slots"; else : >"$TMP/slots"; fi
}

upgrade() {
  local apply=0 key f new base
  case "${1:-}" in '') ;; --apply) apply=1 ;; *) die "unknown option: $1" ;; esac
  begin
  if [ ! -f "$BASELINE" ]; then no_baseline; return 0; fi
  cat "$(live SKILL.md)" >"$TMP/skill" 2>/dev/null || true
  for key in $KEYS; do
    f="$(live "$key")"; new="$TMP/new/$key"; base="$TMP/base/$key"
    if [ ! -s "$f" ]; then
      if unused "$key" "$TMP/skill"; then continue; fi
      stamp_slots "$VERSION" "$CONTENT" "$TODAY"
      render "$new" "$TMP/slots" "$TMP/out"
      if needs_slot "$f"; then continue; fi
      echo "NEW $f"
      WORD=NEW
    elif [ "$key" = intent-guard.md ] && { [ ! -f "$base" ] || ! ours "$f"; }; then
      continue # the project's own agent, or written before this install
    elif [ ! -f "$base" ]; then
      echo "NO-BASELINE $f"
      continue
    else
      live_stamps "$f"
      if cmp -s "$base" "$new"; then
        echo "SAME $f"
        if [ "$apply" = 1 ] && [ "$V $C" != "$VERSION $CONTENT" ]; then restamp "$f" "$VERSION" "$CONTENT" "$L"; fi
        continue
      fi
      stamp_slots "$V" "$C" "$L"
      render "$base" "$TMP/slots" "$TMP/old.txt"
      render "$new" "$TMP/slots" "$TMP/new.txt"
      merge_file "$f" "$TMP/old.txt" "$TMP/new.txt" "$apply"
    fi
    case "$WORD" in NEEDS-SLOT | CONFLICT) continue ;; esac
    [ "$key" != SKILL.md ] || cp "$TMP/out" "$TMP/skill"
    [ "$apply" = 1 ] || continue
    write_out "$f" "$VERSION" "$CONTENT" "$TODAY"
    keep_baseline "$key"; pack # after each file: a stop leaves at most one file ahead of its template
  done
  while IFS= read -r key; do
    [ ! -f "$TMP/new/$key" ] || continue
    if [ -e "$(live "$key")" ]; then echo "ORPHAN $(live "$key")"; else rm -f "$TMP/base/$key"; fi
  done < <(cd "$TMP/base" && find . -type f | sed 's|^\./||' | LC_ALL=C sort)
  if [ "$apply" = 1 ]; then pack; else echo "Nothing written. --apply writes UPDATE, MERGE and NEW and refreshes the version stamps."; fi
  if [ -s "$TMP/diffs" ]; then echo; cat "$TMP/diffs"; fi
}

slot() {
  local name="${1:-}" key f
  [ -n "$name" ] || die "usage: generate.sh slot NAME, value on stdin"
  begin
  if [ ! -f "$BASELINE" ]; then no_baseline; return 1; fi
  find "$TMP/base" "$TMP/new" -type f >"$TMP/list"
  while IFS= read -r f; do tokens "$f"; done <"$TMP/list" | LC_ALL=C sort -u |
    grep -vxE 'PLUGIN_VERSION|CONTENT_VERSION|GENERATED_BY|LAST_UPDATED' >"$TMP/known"
  grep -qxF -- "$name" "$TMP/known" || die "unknown slot $name; known: $(tr '\n' ' ' <"$TMP/known")"
  { echo "@@ $name"; cat; } >"$TMP/raw"
  read_slots "$TMP/value" <"$TMP/raw"
  awk -v head="@@ $name" '
    FNR == NR { value = value $0 "\n"; next }
    /^@@ / { skip = ($0 == head); if (skip) { printf "%s", value; hit = 1 } }
    !skip { print }
    END { if (!hit) printf "%s", value }' "$TMP/value" "$TMP/slots" >"$TMP/slots.new"
  for key in $KEYS; do
    f="$(live "$key")"
    if [ ! -s "$f" ] || ! grep -qsF "{{$name}}" "$TMP/base/$key"; then continue; fi
    live_stamps "$f"
    stamp_slots "$V" "$C" "$L"
    render "$TMP/base/$key" "$TMP/slots" "$TMP/old.txt"
    render "$TMP/base/$key" "$TMP/slots.new" "$TMP/new.txt"
    merge_file "$f" "$TMP/old.txt" "$TMP/new.txt" 1
    case "$WORD" in UPDATE | MERGE) write_out "$f" "$V" "$C" "$TODAY" ;; esac
  done
  cp "$TMP/slots.new" "$SLOTS"
  echo "STORED $name in $SLOTS"
  if [ -s "$TMP/diffs" ]; then echo; cat "$TMP/diffs"; fi
}

accept() {
  local want="${1:-}" key f found=""
  case "${2:-}" in '' | --stdin) ;; *) die "unknown option: $2" ;; esac
  begin
  while IFS= read -r key; do
    if [ "$(live "$key")" = "${want#./}" ]; then found="$key"; fi
  done < <({ printf '%s\n' "$KEYS"; cd "$TMP/base" && find . -type f | sed 's|^\./||'; } | LC_ALL=C sort -u)
  [ -n "$found" ] || die "not a file of this setup: '$want'; take the path as 'upgrade' prints it"
  if [ ! -f "$BASELINE" ]; then
    { echo "❌ refused, nothing was written: without $BASELINE the old text would count as current for good"; clean_start; } >&2
    exit 1
  fi
  f="$(live "$found")"
  if [ "${2:-}" = --stdin ]; then
    cat >"$TMP/text"
    [ -s "$TMP/text" ] || die "no text on stdin, $f is unchanged"
    if grep -Eq '^(<<<<<<<|>>>>>>>|\|\|\|\|\|\|\|) ' "$TMP/text"; then die "conflict markers left in the text, $f is unchanged"; fi
    mkdir -p "$(dirname "$f")"
    cp "$TMP/text" "$f"
  fi
  [ -s "$f" ] || die "no such file: $f"
  if [ -f "$TMP/new/$found" ]; then keep_baseline "$found"; restamp "$f" "$VERSION" "$CONTENT" "$TODAY"; else rm -f "$TMP/base/$found"; fi
  pack
  echo "ACCEPTED $f"
}

# --- install ---
# An existing agent always stays. Tokens in it are only reported: they may be the project's own notation.
reuse_guard() {
  local left
  [ -s "$IG" ] || return 1
  left="$(grep -oE '[{][A-Z_][A-Z_]+[}]' "$IG" | sort -u | tr '\n' ' ' || true)"
  [ -z "$left" ] || echo "⚠️ $IG stays as it is, but holds what looks like unfilled tokens: $left. If they are, delete the file and run again." >&2
}

# `setup-status apply` leaves a setup named here alone: a removal writes the line, `install` takes it out, other lines stay.
SKIP=.claude/setup-skip.txt
note_removal() { # $1 = 1: removed, 0: installed
  local own='^[[:space:]]*superreview-setup([[:space:]]|$)' rc=0
  : >"$TMP/skip"
  if [ -f "$SKIP" ]; then
    if [ "$1" = 0 ] && ! grep -Eq "$own" "$SKIP"; then return 0; fi
    grep -Ev "$own" "$SKIP" >"$TMP/skip" || rc=$?
    [ "$rc" -le 1 ] || die "cannot read $SKIP: nothing was deleted"
  elif [ "$1" = 0 ]; then return 0; fi
  [ "$1" = 0 ] || echo "superreview-setup removed $(date +%F)" >>"$TMP/skip"
  if [ -s "$TMP/skip" ]; then cp "$TMP/skip" "$SKIP"; else rm -f "$SKIP"; fi
}

install() {
  local key f d out="$TMP/out.d" missing unknown guard=CREATED
  for key in $KEYS; do
    f="$(live "$key")"
    if [ "$key" != intent-guard.md ] && [ -e "$f" ]; then
      die "already installed: $f exists. Use 'upgrade'; a clean start is 'uninstall', then 'install'"
    fi
  done
  read_slots "$TMP/slots"
  shipped; stamp_slots "$VERSION" "$CONTENT" "$TODAY"
  for key in $KEYS; do tokens "$TMP/new/$key"; done | LC_ALL=C sort -u >"$TMP/wanted"
  missing="$(names "$TMP/slots" "$TMP/stamps" | LC_ALL=C comm -13 - "$TMP/wanted" | tr '\n' ' ')"
  unknown="$(names "$TMP/slots" | LC_ALL=C comm -23 - "$TMP/wanted" | tr '\n' ' ')"
  [ -z "$unknown" ] || echo "❌ unknown slots: $unknown" >&2
  [ -z "$missing" ] || echo "❌ missing slots: $missing" >&2
  [ -z "$missing$unknown" ] || die "nothing was written"
  if reuse_guard; then guard=REUSE; fi
  for key in $KEYS; do
    if [ "$key$guard" = intent-guard.mdREUSE ]; then continue; fi
    f="$out/$(live "$key")"
    mkdir -p "$(dirname "$f")"
    render "$TMP/new/$key" "$TMP/slots" "$f"
  done
  check "$out" || die "nothing was written"
  mkdir -p "$TMP/base"
  for key in $KEYS; do
    f="$(live "$key")"
    [ -f "$out/$f" ] || continue
    d="$(dirname "$f")"
    while [ ! -e "$d" ]; do d="$(dirname "$d")"; done
    [ -w "$d" ] || die "cannot write to $d: nothing was written"
    keep_baseline "$key"
  done
  # Values and templates first: `upgrade --apply` finishes an install that stops below.
  mkdir -p "$TARGET"
  { echo '# Values of this review. An edit here changes no file: /brewcode:superreview-setup upgrade "<what changed>" does.'
    cat "$TMP/slots"; } >"$SLOTS"
  pack
  for key in $KEYS; do
    f="$(live "$key")"
    [ -f "$out/$f" ] || continue
    { mkdir -p "$(dirname "$f")" && cp "$out/$f" "$f"; } || die "cannot write $f. Values and templates are stored: 'upgrade --apply' finishes the install"
    if [ "$key" != intent-guard.md ]; then echo "CREATED $f"; fi
  done
  note_removal 0
  echo "CREATED $SLOTS"
  echo "CREATED $BASELINE"
  echo "INTENT_GUARD: $guard $IG"
  if [ "$guard" = REUSE ]; then old_guard; fi
  echo "Commit $TARGET with slots.txt and .baseline (the templates of this version, 'upgrade' merges against them), and $IG."
  ignored
}

# intent-guard alone, also called by /brewcode:teams-setup. stdout is exactly one INTENT_GUARD line.
emit_agent() {
  local unknown left
  [ "${1:-}" = --slots ] || die "usage: generate.sh emit-agent --slots, the blocks $IG_BLOCKS on stdin"
  read_slots "$TMP/slots"
  if reuse_guard; then echo "INTENT_GUARD: REUSE $IG"; return 0; fi
  unknown="$(names "$TMP/slots" | grep -vxE "${IG_BLOCKS// /|}" | tr '\n' ' ' || true)"
  [ -z "$unknown" ] || die "unknown slots: $unknown; this command takes $IG_BLOCKS"
  shipped; stamp_slots "$VERSION" "$CONTENT" "$TODAY"
  # shellcheck disable=SC2016  # literal backticks
  printf '@@ %s\n%s\n' PROJECT_NAME "${PROJECT_NAME:-this project}" \
    TRACKER_LABEL "${TRACKER_LABEL:-local task board + issue tracker (read-only)}" \
    SPEC_LOCATION "${SPEC_LOCATION:-.claude/specs/**}" PLAN_LOCATION "${PLAN_LOCATION:-.claude/features/**}" \
    POLICY_LOCATION "${POLICY_LOCATION:-"$(printf '`CLAUDE.md`, `.claude/rules/**`')"}" >>"$TMP/slots"
  render "$TMP/new/intent-guard.md" "$TMP/slots" "$TMP/out"
  left="$(tokens "$TMP/out" | tr '\n' ' ')"
  [ -z "$left" ] || die "missing slots: $left"
  mkdir -p "$(dirname "$IG")"
  cp "$TMP/out" "$IG"
  echo "INTENT_GUARD: CREATED $IG"
}

# --- validate ---
# "<file>TAB<name>" per project agent; Claude Code scans the folder recursively and takes the name from `name:`.
agents() {
  local f
  { find -H .claude/agents -name '*.md' 2>/dev/null || true; } | LC_ALL=C sort | while IFS= read -r f; do
    [ ! -f "$f" ] || awk -v f="$f" '/^name:/ { n = $2; gsub(/["\047\r]/, "", n); exit }
      END { b = f; sub(/.*\//, "", b); sub(/[.]md$/, "", b); print f "\t" (n != "" ? n : b) }' "$f"
  done
}

# Agents the review starts: subagent_type="x" in any emitted text, and "x owner" from the column `Agent` of the tables in SKILL.md ($1).
used_agents() {
  awk -v skill="$1" '
    { s = $0
      while (match(s, /subagent_type="?[A-Za-z0-9_:-]+/)) {
        a = substr(s, RSTART + 14, RLENGTH - 14); sub(/^"/, "", a); print a; s = substr(s, RSTART + RLENGTH) } }
    FILENAME != skill { next }
    !/^[ \t]*[|]/ { col = 0; next }
    { row = $0; gsub(/\\[|]/, "/", row); gsub(/[`*]/, "", row); m = split(row, c, "|") }
    !col { col = -1; for (i = 1; i <= m; i++) if (c[i] ~ /^[ \t]*Agent[ \t]*$/) col = i; next }
    col > 0 { m = split(c[col], p, ",")
      for (i = 1; i <= m; i++) { a = p[i]; sub(/.*->/, "", a); sub(/^[ \t]+/, "", a); sub(/[ \t].*/, "", a); if (a ~ /[A-Za-z]/) print a, "owner" } }' "$@" |
    LC_ALL=C sort -u
}

ignored() {
  if git check-ignore -q "$BASELINE" 2>/dev/null; then
    echo "⚠️ git ignores $BASELINE: 'git add -f $TARGET $IG', else a clone has no review or cannot upgrade it"
  fi
}

# A kept agent ($1) may point to a heading that the references of this version ($2) lost: "`agent-prompt.md` SS Finding format".
lost_headings() {
  awk -v agent="$1" -v dir="$2" '
    { s = $0
      while (match(s, /(agent-prompt|report-template|scope|validator)[.]md[`)]* (§|SS|section) [^`,.;:()]+/)) {
        hit = substr(s, RSTART, RLENGTH); s = substr(s, RSTART + RLENGTH)
        file = hit; sub(/[.]md.*/, ".md", file); sub(/^[^ ]* [^ ]* /, "", hit); sub(/[ \t]+$/, "", hit)
        want = tolower(hit); if (want ~ /^[0-9]/) sub(/ .*/, "", want)
        found = 0
        while ((getline h < (dir "/" file)) > 0) if (h ~ /^#/) {
          sub(/^#+ */, "", h); h = tolower(h); no = h; sub(/[. ].*/, "", no); sub(/^[0-9]+[a-z]?[.] */, "", h)
          if (want == no || index(h, want) == 1 || (h != "" && index(want, h) == 1)) found = 1
        }
        close(dir "/" file)
        if (!found) print "⚠️ " agent " cites \"" hit "\" in " file ", which has no such heading: correct that line, or delete the agent and run upgrade"
      } }' "$1"
}

# Checks the tree under $1: `.` or a rendered one. rc 1 = at least one ❌ line.
check() {
  local root="$1" key f left bad=0 known experts=0 a owner
  err() { echo "❌ $*"; bad=1; }
  set --
  for key in $KEYS; do
    f="$root/$(live "$key")"
    if [ "$key" = intent-guard.md ] && [ ! -e "$f" ]; then f="$IG"; fi
    if [ ! -s "$f" ]; then unused "$key" "$root/$(live SKILL.md)" || err "missing: $f"; continue; fi
    left="$(tokens "$f" | tr '\n' ' ')" || die "cannot read $f"
    [ -z "$left" ] || err "unfilled slots in $f: $left"
    case "$key" in
      SKILL.md)
        set -- "$f"
        left="$(grep -nE '(^|[^\\])[$][0-9]' "$f" | cut -d: -f1 | paste -sd, - || true)"
        [ -z "$left" ] || err "$f line $left: Claude Code replaces \$0-\$9 in a skill, write \${1} or move it to review.sh" ;;
      *.sh) left="$(bash -n "$f" 2>&1)" || err "$f is not valid bash: $left" ;;
      intent-guard.md)
        grep -Eq '^name:[[:space:]]*"?intent-guard"?[[:space:]]*$' "$f" || err "$f has no 'name: intent-guard', the review cannot start it"
        lost_headings "$f" "$root/$TARGET/references" ;;
      *) [ $# -eq 0 ] || set -- "$@" "$f" ;;
    esac
  done
  if [ $# -gt 0 ]; then
    known=" $(agents | cut -f2 | tr '\n' ' ')" || die "cannot read .claude/agents"
    used_agents "$@" >"$TMP/used" || die "cannot read the agents of $1"
    while read -r a owner; do
      case "$a" in Explore | Plan | general-purpose | intent-guard) continue ;; esac
      case "$known" in *" $a "*) [ -z "$owner" ] || experts=1 ;; *) err "unknown agent: $a is neither in .claude/agents/ nor built in" ;; esac
    done <"$TMP/used"
    [ "$experts" = 1 ] || echo "⚠️ DEGRADED: no project agent owns a file group, every review goes to generic agents"
  fi
  return "$bad"
}

validate() {
  [ -d "$TARGET" ] || die "not installed: no $TARGET"
  local bad=0 left
  if [ -f "$BASELINE" ]; then
    unpack
    left="$(find "$TMP/base" -type f -exec cat {} + | tokens | grep -vxE 'PLUGIN_VERSION|CONTENT_VERSION|GENERATED_BY|LAST_UPDATED' |
      LC_ALL=C comm -23 - <(if [ -f "$SLOTS" ]; then names "$SLOTS"; fi) | paste -sd' ' - || true)"
    [ -z "$left" ] || { echo "❌ $SLOTS lacks $left: restore it from git, else store each value again with 'slot NAME'"; bad=1; }
  else echo "❌ missing: $BASELINE, no upgrade is possible without it. Restore it from git, or see what 'upgrade' prints"; bad=1; fi
  ignored
  check . || bad=1
  [ "$bad" = 0 ] || return 1
  echo "✅ valid"
}

# --- scan, status ---
section() { printf '\n--- %s ---\n' "$1"; }
or_none() { awk '{ print } END { if (!NR) print "none" }'; }
pick() { grep -E "$1" "$TMP/files" || true; }

# What npm scripts in folder $1 need: node_modules of the workspace root above, else of the nearest package.json with dependencies, else nothing.
npm_needs() {
  local d="$1" up='' hit=-
  while :; do
    case "$(tr -d '[:space:]' 2>/dev/null <"$d/package.json" || true)" in
      *'"workspaces":'*) hit="${up}node_modules"; break ;;
      *'ependencies":{"'*) [ "$hit" != - ] || hit="${up}node_modules" ;;
    esac
    [ "$d" != . ] || break
    d="$(dirname "$d")" up="../$up"
  done
  echo "$hit"
}

scan() {
  local f d
  { git -c core.quotePath=off ls-files -co --exclude-standard 2>/dev/null || find . -type f -not -path '*/node_modules/*' -not -path './.git/*' | sed 's|^\./||'; } |
    LC_ALL=C sort >"$TMP/files"
  state
  section 'Project agents: file :: name :: description'
  agents | while IFS=$'\t' read -r f d; do printf '%s :: %s :: %s\n' "$f" "$d" "$(sed -n 's/^description:[[:space:]]*//p' "$f" | sed -n 1p)"; done | or_none
  section 'Folders with files (two levels, largest first)'
  awk -F/ 'NF > 1 && !/^[.]claude\// { n[NF > 2 ? $1 "/" $2 : $1]++ } END { for (d in n) print n[d], d }' "$TMP/files" | LC_ALL=C sort -k1,1nr -k2 | sed -n 1,30p | or_none
  section 'Build files'
  pick '(^|/)(package\.json|pom\.xml|build\.gradle(\.kts)?|requirements[^/]*\.txt|pyproject\.toml|Pipfile|Cargo\.toml|go\.mod|composer\.json|Makefile|gradlew|mvnw|Dockerfile[^/]*|docker-compose[^/]*)$' |
    awk -F/ 'NF < 5' | tee "$TMP/build" | or_none
  section 'GATES candidates (choose what CI runs)'
  while IFS= read -r f; do
    d="$(dirname "$f")"
    case "${f##*/}" in
      package.json) grep -oE '"(build|lint|typecheck|type-check|test)"[[:space:]]*:' "$f" | tr -d '": \t' | sed "s|.*|gate & $d $(npm_needs "$d") npm run &|" ;;
      Makefile) grep -oE '^(build|lint|typecheck|check|test)[a-z-]*:' "$f" | tr -d ':' | sed "s|.*|gate & $d Makefile make &|" ;;
      gradlew) echo "gate check $d gradlew ./gradlew check" ;;
      mvnw) echo "gate verify $d mvnw ./mvnw -q verify" ;;
      go.mod) printf 'gate vet %s go.mod go vet ./...\ngate test %s go.mod go test ./...\n' "$d" "$d" ;;
      Cargo.toml) echo "gate test $d Cargo.toml cargo test" ;;
      pyproject.toml) echo "gate test $d pyproject.toml python3 -m pytest -q" ;;
    esac || true
  done <"$TMP/build" | or_none
  section 'CI files'
  pick '^\.github/workflows/|^\.gitlab-ci\.yml$|(^|/)Jenkinsfile$' | or_none
  section 'RULE_POINTER_TABLE draft'
  echo '| File | What it decides |'
  echo '|---|---|'
  { for f in CLAUDE.md AGENTS.md; do [ ! -f "$f" ] || echo "$f"; done
    find -L .claude/rules .claude/convention -type f -name '*.md' 2>/dev/null | LC_ALL=C sort || true; } | while IFS= read -r f; do
    awk -v f="$f" '/^#+ / { h = $0; sub(/^#+ +/, "", h); gsub(/[|]/, "/", h); exit } END { print "| `" f "` | " (h != "" ? h : "?") " |" }' "$f"
  done
  section 'Tracker, team'
  git rev-parse --abbrev-ref HEAD 2>/dev/null | sed 's/^/branch: /' || true
  if [ -d .claude/features ]; then echo '.claude/features/ (task board)'; fi
  if command -v gh >/dev/null 2>&1; then echo 'gh is installed'; fi
  { git shortlog -sn --since=3.months HEAD 2>/dev/null || true; } | sed -n 1,10p
  section 'Specs, plans, policy'
  { pick '(^|/)(specs?|adrs?|rfcs?|decisions|plans?)/' | sed -E 's#(^|.*/)(specs?|adrs?|rfcs?|decisions|plans?)/.*#\1\2/#'
    find .claude -maxdepth 1 -type d 2>/dev/null | sed -n 's|^\(.claude/.*\)|\1/|p' || true
    pick '(^|/)CLAUDE\.md$'; } | LC_ALL=C sort -u | sed -n 1,40p | or_none
}

state() {
  local s='not installed'
  if [ -f "$TARGET/SKILL.md" ]; then s=enabled
  elif [ -f "$PARKED" ]; then s='disabled, /superreview is hidden until enable'
  elif [ -d "$TARGET" ]; then s="broken: $TARGET has no SKILL.md"; fi
  echo "superreview: $s"
  if [ "$s" = 'not installed' ]; then above; fi
  if [ -s "$IG" ]; then echo "intent-guard: exists, install and emit-agent leave it as it is"; else echo "intent-guard: absent"; fi
  versions
  old_guard
}

# The review of the nearest folder above, up to the Git top, is active here too. No `git` call: Git may refuse the folder.
above() {
  local d="$PWD" hit=''
  while [ ! -e "$d/.git" ]; do
    [ "$d" != / ] || return 0
    d="$(dirname "$d")"
    if [ -z "$hit" ] && { [ -f "$d/$TARGET/SKILL.md" ] || [ -f "$d/$PARKED" ]; }; then hit="$d"; fi
  done
  [ -z "$hit" ] || echo "ABOVE=$hit"
}

reports() { { find .claude/reports -maxdepth 1 -type d -name '*_superreview' 2>/dev/null || true; } | LC_ALL=C sort; }

status() {
  state
  echo "reports: $(reports | wc -l | tr -d ' '), deleted by purge only"
  if [ -d "$TARGET" ]; then validate || true; fi
}

# --- enable, disable, uninstall, purge ---
toggle() { # $1 = enable | disable
  local from="$PARKED" to="$TARGET/SKILL.md"
  if [ "$1" = disable ]; then from="$TARGET/SKILL.md"; to="$PARKED"; fi
  [ -d "$TARGET" ] || die "not installed: no $TARGET"
  if [ -f "$to" ] && [ ! -f "$from" ]; then echo "already ${1}d"; return 0; fi
  [ -f "$from" ] || die "broken install: neither $TARGET/SKILL.md nor $PARKED exists"
  [ ! -e "$to" ] || die "both $from and $to exist: delete the one you do not want"
  mv "$from" "$to"
  echo "MOVED $from -> $to"
}

remove() { # $1 = uninstall | purge
  local d
  if [ -d "$TARGET" ]; then
    note_removal 1
    rm -rf "$TARGET"; echo "REMOVED $TARGET/"
  else echo "not installed: no $TARGET"; fi
  reports >"$TMP/list"
  if [ "$1" = purge ]; then
    while IFS= read -r d; do rm -rf "$d"; echo "REMOVED $d/"; done <"$TMP/list"
  elif [ -s "$TMP/list" ]; then echo "KEPT $(wc -l <"$TMP/list" | tr -d ' ') report folders under .claude/reports/"; fi
  if [ -f "$IG" ]; then echo "KEPT $IG, /brewcode:teams-setup uses it too"; fi
}

CMD="${1:-}"
[ $# -eq 0 ] || shift
case "$CMD" in
  scan | status | validate | install) "$CMD" ;;
  slot | upgrade | accept) "$CMD" "$@" ;;
  emit-agent) emit_agent "$@" ;;
  enable | disable) toggle "$CMD" ;;
  uninstall | purge) remove "$CMD" ;;
  *) usage >&2; exit 1 ;;
esac
