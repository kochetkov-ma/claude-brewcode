#!/usr/bin/env bash
# /memory-sync deterministic checks (Phase 1 inventory + batch selection, Phase 3 per-file checks); run from repo root.
# Modes: inventory <enum-block-on-stdin> | init | snapshot RUN | changed RUN | select RUN [--all] | check RUN FILE... | bounds RUN | mark RUN quick|full
set -euo pipefail

MODE="${1:-}"
[ "$#" -gt 0 ] && shift
SPAWN_LINES="${MEMORY_SYNC_SPAWN_LINES:-800}"
SPAWN_FILES="${MEMORY_SYNC_SPAWN_FILES:-10}"
AUDIT_DAYS="${MEMORY_SYNC_AUDIT_DAYS:-30}"
SELF=".claude/skills/memory-sync/"
TMPROOT="${TMPDIR:-/tmp}"; TMPROOT="${TMPROOT%/}"
TAB="$(printf '\t')"
SECRET_RE='AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{20,}|xox[abpr]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}|(password|passwd|secret|token|api[_-]?key)[[:space:]]*[:=][[:space:]]*["'"'"']?[A-Za-z0-9/+_-]{12,}'

die() { echo "❌ FAILED: $*" >&2; exit 2; }
lines() { awk 'END { print NR }' "$1" 2>/dev/null || echo 0; }
# RUN = an absolute, existing dir: a captured error message or a relative path never becomes a work dir.
is_run() { case "${1:-}" in /*) [ -d "$1" ] ;; *) return 1 ;; esac; }
need_run() { if ! is_run "${1:-}" || [ ! -f "$1/batches.tsv" ]; then die "RUN must be an absolute dir holding batches.tsv: '${1:-}'"; fi; }
# Batch paths in table order; $2 = 1 drops VERIFY-ONLY (`verify` flag) rows.
paths() { awk -F'\t' -v ev="${2:-0}" '$2 != "" && !(ev && $3 ~ /verify/) { print $2 }' "$1/batches.tsv"; }

state_file() {
  if git rev-parse --git-dir >/dev/null 2>&1; then git rev-parse --git-path memory-sync.state
  else echo "${SELF}.sync-state"; fi
}
state_get() { [ -f "$1" ] && sed -n "s/^$2=//p" "$1" | head -1 || true; }

# path<TAB>cksum of every dirty or untracked (non-ignored) file: the edit-boundary fingerprint.
dirty() {
  git rev-parse --git-dir >/dev/null 2>&1 || return 0
  { git status --porcelain=v1 -uall 2>/dev/null || true; } | sed -e 's/^...//' -e 's/.* -> //' -e 's/^"//' -e 's/"$//' \
    | while IFS= read -r p; do
        [ -n "$p" ] || continue
        if [ -f "$p" ]; then printf '%s\t%s\n' "$p" "$(cksum < "$p" | cut -d' ' -f1)"; else printf '%s\tGONE\n' "$p"; fi
      done | LC_ALL=C sort
}

# Backticked path-like tokens (last segment has a dot, or ends in /) that resolve neither from root nor the file's dir.
broken_refs() {
  awk '{ s = $0; while (match(s, /`[^` ]+`/)) { t = substr(s, RSTART + 1, RLENGTH - 2); s = substr(s, RSTART + RLENGTH); print NR "\t" t } }' "$1" \
    | while IFS="$TAB" read -r ln tok; do
        case "$tok" in *'*'*|*'{'*|*'$'*|*'<'*|'~'*|*://*|-*|*'('*|*'|'*|*'='*) continue ;; esac
        case "$tok" in */*) ;; *) continue ;; esac
        tok="${tok%%:[0-9]*}"; tok="${tok%[.,;]}"
        case "${tok##*/}" in *.*|'') ;; *) continue ;; esac
        [ -e "$tok" ] || [ -e "$(dirname "$1")/$tok" ] || printf 'BROKEN\t%s:%s\t%s\n' "$1" "$ln" "$tok"
      done
}

do_init() {
  if ! _r=$(mktemp -d "$TMPROOT/memory-sync.XXXXXX" 2>/dev/null) || ! is_run "$_r"; then die "cannot create a RUN dir under $TMPROOT"; fi
  printf '%s\n' "$_r"
}

# Phase 1 in one call: RUN, the Inventory block (stdin) -> batches.tsv, snapshot, changed. Prints RUN= first.
do_inventory() {
  run=$(do_init) || exit 2
  cat > "$run/enum.sh" || die "cannot write $run/enum.sh"
  echo "RUN=$run"
  bash "$run/enum.sh" > "$run/batches.tsv" || die "Inventory block failed (rc $?) - see $run/enum.sh"
  rc=0; do_snapshot "$run" || rc=$?
  do_changed "$run"
  return "$rc"
}

do_snapshot() {
  run="$1"; need_run "$run"; rc=0
  dups=$(paths "$run" | LC_ALL=C sort | uniq -d)
  [ -z "$dups" ] || { printf '%s\n' "$dups" | sed 's/^/DUP\t/'; rc=1; }
  : > "$run/baseline.tsv"; n=0; total=0
  while IFS= read -r p; do
    if [ ! -f "$p" ]; then printf 'GONE\t%s\n' "$p"; continue; fi
    mkdir -p "$run/base/$(dirname "$p")"; cp "$p" "$run/base/$p"
    l=$(lines "$p"); printf '%s\t%s\n' "$p" "$l" >> "$run/baseline.tsv"
    n=$((n + 1)); total=$((total + l))
    broken_refs "$p"
  done < <(paths "$run" | awk '!seen[$0]++')
  dirty > "$run/dirty0.tsv"
  printf 'SNAPSHOT\tfiles=%s\tlines=%s\tbatches=%s\n' "$n" "$total" "$(cut -f1 "$run/batches.tsv" | sort -u | grep -c . || true)"
  return "$rc"
}

do_changed() {
  run="$1"; need_run "$run"; sf=$(state_file)
  if [ ! -f "$sf" ]; then echo "NO-STATE"; : > "$run/changed.txt"; return 0; fi
  commit=$(state_get "$sf" commit); fa=$(state_get "$sf" full_audit_epoch)
  { if [ -n "$commit" ] && [ "$commit" != none ] && git rev-parse -q --verify "$commit^{commit}" >/dev/null 2>&1; then
      git diff --name-only "$commit" HEAD 2>/dev/null || true
    fi
    if git rev-parse --git-dir >/dev/null 2>&1; then
      git diff --name-only HEAD 2>/dev/null || true
      git ls-files --others --exclude-standard 2>/dev/null || true
    fi
    paths "$run" | while IFS= read -r p; do [ -f "$p" ] && [ "$p" -nt "$sf" ] && echo "$p"; done || true
  } | awk 'NF && !seen[$0]++' | LC_ALL=C sort > "$run/changed.txt"
  sed 's/^/CHANGED\t/' "$run/changed.txt"
  now=$(date +%s)
  if [ -z "$fa" ] || [ $((now - fa)) -gt $((AUDIT_DAYS * 86400)) ]; then echo "AUDIT-DUE"; fi
}

# Terms = coordinator fact terms (terms.txt) + changed paths + their distinctive basenames; >= 3 chars.
build_terms() {
  { [ -f "$1/terms.txt" ] && cat "$1/terms.txt"; [ -f "$1/changed.txt" ] && cat "$1/changed.txt"
    [ -f "$1/changed.txt" ] && awk -F/ 'NF > 1 { print $NF }' "$1/changed.txt" \
      | grep -vE '^(README\.md|CLAUDE\.md|AGENTS\.md|index\.[a-z]+|package(-lock)?\.json|.*\.lock)$' || true
  } | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' | awk 'length($0) >= 3 && !seen[$0]++'
}

do_select() {
  run="$1"; need_run "$run"; all=0; [ "${2:-}" = "--all" ] && all=1
  build_terms "$run" > "$run/terms.all"
  : > "$run/hits.tsv"
  while IFS="$TAB" read -r b p _f; do
    [ -n "$p" ] || continue
    if [ "$all" -eq 1 ]; then printf '%s\t%s\tlevel full\n' "$b" "$p"
    elif [ -f "$run/changed.txt" ] && grep -qxF -- "$p" "$run/changed.txt"; then printf '%s\t%s\tchanged\n' "$b" "$p"
    elif [ -s "$run/terms.all" ] && [ -f "$p" ]; then
      t=$({ grep -oF -f "$run/terms.all" -- "$p" 2>/dev/null || true; } | head -1)
      [ -z "$t" ] || printf '%s\t%s\tterm: %s\n' "$b" "$p" "$t"
    fi
  done < "$run/batches.tsv" >> "$run/hits.tsv"
  sed 's/^/HIT\t/' "$run/hits.tsv"
  cut -f1 "$run/batches.tsv" | awk 'NF && !seen[$0]++' | while IFS= read -r b; do
    cut -f1 "$run/hits.tsv" | grep -qxF -- "$b" || printf 'SKIP\t%s\tno fact hit\n' "$b"
  done
  # Spawns: hit files (every file at --all; whole `nosplit` batch) in table order, split at SPAWN_LINES lines / SPAWN_FILES files.
  awk -F'\t' -v ml="$SPAWN_LINES" -v mf="$SPAWN_FILES" -v all="$all" '
    FILENAME == ARGV[1] { hit[$1] = 1; hf[$1, $2] = 1; next }
    FILENAME == ARGV[2] { ln[$1] = $2; next }
    !($1 in hit) || $2 == "" { next }
    !all && $3 !~ /nosplit/ && !(($1, $2) in hf) { next }
    {
      if (!($1 in seen)) { seen[$1] = 1; order[++nb] = $1 }
      if ($3 ~ /nosplit/) ns[$1] = 1
      nf[$1]++; f[$1, nf[$1]] = $2
    }
    END {
      for (i = 1; i <= nb; i++) {
        b = order[i]; k = 0; cl = 0; cf = 0; list = ""
        for (j = 1; j <= nf[b]; j++) {
          p = f[b, j]; l = (p in ln) ? ln[p] : 0
          if (cf > 0 && !(b in ns) && (cl + l > ml || cf >= mf)) { printf "SPAWN\t%s#%d\t%d\t%s\n", b, ++k, cl, list; cl = 0; cf = 0; list = "" }
          list = list (cf ? "\t" : "") p; cl += l; cf++
        }
        if (cf > 0) printf "SPAWN\t%s#%d\t%d\t%s\n", b, ++k, cl, list
      }
    }' "$run/hits.tsv" "$run/baseline.tsv" "$run/batches.tsv"
}

# Table rows `| <int> | ...`: ids strictly increase per contiguous table; a row body moved to another id = renumbered.
id_problems() {
  awk -F'|' '
    FILENAME == ARGV[1] { if ($0 ~ /^\|[[:space:]]*[0-9]+[[:space:]]*\|/) { id = $2 + 0; b = $0; sub(/^\|[^|]*\|/, "", b); old[b] = id } ; next }
    !/^\|/ { prev = -1; next }
    /^\|[[:space:]]*[0-9]+[[:space:]]*\|/ {
      id = $2 + 0; b = $0; sub(/^\|[^|]*\|/, "", b)
      if (prev >= 0 && id <= prev) print "id-order " prev " before " id " (line " FNR ")"
      if ((b in old) && old[b] != id) print "renumbered " old[b] " -> " id " (line " FNR ")"
      prev = id
    }' "$1" "$2"
}

added() { awk 'NR == FNR { c[$0]++; next } { if (c[$0] > 0) c[$0]--; else print FNR "\t" $0 }' "$1" "$2"; }

do_check() {
  run="$1"; need_run "$run"; shift; rc=0; today=$(date +%F)
  for f in "$@"; do
    base="$run/base/$f"; bad=0
    [ -f "$base" ] || { printf 'FAIL\t%s\tnot in the Phase 1 snapshot\n' "$f"; rc=1; continue; }
    [ -f "$f" ] || { printf 'GONE\t%s\tdeleted (memory delete: checker rule k)\n' "$f"; continue; }
    cmp -s "$base" "$f" && { printf 'SAME\t%s\n' "$f"; continue; }
    a=$(lines "$base"); b=$(lines "$f")
    [ "$b" -le "$a" ] || { printf 'GROW\t%s\t%s->%s\n' "$f" "$a" "$b"; bad=1; }
    if [ "$(head -1 "$base")" = "---" ]; then
      [ "$(head -1 "$f")" = "---" ] && [ "$(awk 'NR > 1 && /^---[[:space:]]*$/ { print NR; exit }' "$f")" != "" ] \
        || { printf 'FAIL\t%s\tfrontmatter open/close broken\n' "$f"; bad=1; }
    fi
    lu=$(awk 'NR == 1 && $0 != "---" { exit } NR > 1 && /^---/ { exit } /^last_updated:/ { sub(/^last_updated:[[:space:]]*/, ""); print; exit }' "$f")
    if [ -n "$lu" ]; then case "$lu" in *"$today"*) ;; *) printf 'FAIL\t%s\tlast_updated %s != %s\n' "$f" "$lu" "$today"; bad=1 ;; esac; fi
    [ "$(grep -c '\[DICT:' "$f" || true)" -ge "$(grep -c '\[DICT:' "$base" || true)" ] || { printf 'FAIL\t%s\t[DICT:] header lost\n' "$f"; bad=1; }
    while IFS= read -r m; do [ -n "$m" ] && { printf 'FAIL\t%s\t%s\n' "$f" "$m"; bad=1; }; done < <(id_problems "$base" "$f")
    added "$base" "$f" > "$run/added.tmp"
    while IFS="$TAB" read -r ln _; do printf 'FAIL\t%s:%s\tsecret-shaped value added (value not printed)\n' "$f" "$ln"; bad=1
    done < <(grep -E -- "$SECRET_RE" "$run/added.tmp" || true)
    if command -v perl >/dev/null 2>&1; then
      F="$f" perl -CSD -ne 'chomp; my ($n, $t) = split /\t/, $_, 2; next unless defined $t; my @w = $t =~ /(\S*(?![\x00-\x7F])\p{L}\S*)/g; print "LANG\t$ENV{F}:$n\t" . join(" ", @w[0 .. ($#w < 2 ? $#w : 2)]) . "\n" if @w' "$run/added.tmp"
    fi
    [ "$bad" -eq 0 ] && printf 'OK\t%s\t%s->%s\n' "$f" "$a" "$b"
    [ "$bad" -eq 0 ] || rc=1
  done
  return "$rc"
}

do_bounds() {
  run="$1"; need_run "$run"; rc=0; before=0; after=0
  paths "$run" 1 | LC_ALL=C sort -u > "$run/allowed.txt"; cut -f1 "$run/baseline.tsv" > "$run/members.txt"
  # A new file inside a memory-home (`nosplit`) dir is an allowed write: a merged/salvaged row may land in a new file.
  awk -F'\t' '$3 ~ /nosplit/ { d = $2; if (sub(/\/[^\/]*$/, "/", d)) print d }' "$run/batches.tsv" | LC_ALL=C sort -u > "$run/homes.txt"
  while IFS="$TAB" read -r p l; do
    before=$((before + l)); [ -f "$p" ] && after=$((after + $(lines "$p")))
    if ! cmp -s "$run/base/$p" "$p" 2>/dev/null && ! grep -qxF -- "$p" "$run/allowed.txt"; then
      printf 'OUTSIDE\t%s\tVERIFY-ONLY member changed\n' "$p"; rc=1
    fi
  done < "$run/baseline.tsv"
  : > "$run/new.txt"
  dirty | LC_ALL=C comm -13 "$run/dirty0.tsv" - | cut -f1 | while IFS= read -r p; do
    case "$p" in "$SELF"*) continue ;; esac
    grep -qxF -- "$p" "$run/members.txt" && continue
    if [ -s "$run/homes.txt" ] && printf '%s\n' "${p%/*}/" | grep -qxF -f "$run/homes.txt"; then
      [ ! -f "$p" ] || printf '%s\n' "$p" >> "$run/new.txt"; continue
    fi
    printf 'OUTSIDE\t%s\tnot in any batch\n' "$p"
  done > "$run/outside.txt"
  [ -s "$run/outside.txt" ] && { cat "$run/outside.txt"; rc=1; }
  # Allowed new memory-home files hold moved rows: their lines count too.
  while IFS= read -r p; do after=$((after + $(lines "$p"))); done < "$run/new.txt"
  printf 'TOTAL\t%s\t%s\t%+d\n' "$before" "$after" $((after - before))
  [ "$after" -le "$before" ] || rc=1
  return "$rc"
}

do_mark() {
  run="${1:-}"; lvl="${2:-quick}"; sf=$(state_file); now=$(date +%s)
  fa=$(state_get "$sf" full_audit_epoch); [ "$lvl" = full ] && fa="$now"
  commit=$(git rev-parse HEAD 2>/dev/null || echo none)
  mkdir -p "$(dirname "$sf")"
  printf 'commit=%s\nsync_epoch=%s\nlevel=%s\nfull_audit_epoch=%s\n' "$commit" "$now" "$lvl" "$fa" > "$sf"
  printf 'MARKED\t%s\tlevel=%s\n' "$sf" "$lvl"
  is_run "$run" || return 0
  case "$run" in "$TMPROOT"/memory-sync.*) rm -rf -- "$run" ;; esac
}

case "$MODE" in
  inventory) do_inventory ;;
  init)     do_init ;;
  snapshot) do_snapshot "${1:-}" ;;
  changed)  do_changed "${1:-}" ;;
  select)   do_select "${1:-}" "${2:-}" ;;
  check)    do_check "$@" ;;
  bounds)   do_bounds "${1:-}" ;;
  mark)     do_mark "${1:-}" "${2:-}" ;;
  *) sed -n '2,3p' "$0" | sed 's/^# //'; exit 2 ;;
esac
