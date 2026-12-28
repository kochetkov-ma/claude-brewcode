#!/usr/bin/env bash
# Every freshness-setup test in one run: scratch projects, own profile, no network.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
node --test suite*.mjs
