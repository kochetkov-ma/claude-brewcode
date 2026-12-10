#!/usr/bin/env bash
# Usage: check-skill-fences.sh [--verbose] [--exec]: bash -n + zsh -n + zsh static (splitting, ==, bash-only names; #! fences: bash -n only) every shell fence (zsh: no bash -n, no split rules) in skill, .codex skill, openclaw skill, plugin references/ agents/ *.md/*.template; trailing `# zsh-split-ok: <reason>` waives only split-var/for-in hits on its line.
# Exit 0 clean, 1 fence failed (or awk crashed), 2 zsh missing or usage error. --exec also runs each fence under zsh -f in a sandbox-exec scratch dir (no network/outside writes, 10 s); no sandbox (Linux) -> lists glob candidates, rc unchanged.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

VERBOSE=0
EXEC=0
for arg in "$@"; do
  case "$arg" in
    --verbose) VERBOSE=1 ;;
    --exec) EXEC=1 ;;
    *) echo "Usage: check-skill-fences.sh [--verbose] [--exec]" >&2; exit 2 ;;
  esac
done

ZSH="$(command -v zsh || true)"
if [ -z "$ZSH" ]; then
  echo "check-skill-fences: zsh not found -- the zsh pass is mandatory (apt-get install zsh)." >&2
  exit 2
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Emit each shell fence of $1 as $TMP/block.<n>, and print "<n> <startline> <lang>" per block.
extract() {
  awk -v out="$TMP" '
    {
      line = $0
      if (!inblock) {
        # opening fence: optional indent, optional repeated "> " blockquote prefix, then ```
        if (match(line, /^[ \t]*(> ?)*```+[A-Za-z0-9_+-]*[ \t]*$/)) {
          hdr = substr(line, RSTART, RLENGTH)
          # prefix = everything up to the first backtick (indent + blockquote markers)
          bt = index(hdr, "`")
          prefix = substr(hdr, 1, bt - 1)
          rest = substr(hdr, bt)
          nticks = 0
          while (substr(rest, nticks + 1, 1) == "`") nticks++
          lang = substr(rest, nticks + 1)
          gsub(/[ \t]+$/, "", lang)
          if (lang == "bash" || lang == "sh" || lang == "shell" || lang == "zsh") {
            n++
            f = out "/block." n
            printf "" > f
            inblock = 1
            start = NR
            blang = lang
            plen = length(prefix)
          }
          next
        }
        next
      }
      # inside a shell block
      body = line
      if (plen > 0 && substr(body, 1, plen) == prefix) body = substr(body, plen + 1)
      else { sub(/^[ \t]*(> ?)+/, "", body) }   # tolerate prefix drift
      probe = body
      gsub(/[ \t]+$/, "", probe)
      if (probe ~ /^```+$/) {
        close(f)
        print n " " start " " blang
        inblock = 0
        next
      }
      print body >> f
    }
    END { if (inblock) { close(f); print n " " start " " blang } }
  ' "$1"
}

# parse <shell> <block> -> prints the error text; rc 1 on any error. bash -n exits 0 on an unterminated
# heredoc but warns on stderr -> stderr fails too. zsh -n: stderr only (any `! cmd` makes it exit 1).
parse() {
  local err rc
  err=$("$1" -n "$2" 2>&1) && rc=0 || rc=$?
  case "$1" in *zsh) rc=0 ;; esac
  [ "$rc" -eq 0 ] && [ -z "$err" ] && return 0
  [ -n "$err" ] || err="exit $rc"
  printf '%s' "$err"
  return 1
}

# zsh_static <block> <file> <startline> <lang>: zsh-only runtime traps bash -n/zsh -n miss; prints "file:line: [zsh] msg".
zsh_static() {
  awk -v file="$2" -v start="$3" -v zsh="$([ "$4" = zsh ] && echo 1 || echo 0)" '
    function emit(m) { printf "%s:%d: [zsh] %s\n", file, start + FNR, m }
    function pop() { st = substr(st, 1, length(st) - 1) }
    function bashonly(s,   b) {
      if (match(s, /[$][{]?(PIPESTATUS|BASH_REMATCH|BASH_SOURCE)([^A-Za-z0-9_]|$)/)) {
        b = substr(s, RSTART, RLENGTH); gsub(/[^A-Z_]/, "", b)
        emit("$" b " is bash-only, unset in zsh (" hint[b] "); move the logic into a bash script")
      }
      if (match(s, /[$][{][A-Za-z_][A-Za-z0-9_]*\[0\]/)) emit(substr(s, RSTART, RLENGTH) "}: index 0 is bash-only, zsh arrays are 1-based (empty there)")
    }
    # Lexer, state across lines: st quote stack (\047 " ( a=ANSI-C), dbr [[ depth, ar (( paren count, hd heredoc.
    # u: quoted -> Q, [[ ]]/(( )) inside -> B, comment cut to cm; x: same, double-quoted text kept.
    function lex(s,   i, n, c, cur, r) {
      u = ""; x = ""; cm = ""; n = length(s)
      for (i = 1; i <= n; i++) {
        c = substr(s, i, 1); cur = substr(st, length(st))
        if (cur == "\047" || cur == "a") {
          u = u "Q"; x = x "Q"
          if (cur == "a" && c == "\\") { u = u "Q"; x = x "Q"; i++ } else if (c == "\047") pop()
          continue
        }
        if (c == "\\") { u = u "QQ"; x = x "QQ"; i++; continue }
        if (cur == "\"") {
          u = u "Q"; x = x c
          if (c == "\"") pop()
          else if (c == "$" && substr(s, i + 1, 1) == "(" && substr(s, i + 2, 1) != "(") { u = u "Q"; x = x "("; i++; st = st "(" }
          continue
        }
        if (c == "$" && substr(s, i + 1, 1) == "\047") { st = st "a"; u = u "QQ"; x = x "QQ"; i++; continue }
        if (c == "\047" || c == "\"") { st = st c; u = u "Q"; x = x "Q"; continue }
        if (ar) { if (c == "(") ar++; else if (c == ")") ar--; u = u "B"; x = x c; continue }
        if (c == "(" && substr(s, i + 1, 1) == "(") { ar = 2; u = u "BB"; x = x "(("; i++; continue }
        if (dbr) {
          if (c == "]" && substr(s, i + 1, 1) == "]" && (i == 1 || substr(s, i - 1, 1) ~ /[ \t]/)) { dbr--; u = u "]]"; x = x "]]"; i++ }
          else { u = u "B"; x = x c }
          continue
        }
        if (c == "[" && substr(s, i + 1, 1) == "[" && (i == 1 || substr(u, length(u)) ~ /[ \t;&|(!]/) && substr(s, i + 2, 1) ~ /^[ \t]?$/) { dbr++; u = u "[["; x = x "[["; i++; continue }
        if (c == "#" && (i == 1 || substr(u, length(u)) ~ /[ \t;&|(]/)) { cm = substr(s, i); break }
        if (c == "<" && substr(s, i + 1, 1) == "<" && substr(s, i + 2, 1) != "<" && substr(u, length(u)) != "<" && hd == "") {
          r = substr(s, i + 2); hdt = (substr(r, 1, 1) == "-"); if (hdt) r = substr(r, 2); sub(/^[ \t]+/, "", r)
          if (match(r, /^["\\\047]?[A-Za-z_][A-Za-z0-9_]*/)) { hd = substr(r, 1, RLENGTH); hdq = (hd ~ /^["\\\047]/); gsub(/["\\\047]/, "", hd) }
        }
        if (cur == "(" && c == "(") st = st "("
        else if (cur == "(" && c == ")") pop()
        u = u c; x = x c
      }
    }
    BEGIN { hint["PIPESTATUS"] = "zsh: $pipestatus"; hint["BASH_REMATCH"] = "zsh: $match"; hint["BASH_SOURCE"] = "zsh: ${(%):-%x}" }
    NR == FNR {
      if (zsh) next
      s = " " $0
      while (match(s, /[ \t;&|(](local |export |readonly )?[A-Za-z_][A-Za-z0-9_]*=("[^"]*"|\047[^\047]*\047)/)) {
        a = substr(s, RSTART + 1, RLENGTH - 1); s = substr(s, RSTART + RLENGTH)
        sub(/^(local|export|readonly) /, "", a); eq = index(a, "="); v = substr(a, eq + 1)
        gsub(/[$][{][^}]*[}]/, "", v)
        if (v ~ /[ \t]/ && v !~ /[$][(]|`/) split_var[substr(a, 1, eq - 1)] = 1
      }
      next
    }
    # Heredoc body: terminator ends it; an unquoted body (<<EOF) is expanded by zsh, so bash-only names count.
    hd != "" {
      t = $0; if (hdt) sub(/^\t+/, "", t)
      if (t == hd) hd = ""; else if (!hdq) { t = $0; gsub(/\\./, "QQ", t); bashonly(t) }
      next
    }
    {
      if ($0 ~ /shellcheck[ \t]+disable=[A-Z0-9,]*SC2086/) emit("shellcheck disable=SC2086: zsh never word-splits $VAR; use an array and \"${A[@]}\"")
      lex($0)
      bashonly(x)
      if (match(" " u, /[ \t;&|(]==/)) emit("unquoted \"==\" word: zsh expands it as =cmd and aborts (\"= not found\"); use \"=\" or quote it")
      # Waiver "# zsh-split-ok: <reason>" skips only split-var/for-in; zsh fences want one-word $VAR, skip both.
      if (zsh || cm ~ /^#[ \t]*zsh-split-ok:[ \t]*[^ \t]/) next
      if (match(" " u, /[ \t;&|(]for[ \t]+[A-Za-z_][A-Za-z0-9_]*[ \t]+in[ \t]/)) {
        l = substr(" " u, RSTART + RLENGTH); sub(/;.*/, "", l)
        nw = split(l, ws, /[ \t]+/)
        for (k = 1; k <= nw; k++) {
          b = ws[k]; gsub(/[${}]/, "", b)
          if (ws[k] ~ /^[$]([A-Za-z_][A-Za-z0-9_]*|[{][A-Za-z_][A-Za-z0-9_]*[}])$/ && !(b in split_var))
            emit("for-in over unquoted $" b " iterates once in zsh: use $(printf \047%s\\n\047 \"$" b "\") or while read")
        }
      }
      for (v in split_var) {
        w = " " u
        while (match(w, "[$][{]?" v "([^A-Za-z0-9_]|$)")) {
          m = substr(w, RSTART, RLENGTH); pre = substr(w, 1, RSTART - 1); w = substr(w, RSTART + RLENGTH)
          # No split: assignment word (NAME=...$X), here-string, case word, ${X+..}/${X:+..} (X value unused).
          wd = pre; sub(/.*[ \t;&|(<>]/, "", wd)
          if (wd ~ /^[A-Za-z_][A-Za-z0-9_]*(\[[^=]*\])?[+]?=/ || pre ~ /<<<[ \t]*$/ || pre ~ /(^|[ \t;&|(])case[ \t]+$/) continue
          if (m ~ /^[$][{]/ && (m ~ /[+]$/ || (m ~ /:$/ && substr(w, 1, 1) == "+"))) continue
          emit("unquoted $" v " holds a multi-word literal; zsh passes it as one word: use an array \"${" v "[@]}\" or quote it")
          break
        }
      }
    }' "$1" "$1"
}

SANDBOX=0
if [ "$EXEC" = 1 ] && command -v sandbox-exec >/dev/null 2>&1; then SANDBOX=1; fi

# Run block $1 (from file $2, skill dir $3) under zsh in a fresh sandboxed scratch dir; print abort text.
exec_zsh() {
  local blk="$1" file="$2" sdir="$3" scr plug prof err
  scr="$(mktemp -d "$TMP/exec.XXXXXX")"
  mkdir -p "$scr/w" "$scr/home/.claude" "$scr/tmp"
  if [ "${file##*/}" = "SKILL.md" ]; then
    plug="$(cd "$sdir/../.." && pwd)"
    # shellcheck disable=SC2016  # literal load-time tokens
    sed -e "s|\${CLAUDE_PLUGIN_ROOT}|$plug|g" -e "s|\${CLAUDE_SKILL_DIR}|$ROOT/$sdir|g" \
        -e "s|\${CLAUDE_PROJECT_DIR}|$scr/w|g" -e 's|\$ARGUMENTS||g' "$blk" > "$scr/fence.zsh"
  else
    cp "$blk" "$scr/fence.zsh"
  fi
  prof="(version 1)(allow default)(deny network*)(deny mach-lookup)(deny signal (target others))"
  prof="$prof(deny file-write*)(allow file-write* (subpath \"$scr\") (literal \"/dev/null\") (literal \"/dev/tty\") (subpath \"/dev/fd\"))"
  err=$(cd "$scr/w" && env -i HOME="$scr/home" PATH="$PATH" TMPDIR="$scr/tmp" LANG=en_US.UTF-8 \
        CLAUDE_CONFIG_DIR="$scr/home/.claude" perl -e 'alarm 10; exec @ARGV' \
        sandbox-exec -p "$prof" "$ZSH" -f "$scr/fence.zsh" 2>&1 >/dev/null < /dev/null) || true
  printf '%s' "$err" | grep -E 'no matches found|bad pattern' || true
}

# Static fallback for --exec without a sandbox: an unquoted * or ? outside quotes and comments.
glob_candidate() {
  awk '
    { s = $0; gsub(/\047[^\047]*\047/, "", s); gsub(/"[^"]*"/, "", s); sub(/(^|[ \t])#.*$/, "", s)
      gsub(/\$[?*#@]/, "", s); gsub(/\[\[[^]]*\]\]/, "", s)
      if (s ~ /[*?]/) { found = 1; exit } }
    END { exit !found }' "$1"
}

files=$(
  for base in brew*/skills/*/ brew*/.codex/skills/*/ brew*/references/ brew*/agents/ .claude/skills/*/ skills/*/ openclaw/*/; do
    [ -d "$base" ] || continue
    find "$base" \( -name tests -o -name node_modules -o -name .template-baseline \) -prune -o \
      -type f \( -name '*.md' -o -name '*.template' \) -print
  done | sort
)

total_files=0
total_blocks=0
failed=0
exec_failed=0
candidates=0
fail_list=""

while IFS= read -r file; do
  [ -f "$file" ] || continue
  rm -f "$TMP"/block.* 2>/dev/null || true
  if ! map=$(extract "$file"); then
    failed=$((failed + 1)); fail_list="${fail_list}
FAIL $file
[awk] fence extraction crashed"; continue
  fi
  [ -n "$map" ] || continue
  total_files=$((total_files + 1))
  case "$file" in
    skills/*|openclaw/*) sdir="${file#*/}"; sdir="${file%%/*}/${sdir%%/*}" ;;
    *) sdir="$(printf '%s' "$file" | sed -E 's|^((\.claude/)?[^/]+/(\.codex/)?skills/[^/]+)/.*|\1|')" ;;
  esac
  while read -r idx startline lang; do
    [ -n "${idx:-}" ] || continue
    blk="$TMP/block.$idx"
    [ -f "$blk" ] || continue
    total_blocks=$((total_blocks + 1))
    msg=""
    if [ "$lang" != "zsh" ] && ! e=$(parse bash "$blk"); then msg="${msg}[bash -n] $e
"; fi
    # A #! bash/sh fence is a script file its interpreter runs, never the Bash tool's zsh: bash -n only.
    bang=0; IFS= read -r first < "$blk" || true
    first="${first#"${first%%[![:space:]]*}"}"
    case "$lang:$first" in zsh:*) ;; *:'#!'*) bang=1 ;; esac
    if [ "$bang" = 0 ]; then
      if ! e=$(parse "$ZSH" "$blk"); then msg="${msg}[zsh -n] $e
"; fi
      rc=0; e=$(zsh_static "$blk" "$file" "$startline" "$lang") || rc=$?
      [ "$rc" -eq 0 ] || e="${e:+$e
}[awk] zsh static pass crashed (awk rc $rc)"
      [ -z "$e" ] || msg="${msg}$e
"
    fi
    if [ -z "$msg" ] && [ "$EXEC" = 1 ] && [ "$bang" = 0 ]; then
      if [ "$SANDBOX" = 1 ]; then
        e=$(exec_zsh "$blk" "$file" "$sdir")
        if [ -n "$e" ]; then msg="[zsh exec] $e
"; exec_failed=$((exec_failed + 1)); fi
      elif glob_candidate "$blk"; then
        candidates=$((candidates + 1))
        echo "  candidate (unquoted glob, not run) $file:$startline"
      fi
    fi
    if [ -z "$msg" ]; then
      [ "$VERBOSE" = "1" ] && echo "  ok   $file:$startline"
    else
      failed=$((failed + 1))
      msg=$(printf '%s' "$msg" | sed -e "s|$TMP/exec\.[A-Za-z0-9]*/fence\.zsh|$file (fence at line $startline)|g" \
        -e "s|$TMP/block.$idx|$file (fence at line $startline)|g")
      fail_list="${fail_list}
FAIL $file:$startline
$msg"
    fi
  done <<EOF
$map
EOF
done <<EOF
$files
EOF

echo "check-skill-fences: $total_blocks shell fence(s) across $total_files file(s), bash -n + zsh -n + zsh static."
if [ "$EXEC" = 1 ]; then
  if [ "$SANDBOX" = 1 ]; then echo "check-skill-fences: --exec ran every parsed fence under sandboxed zsh ($exec_failed no-match abort(s))."
  else echo "check-skill-fences: --exec: no sandbox-exec, nothing run; $candidates candidate fence(s) listed."; fi
fi

if [ "$failed" -gt 0 ]; then
  printf '%s\n' "$fail_list"
  echo
  echo "check-skill-fences: ❌ $failed fence(s) failed."
  exit 1
fi

echo "check-skill-fences: ✅ all fences pass."
exit 0
