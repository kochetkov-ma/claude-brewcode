#!/usr/bin/env bash
# text-guard.sh - preservation guard for text optimization: snapshot -> draft -> verify -> commit.
set -euo pipefail
# comm(1) demands both inputs collate identically to the sort that produced them.
export LC_ALL=C

usage() {
  cat <<'USAGE'
text-guard.sh - preservation guard for text optimization: snapshot -> draft -> verify -> commit.

Writers never touch the target: they write <RUN_DIR>/draft/<rel>. Both sides of the gate
live on disk, so it survives context compaction; commit replaces targets only when all pass.

  snapshot [--allow-dirty] [--run-dir D] <file>...      copy originals to orig/, create draft/ and
                                                        pins/, print RUN_DIR
  verify   --run-dir D <file>...                        gate the pending draft (else the target);
                                                        never writes; --no-restore accepted, ignored
  commit   --run-dir D [--ack 'rel=class:value']... <file>...
                                                        all or nothing: target unchanged since
                                                        snapshot, gate passes, draft smaller, each
                                                        ack (rel = FILE: line) clears a finding of
                                                        its own file; then atomic replace (mode
                                                        kept), draft removed
  restore  --run-dir D <file>...                        put orig back, only if the target still
                                                        matches the commit record
  checkpoint --run-dir D <file>...                      re-record the current target as committed
                                                        (after an outside repair)
  status   --run-dir D                                  list what is snapshotted

Findings print as "  - class:value"; MISSING is their total.
  num num+ path neg kw negcount inl   ackable at commit (verifier label merged/equivalent only;
                                      num:YYYY-MM-DD also with stale-date)
  url code blk fm pin                 never ackable
A changed heading count prints "WARN: headings B->A" and never fails the gate.
Per file: FILE, SOURCE (draft|target), MISSING, findings, ACKED, WARN, GATE: PASS|FAIL. verify ends
with FILES_FAILED; commit adds COMMIT_REFUSED/NO_GAIN per file, then COMMITTED and FILES_COMMITTED.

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

# CLAUDE_PROJECT_DIR -> git toplevel -> cwd. Never silent: the chosen root is printed.
resolve_root() {
  if [ -n "${CLAUDE_PROJECT_DIR:-}" ]; then
    [ -d "$CLAUDE_PROJECT_DIR" ] || die "❌ invalid CLAUDE_PROJECT_DIR: $CLAUDE_PROJECT_DIR"
    (cd "$CLAUDE_PROJECT_DIR" && pwd -P)
    return 0
  fi
  local top
  if top=$(git rev-parse --show-toplevel 2>/dev/null) && [ -n "$top" ]; then
    (cd "$top" && pwd -P)
    return 0
  fi
  pwd -P
}

# Path of FILE relative to ROOT, with any leading ./ and ../ refused.
rel_path() {
  local root="$1" file="$2" abs
  [ ! -L "$file" ] || die "❌ symbolic-link target: $file - name the intended real file explicitly"
  abs=$(cd "$(dirname "$file")" 2>/dev/null && printf '%s/%s' "$(pwd -P)" "$(basename "$file")") \
    || die "❌ cannot resolve $file"
  case "$abs" in
    "$root"/*) printf '%s\n' "${abs#"$root"/}" ;;
    *) die "❌ $file is outside the project root $root" ;;
  esac
}

file_hash() { shasum -a 256 "$1" | cut -d' ' -f1; }

# Lowercased words, one per line; NUL -> space so no extractor sees a truncated line.
words() { tr '\000' ' ' < "$1" | tr '[:upper:]' '[:lower:]' | tr -cs "a-z0-9_'" '\n' | sed "s/^'*//; s/'*\$//"; }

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
    # An ISO date is one token, so a removed stale date acks as one num:YYYY-MM-DD.
    num_text "$f" | grep -aoE '[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]+(\.[0-9]+)*' | sed 's/^/num:/' || true
    grep -aoE '[A-Za-z0-9_@.-]*/[A-Za-z0-9_@./-]+' "$f" | sed -E 's/[.,;:]+$//; s/^/path:/' || true
    grep -aoE '!=[A-Za-z0-9_./-]*' "$f" | sed -E 's/[.,;:]+$//; s/^/neg:/' || true
    words "$f" | awk '{ if (p == "must" && $0 == "not") print "must not"; if (p == "do" && $0 == "not") print "do not"; if ($0 ~ /^(never|always|required|mandatory)$/) print; p = $0 }' | sed 's/^/kw:/'
    grep -aoE "$URL_RE" "$f" | sed -E 's/[.,;:]+$//; s/^/url:/' || true
    # shellcheck disable=SC2016  # literal backticks, nothing to expand
    grep -aoE '`[^`]+`' "$prose" | sed -E 's/^`//; s/`$//; s/^/inl:/' || true
  } | sort -u
}

# Splits FILE into OUT/prose (fences blanked) and OUT/r<n> region bodies listed in OUT/regions
# as "class path line"; prints the heading count.
scan() {
  tr '\000' ' ' < "$1" | awk -v dir="$2" '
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
}
function open_r(   p) { n++; p = dir "/r" n; printf "" > p; return p }
BEGIN { reg = dir "/regions"; prose = dir "/prose"; printf "" > reg; printf "" > prose; nc = ""; bg = "" }
{
  line = $0
  if (NR == 1 && line ~ /^---\r?$/) { fm = open_r(); infm = 1 }
  if (infm) { print line > fm; if (NR > 1 && line ~ /^---\r?$/) { close(fm); print "fm", fm, 1 > reg; infm = 0 } }
  if (nc != "") print line > nc
  if (bg != "") print line > bg
  if (!inf) {
    if (nc == "" && index(line, "<!-- nocompress -->")) { nc = open_r(); ncl = NR; print line > nc }
    if (nc != "" && index(line, "<!-- /nocompress -->")) { close(nc); print "blk", nc, ncl > reg; nc = "" }
    if (bg == "" && match(line, /<!-- BEGIN [^ ]+ -->/)) { name = substr(line, RSTART + 11, RLENGTH - 15); bg = open_r(); bgl = NR; print line > bg }
    if (bg != "" && index(line, "<!-- END " name " -->")) { close(bg); print "blk", bg, bgl > reg; bg = "" }
  }
  if (inf) {
    if (fence_close(line, fs)) { close(cf); print "code", cf, cfl > reg; inf = 0 } else print line > cf
    print "" > prose; next
  }
  fs = fence_open(line)
  if (fs != "") { inf = 1; cf = open_r(); cfl = NR; print "" > prose; next }
  print line > prose
  if (line ~ /^#+[ \t]/) h++
}
END {
  if (inf) print "code", cf, cfl > reg
  if (nc != "") print "blk", nc, ncl > reg
  if (bg != "") print "blk", bg, bgl > reg
  print h + 0
}'
}

# "class:sha12 line" per region of a scan directory.
region_hashes() {
  local cls p ln
  while read -r cls p ln; do
    printf '%s:%s %s\n' "$cls" "$(file_hash "$p" | cut -c1-12)" "$ln"
  done < "$1/regions"
}

# Each pinned line must survive somewhere in CAND (substring, as the pinning test reads it).
pin_check() {
  local cand="$1" pins="$2" p
  [ -f "$pins" ] || return 0
  while IFS= read -r p; do grep -qaF -e "$p" "$cand" || printf 'pin:%s\n' "$p"; done < "$pins"
}

# Gate ORIG vs CAND; findings -> $GATE_DIR/findings, warnings -> $GATE_DIR/warn.
GATE_DIR=""
gate() {
  local o="$1" c="$2" pins="$3" w ho hc nb na
  make_tmp
  w=$(mktemp -d "$TMP/g.XXXXXX"); GATE_DIR="$w"
  mkdir "$w/o" "$w/c"
  ho=$(scan "$o" "$w/o"); hc=$(scan "$c" "$w/c")
  crit_tokens "$o" "$w/o/prose" > "$w/o/tok"
  crit_tokens "$c" "$w/c/prose" > "$w/c/tok"
  region_hashes "$w/o" > "$w/o/hash"
  region_hashes "$w/c" > "$w/c/hash"
  nb=$(negcount "$o"); na=$(negcount "$c")
  {
    comm -23 "$w/o/tok" "$w/c/tok"
    comm -13 <(grep '^num:' "$w/o/tok" || true) <(grep '^num:' "$w/c/tok" || true) | sed 's/^num:/num+:/'
    [ "$na" -ge "$nb" ] || printf 'negcount:%s->%s\n' "$nb" "$na"
    awk 'FILENAME == ARGV[1] { have[$1]++; next } { if (have[$1] > 0) have[$1]--; else print $1 "@L" $2 }' "$w/c/hash" "$w/o/hash"
    pin_check "$c" "$pins"
  } > "$w/findings"
  : > "$w/warn"
  [ "$ho" = "$hc" ] || printf 'WARN: headings %s->%s\n' "$ho" "$hc" > "$w/warn"
}

# Prints one gate report for REL; acks (newline list) clear ackable findings. Returns 1 on FAIL.
report() {
  local rel="$1" source="$2" acks="$3" fnd n
  fnd="$GATE_DIR/findings"
  : > "$GATE_DIR/left"; : > "$GATE_DIR/acked"
  while IFS= read -r n; do
    case "$NL$acks$NL" in
      *"$NL$n$NL"*) printf '%s\n' "$n" >> "$GATE_DIR/acked" ;;
      *) printf '%s\n' "$n" >> "$GATE_DIR/left" ;;
    esac
  done < "$fnd"
  n=$(wc -l < "$GATE_DIR/left" | tr -d ' ')
  printf 'FILE: %s\nSOURCE: %s\nMISSING: %s\n' "$rel" "$source" "$n"
  sed 's/^/  - /' "$GATE_DIR/left"
  sed 's/^/ACKED: /' "$GATE_DIR/acked"
  cat "$GATE_DIR/warn"
  if [ "$n" -eq 0 ]; then printf 'GATE: PASS\n'; return 0; fi
  printf 'GATE: FAIL\n'
  return 1
}

# Default run dir sits outside `.claude/`: CC denies Write/Edit there as sensitive (acceptEdits).
# It holds verbatim copies of possibly private files, so it is ignored before the first copy.
RUN_BASE=.text-optimize
ensure_gitignore() {
  local root="$1" gi
  gi="$root/.gitignore"
  git -C "$root" rev-parse --git-dir >/dev/null 2>&1 || return 0
  [ ! -L "$gi" ] || die "❌ refusing to update symbolic-link ignore file: $gi"
  [ -f "$gi" ] || : > "$gi"
  grep -qxF "$RUN_BASE/" "$gi" && return 0
  # A file without a final newline would glue the entry onto its last line.
  [ ! -s "$gi" ] || [ -z "$(tail -c 1 "$gi")" ] || printf '\n' >> "$gi"
  printf '%s/\n' "$RUN_BASE" >> "$gi"
}

# A clean tree is the only recovery path for a run that aborts before verify.
require_clean_tree() {
  local root="$1"; shift
  git -C "$root" rev-parse --git-dir >/dev/null 2>&1 || {
    printf '❌ %s is not a git repository - no recoverable pre-state.\n' "$root" >&2
    printf '   Commit the targets under git, or re-run with --allow-dirty to accept the risk.\n' >&2
    exit 3
  }
  local r loose=""
  for r in "$@"; do
    git -C "$root" ls-files --error-unmatch -- ":(literal)$r" >/dev/null 2>&1 || loose="$loose  $r$NL"
  done
  if [ -n "$loose" ]; then
    printf '❌ untracked or ignored optimize targets - git holds no pre-state:\n%s' "$loose" >&2
    printf '   Commit them, or re-run with --allow-dirty to accept the risk.\n' >&2
    exit 3
  fi
  local dirty
  dirty=$(git -C "$root" status --porcelain -- "$@" 2>/dev/null || true)
  [ -z "$dirty" ] && return 0
  printf '❌ uncommitted changes in the optimize targets - refusing to optimize:\n' >&2
  printf '%s\n' "$dirty" >&2
  printf '   Commit or stash them, or re-run with --allow-dirty.\n' >&2
  exit 3
}

# Target lines (trimmed, >= 24 chars) that tracked code files contain -> $TMP/pins.<n>, one git grep pass.
find_pins() {
  local root="$1" n=0 i rc
  shift
  make_tmp
  for i in "$@"; do
    tr -d '\000\r' < "$root/$i" | sed -E 's/^[[:space:]]+//; s/[[:space:]]+$//' | awk 'length($0) >= 24' \
      | sort -u > "$TMP/cand.$n"
    n=$((n + 1))
  done
  sort -u "$TMP"/cand.* > "$TMP/cand-all"
  : > "$TMP/hits"
  if [ -s "$TMP/cand-all" ] && git -C "$root" rev-parse --git-dir >/dev/null 2>&1; then
    local -a ex=()
    for i in "$@"; do ex+=(":(exclude,literal)$i"); done
    rc=0
    git -C "$root" grep -IohF -f "$TMP/cand-all" -- '*.mjs' '*.js' '*.ts' '*.sh' '*.py' "${ex[@]}" \
      > "$TMP/hits.raw" || rc=$?
    [ "$rc" -le 1 ] || die "❌ git grep for pinned lines failed (rc $rc)"
    sort -u "$TMP/hits.raw" > "$TMP/hits"
  fi
  for i in $(seq 0 $((n - 1))); do comm -12 "$TMP/cand.$i" "$TMP/hits" > "$TMP/pins.$i"; done
}

cmd_snapshot() {
  local allow_dirty=0 run_dir="" root
  local -a files=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --allow-dirty) allow_dirty=1; shift ;;
      --run-dir) run_dir="${2:-}"; [ -n "$run_dir" ] || die "❌ --run-dir needs a value"; shift 2 ;;
      -*) die "❌ unknown option: $1" ;;
      *) files+=("$1"); shift ;;
    esac
  done
  [ "${#files[@]}" -gt 0 ] || die "❌ snapshot needs at least one file"
  root=$(resolve_root)

  local -a rels=()
  local f
  for f in "${files[@]}"; do
    [ -f "$f" ] || die "❌ not a file: $f"
    rels+=("$(rel_path "$root" "$f")")
  done

  [ "$allow_dirty" -eq 1 ] || require_clean_tree "$root" "${rels[@]}"

  # Default run dir gets a mktemp suffix: two runs in one second never collide.
  local base="" parent="$run_dir"
  [ -n "$run_dir" ] || { base="$root/$RUN_BASE"; parent="$base"; }
  while [ "$parent" != / ] && [ "$parent" != . ]; do
    [ ! -L "$parent" ] || die "❌ symbolic-link snapshot path: $parent"
    parent=$(dirname "$parent")
  done
  [ -n "$base" ] || [ ! -e "$run_dir" ] || die "❌ snapshot directory already exists: $run_dir"
  find_pins "$root" "${rels[@]}"
  ensure_gitignore "$root"
  [ -z "$base" ] || run_dir=$(umask 077; mkdir -p "$base" && mktemp -d "$base/$(date +%Y%m%d-%H%M%S)-XXXXXX")

  # 077 for the whole subtree: the copies are verbatim originals, private files included.
  local pinned
  ( umask 077
    mkdir -p "$run_dir/orig" "$run_dir/draft" "$run_dir/pins"
    local i d
    for i in "${!rels[@]}"; do
      d=$(dirname "${rels[$i]}")
      mkdir -p "$run_dir/orig/$d" "$run_dir/draft/$d" "$run_dir/pins/$d"
      cp "${files[$i]}" "$run_dir/orig/${rels[$i]}"
      cp "$TMP/pins.$i" "$run_dir/pins/${rels[$i]}"
    done )
  pinned=$(cat "$TMP"/pins.* | wc -l | tr -d ' ')

  printf 'ROOT: %s\n' "$root"
  printf 'SNAPSHOT: %s files\n' "${#rels[@]}"
  for f in "${rels[@]}"; do printf '  %s\n' "$f"; done
  printf 'PINS: %s lines\n' "$pinned"
  printf 'RUN_DIR: %s\n' "$run_dir"
}

# Bytes of SRC replace DST in one rename; an existing DST keeps its mode.
atomic_replace() {
  local src="$1" dst="$2" tmp
  if [ -e "$dst" ]; then
    tmp="$(dirname "$dst")/.$(basename "$dst").text-guard.$$"
    cp -p "$dst" "$tmp"
    cat "$src" > "$tmp"
    mv -f "$tmp" "$dst"
  else
    cp "$src" "$dst"
  fi
}

record_commit() {
  local run_dir="$1" rel="$2" root="$3"
  ( umask 077
    mkdir -p "$run_dir/commit/$(dirname "$rel")"
    if [ -f "$root/$rel" ]; then file_hash "$root/$rel" > "$run_dir/commit/$rel.sha256"
    else printf 'MISSING\n' > "$run_dir/commit/$rel.sha256"; fi )
}

# Restore is allowed only over bytes this run committed (or the untouched original).
can_restore() {
  local run_dir="$1" rel="$2" root="$3" current rec
  [ ! -L "$root/$rel" ] || return 1
  current=MISSING
  [ ! -f "$root/$rel" ] || current=$(file_hash "$root/$rel")
  [ "$current" != "$(file_hash "$run_dir/orig/$rel")" ] || return 0
  rec="$run_dir/commit/$rel.sha256"
  [ -f "$rec" ] && [ ! -L "$rec" ] || return 1
  [ "$current" = "$(cat "$rec")" ]
}

parse_run_files() {
  RUN_DIR=""; FILES=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --run-dir) RUN_DIR="${2:-}"; [ -n "$RUN_DIR" ] || die "❌ --run-dir needs a value"; shift 2 ;;
      --no-restore) [ "$CMD" = verify ] || die "❌ unknown option: $1"; shift ;;
      --ack)
        [ "$CMD" = commit ] || die "❌ unknown option: $1"
        local a="${2:-}"
        case "$a" in ?*=*) ;; *) die "❌ ack needs 'rel=class:value' (rel as in FILE:): '$a'" ;; esac
        case "${a#*=}" in
          num:?*|num+:?*|path:?*|kw:?*|negcount:?*|inl:?*|neg:?*) ACKS="${ACKS}${ACKS:+$NL}$a" ;;
          *) die "❌ not ackable: '$a' (url, code, blk, fm and pin findings never are)" ;;
        esac
        shift 2 ;;
      -*) die "❌ unknown option: $1" ;;
      *) FILES+=("$1"); shift ;;
    esac
  done
  [ -n "$RUN_DIR" ] || die "❌ $CMD needs --run-dir"
  [ "${#FILES[@]}" -gt 0 ] || die "❌ $CMD needs at least one file"
  [ -d "$RUN_DIR/orig" ] || die "❌ no snapshot dir: $RUN_DIR/orig"
}

# Ack values of REL (rel=class:value split at the first =), one per line.
acks_for() {
  local a
  while IFS= read -r a; do
    [ -z "$a" ] || [ "${a%%=*}" != "$1" ] || printf '%s\n' "${a#*=}"
  done <<< "$ACKS"
}

cmd_checkpoint() {
  local root f rel
  local -a rels=()
  parse_run_files "$@"
  root=$(resolve_root)
  for f in "${FILES[@]}"; do
    rel=$(rel_path "$root" "$f")
    [ -f "$RUN_DIR/orig/$rel" ] || die "❌ no snapshot for $rel"
    [ ! -e "$f" ] || [ -f "$f" ] || die "❌ not a regular file: $f"
    rels+=("$rel")
  done
  for rel in "${rels[@]}"; do
    record_commit "$RUN_DIR" "$rel" "$root"
    printf 'CHECKPOINT: %s\n' "$rel"
  done
}

# Candidate of REL: the pending draft, else the target. Dies on a non-regular draft.
candidate() {
  local rel="$1" root="$2" d="$RUN_DIR/draft/$1"
  if [ -L "$d" ] || { [ -e "$d" ] && [ ! -f "$d" ]; }; then die "❌ not a regular draft: $d"; fi
  if [ -f "$d" ]; then printf 'draft\n'; else
    [ -f "$root/$rel" ] && [ ! -L "$root/$rel" ] || die "❌ target vanished: $rel"
    printf 'target\n'
  fi
}

cmd_verify() {
  local root failed=0 f rel src path
  parse_run_files "$@"
  root=$(resolve_root)
  for f in "${FILES[@]}"; do
    rel=$(rel_path "$root" "$f")
    [ -f "$RUN_DIR/orig/$rel" ] || die "❌ no snapshot for $rel in $RUN_DIR - run 'snapshot' first"
    candidate "$rel" "$root" >/dev/null
  done
  for f in "${FILES[@]}"; do
    rel=$(rel_path "$root" "$f")
    src=$(candidate "$rel" "$root")
    path="$root/$rel"; [ "$src" = target ] || path="$RUN_DIR/draft/$rel"
    gate "$RUN_DIR/orig/$rel" "$path" "$RUN_DIR/pins/$rel"
    report "$rel" "$src" "" || failed=$((failed + 1))
  done
  printf 'FILES_FAILED: %s\n' "$failed"
  [ "$failed" -eq 0 ] || exit 1
}

cmd_commit() {
  local root refused=0 f rel draft ob db a fa miss
  local -a rels=()
  parse_run_files "$@"
  root=$(resolve_root)
  for f in "${FILES[@]}"; do
    rel=$(rel_path "$root" "$f")
    draft="$RUN_DIR/draft/$rel"
    [ -f "$RUN_DIR/orig/$rel" ] || die "❌ no snapshot for $rel in $RUN_DIR"
    [ -f "$draft" ] && [ ! -L "$draft" ] || die "❌ no regular draft for $rel: $draft"
    [ -f "$root/$rel" ] && [ ! -L "$root/$rel" ] || die "❌ target is not a regular file: $rel"
    [ -w "$root/$rel" ] && [ -w "$(dirname "$root/$rel")" ] || die "❌ target not writable: $rel"
    rels+=("$rel")
  done
  while IFS= read -r a; do
    [ -n "$a" ] || continue
    f=""; for rel in "${rels[@]}"; do [ "$rel" != "${a%%=*}" ] || f=1; done
    [ -n "$f" ] || die "❌ ack names no file of this commit: '$a'"
  done <<< "$ACKS"
  for rel in "${rels[@]}"; do
    draft="$RUN_DIR/draft/$rel"
    fa=$(acks_for "$rel")
    gate "$RUN_DIR/orig/$rel" "$draft" "$RUN_DIR/pins/$rel"
    if ! report "$rel" draft "$fa"; then
      printf 'COMMIT_REFUSED: %s (gate failed)\n' "$rel"; refused=$((refused + 1)); continue
    fi
    miss=$(printf '%s\n' "$fa" | grep -vxF -f "$GATE_DIR/acked" -e '' || true)
    if [ -n "$miss" ]; then
      printf 'COMMIT_REFUSED: %s (ack matches no finding: %s)\n' "$rel" "$(printf '%s\n' "$miss" | paste -sd' ' -)"
      refused=$((refused + 1)); continue
    fi
    if [ "$(file_hash "$root/$rel")" != "$(file_hash "$RUN_DIR/orig/$rel")" ]; then
      printf 'COMMIT_REFUSED: %s (target changed since snapshot)\n' "$rel"; refused=$((refused + 1)); continue
    fi
    ob=$(wc -c < "$RUN_DIR/orig/$rel" | tr -d ' '); db=$(wc -c < "$draft" | tr -d ' ')
    if [ "$db" -ge "$ob" ]; then
      printf 'NO_GAIN: %s (draft %s bytes >= original %s)\n' "$rel" "$db" "$ob"; refused=$((refused + 1))
    fi
  done
  if [ "$refused" -gt 0 ]; then
    printf 'FILES_REFUSED: %s\nFILES_COMMITTED: 0 (nothing written)\n' "$refused"
    exit 1
  fi
  for rel in "${rels[@]}"; do
    # Re-check right before the write: the gate above took time.
    [ "$(file_hash "$root/$rel")" = "$(file_hash "$RUN_DIR/orig/$rel")" ] \
      || die "❌ $rel changed during commit; files before it are committed, it and later ones are not"
    atomic_replace "$RUN_DIR/draft/$rel" "$root/$rel"
    rm -f "$RUN_DIR/draft/$rel"
    record_commit "$RUN_DIR" "$rel" "$root"
    printf 'COMMITTED: %s\n' "$rel"
  done
  printf 'FILES_COMMITTED: %s\n' "${#rels[@]}"
}

cmd_restore() {
  local root f rel
  parse_run_files "$@"
  root=$(resolve_root)
  for f in "${FILES[@]}"; do
    rel=$(rel_path "$root" "$f")
    [ -f "$RUN_DIR/orig/$rel" ] || die "❌ no snapshot for $rel"
    can_restore "$RUN_DIR" "$rel" "$root" || {
      printf 'RESTORE_REFUSED: %s (target differs from the commit record)\n' "$rel" >&2
      exit 1
    }
  done
  for f in "${FILES[@]}"; do
    rel=$(rel_path "$root" "$f")
    atomic_replace "$RUN_DIR/orig/$rel" "$root/$rel"
    printf 'RESTORED: %s\n' "$rel"
  done
}

cmd_status() {
  local run_dir=""
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --run-dir) run_dir="${2:-}"; [ -n "$run_dir" ] || die "❌ --run-dir needs a value"; shift 2 ;;
      *) die "❌ unknown argument: $1" ;;
    esac
  done
  [ -n "$run_dir" ] || die "❌ status needs --run-dir"
  [ -d "$run_dir/orig" ] || die "❌ no snapshot dir: $run_dir/orig"
  local -a snaps=()
  while IFS= read -r line; do snaps+=("$line"); done < <(cd "$run_dir/orig" && find . -type f | sed 's|^\./||' | sort)
  printf 'RUN_DIR: %s\n' "$run_dir"
  printf 'SNAPSHOT: %s files\n' "${#snaps[@]}"
  local s
  for s in "${snaps[@]}"; do printf '  %s\n' "$s"; done
}

[ "$#" -gt 0 ] || { usage; exit 2; }
CMD="$1"; shift
RUN_DIR=""; ACKS=""; FILES=()
case "$CMD" in
  snapshot) cmd_snapshot "$@" ;;
  verify)   cmd_verify "$@" ;;
  commit)   cmd_commit "$@" ;;
  restore)  cmd_restore "$@" ;;
  checkpoint) cmd_checkpoint "$@" ;;
  status)   cmd_status "$@" ;;
  -h|--help|help) usage ;;
  *) die "❌ unknown command: $CMD" ;;
esac
