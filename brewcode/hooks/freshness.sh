#!/bin/sh
# Copyright (c) 2025-2026 Maksim Kochetkov. SPDX-License-Identifier: MIT

# Stop: starts Node only where a freshness.md may apply; freshness.mjs decides. Never reads stdin, always rc 0.

# The global instruction stands beside the real global CLAUDE.md, which other profiles link.
has_global() {
  global_md=${CLAUDE_CONFIG_DIR:-${HOME:-}/.claude}/CLAUDE.md
  link_hops=0
  while [ -L "$global_md" ] && [ "$link_hops" -lt 20 ]; do
    link_target=$(/usr/bin/readlink "$global_md" 2>/dev/null || /bin/readlink "$global_md" 2>/dev/null) || return 1
    case "$link_target" in /*) global_md=$link_target ;; *) global_md=${global_md%/*}/$link_target ;; esac
    link_hops=$((link_hops + 1))
  done
  [ -f "${global_md%/*}/freshness.md" ]
}

# $1 = a folder: true when its Git top is not switched off and has an instruction.
may_apply() {
  git_top=$1
  while [ -n "$git_top" ] && [ ! -e "$git_top/.git" ]; do git_top=${git_top%/*}; done
  [ -n "$git_top" ] && [ ! -e "$git_top/.claude/freshness.md.disabled" ] || return 1
  [ -f "$git_top/.claude/freshness.md" ] || has_global
}

case "${CLAUDE_CODE_ENTRYPOINT:-}" in sdk*) exit 0 ;; esac
case "${CLAUDE_PROJECT_DIR:-}" in /*) ;; *) exit 0 ;; esac
here=$(pwd -P 2>/dev/null)
if may_apply "$CLAUDE_PROJECT_DIR" || { [ "$here" != "$CLAUDE_PROJECT_DIR" ] && may_apply "$here"; }; then
  /bin/sh "${0%/*}/run-node.sh" "${0%/*}/freshness.mjs"
fi
exit 0
