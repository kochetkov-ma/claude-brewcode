#!/usr/bin/env bash
# Every semble-setup test in one run: no live profile, no network, uvx is a stub.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
CLAUDE_CONFIG_DIR=$(mktemp -d)
export CLAUDE_CONFIG_DIR
trap 'rm -rf -- "$CLAUDE_CONFIG_DIR"' EXIT
unset CLAUDE_PROJECT_DIR SEMBLE_CACHE_LOCATION
node --test suite-semble.mjs
