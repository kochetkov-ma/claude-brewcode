#!/usr/bin/env bash
# test-full.sh [docs-csp|security|help] - full local suite (CI is smoke only); check-shards.sh proves every suite is listed here.
# Env: JOBS (default ncpu), PYTHON (venv base, default python3).
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 2
export PYTHONDONTWRITEBYTECODE=1

MODE="${1:-}"
case "$MODE" in
  help|-h|--help)
    sed -n '2,3p' "$0" | sed 's/^# \{0,1\}//'
    exit 0 ;;
  docs-csp)
    set -e
    # Reinstall only when the lockfile changed since the last `npm ci`.
    [ web/docs/node_modules/.package-lock.json -nt web/docs/package-lock.json ] || npm --prefix web/docs ci --no-fund --no-audit
    npm --prefix web/docs run build
    node web/docs/scripts/check-csp.mjs
    node web/docs/scripts/check-csp.test.mjs
    exit 0 ;;
  security)
    command -v docker >/dev/null 2>&1 || { echo "need docker" >&2; exit 1; }
    fail=0
    # Same image digests the removed Semgrep/Gitleaks workflows used; findings fail the run.
    docker run --rm -v "$PWD:/src:ro" \
      semgrep/semgrep:1.182.1@sha256:451b3d875c00dac7ed5db5293e584a07de11449a409c10b3c2d2652f429630b6 \
      semgrep scan --config p/javascript --config p/secrets --metrics=off --error || fail=1
    # Worktree: .git points into the common dir, so mount it at its own path; gitleaks exits 0 on a non-repo.
    common=$(git rev-parse --git-common-dir) && common=$(cd "$common" && pwd -P) || exit 1
    log=$(mktemp); trap 'rm -f -- "$log"' EXIT
    docker run --rm -v "$PWD:/repo:ro" -v "$common:$common:ro" -w /repo \
      zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f \
      git --redact --exit-code=2 > "$log" 2>&1 || fail=1
    cat "$log"
    grep -qE '(^|[^0-9])[1-9][0-9]* commits scanned' "$log" || { echo "gitleaks scanned no commits" >&2; fail=1; }
    exit "$fail" ;;
  '') ;;
  *) echo "Unsupported mode: $MODE (docs-csp|security|help)" >&2; exit 2 ;;
esac

missing=""
for tool in node npm python3 jq zsh claude git shellcheck; do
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
python3 -I -S brewcode/skills/teams-setup/scripts/prepare-tokenizer.py prepare || exit 1

# Suites never see the live profile; EXIT deletes only this temp dir (pattern from tests/run.sh).
CLAUDE_CONFIG_DIR="$(mktemp -d)"; export CLAUDE_CONFIG_DIR
CFG_TMP_DIR="$CLAUDE_CONFIG_DIR"; CFG_TMP_ROOT="${TMPDIR:-/tmp}"; CFG_TMP_ROOT="${CFG_TMP_ROOT%/}"
trap '[ -z "$CFG_TMP_ROOT" ] || case "$CFG_TMP_DIR" in "$CFG_TMP_ROOT"/?*) rm -rf -- "$CFG_TMP_DIR" || true ;; esac' EXIT

JOBS="${JOBS:-$(nproc 2>/dev/null || sysctl -n hw.ncpu)}"; export JOBS
sha=$(git rev-parse HEAD)
dirty=no; [ -z "$(git status --porcelain)" ] || dirty=yes

# Literal lines, longest first (measured locally): check-shards.sh matches them as text, so no variables here.
batch() {
  cat <<'EOF'
bash brewdoc/skills/publish/tests/run.sh
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=0 bash brewcode/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=1 bash brewcode/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=2 bash brewcode/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=3 bash brewcode/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=4 bash brewcode/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=5 bash brewcode/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=6 bash brewcode/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=7 bash brewcode/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=0 bash brewcode/.codex/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=1 bash brewcode/.codex/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=2 bash brewcode/.codex/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=3 bash brewcode/.codex/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=4 bash brewcode/.codex/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=5 bash brewcode/.codex/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=6 bash brewcode/.codex/skills/teams-setup/tests/run.sh agent-profile-contract
TEAMS_PROFILE_PARTS=8 TEAMS_PROFILE_PART=7 bash brewcode/.codex/skills/teams-setup/tests/run.sh agent-profile-contract
bash brewcode/skills/teams-setup/tests/run.sh lifecycle
bash brewcode/.codex/skills/teams-setup/tests/run.sh lifecycle
bash brewcode/skills/teams-setup/tests/run.sh parked-conflict trace-ops multi-team intent-guard
bash brewcode/.codex/skills/teams-setup/tests/run.sh parked-conflict trace-ops multi-team intent-guard
bash brewcode/skills/semble-setup/tests/run.sh core
bash brewcode/skills/semble-setup/tests/run.sh hooks
bash brewcode/skills/semble-setup/tests/run.sh project
bash brewcode/skills/semble-setup/tests/run.sh status
bash brewcode/skills/setup-status/tests/run.sh
bash brewcode/skills/semble-setup/tests/run.sh integration
bash brewcode/skills/semble-setup/tests/run.sh agents telemetry
bash brewtools/skills/deploy/tests/run.sh
bash .github/scripts/validate-release.sh
bash .claude/scripts/test-full.sh docs-csp
bash brewdoc/skills/docsync-setup/tests/run.sh
bash brewtools/skills/agent-return-setup/tests/run.sh
bash brewtools/skills/agent-router-setup/tests/run.sh
bash brewtools/skills/agent-deadline-setup/tests/run.sh
bash brewcode/skills/superreview-setup/tests/run.sh
bash brewcode/.codex/skills/superreview-setup/tests/run.sh
bash brewdoc/skills/memory-sync-setup/tests/run.sh
bash brewcode/skills/skills/tests/run.sh
bash brewcode/skills/agents/tests/run.sh
bash brewcode/skills/rules/tests/run.sh
bash brewcode/.codex/skills/rules/tests/run.sh
bash brewtools/skills/ssh/tests/run.sh
bash brewtools/skills/text-optimize/tests/run.sh
bash brewtools/.codex/skills/text-optimize/tests/run.sh
bash brewtools/skills/text-human/tests/run.sh
bash brewcode/skills/convention-setup/tests/run.sh
bash brewcode/.codex/skills/convention-setup/tests/run.sh
bash brewcode/hooks/tests/run.sh
bash brewcode/agents/tests/run.sh
bash brewtools/skills/plugin-update/tests/run.sh
bash .claude/scripts/tests/run.sh
bash .claude/skills/docs/tests/run.sh
bash .claude/scripts/check-skill-fences.sh
node brewmod-placeholders/tests/check-defaults.mjs
node brewmod-placeholders/tests/inject-parity.mjs
node --test brewmod-plan-effort/tests/mode.test.mjs
node --test brewmod-reminders/tests/remind.test.mjs
node --test .github/scripts/tests/brewmod-launchers.test.mjs
EOF
  for mod in ./brewmod-*/; do
    echo "claude plugin test $mod"
  done
  for test in .codex/tests/*.test.mjs; do
    echo "node $test"
  done
  for test in brewmod-placeholders/codex/*.test.mjs; do
    echo "node --test $test"
  done
  for test in .codex/tests/*.test.py; do
    echo "python3 -B $test"
  done
}

batch | bash .github/scripts/run-parallel.sh
rc=$?
verdict=GREEN; [ "$rc" -eq 0 ] || verdict=RED
echo "FULL SUITE $verdict sha=$sha dirty=$dirty ${SECONDS}s"
exit "$rc"
