#!/usr/bin/env sh
# Usage: bash .claude/scripts/bump-version.sh [X.Y.Z] -> manifests, marketplace, package.json, stamps, versioned docs, Codex copies; no arg = show.
# Idempotent (same version re-applies + re-verifies). Exit: 0 ok, 1 error or verify failed, 2 bad args.

set -eu

MARKETPLACE=".claude-plugin/marketplace.json"
PACKAGE="brewcode/package.json"
CODEX_GENERATE=".codex/scripts/generate-compat.mjs"

die() { echo "ERROR: $*" >&2; exit 1; }
die_args() { echo "ERROR: $*" >&2; exit 2; }

command -v jq >/dev/null 2>&1 || die "jq required. Run: brew install jq"
command -v node >/dev/null 2>&1 || die "node required to regenerate the Codex copies"
for f in "$MARKETPLACE" "$PACKAGE" "$CODEX_GENERATE"; do
    [ -f "$f" ] || die "Not found: $f (run from project root)"
done
PLUGINS=$(for f in */.claude-plugin/plugin.json; do echo "${f%%/*}"; done | LC_ALL=C sort)
manifest() { echo "$1/.claude-plugin/plugin.json"; }

CURRENT=$(jq -r '.metadata.version' "$MARKETPLACE")

if [ $# -eq 0 ]; then
    echo "Current version: $CURRENT"
    echo ""
    for p in $PLUGINS; do echo "  $p plugin.json: $(jq -r '.version' "$(manifest "$p")")"; done
    jq -r '"  marketplace.json meta: " + .metadata.version, (.plugins[] | "  marketplace.json " + .name + ": " + .version)' "$MARKETPLACE"
    jq -r '"  package.json: " + .version, "  package.json plugin: " + ."claude-plugin".version' "$PACKAGE"
    exit 0
fi

NEW="$1"
echo "$NEW" | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+$' || die_args "Invalid version format: '$NEW' (expected N.N.N)"
LAST=$(git describe --tags --abbrev=0 --match 'v[0-9]*' 2>/dev/null) || die "no release tag reachable, every content_version would move: git fetch --tags"

ERRORS=0
fail() { echo "  FAILED: $*"; ERRORS=$((ERRORS + 1)); }

# --- Version carriers are found by their own line: a new, moved or deleted file needs no edit here ---
# Stamp = real numbers, in files copied byte for byte; a file with version slots is filled at install and never matches.
STAMP_GREP='^(//|#|<!--) brewcode-meta: version=[0-9]+\.[0-9]+\.[0-9]+ content_version=|^content_version: "[0-9]+\.[0-9]+\.[0-9]+"$'
# Anchored: the same files hold historical prose ("dropped in v5.0.0") that must never move.
DOC_GREP='\| Version \| [0-9]+\.[0-9]+\.[0-9]+ \||ClaudeCode/[0-9]+\.[0-9]+\.[0-9]+ \(\+https://brewpage\.app\)'

# Not shipped: the root and dot folders (a setup may be installed in this repo). Tests and generated Codex copies keep their own numbers.
STAMP_IN='brew*/*'
DOC_IN='[!.]*/*'
carriers() { # pattern, folders, `--untracked` (worktree) or a tag
    git grep -alE -e "$1" "$3" -- "$2" ':!*/.codex/*' ':!*/tests/*' | sed 's/^v[0-9.]*://' | LC_ALL=C sort
}

# Pattern, folders, text: a file that had the line in the last release, lost it and holds the text would stay behind for ever.
check_lost() {
    while IFS= read -r _f; do
        [ ! -f "$_f" ] || grep -qaE -e "$1" "$_f" || ! grep -qaF -e "$3" "$_f" || fail "$_f had a version line in $LAST, now none is found"
    done <<OLD
$(carriers "$1" "$2" "$LAST")
OLD
}

if [ "$CURRENT" = "$NEW" ]; then
    echo "Already at version $NEW - re-applying stamps and verifying"
else
    echo "Bumping version: $CURRENT -> $NEW"
fi
echo ""

# --- Manifests, marketplace, package.json ---
jq_update() {
    jq "$1" "$2" > "$2.tmp" && mv "$2.tmp" "$2"
}
verify() {
    [ "$2" = "$NEW" ] || fail "$1 = $2 (expected $NEW)"
}

for p in $PLUGINS; do
    jq_update ".version = \"$NEW\"" "$(manifest "$p")"
    verify "$p plugin.json" "$(jq -r '.version' "$(manifest "$p")")"
done
jq_update ".metadata.version = \"$NEW\" | (.plugins[].version) = \"$NEW\"" "$MARKETPLACE"
verify "marketplace.json" "$(jq -r '[.metadata.version, .plugins[].version] | unique | join(" ")' "$MARKETPLACE")"
_listed=$(jq -r '.plugins[].name' "$MARKETPLACE" | LC_ALL=C sort)
[ "$_listed" = "$PLUGINS" ] || fail "only in marketplace.json or only on disk: $(printf '%s\n' "$_listed" "$PLUGINS" | sort | uniq -u | tr '\n' ' ')"
jq_update ".version = \"$NEW\" | .\"claude-plugin\".version = \"$NEW\"" "$PACKAGE"
verify "package.json" "$(jq -r '[.version, ."claude-plugin".version] | unique | join(" ")' "$PACKAGE")"

# --- Shipped docs that state the version: header rows, publish User-Agent ---
DOCS=$(carriers "$DOC_GREP" "$DOC_IN" --untracked)
[ -n "$DOCS" ] || fail "no versioned doc found"
while IFS= read -r _d; do
    [ -n "$_d" ] || continue
    sed -i.bak -E \
        -e "s/\| Version \| [0-9]+\.[0-9]+\.[0-9]+ \|/| Version | $NEW |/" \
        -e "s|ClaudeCode/[0-9]+\.[0-9]+\.[0-9]+ \(\+https://brewpage\.app\)|ClaudeCode/$NEW (+https://brewpage.app)|g" "$_d"
    rm -f "$_d.bak"
    verify "$_d" "$(grep -aoE -e "$DOC_GREP" "$_d" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | sort -u | tr '\n' ' ' | sed 's/ $//')"
done <<DOCS
$DOCS
DOCS
# A page may drop its version line; one that still names the old version has it in a form the pattern misses.
check_lost "$DOC_GREP" "$DOC_IN" "${LAST#v}"

# content_version advances to $NEW only when the meta-stripped body changed since tag v<content_version>.
# License markers never count: frontmatter `license: MIT`, SPDX/Copyright lines + one blank line right above each.
strip_meta_for_diff() {
    _kind="$1"
    if [ "$_kind" = "fm" ] || [ "$_kind" = "fmd" ]; then
        sed -E '2,/^---$/{/^version: "/d;/^content_version: "/d;/^generated_by: "/d;/^last_updated: "/d;/^license: MIT$/d;}'
    else
        sed -E -e '/brewcode-meta: version=[0-9]+\.[0-9]+\.[0-9]+ content_version=/d' -e '2,/^---$/{/^license: MIT$/d;}'
    fi | awk '
        /^<!-- Copyright \(c\) [0-9][0-9][0-9][0-9](-[0-9][0-9][0-9][0-9])? Maksim Kochetkov, https:\/\/github\.com\/kochetkov-ma\/claude-brewcode\. SPDX-License-Identifier: MIT -->$/ ||
        /^\/\/ SPDX-License-Identifier: MIT$/ ||
        /^\/\/ Copyright \(c\) [0-9][0-9][0-9][0-9](-[0-9][0-9][0-9][0-9])? Maksim Kochetkov$/ { if (held && hold == "") held = 0; next }
        { if (held) print hold; hold = $0; held = 1 }
        END { if (held) print hold }'
}

# What a setup writes into projects, by hand (its suite reports a wrong or missing row): `<SKILL.md>|<path>|<opener>`; an opener keeps opener..next `EOF` line.
# shellcheck disable=SC2016 # the opener is literal text
EMITTED_SETS='brewcode/skills/convention-setup/SKILL.md|references/worker.md|
brewcode/skills/convention-setup/SKILL.md|scripts/convention.sh|cat >"$RULE" <<EOF
brewcode/skills/teams-setup/SKILL.md|assets/team.md.template|
brewcode/skills/superreview-setup/SKILL.md|references/SKILL.md.template|
brewcode/skills/superreview-setup/SKILL.md|references/agent-prompt.md|
brewcode/skills/superreview-setup/SKILL.md|references/report-template.md|
brewcode/skills/superreview-setup/SKILL.md|references/scope.md.template|
brewcode/skills/superreview-setup/SKILL.md|references/validator.md|
brewcode/skills/superreview-setup/SKILL.md|references/review.sh.template|
brewcode/skills/superreview-setup/SKILL.md|references/intent-guard.md.template|
brewtools/skills/task-board-setup/SKILL.md|templates/agent.md|
brewtools/skills/task-board-setup/SKILL.md|templates/skill.md|
brewtools/skills/task-board-setup/SKILL.md|templates/task-spec.md|
brewtools/skills/task-board-setup/SKILL.md|templates/rule.md|
brewtools/skills/task-board-setup/SKILL.md|templates/TRACKER.md|
brewtools/skills/task-board-setup/SKILL.md|templates/TASK_TEMPLATE.md|
brewtools/skills/task-board-setup/SKILL.md|templates/prune.mjs|
brewtools/skills/task-board-setup/SKILL.md|templates/backlog-README.md|
brewtools/skills/task-board-setup/SKILL.md|templates/SPEC_TEMPLATE.md|
brewtools/skills/task-board-setup/SKILL.md|templates/DESIGN_TEMPLATE.md|
brewdoc/skills/memory-sync-setup/SKILL.md|references/SKILL.md.template|
brewdoc/skills/memory-sync-setup/SKILL.md|references/verify.sh|
brewdoc/skills/memory-sync-setup/SKILL.md|references/memory-guide.md|
brewdoc/skills/memory-sync-setup/SKILL.md|references/agent-audit.md|
brewdoc/skills/memory-sync-setup/SKILL.md|references/hard-sync.md|
brewdoc/skills/memory-sync-setup/SKILL.md|references/prompting-guide.md|'

# Meta-stripped emitted units of a marker SKILL.md: declared set, else references/ + templates/; $1 = tag or "" for worktree.
skill_refs_snapshot() {
    _rev="$1"; _dir=$(dirname "$2")
    _decl=$(printf '%s\n' "${EMITTED_SETS:-}" | awk -F'|' -v f="$2" '$1 == f')
    if [ -n "$_decl" ]; then
        printf '%s\n' "$_decl" | while IFS='|' read -r _s _rel _open; do
            printf '== %s\n' "$_dir/$_rel"
            if [ -n "$_rev" ]; then git show "$_rev:$_dir/$_rel" 2>/dev/null || true; else cat "$_dir/$_rel" 2>/dev/null || true; fi |
                awk -v o="$_open" 'o == "" { print; next } !on && index($0, o) { on = 1 } on { print } on && $0 == "EOF" { exit }' |
                strip_meta_for_diff marker
        done
        return 0
    fi
    if [ -n "$_rev" ]; then
        _list=$(git ls-tree -r --name-only "$_rev" -- "$_dir/references" "$_dir/templates" 2>/dev/null || true)
    else
        _list=$(find "$_dir/references" "$_dir/templates" -type f 2>/dev/null || true)
    fi
    printf '%s\n' "$_list" | sed 's|^\./||' | LC_ALL=C sort | while IFS= read -r _r; do
        [ -z "$_r" ] && continue
        printf '== %s\n' "$_r"
        if [ -n "$_rev" ]; then git show "$_rev:$_r"; else cat "$_r"; fi | strip_meta_for_diff marker
    done
}

# Body (marker SKILL.md: plus references/templates; declared: emitted units only) identical to tag v<old> -> keep old; else $NEW.
content_version_for() {
    _f="$1"; _kind="$2"
    _old_cv=""
    if [ -f "$_f" ]; then
        if [ "$_kind" = "fm" ] || [ "$_kind" = "fmd" ]; then
            _old_cv=$(sed -n '2,/^---$/s/^content_version: "\(.*\)"$/\1/p' "$_f" | head -1)
        else
            _old_cv=$(grep -aoE 'content_version=[0-9]+\.[0-9]+\.[0-9]+' "$_f" | head -1 | sed 's/^content_version=//')
        fi
    fi
    if [ -n "$_old_cv" ] && git rev-parse -q --verify "v$_old_cv" >/dev/null 2>&1; then
        _hist=$(git show "v$_old_cv:$_f" 2>/dev/null | strip_meta_for_diff "$_kind")
        _cur=$(strip_meta_for_diff "$_kind" < "$_f")
        if [ "$_kind" = "marker" ] && [ "$(basename "$_f")" = "SKILL.md" ]; then
            if printf '%s\n' "${EMITTED_SETS:-}" | awk -F'|' -v f="$_f" '$1 == f { d = 1 } END { exit !d }'; then
                _hist=""; _cur=""
            fi
            _hist="$_hist$(skill_refs_snapshot "v$_old_cv" "$_f")"
            _cur="$_cur$(skill_refs_snapshot "" "$_f")"
        fi
        if [ -n "$_hist" ] && [ "$_hist" = "$_cur" ]; then
            echo "$_old_cv"
            return 0
        fi
    fi
    echo "$NEW"
}

# --- Stamps ---
# marker = `brewcode-meta:` comment, fm = leading frontmatter, fmd = fm with last_updated (maintained by hand, dated by the release).
stamp_kind() {
    awk 'NR == 1 && $0 != "---" { exit } NR > 1 && $0 == "---" { exit } /^content_version: "/ { c = 1 } /^last_updated: "/ { d = 1 }
        END { print c ? (d ? "fmd" : "fm") : "marker" }' "$1"
}
# generated_by follows from the path: a file of a skill names <plugin>:<skill>, an agent and the rest name the plugin.
stamp_owner() {
    case "$1" in
        */agents/*) echo "${1%%/*}" ;;
        */skills/*) _o="${1#*/skills/}"; echo "${1%%/*}:${_o%%/*}" ;;
        *) echo "${1%%/*}" ;;
    esac
}

RELEASE_DATE=$(date +%Y-%m-%d)
STAMPED=$(carriers "$STAMP_GREP" "$STAMP_IN" --untracked)
[ -n "$STAMPED" ] || fail "no stamped file found"
MOVED="" STAMP_COUNT=0
while IFS= read -r _p; do
    [ -n "$_p" ] || continue
    _k=$(stamp_kind "$_p"); _by=$(stamp_owner "$_p"); _cv=$(content_version_for "$_p" "$_k")
    if [ "$_k" = marker ]; then
        _want="brewcode-meta: version=$NEW content_version=$_cv generated_by=$_by"
        sed -i.bak -E "s|brewcode-meta: version=[0-9]+\.[0-9]+\.[0-9]+ content_version=[0-9]+\.[0-9]+\.[0-9]+ generated_by=[^ ]*|$_want|" "$_p"
        # -a: a binary-classified file makes ugrep print nothing.
        grep -qaF -e "$_want" "$_p" || fail "$_p carries no '$_want'"
    else
        _want="version: \"$NEW\" content_version: \"$_cv\" generated_by: \"$_by\""
        [ "$_k" = fm ] || _want="$_want last_updated: \"$RELEASE_DATE\""
        # `2,/^---$/` confines every substitution to the leading frontmatter block.
        sed -i.bak -E \
            -e "2,/^---\$/s|^version: \".*\"\$|version: \"$NEW\"|" \
            -e "2,/^---\$/s|^content_version: \".*\"\$|content_version: \"$_cv\"|" \
            -e "2,/^---\$/s|^generated_by: \".*\"\$|generated_by: \"$_by\"|" \
            -e "2,/^---\$/s|^last_updated: \".*\"\$|last_updated: \"$RELEASE_DATE\"|" "$_p"
        _got=$(sed -nE '2,/^---$/{/^(version|content_version|generated_by|last_updated): "/p;}' "$_p" | tr '\n' ' ' | sed 's/ $//')
        [ "$_got" = "$_want" ] || fail "$_p frontmatter stamp = [$_got] (expected [$_want])"
    fi
    rm -f "$_p.bak"
    [ "$_cv" != "$NEW" ] || MOVED="$MOVED  $_p
"
    STAMP_COUNT=$((STAMP_COUNT + 1))
done <<STAMPS
$STAMPED
STAMPS
check_lost "$STAMP_GREP" "$STAMP_IN" ''

# --- Codex copies hold stamped files, so they come last ---
{ node "$CODEX_GENERATE" && node "$CODEX_GENERATE" --check; } || fail "$CODEX_GENERATE stopped, its message is above"

[ "$ERRORS" -eq 0 ] || die "Verification failed: $ERRORS problem(s)"

echo "Version bumped: $CURRENT -> $NEW"
echo ""
echo "Updated:"
echo "  $(echo "$PLUGINS" | wc -l | tr -d ' ') plugin manifests, $MARKETPLACE (metadata + every plugin entry), $PACKAGE (2 fields)"
echo "  $STAMP_COUNT stamps, $(echo "$DOCS" | wc -l | tr -d ' ') shipped docs, Codex copies regenerated and checked"
echo "Changed content, content_version is now $NEW (existing installs read stale until their upgrade):"
printf '%s\n' "${MOVED:-  none}"
echo "Next, per profile: env -u CLAUDE_CONFIG_DIR (or CLAUDE_CONFIG_DIR=<dir>) bash .claude/scripts/update-plugin.sh"
