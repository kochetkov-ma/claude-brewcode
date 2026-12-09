#!/bin/sh
# Pinned contract literals carry backticks and `$SID` on purpose.
# shellcheck disable=SC2016
set -eu

TEAM_NAME="${1:-}"
if [ -z "$TEAM_NAME" ]; then
  echo "Usage: verify-team.sh <team-name>"
  exit 1
fi

TEAM_DIR=".codex/teams/$TEAM_NAME"
FAIL=0
DISABLED=0
# Exclusive states, as toggle-team.sh keys: DISABLED = ONLY copy parked, CONFLICT = BOTH copies
# (never folded into DISABLED).
CONFLICT=0
# Roster rows another generator owns (agent-generator.sh, e.g. task-tracker): WARN, never a teams check.
FOREIGN=0
# Legacy `Status removed` rows (cleanup now drops the row): absent, WARN only.
REMOVED=0
# Failures upgrade repairs (agent profile/metadata/missing member, team.md stamp mirrors or ceiling):
# still FAIL, but CORE_CHECKS stays PASS when nothing else failed.
DEBT_ITEMS=""
add_debt() {
  case " $DEBT_ITEMS " in *" $1 "*) ;; *) DEBT_ITEMS="${DEBT_ITEMS:+$DEBT_ITEMS }$1" ;; esac
}

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
TOKEN_COUNTER="$SCRIPT_DIR/count-tokens.py"
TOKENIZER_PREPARER="$SCRIPT_DIR/prepare-tokenizer.py"
# TOKENS=0 only on a runtime with no pinned wheel: token ceilings skipped, byte/char ceilings stay hard.
TOKENS=1
if TOKENIZER_INFO=$(python3 -I -S "$TOKENIZER_PREPARER" run "$TOKEN_COUNTER" --check 2>&1); then
  echo "CHECK: exact tokenizer ... OK ($TOKENIZER_INFO)"
else
  case "$TOKENIZER_INFO" in
    *"unsupported tokenizer runtime"*|*"tokenizer requires CPython"*)
      TOKENS=0
      echo "WARN: no pinned tokenizer for this runtime ($(printf '%s\n' "$TOKENIZER_INFO" | head -1 | sed 's/^ERROR: //'));"
      echo "      token ceilings skipped, byte/char ceilings still enforced"
      ;;
    *)
      echo "ERROR: pinned durable tokenizer unavailable; verifier fails closed"
      echo "REPAIR: python3 -I -S \"$TOKENIZER_PREPARER\" prepare"
      exit 1
      ;;
  esac
fi

# Plugin version by self-location, used to print a COPY-PASTEABLE repair row.
# `|| true` on both branches: under `set -e` a failing command substitution aborts the script.
PLUGIN_JSON="$SCRIPT_DIR/../../../.codex-plugin/plugin.json"
[ -f "$PLUGIN_JSON" ] || PLUGIN_JSON="$SCRIPT_DIR/../../../package/plugin.json"
PV=""
if [ -f "$PLUGIN_JSON" ]; then
  if command -v jq >/dev/null 2>&1; then
    PV=$(jq -r '.version // empty' "$PLUGIN_JSON" 2>/dev/null || true)
  else
    PV=$(sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$PLUGIN_JSON" 2>/dev/null | head -1 || true)
  fi
fi
# HARD FAIL, no placeholder: repair row is pasted into TOML agent schema; `X.Y.Z` evades setup-status PLACEHLD
# (`sort -V` -> `AHEAD X.Y.Z > 5.2.0`). Manifest ships in dev checkout + cache: unreadable = broken install.
case "$PV" in
  [0-9]*.[0-9]*.[0-9]*) : ;;
  *) printf 'ERROR:cannot resolve plugin version (X.Y.Z) from %s - refusing to emit a repair row with a fake version\n' "$PLUGIN_JSON"; exit 1 ;;
esac
PV=$(grep -aoE 'brewcode-meta: version=[0-9]+\.[0-9]+\.[0-9]+' "$SCRIPT_DIR/../SKILL.md" 2>/dev/null | head -1 | sed 's/.*version=//' || true)
case "$PV" in
  [0-9]*.[0-9]*.[0-9]*) : ;;
  *) printf 'ERROR:cannot resolve source plugin version (X.Y.Z) from %s\n' "$SCRIPT_DIR/../SKILL.md"; exit 1 ;;
esac
TODAY=$(date +%F)

# content_version by self-location, same source detect-mode.sh reads: this skill's OWN
# brewcode-meta marker in SKILL.md -- used only to print a copy-pasteable repair row.
SKILL_MD="$SCRIPT_DIR/../SKILL.md"
CV=""
if [ -f "$SKILL_MD" ]; then
  CV=$(grep -aoE 'content_version=[0-9]+\.[0-9]+\.[0-9]+' "$SKILL_MD" 2>/dev/null | head -1 | sed 's/^content_version=//' || true)
fi
case "$CV" in
  [0-9]*.[0-9]*.[0-9]*) : ;;
  *) printf 'ERROR:cannot resolve content_version (X.Y.Z) from %s - refusing to emit a repair row with a fake content_version\n' "$SKILL_MD"; exit 1 ;;
esac

# BEGIN CLIENT AGENT VALIDATION
# Native Codex agents are TOML data, not renamed Markdown. Parse before contract validation.
check_native_agent() {
  _f="$1"
  _expected_name="$2"
  _kind="$3"
  python3 -I -S - "$_f" "$_expected_name" "$_kind" "$TEAM_NAME" "$SCRIPT_DIR/count-tokens.py" "$SCRIPT_DIR/prepare-tokenizer.py" <<'PY'
import pathlib
import re
import subprocess
import sys
import tomllib

path = pathlib.Path(sys.argv[1])
expected_name, kind, team, token_counter, token_preparer = sys.argv[2:7]
try:
    data = tomllib.loads(path.read_text(encoding="utf-8"))
except (OSError, UnicodeError, tomllib.TOMLDecodeError) as exc:
    print(f"  FAIL: invalid TOML: {exc}")
    raise SystemExit(1)

required = {"name", "description", "developer_instructions"}
if set(data) != required:
    print("  FAIL: TOML keys must be exactly name, description, developer_instructions")
    raise SystemExit(1)
if any(type(data[key]) is not str for key in required):
    print("  FAIL: name, description, and developer_instructions must all be strings")
    raise SystemExit(1)
if data["name"] != expected_name:
    print(f"  FAIL: TOML name {data['name']!r} must equal roster/file name {expected_name!r}")
    raise SystemExit(1)
if any(separator in data["description"] for separator in ("\n", "\r", "\u0085", "\u2028", "\u2029")) or not data["description"] or any(ord(char) <= 0x08 or ord(char) in (0x0b, 0x0c) or 0x0e <= ord(char) <= 0x1f or 0x7f <= ord(char) <= 0x9f or ord(char) in (0xfffe, 0xffff) for char in data["description"]):
    print("  FAIL: description must be one nonempty line")
    raise SystemExit(1)
if len(data["description"]) > 100:
    print(f"  FAIL: description is {len(data['description'])} characters; ceiling is 100")
    raise SystemExit(1)
body = data["developer_instructions"]
if kind == "review-only":
    body = data["developer_instructions"]
    def normalize_contract(value):
        return " ".join(value.split()).casefold()
    approved_contracts = {
        normalize_contract("Review-only. Compare what was requested with what was delivered, report concrete drift with file:line evidence. Never implement and never mutate project files."),
        normalize_contract("Review-only. Never implement and never mutate project files. Report a verdict with file:line evidence."),
    }
    if normalize_contract(body) not in approved_contracts:
        print("intent-guard contract mismatch: developer_instructions must equal an approved normalized review-only contract", file=sys.stderr)
        raise SystemExit(1)
    raise SystemExit(0)

expected_headings = [
    "Mission", "Owned surfaces", "Exclusions", "Must-load references",
    "Unique invariants", "Unique verification",
]
actual_headings = re.findall(r"^#{1,6}[ ]+(.+)$", body, flags=re.MULTILINE)
if actual_headings != expected_headings:
    print("  FAIL: body headings must be exactly the six ordered teams-setup headings in developer_instructions")
    raise SystemExit(1)
reference = f".codex/teams/{team}/team.md"
if body.count(reference) != 1:
    print(f"  FAIL: Must-load references must name {reference} exactly once")
    raise SystemExit(1)
must_load = body.split("## Must-load references\n", 1)[1].split("\n## ", 1)[0]
bullets = [line for line in must_load.splitlines() if line.startswith("- ")]
if not bullets or bullets[0] != "- " + chr(96) + reference + chr(96):
    print(f"  FAIL: {reference} must be the first Must-load references bullet")
    raise SystemExit(1)
body_bytes = len(body.encode("utf-8"))
counted = subprocess.run(
    [sys.executable, "-I", "-S", token_preparer, "run", token_counter],
    input=body, text=True, capture_output=True, check=False,
)
if counted.returncode != 0 or not counted.stdout.strip().isdigit():
    print(f"  FAIL: exact token count unavailable: {(counted.stderr or counted.stdout).strip()}")
    raise SystemExit(1)
body_tokens = int(counted.stdout)
if body_bytes > 3200 or body_tokens > 800:
    print(f"  FAIL: developer_instructions is {body_bytes} bytes/{body_tokens} exact o200k tokens; ceilings are 3200 bytes and 800 tokens")
    raise SystemExit(1)
PY
}

# Parked domain members are not discoverable, but their TOML remains a roster artifact and keeps the
# same description ceiling so enable cannot restore an invalid profile.
check_agent_description() {
  _f="$1"
  python3 -I -S - "$_f" <<'PY'
import pathlib
import sys
import tomllib

path = pathlib.Path(sys.argv[1])
try:
    data = tomllib.loads(path.read_text(encoding="utf-8"))
except (OSError, UnicodeError, tomllib.TOMLDecodeError) as exc:
    print(f"  FAIL: invalid TOML: {exc}")
    raise SystemExit(1)
description = data.get("description")
if type(description) is not str or any(separator in description for separator in ("\n", "\r", "\u0085", "\u2028", "\u2029")) or not description or any(ord(char) <= 0x08 or ord(char) in (0x0b, 0x0c) or 0x0e <= ord(char) <= 0x1f or 0x7f <= ord(char) <= 0x9f or ord(char) in (0xfffe, 0xffff) for char in description):
    print("  FAIL: description must be one nonempty line")
    raise SystemExit(1)
if len(description) > 100:
    print(f"  FAIL: description is {len(description)} characters; ceiling is 100")
    raise SystemExit(1)
PY
}

valid_report_root() {
  # Explicit ASCII list: bash 3.2 under a UTF-8 locale lets A-Z/a-z ranges match accented letters.
  case "$1" in
    ''|/*|*/|~*|*//*|*[!ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._/-]*) return 1 ;;
  esac
  _old_ifs=$IFS
  IFS=/
  set -- $1
  IFS=$_old_ifs
  for _segment do
    case "$_segment" in ''|.|..) return 1 ;; esac
  done
  return 0
}

count_literal_occurrences() {
  _literal="$1"
  awk -v needle="$_literal" '
    {
      rest = $0
      while ((at = index(rest, needle)) > 0) {
        count++
        rest = substr(rest, at + length(needle))
      }
    }
    END { print count + 0 }
  '
}
# END CLIENT AGENT VALIDATION

# Roster ids reach `-f` here, `mv`/`rm -f` in toggle-team.sh + cleanup-flow.md (`| ../../../outside/README |`)
# -> bare `^[a-z0-9][a-z0-9-]*$` keeps paths in `.codex/agents/`; byte-identical in toggle-team.sh.
valid_agent_id() {
  # Explicit ASCII lists: bash 3.2 under a UTF-8 locale lets ranges and [:lower:] match accented letters.
  case "$1" in
    ''|*[!abcdefghijklmnopqrstuvwxyz0123456789-]*|[!abcdefghijklmnopqrstuvwxyz0123456789]*) return 1 ;;
  esac
  return 0
}

# `## Agents` separator row, byte-identical to toggle-team.sh: padded `| ------ |` valid as `|---|`
# (unpadded-only match hid whole roster).
is_separator_row() {
  printf '%s\n' "$1" \
    | grep -Eq '^[[:space:]]*\|[[:space:]]*:?-{3,}:?[[:space:]]*(\|[[:space:]]*:?-{3,}:?[[:space:]]*)+\|[[:space:]]*$'
}

check_dir() {
  printf "CHECK: %s ... " "$1"
  if [ -d "$2" ]; then
    echo "OK"
  else
    echo "MISSING"
    FAIL=1
  fi
}

check_file() {
  printf "CHECK: %s ... " "$1"
  if [ -f "$2" ]; then
    echo "OK"
  else
    echo "MISSING"
    FAIL=1
  fi
}

check_optional_trace() {
  _trace="$1"
  printf "CHECK: trace.jsonl ... "
  if [ -h "$_trace" ]; then
    echo "UNSAFE (must be absent or a non-symlink regular file)"
    FAIL=1
  elif [ -e "$_trace" ]; then
    if [ -f "$_trace" ]; then
      if ! command -v node >/dev/null 2>&1; then
        echo "INVALID (node is required for strict JSONL schema validation)"
        FAIL=1
      elif ! _trace_error=$(node - "$_trace" 2>&1 <<'NODE'
const fs = require('node:fs');

function fail(message) {
  process.stderr.write(message);
  process.exit(1);
}

let text;
try {
  text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(process.argv[2]));
} catch {
  fail('invalid UTF-8');
}
if (text === '') process.exit(0);
if (!text.endsWith('\n')) fail('nonempty trace must end with newline');
const qualifiers = {
  track: ['s', new Set(['took', 'refused', 'completed', 'failed'])],
  issue: ['sev', new Set(['low', 'medium', 'high', 'critical'])],
  insight: ['cat', new Set(['pattern', 'architecture', 'performance', 'security', 'convention', 'debt'])],
};
for (const [index, line] of text.slice(0, -1).split('\n').entries()) {
  let row;
  try { row = JSON.parse(line); } catch { fail(`line ${index + 1}: invalid JSON`); }
  if (row === null || Array.isArray(row) || typeof row !== 'object') {
    fail(`line ${index + 1}: expected object`);
  }
  if (!Object.prototype.hasOwnProperty.call(qualifiers, row.k)) {
    fail(`line ${index + 1}: invalid kind`);
  }
  const [qualifier, values] = qualifiers[row.k];
  const expected = ['k', qualifier, 'sid', 'src', 'ts', 'txt'].sort();
  const actual = Object.keys(row).sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    fail(`line ${index + 1}: wrong fields`);
  }
  if (typeof row.ts !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(row.ts)) {
    fail(`line ${index + 1}: invalid timestamp`);
  }
  const parsedTimestamp = new Date(row.ts);
  if (Number.isNaN(parsedTimestamp.valueOf())
      || parsedTimestamp.toISOString().replace('.000Z', 'Z') !== row.ts) {
    fail(`line ${index + 1}: invalid timestamp`);
  }
  if (typeof row.sid !== 'string' || !/^[A-Za-z0-9._-]{8}$/.test(row.sid)) {
    fail(`line ${index + 1}: sid must be exactly 8 safe ASCII characters`);
  }
  if (typeof row.src !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(row.src)) {
    fail(`line ${index + 1}: invalid source agent`);
  }
  if (!values.has(row[qualifier])) fail(`line ${index + 1}: invalid qualifier`);
  if (typeof row.txt !== 'string' || Array.from(row.txt).length > 100) {
    fail(`line ${index + 1}: invalid text`);
  }
}
NODE
      ); then
        echo "INVALID ($_trace_error)"
        FAIL=1
      else
        echo "OK"
      fi
    else
      echo "UNSAFE (must be absent or a non-symlink regular file)"
      FAIL=1
    fi
  else
    echo "ABSENT (trace-ops.sh creates it on first write)"
  fi
}

check_dir "teams dir" "$TEAM_DIR"
check_file "team.md" "$TEAM_DIR/team.md"
check_optional_trace "$TEAM_DIR/trace.jsonl"

# Project-local tracer: the only path a generated agent in .codex/agents/ can resolve
# (no plugin-root substitution there). Teams created before it existed simply lack it.
if [ ! -f "$TEAM_DIR/trace-ops.sh" ]; then
  echo "WARN: $TEAM_DIR/trace-ops.sh missing -- agents cannot trace, STATUS will report 0 tasks. Fix:"
  echo "      cp \"$SCRIPT_DIR/trace-ops.sh\" \"$TEAM_DIR/trace-ops.sh\" && chmod +x \"$TEAM_DIR/trace-ops.sh\""
fi

if [ ! -f "$TEAM_DIR/trace.jsonl" ]; then
  for old_file in tracking.md issues.md insights.md; do
    if [ -f "$TEAM_DIR/$old_file" ]; then
      echo "MIGRATE: old $old_file found without trace.jsonl. Run: trace-ops.sh migrate $TEAM_DIR"
      break
    fi
  done
fi

if [ -f "$TEAM_DIR/team.md" ]; then
  declared_agents_count=$(grep -cE '^\|[[:space:]]*Agents[[:space:]]*\|' "$TEAM_DIR/team.md" || true)
  declared_agents=""
  if [ "$declared_agents_count" -eq 1 ]; then
    declared_agents=$(sed -n 's/^|[[:space:]]*Agents[[:space:]]*|[[:space:]]*\([0-9][0-9]*\)[[:space:]]*|.*/\1/p' "$TEAM_DIR/team.md")
  fi
  if [ "$declared_agents_count" -ne 1 ] || [ -z "$declared_agents" ]; then
    echo "CHECK: declared Agents count ... FAIL (requires exactly one numeric | Agents | N | row)"
    FAIL=1
  fi

  # Metadata rows: all FOUR adjacent, Version/Content version/Generated by/Last update. ABSENT ALL FOUR, or
  # the 3 without Content version = legacy -> WARN + fix; subset/order/placeholder/malformed -> FAILS.
  meta_lines=$(grep -nE '^\|[[:space:]]*(Version|Content version|Generated by|Last update)[[:space:]]*\|' "$TEAM_DIR/team.md" || true)
  meta_order=$(printf '%s\n' "$meta_lines" | sed -n 's/^[0-9]*:|[[:space:]]*\([^|]*[^|[:space:]]\)[[:space:]]*|.*/\1/p' | tr '\n' '/' || true)
  meta_nums=$(printf '%s\n' "$meta_lines" | cut -d: -f1 | tr '\n' ' ' || true)
  case "$meta_order" in
    "" | "Version/Generated by/Last update/")
      echo "WARN: $TEAM_DIR/team.md has no | Version | / | Content version | / | Generated by | /"
      echo "      | Last update | header rows (team predates the content_version standard). Fix: run"
      echo "      \$brewcode:teams-setup upgrade, which fills them from the PLUGIN_VERSION: /"
      echo "      CONTENT_VERSION: / GENERATED_BY: / LAST_UPDATED: lines of detect-mode.sh and appends"
      echo "      the trailing Version column to the ## Agents table."
      ;;
    "Version/Content version/Generated by/Last update/")
      # shellcheck disable=SC2086
      set -- $meta_nums
      if [ "$(($1 + 1))" -eq "$2" ] && [ "$(($2 + 1))" -eq "$3" ] && [ "$(($3 + 1))" -eq "$4" ]; then
        printf "CHECK: team.md metadata rows (order + adjacency) ... OK\n"
      else
        echo "CHECK: team.md metadata rows ... FAIL (correct order, but rows $1/$2/$3/$4 are not adjacent --"
        echo "      Created / Agents / Project must sit outside the quartet, never interleaved with it)"
        FAIL=1
      fi
      grep -Eq '^\|[[:space:]]*Version[[:space:]]*\|[[:space:]]*[0-9]+\.[0-9]+\.[0-9]+[[:space:]]*\|' "$TEAM_DIR/team.md" \
        || { echo "CHECK: team.md | Version | value ... FAIL (must be a bare X.Y.Z; a surviving {PLUGIN_VERSION} token fails here)"; FAIL=1; }
      grep -Eq '^\|[[:space:]]*Content version[[:space:]]*\|[[:space:]]*[0-9]+\.[0-9]+\.[0-9]+[[:space:]]*\|' "$TEAM_DIR/team.md" \
        || { echo "CHECK: team.md | Content version | value ... FAIL (must be a bare X.Y.Z; a surviving {CONTENT_VERSION} token fails here)"; FAIL=1; }
      grep -Eq '^\|[[:space:]]*Generated by[[:space:]]*\|[[:space:]]*brewcode:teams-setup[[:space:]]*\|' "$TEAM_DIR/team.md" \
        || { echo "CHECK: team.md | Generated by | value ... FAIL (must be brewcode:teams-setup)"; FAIL=1; }
      grep -Eq '^\|[[:space:]]*Last update[[:space:]]*\|[[:space:]]*[0-9]{4}-[0-9]{2}-[0-9]{2}[[:space:]]*\|' "$TEAM_DIR/team.md" \
        || { echo "CHECK: team.md | Last update | value ... FAIL (must be a bare YYYY-MM-DD)"; FAIL=1; }
      ;;
    *)
      echo "CHECK: team.md metadata rows ... FAIL"
      echo "      found [${meta_order}] -- the four rows must all be present, adjacent and in this order:"
      echo "      | Version | $PV |"
      echo "      | Content version | $CV |"
      echo "      | Generated by | brewcode:teams-setup |"
      echo "      | Last update | $TODAY |"
      FAIL=1
      ;;
  esac

  team_version=$(sed -n 's/^|[[:space:]]*Version[[:space:]]*|[[:space:]]*\([^|]*[^|[:space:]]\)[[:space:]]*|.*/\1/p' "$TEAM_DIR/team.md")
  team_last_update=$(sed -n 's/^|[[:space:]]*Last update[[:space:]]*|[[:space:]]*\([^|]*[^|[:space:]]\)[[:space:]]*|.*/\1/p' "$TEAM_DIR/team.md")

  # Intent guard policy: required | legacy-absent. Field-less old team migratable; with shared contract it is
  # mandatory and roster must match exactly.
  intent_guard_policy=""
  intent_guard_policy_count=$(grep -cE '^\|[[:space:]]*Intent guard[[:space:]]*\|' "$TEAM_DIR/team.md" || true)
  if [ "$intent_guard_policy_count" -eq 1 ]; then
    intent_guard_policy=$(sed -n 's/^|[[:space:]]*Intent guard[[:space:]]*|[[:space:]]*\([^|]*[^|[:space:]]\)[[:space:]]*|.*/\1/p' "$TEAM_DIR/team.md")
  fi

  # New teams centralize the repeated member contract once. Absence remains safe only for a fully
  # legacy roster; a compact profile with no destination contract is an interrupted-install defect.
  shared_contract_present=0
  if ! grep -qF '## Shared Agent Contract' "$TEAM_DIR/team.md"; then
    echo "WARN: $TEAM_DIR/team.md has no Shared Agent Contract (legacy team). Fix: \$brewcode:teams-setup upgrade"
  else
    shared_contract_present=1
    shared_bad=0
    if [ "$intent_guard_policy_count" -ne 1 ]; then
      echo "CHECK: Intent guard policy ... FAIL (current team.md requires exactly one policy row)"
      shared_bad=1
    else
      case "$intent_guard_policy" in
        required|legacy-absent) echo "CHECK: Intent guard policy ($intent_guard_policy) ... OK" ;;
        *) echo "CHECK: Intent guard policy ... FAIL (expected required or legacy-absent; found '$intent_guard_policy')"; shared_bad=1 ;;
      esac
    fi
    shared_count=$(grep -cF '## Shared Agent Contract' "$TEAM_DIR/team.md" || true)
    [ "$shared_count" -eq 1 ] \
      || { echo "CHECK: Shared Agent Contract ... FAIL (must occur exactly once; found $shared_count)"; shared_bad=1; }
    agent_defaults="|Agent defaults|active;$team_last_update;domain;$team_version|"
    agent_defaults_count=$(grep -cF "$agent_defaults" "$TEAM_DIR/team.md" || true)
    if [ "$agent_defaults_count" -ne 1 ]; then
      echo "CHECK: Agent defaults ... FAIL (expected exactly: $agent_defaults)"
      # One well-formed row with a stale date/version = stamp drift the U1c restamp rewrites.
      if [ "$(grep -cE '^\|Agent defaults\|active;[0-9]{4}-[0-9]{2}-[0-9]{2};domain;[0-9]+\.[0-9]+\.[0-9]+\|$' "$TEAM_DIR/team.md" || true)" -eq 1 ] \
        && [ "$(grep -cE '^\|[[:space:]]*Agent defaults[[:space:]]*\|' "$TEAM_DIR/team.md" || true)" -eq 1 ]; then
        add_debt team.md:stamp
      else
        shared_bad=1
      fi
    fi
    shared_contract=$(awk '
      /^## Shared Agent Contract$/ { active = 1 }
      /^## Agents$/ { active = 0 }
      active { print }
    ' "$TEAM_DIR/team.md")
    for shared_literal in \
      'Load this before task acceptance.' 'Gate Domain/Duplicate/Best:' 'Mismatch/duplicate/better' \
      'refuse+owner/link+return' 'accept -> trace took' 'execute only owned surfaces' 'exclusions win.' \
      'versionless project-local' 'T/trace-ops.sh' 'optional Bash once' \
      '`!=` retry/plugin root/env' 'Missing/fail' 'update/move/uninstall' \
      ".codex/teams/$TEAM_NAME/trace-ops.sh" \
      'bash "' '"$SID"' '"{AGENT_NAME}"' '"<kind>"' '"<state>"' '"<text>"' \
      'Track took/refused/completed/failed; took -> 1 terminal.' \
      'Issue low/medium/high/critical' 'insight pattern/architecture/performance/security/convention/debt.' \
      '`$SID`: 8 chars; if unset choose any 8-char marker.' \
      'Marker chars `[A-Za-z0-9._-]`.' \
      'verdict/path/check' '`path:line`' \
      'Return changed path/check only.' '!=bodies/output/log/preamble' \
      '!=content' 'Approx chars/4:' '>1000' '>2500' '<=3 lines.' \
      'Actual scale;' '!=imagined' 'load/speculative' '10-user' '!=lock-contention' \
      'Class/module/test' '.codex/convention/' 'etalon' 'rules/conventions/docs' '!=replace'
    do
      printf '%s\n' "$shared_contract" | grep -qF "$shared_literal" \
        || { echo "CHECK: Shared Agent Contract ... FAIL (missing: $shared_literal)"; shared_bad=1; }
    done
    bulk_directive_count=$(printf '%s\n' "$shared_contract" | count_literal_occurrences 'Bulk ->')
    report_template_count=$(printf '%s\n' "$shared_contract" \
      | count_literal_occurrences '/YYYYMMDD-HHMMSS_{AGENT_NAME}/')
    report_root_matches=$(printf '%s\n' "$shared_contract" \
      | grep -oE 'Bulk -> `[^`]+/YYYYMMDD-HHMMSS_\{AGENT_NAME\}/`' || true)
    report_root_count=$(printf '%s\n' "$report_root_matches" | awk 'NF { count++ } END { print count + 0 }')
    report_root=$(printf '%s\n' "$report_root_matches" \
      | sed -n 's/.*Bulk -> `\([^`]*\)\/YYYYMMDD-HHMMSS_{AGENT_NAME}\/`.*/\1/p')
    if [ "$bulk_directive_count" -ne 1 ] || [ "$report_template_count" -ne 1 ] || [ "$report_root_count" -ne 1 ]; then
      echo "CHECK: Shared report root ... FAIL (expected exactly one Bulk directive, one report template, and one resolved path; found $bulk_directive_count/$report_template_count/$report_root_count)"
      shared_bad=1
    else
      if valid_report_root "$report_root"; then
        echo "CHECK: Shared report root ($report_root) ... OK"
      else
        echo "CHECK: Shared report root ... FAIL (unsafe or unresolved project-relative path: '$report_root')"
        shared_bad=1
      fi
    fi
    guard_shared_literal='`intent-guard` is review-only, keeps its own output contract, and never implements.'
    guard_shared_count=$(printf '%s\n' "$shared_contract" | count_literal_occurrences "$guard_shared_literal")
    guard_mention_count=$(printf '%s\n' "$shared_contract" | count_literal_occurrences 'intent-guard')
    if printf '%s\n' "$shared_contract" | grep -qF '{INTENT_GUARD_SHARED_CONTRACT}'; then
      echo "CHECK: Shared intent-guard contract ... FAIL (unresolved policy-conditional placeholder)"
      shared_bad=1
    fi
    case "$intent_guard_policy" in
      required)
        if [ "$guard_shared_count" -ne 1 ]; then
          echo "CHECK: Shared intent-guard contract ... FAIL (required needs exact sentence once; found $guard_shared_count)"
          shared_bad=1
        elif [ "$guard_mention_count" -ne 1 ]; then
          echo "CHECK: Shared intent-guard contract ... FAIL (required permits exactly one total intent-guard mention; found $guard_mention_count)"
          shared_bad=1
        fi
        ;;
      legacy-absent)
        if [ "$guard_shared_count" -ne 0 ] || [ "$guard_mention_count" -ne 0 ]; then
          echo "CHECK: Shared intent-guard contract ... FAIL (legacy-absent must not name a phantom role)"
          shared_bad=1
        fi
        ;;
    esac
    [ "$shared_bad" -eq 0 ] \
      && echo "CHECK: Shared Agent Contract ... OK" \
      || FAIL=1
  fi

  in_agents=0
  past_header=0
  found_agents=0
  intent_guard_count=0
  intent_guard_cells_ok=1
  intent_guard_stamp_ok=1
  unique_domain_rows=0
  seen_agent_ids="|"
  while IFS= read -r line; do
    case "$line" in
      "## Agents"*) in_agents=1; past_header=0; continue ;;
      "## "*) [ "$in_agents" -eq 1 ] && break ;;
    esac
    [ "$in_agents" -eq 0 ] && continue
    case "$line" in
      "|"*)
        if is_separator_row "$line"; then past_header=1; continue; fi
        [ "$past_header" -eq 0 ] && continue
        found_agents=1
        agent=$(printf '%s' "$line" | cut -d'|' -f2 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' | sed 's/`//g')
        [ -z "$agent" ] && continue
        if ! valid_agent_id "$agent"; then
          echo "CHECK: agent '$agent' ... FAIL (not an agent id: must match ^[a-z0-9][a-z0-9-]*\$ --"
          echo "      a roster value carrying '/', '..' or a leading '.' escapes .codex/agents/ and would be"
          echo "      moved by 'disable' and deleted by 'cleanup'/'purge'. Fix team.md's ## Agents table)"
          FAIL=1
          continue
        fi
        if [ "$agent" != "intent-guard" ] \
          && [ "$(printf '%s' "$line" | cut -d'|' -f5 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')" = "removed" ]; then
          echo "CHECK: agent $agent ... REMOVED"
          echo "  WARN: legacy Status removed row (file deleted by cleanup); upgrade drops the row"
          REMOVED=$((REMOVED + 1))
          continue
        fi
        case "$seen_agent_ids" in
          *"|$agent|"*)
            echo "CHECK: roster name '$agent' ... FAIL (duplicate roster name)"
            FAIL=1
            ;;
          *)
            seen_agent_ids="${seen_agent_ids}${agent}|"
            if [ "$agent" != "intent-guard" ]; then
              agent_kind=$(printf '%s' "$line" | cut -d'|' -f7 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
              case "$agent_kind" in
                ''|domain) unique_domain_rows=$((unique_domain_rows + 1)) ;;
                *) echo "CHECK: agent '$agent' kind ... FAIL (domain rows require Kind domain or blank)"; FAIL=1 ;;
              esac
            fi
            ;;
        esac
        if [ "$agent" = "intent-guard" ]; then
          intent_guard_count=$((intent_guard_count + 1))
          agent_domain=$(printf '%s' "$line" | cut -d'|' -f3 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
          agent_mission=$(printf '%s' "$line" | cut -d'|' -f4 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
          agent_status=$(printf '%s' "$line" | cut -d'|' -f5 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
          agent_updated=$(printf '%s' "$line" | cut -d'|' -f6 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
          agent_kind=$(printf '%s' "$line" | cut -d'|' -f7 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
          agent_version=$(printf '%s' "$line" | cut -d'|' -f8 | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
          if [ "$agent_domain" != "--" ] \
            || [ "$agent_mission" != "Anti-drift check: what was ASKED vs what was DELIVERED" ] \
            || [ "$agent_status" != "active" ] \
            || [ "$agent_kind" != "review-only" ]; then
            intent_guard_cells_ok=0
          elif [ "$agent_updated" != "$team_last_update" ] || [ "$agent_version" != "$team_version" ]; then
            intent_guard_stamp_ok=0
          fi
        fi
        if [ "$agent" != "intent-guard" ] && agent_owner=$(sh "$SCRIPT_DIR/agent-generator.sh" "$agent" 2>/dev/null); then
          echo "CHECK: agent $agent ... FOREIGN (owned by $agent_owner)"
          echo "  WARN: not a team member; teams never verifies, moves or restamps it."
          echo "        Fix: \$brewcode:teams-setup upgrade drops this roster row and leaves the file untouched"
          FOREIGN=$((FOREIGN + 1))
          continue
        fi
        printf "CHECK: agent %s ... " "$agent"
        # BOTH copies checked FIRST (live-first if/parked-elif hid collision); `.codex/agents/` is project-global,
        # live file may be foreign -> `enable` never guesses.
        if [ -f ".codex/agents/${agent}.toml" ] && [ -f ".codex/agents/${agent}.toml.disabled" ]; then
          echo "CONFLICT"
          echo "  CONFLICT: both .codex/agents/${agent}.toml and .codex/agents/${agent}.toml.disabled exist."
          echo "        The parked copy cannot be restored without overwriting the live one, and 'enable'"
          echo "        refuses while both are there. Keep the copy you want, delete or rename the other."
          CONFLICT=$((CONFLICT + 1))
          FAIL=1
        elif [ -f ".codex/agents/${agent}.toml" ]; then
          # BEGIN LIVE CLIENT AGENT CHECK
          native_kind=domain
          [ "$agent" = "intent-guard" ] && native_kind=review-only
          set +e
          native_out=$(check_native_agent ".codex/agents/${agent}.toml" "$agent" "$native_kind")
          native_rc=$?
          set -e
          if [ "$native_rc" -eq 0 ]; then
            echo "OK"
            if [ "$native_kind" = "domain" ] && [ "$shared_contract_present" -ne 1 ]; then
              echo "  CHECK: compact six-heading profile ... FAIL (shared team contract missing; interrupted install/unsafe migration)"
              FAIL=1
            elif [ "$native_kind" = "domain" ]; then
              echo "  CHECK: structurally parsed six-heading developer_instructions ... OK"
            fi
          else
            echo "FAIL"
            printf '%s
' "$native_out"
            FAIL=1
          fi
          # END LIVE CLIENT AGENT CHECK
        elif [ -f ".codex/agents/${agent}.toml.disabled" ]; then
          # Parked by `disable`: the body is intact, only the .md extension that
          # Codex discovers on is withheld. A reversible state, not a defect.
          echo "DISABLED"
          if [ "$agent" != "intent-guard" ]; then
            set +e
            description_out=$(check_agent_description ".codex/agents/${agent}.toml.disabled")
            description_rc=$?
            set -e
            if [ "$description_rc" -eq 0 ]; then
              echo "  CHECK: description <=100 characters ... OK"
            else
              printf '%s\n' "$description_out"
              add_debt "$agent"
            fi
          fi
          DISABLED=$((DISABLED + 1))
        else
          # Upgrade asks: re-create via agent-creator or drop the row.
          echo "MISSING"
          add_debt "$agent"
        fi
        ;;
    esac
  done < "$TEAM_DIR/team.md"
  if [ "$in_agents" -eq 1 ] && [ "$found_agents" -eq 0 ]; then
    echo "WARN: no agents found in table"
  fi
  if [ "$in_agents" -eq 0 ]; then
    echo "WARN: no ## Agents section in team.md"
  fi
  # SKILL.md C4: 2800 chars/700 tokens up to 13 domain rows; each row past 13 adds 80 chars/20 tokens.
  extra_rows=$((unique_domain_rows > 13 ? unique_domain_rows - 13 : 0))
  max_chars=$((2800 + 80 * extra_rows))
  max_tokens=$((700 + 20 * extra_rows))
  team_chars=$(wc -m < "$TEAM_DIR/team.md" | tr -d '[:space:]')
  if [ "$TOKENS" -eq 1 ]; then
    team_tokens=$(python3 -I -S "$TOKENIZER_PREPARER" run "$TOKEN_COUNTER" "$TEAM_DIR/team.md")
  else
    team_tokens=0
  fi
  team_token_note="$team_tokens exact o200k tokens"
  [ "$TOKENS" -eq 1 ] || team_token_note="tokens not counted"
  if [ "$team_chars" -le "$max_chars" ] && [ "$team_tokens" -le "$max_tokens" ]; then
    echo "CHECK: full team.md ceiling ... OK ($team_chars chars, $team_token_note; $unique_domain_rows domain rows)"
  else
    echo "CHECK: full team.md ceiling ... FAIL ($team_chars chars, $team_token_note; maximum $max_chars chars and $max_tokens tiktoken 0.13.0/o200k_base tokens for $unique_domain_rows domain rows)"
    add_debt team.md:ceiling
  fi
  # A legacy removed row may or may not have been subtracted from Agents: both counts are valid.
  if [ -n "$declared_agents" ] && { [ "$declared_agents" -eq "$unique_domain_rows" ] \
    || [ "$declared_agents" -eq $((unique_domain_rows + REMOVED)) ]; }; then
    echo "CHECK: declared Agents count ... OK ($declared_agents unique domain rows)"
  elif [ -n "$declared_agents" ]; then
    echo "CHECK: declared Agents count ... FAIL (declared $declared_agents, found $unique_domain_rows unique domain rows)"
    FAIL=1
  fi
  case "$intent_guard_policy" in
    required)
      if [ "$intent_guard_count" -ne 1 ]; then
        echo "CHECK: intent-guard roster contract ... FAIL (policy required needs exactly one row; found $intent_guard_count)"
        FAIL=1
      elif [ "$intent_guard_cells_ok" -ne 1 ] || [ "$intent_guard_stamp_ok" -ne 1 ]; then
        echo "CHECK: intent-guard roster contract ... FAIL (fixed cells require --, anti-drift mission, active, team Last update, review-only, and team Version)"
        if [ "$intent_guard_cells_ok" -ne 1 ]; then FAIL=1; else add_debt team.md:stamp; fi
      else
        echo "CHECK: intent-guard roster contract ... OK"
      fi
      ;;
    legacy-absent)
      if [ "$intent_guard_count" -ne 0 ]; then
        echo "CHECK: intent-guard roster contract ... FAIL (policy legacy-absent requires zero rows; found $intent_guard_count)"
        FAIL=1
      fi
      ;;
    "")
      if [ "$shared_contract_present" -eq 0 ]; then
        if [ "$intent_guard_count" -eq 0 ]; then
          echo "WARN: legacy team has no intent-guard row; upgrade records policy legacy-absent without adding a role"
        else
          echo "WARN: legacy intent-guard roster row predates the explicit required policy. Fix: \$brewcode:teams-setup upgrade"
        fi
      fi
      ;;
  esac
fi

printf 'DISABLED_AGENTS:%s\n' "$DISABLED"
printf 'CONFLICT_AGENTS:%s\n' "$CONFLICT"
printf 'FOREIGN_AGENTS:%s\n' "$FOREIGN"
printf 'REMOVED_ROWS:%s\n' "$REMOVED"
# shellcheck disable=SC2086
set -- $DEBT_ITEMS
printf 'REPAIRABLE_DEBT:%s\n' "$#${DEBT_ITEMS:+ $DEBT_ITEMS}"
if [ "$FAIL" -eq 0 ]; then echo "CORE_CHECKS:PASS"; else echo "CORE_CHECKS:FAIL"; fi
[ -z "$DEBT_ITEMS" ] || FAIL=1

if [ "$FAIL" -eq 0 ]; then
  if [ "$DISABLED" -gt 0 ]; then
    echo "VERIFY: PASS (team DISABLED -- $DISABLED agent file(s) parked as .toml.disabled)"
  else
    echo "VERIFY: PASS"
  fi
  exit 0
else
  echo "VERIFY: FAIL"
  exit 1
fi
