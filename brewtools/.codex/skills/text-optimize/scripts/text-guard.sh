#!/usr/bin/env bash
# text-guard.sh - preservation guard for text optimization: scan -> snapshot -> draft -> verify -> commit.
set -euo pipefail
# comm(1) demands both inputs collate identically to the sort that produced them.
export LC_ALL=C
# git status must not rewrite the index of a repository somebody else works in.
export GIT_OPTIONAL_LOCKS=0
unset CDPATH
# Every file made here may hold a private original; a replaced target keeps its own mode.
umask 077

RUN_BASE=.text-optimize
MIN_BYTES=4000
NEW_PCT=20

usage() {
  cat <<'USAGE'
text-guard.sh - preservation guard for text optimization: scan -> snapshot -> draft -> verify -> commit.

Writers edit the DRAFT path of a target, which starts as its copy; only commit replaces a target.
ROOT = Git toplevel of the first target if it holds all targets, else their deepest common folder, but
never inside .claude (its worktrees excepted) or the Claude Code profile. The run folder is ROOT/.text-optimize/<id>; it ignores
itself in Git, and no copy in it keeps a name that Claude Code loads.

  scan     <file>...                       read-only: is a run worth it?
  snapshot [--allow-dirty] <file>...       fill orig/, draft/ and pins/, print RUN_DIR and each DRAFT
  verify   --run-dir D [<file>...]         gate the drafts (default: all not committed yet), write
                                           one DIFF per file; targets are never touched
  commit   --run-dir D [--accept '<rel>=<hex>']... <file>...
                                           all or nothing: target unchanged since snapshot, no finding
                                           or all accepted, draft changed and at most 2% larger
  restore  --run-dir D <file>...           put orig back while the target still is what commit wrote
After --run-dir <file> is a <rel> as printed on a FILE: line, or any path to the target.

Exit: 0 ok | 1 gate failed, or commit/restore refused (nothing written) | 2 usage/state error
| 3 precondition (dirty, untracked or ignored target, or no git) - nothing was written.
USAGE
}

die() { printf '%s\n' "$*" >&2; exit 2; }
NL='
'

TMP=""; HALF=""
cleanup() { [ -z "$HALF" ] || rm -f "$HALF"; [ -z "$TMP" ] || rm -rf "$TMP"; }
trap cleanup EXIT
make_tmp() { [ -n "$TMP" ] || TMP=$(mktemp -d "${TMPDIR:-/tmp}/text-guard.XXXXXX"); }

if command -v shasum >/dev/null 2>&1; then sha() { shasum -a 256 "$@"; }; else sha() { sha256sum "$@"; }; fi

bytes() { wc -c < "$1" | tr -d ' '; }

abs_path() {
  local dir
  [ ! -L "$1" ] || die "❌ symbolic-link target: $1 - name the intended real file explicitly"
  dir=$(cd "$(dirname "$1")" 2>/dev/null && pwd -P) || die "❌ cannot resolve $1"
  printf '%s/%s\n' "${dir%/}" "$(basename "$1")"
}

# Does folder DIR hold every target in ABS?
holds_all() {
  local a
  for a in "${ABS[@]}"; do case "$a" in "$1"/*) ;; *) return 1 ;; esac; done
}

# REL -> ST, its path inside orig/, draft/, pins/, diff/ and commit/. Claude Code loads CLAUDE.md, AGENTS.md and
# .claude/rules/ of any folder it reads in and refuses edits below .claude, so no copy keeps such a name.
stored() {
  local from=/.claude/ to=/_claude/
  ST="/$1"
  while [ "$ST" != "${ST/$from/$to}" ]; do ST=${ST/$from/$to}; done
  ST="${ST%/*}/_${ST##*/}"; ST=${ST#/}
}

# Moves ROOT out of any .claude and out of the profile folder: rules and agents there load at any depth.
# A worktree <repo>/.claude/worktrees/<name> is a project of its own, there the climb ends.
climb_out() {
  local keep="" rest="$ROOT/" cfg
  case "$rest" in
    */.claude/worktrees/?*/*) keep=${rest##*/.claude/worktrees/}; keep="${rest%"$keep"}${keep%%/*}"; rest=${rest#"$keep"} ;;
  esac
  ROOT="$keep${rest%%/.claude/*}"; ROOT=${ROOT%/}
  [ -z "$keep" ] && [ -n "${CLAUDE_CONFIG_DIR:-}" ] || return 0
  cfg=$(cd "$CLAUDE_CONFIG_DIR" 2>/dev/null && pwd -P) || return 0
  case "$ROOT/" in "$cfg"/*) ROOT=${cfg%/*} ;; esac
}

# Fills ROOT, ABS and RELS (no duplicates) from the targets.
resolve_targets() {
  local f a seen="$NL"
  ABS=(); RELS=()
  [ "$#" -gt 0 ] || die "❌ $CMD needs at least one file"
  for f in "$@"; do
    [ -f "$f" ] || die "❌ not a file: $f"
    a=$(abs_path "$f")
    case "$seen" in *"$NL$a$NL"*) continue ;; esac
    seen="$seen$a$NL"; ABS+=("$a")
  done
  ROOT=$(git -C "$(dirname "${ABS[0]}")" rev-parse --show-toplevel 2>/dev/null) || ROOT=""
  [ -z "$ROOT" ] || ROOT=$(cd "$ROOT" && pwd -P)
  if [ -z "$ROOT" ] || ! holds_all "$ROOT"; then
    ROOT=${ABS[0]%/*}
    while [ -n "$ROOT" ] && ! holds_all "$ROOT"; do ROOT=${ROOT%/*}; done
  fi
  climb_out
  [ -n "$ROOT" ] || die "❌ the targets share no folder below / - run them separately"
  for a in "${ABS[@]}"; do RELS+=("${a#"$ROOT"/}"); done
}

require_writable() {
  local a
  for a in "$@"; do
    if [ ! -w "$a" ] || [ ! -w "$(dirname "$a")" ]; then die "❌ target not writable: $a"; fi
  done
}

# Lowercased words, one per line.
words() { tr '[:upper:]' '[:lower:]' < "$1" | tr -cs "a-z0-9_'" '\n' | sed "s/^'*//; s/'*\$//"; }

# List ordinals and index columns (header #/No., or first cells exactly 1..n) are layout, not facts.
num_text() {
  awk '
function cell1(s,   t) { t = s; sub(/^[ \t]*[|][ \t]*/, "", t); sub(/[ \t]*[|].*$/, "", t); return t }
function flush(   i, b, h, idx) {
  if (tn == 0) return
  b = 1; h = ""
  if (tn >= 2 && tl[2] ~ /^[ \t]*[|][ \t:|-]*-[ \t:|-]*$/) { b = 3; h = tolower(cell1(tl[1])) }
  idx = (h == "#" || h == "no" || h == "no.")
  if (!idx && tn >= b) { idx = 1; for (i = b; i <= tn; i++) if (cell1(tl[i]) !~ /^[0-9]+$/ || cell1(tl[i]) + 0 != i - b + 1) idx = 0 }
  for (i = 1; i <= tn; i++) { if (idx && i >= b) sub(/^[|][ \t]*[0-9]+[ \t]*[|]/, "|", tl[i]); print tl[i] }
  tn = 0
}
/^[ \t]*[|]/ { tl[++tn] = $0; next }
{ flush(); sub(/^[ \t]*[0-9]+[.)][ \t]/, ""); print }
END { flush() }' "$1"
}

# LC_ALL=C knows no Cyrillic case, so the Russian words stand in three spellings.
NEG_EN="not|never|no|none|cannot|can't|don't|doesn't|won't|mustn't|shouldn't|without|nor"
NEG_RU='не|ни|нет|нельзя|никогда|без|запрещ.*|Не|Ни|Нет|Нельзя|Никогда|Без|Запрещ.*|НЕ|НИ|НЕТ|НЕЛЬЗЯ|НИКОГДА|БЕЗ|ЗАПРЕЩ.*'
NEG_SPLIT='«|»|„|“|”|—|–|…|'$'\302\240'
CURLY=$'\342\200\231'
negcount() {
  tr '[:upper:]' '[:lower:]' < "$1" | sed -E "s/$CURLY/'/g; s/($NEG_SPLIT)/ /g" \
    | tr -cs "a-z0-9_'\200-\377" '\n' | grep -cxE "$NEG_EN|$NEG_RU" || true
}

URL_RE="https?://[^][:space:]<>()\`'\"]+"

# Set classes; dedup collapses repeats, never removes the last occurrence. PROSE = fences blanked.
crit_tokens() {
  local f="$1" prose="$2"
  {
    # An ISO date is one token: a removed stale date is one finding, num:YYYY-MM-DD. A unit stays with its number.
    num_text "$f" | grep -aoE '[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]+(\.[0-9]+)*(%|[A-Za-z]+)?' | sed 's/^/num:/' || true
    # "//host" belongs to a url; plain "and/or" is prose, not a path.
    grep -aoE '[A-Za-z0-9_@.~-]*/[A-Za-z0-9_@./~-]+' "$f" | sed -E 's/[.,;:]+$//' \
      | grep -vE '^//|^[A-Za-z0-9_-]+/[A-Za-z0-9_-]+$' | sed 's/^/path:/' || true
    grep -aoE '!=[A-Za-z0-9_./-]*' "$f" | sed -E 's/[.,;:]+$//; s/^/neg:/' || true
    words "$f" | awk '{ if (p == "must" && $0 == "not") print "must not"; if (p == "do" && $0 == "not") print "do not"; if ($0 ~ /^(never|always|required|mandatory)$/) print; p = $0 }' | sed 's/^/kw:/'
    grep -aoE "$URL_RE" "$f" | sed -E 's/[.,;:]+$//; s/^/url:/' || true
    # shellcheck disable=SC2016  # literal backticks, nothing to expand
    grep -aoE '`[^`]+`' "$prose" | sed -E 's/^`//; s/`$//; s/^/inl:/' || true
  } | sort -u
}

# A fence in a list or quote closes on its own character, no shorter, up to 3 columns deeper, behind ">" only if opened there.
# shellcheck disable=SC2016  # awk code
AWK_FENCE='
function fence_open(s,   t) {
  t = s; sub(/^[ \t>]+/, "", t)
  if (t ~ /^```+[^`]*$/) match(t, /^`+/)
  else if (t ~ /^~~~/) match(t, /^~+/)
  else return ""
  pre = length(s) - length(t); quoted = substr(s, 1, pre) ~ />/
  return substr(t, 1, RLENGTH)
}
function fence_close(s, f,   t, c) {
  t = s; if (quoted) sub(/^[ \t>]+/, "", t); else sub(/^[ \t]+/, "", t)
  if (length(s) - length(t) > pre + 3 || substr(t, 1, length(f)) != f) return 0
  t = substr(t, length(f) + 1); c = substr(f, 1, 1)
  while (substr(t, 1, 1) == c) t = substr(t, 2)
  return t ~ /^[ \t\r]*$/
}'

# Splits DIR/text into DIR/prose (fences blanked) and DIR/r<n> region bodies listed in DIR/regions
# as "class r<n> line"; prints the number of headings and of table rows.
regions() {
  awk -v dir="$1" "$AWK_FENCE"'
function open_r() { n++; printf "" > (dir "/r" n); return "r" n }
function put(r, s) { print s > (dir "/" r) }
function done_r(cls, r, at) { close(dir "/" r); print cls, r, at > reg }
BEGIN { reg = dir "/regions"; prose = dir "/prose"; printf "" > reg; printf "" > prose; nc = ""; bg = "" }
{
  line = $0
  if (NR == 1 && line ~ /^---\r?$/) { fm = open_r(); infm = 1 }
  if (infm) { put(fm, line); if (NR > 1 && line ~ /^---\r?$/) { done_r("fm", fm, 1); infm = 0 } }
  if (nc != "") put(nc, line)
  if (bg != "") put(bg, line)
  if (!inf) {
    if (nc == "" && index(line, "<!-- nocompress -->")) { nc = open_r(); ncl = NR; put(nc, line) }
    if (nc != "" && index(line, "<!-- /nocompress -->")) { done_r("blk", nc, ncl); nc = "" }
    if (bg == "" && match(line, /<!-- BEGIN [^ ]+ -->/)) { name = substr(line, RSTART + 11, RLENGTH - 15); bg = open_r(); bgl = NR; put(bg, line) }
    if (bg != "" && index(line, "<!-- END " name " -->")) { done_r("blk", bg, bgl); bg = "" }
  }
  if (inf) {
    if (fence_close(line, fs)) { done_r("code", cf, cfl); inf = 0 } else put(cf, line)
    print "" > prose; next
  }
  fs = fence_open(line)
  if (fs != "") { inf = 1; cf = open_r(); cfl = NR; print "" > prose; next }
  print line > prose
  if (line ~ /^#+[ \t]/) h++
  if (line ~ /^[ \t>]*[|]/) rows++
}
END {
  if (inf) done_r("code", cf, cfl)
  if (nc != "") done_r("blk", nc, ncl)
  if (bg != "") done_r("blk", bg, bgl)
  print h + 0, rows + 0
}' "$1/text"
}

# "class:sha12 line" per region of DIR.
region_hashes() {
  [ -s "$1/regions" ] || return 0
  (cd "$1" && sha r[0-9]*) \
    | awk 'FILENAME != ARGV[2] { h[$2] = substr($1, 1, 12); next } { print $1 ":" h[$2], $3 }' - "$1/regions"
}

# lost_tokens MOVED GONE POOL OWN [OTHER...]: GONE without the inl, path and url tokens that stand whole in OWN
# or, counted in file MOVED, in an OTHER text. "x.md" does not stand in "x.mdx".
lost_tokens() {
  local moved="$1"; shift
  awk -v moved="$moved" '
function stands(t,   rest, off, at) {
  rest = text; off = 0
  while ((at = index(rest, t)) > 0) {
    off += at
    if (substr(text, off - 1, 1) !~ /[A-Za-z0-9_.:=\/@~-]/ && substr(text, off + length(t), 2) !~ /^[.:?#=&%]?[A-Za-z0-9_\/-]/) return 1
    rest = substr(rest, at + 1)
  }
  return 0
}
function look(   i) {
  if (cur != "") for (i = 1; i <= n; i++) if (!(i in found) && stands(val[i])) { found[i] = 1; held[cur]++ }
}
FILENAME == ARGV[1] && !/^(inl|path|url):/ { print; next }
FILENAME == ARGV[1] { tok[++n] = $0; val[n] = substr($0, index($0, ":") + 1); next }
FILENAME == ARGV[2] { i = index($0, "\t"); rel[substr($0, 1, i - 1)] = substr($0, i + 1); next }
FILENAME != cur { look(); cur = FILENAME; text = "" }
{ text = text "\n" $0 }
END {
  look()
  for (i = 1; i <= n; i++) if (!(i in found)) print tok[i]
  for (i = 4; i < ARGC; i++) if (ARGV[i] in held) printf "MOVED: %d tokens -> %s\n", held[ARGV[i]], rel[ARGV[i]] > moved
}' "$@"
}

# What a reader has after this call: drafts of the call, current targets of the other files of the run.
make_pool() {
  local rel src n=0 call="$NL"
  make_tmp
  for rel in "${RELS[@]}"; do call="$call$rel$NL"; done
  : > "$TMP/pool"
  while IFS= read -r rel; do
    stored "$rel"; src="$ROOT/$rel"
    case "$call" in *"$NL$rel$NL"*) src="$RUN_DIR/draft/$ST" ;; esac
    [ -f "$src" ] || continue
    n=$((n + 1))
    tr '\000' ' ' < "$src" > "$TMP/pool.$n"
    printf '%s\t%s\n' "$TMP/pool.$n" "$rel" >> "$TMP/pool"
  done <<< "$FILES"
}

# Gates the draft of REL: files findings, moved, warn in GATE_DIR; FOUND = number of findings;
# TOKEN = what --accept must carry, empty when nothing is found or a finding is never acceptable.
gate() {
  local rel="$1" o c w p r ho hc to tc nb na
  local -a others=()
  stored "$rel"; o="$RUN_DIR/orig/$ST"; c="$RUN_DIR/draft/$ST"
  w=$(mktemp -d "$TMP/g.XXXXXX"); GATE_DIR="$w"; FOUND=0; TOKEN=""
  : > "$w/findings"; : > "$w/moved"; : > "$w/warn"
  if cmp -s "$o" "$c"; then return 0; fi
  mkdir "$w/o" "$w/c"
  # NUL -> space, so no extractor sees a truncated line.
  tr '\000' ' ' < "$o" > "$w/o/text"; tr '\000' ' ' < "$c" > "$w/c/text"
  regions "$w/o" > "$w/o/count"; regions "$w/c" > "$w/c/count"
  read -r ho to < "$w/o/count"; read -r hc tc < "$w/c/count"
  crit_tokens "$w/o/text" "$w/o/prose" > "$w/o/tok"
  crit_tokens "$w/c/text" "$w/c/prose" > "$w/c/tok"
  region_hashes "$w/o" > "$w/o/hash"
  region_hashes "$w/c" > "$w/c/hash"
  nb=$(negcount "$w/o/text"); na=$(negcount "$w/c/text")
  comm -23 "$w/o/tok" "$w/c/tok" > "$w/gone"
  while IFS=$'\t' read -r p r; do [ "$r" = "$rel" ] || others+=("$p"); done < "$TMP/pool"
  {
    lost_tokens "$w/moved" "$w/gone" "$TMP/pool" "$w/c/text" ${others[@]+"${others[@]}"}
    comm -13 "$w/o/tok" "$w/c/tok" | sed -n 's/^num:/num+:/p'
    [ "$na" -ge "$nb" ] || printf 'negcount:%s->%s\n' "$nb" "$na"
    awk 'FILENAME == ARGV[1] { have[$1]++; next } { if (have[$1] > 0) have[$1]--; else print $1 "@L" $2 }' "$w/c/hash" "$w/o/hash"
    awk 'FILENAME == ARGV[1] { old[$1] = 1; next } /^code:/ && !($1 in old) { sub(/^code:/, "code+:"); print $1 "@L" $2 }' "$w/o/hash" "$w/c/hash"
    # An Edit with an empty new_string takes the line break along: a changed line that ends with a whole old line lost one.
    awk 'FILENAME == ARGV[1] { old[$0] = 1; if ($0 ~ /[^|: \t\r-]/ && (length($0) > 7 || $0 ~ /^[ \t]*([-*+>] |#+ |[0-9]+[.)] |[|])/)) { whole[$0] = 1; len[length($0)] = 1 }; next }
      !($0 in old) { for (k in len) { at = length($0) - k; s = substr($0, at + 1); if (at > 0 && (s in whole) && substr($0, 1, at) !~ /^[ \t>#]*$/ \
        && (substr($0, at, 1) !~ /[ \t]/ || s ~ /^([-*+]|#+|[0-9]+[.)]) /)) { print "join:L" FNR; next } } }' "$w/o/text" "$w/c/text"
    [ -n "$(tail -c 1 "$w/o/text")" ] || [ -z "$(tail -c 1 "$w/c/text")" ] || printf 'join:end of file\n'
    # Each pinned line must stay a line of its own: scripts match whole lines too.
    sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//' "$w/c/text" > "$w/trimmed"
    while IFS= read -r p; do grep -qaxF -e "$p" "$w/trimmed" || printf 'pin:%s\n' "$p"; done < "$RUN_DIR/pins/$ST"
  } > "$w/findings"
  [ "$ho" = "$hc" ] || printf 'WARN: headings %s->%s\n' "$ho" "$hc" >> "$w/warn"
  [ "$to" = "$tc" ] || printf 'WARN: table rows %s->%s\n' "$to" "$tc" >> "$w/warn"
  FOUND=$(wc -l < "$w/findings" | tr -d ' ')
  if [ "$FOUND" -gt 0 ] && ! grep -qaE '^(code\+|blk|fm|pin):' "$w/findings"; then
    TOKEN=$(cat "$c" "$w/findings" | sha | cut -c1-12)
  fi
}

# FILE: and SIZE: lines of REL.
print_size() {
  local a b pct sign=-
  stored "$1"
  a=$(bytes "$RUN_DIR/orig/$ST"); b=$(bytes "$RUN_DIR/draft/$ST")
  pct=$(( (a - b) * 100 / (a > 0 ? a : 1) ))
  [ "$b" -le "$a" ] || { sign=+; pct=$(( -pct )); }
  printf 'FILE: %s\nSIZE: %s -> %s bytes (%s%s%%)\n' "$1" "$a" "$b" "$sign" "$pct"
}

print_findings() {
  printf 'MISSING: %s\n' "$FOUND"
  sed 's/^/  - /' "$GATE_DIR/findings"
}

# A clean tracked target is the only way back for a run that stops half-way.
require_clean() {
  local a dir rc state none="" loose="" dirty=""
  for a in "${ABS[@]}"; do
    dir=$(dirname "$a"); rc=0
    git -C "$dir" ls-files --error-unmatch -- ":(literal)${a##*/}" >/dev/null 2>&1 || rc=$?
    case "$rc" in
      0) state=$(git -C "$dir" status --porcelain -- ":(literal)${a##*/}") || die "❌ git status failed in $dir"
         [ -z "$state" ] || dirty="$dirty$state$NL" ;;
      1) loose="$loose  $a$NL" ;;
      *) none="$none  $a$NL" ;;
    esac
  done
  [ -n "$none$loose$dirty" ] || return 0
  {
    [ -z "$none" ] || printf '❌ not a git repository - no recoverable pre-state:\n%s' "$none"
    [ -z "$loose" ] || printf '❌ untracked or ignored optimize targets - git holds no pre-state:\n%s' "$loose"
    [ -z "$dirty" ] || printf '❌ uncommitted changes in the optimize targets - refusing to optimize:\n%s' "$dirty"
    printf '   Commit them, or re-run with --allow-dirty to accept the risk.\n'
  } >&2
  exit 3
}

# memory-sync-setup and freshness-setup find their lines by these words, also where no tracked script holds them.
# shellcheck disable=SC2016  # literal backticks
OWNED_RE='After every finished large task run `/memory-sync`( \(Claude Code only\))?\.|Before you create or edit an agent, skill, .*freshness\.md`.* once per session and follow it\.'

# Target lines (trimmed, >= 24 chars) that tracked code files contain, and OWNED_RE -> $TMP/pins.<n>, one git grep per repository.
find_pins() {
  local i a top rc=0 tops="$NL"
  local -a ex=()
  make_tmp
  for i in "${!ABS[@]}"; do
    tr -d '\000\r' < "${ABS[$i]}" | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//' | awk 'length($0) >= 24' \
      | sort -u > "$TMP/cand.$i"
  done
  sort -u "$TMP"/cand.* > "$TMP/cand-all"
  : > "$TMP/hits.raw"
  for a in "${ABS[@]}"; do
    [ -s "$TMP/cand-all" ] || break
    top=$(git -C "$(dirname "$a")" rev-parse --show-toplevel 2>/dev/null) || continue
    case "$tops" in *"$NL$top$NL"*) continue ;; esac
    tops="$tops$top$NL"; top=$(cd "$top" && pwd -P); ex=()
    for i in "${ABS[@]}"; do case "$i" in "$top"/*) ex+=(":(exclude,literal)${i#"$top"/}") ;; esac; done
    git -C "$top" grep -IohF -f "$TMP/cand-all" -- '*.mjs' '*.js' '*.ts' '*.sh' '*.py' ${ex[@]+"${ex[@]}"} >> "$TMP/hits.raw" || rc=$?
    [ "$rc" -le 1 ] || die "❌ git grep for pinned lines failed in $top (rc $rc)"
  done
  sort -u "$TMP/hits.raw" > "$TMP/hits"
  for i in "${!ABS[@]}"; do
    { comm -12 "$TMP/cand.$i" "$TMP/hits"; grep -xE "$OWNED_RE" "$TMP/cand.$i" || true; } | sort -u > "$TMP/pins.$i"
  done
}

cmd_scan() {
  local rel o c d n new pct last copy count=0 total=0
  local -a paths=()
  resolve_targets "$@"
  cd "$ROOT"
  for rel in "${RELS[@]}"; do
    paths+=("./$rel"); n=$(bytes "$rel"); pct=100; last=""
    printf 'FILE: %s %s bytes' "$rel" "$n"
    stored "$rel"
    # The second pattern finds runs of older versions, which kept the real names.
    for o in "$RUN_BASE"/*/orig/"$ST" "$RUN_BASE"/*/orig/"$rel"; do
      d=${o#"$RUN_BASE"/}; d=${d%%/*}
      if [ -f "$o" ] && [[ "$d" > "$last" ]]; then last=$d; copy=${o#*/orig/}; fi
    done
    if [ -n "$last" ]; then
      o="$RUN_BASE/$last/orig/$copy"; d="$RUN_BASE/$last/draft/$copy"; c="$RUN_BASE/$last/commit/$copy"
      if [ -f "$RUN_BASE/$last/root" ] && [ -f "$d" ] && cmp -s "$o" "./$rel" && ! cmp -s "$o" "$d"; then
        printf ' | unfinished %s' "$ROOT/$RUN_BASE/$last"
      elif [ -f "$c" ] && cmp -s "$o" "./$rel"; then
        printf ' | run %s, undone' "$last"
      else
        # Old text = what that run found, plus what it committed.
        [ -f "$c" ] || c=/dev/null
        new=$(awk 'FILENAME != ARGV[3] { old[$0] = 1; next } !($0 in old) { n += length($0) + 1 } END { print n + 0 }' "$o" "$c" "./$rel")
        pct=$((100 * new / (n + 1)))
        printf ' | run %s, %s%% new since' "$last" "$pct"
      fi
    fi
    if [ "$pct" -lt "$NEW_PCT" ]; then printf ' | SEEN'; else count=$((count + 1)); total=$((total + n)); fi
    printf '\n'
    awk "$AWK_FENCE"'
      function out() { if (name != "") printf "%d\t%d\t%d\t%s\n", size, from, last, name }
      fs != "" { if (fence_close($0, fs)) fs = ""; size += length($0) + 1; last = NR; next }
      { fs = fence_open($0) }
      /^#+ / { out(); name = $0; sub(/^#+ /, "", name); from = NR; size = 0 }
      { size += length($0) + 1; last = NR } END { out() }' "./$rel" | sort -rn |
      awk -F'\t' 'NR <= 5 { printf "  SECTION L%d-%d %d bytes | %s\n", $2, $3, $1, $4 }'
  done
  # Banners near the top such as "b.md wins on any difference": one of the two files may only repeat the other.
  awk '
    BEGIN { for (i = 1; i < ARGC; i++) { b = ARGV[i]; sub(/.*\//, "", b); base[i] = b; seen[b]++ } }
    FNR > 20 { next }
    { for (i = 1; i < ARGC; i++) {
        if (ARGV[i] == FILENAME || seen[base[i]] > 1) continue
        rest = $0; off = 0
        while ((at = index(rest, base[i])) > 0) {
          off += at; rest = substr(rest, at + 1)
          if (off > 1 && substr($0, off - 1, 1) ~ /[A-Za-z0-9_.-]/) continue
          from = off > 80 ? off - 80 : 1; txt = substr($0, from, off - from + length(base[i]) + 80)
          if (from > 1) sub(/^[^ ]* /, "", txt)
          if (from + 159 + length(base[i]) < length($0)) sub(/ [^ ]*$/, "", txt)
          if (tolower(txt) !~ /wins|supersed|replace|overrid|obsolete|deprecated|draft|canonical|merged|source of truth|замен|Замен|устар|Устар|чернов|Чернов|приоритет|Приоритет|канон|Канон/) continue
          printf "LINK %s:%d -> %s | %s\n", substr(FILENAME, 3), FNR, substr(ARGV[i], 3), txt; break
        } } }' "${paths[@]}"
  awk 'FNR == 1 { file = substr(FILENAME, 3) }
    { line = tolower($0); gsub(/[^a-z0-9_.\/\200-\377-]+/, " ", line); k = split(line, p, " ")
      for (i = 1; i <= k; i++) if (p[i] ~ /[a-z0-9\200-\377]/) { n++; w[n] = p[i]; f[n] = file; l[n] = FNR } }
    END { for (i = 1; i + 11 <= n; i++) { if (f[i] != f[i + 11]) continue
        key = w[i]; for (j = 1; j < 12; j++) key = key " " w[i + j]
        if (key in at) hit[i] = at[key]; else at[key] = i }
      for (i = 1; i <= n; i++) if (i in hit) { s = i; o = hit[i]
        while ((i + 1) in hit && hit[i + 1] == hit[i] + 1) i++
        txt = w[s]; for (j = 1; j < 8; j++) txt = txt " " w[s + j]
        printf "%d\t%s:%d = %s:%d | %s ...\n", i - s + 12, f[s], l[s], f[o], l[o], txt } }' "${paths[@]}" | sort -rn |
    awk -F'\t' 'NR <= 20 { printf "REPEAT %d words %s\n", $1, $2 }'
  printf 'TOTAL: %s files %s bytes%s\n' "$count" "$total" "$([ "$total" -ge "$MIN_BYTES" ] || printf ' | SMALL')"
}

cmd_snapshot() {
  local allow_dirty=0 base i rel
  local -a files=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --allow-dirty) allow_dirty=1 ;;
      -*) die "❌ unknown option: $1" ;;
      *) files+=("$1") ;;
    esac
    shift
  done
  resolve_targets ${files[@]+"${files[@]}"}
  require_writable "${ABS[@]}"
  [ "$allow_dirty" -eq 1 ] || require_clean
  base="$ROOT/$RUN_BASE"
  [ ! -L "$base" ] || die "❌ symbolic-link snapshot path: $base"
  find_pins
  mkdir -p "$base" || die "❌ cannot create $base"
  [ -e "$base/.gitignore" ] || printf '*\n' > "$base/.gitignore"
  # mktemp suffix: two runs in one second never collide.
  RUN_DIR=$(mktemp -d "$base/$(date +%Y%m%d-%H%M%S)-XXXXXX")
  for i in "${!RELS[@]}"; do
    stored "${RELS[$i]}"
    [ ! -e "$RUN_DIR/orig/$ST" ] || die "❌ two targets share the name $ST in the run folder - run them separately"
    for base in orig draft pins; do mkdir -p "$(dirname "$RUN_DIR/$base/$ST")"; done
    # cat, not cp: copies are private, whatever the mode of the target.
    cat "${ABS[$i]}" > "$RUN_DIR/orig/$ST"
    cat "$RUN_DIR/orig/$ST" > "$RUN_DIR/draft/$ST"
    cat "$TMP/pins.$i" > "$RUN_DIR/pins/$ST"
  done
  # ROOT, then one REL per line. Written last: without it every other command refuses the run.
  printf '%s\n' "$ROOT" "${RELS[@]}" > "$RUN_DIR/root"

  printf 'ROOT: %s\n' "$ROOT"
  printf 'SNAPSHOT: %s files\n' "${#RELS[@]}"
  for rel in "${RELS[@]}"; do stored "$rel"; printf 'FILE: %s\nDRAFT: %s\n' "$rel" "$RUN_DIR/draft/$ST"; done
  printf 'PINS: %s lines\n' "$(cat "$TMP"/pins.* | wc -l | tr -d ' ')"
  printf 'RUN_DIR: %s\n' "$RUN_DIR"
}

# DIR -> RUN_DIR, ROOT and FILES, one REL per line.
open_run() {
  RUN_DIR=${1%/}
  [ -d "$RUN_DIR/orig" ] || die "❌ no snapshot dir: $RUN_DIR/orig"
  FILES=$(tail -n +2 "$RUN_DIR/root" 2>/dev/null | sort) || FILES=""
  [ -n "$FILES" ] || die "❌ no file list in $RUN_DIR - run 'snapshot' again"
  IFS= read -r ROOT < "$RUN_DIR/root"
  [ -d "$ROOT" ] || die "❌ the root of this run is gone: $ROOT"
}

in_run() { case "$NL$FILES$NL" in *"$NL$1$NL"*) ;; *) return 1 ;; esac; }

# Reads options and files of verify, commit and restore into RUN_DIR, ROOT, FILES, ACCEPTS and RELS.
parse_run() {
  local f a rel seen="$NL"
  local -a files=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --run-dir) [ -n "${2:-}" ] || die "❌ --run-dir needs a value"; open_run "$2"; shift ;;
      --accept)
        [ "$CMD" = commit ] || die "❌ unknown option: $1"
        a="${2:-}"; f="${a##*=}"
        case "$a" in ?*=*) ;; *) f="" ;; esac
        case "$f" in *[!0-9a-f]*) f="" ;; esac
        [ "${#f}" -eq 12 ] || die "❌ --accept needs '<rel>=<12 hex>' as verify printed it: '$a'"
        ACCEPTS="$ACCEPTS$a$NL"; shift ;;
      # A FILE: line may read "-dash.md".
      -*) in_run "$1" || die "❌ unknown option: $1"; files+=("$1") ;;
      *) files+=("$1") ;;
    esac
    shift
  done
  [ -n "$RUN_DIR" ] || die "❌ $CMD needs --run-dir"
  [ "${#files[@]}" -gt 0 ] || [ "$CMD" = verify ] || die "❌ $CMD needs at least one file"
  RELS=()
  for f in ${files[@]+"${files[@]}"}; do
    rel=$f
    if ! in_run "$f"; then
      a=$(abs_path "$f")
      case "$a" in "$ROOT"/*) rel=${a#"$ROOT"/} ;; *) die "❌ $f is outside the root of this run: $ROOT" ;; esac
      in_run "$rel" || die "❌ no snapshot for $rel in $RUN_DIR"
    fi
    case "$seen" in *"$NL$rel$NL"*) continue ;; esac
    seen="$seen$rel$NL"; RELS+=("$rel")
  done
}

require_draft() {
  stored "$1"
  if [ -L "$RUN_DIR/draft/$ST" ] || [ ! -f "$RUN_DIR/draft/$ST" ]; then
    die "❌ no regular draft for $1: $RUN_DIR/draft/$ST"
  fi
}

cmd_verify() {
  local failed=0 rel out rc
  parse_run "$@"
  if [ "${#RELS[@]}" -eq 0 ]; then
    while IFS= read -r rel; do
      stored "$rel"
      if [ -e "$RUN_DIR/draft/$ST" ] || [ ! -f "$RUN_DIR/commit/$ST" ]; then RELS+=("$rel"); fi
    done <<< "$FILES"
    [ "${#RELS[@]}" -gt 0 ] || die "❌ nothing to verify: every file of $RUN_DIR is committed"
  fi
  for rel in "${RELS[@]}"; do require_draft "$rel"; done
  make_pool
  for rel in "${RELS[@]}"; do
    gate "$rel"
    stored "$rel"; out="$RUN_DIR/diff/$ST.diff"; rc=0
    mkdir -p "$(dirname "$out")"
    diff -aU1 "$RUN_DIR/orig/$ST" "$RUN_DIR/draft/$ST" > "$out" || rc=$?
    [ "$rc" -le 1 ] || die "❌ diff failed for $rel (rc $rc)"
    print_size "$rel"
    printf 'DRAFT: %s\nDIFF: %s (%s bytes)\n' "$RUN_DIR/draft/$ST" "$out" "$(bytes "$out")"
    print_findings
    cat "$GATE_DIR/moved" "$GATE_DIR/warn"
    [ -z "$TOKEN" ] || printf 'ACCEPT: %s=%s\n' "$rel" "$TOKEN"
    if [ "$FOUND" -eq 0 ]; then printf 'GATE: PASS\n'; else printf 'GATE: FAIL\n'; failed=$((failed + 1)); fi
  done
  printf 'FILES_FAILED: %s\n' "$failed"
  [ "$failed" -eq 0 ] || exit 1
}

# Bytes of SRC replace the existing DST in one rename; DST keeps its mode.
atomic_replace() {
  HALF="$(dirname "$2")/.$(basename "$2").text-guard.$$"
  cp -p "$2" "$HALF"
  cat "$1" > "$HALF"
  mv -f "$HALF" "$2"
  HALF=""
}

# Does the target already hold what this run wrote? So after a commit that was killed before it removed the draft.
is_committed() {
  stored "$1"
  [ -f "$RUN_DIR/commit/$ST" ] && cmp -s "$ROOT/$1" "$RUN_DIR/commit/$ST" \
    && { [ ! -e "$RUN_DIR/draft/$ST" ] || cmp -s "$RUN_DIR/draft/$ST" "$RUN_DIR/commit/$ST"; }
}

cmd_commit() {
  local refused=0 rel t a given why ob db
  local -a todo=() all=()
  parse_run "$@"
  while IFS= read -r a; do
    given=""; for rel in "${RELS[@]}"; do [ "$rel" != "${a%=*}" ] || given=1; done
    [ -z "$a" ] || [ -n "$given" ] || die "❌ --accept names no file of this commit: '$a'"
  done <<< "$ACCEPTS"
  for rel in "${RELS[@]}"; do
    t="$ROOT/$rel"
    if [ -L "$t" ] || [ ! -f "$t" ]; then die "❌ target is not a regular file: $rel"; fi
    if is_committed "$rel"; then continue; fi
    require_draft "$rel"
    require_writable "$t"
    todo+=("$rel")
  done
  # The pool takes drafts only for the files that are still to be written.
  all=("${RELS[@]}"); RELS=(${todo[@]+"${todo[@]}"})
  if [ "${#todo[@]}" -gt 0 ]; then make_pool; fi
  for rel in ${todo[@]+"${todo[@]}"}; do
    given=""; why=""
    while IFS= read -r a; do [ "${a%=*}" != "$rel" ] || given="${a##*=}"; done <<< "$ACCEPTS"
    gate "$rel"
    print_size "$rel"
    if [ "$FOUND" -eq 0 ]; then printf 'GATE: PASS\n'
    elif [ -n "$given" ] && [ "$given" = "$TOKEN" ]; then printf 'ACCEPTED: %s findings\nGATE: PASS\n' "$FOUND"
    else
      print_findings; printf 'GATE: FAIL\n'
      why="gate failed"; [ -z "$given" ] || why="accept token does not match: verify again"
    fi
    stored "$rel"
    [ -n "$why" ] || cmp -s "$ROOT/$rel" "$RUN_DIR/orig/$ST" || why="target changed since snapshot"
    ob=$(bytes "$RUN_DIR/orig/$ST"); db=$(bytes "$RUN_DIR/draft/$ST")
    if [ -n "$why" ]; then printf 'COMMIT_REFUSED: %s (%s)\n' "$rel" "$why"
    elif cmp -s "$RUN_DIR/orig/$ST" "$RUN_DIR/draft/$ST"; then printf 'NO_GAIN: %s (draft unchanged)\n' "$rel"
    # Up to +2%: spelled-out shorthand is longer in bytes and still cheaper in tokens.
    elif [ $((db * 100)) -gt $((ob * 102)) ]; then printf 'NO_GAIN: %s (%s -> %s bytes, over +2%%)\n' "$rel" "$ob" "$db"
    else continue; fi
    refused=$((refused + 1))
  done
  if [ "$refused" -gt 0 ]; then
    printf 'FILES_REFUSED: %s\nFILES_COMMITTED: 0 (nothing written)\n' "$refused"
    exit 1
  fi
  for rel in "${all[@]}"; do
    if ! is_committed "$rel"; then
      # Re-check right before the write: the gate above took time.
      cmp -s "$ROOT/$rel" "$RUN_DIR/orig/$ST" \
        || die "❌ $rel changed during commit; files before it are committed, it and later ones are not"
      # commit/<ST> = the bytes written: restore needs them, scan reads them.
      mkdir -p "$(dirname "$RUN_DIR/commit/$ST")"
      cp "$RUN_DIR/draft/$ST" "$RUN_DIR/commit/$ST"
      atomic_replace "$RUN_DIR/draft/$ST" "$ROOT/$rel"
    fi
    rm -f "$RUN_DIR/draft/$ST"
    printf 'COMMITTED: %s\n' "$rel"
  done
  printf 'FILES_COMMITTED: %s\n' "${#all[@]}"
}

cmd_restore() {
  local rel t
  parse_run "$@"
  for rel in "${RELS[@]}"; do
    t="$ROOT/$rel"; stored "$rel"
    # Only over bytes this run committed, or the untouched original.
    if [ -L "$t" ] || { ! cmp -s "$t" "$RUN_DIR/orig/$ST" && ! cmp -s "$t" "$RUN_DIR/commit/$ST"; }; then
      printf 'RESTORE_REFUSED: %s (target differs from the commit record)\n' "$rel" >&2
      exit 1
    fi
  done
  for rel in "${RELS[@]}"; do
    stored "$rel"
    atomic_replace "$RUN_DIR/orig/$ST" "$ROOT/$rel"
    printf 'RESTORED: %s\n' "$rel"
  done
}

[ "$#" -gt 0 ] || { usage; exit 2; }
CMD="$1"; shift
ROOT=""; RUN_DIR=""; FILES=""; ST=""; ACCEPTS=""; GATE_DIR=""; FOUND=0; TOKEN=""; ABS=(); RELS=()
case "$CMD" in
  scan)     cmd_scan "$@" ;;
  snapshot) cmd_snapshot "$@" ;;
  verify)   cmd_verify "$@" ;;
  commit)   cmd_commit "$@" ;;
  restore)  cmd_restore "$@" ;;
  -h|--help|help) usage ;;
  *) die "❌ unknown command: $CMD" ;;
esac
