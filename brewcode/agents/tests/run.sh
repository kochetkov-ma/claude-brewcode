#!/usr/bin/env bash
# Runs every suite-*.mjs here; rc 1 if one fails or none is found.
set -euo pipefail
shopt -s failglob
exec node --test "$(dirname "${BASH_SOURCE[0]}")"/suite-*.mjs
