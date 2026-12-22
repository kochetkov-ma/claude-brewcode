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

Writers edit <RUN_DIR>/draft/<rel>, which starts as a copy of the target; only commit replaces a
target. ROOT = Git toplevel of the first target if it holds all targets, else their deepest common
folder; the run stores it, cwd and environment do not matter. The run folder ignores itself in Git.

  scan     <file>...                       read-only: is a run worth it?
  snapshot [--allow-dirty] <file>...       fill orig/, draft/ and pins/, print RUN_DIR
  verify   --run-dir D [<file>...]         gate the drafts (default: all not committed yet), write
                                           D/diff/<rel>.diff; targets are never touched
  commit   --run-dir D [--accept '<rel>=<hex>']... <file>...
                                           all or nothing: target unchanged since snapshot, no finding
                                           or all accepted, draft smaller than the original
  restore  --run-dir D <file>...           put orig back while the target still is what commit wrote
After --run-dir <file> is a <rel> as printed on a FILE: line, or any path to the target.

scan:   FILE: <rel> <n> bytes [| run <id>, <p>% new since [| SEEN]]     SEEN = under 20% is new
          SECTION L<a>-<b> <n> bytes | <heading>                        the 5 largest
        REPEAT <n> words <rel>:<line> = <rel>:<line> | <text>           the 20 longest, 12 words or more
        TOTAL: <n> files <n> bytes [| SMALL]                            without SEEN files; under 4000 bytes
verify: FILE, SIZE, DIFF, MISSING (number of findings), "  - class:value" each, MOVED, WARN, ACCEPT,
        GATE: PASS|FAIL per file, then FILES_FAILED
  num num+ path neg kw negcount inl url code   acceptable after review; code = a fence that is gone
  code+ blk fm pin   never acceptable: no ACCEPT line, repair the draft; code+ = a fence the original lacks
  MOVED: <n> tokens -> <rel2>   inl, path and url tokens that another file of the run holds; no findings
  ACCEPT: <rel>=<hex>           for commit --accept; void when the draft or its findings change
commit: COMMIT_REFUSED or NO_GAIN per refused file, or COMMITTED per file, then FILES_COMMITTED

Exit: 0 ok | 1 gate failed, or commit/restore refused (nothing written) | 2 usage/state error
| 3 precondition (dirty, untracked or ignored target, or no git) - nothing was written.
USAGE
}

die() { printf '%s\n' "$*" >&2; exit 2; }
NL='
'

TMP=""
cleanup() { [ -z "$TMP" ] || rm -rf "$TMP"; }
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
  [ -n "$ROOT" ] || die "❌ the targets share no folder below / - run them separately"
  for a in "${ABS[@]}"; do RELS+=("${a#"$ROOT"/}"); done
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

negcount() {
  words "$1" | grep -cxE "not|never|no|none|cannot|can't|don't|doesn't|won't|mustn't|shouldn't|without|nor" || true
}

URL_RE="https?://[^][:space:]<>()\`'\"]+"

# Set classes; dedup collapses repeats, never removes the last occurrence. PROSE = fences blanked.
crit_tokens() {
  local f="$1" prose="$2"
  {
    # An ISO date is one token: a removed stale date is one finding, num:YYYY-MM-DD.
    num_text "$f" | grep -aoE '[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]+(\.[0-9]+)*' | sed 's/^/num:/' || true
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

# Shared by regions and scan: a fence closes only on its own character, at least as long as it opened.
# shellcheck disable=SC2016  # awk code
AWK_FENCE='
function fence_open(s,   t) {
  t = s; sub(/^ +/, "", t)
  if (length(s) - length(t) > 3) return ""
  if (t ~ /^```/) { match(t, /^`+/); return substr(t, 1, RLENGTH) }
  if (t ~ /^~~~/) { match(t, /^~+/); return substr(t, 1, RLENGTH) }
  return ""
}
function fence_close(s, f,   t, c) {
  t = s; sub(/^ +/, "", t)
  if (length(s) - length(t) > 3 || substr(t, 1, length(f)) != f) return 0
  t = substr(t, length(f) + 1); c = substr(f, 1, 1)
  while (substr(t, 1, 1) == c) t = substr(t, 2)
  return t ~ /^[ \t\r]*$/
}'

# Splits DIR/text into DIR/prose (fences blanked) and DIR/r<n> region bodies listed in DIR/regions
# as "class r<n> line"; prints the heading count.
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
}
END {
  if (inf) done_r("code", cf, cfl)
  if (nc != "") done_r("blk", nc, ncl)
  if (bg != "") done_r("blk", bg, bgl)
  print h + 0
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
    src="$ROOT/$rel"
    case "$call" in *"$NL$rel$NL"*) src="$RUN_DIR/draft/$rel" ;; esac
    [ -f "$src" ] || continue
    n=$((n + 1))
    tr '\000' ' ' < "$src" > "$TMP/pool.$n"
    printf '%s\t%s\n' "$TMP/pool.$n" "$rel" >> "$TMP/pool"
  done < <(run_files)
}

# Gates the draft of REL: files findings, moved, warn in GATE_DIR; FOUND = number of findings;
# TOKEN = what --accept must carry, empty when nothing is found or a finding is never acceptable.
gate() {
  local rel="$1" o="$RUN_DIR/orig/$1" c="$RUN_DIR/draft/$1" w p r ho hc nb na
  local -a others=()
  w=$(mktemp -d "$TMP/g.XXXXXX"); GATE_DIR="$w"; FOUND=0; TOKEN=""
  : > "$w/findings"; : > "$w/moved"; : > "$w/warn"
  if cmp -s "$o" "$c"; then return 0; fi
  mkdir "$w/o" "$w/c"
  # NUL -> space, so no extractor sees a truncated line.
  tr '\000' ' ' < "$o" > "$w/o/text"; tr '\000' ' ' < "$c" > "$w/c/text"
  ho=$(regions "$w/o"); hc=$(regions "$w/c")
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
    # Each pinned line must survive somewhere in the draft (substring, as the pinning test reads it).
    while IFS= read -r p; do grep -qaF -e "$p" "$w/c/text" || printf 'pin:%s\n' "$p"; done < "$RUN_DIR/pins/$rel"
  } > "$w/findings"
  [ "$ho" = "$hc" ] || printf 'WARN: headings %s->%s\n' "$ho" "$hc" > "$w/warn"
  FOUND=$(wc -l < "$w/findings" | tr -d ' ')
  if [ "$FOUND" -gt 0 ] && ! grep -qaE '^(code\+|blk|fm|pin):' "$w/findings"; then
    TOKEN=$(cat "$c" "$w/findings" | sha | cut -c1-12)
  fi
}

# FILE: and SIZE: lines of REL.
print_size() {
  local a b pct sign=-
  a=$(bytes "$RUN_DIR/orig/$1"); b=$(bytes "$RUN_DIR/draft/$1")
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

# Target lines (trimmed, >= 24 chars) that tracked code files contain -> $TMP/pins.<n>, one git grep pass.
find_pins() {
  local i rc=0
  make_tmp
  for i in "${!ABS[@]}"; do
    tr -d '\000\r' < "${ABS[$i]}" | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//' | awk 'length($0) >= 24' \
      | sort -u > "$TMP/cand.$i"
  done
  sort -u "$TMP"/cand.* > "$TMP/cand-all"
  : > "$TMP/hits"
  if [ -s "$TMP/cand-all" ] && git -C "$ROOT" rev-parse --git-dir >/dev/null 2>&1; then
    local -a ex=()
    for i in "${RELS[@]}"; do ex+=(":(exclude,literal)$i"); done
    git -C "$ROOT" grep -IohF -f "$TMP/cand-all" -- \
      ':(top)*.mjs' ':(top)*.js' ':(top)*.ts' ':(top)*.sh' ':(top)*.py' "${ex[@]}" > "$TMP/hits.raw" || rc=$?
    [ "$rc" -le 1 ] || die "❌ git grep for pinned lines failed (rc $rc)"
    sort -u "$TMP/hits.raw" > "$TMP/hits"
  fi
  for i in "${!ABS[@]}"; do comm -12 "$TMP/cand.$i" "$TMP/hits" > "$TMP/pins.$i"; done
}

cmd_scan() {
  local rel o c n new pct last count=0 total=0
  local -a paths=()
  resolve_targets "$@"
  cd "$ROOT"
  for rel in "${RELS[@]}"; do
    paths+=("./$rel"); n=$(bytes "$rel"); pct=100; last=""
    printf 'FILE: %s %s bytes' "$rel" "$n"
    for o in "$RUN_BASE"/*/orig/"$rel"; do [ ! -f "$o" ] || last=$o; done
    if [ -n "$last" ]; then
      last=${last#"$RUN_BASE"/}; last=${last%%/*}
      # Old text = what that run found, plus what it committed.
      c="$RUN_BASE/$last/commit/$rel"; [ -f "$c" ] || c=/dev/null
      new=$(awk 'FILENAME != ARGV[3] { old[$0] = 1; next } !($0 in old) { n += length($0) + 1 } END { print n + 0 }' \
        "$RUN_BASE/$last/orig/$rel" "$c" "./$rel")
      pct=$((100 * new / (n + 1)))
      printf ' | run %s, %s%% new since' "$last" "$pct"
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
  [ "$allow_dirty" -eq 1 ] || require_clean
  base="$ROOT/$RUN_BASE"
  [ ! -L "$base" ] || die "❌ symbolic-link snapshot path: $base"
  find_pins
  mkdir -p "$base"
  [ -e "$base/.gitignore" ] || printf '*\n' > "$base/.gitignore"
  # mktemp suffix: two runs in one second never collide.
  RUN_DIR=$(mktemp -d "$base/$(date +%Y%m%d-%H%M%S)-XXXXXX")
  for i in "${!RELS[@]}"; do
    rel=${RELS[$i]}
    for base in orig draft pins; do mkdir -p "$(dirname "$RUN_DIR/$base/$rel")"; done
    # cat, not cp: the draft of a read-only target must be writable.
    cat "${ABS[$i]}" > "$RUN_DIR/orig/$rel"
    cat "$RUN_DIR/orig/$rel" > "$RUN_DIR/draft/$rel"
    cat "$TMP/pins.$i" > "$RUN_DIR/pins/$rel"
  done
  # Written last: without it every other command refuses the run.
  printf '%s\n' "$ROOT" > "$RUN_DIR/root"

  printf 'ROOT: %s\n' "$ROOT"
  printf 'SNAPSHOT: %s files\n' "${#RELS[@]}"
  printf '  %s\n' "${RELS[@]}"
  printf 'PINS: %s lines\n' "$(cat "$TMP"/pins.* | wc -l | tr -d ' ')"
  printf 'RUN_DIR: %s\n' "$RUN_DIR"
}

# Every file of the run, one REL per line.
run_files() { (cd "$RUN_DIR/orig" && find . -type f | sed 's|^\./||' | sort); }

# Reads options and files of verify, commit and restore into RUN_DIR, ROOT, ACCEPTS and RELS.
parse_run() {
  local f a rel seen="$NL"
  local -a files=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --run-dir) RUN_DIR="${2:-}"; [ -n "$RUN_DIR" ] || die "❌ --run-dir needs a value"; shift ;;
      --accept)
        [ "$CMD" = commit ] || die "❌ unknown option: $1"
        a="${2:-}"; f="${a##*=}"
        case "$a" in ?*=*) ;; *) f="" ;; esac
        case "$f" in *[!0-9a-f]*) f="" ;; esac
        [ "${#f}" -eq 12 ] || die "❌ --accept needs '<rel>=<12 hex>' as verify printed it: '$a'"
        ACCEPTS="$ACCEPTS$a$NL"; shift ;;
      -*) die "❌ unknown option: $1" ;;
      *) files+=("$1") ;;
    esac
    shift
  done
  [ -n "$RUN_DIR" ] || die "❌ $CMD needs --run-dir"
  RUN_DIR=${RUN_DIR%/}
  [ -d "$RUN_DIR/orig" ] || die "❌ no snapshot dir: $RUN_DIR/orig"
  [ -s "$RUN_DIR/root" ] || die "❌ no root file in $RUN_DIR - run 'snapshot' again"
  IFS= read -r ROOT < "$RUN_DIR/root"
  [ -d "$ROOT" ] || die "❌ the root of this run is gone: $ROOT"
  [ "${#files[@]}" -gt 0 ] || [ "$CMD" = verify ] || die "❌ $CMD needs at least one file"
  RELS=()
  for f in ${files[@]+"${files[@]}"}; do
    rel=""
    case "/$f/" in *//*|*/./*|*/../*) ;; *) [ ! -f "$RUN_DIR/orig/$f" ] || rel=$f ;; esac
    if [ -z "$rel" ]; then
      a=$(abs_path "$f")
      case "$a" in "$ROOT"/*) rel=${a#"$ROOT"/} ;; *) die "❌ $f is outside the root of this run: $ROOT" ;; esac
    fi
    [ -f "$RUN_DIR/orig/$rel" ] || die "❌ no snapshot for $rel in $RUN_DIR"
    case "$seen" in *"$NL$rel$NL"*) continue ;; esac
    seen="$seen$rel$NL"; RELS+=("$rel")
  done
}

require_draft() {
  if [ -L "$RUN_DIR/draft/$1" ] || [ ! -f "$RUN_DIR/draft/$1" ]; then
    die "❌ no regular draft for $1: $RUN_DIR/draft/$1"
  fi
}

cmd_verify() {
  local failed=0 rel out rc
  parse_run "$@"
  if [ "${#RELS[@]}" -eq 0 ]; then
    while IFS= read -r rel; do
      if [ -e "$RUN_DIR/draft/$rel" ] || [ ! -f "$RUN_DIR/commit/$rel" ]; then RELS+=("$rel"); fi
    done < <(run_files)
    [ "${#RELS[@]}" -gt 0 ] || die "❌ nothing to verify: every file of $RUN_DIR is committed"
  fi
  for rel in "${RELS[@]}"; do require_draft "$rel"; done
  make_pool
  for rel in "${RELS[@]}"; do
    gate "$rel"
    out="$RUN_DIR/diff/$rel.diff"; rc=0
    mkdir -p "$(dirname "$out")"
    diff -aU1 "$RUN_DIR/orig/$rel" "$RUN_DIR/draft/$rel" > "$out" || rc=$?
    [ "$rc" -le 1 ] || die "❌ diff failed for $rel (rc $rc)"
    print_size "$rel"
    printf 'DIFF: %s (%s bytes)\n' "$out" "$(bytes "$out")"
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
  local tmp
  tmp="$(dirname "$2")/.$(basename "$2").text-guard.$$"
  cp -p "$2" "$tmp"
  cat "$1" > "$tmp"
  mv -f "$tmp" "$2"
}

cmd_commit() {
  local refused=0 rel t a given why ob db
  parse_run "$@"
  for rel in "${RELS[@]}"; do
    t="$ROOT/$rel"
    require_draft "$rel"
    if [ -L "$t" ] || [ ! -f "$t" ]; then die "❌ target is not a regular file: $rel"; fi
    if [ ! -w "$t" ] || [ ! -w "$(dirname "$t")" ]; then die "❌ target not writable: $rel"; fi
  done
  while IFS= read -r a; do
    given=""; for rel in "${RELS[@]}"; do [ "$rel" != "${a%=*}" ] || given=1; done
    [ -z "$a" ] || [ -n "$given" ] || die "❌ --accept names no file of this commit: '$a'"
  done <<< "$ACCEPTS"
  make_pool
  for rel in "${RELS[@]}"; do
    given=""; why=""
    while IFS= read -r a; do [ "${a%=*}" != "$rel" ] || given="${a##*=}"; done <<< "$ACCEPTS"
    gate "$rel"
    print_size "$rel"
    if [ "$FOUND" -eq 0 ] && [ -z "$given" ]; then printf 'GATE: PASS\n'
    elif [ -n "$given" ] && [ "$given" = "$TOKEN" ]; then printf 'ACCEPTED: %s findings\nGATE: PASS\n' "$FOUND"
    else
      print_findings; printf 'GATE: FAIL\n'
      why="gate failed"; [ -z "$given" ] || why="accept token does not match: verify again"
    fi
    [ -n "$why" ] || cmp -s "$ROOT/$rel" "$RUN_DIR/orig/$rel" || why="target changed since snapshot"
    ob=$(bytes "$RUN_DIR/orig/$rel"); db=$(bytes "$RUN_DIR/draft/$rel")
    if [ -n "$why" ]; then printf 'COMMIT_REFUSED: %s (%s)\n' "$rel" "$why"
    elif [ "$db" -ge "$ob" ]; then printf 'NO_GAIN: %s (draft %s bytes >= original %s)\n' "$rel" "$db" "$ob"
    else continue; fi
    refused=$((refused + 1))
  done
  if [ "$refused" -gt 0 ]; then
    printf 'FILES_REFUSED: %s\nFILES_COMMITTED: 0 (nothing written)\n' "$refused"
    exit 1
  fi
  for rel in "${RELS[@]}"; do
    # Re-check right before the write: the gate above took time.
    cmp -s "$ROOT/$rel" "$RUN_DIR/orig/$rel" \
      || die "❌ $rel changed during commit; files before it are committed, it and later ones are not"
    # commit/<rel> = the bytes written: restore needs them, scan reads them.
    mkdir -p "$(dirname "$RUN_DIR/commit/$rel")"
    cp "$RUN_DIR/draft/$rel" "$RUN_DIR/commit/$rel"
    atomic_replace "$RUN_DIR/draft/$rel" "$ROOT/$rel"
    rm -f "$RUN_DIR/draft/$rel"
    printf 'COMMITTED: %s\n' "$rel"
  done
  printf 'FILES_COMMITTED: %s\n' "${#RELS[@]}"
}

cmd_restore() {
  local rel t
  parse_run "$@"
  for rel in "${RELS[@]}"; do
    t="$ROOT/$rel"
    # Only over bytes this run committed, or the untouched original.
    if [ -L "$t" ] || { ! cmp -s "$t" "$RUN_DIR/orig/$rel" && ! cmp -s "$t" "$RUN_DIR/commit/$rel"; }; then
      printf 'RESTORE_REFUSED: %s (target differs from the commit record)\n' "$rel" >&2
      exit 1
    fi
  done
  for rel in "${RELS[@]}"; do
    atomic_replace "$RUN_DIR/orig/$rel" "$ROOT/$rel"
    printf 'RESTORED: %s\n' "$rel"
  done
}

[ "$#" -gt 0 ] || { usage; exit 2; }
CMD="$1"; shift
ROOT=""; RUN_DIR=""; ACCEPTS=""; GATE_DIR=""; FOUND=0; TOKEN=""; ABS=(); RELS=()
case "$CMD" in
  scan)     cmd_scan "$@" ;;
  snapshot) cmd_snapshot "$@" ;;
  verify)   cmd_verify "$@" ;;
  commit)   cmd_commit "$@" ;;
  restore)  cmd_restore "$@" ;;
  -h|--help|help) usage ;;
  *) die "❌ unknown command: $CMD" ;;
esac
