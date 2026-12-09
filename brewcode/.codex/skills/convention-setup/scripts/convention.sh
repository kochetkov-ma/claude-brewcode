#!/usr/bin/env sh
# convention.sh <detect-stack|scan|layers|setup|validate|status|install|upgrade|restamp|enable|disable|uninstall|purge|put> - detection, manifest, metadata, lifecycle.
set -eu

# Self-location: scripts/ -> convention-setup/ -> skills/ -> PLUGIN_ROOT. Correct in the dev checkout
# AND in the installed cache, so the version is read from the manifest and never hardcoded.
SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
PLUGIN_JSON="$SCRIPT_DIR/../../../package/plugin.json"
[ -f "$PLUGIN_JSON" ] || PLUGIN_JSON="$SCRIPT_DIR/../../../.codex-plugin/plugin.json"
GENERATED_BY="brewcode:convention-setup"
RULE=".codex/rules/convention.md"
LAYERS_MD="$SCRIPT_DIR/../references/analysis-layers.md"
LIST_CAP=60

usage() {
  echo "Usage: convention.sh <command>"
  echo ""
  echo "Commands:"
  echo "  detect-stack  Detect tech stack from build/config files"
  echo "  scan          Scan project directory structure"
  echo "  layers [--paths a,b] [--since YYYY-MM-DD]  One scan -> per-agent file lists; empty layers skipped"
  echo "  setup         Create .codex/convention/ directory"
  echo "  validate      Check if convention files exist"
  echo "  status        Report generated documents and loading-rule state"
  echo "  install       Activate loading after document generation"
  echo "  upgrade       Refresh loading metadata, preserving disabled state"
  echo "  since         Oldest last_updated of the 3 docs (SINCE YYYY-MM-DD); read before restamp"
  echo "  restamp       Stamp-only refresh of the rule + 3 docs; rc 3 = content upgrade needed"
  echo "  enable/disable Restore/park the convention loading rule"
  echo "  uninstall     Remove the loading rule, preserve documents and accepted rules"
  echo "  purge         Also remove owned generated documents; preserve accepted rules"
  echo "  put <path>    stdin -> .codex/convention/*.md, .codex/rules/*.md or .codex/reports/* (writers' route)"
  exit 2
}

err() { echo "$*" >&2; }

HAS_JQ=false
command -v jq >/dev/null 2>&1 && HAS_JQ=true

is_skip_dir() {
  case "$1" in .*|node_modules|target|build|dist|vendor|__pycache__) return 0 ;; esac
  return 1
}

# Check if dir has a build file; prints stack name if found
has_build_file() {
  [ -f "$1/pom.xml" ] || [ -f "$1/build.gradle" ] || [ -f "$1/build.gradle.kts" ] || \
  [ -f "$1/package.json" ] || [ -f "$1/go.mod" ] || [ -f "$1/Cargo.toml" ] || \
  [ -f "$1/pyproject.toml" ] || [ -f "$1/mix.exs" ] || [ -f "$1/Gemfile" ] || \
  find "$1" -maxdepth 1 \( -name '*.sln' -o -name '*.csproj' \) -print -quit 2>/dev/null | grep -q .
}

# Append stack if not already present: add_stack "java"
add_stack() {
  case ",$stacks," in *",$1,"*) return 0 ;; esac
  stacks="${stacks:+$stacks,}$1"
}

compute_stack() {
  stacks="" build_file="" modules=""

  # Root-level detection (priority order)
  if [ -f pom.xml ]; then add_stack java; build_file="pom.xml"
  elif [ -f build.gradle ] || [ -f build.gradle.kts ]; then
    add_stack java; build_file=$([ -f build.gradle.kts ] && echo "build.gradle.kts" || echo "build.gradle")
  fi
  if [ -f package.json ]; then
    if [ -f tsconfig.json ] || find . -maxdepth 2 -name '*.tsx' -print -quit 2>/dev/null | grep -q .; then
      add_stack typescript
    else add_stack javascript; fi
    [ -z "$build_file" ] && build_file="package.json"
  fi
  if [ -f pyproject.toml ] || [ -f setup.py ] || [ -f requirements.txt ]; then
    add_stack python
    if [ -z "$build_file" ]; then
      if [ -f pyproject.toml ]; then build_file="pyproject.toml"
      elif [ -f setup.py ]; then build_file="setup.py"
      else build_file="requirements.txt"; fi
    fi
  fi
  [ -f go.mod ] && { add_stack go; [ -z "$build_file" ] && build_file="go.mod"; }
  [ -f Cargo.toml ] && { add_stack rust; [ -z "$build_file" ] && build_file="Cargo.toml"; }
  if find . -maxdepth 1 \( -name '*.sln' -o -name '*.csproj' \) -print -quit 2>/dev/null | grep -q .; then
    add_stack dotnet
    [ -z "$build_file" ] && build_file=$(find . -maxdepth 1 \( -name '*.sln' -o -name '*.csproj' \) -print -quit 2>/dev/null | sed 's|^\./||')
  fi
  [ -f mix.exs ] && { add_stack elixir; [ -z "$build_file" ] && build_file="mix.exs"; }
  [ -f Gemfile ] && { add_stack ruby; [ -z "$build_file" ] && build_file="Gemfile"; }

  # One level deep: monorepo modules
  for d in */; do
    [ -d "$d" ] || continue
    d_name=$(echo "$d" | sed 's|/$||')
    is_skip_dir "$d_name" && continue
    has_build_file "$d_name" || continue
    modules="${modules:+$modules,}\"$d_name\""
    [ -f "$d/pom.xml" ] || [ -f "$d/build.gradle" ] || [ -f "$d/build.gradle.kts" ] && add_stack java
    if [ -f "$d/package.json" ]; then
      if [ -f "$d/tsconfig.json" ]; then add_stack typescript; else add_stack javascript; fi
    fi
    { [ -f "$d/pyproject.toml" ] || [ -f "$d/setup.py" ] || [ -f "$d/requirements.txt" ]; } && add_stack python
    [ -f "$d/go.mod" ] && add_stack go
    find "$d" -maxdepth 1 \( -name '*.sln' -o -name '*.csproj' \) -print -quit 2>/dev/null | grep -q . && add_stack dotnet
  done
  primary=$(echo "$stacks" | cut -d',' -f1)
}

detect_stack() {
  compute_stack
  if [ -z "$stacks" ]; then
    stacks_json=""
  else
    stacks_json=$(echo "$stacks" | sed 's/,/","/g')
    stacks_json="\"$stacks_json\""
  fi

  if $HAS_JQ; then
    printf '{"stacks":[%s],"primary":"%s","build_file":"%s","modules":[%s]}' \
      "$stacks_json" "$primary" "$build_file" "$modules" | jq -c .
  else
    printf '{"stacks":[%s],"primary":"%s","build_file":"%s","modules":[%s]}\n' \
      "$stacks_json" "$primary" "$build_file" "$modules"
  fi
}

scan_project() {
  src_dirs=""
  for d in src/main/java src/main/kotlin src/test/java src/test/kotlin \
           src/main/resources src/test/resources src lib app test tests cmd pkg internal api; do
    [ -d "$d" ] && src_dirs="${src_dirs:+$src_dirs,}\"$d\""
  done
  # Monorepo: the same probe one level down, inside each build-file module.
  for m in */; do
    m=${m%/}; [ -d "$m" ] || continue
    is_skip_dir "$m" && continue
    has_build_file "$m" || continue
    for d in src lib app test tests cmd pkg internal api; do
      [ -d "$m/$d" ] && src_dirs="${src_dirs:+$src_dirs,}\"$m/$d\""
    done
  done

  # One walk, two consumers: total_files counts the WHOLE stream, `head -10` truncates only the histogram
  # (summing it undercounts past the tenth extension -> polyglot repo stays under the scoped-mode threshold).
  file_counts="" total_files=0
  scan_list=$(mktemp -t convention-scan.XXXXXX)
  trap 'rm -f "$scan_list"' EXIT INT TERM
  find . -type f -not -path '*/\.*' -not -path '*/node_modules/*' \
    -not -path '*/target/*' -not -path '*/build/*' -not -path '*/__pycache__/*' \
    -not -path '*/dist/*' -not -path '*/vendor/*' >"$scan_list" 2>/dev/null || true

  total_files=$(wc -l <"$scan_list" | tr -d '[:space:]')
  counts_raw=$(sed 's/.*\.//' "$scan_list" | sort | uniq -c | sort -rn | head -10)
  rm -f "$scan_list"
  trap - EXIT INT TERM

  if [ -n "$counts_raw" ]; then
    while IFS= read -r line; do
      count=$(echo "$line" | awk '{print $1}')
      ext=$(echo "$line" | awk '{print $2}')
      case "$ext" in */*|"") continue ;; esac
      file_counts="${file_counts:+$file_counts,}\"$ext\":$count"
    done <<EOF
$counts_raw
EOF
  fi

  mod_list=""
  for d in */; do
    [ -d "$d" ] || continue
    d_name=$(echo "$d" | sed 's|/$||')
    is_skip_dir "$d_name" && continue
    has_build_file "$d_name" && mod_list="${mod_list:+$mod_list,}\"$d_name\""
  done

  if $HAS_JQ; then
    printf '{"source_dirs":[%s],"file_counts":{%s},"modules":[%s],"total_files":%d}' \
      "$src_dirs" "$file_counts" "$mod_list" "$total_files" | jq .
  else
    printf '{"source_dirs":[%s],"file_counts":{%s},"modules":[%s],"total_files":%d}\n' \
      "$src_dirs" "$file_counts" "$mod_list" "$total_files"
  fi
}

ALL_LAYERS="L1 L2 L3 L4 L5 L6 L7 L8 L9 L10 L11 L12 L13 L14 T1 T2 T3 T4 T5 T6"
# P2 agent number -> its layers; SKILL.md P2 table mirrors it (tests/lifecycle.mjs pins the pair).
AGENT_GROUPS="1:L1,L2,L3 2:L4 3:L5,L14 4:L6,L9 5:L7 6:L8 7:L10,L11 8:L12,L13 9:T1,T2,T3,T4 10:T5,T6"

# One find pass -> per-agent file lists under .codex/reports/<ts>_convention/; layer globs come from analysis-layers.md.
layers_cmd() {
  _paths="" _since=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --paths) _paths="${2:-}"; shift 2 || shift ;;
      --since) _since="${2:-}"; shift 2 || shift ;;
      *) err "layers: unknown option $1"; return 2 ;;
    esac
  done
  [ -f "$LAYERS_MD" ] || { err "layers: missing $LAYERS_MD"; return 1; }
  compute_stack
  # Every layer stays for every stack: file matches decide (a stack row once hid python migrations).
  _allowed="$ALL_LAYERS"
  _roots="."
  [ -z "$_paths" ] || _roots=$(printf '%s' "$_paths" | tr ',' ' ')
  for _r in $_roots; do [ -e "$_r" ] || { err "layers: path not found: $_r"; return 1; }; done
  _out="$(pwd -P)/.codex/reports/$(date +%Y%m%d-%H%M%S)_convention"
  mkdir -p "$_out"
  : >"$_out/changed.txt"
  if [ -n "$_since" ]; then
    case "$_since" in [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;; *) err "layers: --since wants YYYY-MM-DD"; return 2 ;; esac
    git rev-parse --is-inside-work-tree >/dev/null 2>&1 || { err "layers --since needs a git work tree"; return 1; }
    { git log --since="$_since 00:00:00" --relative --name-only --pretty=format: -- . 2>/dev/null || true
      git diff --relative --name-only HEAD 2>/dev/null || true
      git ls-files --others --exclude-standard 2>/dev/null || true
    } | sed '/^$/d' | LC_ALL=C sort -u >"$_out/changed.txt"
  fi
  # shellcheck disable=SC2086
  find $_roots -type f -not -path '*/\.*' -not -path '*/node_modules/*' \
    -not -path '*/target/*' -not -path '*/build/*' -not -path '*/__pycache__/*' \
    -not -path '*/dist/*' -not -path '*/vendor/*' 2>/dev/null | sed 's|^\./||' | LC_ALL=C sort >"$_out/files.txt"
  # `| L1 | Build | `glob`, `glob` |` -> "L1<TAB>ERE"; a glob without `/` matches a basename at any depth, a dir match covers its files.
  awk -F'|' '
    function g2re(g,   re, i, c, n) {
      re = ""; n = length(g); i = 1
      while (i <= n) {
        c = substr(g, i, 1)
        if (substr(g, i, 3) == "**/") { re = re "(.*/)?"; i += 3; continue }
        if (substr(g, i, 2) == "**") { re = re ".*"; i += 2; continue }
        if (c == "*") re = re "[^/]*"
        else if (c == "?") re = re "[^/]"
        else if (index(".+()|^$[]{}\\", c)) re = re "\\" c
        else re = re c
        i++
      }
      if (index(g, "/") == 0) re = "(.*/)?" re
      return "^" re "(/.*)?$"
    }
    $2 ~ /^ *[LT][0-9]+ *$/ {
      id = $2; gsub(/ /, "", id); col = $4
      while (match(col, /`[^`]*`/)) { print id "\t" g2re(substr(col, RSTART + 1, RLENGTH - 2)); col = substr(col, RSTART + RLENGTH) }
    }' "$LAYERS_MD" >"$_out/patterns.tsv"
  _stacks_json=""
  [ -z "$stacks" ] || _stacks_json="\"$(printf '%s' "$stacks" | sed 's/,/","/g')\""
  awk -F'\t' -v allowed="$_allowed" -v groups="$AGENT_GROUPS" -v out="$_out" -v cap="$LIST_CAP" \
      -v since="$_since" -v stacks="$_stacks_json" -v pat="$_out/patterns.tsv" -v chgf="$_out/changed.txt" '
    function lsjson(s,   arr, k, n, r) { n = split(s, arr, " "); r = ""; for (k = 1; k <= n; k++) r = r (k > 1 ? "," : "") "\"" arr[k] "\""; return "[" r "]" }
    BEGIN {
      n = split(allowed, a, " "); for (i = 1; i <= n; i++) ok[a[i]] = 1
      ng = split(groups, gs, " ")
      for (i = 1; i <= ng; i++) { split(gs[i], p, ":"); m = split(p[2], ls, ","); glist[i] = ""; for (j = 1; j <= m; j++) { agentOf[ls[j]] = i; glist[i] = glist[i] (j > 1 ? " " : "") ls[j] } }
      while ((getline line < pat) > 0) { split(line, q, "\t"); if (ok[q[1]]) { np++; pid[np] = q[1]; pre[np] = q[2] } }
      while ((getline line < chgf) > 0) chg[line] = 1
    }
    {
      total++; f = $0; top = f; sub(/\/.*/, "", top); if (top == f) top = "."
      split("", seen)
      for (k = 1; k <= np; k++) if (f ~ pre[k]) {
        g = agentOf[pid[k]]; hit[g, pid[k]] = 1
        if (g in seen) continue
        seen[g] = 1; cnt[g]++; if (f in chg) cch[g]++
        r = ++rk[g, top]; rc[g, r]++; F[g, r, rc[g, r]] = f; if (r > maxr[g]) maxr[g] = r
      }
    }
    END {
      act = ""; skp = ""
      for (g = 1; g <= ng; g++) {
        m = split(glist[g], ls, " "); al = ""; hl = ""
        for (j = 1; j <= m; j++) if (ok[ls[j]]) { al = al (al == "" ? "" : " ") ls[j]; if ((g, ls[j]) in hit) hl = hl (hl == "" ? "" : " ") ls[j] }
        reason = (cnt[g] + 0 == 0) ? "no-files" : (since != "" && cch[g] + 0 == 0) ? "unchanged" : ""
        if (reason != "") { skp = skp (skp == "" ? "" : ",") "{\"agent\":" g ",\"layers\":" lsjson(glist[g]) ",\"reason\":\"" reason "\"}"; continue }
        lf = out "/agent-" g ".txt"; w = 0
        for (r = 1; r <= maxr[g] && w < cap; r++) for (i = 1; i <= rc[g, r] && w < cap; i++) { print F[g, r, i] > lf; w++ }
        close(lf)
        act = act (act == "" ? "" : ",") "{\"agent\":" g ",\"layers\":" lsjson(hl) ",\"files\":" cnt[g] ",\"changed\":" (cch[g] + 0) ",\"list\":\"" lf "\"}"
      }
      printf "{\"stacks\":[%s],\"total_files\":%d,\"manifest\":\"%s\",\"agents\":[%s],\"skipped\":[%s]}\n", stacks, total, out, act, skp
    }' "$_out/files.txt"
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

# Creates the output dir AND hands back the artifact-metadata scalars P4 stamps into each of the
# three generated docs. The old `created` key was an ISO-8601 timestamp nothing ever persisted.
setup_convention() {
  _pv=$(plugin_version) || exit 1
  _cv=$(content_version) || exit 1
  mkdir -p .codex/convention
  printf '{"path":".codex/convention/","version":"%s","content_version":"%s","generated_by":"%s","last_updated":"%s"}\n' \
    "$_pv" "$_cv" "$GENERATED_BY" "$(date +%F)"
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

rule_path() {
  if [ -f "$RULE" ] && [ -f "$RULE.disabled" ]; then
    err "Both live and disabled loading rules exist; resolve the collision first"; return 1
  fi
  if [ -f "$RULE" ]; then printf '%s' "$RULE"
  elif [ -f "$RULE.disabled" ]; then printf '%s' "$RULE.disabled"
  fi
}

status_convention() {
  _rule=$(rule_path) || return 1
  _state=missing
  if [ -n "$_rule" ]; then
    owned_rule "$_rule" || return 1
    _state=partial
    if validate_convention >/dev/null 2>&1; then
      _state=installed
      _installed_cv=$(sed -n 's/^content_version: "\([0-9.]*\)"$/\1/p' "$_rule")
      [ "$_installed_cv" = "$(content_version)" ] || _state=stale
      for _doc in reference-patterns testing-conventions project-architecture; do
        _doc_cv=$(sed -n 's/^content_version: "\([0-9.]*\)"$/\1/p' ".codex/convention/$_doc.md")
        [ "$_doc_cv" = "$(content_version)" ] || _state=stale
      done
    fi
    [ "$_rule" != "$RULE.disabled" ] || _state=disabled
  fi
  # Every .codex/convention/*.md counts; with no rule, only generated ones (owner stamp) make it partial.
  _docs=0; _owned=0
  for _f in .codex/convention/*.md; do
    [ -f "$_f" ] || continue
    _docs=$((_docs + 1))
    if sed -n '1,40p' "$_f" | grep -Eq '^generated_by: "?brewcode:convention(-setup)?"?$'; then _owned=$((_owned + 1)); fi
  done
  _hand=false
  if [ -z "$_rule" ] && [ "$_docs" -gt 0 ]; then
    if [ "$_owned" -gt 0 ]; then _state=partial; else _hand=true; fi
  elif [ -z "$_rule" ] && [ -d .codex/convention ]; then _state=partial
  fi
  printf '{"state":"%s","rule":"%s","docs":%s,"owned_docs":%s,"hand_written":%s}\n' "$_state" "$_rule" "$_docs" "$_owned" "$_hand"
}

install_loading_rule() {
  validate_convention >/dev/null || return 1
  _rule=$(rule_path) || return 1
  _pv=$(plugin_version) || return 1
  _cv=$(content_version) || return 1
  if [ -n "$_rule" ]; then
    owned_rule "$_rule" || return 1
    # Frontmatter only: keeps body wording; a parked rule stays parked.
    stamp_frontmatter "$_rule" "$_pv" "$_cv"
  else
    mkdir -p .codex/rules
    cat >"$RULE" <<EOF
---
doc_type: llm
version: "$_pv"
content_version: "$_cv"
generated_by: "$GENERATED_BY"
last_updated: "$(date +%F)"
---
# Project conventions

Before implementing or reviewing code, read the relevant document in \`.codex/convention/\`:
- \`reference-patterns.md\`: representative implementations and coding patterns.
- \`testing-conventions.md\`: testing and assertion patterns.
- \`project-architecture.md\`: architecture, dependencies, and project layout.
Follow these alongside project instructions and accepted rules; report conflicts before writing.
EOF
  fi
  status_convention
}

stamp_frontmatter() {
  sed -i.bak -e "1,/^---\$/s/^version: .*/version: \"$2\"/" \
    -e "1,/^---\$/s/^content_version: .*/content_version: \"$3\"/" \
    -e "1,/^---\$/s/^last_updated: .*/last_updated: \"$(date +%F)\"/" "$1" || return 1
  rm -f "$1.bak"
}

# $1 <= $2 <= $3 as versions.
version_between() {
  [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$1" ] &&
    [ "$(printf '%s\n%s\n' "$2" "$3" | sort -V | head -1)" = "$2" ]
}

# Stamp-only upgrade: installed content_version in [skill content_version, plugin version] means the emitted
# output is unchanged, so only frontmatter moves. Outside that range -> rc 3, nothing written.
restamp_convention() {
  validate_convention >/dev/null || return 1
  _rule=$(rule_path) || return 1
  [ -n "$_rule" ] || { err "No loading rule installed; run convention-setup install"; return 1; }
  owned_rule "$_rule" || return 1
  _pv=$(plugin_version) || return 1
  _cv=$(content_version) || return 1
  _targets="$_rule .codex/convention/reference-patterns.md .codex/convention/testing-conventions.md .codex/convention/project-architecture.md"
  for _f in $_targets; do
    _icv=$(sed -n 's/^content_version: "\([0-9.]*\)"$/\1/p' "$_f" | head -1)
    version_between "$_cv" "$_icv" "$_pv" || {
      err "Content upgrade needed: $_f content_version $_icv is outside $_cv..$_pv"; return 3;
    }
  done
  for _f in $_targets; do stamp_frontmatter "$_f" "$_pv" "$_cv" || return 1; done
  status_convention
}

# Oldest docs last_updated: the --since date of an incremental upgrade, read before restamp moves it.
since_convention() {
  _old=""
  for _doc in reference-patterns testing-conventions project-architecture; do
    _d=$(awk 'NR == 1 && $0 != "---" { exit } NR > 1 && $0 == "---" { exit }
      NR > 1 && /^last_updated: "[0-9]+-[0-9]+-[0-9]+"$/ { gsub(/^last_updated: "|"$/, ""); print; exit }' ".codex/convention/$_doc.md" 2>/dev/null || true)
    [ -n "$_d" ] || { err "No last_updated in .codex/convention/$_doc.md"; return 1; }
    _old=$(printf '%s\n%s\n' "$_d" "${_old:-$_d}" | LC_ALL=C sort | head -1)
  done
  echo "SINCE $_old"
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
      _file=".codex/convention/$_doc.md"
      [ -f "$_file" ] || continue
      # Legacy generated docs belong to the same mechanism; other documents stay user-owned.
      grep -q '^generated_by: "brewcode:convention\(-setup\)\?"$' "$_file" || {
        err "Refusing to purge unowned document: $_file"; return 1;
      }
    done
    for _doc in reference-patterns testing-conventions project-architecture; do
      rm -f ".codex/convention/$_doc.md"
    done
    rmdir .codex/convention 2>/dev/null || true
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
    /^version: "[0-9]+\.[0-9]+\.[0-9]+(\+codex\.[0-9]+)?"$/ { version = 1 }
    /^content_version: "[0-9]+\.[0-9]+\.[0-9]+"$/ { content = 1 }
    /^generated_by: "brewcode:convention-setup"$/ { owner = 1 }
    /^last_updated: "[0-9]+-[0-9]+-[0-9]+"$/ { updated = 1 }
    END { if (!(closed && type && version && content && owner && updated)) exit 1 }
  ' "$1" || { err "Invalid or legacy frontmatter in $1; regenerate with convention-setup upgrade"; return 1; }
  return 0
}

# put <path>: stdin -> owned file under .codex/; CC denies Write/Edit and shell redirects there as sensitive.
put_file() {
  dst=${1:-}
  case "$dst" in "$PWD"/*) dst=${dst#"$PWD"/} ;; esac
  case "$dst" in
    *..*) err "put: '..' not allowed: $dst"; return 2 ;;
    .codex/convention/*.md|.codex/rules/*.md|.codex/reports/*) ;;
    *) err "put: not an owned path (.codex/convention/*.md, .codex/rules/*.md, .codex/reports/*): $dst"; return 2 ;;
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

validate_convention() {
  errors=0 f1=false f2=false f3=false
  check_doc .codex/convention/reference-patterns.md && f1=true || errors=$((errors + 1))
  check_doc .codex/convention/testing-conventions.md && f2=true || errors=$((errors + 1))
  check_doc .codex/convention/project-architecture.md && f3=true || errors=$((errors + 1))
  valid=true; [ "$errors" -gt 0 ] && valid=false

  if [ "$valid" = "true" ]; then err "All convention files present and stamped"
  else err "$errors convention file(s) missing or unstamped"; fi

  if $HAS_JQ; then
    printf '{"valid":%s,"files":{"reference-patterns.md":%s,"testing-conventions.md":%s,"project-architecture.md":%s}}' \
      "$valid" "$f1" "$f2" "$f3" | jq .
  else
    printf '{"valid":%s,"files":{"reference-patterns.md":%s,"testing-conventions.md":%s,"project-architecture.md":%s}}\n' \
      "$valid" "$f1" "$f2" "$f3"
  fi
  return $errors
}

case "${1:-}" in
  detect-stack) detect_stack ;;
  scan)         scan_project ;;
  layers)       shift; layers_cmd "$@" ;;
  restamp)      restamp_convention || exit $? ;;
  since)        since_convention || exit $? ;;
  setup)        setup_convention ;;
  validate)     validate_convention || exit $? ;;
  status)       status_convention ;;
  put)          put_file "${2:-}" || exit $? ;;
  install|upgrade) install_loading_rule ;;
  enable|disable) toggle_convention "$1" ;;
  uninstall|purge) remove_convention "$1" ;;
  *)            usage ;;
esac
