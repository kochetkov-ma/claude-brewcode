#!/usr/bin/env bash
# Runs the teams-setup tests; rc 1 when one fails.
set -euo pipefail
exec node --test "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/team.test.mjs"
