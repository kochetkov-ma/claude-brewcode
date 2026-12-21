#!/usr/bin/env bash
# Runs the setup-status suite; every case builds its own scratch project and profile.
set -euo pipefail
exec node "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/setup-status.test.mjs"
