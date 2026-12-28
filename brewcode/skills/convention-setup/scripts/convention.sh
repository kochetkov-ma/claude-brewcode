#!/usr/bin/env sh
# convention.sh <command>: facts, checks, writes and lifecycle of .claude/convention/; run it from the project root.
set -eu
LC_ALL=C; export LC_ALL

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
PLUGIN_JSON="$SCRIPT_DIR/../../../.claude-plugin/plugin.json"
GENERATED_BY="brewcode:convention-setup"
RULE=".claude/rules/convention.md"
DIR=".claude/convention"
PARTS="$DIR/.parts"
DOCS="reference-patterns testing-conventions project-architecture"
FILES="$DIR/reference-patterns.md $DIR/testing-conventions.md $DIR/project-architecture.md"
LIMIT=12288
TAB=$(printf '\t')
NL='
'

usage() {
  cat <<'USAGE'
Usage: convention.sh status | install | upgrade | enable | disable | uninstall | purge
  facts [--restart] [--paths a,b] [--since YYYY-MM-DD]   what to read, per worker; --restart drops the parts of a stopped run
  build [doc..]         .parts/<doc>.<n>.md -> documents, then cite; an existing document only grows; [doc..] stay without rows
  cite                  checks every `path` and `path::symbol`, names a document over the limit; rc 1 = DEAD or NOSYM rows
  row <doc> <line>      stdin replaces that line, empty stdin deletes it
  put <path>            stdin -> .claude/convention/*.md or .claude/rules/*.md
  add <path>            the same, stdin goes behind the text of the file
USAGE
  exit 2
}

err() { printf '%s\n' "$*" >&2; }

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
  _paths='' _since='' _restart=''
  while [ $# -gt 0 ]; do
    if [ "$1" = --restart ]; then _restart=1; shift; continue; fi
    [ -n "${2:-}" ] || { err "facts: $1 needs a value"; return 2; }
    case "$1" in
      --paths) _paths=$2 ;;
      --since) _since=$2 ;;
      *) err "facts: unknown option $1"; return 2 ;;
    esac
    shift 2
  done
  no_links "$PARTS" || return 2 # else the first `put` refuses, after the workers have read everything
  no_handmade
  [ -z "$_restart" ] || rm -f "$PARTS"/*.md "$PARTS"/*.put.*
  for _p in "$PARTS"/*.md; do
    [ ! -e "$_p" ] || { err "facts: $_p belongs to a run that has not joined it: let that run end, or drop its parts with --restart"; return 1; }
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
    length($0) > 1000 { next } # minified: the substitutions below would take seconds per line
    { i = index($0, ":"); f = substr($0, 1, i - 1); s = w = substr($0, i + 1)
      gsub(/[^A-Za-z0-9_-]+/, " ", s); gsub(/[^A-Za-z0-9_.-]+/, " ", w)
      n = split(s " " w, a, " ")
      for (j = 1; j <= n; j++) if (!((f, a[j]) in seen)) { seen[f, a[j]] = 1; c[a[j]]++ } }
    END { for (k in c) print c[k] "\t" k }' >"$T/fanin"
  # One line per file: group, best score of its folder, folder, score, path, churn, fan-in, bytes. Groups: 1 all, 2 code, 3 other code, 4 tests.
  awk -F'\t' -v T="$T" -v since="$_since" '
    function load(name, into,   l, i) {
      while ((getline l < (T "/" name)) > 0) { i = index(l, "\t"); into[substr(l, i + 1)] = substr(l, 1, i - 1) }
      close(T "/" name)
    }
    BEGIN { load("churn", ch); load("fanin", im); load("changed", cg); load("paths", pa); for (p in pa) scoped = 1
      rated = ch["@"] + 0 && since == "" } # else no commit says nothing against a file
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
        S[i] = Z[i] < 300 ? 0 : (log(1 + (C[i] || rated ? C[i] : 1)) + 1.2 * log(1 + N[i])) / (Z[i] > 30000 ? 2 : 1)
        G[i] = size == "small" ? 1 : X[i] ? 4 : (size == "medium" || M[i] == big) ? 2 : 3
        if (S[i] > W[G[i], D[i]]) W[G[i], D[i]] = S[i]
      }
      for (i = 1; i <= total; i++) printf "%d\t%.4f\t%s\t%.4f\t%s\t%d\t%d\t%d\n", G[i], W[G[i], D[i]], D[i], S[i], F[i], C[i], N[i], Z[i]
    }' "$T/size" >"$T/scored"
  cat "$T/head"
  awk -F/ '{ print NF "\t" $0 }' "$T/all" | sort -t "$TAB" -k1,1n -k2 | cut -f2- | awk '
    function add() { if (++n <= 30) L = L " " $0 }
    /(^|\/)(node_modules|vendor|third_party|dist|build|target)\// { next }
    { b = $0; sub(/.*\//, "", b) }
    b ~ /^(\.editorconfig|\.?prettier(rc|\.config).*|\.?eslint(rc|\.config).*|biome\.jsonc?|\.?stylelint(rc|\.config).*|tsconfig\.json|\.?ruff\.toml|\.flake8|\.?mypy\.ini|\.pylintrc|tox\.ini|setup\.cfg|\.golangci\..*|\.?rustfmt\.toml|\.?clippy\.toml|\.rubocop\.yml|checkstyle.*\.xml|detekt.*\.yml|\.scalafmt\.conf|\.clang-(format|tidy)|\.swiftlint\.yml|phpstan\.neon.*|phpcs\.xml.*|\.shellcheckrc|\.pre-commit-config\.yaml|lefthook\.yml)$/ { add() }
    b == "pyproject.toml" { while ((getline l < $0) > 0) if (l ~ /^\[tool\.(ruff|black|mypy|isort|pylint|pyright)/) { add(); break } close($0) }
    END { print "ENFORCED" L (n > 30 ? " +" (n - 30) : "") }'
  # The best file of each folder, then the second ones, and so on; a file without a score only if its worker has no other.
  sort -t "$TAB" -k1,1n -k3,3 -k4,4nr -k5,5 "$T/scored" |
    awk -F'\t' '{ k = $1 FS $3; if (k != last) { r = 0; last = k } print ++r "\t" $0 }' |
    sort -t "$TAB" -k2,2n -k1,1n -k3,3nr -k6,6 | awk -F'\t' -v head="$(cat "$T/head")" '
      BEGIN { code = "reference-patterns,project-architecture"; tests = "testing-conventions"
        doc[1] = head ~ / test=0 / ? code : "reference-patterns," tests ",project-architecture"; doc[2] = doc[3] = code; doc[4] = tests }
      $2 != group { group = $2; files = bytes = 0; scored = $5 > 0; print "WORKER " (++w) " docs=" doc[group] }
      scored && !($5 > 0) { next }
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

# Checks the citations of the documents -> $T/cite. $1 = "<doc>=<line> ...": this build wrote from there on,
# and only there a line without a citation is reported; without $1 every table row without one is.
check_cites() {
  _from=$1
  set --
  for _doc in $DOCS; do [ ! -f "$DIR/$_doc.md" ] || set -- "$@" "$DIR/$_doc.md"; done
  [ $# -gt 0 ] || { err "no convention document in $DIR"; return 1; }
  project_files || return 1
  # Paths that exist as written, git-ignored ones and folders included; an ignored one may be absent in a clone.
  { grep -ho '`[^`]*`' "$@" || true; } | tr -d '`' | sed -e 's/::.*//' -e 's/:[0-9][0-9-]*$//' | sort -u | while IFS= read -r _p; do
    case "$_p" in ''|/*|'~'*|../*|*/../*|*/..) continue ;; esac
    if [ -f "$_p" ]; then printf '%s\n' "$_p"
    elif [ -d "$_p" ]; then case "$_p" in */*) printf '%s/\n' "${_p%/}" ;; esac
    else printf '%s\n' "$_p" >&3
    fi
  done >"$T/disk" 3>"$T/absent"
  # One call per path: `--stdin` stops at the first path inside a submodule.
  if in_git; then awk '/[\/.]/ && !/[^]A-Za-z0-9_.@+()$[\/\200-\377-]/' "$T/absent" | while IFS= read -r _p; do
    if git check-ignore -q -- "$_p" 2>/dev/null; then printf '%s\n' "$_p"; fi
  done >>"$T/disk"; fi
  awk -v T="$T" -v from="$_from" '
    function other_case(t) { return !(t in real) && (tolower(t) in low) ? low[tolower(t)] : "" }
    # Real path of a cited one: as written, else the file or folder that ends with it (many = how many do); "" = none, "?" = no citation.
    function resolve(t,   dir, n, p, c, m, j, hit) {
      many = 0
      if (t in disk && !other_case(t)) return t # macOS finds a file in any letters, Linux does not
      if ((t "/") in disk) return t "/"
      if (t !~ /^[]A-Za-z0-9_.@+()$[\200-\377-]+(\/[]A-Za-z0-9_.@+()$[\200-\377-]+)*\/?$/ || t ~ /\.\.\/|\/\.\.|(^|\/)\.[a-z]+$|^\$[A-Z]/) return "?"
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
        real[l] = 1; low[tolower(l)] = l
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
        if (hit == "" || (many > 1 && fresh)) { print "DEAD " where " " t (many ? " (" many " files, write the full path)" : other_case(t) ? " (is " other_case(t) ")" : ""); dead++ }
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
  temp_dir
  check_cites ''
  for _doc in $DOCS; do too_big "$_doc"; done
  cat "$T/cite"
  tail -n 1 "$T/cite" | grep -q ' dead=0 nosym=0 '
}

too_big() {
  [ -f "$DIR/$1.md" ] || return 0
  _bytes=$(($(wc -c <"$DIR/$1.md")))
  [ "$_bytes" -le "$LIMIT" ] || echo "BIG $1 $_bytes bytes, limit $LIMIT"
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

# The lines that a run wrote and nobody has verified: `unverified` holds document and number of its `## Added` block, 0 = before the first.
to_verify() {
  [ -f "$PARTS/unverified" ] || return 0
  sort -u "$PARTS/unverified" | while read -r _d _n; do
    [ ! -f "$DIR/$_d.md" ] || awk -v doc="$_d" -v n="$_n" '/^## Added / { c++ } c + 0 == n { if (!a) a = NR; b = NR }
      END { if (a) print "VERIFY " doc ": lines " a "-" b }' "$DIR/$_d.md"
  done
}

build() {
  no_links "$PARTS" || return 2
  _zero=' '
  for _doc in "$@"; do _zero="$_zero$(doc_name "$_doc") "; done
  for _doc in $DOCS; do
    set -- "$PARTS/$_doc".[0-9].md
    case "$_zero" in *" $_doc "*) continue ;; esac
    [ -e "$DIR/$_doc.md" ] || [ -f "$1" ] || { err "build: no part for $_doc, nothing written: its worker writes it again, or 'build $_doc' if nobody found a row"; return 1; }
  done
  for _f in "$PARTS"/*; do
    [ -e "$_f" ] || continue # no worker found a row
    case "${_f##*/}" in
      reference-patterns.[0-9].md|testing-conventions.[0-9].md|project-architecture.[0-9].md|*.put.*|unverified) ;;
      *) err "build: not a part of a document: $_f, nothing written"; return 1 ;;
    esac
  done
  no_handmade
  _pv=$(plugin_version); _cv=$(content_version); _today=$(date +%F); _marked=''
  temp_dir
  mkdir -p "$PARTS" # stays until install: rows not verified yet
  : >"$T/big"
  for _doc in $DOCS; do
    _f="$DIR/$_doc.md" _old=0
    set -- "$PARTS/$_doc".[0-9].md
    if [ -e "$_f" ] && [ ! -f "$1" ]; then echo "KEPT $_doc: no part written"; restamp "$_f"; continue; fi
    if [ -e "$_f" ]; then
      _old=$(($(wc -c <"$_f")))
      stamped "$_f" "$_today" >"$T/doc"
      _marked="$_marked $_doc=$(($(wc -l <"$T/doc") + 1))"
      { echo; echo "## Added $_today"; join_parts '###' "$@"; } >"$T/new"
      cat "$T/new" >>"$T/doc"
      echo "$_doc $(grep -c '^## Added ' "$T/doc")" >>"$PARTS/unverified"
    else
      case "$_doc" in reference-*) _title="Reference patterns" ;; testing-*) _title="Testing conventions" ;; *) _title="Project architecture" ;; esac
      { echo ---; echo ---; echo "# $_title"; } >"$T/new"
      stamped "$T/new" "$_today" >"$T/doc"
      if [ -f "$1" ]; then
        _marked="$_marked $_doc=$(($(wc -l <"$T/doc") + 1))"
        join_parts '##' "$@" >"$T/new"
        cat "$T/new" >>"$T/doc"
        echo "$_doc 0" >>"$PARTS/unverified"
      else
        printf '\nNo rows on %s.\n' "$_today" >>"$T/doc"
        echo "EMPTY $_doc: no part written"
      fi
    fi
    put_file "$_f" <"$T/doc"
    rm -f "$PARTS/$_doc".[0-9].md
    [ "$_old" -gt "$LIMIT" ] || too_big "$_doc" >>"$T/big"
  done
  to_verify
  check_cites "${_marked:-none}"
  sed '/^OK /d' "$T/cite"
  cat "$T/big"
  [ ! -s "$T/big" ] && tail -n 1 "$T/cite" | grep -q ' dead=0 nosym=0 nocite=0$'
}

row() {
  _doc=$(doc_name "${1:-}"); _f="$DIR/$_doc.md"; _n=${2:-}
  case "$_n" in ''|*[!0-9]*) err "row: line number expected"; return 2 ;; esac
  owned_doc "$_f" || { err "row: $_f is missing or hand-written"; return 1; }
  _text=$(cat)
  case "$_text" in *"$NL"*) err "row: one line expected, nothing written"; return 2 ;; esac
  _body=$(awk 'NR > 1 && $0 == "---" { print NR; exit }' "$_f")
  if [ "$_n" -le "${_body:-0}" ] || [ "$_n" -gt "$(awk 'END { print NR }' "$_f")" ]; then err "row: $_doc has no text line $_n"; return 1; fi
  temp_dir
  echo "$_doc:$_n"
  sed -n "${_n}s/^/- /p" "$_f"
  TEXT=$_text awk -v n="$_n" 'NR != n { print; next } ENVIRON["TEXT"] != "" { print ENVIRON["TEXT"] }' "$_f" >"$T/doc"
  put_file "$_f" <"$T/doc" >/dev/null
  printf '+ %s\n' "${_text:-(deleted)}"
}

plugin_version() {
  _v=$(sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([0-9]*\.[0-9]*\.[0-9]*\)".*/\1/p' "$PLUGIN_JSON" | head -1)
  [ -n "$_v" ] || { err "no version X.Y.Z in $PLUGIN_JSON: broken plugin install, nothing stamped"; return 1; }
  printf '%s' "$_v"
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

# A file of the user with one of our names stops every command that would write or delete it.
no_handmade() {
  for _f in $FILES; do
    [ ! -e "$_f" ] || owned_doc "$_f" || { err "$_f is hand-written, nothing changed: rename it first"; return 1; }
  done
}

need_docs() {
  for _f in $FILES; do
    owned_doc "$_f" || { err "$_f is missing or hand-written, nothing written: rename a hand-written one, then run convention-setup install"; return 1; }
  done
}

rule_path() {
  if [ -f "$RULE" ] && [ -f "$RULE.disabled" ]; then
    err "Both live and disabled loading rules exist; resolve the collision first"; return 1
  fi
  if [ -f "$RULE" ]; then printf '%s' "$RULE"
  elif [ -f "$RULE.disabled" ]; then printf '%s' "$RULE.disabled"
  fi
}

# CLAUDE.md loads the documents only if it names the folder and all three files.
named_in_memory() {
  for _name in $DIR/ reference-patterns.md testing-conventions.md project-architecture.md; do
    grep -qsF "$_name" CLAUDE.md .claude/CLAUDE.md || return 1
  done
}

status_convention() {
  _rule=$(rule_path) || return 1
  _loader=none _above=''
  case "$_rule" in
    "$RULE") _loader=rule ;;
    ?*) _loader=disabled ;;
    *) if named_in_memory; then _loader=claude-md; fi ;;
  esac
  _docs=0 _owned=0 _hand=false _state=missing
  for _f in $FILES; do # other files in the folder are the user's
    [ -f "$_f" ] || continue
    _docs=$((_docs + 1))
    if owned_doc "$_f"; then _owned=$((_owned + 1)); else _hand=true; fi
  done
  if [ -n "$_rule" ]; then owned_rule "$_rule" || return 1; fi
  if [ -z "$_rule" ] && [ "$_owned" -eq 0 ]; then above
  elif [ "$_loader" = disabled ]; then _state=disabled
  elif [ "$_loader" = none ] || ! need_docs 2>/dev/null; then _state=partial
  else
    _state=installed
    _want=$(content_version) || return 1
    for _f in $_rule $FILES; do
      grep -qx "content_version: \"$_want\"" "$_f" || _state=stale
    done
  fi
  printf '{"state":"%s","rule":"%s","docs":%s,"owned_docs":%s,"hand_written":%s,"loader":"%s"}\n' \
    "$_state" "$_rule" "$_docs" "$_owned" "$_hand" "$_loader"
  [ -z "$_above" ] || echo "ABOVE=$_above"
  if [ -d "$PARTS" ]; then echo "UNFINISHED: a run stopped before its rows were verified$(part_age)"; to_verify; fi
}

# Workers may still be writing in another session: only the age of the newest part tells.
part_age() {
  _f=$(ls -t "$PARTS"/*.md 2>/dev/null | head -1)
  [ -z "$_f" ] || echo "; newest part $((($(date +%s) - $(date -r "$_f" +%s)) / 60)) min old"
}

# Nothing here: _above = the nearest folder above, up to the Git top, that holds our documents. No `git` call: Git may refuse the folder.
above() {
  _d=$PWD _hit=''
  while [ ! -e "$_d/.git" ]; do
    [ "$_d" != / ] || return 0
    _d=$(dirname "$_d")
    if [ -z "$_hit" ] && owned_doc "$_d/$DIR/reference-patterns.md"; then _hit=$_d; fi
  done
  _above=$_hit
}

# Prints $1 with version and content_version refreshed and missing keys added; a last_updated stays, it belongs to the
# freshness check. $2 = day up to which the commits were read -> code_read; without it a document that has none gets its last_updated.
stamped() {
  awk -v version="$_pv" -v content="$_cv" -v by="$GENERATED_BY" -v read="${2:-}" -v dir="$DIR/" -v today="$(date +%F)" '
    function put(k) { print k ": " (k == "doc_type" ? "llm" : "\"" val[k] "\""); done[k] = 1 }
    BEGIN {
      n = split("doc_type version content_version generated_by last_updated" (read == "" ? "" : " code_read"), key, " ")
      val["doc_type"] = "llm"; val["version"] = version; val["content_version"] = content; val["generated_by"] = by
      val["last_updated"] = today; if (read != "") val["code_read"] = read
    }
    NR == 1 { fm = $0 == "---"; print; next }
    fm && $0 == "---" { for (i = 1; i <= n; i++) if (!(key[i] in done)) put(key[i])
      if (read == "" && old != "" && !has && index(FILENAME, dir) == 1) { val["code_read"] = old; put("code_read") }
      fm = 0 }
    fm {
      k = $0; sub(/:.*/, "", k)
      if (k == "last_updated") {
        if (!match($0, /[0-9]+-[0-9]+-[0-9]+/)) { done[k] = 1; print; next } # unreadable = overdue for the freshness check
        old = val[k] = substr($0, RSTART, RLENGTH)
      }
      if (k == "code_read") has = 1
      if (k in val) { put(k); next }
    }
    { print }' "$1"
}

# stdin -> $1 in one step: a kill leaves the old text or the new one. Mode and symbolic link stay. rc 2 = empty input.
save() {
  _to=$1
  while [ -L "$_to" ] && [ -e "$_to" ]; do
    _link=$(readlink "$_to")
    case "$_link" in /*) _to=$_link ;; *) _to=$(dirname "$_to")/$_link ;; esac
  done
  [ ! -d "$_to" ] || { err "$1 is a folder"; return 1; }
  _new="$_to.put.$$"
  if [ -f "$_to" ]; then cp -p "$_to" "$_new" || return 1; fi
  if cat >"$_new" && [ -s "$_new" ] && mv -f "$_new" "$_to"; then return 0; fi
  if [ -s "$_new" ]; then _failed=1; else _failed=2; fi
  rm -f "$_new"
  return "$_failed"
}

# The end of a run; a kill between `cp` and `mv` above leaves a *.put.<pid>.
end_run() {
  for _f in "$PARTS"/*.md; do [ ! -e "$_f" ] || echo "DROPPED ${_f##*/}: a stopped run never joined it, its code counts as unread"; done
  rm -rf "$PARTS"
  rm -f "$DIR"/*.md.put.[0-9]* .claude/rules/*.put.[0-9]* .claude/setup-skip.txt.put.[0-9]*
}

# Day up to which the commits were read for all documents: the oldest code_read, last_updated where a document has none.
read_until() {
  for _f in $FILES; do
    for _key in code_read last_updated; do
      sed -n "2,/^---\$/s/^$_key:[^0-9]*\([0-9][0-9]*-[0-9][0-9]*-[0-9][0-9]*\).*/\1/p" "$_f"
    done | head -1
  done | sort | head -1
}

restamp() {
  _pv=$(plugin_version) || return 1
  _cv=$(content_version) || return 1
  for _f in "$@"; do
    stamped "$_f" >"$T/doc" || return 1
    cmp -s "$T/doc" "$_f" && continue
    save "$_f" <"$T/doc" || return 1
    echo "STAMP $_f"
  done
}

# `setup-status apply` leaves a setup named here alone: `uninstall` and `purge` add the line, `install` takes it out. $1 = 1: removed.
note_removal() {
  _skip=.claude/setup-skip.txt _own='^[[:space:]]*convention-setup([[:space:]]|$)' _rc=0
  [ -d .claude ] || return 0
  : >"$T/skip"
  if [ -f "$_skip" ]; then
    if [ "$1" = 0 ] && ! grep -Eq "$_own" "$_skip"; then return 0; fi
    grep -Ev "$_own" "$_skip" >"$T/skip" || _rc=$?
    [ "$_rc" -le 1 ] || { err "grep cannot read $_skip, nothing changed"; return 1; }
  elif [ "$1" = 0 ]; then return 0; fi
  [ "$1" = 0 ] || echo "convention-setup removed $(date +%F)" >>"$T/skip"
  if [ -s "$T/skip" ]; then save "$_skip" <"$T/skip"; else rm -f "$_skip"; fi
}

# The one place of the loading rule, $1 = file. bump-version.sh finds the text by the line with `cat`.
write_rule() (
  RULE=$1
  cat >"$RULE" <<EOF
---
doc_type: llm
version: "$_pv"
content_version: "$_cv"
generated_by: "$GENERATED_BY"
last_updated: "$(date +%F)"
---
# Project conventions

| Document | Open it when |
|---|---|
| \`.claude/convention/reference-patterns.md\` | you add or change code |
| \`.claude/convention/testing-conventions.md\` | you add or change a test |
| \`.claude/convention/project-architecture.md\` | you add a file, a setting or a migration |

Open it before the first edit. On a conflict the project rule wins; say so.
EOF
)

rule_sum() { awk 'n > 1; $0 == "---" { n++ }' "$1" | cksum; }

# A rule with a text we once wrote gets today's, live or parked; one edited here gets new stamps only.
refresh_rule() {
  _pv=$(plugin_version) || return 1
  _cv=$(content_version) || return 1
  write_rule "$T/rule"
  _sum=$(rule_sum "$_rule")
  case "$_sum" in
    "$(rule_sum "$T/rule")") ;;
    '1831694840 428'|'3122525579 273') # 6.3.0 to 6.16.1, 7.0.x
      save "$_rule" <"$T/rule" || return 1
      echo "RENEWED $_rule"
      return ;;
    *) echo "KEPT $_rule: its text was edited here; ours stands in $SCRIPT_DIR/convention.sh, write_rule" ;;
  esac
  restamp "$_rule"
}

install_loading_rule() {
  need_docs
  _rule=$(rule_path)
  temp_dir
  note_removal 0
  if [ -n "$_rule" ]; then
    owned_rule "$_rule"
    refresh_rule
  elif ! named_in_memory; then
    _pv=$(plugin_version); _cv=$(content_version)
    mkdir -p .claude/rules
    write_rule "$T/rule"
    save "$RULE" <"$T/rule"
  fi
  end_run # last: without a loader and without this folder the setup reads as uninstalled by its owner
  status_convention
  if git check-ignore -q "$DIR/reference-patterns.md" 2>/dev/null; then
    echo "IGNORED by git: 'git add -f $DIR${_rule:+ $_rule}', else a clone has no documents"
  fi
}

upgrade_convention() {
  _rule=$(rule_path)
  if [ -n "$_rule" ]; then owned_rule "$_rule"; fi
  need_docs
  temp_dir
  [ -z "$_rule" ] || refresh_rule
  # shellcheck disable=SC2086
  restamp $FILES
  status_convention
  if [ -n "$_rule" ] && named_in_memory; then
    echo "LOADER duplicate: CLAUDE.md already names the three documents, 'uninstall' removes the rule"
  fi
  echo "SINCE $(read_until)"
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
  [ "$1" != purge ] || no_handmade || return 1
  if [ "$1" = purge ] || ! named_in_memory; then temp_dir; note_removal 1; fi # with CLAUDE.md as loader `uninstall` only drops a double
  end_run
  if [ "$1" = purge ]; then
    for _f in $FILES; do [ ! -e "$_f" ] || { rm -f "$_f"; echo "REMOVED $_f"; }; done
    rmdir "$DIR" 2>/dev/null || true
  fi
  [ -z "$_rule" ] || rm -f "$_rule"
  status_convention
}

no_links() {
  p=$1
  while [ "$p" != . ]; do
    [ ! -L "$p" ] || { err "symbolic link in path: $p"; return 2; }
    p=$(dirname "$p")
  done
}

# put <path>: stdin -> owned file under .claude/. Write and Edit there ask in most modes, `dontAsk` and `-p` outside auto mode refuse them.
put_file() {
  dst=${1:-}
  case "$dst" in "$PWD"/*) dst=${dst#"$PWD"/} ;; esac
  case "$dst" in
    *..*) err "put: '..' not allowed: $dst"; return 2 ;;
    .claude/convention/*.md|.claude/rules/*.md) ;;
    *) err "put: not an owned path (.claude/convention/*.md, .claude/rules/*.md): $dst"; return 2 ;;
  esac
  no_links "$dst" || return 2
  mkdir -p "$(dirname "$dst")"
  _rc=0; save "$dst" || _rc=$?
  [ "$_rc" -ne 2 ] || err "put: empty input, $dst left untouched"
  [ "$_rc" -eq 0 ] || return "$_rc"
  echo "PUT $dst $(wc -c < "$dst" | tr -d ' ') bytes"
}

case "${1:-}" in
  status) status_convention ;;
  facts|build|cite|row) "$@" ;;
  put) put_file "${2:-}" ;;
  add) # The rows go behind the last line with text, so they stay part of its table; no such file: awk fails, nothing is written.
    _rows=$(cat)
    [ -n "$_rows" ] || { err "add: empty input, ${2:-} left untouched"; exit 2; }
    { awk 'NF { printf "%s", gap; gap = ""; print; next } { gap = gap $0 "\n" }' "${2:-}"; printf '%s\n' "$_rows"; } | put_file "${2:-}" ;;
  install) install_loading_rule ;;
  upgrade) upgrade_convention ;;
  enable|disable)
    if [ ! -f "$RULE" ] && [ ! -f "$RULE.disabled" ] && named_in_memory; then echo "loading comes from CLAUDE.md, nothing to switch"
    else toggle_convention "$1"; fi ;;
  uninstall|purge) remove_convention "$1" ;;
  *) usage ;;
esac
