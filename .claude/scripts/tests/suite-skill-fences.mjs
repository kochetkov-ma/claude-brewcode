#!/usr/bin/env node
// check-skill-fences.sh zsh static pass (splitting, ==, bash-only names, scope, #! exemption): fence bodies -> every output line.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'check-skill-fences.sh');
const MD = 'brewcode/skills/t/SKILL.md';
const OC = 'openclaw/t/SKILL.md';
const OCR = 'openclaw/t/references/r.md';
// Hang guard only: no assertion depends on how long the gate takes.
const HANG_MS = 600000;
const ROOTS = [];
process.on('exit', () => ROOTS.forEach(r => rmSync(r, { recursive: true, force: true })));

const fail = (md = MD) => `FAIL ${md}:1`;
const zshN = (line, md = MD) => `[zsh -n] ${md} (fence at line 1):${line}: = not found`;
const split = (line, v, md = MD) => `${md}:${line}: [zsh] unquoted $${v} holds a multi-word literal; zsh passes it as one word: use an array "\${${v}[@]}" or quote it`;
const sc2086 = line => `${MD}:${line}: [zsh] shellcheck disable=SC2086: zsh never word-splits $VAR; use an array and "\${A[@]}"`;
const eqeq = line => `${MD}:${line}: [zsh] unquoted "==" word: zsh expands it as =cmd and aborts ("= not found"); use "=" or quote it`;
const bashOnly = (line, name, hint) => `${MD}:${line}: [zsh] $${name} is bash-only, unset in zsh (zsh: ${hint}); move the logic into a bash script`;
const pipe = line => bashOnly(line, 'PIPESTATUS', '$pipestatus');
const index0 = (line, ref) => `${MD}:${line}: [zsh] ${ref}}: index 0 is bash-only, zsh arrays are 1-based (empty there)`;
const forIn = (line, v) => `${MD}:${line}: [zsh] for-in over unquoted $${v} iterates once in zsh: use $(printf '%s\\n' "$${v}") or while read`;
const SPLIT_BODY = ['X="a b"', 'echo $X'];

// [name, file, fence body, rc, output lines, {lang, awkFail}]; fence opens on line 1, so body line k is file line k + 1.
const CASES = [
    ['old semble-setup 3.1 string ARGS + SC2086 disable', MD, [
        'ARGS="all --json"', 'OK_RC="0 3 4"', '# shellcheck disable=SC2086', 'bash "$SD/x.sh" $ARGS; RC=$?',
        'case " $OK_RC " in *" $RC "*) echo ok ;; esac'], 1, [fail(), sc2086(4), split(5, 'ARGS')]],
    ['fixed array form', MD, ['ARGS=(all --json)', 'bash "$SD/x.sh" "${ARGS[@]}"'], 0, []],
    ['for loop and ${X} over a single-quoted list, appended literal, ${X:-d} expands X', MD, [
        "L='a b'", 'for i in $L; do echo "$i"; done', 'S="$S warm smoke"', 'echo ${S:-none}'], 1, [fail(), split(3, 'L'), split(5, 'S')]],
    ['unquoted inside "$(...)" splits in bash only', MD, ['X="a b"', 'R="$(printf %s $X)"'], 1, [fail(), split(3, 'X')]],
    ['no-split contexts: quoted, assignment RHS, case, [[ ]], comment, heredoc', MD, [
        'X="a b"', 'Y=$X', 'case $X in *) ;; esac', '[[ $X == a* ]]', 'echo "$X" "${X}" \'$X\' "$(echo "$X")"',
        '# echo $X', 'cat <<EOF', '$X', 'EOF', 'echo "${#X}"'], 0, []],
    ['no-split contexts: prefixed assignment RHS, here-string, ${X:+..}/${X+..}, local assignment', MD, [
        'X="a b"', 'Y=pre$X', 'P=$HOME:$X A[1]=$X', 'cat <<< $X', 'echo ${X:+set} ${X+set}', 'f() { local Z=pre$X; }'], 0, []],
    ['local X="a b" is collected', MD, ['f() {', '  local X="a b"', '  echo $X', '}'], 1, [fail(), split(4, 'X')]],
    ['<<\\EOF heredoc body skipped, scan resumes after EOF', MD, ['X="a b"', 'cat <<\\EOF', '$X', 'EOF', 'echo $X'], 1, [fail(), split(6, 'X')]],
    ['<<- tab heredoc: tab-indented terminator ends the body', MD, [
        'X="a b"', 'cat <<-EOF', '\t$X == 1', '\tEOF', 'echo $X'], 1, [fail(), split(6, 'X')]],
    ['heredoc opened inside "$(...)": body is text', MD, [
        'X="a b"', 'Y="$(cat <<\'PROMPT\'', 'use $X == 1 here', 'PROMPT', ')"', 'echo "$Y" $X'], 1, [fail(), split(7, 'X')]],
    ['(( x << y )) is arithmetic, not a heredoc', MD, ['X="a b"', '(( x = 1 << y ))', 'echo "${PIPESTATUS[1]}" $X'], 1,
        [fail(), pipe(4), split(4, 'X')]],
    ['unquoted heredoc body: zsh expands bash-only names; quoted body is literal', MD, [
        'cat <<EOF', '${A[0]} $PIPESTATUS \\$BASH_SOURCE', 'EOF', 'cat <<\'EOF\'', '${A[0]} $PIPESTATUS', 'EOF'], 1,
        [fail(), pipe(3), index0(3, '${A[0]')]],
    ['command-substitution values are not literal lists', MD, ['X="$(ls -1 "a b")"', 'echo $X'], 0, []],
    ['zsh-split-ok with a reason waives the split hit', MD, [
        'STEPS="prereq mcp"', 'bash x.sh complete $STEPS || RC=1  # zsh-split-ok: script re-splits'], 0, []],
    ['zsh-split-ok without a reason, or on an == or bash-only line, waives nothing', MD, [
        'S="a b"', 'bash x.sh $S  # zsh-split-ok:', 'bash x.sh $S  # zsh-split-ok:   ', '[ a == b ]  # zsh-split-ok: no',
        'echo "$PIPESTATUS"  # zsh-split-ok: no'], 1, [fail(), zshN(4), split(3, 'S'), split(4, 'S'), eqeq(5), pipe(6)]],
    ['== word in [ ] vs [[ ]], (( )) and quotes', MD, ['[ "$a" == b ] && echo y', '[[ a == b ]]', 'echo $(( 1 == 1 )) "=="'], 1,
        [fail(), zshN(1), eqeq(2)]],
    ['multi-line [[ ]] and (( )) hold == safely', MD, [
        'a=b; c=d', 'if [[ $a == b &&', '      $c == d ]]; then echo ok; fi', 'if (( a == 1 &&', '  a == 1 )); then echo ok; fi'], 0, []],
    ['quote masking before comments, apostrophe in "...", lazy [[ ]], heredoc text in a comment or string', MD, [
        'echo "a # b" && echo "it\'s" && [[ -n a ]] && [ a == b ] && [[ -n c ]]', '# write with <<EOF', 'echo "use <<EOF"',
        'echo "${PIPESTATUS[1]}"'], 1, [fail(), zshN(1), eqeq(2), pipe(5)]],
    ['bash-only names and index 0, quoted or not', MD, [
        'a | b && C=("${PIPESTATUS[@]}")', 'E=${C[0]}', '[[ x =~ (.) ]] && echo "${BASH_REMATCH[1]}"', 'D=$(dirname "$BASH_SOURCE")'],
        1, [fail(), pipe(2), index0(3, '${C[0]'), bashOnly(4, 'BASH_REMATCH', '$match'), bashOnly(5, 'BASH_SOURCE', '${(%):-%x}')]],
    ['backslash-escaped names are literal, quoted or not', MD, [
        'bash -c "a | b; echo \\${PIPESTATUS[0]}"', 'echo "\\$BASH_SOURCE is bash-only" \\$PIPESTATUS'], 0, []],
    ['ANSI-C $\'...\' with \\\' keeps quote state', MD, ["echo $'it\\'s'", 'echo "$PIPESTATUS"', 'X="a b"', 'echo $X'], 1,
        [fail(), pipe(3), split(5, 'X')]],
    ['zsh spellings and single-quoted bash names pass', MD, [
        'echo "${pipestatus[1]}" "${C[1]}" "${#C[@]}" \'$PIPESTATUS ${C[0]}\'', '# $BASH_SOURCE'], 0, []],
    ['for-in over bare $VAR/${VAR} from command output (old deploy-admin)', MD, [
        'RUN_IDS=$(gh run list | sort -n)', 'for RUN_ID in $RUN_IDS; do', '  echo "$RUN_ID"', 'done', 'for f in a ${L}; do :; done'],
        1, [fail(), forIn(3, 'RUN_IDS'), forIn(6, 'L')]],
    ['for-in over $(printf), arrays, $(cmd), quoted or waived is clean', MD, [
        'for i in $(printf \'%s\\n\' "$IDS"); do :; done', 'for i in "${A[@]}"; do :; done', 'for i in ${A[@]}; do :; done',
        'for i in $(seq 3); do :; done', 'for i in "$X"; do :; done', 'for i in $IDS; do :; done  # zsh-split-ok: IDS has one id'], 0, []],
    ['zsh fence: one-word $VAR intended, split and for-in skipped; bash-only names still flagged', MD, [
        'MSG="hello world"', 'print -r -- $MSG', 'for w in $MSG $IDS; do :; done', 'echo "$PIPESTATUS"'], 1, [fail(), pipe(5)],
        { lang: 'zsh' }],
    ['#! fence is a bash script file: zsh -n and zsh static skipped', MD, [
        '#!/usr/bin/env bash', 'X="a b"', 'echo $X ${C[0]} "$PIPESTATUS"', '# shellcheck disable=SC2086', '[ a == a ]'], 0, []],
    ['indented #! counts as #!, as in validate-skill.sh', MD, ['  #!/usr/bin/env bash', '[ a == b ]'], 0, []],
    ['plugin references/ is in scope', 'brewcode/references/r.md', SPLIT_BODY, 1,
        [fail('brewcode/references/r.md'), split(3, 'X', 'brewcode/references/r.md')]],
    ['plugin agents/ is in scope', 'brewtools/agents/a.md', SPLIT_BODY, 1, [fail('brewtools/agents/a.md'), split(3, 'X', 'brewtools/agents/a.md')]],
    ['.codex skills are in scope (Codex exec_command runs the user shell)', 'brewtools/.codex/skills/t/SKILL.md', SPLIT_BODY, 1,
        [fail('brewtools/.codex/skills/t/SKILL.md'), split(3, 'X', 'brewtools/.codex/skills/t/SKILL.md')]],
    ['openclaw skill is in scope', OC, SPLIT_BODY, 1, [fail(OC), split(3, 'X', OC)]],
    ['openclaw skill references/ is in scope', OCR, SPLIT_BODY, 1, [fail(OCR), split(3, 'X', OCR)]],
    ['awk crash in the static pass is rc 1 with a message, never rc 2', MD, ['echo hi'], 1,
        [fail(), '[awk] zsh static pass crashed (awk rc 2)'], { awkFail: true }],
];

const REAL_AWK = spawnSync('/bin/sh', ['-c', 'command -v awk'], { encoding: 'utf8' }).stdout.trim();

function run(md, body, { lang = 'bash', awkFail = false } = {}) {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'fences-')));
    ROOTS.push(root);
    mkdirSync(join(root, '.claude/scripts'), { recursive: true });
    mkdirSync(join(root, dirname(md)), { recursive: true });
    copyFileSync(SCRIPT, join(root, '.claude/scripts/check-skill-fences.sh'));
    writeFileSync(join(root, md), ['```' + lang, ...body, '```', ''].join('\n'));
    let env = process.env;
    if (awkFail) {
        // Stub awk: the zsh static program (it prints "[zsh]") exits 2, everything else runs the real awk.
        mkdirSync(join(root, 'bin'));
        writeFileSync(join(root, 'bin/awk'), `#!/bin/sh\ncase "$*" in *'[zsh]'*) exit 2 ;; esac\nexec '${REAL_AWK}' "$@"\n`);
        chmodSync(join(root, 'bin/awk'), 0o755);
        env = { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}` };
    }
    const r = spawnSync('/bin/bash', [join(root, '.claude/scripts/check-skill-fences.sh')], { encoding: 'utf8', timeout: HANG_MS, killSignal: 'SIGKILL', env });
    if (r.error?.code === 'ETIMEDOUT') throw new Error(`killed by the hang guard, no verdict: check-skill-fences.sh on ${md}`);
    return { rc: r.status, out: r.stdout.split('\n').filter(l => l !== '' && !l.startsWith('check-skill-fences: ')), stderr: r.stderr };
}

for (const [name, md, body, rc, out, opts] of CASES) {
    assert.deepEqual(run(md, body, opts), { rc, out, stderr: '' }, `GIVEN ${name} WHEN the gate runs THEN exactly these output lines`);
    console.log(`ok ${name}`);
}
