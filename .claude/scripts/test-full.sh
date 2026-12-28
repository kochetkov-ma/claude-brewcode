#!/usr/bin/env bash
# test-full.sh [list|docs-csp|security|shell|help] - full local suite (CI is smoke only); `list` prints its commands and runs none.
# Env: JOBS (default: see run-parallel.sh), PYTHON (venv base, default python3). In a container: `docker run --init`, a publish suite needs a reaping PID 1.
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 2
export PYTHONDONTWRITEBYTECODE=1
# After a commit Git's background maintenance holds a lock file in .git/objects for a moment: a suite that copies the repo then dies with ENOENT.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=maintenance.auto GIT_CONFIG_VALUE_0=false

# Suites are found on disk, so a new or deleted one needs no edit here; the gates come first, they run longest.
batch() {
  cat <<'EOF'
bash .claude/scripts/test-full.sh docs-csp
bash .claude/scripts/test-full.sh shell
bash .github/scripts/validate-release.sh plugins
bash .github/scripts/validate-release.sh scripts
bash .claude/scripts/check-skill-fences.sh
node brewmod-placeholders/tests/check-defaults.mjs
node brewmod-placeholders/tests/inject-parity.mjs
EOF
  local mod file files
  for mod in ./brewmod-*/; do echo "claude plugin test $mod"; done
  # Tests in web/ run in docs-csp, those in .github/ in validate-release.sh.
  files=$(git ls-files -co --exclude-standard -- '*/tests/run.sh' '*/suite-*.mjs' '*.test.mjs' '*.test.py' ':!web/' ':!.github/' ':!*/fixtures/*') || return 1
  while IFS= read -r file; do
    [ -f "$file" ] || continue
    case "$file" in
      */run.sh) echo "bash $file" ;;
      *.py) echo "python3 -B $file" ;;
      # A run.sh runs every suite-*.mjs beside it, by glob. `node`, not `node --test`: under that, a nested `node --test` skips its files with rc 0.
      */suite-*) [ -f "${file%/*}/run.sh" ] || echo "node $file" ;;
      *) echo "node $file" ;;
    esac
  done <<< "$files"
}

MODE="${1:-}"
case "$MODE" in
  list) batch; exit ;;
  help|-h|--help)
    sed -n '2,3p' "$0" | sed 's/^# \{0,1\}//'
    exit 0 ;;
  docs-csp)
    set -e
    # Reinstall only when the lockfile changed since the last `npm ci`.
    [ web/docs/node_modules/.package-lock.json -nt web/docs/package-lock.json ] || npm --prefix web/docs ci --no-fund --no-audit
    npm --prefix web/docs run build
    npm --prefix web/docs run check
    node web/docs/scripts/check-csp.mjs
    for test in web/docs/scripts/*.test.mjs; do node "$test"; done
    exit 0 ;;
  security)
    command -v docker >/dev/null 2>&1 || { echo "need docker" >&2; exit 1; }
    SEMGREP=semgrep/semgrep:1.190.0@sha256:7addb2e70ff1a67e571b3b5ace219c6148b3cb0ba533008a6e1cf5d6ef164402
    GITLEAKS=zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f
    # Worktree: .git points into the common dir, so mount it at its own path.
    common=$(git rev-parse --git-common-dir) && common=$(cd "$common" && pwd -P) || exit 1
    # A folder the Docker VM does not share mounts empty, with rc 0.
    docker run --rm -v "$PWD:/repo:ro" -v "$common:$common:ro" --entrypoint ls "$GITLEAKS" /repo/.claude/scripts/test-full.sh "$common/HEAD" >/dev/null ||
      { echo "Docker cannot read $PWD or $common: run from a checkout in a folder its VM shares (Colima: \$HOME)" >&2; exit 1; }
    log=$(mktemp); trap 'rm -f -- "$log"' EXIT
    fail=0
    # Same image digests the removed Semgrep/Gitleaks workflows used; findings fail the run.
    docker run --rm -v "$PWD:/src:ro" \
      "$SEMGREP" semgrep scan --config p/javascript --config p/secrets --metrics=off --error > "$log" 2>&1 || fail=1
    cat "$log"
    # Semgrep returns 0 with nothing to scan.
    grep -qE 'Ran [1-9][0-9]* rules? on [1-9][0-9]* files?' "$log" || { echo "semgrep scanned no files" >&2; fail=1; }
    # gitleaks exits 0 on a non-repo.
    docker run --rm -v "$PWD:/repo:ro" -v "$common:$common:ro" -w /repo \
      "$GITLEAKS" \
      git --redact --exit-code=2 > "$log" 2>&1 || fail=1
    cat "$log"
    grep -qE '(^|[^0-9])[1-9][0-9]* commits scanned' "$log" || { echo "gitleaks scanned no commits" >&2; fail=1; }
    # A broken read of the history is only logged (`<time> ERR ...`, level in color codes): gitleaks still returns 0.
    if grep -qE '^[^ ]+ [^ ]*(ERR|FTL|PNC)' "$log"; then echo "gitleaks or git reported an error, so the history was not read in full" >&2; fail=1; fi
    exit "$fail" ;;
  shell)
    # brewpage-publish-safe: its three warnings stay, a fix changes the package bytes and so means a Safe release.
    git grep --untracked -lze '' -- '*.sh' ':!*/.codex/*' ':!skills/brewpage-publish-safe/' | xargs -0 -n 12 -P 4 shellcheck -x -S warning
    exit ;;
  '') ;;
  *) echo "Unsupported mode: $MODE (list|docs-csp|security|shell|help)" >&2; exit 2 ;;
esac

missing=""
for tool in node npm python3 jq zsh zip claude git shellcheck; do
  command -v "$tool" >/dev/null 2>&1 || missing="$missing $tool"
done
[ -z "$missing" ] || { echo "missing tools:$missing" >&2; exit 1; }

pin=$(sed -n 's/^[[:space:]]*CLAUDE_CODE_VERSION:[[:space:]]*"\{0,1\}\([0-9][0-9.]*\).*/\1/p' .github/workflows/validate.yml | head -n 1)
have=$(claude --version 2>/dev/null | awk '{print $1}')
if [ -z "$pin" ] || [ "$pin" != "$have" ]; then
  echo "Warning: Claude Code ${have:-unknown} != CI pin ${pin:-unreadable} in .github/workflows/validate.yml" >&2
fi

REQ=.claude/scripts/requirements-test.txt
VENV="${XDG_CACHE_HOME:-$HOME/.cache}/claude-brewcode/test-venv-$(git hash-object "$REQ" | cut -c1-12)"
if [ ! -f "$VENV/.ok" ] || ! "$VENV/bin/python" -I -c '' 2>/dev/null; then
  # Keep only the venv for the current requirements hash.
  for old in "${VENV%-*}"-*; do [ "$old" = "$VENV" ] || rm -rf -- "$old"; done
  { "${PYTHON:-python3}" -m venv --clear "$VENV" &&
    "$VENV/bin/python" -I -m pip install --disable-pip-version-check -q -r "$REQ" &&
    : > "$VENV/.ok"; } || { echo "venv build failed: $VENV" >&2; exit 1; }
fi
PATH="$VENV/bin:$PATH"; export PATH

# Suites never see the live profile; EXIT deletes only this temp dir (pattern from tests/run.sh).
CLAUDE_CONFIG_DIR="$(mktemp -d)"; export CLAUDE_CONFIG_DIR
CFG_TMP_DIR="$CLAUDE_CONFIG_DIR"; CFG_TMP_ROOT="${TMPDIR:-/tmp}"; CFG_TMP_ROOT="${CFG_TMP_ROOT%/}"
trap '[ -z "$CFG_TMP_ROOT" ] || case "$CFG_TMP_DIR" in "$CFG_TMP_ROOT"/?*) rm -rf -- "$CFG_TMP_DIR" || true ;; esac' EXIT

sha=$(git rev-parse HEAD)
dirty=no; [ -z "$(git status --porcelain)" ] || dirty=yes
# A test file that an ignore rule hides (the owner's global one names CLAUDE.md) passes here and is missing in every clone.
ignored=$(git ls-files -oi --exclude-standard -- '*/tests/*' ':!web/' ':!.claude/reports/' ':!*.DS_Store')
[ -z "$ignored" ] || { echo "Warning: test files ignored by Git, commit them with git add -f:" "$ignored" >&2; dirty=yes; }

batch | bash .github/scripts/run-parallel.sh
rc=$?
# The line certifies one commit: a peer's commit or edit during the run was tested in part or not at all.
[ "$sha" = "$(git rev-parse HEAD)" ] && [ -z "$(git status --porcelain)" ] || dirty=yes
verdict=GREEN; [ "$rc" -eq 0 ] || verdict=RED
echo "FULL SUITE $verdict sha=$sha dirty=$dirty ${SECONDS}s"
exit "$rc"
