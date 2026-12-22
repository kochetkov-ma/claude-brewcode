#!/usr/bin/env bash
# validate-release.sh [all|plugins|scripts] - CI smoke: plugins = versions and their notes, validate --strict, skills, license; scripts = the rest.
# Full suites run locally only: .claude/scripts/test-full.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
shopt -s nullglob
SECTION="${1:-all}"
case "$SECTION" in
  all|plugins|scripts) ;;
  *) echo "Usage: validate-release.sh [all|plugins|scripts]" >&2; exit 2 ;;
esac
TMP_ROOT="$(mktemp -d)"
trap 'rm -rf -- "$TMP_ROOT"' EXIT

if [ "$SECTION" != scripts ]; then
node --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const marketplace = read('.claude-plugin/marketplace.json');
const version = marketplace.metadata.version;
assert.match(version, /^\d+\.\d+\.\d+$/, 'marketplace version must be stable X.Y.Z');
for (const plugin of marketplace.plugins) {
  assert.equal(plugin.version, version, `marketplace entry ${plugin.name} must match the release version`);
  assert.equal(read(`${plugin.source}/.claude-plugin/plugin.json`).version, version,
    `${plugin.name} manifest must match the release version`);
}
if (process.env.GITHUB_REF_TYPE === 'tag') {
  assert.equal(process.env.GITHUB_REF_NAME, `v${version}`, 'release tag must match every plugin manifest');
}
// release.yml publishes this section, but runs only when the tag is already public.
const notes = readFileSync('RELEASE-NOTES.md', 'utf8').split(/^## /m).find(part => part.startsWith(`v${version} `)) ?? '';
assert.match(notes, /^v\S+ \(\d{4}-\d\d-\d\d\)\n[^]*^\*\*What changed for you\*\*\n[^]*^- \S/m,
  `RELEASE-NOTES.md needs "## v${version} (YYYY-MM-DD)" with bullets under "**What changed for you**"`);
console.log(`Release versions match, notes present: ${version}`);
NODE

CLAUDE_CONFIG_DIR="$TMP_ROOT/config"
mkdir "$CLAUDE_CONFIG_DIR"
export CLAUDE_CONFIG_DIR
for target in . ./brewcode ./brewdoc ./brewtools ./brewmod-*; do
  claude plugin validate --strict "$target"
done

skill_log="$TMP_ROOT/skill.log"
for skill in brewcode/skills/*/ brewdoc/skills/*/ brewtools/skills/*/ brewmod-*/skills/*/ skills/*/ openclaw/*/ .claude/skills/*/; do
  [ -f "${skill}SKILL.md" ] || continue
  if ! sh brewcode/scripts/validate-skill.sh "${skill%/}" > "$skill_log" 2>&1; then
    cat "$skill_log"
    exit 1
  fi
done

for file in brew*/skills/*/SKILL.md skills/*/SKILL.md openclaw/*/SKILL.md; do
  [ "$(awk 'NR>1&&/^---$/{print p;exit}{p=$0}' "$file")" = 'license: MIT' ] || {
    echo "::error file=$file::Last frontmatter key must be license: MIT"; exit 1;
  }
done
for file in brew*/agents/*.md brew*/skills/*/agents/*.md; do
  case "$(tail -n 1 "$file")" in
    *'SPDX-License-Identifier: MIT'*) ;;
    *) echo "::error file=$file::Missing SPDX license footer"; exit 1 ;;
  esac
done
for file in brew*/hooks/*.mjs brewmod-*/hooks/*.ts brew*/skills/*/assets/*.mjs; do
  grep -qxF '// SPDX-License-Identifier: MIT' "$file"
  grep -qxF '// Copyright (c) 2025-2026 Maksim Kochetkov' "$file"
done
fi
[ "$SECTION" != plugins ] || exit 0

node .github/scripts/check-hook-targets.mjs
node --test .github/scripts/tests/*.test.mjs
bash .claude/skills/docs/scripts/check-links.sh
node .codex/scripts/generate-compat.mjs --check
node .codex/scripts/validate-setup.mjs
# Pin allowlist: remote `uses:` ends @vX.Y.Z or a 40-hex SHA, docker:// needs a digest or X.Y.Z tag, ./ is local.
pins=$(grep -HnE '^[[:space:]-]*uses:' /dev/null .github/workflows/*.yml .github/workflows/*.yaml |
  sed -E "s/[[:space:]]+#.*$//; s/[\"']//g; s/[[:space:]]+$//" |
  grep -vE 'uses:[[:space:]]*(\./|docker://[^[:space:]]+(@sha256:[0-9a-f]{64}|:v?[0-9]+\.[0-9]+\.[0-9]+)$|[^[:space:]]+@(v[0-9]+\.[0-9]+\.[0-9]+|[0-9a-f]{40})$)') && rc=0 || rc=$?
[ "$rc" -eq 1 ] || { echo "::error::unpinned Action refs (rc=$rc):"; echo "$pins"; exit 1; }
