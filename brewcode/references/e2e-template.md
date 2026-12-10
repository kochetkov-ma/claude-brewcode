# E2E Test Scenario Template

Template for skill E2E tests executed via `claude -p` from bash.
Fences run in bash or zsh (macOS login shell): capture the exit code unpiped (`EXIT_CODE=0; cmd > log 2>&1 || EXIT_CODE=$?`),
never through `tee`/`PIPESTATUS` (unset in zsh).

---

## Scenario Structure

```markdown
# E2E: {SKILL_NAME} -- {MODE} -- {VARIANT}

## Setup
- Skill path: {SKILL_PATH}
- Mode: {MODE} (e.g., create, up, list)
- Variant: happy-path | edge-case | error-handling

## Prompt
> The exact prompt to send to claude -p

## Expected Behavior
- [ ] Skill triggers (slash command recognized)
- [ ] Expected files created/modified
- [ ] Expected output contains key phrases
- [ ] No errors in stderr

## Assertions
| # | Check | Command | Expected |
|---|-------|---------|----------|
| 1 | File exists | `test -f path` | exit 0 |
| 2 | Content match | `grep -q "pattern" file` | exit 0 |
| 3 | Line count | `wc -l < file` | 10..500 |
| 4 | No errors | `[ -f output.log ] && [ -r output.log ] && ! grep -qi -e error -e fail -e exception output.log` | exit 0 |
```

---

## Execution Methods

**Method A -- Isolated (preferred for CI):**

```bash
set -euo pipefail
TMP=$(mktemp -d)
mkdir -p "$TMP/.claude/skills"
cp -r "$SKILL_PATH" "$TMP/.claude/skills/"
cd "$TMP"
EXIT_CODE=0
timeout 120 claude -p "{prompt}" > "$TMP/output.log" 2>&1 || EXIT_CODE=$?
cat "$TMP/output.log"
# run assertions against $TMP/output.log and generated files
rm -rf "$TMP"
[ "$EXIT_CODE" -eq 0 ] || exit "$EXIT_CODE"
```

**Method B -- In-session (installed plugin):**

```bash
set -euo pipefail
EXIT_CODE=0
timeout 120 claude -p '/my-plugin:my-skill check src/' > output.log 2>&1 || EXIT_CODE=$?
cat output.log
[ "$EXIT_CODE" -eq 0 ] || exit "$EXIT_CODE"
```

`timeout`: `/usr/bin/timeout` on recent macOS (27.x); older releases need coreutils `gtimeout`
(`command -v timeout || command -v gtimeout`).

---

## Assertion Patterns

**File exists:**
```bash
test -f "$FILE" && echo "PASS" || echo "FAIL: $FILE not found"
```

**Content contains pattern:**
```bash
grep -q "$PATTERN" "$FILE" && echo "PASS" || echo "FAIL: pattern '$PATTERN' not in $FILE"
```

**Line count in range:**
```bash
# zsh: a missing file yields "" and `[ "" -ge 0 ]` is true -> check the file first
lines=; [ -f "$FILE" ] && [ -r "$FILE" ] && lines=$(wc -l < "$FILE")
[ -n "$lines" ] && [ "$lines" -ge 10 ] && [ "$lines" -le 500 ] && echo "PASS" || echo "FAIL: ${lines:-unreadable} lines in $FILE (expected 10..500)"
```

**YAML frontmatter present:**
```bash
head -1 "$FILE" | grep -q "^---" && echo "PASS" || echo "FAIL: no YAML frontmatter"
```

**No errors in output:**
```bash
[ -f output.log ] && [ -r output.log ] && ! grep -qiE 'error|fail|exception' output.log && echo "PASS" || echo "FAIL: output.log missing, unreadable or has errors"
```

**Exit code check:**
```bash
[ "${EXIT_CODE:-1}" -eq 0 ] && echo "PASS" || echo "FAIL: exit code ${EXIT_CODE:-unset}"
```

**Aggregate result:**
```bash
RESULTS="$TMP/results.txt"
# ... each assertion appends PASS/FAIL to $RESULTS ...
# zsh `[ "" -eq 0 ]` is true: an unreadable file must fail here, not pass below
FAILS=$(awk '/FAIL/ {failures++} END {print failures+0}' "$RESULTS") || { echo "E2E FAILED: cannot read $RESULTS"; exit 1; }
TOTAL=$(awk 'END {print NR}' "$RESULTS")
echo "Total: $TOTAL | Failed: $FAILS"
# zero assertions ran = nothing proven, never a pass
if [ "$TOTAL" -eq 0 ]; then echo "E2E FAILED: no assertions recorded"; exit 1; fi
if [ "$FAILS" -eq 0 ]; then echo "E2E PASSED"; else echo "E2E FAILED"; exit 1; fi
```

---

## Iteration Rules

| Rule | Action |
|------|--------|
| Scenario fails | Fix scenario first (not skill) unless skill is clearly broken |
| Max retries | 2 retry cycles per scenario |
| Small skill fix | Fix skill -> re-run E2E immediately |
| Major skill issue | Return to Phase 2 (full improvement cycle) |
| Flaky result | Add `sleep 2` or increase timeout, retry once before marking FAIL |
