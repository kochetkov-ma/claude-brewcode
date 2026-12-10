#!/usr/bin/env node
// check-skill-fences.sh zsh static pass (splitting, ==, bash-only names, scope, #! exemption): fence bodies -> exact hits.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'check-skill-fences.sh');
const MD = 'brewcode/skills/t/SKILL.md';
const ROOTS = [];
process.on('exit', () => ROOTS.forEach(r => rmSync(r, { recursive: true, force: true })));

const split = (line, v, md = MD) => `${md}:${line}: [zsh] unquoted $${v} holds a multi-word literal; zsh passes it as one word: use an array "\${${v}[@]}" or quote it`;
const sc2086 = line => `${MD}:${line}: [zsh] shellcheck disable=SC2086: zsh never word-splits $VAR; use an array and "\${A[@]}"`;
const eqeq = line => `${MD}:${line}: [zsh] unquoted "==" word: zsh expands it as =cmd and aborts ("= not found"); use "=" or quote it`;
const bashOnly = (line, name, hint) => `${MD}:${line}: [zsh] $${name} is bash-only, unset in zsh (zsh: ${hint}); move the logic into a bash script`;
const index0 = (line, ref) => `${MD}:${line}: [zsh] ${ref}}: index 0 is bash-only, zsh arrays are 1-based (empty there)`;
const forIn = (line, v) => `${MD}:${line}: [zsh] for-in over unquoted $${v} iterates once in zsh: use $(printf '%s\\n' "$${v}") or while read`;
const SPLIT_BODY = ['X="a b"', 'echo $X'];

// [name, file, fence body, rc, hits]; the fence opens on line 1, so body line k is file line k + 1.
const CASES = [
    ['old semble-setup 3.1 string ARGS + SC2086 disable', MD, [
        'ARGS="all --json"', 'OK_RC="0 3 4"', '# shellcheck disable=SC2086', 'bash "$SD/x.sh" $ARGS; RC=$?',
        'case " $OK_RC " in *" $RC "*) echo ok ;; esac'], 1, [sc2086(4), split(5, 'ARGS')]],
    ['fixed array form', MD, ['ARGS=(all --json)', 'bash "$SD/x.sh" "${ARGS[@]}"'], 0, []],
    ['for loop and ${X} over a single-quoted list, appended literal', MD, [
        "L='a b'", 'for i in $L; do echo "$i"; done', 'S="$S warm smoke"', 'echo ${S:-none}'], 1, [split(3, 'L'), split(5, 'S')]],
    ['unquoted inside "$(...)" splits in bash only', MD, ['X="a b"', 'R="$(printf %s $X)"'], 1, [split(3, 'X')]],
    ['no-split contexts: quoted, assignment RHS, case, [[ ]], comment, heredoc', MD, [
        'X="a b"', 'Y=$X', 'case $X in *) ;; esac', '[[ $X == a* ]]', 'echo "$X" "${X}" \'$X\' "$(echo "$X")"',
        '# echo $X', 'cat <<EOF', '$X', 'EOF', 'echo "${#X}"'], 0, []],
    ['<<\\EOF heredoc body skipped, scan resumes after EOF', MD, ['X="a b"', 'cat <<\\EOF', '$X', 'EOF', 'echo $X'], 1, [split(6, 'X')]],
    ['command-substitution values are not literal lists', MD, ['X="$(ls -1 "a b")"', 'echo $X'], 0, []],
    ['zsh-split-ok with a reason waives the split hit', MD, [
        'STEPS="prereq mcp"', 'bash x.sh complete $STEPS || RC=1  # zsh-split-ok: script re-splits'], 0, []],
    ['zsh-split-ok without a reason, or on an == or bash-only line, waives nothing', MD, [
        'S="a b"', 'bash x.sh $S  # zsh-split-ok:', 'bash x.sh $S  # zsh-split-ok:   ', '[ a == b ]  # zsh-split-ok: no',
        'echo "$PIPESTATUS"  # zsh-split-ok: no'], 1, [split(3, 'S'), split(4, 'S'), eqeq(5), bashOnly(6, 'PIPESTATUS', '$pipestatus')]],
    ['== word in [ ] vs [[ ]], (( )) and quotes', MD, ['[ "$a" == b ] && echo y', '[[ a == b ]]', 'echo $(( 1 == 1 )) "=="'], 1, [eqeq(2)]],
    ['bash-only names and index 0, quoted or not', MD, [
        'a | b && C=("${PIPESTATUS[@]}")', 'E=${C[0]}', '[[ x =~ (.) ]] && echo "${BASH_REMATCH[1]}"', 'D=$(dirname "$BASH_SOURCE")'],
        1, [bashOnly(2, 'PIPESTATUS', '$pipestatus'), index0(3, '${C[0]'), bashOnly(4, 'BASH_REMATCH', '$match'),
            bashOnly(5, 'BASH_SOURCE', '${(%):-%x}')]],
    ['zsh spellings and single-quoted bash names pass', MD, [
        'echo "${pipestatus[1]}" "${C[1]}" "${#C[@]}" \'$PIPESTATUS ${C[0]}\'', '# $BASH_SOURCE'], 0, []],
    ['for-in over bare $VAR/${VAR} from command output (old deploy-admin)', MD, [
        'RUN_IDS=$(gh run list | sort -n)', 'for RUN_ID in $RUN_IDS; do', '  echo "$RUN_ID"', 'done', 'for f in a ${L}; do :; done'],
        1, [forIn(3, 'RUN_IDS'), forIn(6, 'L')]],
    ['for-in over $(printf), arrays, $(cmd), quoted or waived is clean', MD, [
        'for i in $(printf \'%s\\n\' "$IDS"); do :; done', 'for i in "${A[@]}"; do :; done', 'for i in ${A[@]}; do :; done',
        'for i in $(seq 3); do :; done', 'for i in "$X"; do :; done', 'for i in $IDS; do :; done  # zsh-split-ok: IDS has one id'], 0, []],
    ['#! fence is a bash script file: zsh -n and zsh static skipped', MD, [
        '#!/usr/bin/env bash', 'X="a b"', 'echo $X ${C[0]} "$PIPESTATUS"', '# shellcheck disable=SC2086', '[ a == a ]'], 0, []],
    ['plugin references/ is in scope', 'brewcode/references/r.md', SPLIT_BODY, 1, [split(3, 'X', 'brewcode/references/r.md')]],
    ['plugin agents/ is in scope', 'brewtools/agents/a.md', SPLIT_BODY, 1, [split(3, 'X', 'brewtools/agents/a.md')]],
    ['.codex skills are in scope (Codex exec_command runs the user shell)', 'brewcode/.codex/skills/t/SKILL.md', SPLIT_BODY, 1,
        [split(3, 'X', 'brewcode/.codex/skills/t/SKILL.md')]],
];

function run(md, body) {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'fences-')));
    ROOTS.push(root);
    mkdirSync(join(root, '.claude/scripts'), { recursive: true });
    mkdirSync(join(root, dirname(md)), { recursive: true });
    copyFileSync(SCRIPT, join(root, '.claude/scripts/check-skill-fences.sh'));
    writeFileSync(join(root, md), ['```bash', ...body, '```', ''].join('\n'));
    const r = spawnSync('/bin/bash', [join(root, '.claude/scripts/check-skill-fences.sh')], { encoding: 'utf8', timeout: 60000 });
    return { rc: r.status, hits: r.stdout.split('\n').filter(l => l.includes(': [zsh] ')), stderr: r.stderr };
}

for (const [name, md, body, rc, hits] of CASES) {
    assert.deepEqual(run(md, body), { rc, hits, stderr: '' }, `GIVEN ${name} WHEN the gate runs THEN exactly these [zsh] hits`);
    console.log(`ok ${name}`);
}
