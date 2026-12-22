#!/usr/bin/env bash
# Every agent-deadline test in one run: scratch projects, no live profile, no network.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
CLAUDE_CONFIG_DIR=$(mktemp -d)
export CLAUDE_CONFIG_DIR
trap 'rm -rf -- "$CLAUDE_CONFIG_DIR"' EXIT
unset CLAUDE_PROJECT_DIR AGENT_DEADLINE_NOW
node --test suite.mjs suite-install.mjs
