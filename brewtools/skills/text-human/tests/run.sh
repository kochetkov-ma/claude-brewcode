#!/usr/bin/env bash
# run.sh: free static checks of what machines read in SKILL.md; the paid model checks are in eval.sh.
set -euo pipefail
exec node "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/suite-invariants.mjs"
