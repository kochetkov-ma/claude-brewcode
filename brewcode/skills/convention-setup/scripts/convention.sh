#!/usr/bin/env sh
# convention.sh <command>: facts, checks, writes and lifecycle of .claude/convention/; run it from the project root.
set -eu
LC_ALL=C; export LC_ALL

# Self-location: scripts/ -> convention-setup/ -> skills/ -> PLUGIN_ROOT. Correct in the dev checkout
# AND in the installed cache, so the version is read from the manifest and never hardcoded.
SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
PLUGIN_JSON="$SCRIPT_DIR/../../../.claude-plugin/plugin.json"
GENERATED_BY="brewcode:convention-setup"
RULE=".claude/rules/convention.md"
DIR=".claude/convention"
PARTS="$DIR/.parts"
DOCS="reference-patterns testing-conventions project-architecture"
LIMIT=12288
TAB=$(printf '\t')
NL='
'

usage() {
  cat <<'USAGE'
Usage: convention.sh <command>
  status              state of the documents and of what loads them, as JSON
  facts [--paths a,b] [--since YYYY-MM-DD]   what to read, per worker; writes nothing
  build [--fresh]     .parts/<doc>.<n>.md -> documents, then cite; an existing document only grows
                      --fresh replaces ours and renames a hand-written one to <doc>-own.md
  cite [doc]          check every `path` and `path::symbol`; rc 1 = DEAD or NOSYM rows
  row <doc> <line>    stdin replaces that line, empty stdin deletes it
  install             stamps, plus the loading rule when no CLAUDE.md or AGENTS.md names the folder
  upgrade             stamps, then cite; touches no row
  enable | disable    restore or park the loading rule
  uninstall | purge   remove the loading rule | also the three documents
  put <path>          stdin -> .claude/convention/, .claude/rules/ or .claude/reports/
USAGE
  exit 2
}

err() { printf '%s\n' "$*" >&2; }

HAS_JQ=false
command -v jq >/dev/null 2>&1 && HAS_JQ=true

temp_dir() {
  T=$(mktemp -d "${TMPDIR:-/tmp}/convention.XXXXXX")
  trap 'rm -rf "$T"' EXIT
  trap 'exit 130' HUP INT TERM
}

in_git() { git rev-parse --is-inside-work-tree >/dev/null 2>&1; }

# $T/all = tracked and untracked files that exist, without git a walk. Names git has to quote are left out.
project_files() {
  : >"$T/all"
  if in_git; then
    git -c core.quotePath=off ls-files -co --exclude-standard >"$T/raw" || { err "git ls-files failed"; return 1; }
    { sort -u "$T/raw"; git -c core.quotePath=off ls-files -d | sort -u; } | sort | uniq -u | sed '/^"/d' >"$T/all"
  fi
  [ -s "$T/all" ] || find . \( -name .git -o -name node_modules -o -name target -o -name build -o -name dist \
    -o -name vendor -o -name __pycache__ -o -name .venv -o -name venv \) -prune -o -type f -print | sed 's|^\./||' | sort >"$T/all"
}

facts() {
  _paths='' _since=''
  while [ $# -gt 0 ]; do
    [ -n "${2:-}" ] || { err "facts: $1 needs a value"; return 2; }
    case "$1" in
      --paths) _paths=$2 ;;
      --since) _since=$2 ;;
      *) err "facts: unknown option $1"; return 2 ;;
    esac
    shift 2
  done
  temp_dir
  project_files
  : >"$T/churn"; : >"$T/changed"
  printf '%s\n' "$_paths" | tr ',' '\n' | sed -e 's/^ *//' -e 's/ *$//' -e 's|^\./||' -e 's|/*$||' -e '/^$/d' >"$T/paths"
  while IFS= read -r _p; do
    [ -e "$_p" ] || { err "facts: path not found: $_p"; return 1; }
  done <"$T/paths"
  if [ -n "$_since" ]; then
    case "$_since" in [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;; *) err "facts: --since wants YYYY-MM-DD"; return 2 ;; esac
    in_git || { err "facts: --since needs a git work tree"; return 1; }
    { git -c core.quotePath=off log --since="$_since 00:00:00" --relative --name-only --pretty=format: -- . 2>/dev/null || true
      git -c core.quotePath=off diff --relative --name-only HEAD 2>/dev/null || true
      git -c core.quotePath=off ls-files -o --exclude-standard; } | sort -u >"$T/changed"
  fi
  # Churn: commits of 12 months per file; a commit with more than 40 files says nothing about one of them.
  if in_git; then
    { git -c core.quotePath=off log --since=12.months --no-merges --relative --name-only --pretty=format:@ -- . 2>/dev/null || true; } | awk '
      function add(   i) { if (n <= 40) for (i = 1; i <= n; i++) c[f[i]]++; n = 0 }
      $0 == "@" { add(); all++; next }
      NF { f[++n] = $0 }
      END { add(); print (all + 0) "\t@"; for (k in c) print c[k] "\t" k }' >"$T/churn"
  fi
  awk '/(^|\/)(\.|(node_modules|vendor|third_party|dist|build|target|generated|__pycache__|venv|site-packages)\/)/ { next }
    /\.min\.|\.generated\.|\.gen\.|_pb2(_grpc)?\.py$|\.pb\.(go|cc|h)$|\.g\.dart$|\.d\.ts$/ { next }
    /\.(java|kts?|groovy|scala|clj|[cm]?[jt]sx?|vue|svelte|astro|py|go|rs|cs|fs|rb|exs?|php|swift|mm?|c|cc|cpp|cxx|h|hpp|dart|lua|hs|sql|sh|bash)$/' "$T/all" | while IFS= read -r _p; do
    if [ -f "$_p" ] && [ -r "$_p" ]; then printf '%s\n' "$_p"; fi
  done >"$T/src"
  # Sizes are paired by order: macOS wc prints ? for letters outside ASCII.
  tr '\n' '\0' <"$T/src" | xargs -0 wc -c 2>/dev/null | awk 'NF > 1 && !(NF == 2 && $2 == "total") { print $1 }' >"$T/bytes"
  [ $(($(wc -l <"$T/bytes"))) -eq $(($(wc -l <"$T/src"))) ] || { err "facts: file sizes are incomplete"; return 3; }
  paste "$T/bytes" "$T/src" >"$T/size"
  # Fan-in: files whose import-like lines hold the stem of the file as a word; files with the same stem share it.
  tr '\n' '\0' <"$T/src" | xargs -0 grep -IHE \
    '^[[:space:]]*(import|from|use|using|require|require_relative|include|source|alias|\.)[[:space:](]|^#[[:space:]]*include|(require|import)\(|from ["'\'']' 2>/dev/null | awk '
    { i = index($0, ":"); f = substr($0, 1, i - 1); s = w = substr($0, i + 1)
      gsub(/[^A-Za-z0-9_-]+/, " ", s); gsub(/[^A-Za-z0-9_.-]+/, " ", w)
      n = split(s " " w, a, " ")
      for (j = 1; j <= n; j++) if (!((f, a[j]) in seen)) { seen[f, a[j]] = 1; c[a[j]]++ } }
    END { for (k in c) print c[k] "\t" k }' >"$T/fanin"
  # One line per file: group, folder weight, folder, score, path, churn, fan-in, bytes. Groups: 1 all, 2 code, 3 other code, 4 tests.
  awk -F'\t' -v T="$T" -v since="$_since" '
    function load(name, into,   l, i) {
      while ((getline l < (T "/" name)) > 0) { i = index(l, "\t"); into[substr(l, i + 1)] = substr(l, 1, i - 1) }
      close(T "/" name)
    }
    BEGIN { load("churn", ch); load("fanin", im); load("changed", cg); load("paths", pa); for (p in pa) scoped = 1 }
    {
      f = $2; n = split(f, c, "/"); b = c[n]; stem = b; sub(/\.[^.]*$/, "", stem); same[stem]++
      if (since != "" && !(f in cg)) next
      if (scoped) { in_scope = 0; for (p in pa) if (p == "." || f == p || index(f, p "/") == 1) in_scope = 1; if (!in_scope) next }
      i = ++total; F[i] = f; Q[i] = stem; Z[i] = $1; C[i] = ch[f] + 0
      D[i] = n > 1 ? substr(f, 1, length(f) - length(b) - 1) : "."
      M[i] = n > 2 ? c[1] "/" c[2] : D[i]
      X[i] = f ~ /(^|\/)([a-z]+Test|tests?|__tests__|specs?|e2e[^\/]*)\// || b ~ /(Tests?|Spec|IT)\.[a-z]+$|[._](test|spec)\.|^(test_|conftest\.)/
      if (X[i]) tests++; else cnt[M[i]]++
    }
    END {
      size = total <= 200 ? "small" : total <= 1500 ? "medium" : "large"
      print "SIZE " size " src=" (total + 0) " test=" (tests + 0) " commits12m=" (ch["@"] + 0) > (T "/head")
      for (m in cnt) if (cnt[m] > most || (cnt[m] == most && m < big)) { most = cnt[m]; big = m }
      for (i = 1; i <= total; i++) {
        N[i] = Q[i] ~ /^(index|__init__|mod|main)$/ ? 0 : int(im[Q[i]] / same[Q[i]]); if (N[i] > 60) N[i] = 60
        S[i] = Z[i] < 300 ? 0 : (log(1 + C[i]) + 1.2 * log(1 + N[i])) / (Z[i] > 30000 ? 2 : 1)
        G[i] = size == "small" ? 1 : X[i] ? 4 : (size == "medium" || M[i] == big) ? 2 : 3
        W[G[i], D[i]] += S[i]
      }
      for (i = 1; i <= total; i++) printf "%d\t%.4f\t%s\t%.4f\t%s\t%d\t%d\t%d\n", G[i], W[G[i], D[i]], D[i], S[i], F[i], C[i], N[i], Z[i]
    }' "$T/size" >"$T/scored"
  cat "$T/head"
  awk -F/ '{ print NF "\t" $0 }' "$T/all" | sort -t "$TAB" -k1,1n -k2 | cut -f2- | awk '
    function add(k) { if (++n[k] <= 30) L[k] = L[k] " " $0 }
    function show(k) { print k L[k] (n[k] > 30 ? " +" (n[k] - 30) : "") }
    /(^|\/)(node_modules|vendor|third_party|dist|build|target)\// { next }
    { b = $0; sub(/.*\//, "", b) }
    b ~ /^(pom\.xml|(build|settings)\.gradle(\.kts)?|libs\.versions\.toml|package\.json|go\.mod|Cargo\.toml|pyproject\.toml|setup\.py|requirements\.txt|mix\.exs|Gemfile|composer\.json|build\.sbt|Package\.swift|pubspec\.yaml|CMakeLists\.txt|Makefile|justfile|.*\.(sln|csproj))$/ { add("BUILD") }
    b ~ /^(\.editorconfig|\.?prettier(rc|\.config).*|\.?eslint(rc|\.config).*|biome\.jsonc?|\.?stylelint(rc|\.config).*|tsconfig\.json|\.?ruff\.toml|\.flake8|\.?mypy\.ini|\.pylintrc|tox\.ini|setup\.cfg|\.golangci\..*|\.?rustfmt\.toml|\.?clippy\.toml|\.rubocop\.yml|checkstyle.*\.xml|detekt.*\.yml|\.scalafmt\.conf|\.clang-(format|tidy)|\.swiftlint\.yml|phpstan\.neon.*|phpcs\.xml.*|\.shellcheckrc|\.pre-commit-config\.yaml|lefthook\.yml)$/ { add("ENFORCED") }
    b == "pyproject.toml" { while ((getline l < $0) > 0) if (l ~ /^\[tool\.(ruff|black|mypy|isort|pylint|pyright)/) { add("ENFORCED"); break } close($0) }
    END { show("BUILD"); show("ENFORCED") }'
  { grep -E '(^|/)(CLAUDE|AGENTS)\.md$' "$T/all" || true
    for _f in CLAUDE.md .claude/CLAUDE.md AGENTS.md; do [ ! -f "$_f" ] || echo "$_f"; done
    [ ! -d .claude/rules ] || find -H .claude/rules -name '*.md' ! -name convention.md
  } | sort -u | awk '{ s = s " " $0 } END { print "STATED" s }'
  for _doc in $DOCS; do
    [ ! -e "$DIR/$_doc.md" ] || owned_doc "$DIR/$_doc.md" || echo "OWN $DIR/$_doc.md is hand-written"
  done
  sort -t "$TAB" -k1,1n -k3,3 -k4,4nr -k5,5 "$T/scored" |
    awk -F'\t' '{ k = $1 FS $3; if (k != last) { r = 0; last = k } if (++r <= 3) print r "\t" $0 }' |
    sort -t "$TAB" -k2,2n -k1,1n -k3,3nr -k6,6 | awk -F'\t' -v head="$(cat "$T/head")" '
      BEGIN { code = "reference-patterns,project-architecture"; tests = "testing-conventions"
        doc[1] = head ~ / test=0 / ? code : "reference-patterns," tests ",project-architecture"; doc[2] = doc[3] = code; doc[4] = tests }
      $2 != group { group = $2; files = bytes = 0; print "WORKER " (++w) " docs=" doc[group] }
      { b = $9 > 30000 ? 30000 : $9 }
      files < 20 && bytes + b <= 200000 { files++; bytes += b; print "  " $6 " churn=" $7 " fanin=" $8 " bytes=" $9 }' >"$T/plan"
  # An empty plan is an answer only when there was nothing to rank.
  if [ -s "$T/scored" ] && [ ! -s "$T/plan" ]; then err "facts: a tool failed, no plan"; return 3; fi
  cat "$T/plan"
}

doc_name() {
  case "${1%.md}" in
    reference-patterns|testing-conventions|project-architecture) printf '%s' "${1%.md}" ;;
    *) err "unknown document '$1': reference-patterns, testing-conventions or project-architecture"; return 2 ;;
  esac
}

# Checks the citations of the documents in $2 (default all) -> $T/cite. $1 = "<doc>=<line> ...": this build wrote from there on,
# and only there a line without a citation is reported; without $1 every table row without one is.
check_cites() {
  _from=$1; _docs=${2:-$DOCS}
  set --
  for _doc in $_docs; do [ ! -f "$DIR/$_doc.md" ] || set -- "$@" "$DIR/$_doc.md"; done
  [ $# -gt 0 ] || { err "no convention document in $DIR"; return 1; }
  project_files || return 1
  # Paths that exist as written, git-ignored ones and folders included; an ignored one may be absent in a clone.
  { grep -ho '`[^`]*`' "$@" || true; } | tr -d '`' | sed -e 's/::.*//' -e 's/:[0-9][0-9-]*$//' | sort -u | while IFS= read -r _p; do
    case "$_p" in ''|/*|'~'*|*..*) continue ;; esac
    if [ -f "$_p" ]; then printf '%s\n' "$_p"
    elif [ -d "$_p" ]; then case "$_p" in */*) printf '%s/\n' "${_p%/}" ;; esac
    else printf '%s\n' "$_p" >&3
    fi
  done >"$T/disk" 3>"$T/absent"
  if in_git; then grep -E '^[A-Za-z0-9_.@+/-]*[/.][A-Za-z0-9_.@+/-]*$' "$T/absent" | git check-ignore --stdin >>"$T/disk" 2>/dev/null || true; fi
  awk -v T="$T" -v from="$_from" '
    # Real path of a cited one: as written, else the file or folder that ends with it (many = how many do); "" = none, "?" = no citation.
    function resolve(t,   dir, n, p, c, m, j, hit) {
      many = 0
      if (t in disk) return t
      if ((t "/") in disk) return t "/"
      if (t !~ /^[A-Za-z0-9_.@+-]+(\/[A-Za-z0-9_.@+-]+)*\/?$/ || t ~ /\.\.|(^|\/)\.[a-z]+$/) return "?"
      if (t !~ EXT && !(t ~ /\/.*\.(c|h|mm?)$/) && !(t ~ /\/.*\/$/)) return "?"
      dir = sub(/\/$/, "", t); n = split(t, p, "/"); n = p[n] (dir ? "/" : "")
      m = n in base ? split(base[n], c, "\n") : 0
      for (j = 2; j <= m; j++) if (c[j] == t || substr(c[j], length(c[j]) - length(t)) == "/" t) { many++; hit = c[j] }
      return many ? hit (dir ? "/" : "") : ""
    }
    function at_word(s, w,   i, o) {
      for (o = 0; (i = index(substr(s, o + 1), w)) > 0; o = i) {
        i += o
        if ((i == 1 || substr(s, i - 1, 1) !~ /[A-Za-z0-9_]/) && substr(s, i + length(w), 1) !~ /[A-Za-z0-9_]/) return i
      }
      return 0
    }
    # First line from `after` on that defines the word, else the first that mentions it.
    function find(path, w, after,   l, no, i, first, def, before) {
      while (!def && (getline l < path) > 0) {
        if (++no < after || !(i = at_word(l, w))) continue
        if (!first) first = no
        before = tolower(substr(l, 1, i - 1))
        if (before ~ /(^|[^a-z0-9_])(class|interface|enum|record|struct|trait|object|type|def|func|function\*?|fn|fun|const|let|var|val|module|namespace|table|view|exists|define)[ \t]+$/ ||
            before ~ /^[ \t]*(func[ \t]*\([^)]*\)|(public|private|protected|internal|static|abstract|final|override|async|suspend|export)[ \t][^=(]*)[ \t]*$/ ||
            (before ~ /^[-" \t\047]*$/ && substr(l, i + length(w)) ~ /^["\047]?[ \t]*[:=({]/)) def = no
      }
      close(path)
      return def ? def : first + 0
    }
    # `A.b()` = b from the line of A on, else anywhere; 0 = a word of it is not in the file.
    function locate(path, sym,   n, p, k, at, prev) {
      sub(/\(.*/, "", sym); n = split(sym, p, /[.#:]+/)
      for (k = 1; k <= n; k++) if (p[k] != "") {
        prev = at; at = find(path, p[k], prev)
        if (!at && prev) at = find(path, p[k], 0)
        if (!at) return 0
      }
      return at + 0
    }
    function flush() { if (pend) { print "NOCITE " doc ":" pend; nocite++ } pend = 0 }
    BEGIN {
      EXT = "\\.(java|kts?|groovy|gradle|scala|clj|[cm]?[jt]sx?|vue|svelte|astro|py|go|rs|cs|fs|rb|exs?|php|swift|cc|cpp|hpp|dart|lua|hs|sql|sh|bash|ya?ml|json|toml|mdx?|s?css|html|xml|properties|conf|cfg|ini|proto|graphql|tf|template)$"
      while ((getline l < (T "/disk")) > 0) disk[l] = 1
      while ((getline l < (T "/all")) > 0) {
        n = split(l, p, "/"); base[p[n]] = base[p[n]] "\n" l
        while (sub(/\/[^\/]*$/, "", l) && !(l in dirs)) { dirs[l] = 1; b = l; sub(/.*\//, "", b); base[b "/"] = base[b "/"] "\n" l }
      }
    }
    FNR == 1 {
      flush(); fence = 0; start = 0; doc = FILENAME; sub(/.*\//, "", doc); sub(/\.md$/, "", doc)
      if (match(from, doc "=[0-9]+")) start = substr(from, RSTART + length(doc) + 1, RLENGTH - length(doc) - 1) + 0
    }
    /^[ \t]*```/ { fence = !fence; next }
    fence { next }
    {
      row = /^[ \t]*\|/
      if (row && /^[ \t]*\|[ \t:|-]*-[ \t:|-]*$/) { pend = 0; next }
      flush(); cited = 0; s = $0
      while (match(s, /`[^`]+`/)) {
        t = substr(s, RSTART + 1, RLENGTH - 2); s = substr(s, RSTART + RLENGTH); sym = ""
        if ((i = index(t, "::")) > 0) { sym = substr(t, i + 2); t = substr(t, 1, i - 1) }
        sub(/:[0-9]+(-[0-9]+)?$/, "", t)
        hit = resolve(t)
        if (hit == "?") continue
        if (sym ~ /[*{}<>]/) sym = ""
        cited = 1; where = doc ":" FNR; fresh = start && FNR >= start
        if (hit == "" || (many > 1 && fresh)) { print "DEAD " where " " t (many ? " (" many " files, write the full path)" : ""); dead++ }
        else if (many > 1) { print "OK " where " " t " (" many " files)"; ok++ }
        else if (hit ~ /\/$/) { print "OK " where " " hit; ok++ }
        else if (sym == "") { print "OK " where " " hit ":1"; ok++ }
        else if ((at = locate(hit, sym)) > 0) { print "OK " where " " hit ":" at; ok++ }
        else { print "NOSYM " where " " hit "::" sym; nosym++ }
      }
      if (!cited && (from == "" ? row : (start && FNR >= start && NF && !/^#/))) pend = FNR
    }
    END { flush(); print "CITED ok=" (ok + 0) " dead=" (dead + 0) " nosym=" (nosym + 0) " nocite=" (nocite + 0) }
  ' "$@" >"$T/cite" || { err "citation check crashed: awk rc $?"; return 3; }
}

cite() {
  _one=''
  [ $# -eq 0 ] || _one=$(doc_name "$1")
  temp_dir
  check_cites '' "$_one"
  cat "$T/cite"
  tail -n 1 "$T/cite" | grep -q ' dead=0 nosym=0 '
}

# Joins parts: same-named sections merge, a line its section already has is dropped (table heads). $1 = heading marks.
join_parts() {
  _marks=$1; shift
  awk -v marks="$_marks" '
    function section(name) { if (!(name in id)) { id[name] = ++n; head[n] = name } cur = id[name] }
    FNR == 1 { section("") }
    /^# / || /^[ \t]*$/ { next }
    /^##+ / { sub(/^#+ +/, ""); section($0); next }
    !((cur, $0) in seen) { seen[cur, $0] = 1; line[cur, ++cnt[cur]] = $0 }
    END { for (i = 1; i <= n; i++) if (cnt[i]) {
      print ""; if (head[i] != "") print marks " " head[i] "\n"
      for (j = 1; j <= cnt[i]; j++) print line[i, j]
    } }' "$@"
}

build() {
  _fresh=false
  case "${1:-}" in '') ;; --fresh) _fresh=true ;; *) err "build: unknown option $1"; return 2 ;; esac
  for _f in "$PARTS"/*; do
    case "${_f##*/}" in
      reference-patterns.[0-9].md|testing-conventions.[0-9].md|project-architecture.[0-9].md) ;;
      *) err "build: not a part of a document: $_f, nothing written"; return 1 ;;
    esac
  done
  for _doc in $DOCS; do
    _f="$DIR/$_doc.md"
    if [ ! -e "$_f" ] || owned_doc "$_f"; then continue; fi
    $_fresh || { err "build: $_f is hand-written, nothing written; --fresh renames it to $_doc-own.md"; return 1; }
    [ ! -e "$DIR/$_doc-own.md" ] || { err "build: $DIR/$_doc-own.md exists, nothing written"; return 1; }
  done
  _pv=$(plugin_version); _cv=$(content_version); _today=$(date +%F); _marked='' _big=''
  temp_dir
  for _doc in $DOCS; do
    _f="$DIR/$_doc.md" _old=0
    set -- "$PARTS/$_doc".[0-9].md
    if [ -e "$_f" ] && ! owned_doc "$_f"; then mv "$_f" "$DIR/$_doc-own.md"; echo "RENAMED $_f to $_doc-own.md"; fi
    if [ -e "$_f" ] && [ ! -f "$1" ]; then echo "KEPT $_doc: no part written"; continue; fi
    if [ -e "$_f" ] && ! $_fresh; then
      _old=$(($(wc -c <"$_f")))
      stamped "$_f" "$_today" >"$T/doc"
      _marked="$_marked $_doc=$(($(wc -l <"$T/doc") + 1))"
      { echo; echo "## Added $_today"; join_parts '###' "$@"; } >"$T/new"
      cat "$T/new" >>"$T/doc"
    else
      case "$_doc" in reference-*) _title="Reference patterns" ;; testing-*) _title="Testing conventions" ;; *) _title="Project architecture" ;; esac
      { echo ---; echo ---; echo "# $_title"; } >"$T/new"
      stamped "$T/new" "$_today" >"$T/doc"
      if [ -f "$1" ]; then
        _marked="$_marked $_doc=$(($(wc -l <"$T/doc") + 1))"
        join_parts '##' "$@" >"$T/new"
        cat "$T/new" >>"$T/doc"
      else
        printf '\nNothing beyond CLAUDE.md and the rules.\n' >>"$T/doc"
        echo "EMPTY $_doc: no part written"
      fi
    fi
    put_file "$_f" <"$T/doc"
    _new=$(($(wc -c <"$_f")))
    if [ "$_new" -gt "$LIMIT" ] && [ "$_old" -le "$LIMIT" ]; then _big="${_big}BIG $_doc $_new bytes, limit $LIMIT$NL"; fi
  done
  rm -rf "$PARTS"
  check_cites "${_marked:-none}"
  sed '/^OK /d' "$T/cite"
  printf '%s' "$_big"
  [ -z "$_big" ] && tail -n 1 "$T/cite" | grep -q ' dead=0 nosym=0 nocite=0$'
}

row() {
  _doc=$(doc_name "${1:-}"); _f="$DIR/$_doc.md"; _n=${2:-}
  case "$_n" in ''|*[!0-9]*) err "row: line number expected"; return 2 ;; esac
  owned_doc "$_f" || { err "row: $_f is missing or hand-written"; return 1; }
  _text=$(cat)
  case "$_text" in *"$NL"*) err "row: one line expected, nothing written"; return 2 ;; esac
  _body=$(awk 'NR > 1 && $0 == "---" { print NR; exit }' "$_f")
  if [ "$_n" -le "${_body:-0}" ] || [ "$_n" -gt $(($(wc -l <"$_f"))) ]; then err "row: $_doc has no text line $_n"; return 1; fi
  temp_dir
  echo "$_doc:$_n"
  sed -n "${_n}s/^/- /p" "$_f"
  TEXT=$_text awk -v n="$_n" 'NR != n { print; next } ENVIRON["TEXT"] != "" { print ENVIRON["TEXT"] }' "$_f" >"$T/doc"
  put_file "$_f" <"$T/doc" >/dev/null
  printf '+ %s\n' "${_text:-(deleted)}"
}

plugin_version() {
  v=""
  if [ -f "$PLUGIN_JSON" ]; then
    if $HAS_JQ; then
      v=$(jq -r '.version // empty' "$PLUGIN_JSON" 2>/dev/null || true)
    else
      v=$(sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$PLUGIN_JSON" 2>/dev/null | head -1 || true)
    fi
  fi
  case "$v" in
    [0-9]*.[0-9]*.[0-9]*) printf '%s' "$v"; return 0 ;;
  esac
  # HARD FAIL, never a placeholder: `unknown` evades setup-status PLACEHLD (no `{}<>`) -> `sort -V` prints `AHEAD unknown > X.Y.Z`.
  # Manifest ships in dev checkout and cache alike: unreadable = broken install, stop before anything is stamped.
  err "❌ cannot resolve the plugin version (X.Y.Z) from $PLUGIN_JSON - refusing to stamp an artifact with a fake version"
  return 1
}

content_version() {
  _cv=$(sed -n 's/.*content_version=\([0-9][0-9.]*\).*/\1/p' "$SCRIPT_DIR/../SKILL.md" | head -1)
  [ -n "$_cv" ] || { err "Missing convention-setup content_version stamp"; return 1; }
  printf '%s' "$_cv"
}

owned_rule() {
  grep -q '^generated_by: "brewcode:convention-setup"$' "$1" || {
    err "Refusing to modify unowned loading rule: $1"; return 1;
  }
}

owned_doc() { [ -f "$1" ] && sed -n '1,40p' "$1" | grep -Eq '^generated_by: "?brewcode:convention(-setup)?"?$'; }

rule_path() {
  if [ -f "$RULE" ] && [ -f "$RULE.disabled" ]; then
    err "Both live and disabled loading rules exist; resolve the collision first"; return 1
  fi
  if [ -f "$RULE" ]; then printf '%s' "$RULE"
  elif [ -f "$RULE.disabled" ]; then printf '%s' "$RULE.disabled"
  fi
}

named_in_memory() { grep -qs '\.claude/convention/' CLAUDE.md .claude/CLAUDE.md AGENTS.md; }

status_convention() {
  _rule=$(rule_path) || return 1
  _loader=none
  case "$_rule" in
    "$RULE") _loader=rule ;;
    ?*) _loader=disabled ;;
    *) if named_in_memory; then _loader=claude-md; fi ;;
  esac
  _docs=0 _owned=0 _hand=false _state=missing
  for _f in "$DIR"/*.md; do
    [ -f "$_f" ] || continue
    _docs=$((_docs + 1))
    if owned_doc "$_f"; then _owned=$((_owned + 1)); fi
  done
  if [ -n "$_rule" ]; then owned_rule "$_rule" || return 1; fi
  if [ -z "$_rule" ] && [ "$_owned" -eq 0 ]; then
    if [ "$_docs" -gt 0 ]; then _hand=true; fi
  elif [ "$_loader" = disabled ]; then _state=disabled
  elif [ "$_loader" = none ] || ! check_docs 2>/dev/null; then _state=partial
  else
    _state=installed
    _want=$(content_version) || return 1
    for _f in $_rule "$DIR/reference-patterns.md" "$DIR/testing-conventions.md" "$DIR/project-architecture.md"; do
      grep -qx "content_version: \"$_want\"" "$_f" || _state=stale
    done
  fi
  printf '{"state":"%s","rule":"%s","docs":%s,"owned_docs":%s,"hand_written":%s,"loader":"%s"}\n' \
    "$_state" "$_rule" "$_docs" "$_owned" "$_hand" "$_loader"
}

# Prints $1 with version and content_version refreshed and missing keys added; last_updated moves only to a date in $2.
stamped() {
  awk -v version="$_pv" -v content="$_cv" -v by="$GENERATED_BY" -v day="${2:-}" -v today="$(date +%F)" '
    function put(k) { print k ": " (k == "doc_type" ? "llm" : "\"" val[k] "\""); done[k] = 1 }
    BEGIN {
      n = split("doc_type version content_version generated_by last_updated", key, " ")
      val["doc_type"] = "llm"; val["version"] = version; val["content_version"] = content; val["generated_by"] = by
      val["last_updated"] = day == "" ? today : day
    }
    NR == 1 { fm = $0 == "---"; print; next }
    fm && $0 == "---" { for (i = 1; i <= n; i++) if (!(key[i] in done)) put(key[i]); fm = 0 }
    fm {
      k = $0; sub(/:.*/, "", k)
      if (k == "last_updated" && day == "" && match($0, /[0-9]+-[0-9]+-[0-9]+/)) val[k] = substr($0, RSTART, RLENGTH)
      if (k in val) { put(k); next }
    }
    { print }' "$1"
}

restamp() {
  _pv=$(plugin_version) || return 1
  _cv=$(content_version) || return 1
  for _f in "$@"; do
    stamped "$_f" >"$T/doc" || return 1
    cmp -s "$T/doc" "$_f" && continue
    cat "$T/doc" >"$_f" || return 1
    echo "STAMP $_f"
  done
}

check_docs() {
  _bad=0
  for _doc in $DOCS; do
    [ -f "$DIR/$_doc.md" ] || err "Missing $DIR/$_doc.md; run convention-setup install"
    check_doc "$DIR/$_doc.md" || _bad=1
  done
  return "$_bad"
}

install_loading_rule() {
  check_docs
  _rule=$(rule_path)
  temp_dir
  if [ -n "$_rule" ]; then
    owned_rule "$_rule"
    restamp "$_rule"
  elif ! named_in_memory; then
    _pv=$(plugin_version); _cv=$(content_version)
    mkdir -p .claude/rules
    cat >"$RULE" <<EOF
---
doc_type: llm
version: "$_pv"
content_version: "$_cv"
generated_by: "$GENERATED_BY"
last_updated: "$(date +%F)"
---
# Project conventions

Before writing or reviewing code, read the matching \`.claude/convention/\` document: \`reference-patterns.md\` (what to copy), \`testing-conventions.md\` (tests), \`project-architecture.md\` (where things live). On a conflict the project rule wins; say so.
EOF
  fi
  status_convention
}

upgrade_convention() {
  _rule=$(rule_path)
  if [ -n "$_rule" ]; then owned_rule "$_rule"; fi
  for _doc in $DOCS; do
    owned_doc "$DIR/$_doc.md" || { err "$DIR/$_doc.md is missing or hand-written, nothing written; run convention-setup install"; return 1; }
  done
  temp_dir
  # shellcheck disable=SC2086
  restamp $_rule "$DIR/reference-patterns.md" "$DIR/testing-conventions.md" "$DIR/project-architecture.md"
  status_convention
  if [ -n "$_rule" ] && named_in_memory; then
    echo "LOADER duplicate: CLAUDE.md already names .claude/convention/, 'uninstall' removes the rule"
  fi
  echo "SINCE $(sed -n 's/^last_updated: "\(.*\)"$/\1/p' "$DIR/reference-patterns.md" "$DIR/testing-conventions.md" "$DIR/project-architecture.md" | sort | head -1)"
  check_cites ''
  grep -E '^(DEAD|NOSYM|CITED) ' "$T/cite"
}

toggle_convention() {
  _rule=$(rule_path) || return 1
  [ -n "$_rule" ] || { err "No loading rule installed; run convention-setup install"; return 1; }
  owned_rule "$_rule" || return 1
  _target="$RULE"
  [ "$1" != disable ] || _target="$RULE.disabled"
  [ "$_rule" = "$_target" ] || mv "$_rule" "$_target"
  status_convention
}

remove_convention() {
  _rule=$(rule_path) || return 1
  if [ -n "$_rule" ]; then owned_rule "$_rule" || return 1; fi
  if [ "$1" = purge ]; then
    for _doc in reference-patterns testing-conventions project-architecture; do
      _file=".claude/convention/$_doc.md"
      [ -f "$_file" ] || continue
      # Legacy generated docs belong to the same mechanism; other documents stay user-owned.
      grep -q '^generated_by: "brewcode:convention\(-setup\)\?"$' "$_file" || {
        err "Refusing to purge unowned document: $_file"; return 1;
      }
    done
    for _doc in reference-patterns testing-conventions project-architecture; do
      rm -f ".claude/convention/$_doc.md"
    done
    rmdir .claude/convention 2>/dev/null || true
  fi
  [ -z "$_rule" ] || rm -f "$_rule"
  status_convention
}

# A convention doc counts as present only when it also carries the standard metadata: a doc with
# no stamp cannot be aged against the running plugin, which is the whole point of `rules` mode.
check_doc() {
  [ -f "$1" ] || return 1
  awk '
    NR == 1 { if ($0 != "---") exit 1; next }
    $0 == "---" {
      closed = 1
      if (type && version && content && owner && updated) exit 0
      exit 1
    }
    /^doc_type: llm$/ { type = 1 }
    /^version: "[0-9]+\.[0-9]+\.[0-9]+"$/ { version = 1 }
    /^content_version: "[0-9]+\.[0-9]+\.[0-9]+"$/ { content = 1 }
    /^generated_by: "brewcode:convention-setup"$/ { owner = 1 }
    /^last_updated: "[0-9]+-[0-9]+-[0-9]+"$/ { updated = 1 }
    END { if (!(closed && type && version && content && owner && updated)) exit 1 }
  ' "$1" || { err "Invalid or legacy frontmatter in $1; regenerate with convention-setup upgrade"; return 1; }
  return 0
}

# put <path>: stdin -> owned file under .claude/. Write and Edit there ask in most modes, dontAsk and headless runs deny them.
put_file() {
  dst=${1:-}
  case "$dst" in "$PWD"/*) dst=${dst#"$PWD"/} ;; esac
  case "$dst" in
    *..*) err "put: '..' not allowed: $dst"; return 2 ;;
    .claude/convention/*.md|.claude/rules/*.md|.claude/reports/*) ;;
    *) err "put: not an owned path (.claude/convention/*.md, .claude/rules/*.md, .claude/reports/*): $dst"; return 2 ;;
  esac
  p=$dst
  while [ "$p" != . ]; do
    [ ! -L "$p" ] || { err "put: symbolic link in path: $p"; return 2; }
    p=$(dirname "$p")
  done
  mkdir -p "$(dirname "$dst")"
  tmp="$dst.put.$$"
  cat > "$tmp"
  [ -s "$tmp" ] || { rm -f "$tmp"; err "put: empty input, $dst left untouched"; return 2; }
  cat "$tmp" > "$dst"
  rm -f "$tmp"
  echo "PUT $dst $(wc -c < "$dst" | tr -d ' ') bytes"
}

case "${1:-}" in
  status) status_convention ;;
  facts|build|cite|row) "$@" ;;
  put) put_file "${2:-}" ;;
  install) install_loading_rule ;;
  upgrade) upgrade_convention ;;
  enable|disable)
    if [ ! -f "$RULE" ] && [ ! -f "$RULE.disabled" ] && named_in_memory; then echo "loading comes from CLAUDE.md, nothing to switch"
    else toggle_convention "$1"; fi ;;
  uninstall|purge) remove_convention "$1" ;;
  *) usage ;;
esac
