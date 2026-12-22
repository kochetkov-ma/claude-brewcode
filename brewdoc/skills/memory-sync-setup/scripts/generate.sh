#!/usr/bin/env bash
# brewdoc:memory-sync-setup: writes and maintains the project-local .claude/skills/memory-sync/; modes: usage() at the end.
set -euo pipefail

SKILL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REFS="$SKILL_DIR/references"
TARGET=.claude/skills/memory-sync
BODY="$TARGET/SKILL.md"
PARKED="$BODY.disabled"
REF_NAMES="memory-guide.md agent-audit.md hard-sync.md prompting-guide.md"
FILE_NAMES="$REF_NAMES verify.sh"
GENERATED_BY="brewdoc:memory-sync-setup"
STAMP_KEYS="version content_version generated_by last_updated surface_files refs_cksum"
# emit fills both sets: scalars from the environment, blocks from $MEMORY_SYNC_BLOCKS/<NAME>.md.
SCALAR_KEYS="PROJECT_NAME DEFAULT_BRANCH MEMORY_DIR GIT_VISIBILITY LANGUAGE_POLICY FOCUS_EMPHASIS SURFACE_COUNTS TRACKER_NOTE"
BLOCK_KEYS="ENUMERATION_BASH EXCLUDED_TABLE FACT_CATALOGUE INVARIANTS_TABLE"
# Dependencies, build output, run artifacts and other checkouts are never instruction memory.
PRUNE=('(' -name node_modules -o -name .git -o -name dist -o -name build -o -name .next -o -name vendor
  -o -path '*/.claude/reports' -o -path '*/.codex/reports' -o -path '*/.claude/worktrees' ')' -prune -o)
FILES=('(' -type f -o -type l ')')

TAB=$'\t'

die() { printf '❌ FAILED: %s\n' "$*" >&2; exit 1; }

TMP=
trap '[ -z "$TMP" ] || rm -rf -- "$TMP"' EXIT
make_tmp() { TMP=$(mktemp -d "${TMPDIR:-/tmp}/memory-sync-setup.XXXXXX") || die "cannot create a temp folder"; }

VERSION=$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$SKILL_DIR/../../.claude-plugin/plugin.json" 2>/dev/null | head -n 1 || true)
CONTENT_VERSION=$(sed -n 's/.*brewcode-meta:.* content_version=\([0-9][0-9.]*\).*/\1/p' "$SKILL_DIR/SKILL.md" 2>/dev/null | head -n 1 || true)
need_plugin() {
  if [ -z "$VERSION" ] || [ -z "$CONTENT_VERSION" ]; then die "cannot read the plugin version or the content_version of $SKILL_DIR/SKILL.md: reinstall brewdoc"; fi
  for _f in SKILL.md.template $FILE_NAMES; do [ -f "$REFS/$_f" ] || die "missing $REFS/$_f: reinstall brewdoc"; done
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

# ── the instruction surface ─────────────────────────────────────────────────────
in_git() { git rev-parse --git-dir >/dev/null 2>&1; }
# A missing folder is an empty list; an unreadable one says so on stderr and the rest is still listed.
walk() { if [ -d "$1" ]; then find -H "$@" || true; fi; }
_rules_md() { if [ -d .claude/rules ]; then find -H .claude/rules "${PRUNE[@]}" \( -type f -o -type l \) -name '*.md' -print | LC_ALL=C sort; fi; }
tag() { while IFS= read -r _p; do printf '%s\t%s\n' "$1" "$_p"; done; }

# A nested CLAUDE.md or AGENTS.md inside a git-ignored FOLDER is a runtime copy; one ignored by its own name still counts.
# rc 128 = no git, or a folder of a submodule: the file counts.
drop_ignored() {
  while IFS= read -r _p; do
    case "${_p#./}" in */*) if git check-ignore -q -- "${_p%/*}/" 2>/dev/null; then continue; fi ;; esac
    printf '%s\n' "$_p"
  done
}

# kind<TAB>path of every instruction file; this skill's own folder is never counted.
surface() {
  walk . -maxdepth 1 "${FILES[@]}" '(' -name CLAUDE.md -o -name CLAUDE.local.md -o -name CONVENTIONS.md -o -name CONTRIBUTING.md ')' -print | LC_ALL=C sort | tag root
  _all=$(walk . "${PRUNE[@]}" "${FILES[@]}" '(' -name CLAUDE.md -o -name AGENTS.md ')' -print | LC_ALL=C sort | drop_ignored) || exit 1
  printf '%s\n' "$_all" | while IFS= read -r _p; do
    case "$_p" in ''|./CLAUDE.md) ;; */CLAUDE.md) printf 'nested\t%s\n' "$_p" ;; *) printf 'agentsmd\t%s\n' "$_p" ;; esac
  done
  _rules_md | tag rule
  walk .claude/convention -maxdepth 1 "${FILES[@]}" -name '*.md' -print | LC_ALL=C sort | tag convention
  walk .claude/agents "${FILES[@]}" -name '*.md' -print | LC_ALL=C sort | tag agent
  walk .claude/skills -name node_modules -prune -o "${FILES[@]}" -name '*.md' -not -path '*/memory-sync/*' -print | LC_ALL=C sort | tag skill
}

surface_counts() {
  printf '%s\n' "$SURFACE" | awk -F'\t' '
    NF > 1 { n[$1]++; t++ }
    END { printf "%d files: %d root, %d nested CLAUDE.md, %d AGENTS.md, %d rules, %d conventions, %d agents, %d skill files\n",
      t, n["root"], n["nested"], n["agentsmd"], n["rule"], n["convention"], n["agent"], n["skill"] }' || die "awk cannot count the surface"
}

# ── values a project can answer itself ──────────────────────────────────────────
# Never guesses `main`: UNDERIVABLE makes the skill ask.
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

derive_git_visibility() {
  in_git || { echo not-a-git-repo; return 0; }
  git rev-parse -q --verify HEAD >/dev/null || { echo no-commits; return 0; }
  [ -n "$SURFACE" ] || { echo git-tracked; return 0; }
  _paths=$(printf '%s\n' "$SURFACE" | cut -f2- | sed 's|^\./||' | LC_ALL=C sort)
  _index=$(git -c core.quotePath=false ls-files | LC_ALL=C sort) || die "git cannot list the tracked files"
  _yes=$(LC_ALL=C comm -12 <(printf '%s\n' "$_paths") <(printf '%s\n' "$_index") | wc -l | tr -d ' ')
  _no=$(LC_ALL=C comm -23 <(printf '%s\n' "$_paths") <(printf '%s\n' "$_index") | wc -l | tr -d ' ')
  if [ "$_no" -eq 0 ]; then echo git-tracked
  elif [ "$_yes" -eq 0 ]; then echo git-ignored
  else echo "mixed ($_yes tracked, $_no untracked)"; fi
}

memory_dir() { bash "$REFS/verify.sh" memory-dir; }

derive_tracker_note() {
  if [ -d .claude/features ]; then echo ".claude/features/** is operational task state, owned by the task board"
  elif [ -d .github ]; then echo "the .github/ issue tracker owns operational task state"
  else echo none; fi
}

# ── scan ────────────────────────────────────────────────────────────────────────
hdr() { printf '\n--- %s ---\n' "$1"; }
or_none() { _o=$(cat); printf '%s\n' "${_o:-${1:-(none)}}"; }
of_kind() { printf '%s\n' "$SURFACE" | sed -n "s/^$1$TAB//p"; }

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

# One row per path on stdin: a link as LINK, a file as `path :: <what $1 says about it>`.
rows() {
  while IFS= read -r _p; do
    if [ -L "$_p" ]; then
      _t=$(readlink "$_p"); [ -e "$_p" ] || _t="$_t (dangling)"
      printf 'LINK %s -> %s\n' "$_p" "$_t"
    elif [ -n "$_p" ]; then
      _t=$("$1" "$_p") || exit 1
      printf '%s%s\n' "$_p" "${_t:+ :: $_t}"
    fi
  done
}
say_nothing() { :; }
say_owner() {
  awk 'NF { if (!n++) first = $0; last = $0 }
    END {
      if (first !~ /<!-- BEGIN/) print "plain file"
      else if (last ~ /END.*-->/) print "VENDOR-MARKED (whole file between the markers of another tool)"
      else print "BEGIN marker without END on the last line: read it before editing"
    }' "$1" || die "awk cannot read $1"
}
say_rule() { _t=$(fm_list "$1" paths) || exit 1; _n=$(sed -n '$=' "$1"); printf '%s lines :: %s\n' "${_n:-0}" "${_t:-(no paths:)}"; }
# `tools:` without Edit = the agent cannot own a batch.
say_name() {
  _t=$(fm "$1" description) || exit 1; _w=$(fm_list "$1" tools) || exit 1; _ro=
  if [ -n "$_w" ] && ! printf '%s\n' "$_w" | grep -qE '(^|[^A-Za-z])(Edit|\*)([^A-Za-z]|$)'; then _ro=" (read-only)"; fi
  printf '%s%s :: %s\n' "$(fm "$1" name)" "$_ro" "$_t" | cut -c1-220
}

scan_target() {
  echo "Target: $ROOT"
  echo "LINK rows and VENDOR-MARKED files belong to another owner: list them as verify rows, never edit them."
  hdr "CLAUDE.md tree, conventions and contributing files"
  { of_kind root; of_kind nested; of_kind convention; } | rows say_nothing | or_none
  hdr "AGENTS.md family"
  of_kind agentsmd | rows say_owner | or_none
  hdr "Rules :: lines :: paths:"
  of_kind rule | rows say_rule | or_none
  hdr "Agents :: name :: description"
  of_kind agent | rows say_name | or_none "(none: every batch is owned by general-purpose)"
  hdr "Skills :: name :: description"
  of_kind skill | sed -n '/\/SKILL\.md$/p' | rows say_name | or_none
  hdr "Per-agent memory stores (this project, then the profile)"
  { walk . "${PRUNE[@]}" -type d -path '*/agent-memory*/*' -prune -print; walk "${CLAUDE_CONFIG_DIR:-$HOME/.claude}" -maxdepth 2 -type d -path '*/agent-memory*/*' -print; } | or_none
  hdr "Hook files (never edited; some may react to memory edits)"
  walk .claude/hooks -maxdepth 1 "${FILES[@]}" -print | LC_ALL=C sort | or_none
  hdr "Derived values (emit uses them unless you export another value; MEMORY_DIR only when exported)"
  printf 'PROJECT_NAME=%s\nDEFAULT_BRANCH=%s\nMEMORY_DIR=%s\n' "$(basename "$ROOT")" "$(derive_branch)" "$(memory_dir)"
  printf 'GIT_VISIBILITY=%s\nTRACKER_NOTE=%s\nSURFACE_COUNTS=%s\n' "$(derive_git_visibility)" "$(derive_tracker_note)" "$COUNTS"
}

# ── the installed files ─────────────────────────────────────────────────────────
dst() { case "$1" in verify.sh) echo "$TARGET/scripts/verify.sh" ;; *) echo "$TARGET/references/$1" ;; esac; }

# One frontmatter value without quotes; nothing when the key or the block is absent.
fm() {
  awk -v k="$2" '
    NR == 1 && !/^---[[:space:]]*$/ { exit }
    NR > 1 && /^---[[:space:]]*$/ { exit }
    index($0, k ":") == 1 { sub(/^[^:]*:[[:space:]]*/, ""); sub(/[[:space:]]+$/, ""); gsub(/^"|"$/, ""); print; exit }
  ' "$1" || die "awk cannot read $1"
}

# Checksum without our stamp line: a new release stamp alone is no content change.
sum_of() { _s=$(sed '/^<!-- brewcode-meta: /d' "$1" | cksum) || die "cannot checksum $1"; echo "${_s%% *}"; }
same_text() { _a=$(sum_of "$1") || exit 1; _b=$(sum_of "$2") || exit 1; [ "$_a" = "$_b" ]; }

# Sets `body` (live, else parked, else empty); an unstamped body beside none of our files is the project's own skill.
find_body() {
  body=
  if [ -f "$BODY" ]; then body=$BODY; elif [ -f "$PARKED" ]; then body=$PARKED; else return 0; fi
  own=no
  _g=$(fm "$body" generated_by)
  case "$_g" in brewdoc:memory-sync*) return 0 ;; esac
  for _n in $FILE_NAMES; do if [ -f "$(dst "$_n")" ]; then return 0; fi; done
  own=yes
}
need_install() {
  find_body
  [ -n "$body" ] || die "not installed: no $BODY in $ROOT"
  [ "$own" = no ] || die "$body is the project's own skill, not written by this setup: nothing was changed"
}

# ok | outdated (only our stamp differs, or the bytes we recorded) | edited | missing (SKILL.md still names it) | dropped
state_of() {
  _dst=$(dst "$1")
  if [ ! -f "$_dst" ]; then if grep -qF -- "$1" "$body"; then echo missing; else echo dropped; fi; return 0; fi
  if cmp -s "$REFS/$1" "$_dst"; then echo ok; return 0; fi
  if [ "$1" = verify.sh ]; then echo outdated; return 0; fi # no project content: the plugin copy wins
  _have=$(sum_of "$_dst") || exit 1
  _want=$(sum_of "$REFS/$1") || exit 1
  _rec=$(fm "$body" refs_cksum) || exit 1
  # Installs of 6.3.0-6.16.1 have no checksum on record: these are the texts they got. Not hard-sync.md, it held project tables.
  [ -n "$_rec" ] || _rec="memory-guide.md:2864546515 agent-audit.md:1870952370 agent-audit.md:713904818 agent-audit.md:2858094142 prompting-guide.md:118892730 prompting-guide.md:322917630"
  case " $_rec $1:$_want " in *" $1:$_have "*) echo outdated ;; *) echo edited ;; esac
}

older() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n -k3,3n | head -n 1)" = "$1" ]; }

# $1 -> $2 with our keys last in the frontmatter; every byte of the body is copied as it is.
stamp() {
  _close=$(awk 'NR == 1 && $0 != "---" { exit } NR > 1 && /^---[[:space:]]*$/ { print NR; exit }' "$1") || die "awk cannot read $1"
  [ -n "$_close" ] || die "$1 has no YAML frontmatter to stamp: nothing was written"
  _doc=$(fm "$1" doc_type); case "$_doc" in llm|user|skip) ;; *) _doc=llm ;; esac
  _old=$(fm "$1" refs_cksum); _sums=
  for _n in $REF_NAMES; do
    _dst=$(dst "$_n")
    # An edited file keeps its old record: put back by hand, it counts as ours again.
    if [ -f "$_dst" ] && same_text "$REFS/$_n" "$_dst"; then _sums="$_sums $_n:$_b"
    else for _o in $_old; do case "$_o" in "$_n":*) _sums="$_sums $_o" ;; esac; done; fi
  done
  head -n $((_close - 1)) "$1" | grep -vE "^(doc_type|${STAMP_KEYS// /|}):" > "$2"
  printf 'doc_type: %s\nversion: "%s"\ncontent_version: "%s"\ngenerated_by: "%s"\nlast_updated: "%s"\nsurface_files: "%s"\nrefs_cksum: "%s"\n' \
    "$_doc" "$VERSION" "$CONTENT_VERSION" "$GENERATED_BY" "$(date +%F)" "$COUNTS" "${_sums# }" >> "$2"
  tail -n "+$_close" "$1" >> "$2"
}

# ── emit ────────────────────────────────────────────────────────────────────────
default_of() {
  case "$1" in
    PROJECT_NAME) basename "$ROOT" ;;
    DEFAULT_BRANCH) derive_branch ;;
    MEMORY_DIR) echo none ;; # in scope only when the user agreed
    GIT_VISIBILITY) derive_git_visibility ;;
    LANGUAGE_POLICY) echo "English everywhere; non-English trigger words are legal only inside agent and skill \`description:\` fields" ;;
    FOCUS_EMPHASIS) echo "default order: facts, then duplicates, then compression" ;;
    SURFACE_COUNTS) echo "$COUNTS" ;;
    TRACKER_NOTE) derive_tracker_note ;;
  esac
}

# One pass, values from the environment, so `&`, `\` and a value that holds another {KEY} land as they are.
subst() {
  awk -v keys="$SCALAR_KEYS" '
    BEGIN { nk = split(keys, k, " "); for (i = 1; i <= nk; i++) have[k[i]] = 1 }
    /^\{[A-Z_]+\}$/ && ENVIRON["MEMORY_SYNC_BLOCKS"] != "" {
      f = ENVIRON["MEMORY_SYNC_BLOCKS"] "/" substr($0, 2, length($0) - 2) ".md"; n = 0
      while ((getline row < f) > 0) { print row; n++ }
      close(f); if (n) next
    }
    {
      line = $0; out = ""
      while (match(line, /\{[A-Z_]+\}/)) {
        tok = substr(line, RSTART, RLENGTH); name = substr(tok, 2, RLENGTH - 2)
        out = out substr(line, 1, RSTART - 1) ((name in have) ? ENVIRON[name] : tok)
        line = substr(line, RSTART + RLENGTH)
      }
      print out line
    }' || die "awk cannot fill the template"
}
export_scalars() {
  for _k in $SCALAR_KEYS; do
    _v=${!_k:-}
    if [ -z "$_v" ]; then _v=$(default_of "$_k"); fi
    # The skill is committed: never a path of this machine. The other three end in a full stop of the template.
    case "$_k" in
      MEMORY_DIR) if [ "$_v" = none ]; then _v='out of scope: say so in the report'; else _v='in scope: the `MEMORY=` row of Phase 1'; fi ;;
      LANGUAGE_POLICY|FOCUS_EMPHASIS|TRACKER_NOTE) _v=${_v%.} ;;
    esac
    export "$_k=$(printf '%s' "$_v" | tr '\n\r' '  ')"
  done
  [ "$DEFAULT_BRANCH" != UNDERIVABLE ] || die "several branches and no remote HEAD: ask for the default branch, export DEFAULT_BRANCH=<name>"
}

emit_skill() {
  find_body
  case "$body" in
    "$PARKED") die "memory-sync is disabled, not missing: $PARKED holds the text and the project's edits. Run 'generate.sh enable'" ;;
    "$BODY") die "$BODY exists: use upgrade, it keeps the project's edits. For the whole new text: uninstall, then install" ;;
  esac
  make_tmp; export_scalars
  subst < "$REFS/SKILL.md.template" > "$TMP/body"
  mkdir -p "$TARGET/references" "$TARGET/scripts" || die "cannot write to $ROOT/$TARGET"
  # Leftovers of a broken install: a file that is not the shipped one is kept.
  for _n in $FILE_NAMES; do
    _dst=$(dst "$_n")
    if [ -f "$_dst" ] && [ "$_n" != verify.sh ] && ! same_text "$REFS/$_n" "$_dst"; then
      echo "KEPT:  $_dst (edited here; compare: diff -u $REFS/$_n $_dst)"; continue
    fi
    cp "$REFS/$_n" "$_dst" || die "cannot write $_dst"
    echo "WROTE: $_dst"
  done
  stamp "$TMP/body" "$TMP/new"
  cp "$TMP/new" "$BODY" || die "cannot write $BODY"
  echo "WROTE: $BODY"
  for _k in $SCALAR_KEYS; do printf '  %s = %s\n' "$_k" "${!_k}"; done
  open_slots "$BODY" | sed 's/^/OPEN:  /'
}

# line:{BLOCK} of every block slot without a block file; scalars always get a value.
open_slots() {
  _rc=0; _hits=$(grep -nxE "\\{(${BLOCK_KEYS// /|})\\}" "$1") || _rc=$?
  [ "$_rc" -le 1 ] || die "grep cannot read $1"
  if [ -n "$_hits" ]; then printf '%s\n' "$_hits"; fi
}

# Lines of $1 where this setup wrote the memory dir as a path of one machine: its sentence and the shell blocks. Other text is the owner's.
fixed_memory() {
  _a=$(sed -n 's/.*[Mm]emory dir:\{0,1\} `\([/~][^`]*\)`.*/\1/p' "$1" | head -n 1); _b=$(memory_dir)
  if [ "$_b" = none ]; then _b=; fi
  # Without the profile part, so that `$HOME/...` and `~/...` count too.
  A="${_a##*/projects/}" B="${_b##*/projects/}" awk '
    /^[[:space:]]*```/ { code = !code; next }
    (ENVIRON["A"] != "" && index($0, ENVIRON["A"])) || (ENVIRON["B"] != "" && index($0, ENVIRON["B"])) {
      if (code || /[Mm]emory dir:? `[\/~]/ || /^`[\/~][^`]*` and every per-agent/) out = out " " NR
    }
    END { print substr(out, 2) }' "$1" || die "awk cannot read $1"
}

# The marked block plus the text after it up to the next heading: that text says how the block is answered.
print_section() {
  _text=$(awk -v b="<!-- BEGIN $1 -->" -v e="<!-- END $1 -->" '
    $0 == b { on = 1 }
    ended && /^## / { exit }
    on { print }
    on && $0 == e { ended = 1 }
    END { if (!ended) exit 3 }' "$REFS/SKILL.md.template") || die "no complete section '$1' in SKILL.md.template"
  printf '%s\n' "$_text"
}

# ── upgrade: file rows, then the stamp ──────────────────────────────────────────
restamp_skill() {
  need_install
  [ "$body" = "$BODY" ] || die "memory-sync is disabled: run 'generate.sh enable' first, then restamp"
  make_tmp
  _was="$(fm "$BODY" version) / $(fm "$BODY" content_version)"
  # Every refusal comes before the first write.
  stamp "$BODY" "$TMP/dry"
  for _n in $FILE_NAMES; do
    _st=$(state_of "$_n"); _dst=$(dst "$_n")
    case "$_st" in
      ok) echo "REF OK: $_dst" ;;
      edited) echo "REF KEPT: $_dst (edited here; compare: diff -u $REFS/$_n $_dst)" ;;
      dropped) if [ "$_n" = verify.sh ]; then echo "REF DROPPED: $_dst (this skill does not use it)"; else echo "REF DROPPED: $_dst (removed here)"; fi ;;
      *) { mkdir -p "$(dirname "$_dst")" && cp "$REFS/$_n" "$_dst"; } || die "cannot write $_dst"
        if [ "$_st" = missing ]; then echo "REF RESTORED: $_dst"; else echo "REF UPDATED: $_dst"; fi ;;
    esac
  done
  stamp "$BODY" "$TMP/new"
  cp "$TMP/new" "$BODY" || die "cannot write $BODY"
  echo "STAMPED: $BODY $_was -> $VERSION / $CONTENT_VERSION (frontmatter keys only)"
}

validate_skill() {
  need_install
  [ "$body" = "$BODY" ] || die "memory-sync is disabled, not missing: run 'generate.sh enable' first"
  _bad=0
  for _n in $FILE_NAMES; do
    _st=$(state_of "$_n")
    if [ "$_st" = missing ]; then echo "❌ $(dst "$_n") is missing and $BODY names it: run 'generate.sh restamp'"; _bad=1; fi
  done
  _open=$(open_slots "$BODY")
  if [ -n "$_open" ]; then echo "❌ unfilled slots in $BODY, replace each with Edit:"; printf '%s\n' "$_open"; _bad=1; fi
  _at=$(fixed_memory "$BODY")
  if [ -n "$_at" ]; then echo "❌ $BODY holds the memory dir as a path of this machine, lines $_at: write \$MEMORY_DIR in the block, verify.sh sets it"; _bad=1; fi
  for _k in $STAMP_KEYS; do
    _v=$(fm "$BODY" "$_k")
    # refs_cksum is empty when no reference of ours is left.
    if [ -z "$_v" ] && [ "$_k" != refs_cksum ]; then echo "❌ $BODY has no $_k: run 'generate.sh restamp'"; _bad=1; fi
  done
  _cv=$(fm "$BODY" content_version)
  if [ -n "$_cv" ] && older "$_cv" "$CONTENT_VERSION"; then echo "❌ $BODY is stamped $_cv, the plugin has $CONTENT_VERSION: run 'generate.sh restamp'"; _bad=1; fi
  [ "$_bad" -eq 0 ] || exit 1
  echo "✅ validate PASSED"
}

# ── status: read-only, rc 0 ─────────────────────────────────────────────────────
status_report() {
  find_body; _n_drift=0
  drift() { echo "DRIFT=$*"; _n_drift=$((_n_drift + 1)); }
  echo "TARGET=$ROOT"
  echo "PLUGIN=$VERSION content_version=$CONTENT_VERSION"
  if [ -z "$body" ]; then
    _left=; for _n in $FILE_NAMES; do if [ -f "$(dst "$_n")" ]; then _left="$_left $_n"; fi; done
    echo "INSTALLED=no"
    [ -z "$_left" ] || echo "LEFT=${_left# } (install completes it and keeps edited files)"
    echo "VERDICT=NOT INSTALLED"; return 0
  fi
  if [ "$own" = yes ]; then echo "INSTALLED=own"; echo "VERDICT=OWN SKILL, $body was not written by this setup"; return 0; fi
  if [ "$body" = "$PARKED" ]; then echo "INSTALLED=parked"; else echo "INSTALLED=yes"; fi
  _cv=$(fm "$body" content_version); _v=$(fm "$body" version); _lu=$(fm "$body" last_updated)
  _was=$(fm "$body" surface_files)
  echo "STAMP=${_v:-none} content_version=${_cv:-none} last_updated=${_lu:-none}"
  echo "SURFACE_STAMPED=${_was:-none}"
  echo "SURFACE_NOW=$COUNTS"
  if [ -z "$_cv" ]; then drift "no stamp"
  elif older "$_cv" "$CONTENT_VERSION"; then drift "content_version $_cv -> $CONTENT_VERSION"; fi
  if [ -z "$_was" ]; then drift "surface never recorded: check the rows of the tables"
  elif [ "$_was" != "$COUNTS" ]; then drift "surface moved: rows of the tables may be stale"; fi
  for _n in $FILE_NAMES; do
    _st=$(state_of "$_n"); echo "FILE $_n=$_st"
    case "$_st" in outdated|missing) drift "$_n is $_st" ;; esac
  done
  _open=$(open_slots "$body")
  if [ -n "$_open" ]; then drift "unfilled slots: ${_open//$'\n'/ }"; fi
  _at=$(fixed_memory "$body")
  if [ -n "$_at" ]; then drift "the memory dir is a path of one machine and profile, lines $_at"; fi
  if ! grep -qF dedup_cross "$body"; then
    # The refs_cksum key came with the section: a body with the key had the offer, so its absence is the owner's choice.
    if grep -q '^refs_cksum:' "$body"; then echo "NOTE=no one-writer section here: two batches can each delete their copy of one fact"
    else echo "CONTRACT_MISSING=one-writer"; drift "no one-writer section"; fi
  fi
  if [ "$_n_drift" -eq 0 ]; then _verdict="IN SYNC"; else _verdict="STALE ($_n_drift drifts)"; fi
  if [ "$body" = "$PARKED" ]; then _verdict="PARKED - $_verdict"; fi
  echo "VERDICT=$_verdict"
}

# ── enable, disable, uninstall, purge ───────────────────────────────────────────
# Claude Code finds a skill only through SKILL.md: the rename hides it and changes no byte.
toggle_skill() {
  need_install
  if [ -f "$BODY" ] && [ -f "$PARKED" ]; then die "$BODY and $PARKED both exist: delete the one you do not want"; fi
  if [ "$1" = disable ]; then _to=$PARKED; else _to=$BODY; fi
  if [ "$body" = "$_to" ]; then echo "✅ already ${1}d"; return 0; fi
  mv "$body" "$_to" || die "cannot rename $body"
  echo "MOVED: $body -> $_to"
}

remove_skill() {
  if [ ! -d "$TARGET" ]; then echo "nothing to $1: memory-sync is not installed in $ROOT"; return 0; fi
  find_body
  if [ -n "$body" ]; then need_install; fi
  _list="$BODY $PARKED"
  for _n in $FILE_NAMES; do _list="$_list $(dst "$_n")"; done
  # The last-sync state of verify.sh belongs to the install; below the Git top its name carries the folder.
  _p=$(git rev-parse --show-prefix 2>/dev/null || true); _p=${_p%/}
  for _s in "$TARGET/.sync-state" "$(git rev-parse --git-path "memory-sync${_p:+@${_p//\//@}}.state" 2>/dev/null || true)"; do
    [ -z "$_s" ] || for _f in "$_s" "$_s.files"; do if [ -f "$_f" ]; then rm -f -- "$_f"; echo "REMOVED: $_f"; fi; done
  done
  if [ "$1" = purge ]; then rm -rf -- "$TARGET"; echo "REMOVED: $TARGET/ with every file in it"; return 0; fi
  for _f in $_list; do if [ -f "$_f" ]; then rm -f -- "$_f"; echo "REMOVED: $_f"; fi; done
  rmdir "$TARGET/references" "$TARGET/scripts" "$TARGET" 2>/dev/null || true
  if [ -d "$TARGET" ]; then find "$TARGET" ! -type d | LC_ALL=C sort | sed 's/^/KEPT:    /'; fi
}

usage() {
  cat <<'USAGE'
usage: generate.sh <mode>, run for the project in CLAUDE_PROJECT_DIR (else the nearest folder with .git or .claude),
or for the nearest folder above it, up to the Git top, that already holds the skill
  scan       the instruction files and the derived values
  emit       write the skill; slots from the environment and $MEMORY_SYNC_BLOCKS/<NAME>.md; refuses over an existing SKILL.md
  section N  print section N of the template (one-writer) with the text that belongs to it
  validate   unfilled slots, missing files, stamp; rc 1 on any
  restamp    last step of upgrade: file rows, then the stamp keys; keeps edited and removed files as they are
  status     KEY=value rows, writes nothing
  enable | disable       rename SKILL.md.disabled <-> SKILL.md
  uninstall              delete what emit wrote, list what stays
  purge                  delete the whole folder
USAGE
  exit 2
}

case "${1:-}" in
  scan|emit|section|validate|restamp|status|enable|disable|uninstall|purge) need_plugin; enter_root ;;
  *) usage ;;
esac
case "$1" in scan|emit|restamp|status) SURFACE=$(set -e; surface); COUNTS=$(surface_counts) ;; esac
case "$1" in
  scan) scan_target ;;
  emit) emit_skill ;;
  section) print_section "${2:-one-writer}" ;;
  validate) validate_skill ;;
  restamp) restamp_skill ;;
  status) status_report ;;
  enable|disable) toggle_skill "$1" ;;
  uninstall|purge) remove_skill "$1" ;;
esac
