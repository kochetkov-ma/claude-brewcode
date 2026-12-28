#!/bin/sh
# validate-skill.sh <skill-dir> — validate a Claude Code skill directory.
# Exit: 0 = all checks pass (warnings allowed), 1 = any check fails.
set -eu

SKILL_DIR="${1:-}"
if [ -z "$SKILL_DIR" ]; then
    echo "Usage: validate-skill.sh <skill-dir>"
    exit 1
fi

PASS=0
FAIL=0
WARN=0

check() {
    if [ "$1" = "ok" ]; then
        PASS=$((PASS + 1))
        echo "✅ $2"
    else
        FAIL=$((FAIL + 1))
        echo "❌ $2"
    fi
}

# Non-fatal: a warning never changes the exit code.
warn() {
    WARN=$((WARN + 1))
    echo "⚠️  $1"
}

# 1. No lowercase skill.md (glob yields the on-disk name: exact case on a case-insensitive FS)
LOWER_SKILL=0
for ENTRY in "$SKILL_DIR"/*; do
    if [ "${ENTRY##*/}" = "skill.md" ]; then LOWER_SKILL=1; fi
done
if [ "$LOWER_SKILL" -eq 1 ]; then
    check fail "skill.md found — must be SKILL.md (uppercase)"
else
    check ok "No lowercase skill.md"
fi

# 2. SKILL.md exists
SKILL_FILE="$SKILL_DIR/SKILL.md"
if [ ! -f "$SKILL_FILE" ]; then
    check fail "SKILL.md not found in $SKILL_DIR"
    echo ""
    echo "=== Result: $PASS passed, $FAIL failed ==="
    exit 1
fi
check ok "SKILL.md exists"

# 3. Frontmatter delimiters (opening and closing ---)
# `|| true`: grep -c prints 0 on no match and exits 1
FM_COUNT=$(grep -c '^---$' "$SKILL_FILE" 2>/dev/null || true); FM_COUNT=${FM_COUNT:-0}
if [ "$FM_COUNT" -ge 2 ]; then
    check ok "Frontmatter has opening and closing --- delimiters"
else
    check fail "Frontmatter missing --- delimiters (found $FM_COUNT, need 2+)"
fi

# CC reads frontmatter only when the opening --- is line 1; else the whole file is skill content.
if [ "$(head -n 1 "$SKILL_FILE" | tr -d '\r')" = "---" ]; then
    check ok "Opening --- is line 1"
else
    check fail "Opening --- must be line 1 of SKILL.md (else CC drops all frontmatter fields)"
fi

# Frontmatter = the lines between the FIRST two --- delimiters, by line number: a sed range
# (`/^---$/,/^---$/`) reopens on every `---` divider in the body and pulls body text in.
FM_CLOSE=$(grep -n '^---$' "$SKILL_FILE" 2>/dev/null | sed -n '2s/:.*//p')
if [ -n "${FM_CLOSE:-}" ] && [ "$FM_CLOSE" -gt 1 ] 2>/dev/null; then
    FRONTMATTER=$(sed -n "2,$((FM_CLOSE - 1))p" "$SKILL_FILE" 2>/dev/null || true)
else
    FRONTMATTER=""
fi

# 3b. FM size: CC 2.1.340 fails FM over 65536 UTF-16 units (JS length, trailing \n incl.; probed).
# Locale-free UTF-8 -> UTF-16: bytes minus continuation bytes, plus 1 per 4-byte lead.
FM_UNITS=0
if [ -n "${FM_CLOSE:-}" ] && [ "$FM_CLOSE" -gt 2 ] 2>/dev/null; then
    _cp=$(sed -n "2,$((FM_CLOSE - 1))p" "$SKILL_FILE" | LC_ALL=C tr -d '\200-\277' | LC_ALL=C wc -c | tr -d ' ')
    _astral=$(sed -n "2,$((FM_CLOSE - 1))p" "$SKILL_FILE" | LC_ALL=C tr -cd '\360-\367' | LC_ALL=C wc -c | tr -d ' ')
    FM_UNITS=$((_cp + _astral))
fi
if [ "$FM_UNITS" -gt 65536 ]; then
    check fail "frontmatter $FM_UNITS chars, over 64 KB (65536 chars): CC 2.1.340+ does not load it (/status names it)"
else
    check ok "Frontmatter $FM_UNITS chars (max 65536)"
fi

# 3c. Tab indentation breaks the YAML; other parse errors: `claude plugin validate <skills folder>`.
if printf '%s\n' "$FRONTMATTER" | grep -q "^ *$(printf '\t')[[:space:]]*[^[:space:]]"; then
    check fail "Tab indents a frontmatter line -- CC may drop all fields, disable-model-invocation included; use spaces"
fi

# 4. name: bare kebab-case (spec: no leading/trailing/double hyphen), <=64 chars, == dir name, no
# `plugin:` prefix (Claude Code adds it).
NAME=$(echo "$FRONTMATTER" | grep -E '^name:' | head -1 | sed 's/^name:[[:space:]]*//' | tr -d '"' | tr -d "'" || true)
DIR_NAME=$(basename "$(cd "$SKILL_DIR" 2>/dev/null && pwd || echo "$SKILL_DIR")")
if [ -z "$NAME" ]; then
    check fail "name field missing in frontmatter"
elif [ ${#NAME} -gt 64 ]; then
    check fail "name too long (${#NAME} chars, max 64)"
elif echo "$NAME" | grep -qE '^[a-z0-9][a-z0-9-]*:'; then
    check fail "name '$NAME' carries a plugin prefix — Claude Code adds it, use bare '${NAME#*:}'"
elif ! printf '%s\n' "$NAME" | LC_ALL=C grep -qE '^[a-z0-9]+(-[a-z0-9]+)*$'; then
    check fail "name '$NAME' is not valid kebab-case (a-z/0-9 words joined by single hyphens)"
elif [ "$NAME" != "$DIR_NAME" ]; then
    check fail "name '$NAME' does not match directory '$DIR_NAME'"
else
    check ok "name: '$NAME' (${#NAME} chars)"
fi
# Reserved names warn, not fail: most depend on the machine (frontmatter-fields.md Reserved names).
case "$NAME" in
    synced|anthropic-skills|computer-use|ship|ship-local|steward) warn "name '$NAME' is reserved -- the skill may not load; rename it" ;;
    verify|simplify) echo "$FRONTMATTER" | grep -qE '^disable-model-invocation:[[:space:]]*true' \
        || warn "name '$NAME': Claude runs this skill before every commit; rename it or set disable-model-invocation: true" ;;
esac

# 5. description field: present, max 1024 chars, not multiline (no | after description:)
DESC_LINE=$(echo "$FRONTMATTER" | grep -E '^description:' | head -1 || true)
if [ -z "$DESC_LINE" ]; then
    check fail "description field missing in frontmatter"
else
    # Check for multiline indicator (| or > after description:)
    if echo "$DESC_LINE" | grep -qE '^description:[[:space:]]*[|>]'; then
        check fail "description uses multiline syntax (| or >) — must be single line"
    else
        DESC=$(echo "$DESC_LINE" | sed 's/^description:[[:space:]]*//' | tr -d '"' | tr -d "'")
        # Characters in every locale (dash and LC_ALL=C count bytes): UTF-8 continuation bytes dropped.
        DESC_LEN=$(printf '%s' "$DESC" | LC_ALL=C tr -d '\200-\277' | LC_ALL=C wc -c | tr -d ' ')
        if [ "$DESC_LEN" -gt 1024 ]; then
            check fail "description too long ($DESC_LEN chars, max 1024)"
        elif [ -z "$DESC" ]; then
            check fail "description is empty"
        else
            check ok "description: $DESC_LEN chars"
            [ "$DESC_LEN" -le 400 ] || warn "description is $DESC_LEN chars, house limit 400"
            if echo "$FRONTMATTER" | grep -qE '^disable-model-invocation:[[:space:]]*true' && echo "$DESC" | grep -qi 'triggers'; then
                warn "description lists triggers, but disable-model-invocation: true keeps it from the model: use one plain sentence"
            fi
            # CC tolerates it; strict YAML consumers (claude.ai upload, Skills API) reject `: ` / ` #` in a plain scalar.
            case "$DESC_LINE" in
                "description: \""*|"description: '"*) ;;
                *) if printf '%s\n' "${DESC_LINE#description:}" | grep -qE ': | #'; then
                    warn "description is unquoted and holds ': ' or ' #' -- strict YAML parsers reject it, quote it"
                fi ;;
            esac
        fi
    fi
fi

# 6. Body (content after frontmatter) is non-empty.
BODY=$(tail -n +"$((${FM_CLOSE:-0} + 1))" "$SKILL_FILE" 2>/dev/null | grep -v '^$' || true)
if [ -z "$BODY" ]; then
    check fail "Body content after frontmatter is empty"
else
    BODY_LINES=$(echo "$BODY" | wc -l | tr -d ' ')
    check ok "Body content present ($BODY_LINES non-empty lines)"
fi

# 7-10. Prompt contract v3 (prompt-contract.md). Not needed by a skill without modes that writes nothing,
# nor by one shared with other runtimes: the author judges that, the script only catches contradictions.
ABS_SKILL_DIR=$(cd "$SKILL_DIR" 2>/dev/null && pwd || echo "$SKILL_DIR")
ARG_HINT=$(echo "$FRONTMATTER" | grep -E '^argument-hint:' | head -1 | sed 's/^argument-hint:[[:space:]]*//' | tr -d '"' | tr -d "'" || true)
HAS_SECTION=0; if echo "$BODY" | grep -q '^## Prompt contract'; then HAS_SECTION=1; fi
# allowed-tools with the lines of a `- ` list.
GRANTS=$(printf '%s\n' "$FRONTMATTER" | sed -n '/^allowed-tools:/,/^[A-Za-z]/{/^allowed-tools:/p;/^[ -]/p;}')

# Mode table = first table with a `Mutates?` column, in SKILL.md or references/*.md: "<rows> <rows not `no`> <keyword columns>".
set -- "$SKILL_FILE"
for REF in "$SKILL_DIR"/references/*.md; do if [ -f "$REF" ]; then set -- "$@" "$REF"; fi; done
MODES_RC=0
MODES=$(awk '
    { row = $0; gsub(/\\[|]/, "/", row) }
    s && row !~ /^[|]/ { exit }
    s { if (row !~ /^[|: -]+$/) { split(row, c, "|"); v = tolower(c[col]); gsub(/[ \t`]/, "", v); d++; if (v !~ /^no/) w++ }; next }
    row ~ /^[|]/ && tolower(row) ~ /mutates[?]/ {
        n = split(row, c, "|"); for (i = 1; i <= n; i++) if (tolower(c[i]) ~ /mutates[?]/) col = i
        s = 1; k = (tolower(row) ~ /keyword/)
    }
    END { print d + 0, w + 0, k + 0 }' "$@") || MODES_RC=$?
[ "$MODES_RC" -eq 0 ] || { check fail "mode table scan crashed: awk rc $MODES_RC"; MODES="0 0 0"; }
MODE_ROWS=${MODES%% *}; KEYWORD_COLS=${MODES##* }; MUTATING=${MODES#* }; MUTATING=${MUTATING%% *}

# 7. argument-hint is optional; when present it is prompt-first.
case "$ARG_HINT" in
    '') if [ "$HAS_SECTION" -eq 1 ]; then warn "prompt contract without argument-hint: no autocomplete hint (fine only for a skill shared with other runtimes)"; fi ;;
    '[prompt]'*) check ok "argument-hint is prompt-first: '$ARG_HINT'" ;;
    *) check fail "argument-hint '$ARG_HINT' does not start with [prompt]" ;;
esac
# Modes declared in the hint: `<...>` groups are targets, `[fast|max]` sizes, groups that open with `-` flags (stripped twice: they nest).
HINT_MODES=0
if echo "$ARG_HINT" | sed -e 's/\[prompt\]//g' -e 's/\[fast|max\]//g' -e 's/<[^>]*>//g' -e 's/\[ *-[^][]*\]//g' \
    -e 's/\[ *-[^][]*\]//g' -e 's/\[[^][a-zA-Z0-9]*\]//g' | grep -q '|'; then HINT_MODES=1; fi

# 8. Section: required by a hint, a mode table, or a Write/Edit grant in a Claude-only skill.
WHY=""
if [ -n "$ARG_HINT" ]; then WHY="argument-hint"
elif [ "$MODE_ROWS" -ge 2 ]; then WHY="mode table"
elif echo "$FRONTMATTER" | grep -qE '^(user-invocable|disable-model-invocation):' \
    && echo "$FRONTMATTER" | grep -E '^allowed-tools:' | grep -qE '(^|[^A-Za-z])(Write|Edit)([^A-Za-z]|$)'; then WHY="Write/Edit in allowed-tools"
fi
if [ "$HAS_SECTION" -eq 1 ]; then check ok "## Prompt contract section present"
elif [ -n "$WHY" ]; then check fail "## Prompt contract section missing, required by: $WHY (prompt-contract.md)"
else check ok "No prompt contract (right only without modes and writes, or for a skill shared with other runtimes)"
fi

# 9. The line that opens the final report. A PLAN block before a tool call never reaches the user (prompt-contract.md).
if [ "$HAS_SECTION" -eq 1 ]; then
    if echo "$BODY" | grep -q '^Start the final report with one line'; then check ok "Report line present"
    else check fail "Report line missing: 'Start the final report with one line ...' (prompt-contract.md)"
    fi
    # A skill that asks says what `auto` does and what happens when nobody can answer, in any wording.
    SECTION=$(printf '%s\n' "$BODY" | sed -n '/^## Prompt contract/,/^## /p')
    case "$GRANTS$SECTION" in *AskUserQuestion*)
        case "$SECTION" in
            *'`auto`'*'no `AskUserQuestion` tool'*|*'`auto`'*obody*|*obody*'`auto`'*) ;;
            *) warn "the section has no rule for a run without questions: copy the \`auto\` sentences of prompt-contract.md" ;;
        esac ;;
    esac
    if echo "$BODY" | grep -qE '^PLAN( |$)'; then check fail "PLAN block: text before a tool call is condensed, use the report line"; fi
fi

# 10. Mode table: required when the hint declares modes.
if [ "$MODE_ROWS" -ge 2 ]; then check ok "Mode table ($MODE_ROWS modes, $MUTATING mutating)"
elif [ "$HINT_MODES" -eq 1 ]; then check fail "Mode table missing: the hint declares modes, add | Mode | What it does | Mutates? |"
fi
if [ "$KEYWORD_COLS" -eq 1 ]; then warn "mode table has keyword columns: the contract chooses by meaning, drop them"; fi

# 11. Unknown top-level frontmatter key -> warning, never fail. Allow-list = the 20 native fields
# (brewcode/references/frontmatter-fields.md) + house keys (`cli`/`version`, stamps, freshness fields).
ALLOWED_KEYS="name description when_to_use disable-model-invocation user-invocable arguments \
argument-hint allowed-tools disallowed-tools model effort context background agent hooks paths \
shell metadata license compatibility cli version content_version generated_by last_updated \
doc_type surface_files refs_cksum update_every update_mode update_compress update_protocol"
FM_KEYS=$(echo "$FRONTMATTER" | grep -E '^[a-zA-Z_-]+:' | sed -E 's/^([a-zA-Z_-]+):.*/\1/' | sort -u || true)
UNKNOWN_KEYS=""
for k in $FM_KEYS; do
    case " $ALLOWED_KEYS " in
        *" $k "*) ;;
        *) UNKNOWN_KEYS="$UNKNOWN_KEYS $k" ;;
    esac
done
if [ -n "$UNKNOWN_KEYS" ]; then
    warn "Unknown frontmatter key(s):$UNKNOWN_KEYS -- not a native or house key (frontmatter-fields.md); own data goes under metadata:"
else
    check ok "All frontmatter keys recognized"
fi

# 12. Bare top-level 'once:'.
if echo "$FRONTMATTER" | grep -qE '^once:'; then
    check fail "'once' found as a top-level frontmatter field -- it belongs on a hook entry (hooks.<Event>[].hooks[].once)"
else
    check ok "No top-level 'once' field"
fi

# 13. agent: outside the built-ins -> warning only: the frontmatter cannot tell a custom agent from a typo.
AGENT_VAL=$(echo "$FRONTMATTER" | grep -E '^agent:' | head -1 | sed 's/^agent:[[:space:]]*//' | tr -d '"' | tr -d "'" || true)
if [ -n "$AGENT_VAL" ]; then
    case "$AGENT_VAL" in
        Explore|Plan|general-purpose) check ok "agent: '$AGENT_VAL' is a built-in SA type" ;;
        *) warn "agent: '$AGENT_VAL' is not a built-in (Explore, Plan, general-purpose) -- fine only for an existing custom agent" ;;
    esac
fi

# 14. UTF-8 BOM.
BOM=$(head -c 3 "$SKILL_FILE" 2>/dev/null | od -An -tx1 | tr -d ' \n' || true)
if [ "$BOM" = "efbbbf" ]; then
    check fail "UTF-8 BOM detected at file start -- strip it"
else
    check ok "No UTF-8 BOM"
fi

# 15. `$<digit>` in the body is replaced at load (0-based, fences included) once enough arguments
# are passed. Skipped as safe: `\$1`, `${1}`, `$(1)`, and `$1x`, `$20` (a word character follows).
SCAN_RC=0
DOLLAR_N=$(awk -v s="${FM_CLOSE:-0}" 'NR > s && /(^|[^\\])\$[0-9]([^A-Za-z0-9_]|$)/ { printf "%s%d", (n++ ? "," : ""), NR }' "$SKILL_FILE") || SCAN_RC=$?
if [ "$SCAN_RC" -ne 0 ]; then
    check fail "positional scan crashed: awk rc $SCAN_RC"
elif [ -n "$DOLLAR_N" ]; then
    check fail "Positional \$N at line(s) $DOLLAR_N is substituted at load -- write shell \${1}, awk \$(1), prose \\\$1"
else
    check ok "No bare positional \$N in the body"
fi

# 16. Path tokens: only the exact `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_SKILL_DIR}` are substituted at load.
# The unbraced and `:-x` forms reach the shell verbatim, where the variable is unset.
SCAN_RC=0
ROOT_FORM=$(awk -v s="${FM_CLOSE:-0}" 'NR > s && /\$CLAUDE_(PLUGIN_ROOT|SKILL_DIR)|\$\{CLAUDE_(PLUGIN_ROOT|SKILL_DIR)[^}]/ { printf "%s%d", (n++ ? "," : ""), NR }' "$SKILL_FILE") || SCAN_RC=$?
if [ "$SCAN_RC" -ne 0 ]; then
    check fail "path-token scan crashed: awk rc $SCAN_RC"
elif [ -n "$ROOT_FORM" ]; then
    check fail "Path token at line(s) $ROOT_FORM is not the exact \${CLAUDE_PLUGIN_ROOT} or \${CLAUDE_SKILL_DIR} -- not substituted, unset in Bash"
else
    check ok "Path tokens spelled exactly or absent"
fi

# 17. context: `fork` is the only documented value.
CONTEXT_VAL=$(echo "$FRONTMATTER" | grep -E '^context:' | head -1 | sed 's/^context:[[:space:]]*//' | tr -d '"' | tr -d "'" || true)
if [ -n "$CONTEXT_VAL" ] && [ "$CONTEXT_VAL" != "fork" ]; then
    check fail "context: '$CONTEXT_VAL' is not a documented value -- only 'fork' is"
fi

# 18. Length.
TOTAL_LINES=$(wc -l < "$SKILL_FILE" | tr -d ' ')
if [ "$TOTAL_LINES" -gt 500 ]; then
    warn "SKILL.md is $TOTAL_LINES lines (recommended: under 500) -- move on-demand detail to references/"
fi

# 19-24: one fence-aware body scan; emits "<id> <line>". Load-time substitution hits fences and prose
# alike: `$ARGUMENTS` (any suffix; `\$ARGUMENTS` renders literal) and the exact braced CLAUDE_* tokens.
PLUGIN_SKILL=0
[ -f "$(dirname "$(dirname "$ABS_SKILL_DIR")")/.claude-plugin/plugin.json" ] && PLUGIN_SKILL=1
# shellcheck disable=SC2016  # awk program, not shell
SCAN_AWK='
function hit(id) { if (!refs || id == "24") print id, pfx FNR }
function pop() { st = substr(st, 1, length(st) - 1) }
function bashonly(str) { return str ~ /[$][{]?(PIPESTATUS|BASH_REMATCH|BASH_SOURCE)([^A-Za-z0-9_]|$)|[$][{][A-Za-z_][A-Za-z0-9_]*\[0\]/ }
# Shell lexer (same rules as .claude/scripts/check-skill-fences.sh), state across lines: st quote stack
# (\047 " ( a=ANSI-C), dbr [[ depth, ar (( parens, hd heredoc. u: quoted -> Q, [[ ]]/(( )) -> B; x keeps "..." text.
function lex(str,   i, n, c, cur, r) {
    u = ""; x = ""; n = length(str)
    for (i = 1; i <= n; i++) {
        c = substr(str, i, 1); cur = substr(st, length(st))
        if (cur == q || cur == "a") {
            u = u "Q"; x = x "Q"
            if (substr(str, i, 21) == "${CLAUDE_PROJECT_DIR}") hit("22")
            if (cur == "a" && c == "\\") { u = u "Q"; x = x "Q"; i++ } else if (c == q) pop()
            continue
        }
        if (c == "\\") { u = u "QQ"; x = x "QQ"; i++; continue }
        if (cur == "\"") {
            u = u "Q"; x = x c
            if (c == "\"") pop()
            else if (c == "$" && substr(str, i + 1, 1) == "(" && substr(str, i + 2, 1) != "(") { u = u "Q"; x = x "("; i++; st = st "(" }
            continue
        }
        if (c == "$" && substr(str, i + 1, 1) == q) { st = st "a"; u = u "QQ"; x = x "QQ"; i++; continue }
        if (c == q || c == "\"") { st = st c; u = u "Q"; x = x "Q"; continue }
        if (ar) { if (c == "(") ar++; else if (c == ")") ar--; u = u "B"; x = x c; continue }
        if (c == "(" && substr(str, i + 1, 1) == "(") { ar = 2; u = u "BB"; x = x "(("; i++; continue }
        if (dbr) {
            if (c == "]" && substr(str, i + 1, 1) == "]" && (i == 1 || substr(str, i - 1, 1) ~ /[ \t]/)) { dbr--; u = u "]]"; x = x "]]"; i++ }
            else { u = u "B"; x = x c }
            continue
        }
        if (c == "[" && substr(str, i + 1, 1) == "[" && (i == 1 || substr(u, length(u)) ~ /[ \t;&|(!]/) && substr(str, i + 2, 1) ~ /^[ \t]?$/) { dbr++; u = u "[["; x = x "[["; i++; continue }
        if (c == "#" && (i == 1 || substr(u, length(u)) ~ /[ \t;&|(]/)) break
        if (c == "<" && substr(str, i + 1, 1) == "<" && substr(str, i + 2, 1) != "<" && substr(u, length(u)) != "<" && hd == "") {
            r = substr(str, i + 2); if (substr(r, 1, 1) == "-") r = substr(r, 2); sub(/^[ \t]+/, "", r)
            if (match(r, /^["\\\047]?[A-Za-z_][A-Za-z0-9_]*/)) { hd = substr(r, 1, RLENGTH); hdq = (hd ~ /^["\\\047]/); gsub(/["\\\047]/, "", hd) }
        }
        if (cur == "(" && c == "(") st = st "("
        else if (cur == "(" && c == ")") pop()
        u = u c; x = x c
    }
}
function nodescan(str, i,   c, n) {
    while (i <= length(str)) {
        c = substr(str, i, 1)
        if (c == "\\") { i += 2; continue }
        if (c == "`") { hit("21"); return 0 }
        if (c == "\"") { n = substr(str, i + 1, 1); if (n != "" && n !~ /[ \t;|&)<>]/) hit("21"); return 0 }
        i++
    }
    return 1
}
NR <= s { next }
{
    line = $0; t = line; sub(/^[ \t]*(> ?)*/, "", t)
    if (!inf && match(t, /^(```+|~~~+)/)) {
        inf = 1; fl = RLENGTH; fc = substr(t, 1, 1); lang = substr(t, fl + 1); sub(/[ \t].*$/, "", lang)
        sh = (lang == "bash" || lang == "sh" || lang == "shell" || lang == "zsh")
        lit = (lang ~ /^(json|jsonc|js|javascript|mjs|ts|yaml|yml|toml)$/)
        innode = 0; prev = ""; st = ""; dbr = 0; ar = 0; hd = ""; fresh = 1; next
    }
    if (inf && match(t, /^(```+|~~~+)[ \t]*$/) && substr(t, 1, 1) == fc && RLENGTH >= fl) { inf = 0; next }
    args = (line ~ /(^|[^\\])\$ARGUMENTS/)
    if (inf) {
        if (lit && index(line, "${CLAUDE_PROJECT_DIR}")) hit("22")
        if (sh) {
            if (fresh) { bang = (lang != "zsh" && t ~ /^#!/); fresh = 0 }
            # 24 in an unquoted heredoc body (<<EOF): zsh expands it, so bash-only names count.
            if (hd != "") {
                tt = t; sub(/[ \t]+$/, "", tt); if (tt == hd) hd = ""
                else if (hdq) { if (index(line, "${CLAUDE_PROJECT_DIR}")) hit("22") }
                else if (!bang) { r = line; gsub(/\\./, "QQ", r); if (bashonly(r)) hit("24") }
            } else {
                lex(line)
                if (!bang && !innode && (line ~ /shellcheck[ \t]+disable=[A-Z0-9,]*SC2086/ || bashonly(x) || (" " u) ~ /[ \t;&|(]==/)) hit("24")
            }
            if (want_term) { if (t !~ /^__SKILL_ARGS__[ \t]*$/) hit("19"); want_term = 0 }
            if (args) {
                op = "<<" q "__SKILL_ARGS__" q
                if (t ~ /^\$ARGUMENTS[ \t]*$/ && index(prev, op) && prev !~ /\$\(|`/) {
                    want_term = 1
                    if (prev ~ /(^|[ \t;])read[ \t]/ || substr(prev, index(prev, op) + length(op)) !~ /^[ \t]*$/) hit("19s")
                }
                else hit("19")
            }
            if (innode) innode = nodescan(line, 1)
            else if (match(line, /(^|[^A-Za-z0-9_.\/-])node[ \t]+(-[-A-Za-z0-9=]+[ \t]+)*(-e|-p|--eval|--print)[ \t]+"/))
                innode = nodescan(line, RSTART + RLENGTH)
            prev = line
        } else if (args) hit("20")
        next
    }
    if (line ~ /^## Prompt contract/) { want_slot = 1; next }
    if (args) {
        if (want_slot && line ~ /[^ \t]/ && !slot_used) slot_used = 1
        else if (ex != "" && !free_used) free_used = 1
        else hit("20")
    }
    if (want_slot && line ~ /[^ \t]/) want_slot = 0
    r = line
    while (match(r, /\$\{CLAUDE_(PLUGIN_ROOT|PLUGIN_DATA|SKILL_DIR|PROJECT_DIR|SESSION_ID|EFFORT)\}/)) {
        tok = substr(r, RSTART, RLENGTH)
        if (substr(r, RSTART + RLENGTH, 1) != "/" && (plug || tok !~ /PLUGIN/)) { hit("23"); break }
        r = substr(r, RSTART + RLENGTH)
    }
}'
# 24 also scans references/*.md (no load-time substitution there, so 19-23 skip it); an awk crash fails.
SCAN_RC=0
SCAN=$(awk -v s="${FM_CLOSE:-0}" -v q="'" -v ex="$([ "$HAS_SECTION" -eq 1 ] || echo free)" -v plug="$PLUGIN_SKILL" -v refs=0 -v pfx= "$SCAN_AWK" "$SKILL_FILE" 2>/dev/null) || SCAN_RC=$?
if [ -d "$SKILL_DIR/references" ]; then
    REFS=$(find "$SKILL_DIR/references" -type f -name '*.md' | LC_ALL=C sort)
    while IFS= read -r REF; do
        [ -n "$REF" ] || continue
        R=$(awk -v s=0 -v q="'" -v refs=1 -v pfx="references/${REF#"$SKILL_DIR/references/"}:" "$SCAN_AWK" "$REF" 2>/dev/null) || SCAN_RC=$?
        SCAN="$SCAN
$R"
    done <<EOF
$REFS
EOF
fi
[ "$SCAN_RC" -eq 0 ] || check fail "fence scan (checks 19-24) crashed: awk rc $SCAN_RC"
# A clean row counts only when the scan ran to its end.
scan_ok() { [ "$SCAN_RC" -ne 0 ] || check ok "$1"; }
scan_lines() {
    _l=""
    while read -r _id _n; do [ "$_id" != "$1" ] || _l="$_l${_l:+,}$_n"; done <<EOF
$SCAN
EOF
    echo "$_l"
}

# 19. `$ARGUMENTS` in a shell fence: only a line of its own in a quoted `__SKILL_ARGS__` heredoc, a script's stdin
# or `read` (needs bare `Bash`), never inside `$(...)` (bash 3.2 mis-parses a quote or paren of the prompt there).
L=$(scan_lines 19)
if [ -n "$L" ]; then
    check fail "\$ARGUMENTS in a shell fence at line(s) $L outside the canonical form -- bash \"<script>\" <<'__SKILL_ARGS__' / \$ARGUMENTS / __SKILL_ARGS__, one line each; with bare Bash in allowed-tools also IFS= read -r -d '' ARGS <<'__SKILL_ARGS__' || true (prompt-contract.md)"
else
    scan_ok "\$ARGUMENTS in shell fences only via the canonical heredoc (or absent)"
fi
# A scoped `Bash(...)` rule without a bare `Bash` does not cover `read`, nor text behind the heredoc word.
L=$(scan_lines 19s)
case "$GRANTS" in *'Bash('*) ;; *) L="" ;; esac
if [ -n "$L" ]; then
    BARE=$(printf '%s\n' "$GRANTS" | sed -e 's/Bash(\*)/Bash/g' -e 's/Bash([^)]*)//g')
    case "$BARE" in *Bash*) ;; *) warn "\$ARGUMENTS heredoc at line(s) $L is refused under a scoped Bash rule -- no \`read\`, nothing behind the heredoc word: give it to the script as stdin (prompt-contract.md)" ;; esac
fi

# 20. `$ARGUMENTS` elsewhere: each occurrence pastes the raw prompt at load. One slot only: the first
# line under `## Prompt contract` (a skill without the section: its first occurrence). Elsewhere say "the prompt".
L=$(scan_lines 20)
if [ -n "$L" ]; then
    check fail "\$ARGUMENTS at line(s) $L outside the one canonical slot -- substituted with the raw prompt at load; write 'the prompt', or \\\$ARGUMENTS to name it"
else
    scan_ok "\$ARGUMENTS in prose only at the canonical slot"
fi

# 21. `node -e "..."`: a `"` inside the program ends the shell string (`bash -n` still passes);
# a backtick runs as command substitution. Use single quotes inside the program, or a script file.
L=$(scan_lines 21)
if [ -n "$L" ]; then
    check fail "node -e \"...\" program cut by a double quote or backtick at line(s) $L"
else
    scan_ok "No node -e \"...\" program cut by a quote"
fi

# 22. Braced project-dir token where a literal is meant (shell single quotes, quoted heredoc, JSON/JS/
# YAML fence) is baked to an absolute path at load. Use \$CLAUDE_PROJECT_DIR or split the literal.
L=$(scan_lines 22)
if [ -n "$L" ]; then
    check fail "\${CLAUDE_PROJECT_DIR} meant as a literal at line(s) $L is baked to a path at load"
else
    scan_ok "No braced CLAUDE_PROJECT_DIR token meant as a literal"
fi

# 23. Warning: a braced CLAUDE_* token in prose with no `/` after it is substituted at load (path or value); fine
# for a location, wrong when it names the variable or a literal to write (drop the dollar-brace).
L=$(scan_lines 23)
if [ -n "$L" ]; then
    warn "Braced CLAUDE_* token in prose at line(s) $L is substituted at load (path or value) -- if it names the variable or a literal to write, drop the dollar-brace"
else
    scan_ok "No braced CLAUDE_* token named in prose"
fi

# 24. zsh traps (design-patterns.md Executable Bash): fences run in the login shell, zsh on macOS; a
# fence opening with `#!` is a script its interpreter runs, exempt.
L=$(scan_lines 24)
if [ -n "$L" ]; then
    check fail "zsh-unsafe shell fence line(s) $L -- shellcheck disable=SC2086 (zsh never splits \$VAR: use an array), unquoted == word (use =), \$PIPESTATUS/\$BASH_REMATCH/\$BASH_SOURCE (unset in zsh), \${A[0]} (zsh arrays are 1-based); see design-patterns.md Executable Bash"
else
    scan_ok "No zsh-unsafe spelling in shell fences"
fi

# Summary
echo ""
echo "=== Result: $PASS passed, $FAIL failed, $WARN warned ==="
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
