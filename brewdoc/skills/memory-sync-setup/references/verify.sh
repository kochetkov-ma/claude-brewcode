#!/usr/bin/env bash
# /memory-sync mechanical checks; paths count from the project folder. Known limit: `lost` sees backticked tokens only; the one-writer rule covers plain prose.
# Modes: inventory [quick|full] [NORMAL|HARD] < enum-block | init | snapshot RUN | changed RUN [LEVEL] [DEPTH] | docs RUN | select RUN [--full|--all] | check RUN FILE... | copies RUN OLD-VALUE... | bounds RUN | lost RUN | mark RUN [LEVEL] [DEPTH] | drop RUN | memory-dir
set -euo pipefail
export LC_ALL=C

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
# A crashed tool stops the run, it never reads as a result: callers in `||` context add their own `|| exit 2`.
lines() { awk 'END { print NR }' "$1" || die "cannot count the lines of $1"; }
in_git() { git rev-parse --git-dir >/dev/null 2>&1; }
g() { git -c core.quotePath=false "$@"; }
# RUN = an absolute, existing dir: a captured error message or a relative path never becomes a work dir.
is_run() { case "${1:-}" in /*) [ -d "$1" ] ;; *) return 1 ;; esac; }
need_run() { if ! is_run "${1:-}" || [ ! -f "$1/batches.tsv" ]; then die "RUN must be an absolute dir holding batches.tsv: '${1:-}'"; fi; }
drop_run() { is_run "${1:-}" || return 0; case "$1" in "$TMPROOT"/memory-sync.*) rm -rf -- "$1" ;; esac; }
# Project folder = the nearest one from here up to the Git top that holds this skill, else this one. ROOT = set only when the session runs below it.
enter_root() {
  ROOT=""; d=.; up=$(git rev-parse --show-cdup 2>/dev/null || true)
  while [ ! -f "$d/${SELF}SKILL.md" ] && [ -n "$up" ]; do d="$d/.."; up="${up#../}"; done
  if [ "$d" != . ] && [ -f "$d/${SELF}SKILL.md" ]; then cd -P "$d" || die "cannot enter $d"; ROOT="$PWD"; fi
  # Git names paths from the repo top: PFX = this folder there, TOP = the way up.
  PFX=$(git rev-parse --show-prefix 2>/dev/null || true); TOP=$(git rev-parse --show-cdup 2>/dev/null || true)
}
# Batch paths in table order; $2 = 1 drops VERIFY-ONLY (`verify` flag) rows.
paths() { awk -F'\t' -v ev="${2:-0}" '$2 != "" && !(ev && $3 ~ /verify/) { print $2 }' "$1/batches.tsv"; }

# One state per project folder: `web/app/` of a repo -> memory-sync@web@app.state.
state_file() { if in_git; then p="${PFX%/}"; git rev-parse --git-path "memory-sync${p:+@${p//\//@}}.state"; else echo "${SELF}.sync-state"; fi; }
state_get() { [ -f "$1" ] && sed -n "s/^$2=//p" "$1" | head -1 || true; }

# crc:size<TAB>path of each existing file named on stdin.
sums() {
  while IFS= read -r p; do if [ -f "$p" ]; then printf '%s\0' "$p"; fi; done | xargs -0 cksum \
    | awk 'NF > 2 { c = $1 ":" $2; sub(/^[0-9]+ [0-9]+ /, ""); print c "\t" $0 }'
}

# The same, and GONE<TAB>path for a missing one: a file that the last sync deleted is in sync while it stays away.
sums_or_gone() {
  names=$(cat)
  printf '%s\n' "$names" | sums
  printf '%s\n' "$names" | while IFS= read -r p; do if [ -n "$p" ] && [ ! -e "$p" ]; then printf 'GONE\t%s\n' "$p"; fi; done
}

# path<TAB>cksum of every dirty or untracked (non-ignored) file: the edit-boundary fingerprint.
dirty() {
  in_git || return 0
  g status --porcelain=v1 -uall | sed -e 's/^...//' -e 's/.* -> //' -e 's/^"//' -e 's/"$//' \
    | while IFS= read -r p; do
        [ -n "$p" ] || continue
        case "$p" in "$PFX"*) p="${p#"$PFX"}" ;; *) p="$TOP$p" ;; esac
        if [ -f "$p" ]; then printf '%s\t%s\n' "$p" "$(cksum < "$p" | cut -d' ' -f1)"; else printf '%s\tGONE\n' "$p"; fi
      done | sort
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

# Memory dir of this session's profile: autoMemoryDirectory (local, project, profile settings), else the first existing folder
# named after the main checkout (linked worktrees share its memory) or this one; `none`.
memory_dir() {
  cfg="${CLAUDE_CONFIG_DIR:-${HOME:-}/.claude}"
  for f in .claude/settings.local.json .claude/settings.json "$cfg/settings.json"; do
    [ -f "$f" ] || continue
    m=$(sed -n 's/.*"autoMemoryDirectory"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$f" | head -n 1)
    case "$m" in '') continue ;; [~]/*) m="${HOME:-}/${m#??}" ;; esac
    printf '%s\n' "$m"; return 0
  done
  common=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)
  case "$common" in /*/.git) set -- "${common%/.git}" "$PWD" ;; *) set -- "$PWD" ;; esac
  for b in "$@"; do
    # The exact encoding is not documented: each known spelling is tried, none is asserted.
    for e in 's|/|-|g' 's|[/.]|-|g' 's|[^A-Za-z0-9]|-|g'; do
      m="$cfg/projects/$(printf '%s\n' "$b" | sed "$e")/memory"
      if [ -d "$m" ]; then printf '%s\n' "$m"; return 0; fi
    done
  done
  echo none
}

# Phase 1 in one call: RUN, the enumeration block (stdin, fence lines dropped) -> batches.tsv, snapshot, changed. Prints RUN= first, then ROOT= if set.
do_inventory() {
  run=$(do_init) || exit 2
  block=$(sed '/^```/d') || die "cannot read the enumeration block"
  # No memory dir here -> /dev/null, on which `find` and `ls` list no file.
  mem=$(memory_dir); [ -d "$mem" ] || mem=/dev/null
  printf 'MEMORY_DIR=%q\n%s\n' "$mem" "$block" > "$run/enum.sh" || die "cannot write $run/enum.sh"
  echo "RUN=$run"; [ -z "$ROOT" ] || echo "ROOT=$ROOT"
  case "$block" in *MEMORY_DIR*) if [ "$mem" = /dev/null ]; then mem=none; fi; echo "MEMORY=$mem" ;; esac
  # `find .` prints ./x, Git prints x.
  bash "$run/enum.sh" | sed "s|^\([^$TAB]*$TAB\)\./|\1|" > "$run/batches.tsv" || die "Inventory block failed (rc $?) - see $run/enum.sh"
  rc=0; do_snapshot "$run" || rc=$?
  do_changed "$run" "${1:-}" "${2:-}"
  return "$rc"
}

do_snapshot() {
  run="$1"; need_run "$run"; rc=0
  paths "$run" > "$run/paths.txt" || die "cannot read $run/batches.tsv"
  dups=$(sort "$run/paths.txt" | uniq -d) || exit 2
  [ -z "$dups" ] || { printf '%s\n' "$dups" | sed "s/^/DUP$TAB/"; rc=1; }
  awk '!seen[$0]++' "$run/paths.txt" > "$run/files.txt" || die "cannot list the batch files"
  : > "$run/baseline.tsv"; n=0; total=0
  while IFS= read -r p; do
    if [ ! -f "$p" ]; then printf 'GONE\t%s\n' "$p"; continue; fi
    { mkdir -p "$run/base/$(dirname "$p")" && cp "$p" "$run/base/$p"; } || die "cannot copy $p into $run/base"
    l=$(lines "$p") || exit 2
    printf '%s\t%s\n' "$p" "$l" >> "$run/baseline.tsv"; n=$((n + 1)); total=$((total + l))
    # Claude Code warns at start-up above these two MEMORY.md limits.
    case "$p" in MEMORY.md|*/MEMORY.md)
      c=$(wc -c < "$p" | tr -d ' ')
      if [ "$l" -gt 200 ] || [ "$c" -gt 25000 ]; then printf 'OVER\t%s\t%s/%s\n' "$p" "$l" "$c"; fi ;;
    esac
    broken_refs "$p" || die "broken-ref scan failed on $p"
  done < "$run/files.txt"
  for d in .claude/rules "${CLAUDE_CONFIG_DIR:-${HOME:-}/.claude}/rules"; do
    if [ -e "$d" ] || [ -L "$d" ]; then find -H "$d" -type l ! -exec test -e {} \; -print | sed "s/^/LINK$TAB/"; fi
  done
  dirty > "$run/dirty0.tsv" || die "git status failed"
  printf 'SNAPSHOT\tfiles=%s\tlines=%s\tbatches=%s\n' "$n" "$total" "$(cut -f1 "$run/batches.tsv" | sort -u | grep -c . || true)"
  return "$rc"
}

# changed.txt = what moved in this project folder since the last mark, files still at their synced bytes left out; `whole` = level full covers every file.
do_changed() {
  run="$1"; need_run "$run"; lvl="${2:-quick}"; dep="${3:-NORMAL}"; sf=$(state_file)
  : > "$run/changed.txt"; : > "$run/same.tsv"; : > "$run/whole"
  commit=$(state_get "$sf" commit)
  # No state, or its commit is gone (rebase, gc): what moved is unknowable.
  if [ ! -f "$sf" ] || { in_git && ! git rev-parse -q --verify "$commit^{commit}" >/dev/null 2>&1; }; then echo "NO-STATE"; return 0; fi
  last=$(state_get "$sf" level); sd=$(state_get "$sf" depth); fa=$(state_get "$sf" full_audit_epoch); now=$(date +%s)
  { ! in_git || { g diff --relative --no-renames --name-only "$commit" HEAD && g diff --relative --no-renames --name-only HEAD && g ls-files --others --exclude-standard; }; } \
    > "$run/moved.txt" || die "git cannot list the changes since $commit"
  paths "$run" | sort -u > "$run/paths.txt" || die "cannot read $run/batches.tsv"
  while IFS= read -r p; do if [ -f "$p" ] && [ "$p" -nt "$sf" ]; then echo "$p"; fi; done < "$run/paths.txt" >> "$run/moved.txt"
  if [ -f "$sf.files" ]; then sort "$sf.files"; fi > "$run/was.tsv"
  cut -f2- "$run/was.tsv" | sums_or_gone | sort > "$run/is.tsv" || die "cannot checksum the synced files"
  comm -12 "$run/was.tsv" "$run/is.tsv" > "$run/same.tsv"
  for t in was same; do cut -f2- "$run/$t.tsv" | sort > "$run/$t.txt"; done
  # Recorded with other bytes = moved; after a full mark so is a surface file nobody recorded.
  { sort -u "$run/moved.txt" | comm -23 - "$run/same.txt"; comm -23 "$run/was.txt" "$run/same.txt"
    if [ "$last" = full ] && [ -s "$run/was.txt" ]; then comm -23 "$run/paths.txt" "$run/was.txt"; fi
  } | sort -u > "$run/changed.txt" || die "cannot compare with the last sync"
  sed "s/^/CHANGED$TAB/" "$run/changed.txt"
  if [ -z "$fa" ] || [ $((now - fa)) -gt $((AUDIT_DAYS * 86400)) ]; then echo "AUDIT-DUE"; return 0; fi
  if [ "$dep" = HARD ] && [ "$sd" != HARD ]; then return 0; fi
  # A state without .files (written by an older script) proves no file to be in sync.
  if [ "$last" = full ] && [ -s "$run/was.tsv" ]; then rm -f "$run/whole"; elif [ "$lvl" = full ]; then return 0; fi
  # Outside git a source change is invisible, so nothing there is ever called fresh.
  if [ -s "$run/changed.txt" ] || ! in_git; then return 0; fi
  printf 'FRESH\tlevel=%s\tdepth=%s\tdays=%s\n' "$last" "${sd:-NORMAL}" "$(( (now - $(state_get "$sf" sync_epoch)) / 86400 ))"
}

# Tracked .md with `last_updated:` whose backticked non-.md tracked paths were committed later. Surface files -> stale.txt (hits), others top 20.
do_docs() {
  run="$1"; need_run "$run"; : > "$run/tracked.txt"; : > "$run/log.txt"
  if in_git && git rev-parse -q --verify HEAD >/dev/null; then
    g ls-files > "$run/tracked.txt"
    g log --relative --since='400 days ago' --no-merges --format='@%cs' --name-only > "$run/log.txt"
  fi
  awk '
    FILENAME == ARGV[1] { tracked[$0] = 1; if ($0 ~ /\.md$/) doc[++nd] = $0; next }
    /^@[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]$/ { day = substr($0, 2); next }
    $0 != "" && day > at[$0] { at[$0] = day }
    END {
      for (i = 1; i <= nd; i++) {
        f = doc[i]; upd = top = ""; nr = n = 0; split("", seen)
        while ((getline s < f) > 0) {
          if (upd == "") {
            if (++nr == 1 ? s !~ /^---/ : s ~ /^---/) break
            if (s ~ /^last_updated:/ && match(s, /[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]/)) { upd = substr(s, RSTART, 10); dated++ }
            continue
          }
          while (match(s, /`[^`]+`/)) {
            p = substr(s, RSTART + 1, RLENGTH - 2); s = substr(s, RSTART + RLENGTH); sub(/^\.\//, "", p); sub(/:[0-9].*$/, "", p)
            if (p ~ /\.md$/ || !(p in tracked) || (p in seen) || at[p] <= upd) continue
            seen[p] = 1; n++; if (top == "" || at[p] > at[top]) top = p
          }
        }
        close(f)
        if (n) { stale++; print "STALE-DOC\t" f "\t" upd "\t" n " cited files changed later, newest " top " " at[top] }
      }
      printf "DOCS-CHECK\tdated=%d\tstale=%d\n", dated, stale
    }' "$run/tracked.txt" "$run/log.txt" | sort -t "$TAB" -k4,4nr -k2,2 > "$run/docs.tsv"
  : > "$run/stale.txt"
  awk -F'\t' -v hits="$run/stale.txt" '
    FILENAME == ARGV[1] { surface[$1] = 1; next }
    $2 in surface { print; print $2 > hits; next }
    $1 == "DOCS-CHECK" || ++shown <= 20' "$run/baseline.tsv" "$run/docs.tsv"
}

# Terms = coordinator fact terms (terms.txt) + changed paths + their distinctive basenames; >= 3 chars.
build_terms() {
  { [ ! -f "$1/terms.txt" ] || cat "$1/terms.txt"
    [ ! -f "$1/changed.txt" ] || { cat "$1/changed.txt"; awk -F/ 'NF > 1 { print $NF }' "$1/changed.txt" \
      | grep -vE '^((README|CLAUDE|AGENTS|SKILL|MEMORY)\.md|index\.[a-z]+|package(-lock)?\.json|.*\.lock)$' || true; }
  } | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' | awk 'length($0) >= 3 && !seen[$0]++'
}

do_select() {
  run="$1"; need_run "$run"; how=quick
  case "${2:-}" in
    '') ;;
    --all) how=all; : > "$run/whole" ;;
    --full) how=full; if [ -f "$run/whole" ] || [ ! -f "$run/changed.txt" ]; then how=all; fi ;;
    *) die "select takes --full or --all: '$2'" ;;
  esac
  build_terms "$run" > "$run/terms.all"
  while IFS="$TAB" read -r b p _f; do
    [ -n "$p" ] || continue
    if [ "$how" = all ]; then printf '%s\t%s\tlevel full\n' "$b" "$p"
    elif [ -f "$run/changed.txt" ] && grep -qxF -- "$p" "$run/changed.txt"; then printf '%s\t%s\tchanged\n' "$b" "$p"
    elif [ -f "$run/stale.txt" ] && grep -qxF -- "$p" "$run/stale.txt"; then printf '%s\t%s\tstale doc\n' "$b" "$p"
    elif [ -s "$run/terms.all" ] && [ -f "$p" ]; then
      rc=0; t=$(grep -oF -f "$run/terms.all" -- "$p") || rc=$?
      [ "$rc" -le 1 ] || die "term search failed on $p"
      [ -z "$t" ] || printf '%s\t%s\tterm: %s\n' "$b" "$p" "${t%%$'\n'*}"
    fi
  done < "$run/batches.tsv" > "$run/hits.tsv"
  sed "s/^/HIT$TAB/" "$run/hits.tsv"
  # Spawns: hit files (every file at --all; whole `nosplit` batch) in table order, split at SPAWN_LINES lines / SPAWN_FILES files.
  awk -F'\t' -v how="$how" -v ml="$SPAWN_LINES" -v mf="$SPAWN_FILES" '
    FILENAME == ARGV[1] { hit[$1] = 1; hf[$1, $2] = 1; next }
    FILENAME == ARGV[2] { ln[$1] = $2; next }
    $2 == "" { next }
    how == "quick" && !($1 in hit) { if (!skip[$1]++) print "SKIP\t" $1 "\tno fact hit"; next }
    !($1 in hit) || ($3 !~ /nosplit/ && !(($1, $2) in hf)) { if (how == "full") print "SKIP\t" $2 "\tin sync at these bytes"; next }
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
    }' "$run/hits.tsv" "$run/baseline.tsv" "$run/batches.tsv" > "$run/spawns.tsv"
  cat "$run/spawns.tsv"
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
    id_problems "$base" "$f" > "$run/ids.tmp"
    while IFS= read -r m; do printf 'FAIL\t%s\t%s\n' "$f" "$m"; bad=1; done < "$run/ids.tmp"
    added "$base" "$f" > "$run/added.tmp"
    s=0; grep -E -- "$SECRET_RE" "$run/added.tmp" > "$run/secret.tmp" || s=$?
    [ "$s" -le 1 ] || die "secret scan failed on $f"
    while IFS="$TAB" read -r ln _; do printf 'FAIL\t%s:%s\tsecret-shaped value added (value not printed)\n' "$f" "$ln"; bad=1; done < "$run/secret.tmp"
    if command -v perl >/dev/null 2>&1; then
      F="$f" perl -CSD -ne 'chomp; my ($n, $t) = split /\t/, $_, 2; next unless defined $t; my @w = $t =~ /(\S*(?![\x00-\x7F])\p{L}\S*)/g; print "LANG\t$ENV{F}:$n\t" . join(" ", @w[0 .. ($#w < 2 ? $#w : 2)]) . "\n" if @w' "$run/added.tmp"
    else printf 'NOTE\t%s\tno perl: read the added lines for the language policy yourself\n' "$f"
    fi
    if [ "$bad" -eq 0 ]; then printf 'OK\t%s\t%s->%s\n' "$f" "$a" "$b"; else rc=1; fi
  done
  return "$rc"
}

do_bounds() {
  run="$1"; need_run "$run"; rc=0; before=0; after=0
  paths "$run" 1 | sort -u > "$run/allowed.txt"; cut -f1 "$run/baseline.tsv" > "$run/members.txt"
  # A new file inside a memory-home (`nosplit`) dir is an allowed write: a merged/salvaged row may land in a new file.
  awk -F'\t' '$3 ~ /nosplit/ { d = $2; if (sub(/\/[^\/]*$/, "/", d)) print d }' "$run/batches.tsv" | sort -u > "$run/homes.txt"
  while IFS="$TAB" read -r p l; do
    before=$((before + l)); if [ -f "$p" ]; then l=$(lines "$p"); after=$((after + l)); fi
    if ! cmp -s "$run/base/$p" "$p" 2>/dev/null && ! grep -qxF -- "$p" "$run/allowed.txt"; then
      printf 'OUTSIDE\t%s\tVERIFY-ONLY member changed\n' "$p"; rc=1
    fi
  done < "$run/baseline.tsv"
  : > "$run/new.txt"
  dirty > "$run/dirty1.tsv"
  comm -13 "$run/dirty0.tsv" "$run/dirty1.tsv" | cut -f1 | while IFS= read -r p; do
    case "$p" in "$SELF"*) continue ;; esac
    grep -qxF -- "$p" "$run/members.txt" && continue
    if [ -s "$run/homes.txt" ] && printf '%s\n' "${p%/*}/" | grep -qxF -f "$run/homes.txt"; then
      [ ! -f "$p" ] || printf '%s\n' "$p" >> "$run/new.txt"; continue
    fi
    printf 'OUTSIDE\t%s\tnot in any batch\n' "$p"
  done > "$run/outside.txt"
  [ -s "$run/outside.txt" ] && { cat "$run/outside.txt"; rc=1; }
  # Allowed new memory-home files hold moved rows: their lines count too.
  while IFS= read -r p; do l=$(lines "$p"); after=$((after + l)); done < "$run/new.txt"
  printf 'TOTAL\t%s\t%s\t%+d\n' "$before" "$after" $((after - before))
  [ "$after" -le "$before" ] || rc=1
  return "$rc"
}

# Lines of the surface, this skill included, that still hold an old value (any case). The closing line proves it finished.
do_copies() {
  run="$1"; need_run "$run"; shift; [ "$#" -gt 0 ] || die "copies takes the old values as arguments"
  printf '%s\n' "$@" | awk 'NF' > "$run/old.txt"
  { cut -f1 "$run/baseline.tsv"; echo "${SELF}SKILL.md"; } | while IFS= read -r p; do if [ -f "$p" ]; then printf '%s\n' "$p"; fi; done > "$run/surface.txt"
  awk '
    FILENAME == ARGV[1] { old[++n] = $0; low[n] = tolower($0); next }
    {
      f = $0; nr = 0
      while ((got = (getline s < f)) > 0) {
        nr++; l = tolower(s)
        for (i = 1; i <= n; i++) if (index(l, low[i])) { left++; print "COPY\t" old[i] "\t" f ":" nr "\t" s }
      }
      if (got < 0) { bad = 1; exit }
      close(f)
    }
    END { if (bad) exit 3; printf "COPIES-CHECK\tvalues=%d\tcopies=%d\n", n, left; exit left > 0 }
  ' "$run/old.txt" "$run/surface.txt" || { rc=$?; [ "$rc" -eq 1 ] || die "old-value search failed (rc $rc)"; return 1; }
}

# Backticked baseline tokens that no surface file holds any more; run after `bounds` (new.txt). The closing line proves it finished.
do_lost() {
  run="$1"; need_run "$run"
  { cut -f1 "$run/baseline.tsv"; [ ! -f "$run/new.txt" ] || cat "$run/new.txt"; } > "$run/surface.txt"
  while IFS= read -r p; do if [ -f "$p" ]; then cat -- "$p"; echo; fi; done < "$run/surface.txt" > "$run/after.txt"
  B="$run/base/" awk '
    FILENAME == ARGV[1] {
      cur[++nc] = $0; s = $0
      while (match(s, /`[^`]+`/)) { have[substr(s, RSTART + 1, RLENGTH - 2)] = 1; s = substr(s, RSTART + RLENGTH) }
      next
    }
    {
      p = $0; sub(/\t[0-9]+$/, "", p); f = ENVIRON["B"] p; nr = 0
      while ((got = (getline s < f)) > 0) {
        nr++
        while (match(s, /`[^`]+`/)) {
          t = substr(s, RSTART + 1, RLENGTH - 2); s = substr(s, RSTART + RLENGTH)
          if (t in seen) continue
          seen[t] = 1; n++; found = (t in have)
          for (i = 1; !found && i <= nc; i++) found = index(cur[i], t)
          if (!found) { lost++; print "LOST\t" t "\t" p ":" nr }
        }
      }
      if (got < 0) { bad = 1; exit }
      close(f)
    }
    END { if (bad) exit 3; printf "LOST-CHECK\ttokens=%d\tlost=%d\n", n, lost; exit lost > 0 }
  ' "$run/after.txt" "$run/baseline.tsv" || { rc=$?; [ "$rc" -eq 1 ] || die "lost-fact scan failed (rc $rc)"; return 1; }
}

# State + <state>.files = crc:size<TAB>path (GONE<TAB>path = deleted) of files synced at these bytes: what this run spawned, plus older entries that still matched.
do_mark() {
  run="${1:-}"; need_run "$run"; lvl="${2:-quick}"; dep="${3:-NORMAL}"; sf=$(state_file); now=$(date +%s)
  case "$lvl/$dep" in quick/NORMAL|quick/HARD|full/NORMAL|full/HARD) ;; *) die "mark takes quick|full and NORMAL|HARD: '$lvl' '$dep'" ;; esac
  # A full run that skipped in-sync files keeps the old audit date: every file is read again after AUDIT_DAYS.
  fa=$(state_get "$sf" full_audit_epoch)
  if [ "$lvl" = full ] && [ -f "$run/whole" ]; then fa="$now"; fi
  commit=$(git rev-parse -q --verify HEAD 2>/dev/null || echo none)
  mkdir -p "$(dirname "$sf")"
  { if [ -f "$run/spawns.tsv" ]; then sed -n 's/^SPAWN//p' "$run/spawns.tsv" | cut -f4- | tr '\t' '\n'; elif [ "$lvl" = full ]; then paths "$run"; fi
    if [ -d "$SELF" ]; then find "$SELF" -type f ! -name '.sync-state*'; fi; } | sums_or_gone > "$run/new.tsv"
  if [ -f "$run/same.tsv" ]; then cat "$run/same.tsv"; fi | awk -F'\t' '!seen[$2]++' "$run/new.tsv" - > "$run/files.tsv"
  cp "$run/files.tsv" "$sf.files"
  printf 'commit=%s\nsync_epoch=%s\nlevel=%s\ndepth=%s\nfull_audit_epoch=%s\n' "$commit" "$now" "$lvl" "$dep" "$fa" > "$sf"
  printf 'MARKED\t%s\tlevel=%s\tdepth=%s\n' "$sf" "$lvl" "$dep"
  drop_run "$run"
}

enter_root
case "$MODE" in
  inventory) do_inventory "$@" ;;
  init)     do_init ;;
  snapshot) do_snapshot "${1:-}" ;;
  changed)  do_changed "${1:-}" "${2:-}" "${3:-}" ;;
  docs)     do_docs "${1:-}" ;;
  select)   do_select "${1:-}" "${2:-}" ;;
  check)    do_check "$@" ;;
  copies)   do_copies "$@" ;;
  bounds)   do_bounds "${1:-}" ;;
  lost)     do_lost "${1:-}" ;;
  mark)     do_mark "${1:-}" "${2:-}" "${3:-}" ;;
  drop)     drop_run "${1:-}" ;;
  memory-dir) memory_dir ;;
  *) sed -n '2,3p' "$0" | sed 's/^# //'; exit 2 ;;
esac
