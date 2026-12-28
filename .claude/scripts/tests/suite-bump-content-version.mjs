#!/usr/bin/env node
// bump-version.sh: content_version moves only with a non-license body change; whole releases on a small repo and on a clone of this one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SCRIPT = join(REPO, '.claude/scripts/bump-version.sh');
const BUMP = readFileSync(SCRIPT, 'utf8');
const COPYRIGHT_MD = '<!-- Copyright (c) 2025-2026 Maksim Kochetkov, https://github.com/kochetkov-ma/claude-brewcode. SPDX-License-Identifier: MIT -->';
const DIRS = [];
process.on('exit', () => DIRS.forEach(d => rmSync(d, { recursive: true, force: true })));

// Brace-counting cut: the test runs the release script's own functions, not a re-typed copy.
function extractShFn(name) {
    const start = BUMP.indexOf(`${name}() {`);
    assert.notEqual(start, -1, `${name}() must exist in bump-version.sh`);
    let depth = 0;
    for (let i = BUMP.indexOf('{', start); i < BUMP.length; i++) {
        depth += BUMP[i] === '{' ? 1 : BUMP[i] === '}' ? -1 : 0;
        if (depth === 0) return BUMP.slice(start, i + 1);
    }
    throw new Error(`${name}: unbalanced braces`);
}

const ROOT = realpathSync(mkdtempSync(join(tmpdir(), 's5-bump-cv-')));
DIRS.push(ROOT);
// Fixtures never see the real HOME or global/system git config (a gpgSign or hooksPath there breaks or hangs them).
const SANDBOX_ENV = { PATH: process.env.PATH, HOME: ROOT, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const HARNESS = join(ROOT, 'harness.sh');
writeFileSync(HARNESS, `set -eu\nNEW="$CV_TEST_NEW"\nEMITTED_SETS="\${CV_TEST_EMITS:-}"\n${extractShFn('strip_meta_for_diff')}\n${extractShFn('skill_refs_snapshot')}\n${extractShFn('content_version_for')}\ncontent_version_for "$1" "$2"\n`);

function git(cwd, ...args) {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: SANDBOX_ENV });
    assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr}`);
}

// files: { path: [kind, bodyAtV1, bodyNow] } -> { path: content_version } per shell, NEW = 2.0.0; kind null = fixture only, v1 null = added later.
function contentVersions(name, files, emits = '') {
    const repo = join(ROOT, name);
    mkdirSync(repo);
    git(repo, 'init', '-q');
    git(repo, 'config', 'user.email', 'test@example.com');
    git(repo, 'config', 'user.name', 'test');
    const put = (p, body) => { mkdirSync(dirname(join(repo, p)), { recursive: true }); writeFileSync(join(repo, p), body); };
    for (const [p, [, v1]] of Object.entries(files)) if (v1 !== null) put(p, v1);
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'v1');
    git(repo, 'tag', 'v1.0.0');
    for (const [p, [, , now]] of Object.entries(files)) put(p, now);
    const out = {};
    for (const shell of ['sh', 'bash']) {
        out[shell] = Object.fromEntries(Object.entries(files).filter(([, [kind]]) => kind !== null).map(([p, [kind]]) => {
            const r = spawnSync(shell, [HARNESS, p, kind], { cwd: repo, encoding: 'utf8', env: { ...SANDBOX_ENV, CV_TEST_NEW: '2.0.0', CV_TEST_EMITS: emits } });
            assert.equal(r.status, 0, `${shell} content_version_for ${p} failed: ${r.stderr}`);
            return [p, r.stdout.trim()];
        }));
    }
    return out;
}

const fmd = (ver, body) => `---\nname: a\nversion: "${ver}"\ncontent_version: "1.0.0"\ngenerated_by: "brewcode"\nlast_updated: "2026-01-0${ver.slice(-1)}"\n---\n\n${body}\n`;
const FM_RULE = '---\ndoc_type: llm\nversion: "1.0.0"\ncontent_version: "1.0.0"\ngenerated_by: "t:t"\n---\n# Body\nunchanged text\n';
const meta = ver => `// brewcode-meta: version=${ver} content_version=1.0.0 generated_by=t:t`;
const skill = (ver, fmExtra, body) => `---\nname: s\nuser-invocable: true\n${fmExtra}---\n<!-- brewcode-meta: version=${ver} content_version=1.0.0 generated_by=b:s -->\n\n${body}\n`;

// GIVEN files whose body equals v1.0.0 (byte-identical, or only a stamp bump plus a license marker in each shipped shape)
// WHEN content_version_for runs under sh and bash THEN every file keeps content_version 1.0.0
{
    const keep = contentVersions('keeps', {
        'unchanged.mjs': ['mjs', `// header\n${meta('1.0.0')}\nconsole.log("x");\n`, `// header\n${meta('1.0.0')}\nconsole.log("x");\n`],
        'unchanged-fm.md': ['fm', FM_RULE, FM_RULE],
        'agent.md': ['fmd', fmd('1.0.0', 'Body line.'), fmd('1.0.1', `Body line.\n\n${COPYRIGHT_MD}`)],
        'guard.mjs': ['mjs', `#!/usr/bin/env node\n${meta('1.0.0')}\n\n// guard\ncode();\n`,
            `#!/usr/bin/env node\n${meta('1.0.1')}\n\n// SPDX-License-Identifier: MIT\n\n// guard\ncode();\n`],
        'lib.mjs': ['mjs', `${meta('1.0.0')}\ncode();\n`,
            `${meta('1.0.1')}\n// Copyright (c) 2025-2026 Maksim Kochetkov\n// SPDX-License-Identifier: MIT\ncode();\n`],
        'SKILL.md': ['marker', skill('1.0.0', 'model: opus\n', '# S'), skill('1.0.1', 'model: opus\nlicense: MIT\n', '# S')],
        'kept/SKILL.md': ['marker', skill('1.0.0', '', '# K'), skill('1.0.1', '', '# K')],
        'kept/references/emitted.md': [null, `<!-- brewcode-meta: version=1.0.0 content_version=1.0.0 generated_by=b:k -->\nEmit X.\n`,
            `<!-- brewcode-meta: version=1.0.1 content_version=1.0.0 generated_by=b:k -->\nEmit X.\n`],
    });
    const same = { 'unchanged.mjs': '1.0.0', 'unchanged-fm.md': '1.0.0', 'agent.md': '1.0.0', 'guard.mjs': '1.0.0', 'lib.mjs': '1.0.0', 'SKILL.md': '1.0.0', 'kept/SKILL.md': '1.0.0' };
    assert.deepEqual(keep, { sh: same, bash: same }, 'an unchanged or license-marker-only body must keep the old content_version');
}

// GIVEN near-miss license shapes, real body or emitted reference/template edits, an edited brewcode-meta: prose line, no usable prior cv
// WHEN content_version_for runs under sh and bash THEN every file moves to the new release 2.0.0
{
    const bump = contentVersions('bumps', {
        'code-edit.mjs': ['mjs', `// header\n${meta('1.0.0')}\nconsole.log("x");\n`, `// header\n${meta('1.0.0')}\nconsole.log("x");\nconsole.log("new behavior");\n`],
        'fm-edit.md': ['fm', FM_RULE, FM_RULE.replace('unchanged text', 'different text')],
        'no-prior-cv.mjs': ['mjs', `// header\n// brewcode-meta: version=1.0.0 generated_by=t:t\nconsole.log("x");\n`, `// header\n// brewcode-meta: version=1.0.0 generated_by=t:t\nconsole.log("x");\n`],
        'untagged-cv.mjs': ['mjs', `// header\n// brewcode-meta: version=1.0.0 content_version=5.5.5 generated_by=t:t\nconsole.log("x");\n`, `// header\n// brewcode-meta: version=1.0.0 content_version=5.5.5 generated_by=t:t\nconsole.log("x");\n`],
        'agent.md': ['fmd', fmd('1.0.0', 'Body line.'), fmd('1.0.1', `Body line, edited.\n\n${COPYRIGHT_MD}`)],
        'apache.mjs': ['mjs', `${meta('1.0.0')}\ncode();\n`, `${meta('1.0.1')}\n// SPDX-License-Identifier: Apache-2.0\ncode();\n`],
        'loose.mjs': ['mjs', `${meta('1.0.0')}\ncode();\n`, `${meta('1.0.1')}\n// license: MIT\ncode();\n`],
        'body.md': ['marker', skill('1.0.0', '', '# S'), skill('1.0.1', '', '# S\nlicense: MIT')],
        'prose.md': ['marker', skill('1.0.0', '', 'Read the `brewcode-meta:` marker.'),
            skill('1.0.1', '', 'Read the `brewcode-meta:` marker, never PLUGIN_VERSION.')],
        'ref-edit/SKILL.md': ['marker', skill('1.0.0', '', '# R'), skill('1.0.1', '', '# R')],
        'ref-edit/references/framework-files.md': [null, 'Return with or without agent-return.\n', 'Return your result.\n'],
        'tpl-add/SKILL.md': ['marker', skill('1.0.0', '', '# T'), skill('1.0.1', '', '# T')],
        'tpl-add/templates/intent-guard.md.template': [null, null, 'New emitted guard.\n'],
    });
    const moved = Object.fromEntries(['code-edit.mjs', 'fm-edit.md', 'no-prior-cv.mjs', 'untagged-cv.mjs', 'agent.md', 'apache.mjs', 'loose.mjs', 'body.md', 'prose.md', 'ref-edit/SKILL.md', 'tpl-add/SKILL.md'].map(p => [p, '2.0.0']));
    assert.deepEqual(bump, { sh: moved, bash: moved }, 'any body or emitted reference/template change, near-miss marker, absent content_version or untagged one must move to the new release');
}

// GIVEN skills that DECLARE their emitted units (whole file, a heredoc of a script, or its function that writes the keys)
// WHEN only non-emitted bytes change (SKILL.md body, read-only reference, script code outside both) THEN content_version stays;
// WHEN an emitted unit changes (template file, heredoc body, stamped key, emitted file absent at the tag) THEN it moves to 2.0.0
{
    const script = (code, line, keys = 'version') => `#!/bin/sh\nstamped() {\n    put "${keys}"\n}\n${code}\ninstall() {\n    cat >"$RULE" <<EOF\n---\nversion: "$_pv"\n---\n# Rule\n${line}\nEOF\n}\n`;
    const emits = ['keep', 'tpl', 'here', 'keys', 'new'].flatMap(d => [`${d}/SKILL.md|references/guide.md|`, `${d}/SKILL.md|scripts/run.sh|cat >"$RULE" <<EOF`, `${d}/SKILL.md|scripts/run.sh|stamped() {`]).join('\n');
    const skillSet = (d, { body = '# S', guide = 'Template A.\n', layers = 'Layer v1.\n', code = 'old_code', line = 'Read docs.', keys } = {}, v1 = {}) => ({
        [`${d}/SKILL.md`]: ['marker', skill('1.0.0', '', v1.body ?? '# S'), skill('1.0.1', '', body)],
        [`${d}/references/guide.md`]: [null, v1.guide === undefined ? 'Template A.\n' : v1.guide, guide],
        [`${d}/references/layers.md`]: [null, 'Layer v1.\n', layers],
        [`${d}/scripts/run.sh`]: [null, script('old_code', 'Read docs.'), script(code, line, keys)],
    });
    const declared = contentVersions('declared', {
        ...skillSet('keep', { body: '# S rewritten, P3 dropped', layers: 'Layer v2.\n', code: 'new_code; return 0' }),
        ...skillSet('tpl', { guide: 'Template B.\n' }),
        ...skillSet('here', { line: 'Read docs first.' }),
        ...skillSet('keys', { keys: 'version code_read' }),
        ...skillSet('new', {}, { guide: null }),
    }, emits);
    const want = { 'keep/SKILL.md': '1.0.0', 'tpl/SKILL.md': '2.0.0', 'here/SKILL.md': '2.0.0', 'keys/SKILL.md': '2.0.0', 'new/SKILL.md': '2.0.0' };
    assert.deepEqual(declared, { sh: want, bash: want }, 'a declared skill moves content_version only when an emitted unit changes');
}

// GIVEN the repo's own EMITTED_SETS WHEN rows and folders are compared THEN each row resolves, each stamped *-setup SKILL.md has rows,
// and every file in references/, templates/, assets/ of those skills has a row or is listed here as read by the setup itself or written once
{
    const notEmitted = ['memory-sync-setup/references/convert.md', 'superreview-setup/references/slots.md', 'task-board-setup/references/migrate-docs.md', 'task-board-setup/templates/board.md',
        'teams-setup/references/agent-template.md', 'teams-setup/references/mode-install.md'];
    const decl = (BUMP.match(/^EMITTED_SETS='([\s\S]*?)'$/m)?.[1] ?? '').split('\n').map(line => line.split('|'));
    const read = file => { try { return readFileSync(join(REPO, file), 'utf8'); } catch { return null; } };
    const names = dir => { try { return readdirSync(join(REPO, dir)); } catch { return []; } };
    const setups = ['brewcode', 'brewdoc', 'brewtools'].flatMap(p => names(`${p}/skills`).map(s => `${p}/skills/${s}/SKILL.md`))
        .filter(f => f.endsWith('-setup/SKILL.md') && /^<!-- brewcode-meta: version=/m.test(read(f) ?? ''));
    const files = setups.flatMap(f => ['references', 'templates', 'assets'].flatMap(d => names(join(dirname(f), d)).map(n => join(dirname(f), d, n))));
    const units = decl.map(([skillMd, rel]) => join(dirname(skillMd), rel));
    assert.deepEqual({
        broken: decl.filter(([, , opener], i) => !read(units[i])?.includes(opener)).map(row => row.join('|')),
        skills: [...new Set(decl.map(([skillMd]) => skillMd))].sort(),
        noRow: files.filter(f => !units.includes(f)).map(f => f.split('/skills/')[1]).sort(),
    }, { broken: [], skills: setups.sort(), noRow: notEmitted }, 'a missing or dangling row freezes content_version: installs never read stale');
}

const release = (repo, version) => spawnSync('bash', [SCRIPT, version], { cwd: repo, encoding: 'utf8', env: SANDBOX_ENV });
const tagged = (repo, version) => { git(repo, 'add', '-A'); git(repo, 'commit', '-q', '-m', version); git(repo, 'tag', `v${version}`); };

// GIVEN a small plugin repo at 1.0.0 WHEN it is released after no change; a new template line, a deleted hook, a dropped User-Agent; a lost stamp
// and a renamed header; a refusing generator THEN shipped numbers move, one content_version moves, only the defects end with rc 1
{
    const repo = join(ROOT, 'release');
    const hook = version => `#!/usr/bin/env node\n// brewcode-meta: version=${version} content_version=1.0.0 generated_by=x\ncode();\n`;
    const paths = {
        manifest: 'brewcode/.claude-plugin/plugin.json', market: '.claude-plugin/marketplace.json', readme: 'brewcode/README.md',
        lib: 'skills/copy/lib.sh', page: 'web/docs/page.mdx', agent: 'brewcode/agents/a.md', team: 'brewcode/skills/teams-setup/SKILL.md', hook: 'brewcode/skills/h-setup/assets/h.mjs',
        fixture: 'brewcode/skills/h-setup/tests/h.mjs', installed: '.sembleignore', slots: 'brewcode/skills/teams-setup/assets/team.md.template', mirror: '.codex/scripts/generate-compat.mjs',
    };
    const generator = rc => `import { appendFileSync } from 'node:fs';\nappendFileSync('mirror.log', \`[\${process.argv.slice(2)}]\`);\nprocess.exit(${rc});\n`;
    const put = (key, body) => { const f = join(repo, paths[key]); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body); };
    const start = {
        manifest: '{"version":"1.0.0"}', market: '{"metadata":{"version":"1.0.0"},"plugins":[{"name":"brewcode","version":"1.0.0"}]}',
        readme: '| Version | 1.0.0 |\ndropped in v1.0.0\n', lib: 'BP_UA="ClaudeCode/1.0.0 (+https://brewpage.app)"\n', page: '```yaml\ncontent_version: "1.0.0"\n```\n', agent: fmd('1.0.0', 'Body.'), team: skill('1.0.0', '', '# T'),
        hook: hook('1.0.0'), fixture: hook('1.0.0'), installed: '# brewcode-meta: version=1.0.0 content_version=1.0.0 generated_by=x\n', slots: 'content_version: "{CONTENT_VERSION}"\n', mirror: generator(0),
    };
    mkdirSync(repo);
    git(repo, 'init', '-q');
    git(repo, 'config', 'user.email', 'test@example.com');
    git(repo, 'config', 'user.name', 'test');
    for (const [key, body] of Object.entries(start)) put(key, body);
    writeFileSync(join(repo, '.gitignore'), 'mirror.log\n');
    tagged(repo, '1.0.0');
    // Every number each file states, in order; `-` = no file.
    const state = () => Object.fromEntries(Object.entries(paths).filter(([key]) => key !== 'mirror')
        .map(([key, path]) => [key, existsSync(join(repo, path)) ? (readFileSync(join(repo, path), 'utf8').match(/\d+\.\d+\.\d+/g) ?? []).join(' ') : '-']));
    const all = (v, more = {}) => ({ manifest: v, market: `${v} ${v}`, readme: `${v} 1.0.0`, lib: v, agent: `${v} 1.0.0`, team: `${v} 1.0.0`, hook: `${v} 1.0.0`,
        page: '1.0.0', fixture: '1.0.0 1.0.0', installed: '1.0.0 1.0.0', slots: '', ...more });
    const step = version => { const r = release(repo, version); return { rc: r.status, failed: r.stdout.match(/FAILED: .*/g) ?? [], state: state() }; };

    const actual = { first: step('2.0.0'), again: step('2.0.0') };
    tagged(repo, '2.0.0');
    put('slots', 'content_version: "{CONTENT_VERSION}"\nnew line\n');
    rmSync(join(repo, paths.hook));
    put('lib', '# no request any more\n');
    actual.second = step('2.1.0');
    tagged(repo, '2.1.0');
    put('agent', '---\nname: a\n---\n\nBody.\n');
    put('readme', '| **Version** | 2.1.0 |\n');
    actual.lost = step('2.2.0');
    put('readme', start.readme);
    put('agent', fmd('2.1.0', 'Body.'));
    put('mirror', generator(1));
    actual.refused = step('2.2.0');
    const gone = { team: '2.1.0 2.1.0', hook: '-', lib: '' }, last = { ...gone, team: '2.2.0 2.1.0' };
    assert.deepEqual({ ...actual, mirror: readFileSync(join(repo, 'mirror.log'), 'utf8') }, {
        first: { rc: 0, failed: [], state: all('2.0.0') }, again: { rc: 0, failed: [], state: all('2.0.0') }, second: { rc: 0, failed: [], state: all('2.1.0', gone) },
        lost: { rc: 1, failed: ['FAILED: no versioned doc found', ...[paths.readme, paths.agent].map(f => `FAILED: ${f} had a version line in v2.1.0, now none is found`)],
            state: all('2.2.0', { ...last, agent: '', readme: '2.1.0' }) },
        refused: { rc: 1, failed: [`FAILED: ${paths.mirror} stopped, its message is above`], state: all('2.2.0', last) },
        mirror: '[][--check][][--check][][--check][][--check][]',
    }, 'one release moves every shipped number, a content_version only with its own text, and stops on a lost line or a refusing generator');
}

// GIVEN a clone of this repo at HEAD WHEN the next release is made THEN nothing fails: every stamp, doc, manifest and Codex copy follows
{
    const repo = join(ROOT, 'clone');
    git(ROOT, 'clone', '-q', REPO, repo);
    const r = release(repo, '999.0.0');
    assert.deepEqual({ rc: r.status, stderr: r.stderr, failed: r.stdout.match(/FAILED: .*/g) ?? [] }, { rc: 0, stderr: '', failed: [] }, 'the next release of this tree works');
}

console.log('suite-bump-content-version: all assertions passed');
