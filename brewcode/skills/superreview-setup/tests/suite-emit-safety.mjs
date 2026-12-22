#!/usr/bin/env node
// generate.sh on scratch projects: install, slot, upgrade, accept, emit-agent, validate. Small fixture templates in two releases.
// Cases run in parallel, each in its own folder; GENERATE_SH=<path> tests another copy of the script.
import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';

const SKILL_SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const GENERATOR = readFileSync(process.env.GENERATE_SH || join(SKILL_SRC, 'scripts/generate.sh'), 'utf8');
const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'superreview-emit-')));
const SR = '.claude/skills/superreview';
const IG = '.claude/agents/intent-guard.md';
const TODAY = new Date().toLocaleDateString('sv');

const write = (path, body) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, body); };
const read = path => (existsSync(path) ? readFileSync(path, 'utf8') : '(ABSENT)');
const run = (cwd, cmd, args, { input = '', env = {} } = {}) => new Promise(done => {
  const child = execFile(cmd, args, { cwd, env: { ...process.env, TMPDIR: BASE, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...env } }, (error, stdout, stderr) =>
    done({ code: error ? error.code ?? `signal ${error.signal}` : 0, stdout, stderr, lines: stdout.split('\n').filter(Boolean) }));
  child.stdin.on('error', () => {}); // a refusal may close stdin before it is read
  child.stdin.end(input);
});
const tree = root => Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(e => e.isFile() && !e.parentPath.includes('/.git'))
  .map(e => join(e.parentPath, e.name)).sort().map(p => [p.slice(root.length + 1), readFileSync(p, 'base64')]));

// ── fixture plugin ───────────────────────────────────────────────────────────
const FM = 'doc_type: llm\nversion: "{{PLUGIN_VERSION}}"\ncontent_version: "{{CONTENT_VERSION}}"\ngenerated_by: "{{GENERATED_BY}}"\nlast_updated: "{{LAST_UPDATED}}"\n---\n';
const TEMPLATES = {
  'SKILL.md.template': `---\nname: superreview\ndescription: "Reviews {{PROJECT_NAME}}"\n${FM}
# Review of {{PROJECT_NAME}}\n\nMode {MODE}, cost \${HOME}.\n\n## Groups\n\n{{FILE_GROUP_MAP}}\n\n## Extras\n\nOptional advice.\n\n## Steps\n\nStep one.\n\n## End\n\nAgent(subagent_type="intent-guard") reads references/agent-prompt.md references/report-template.md references/scope.md references/validator.md scripts/review.sh\n`,
  'agent-prompt.md': `---\n${FM}\n# Brief\n\nBrief one.\n`,
  'report-template.md': `---\n${FM}\n# Report\n\nLayout.\n`,
  'scope.md.template': `---\n${FM}\n# Scope\n\nWhy: {{TEAM_NOTE}}.\n\nRule one.\n`,
  'validator.md': `---\n${FM}\n# Validator\n\nCheck one.\n`,
  'review.sh.template': '#!/bin/bash\n# brewcode-meta: version={{PLUGIN_VERSION}} content_version={{CONTENT_VERSION}} generated_by={{GENERATED_BY}} last_updated={{LAST_UPDATED}}\ngates() {\n  :\n  {{GATES}}\n}\n',
  'intent-guard.md.template': `---\nname: intent-guard\n${FM}\n<!-- TEMPLATE HEADER for authors\n     only -->\n\n# intent-guard ({{PROJECT_NAME}})\n\n{{EVIDENCE_COMMANDS_BASH}}\n\n{{PROJECT_INVARIANTS_TABLE}}\n\n{{DRIFT_EXAMPLES_TABLE}}\n
<!-- generated_by: brewcode:superreview-setup - version {{PLUGIN_VERSION}} - content_version {{CONTENT_VERSION}} - last_updated {{LAST_UPDATED}} -->\n`,
};
const NEXT = { // what release 2.0.0 changes
  'SKILL.md.template': t => t.replace('Step one.', 'Step one, better: references/new.md.'),
  'agent-prompt.md': t => t.replace('Brief one.', 'Brief two.'),
  'scope.md.template': t => t.replace('Rule one.', 'Rule two.'),
  'validator.md': t => t.replace('Check one.', 'Check {{NEW_FACT}}.'),
};
function plugin(name, version, edit = {}, script = GENERATOR) {
  const skill = join(BASE, name, 'skills/superreview-setup');
  write(join(BASE, name, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'brewcode', version }, null, 2));
  write(join(skill, 'SKILL.md'), `<!-- brewcode-meta: version=${version} content_version=${version} generated_by=brewcode:superreview-setup -->\n`);
  write(join(skill, 'scripts/generate.sh'), script);
  for (const [file, text] of Object.entries({ ...TEMPLATES, 'new.md': `---\n${FM}\n# New\n` })) write(join(skill, 'references', file), edit[file]?.(text) ?? text);
  return join(skill, 'scripts/generate.sh');
}
const V1 = plugin('v1', '1.0.0');
// Release 2.0.0 with a second change in the file that a case brings into conflict.
const V2B = plugin('v2b', '2.0.0', { 'scope.md.template': t => t.replace('Rule one.', 'Rule two.').replace('# Scope', '# Scope of work'), 'validator.md': t => t.replace('Check one.', 'Check two.') });
const V2 = plugin('v2', '2.0.0', NEXT, GENERATOR.replace('report-template.md|references/report-template.md\n', 'new.md|references/new.md\n'));
const gen = (root, script, args, options) => run(root, 'bash', [script, ...args.split(' ')], options);

const MAP = '| Group | Paths | Agent |\n|---|---|---|\n| api | `src/a\\|b/**` | `dev` |\n| docs | `docs/**` | DEGRADED -> Explore |';
const SLOTS = {
  PROJECT_NAME: 'Проект — shop & co 🚀', TEAM_NOTE: 'costs $1 & more \\1', FILE_GROUP_MAP: MAP, GATES: 'gate test . package.json npm test\ngate lint . package.json npm run lint',
  PROJECT_INVARIANTS_TABLE: '| scale | small |', DRIFT_EXAMPLES_TABLE: '| deps | a second client |', EVIDENCE_COMMANDS_BASH: '```bash\ngit status --porcelain\n```',
};
const BLOCKS = Object.fromEntries(['PROJECT_INVARIANTS_TABLE', 'DRIFT_EXAMPLES_TABLE', 'EVIDENCE_COMMANDS_BASH'].map(k => [k, SLOTS[k]]));
const slotText = slots => Object.entries(slots).map(([k, v]) => `@@ ${k}\n${v}\n`).join('\n');
function project(name) {
  const root = join(BASE, `project-${name}`);
  write(join(root, '.claude/agents/team/dev-file.md'), '---\nname: dev\ndescription: owns src/api\n---\n');
  return root;
}
const install = (root, slots = SLOTS) => gen(root, V1, 'install', { input: slotText(slots) });
const change = (path, from, to) => { const text = read(path); if (!text.includes(from)) throw new Error(`${path} lacks ${from}`); write(path, text.replace(from, to)); };
const stamp = path => /version[:=] ?"?(\d\S*?)"?\s+content_version[:=] ?"?(\d[^"\s]*)/.exec(read(path))?.slice(1).join(' ');
const statusLines = r => r.lines.filter(l => /^(SAME|UPDATE|MERGE|CONFLICT|NO-BASELINE|NEW|NEEDS-SLOT|ORPHAN|ACCEPTED|STORED) /.test(l));
const f = name => `${SR}/${name}`;
const FILES = ['SKILL.md', 'references/agent-prompt.md', 'references/report-template.md', 'references/scope.md', 'references/validator.md', 'scripts/review.sh'].map(f);

// `cp` that fails from the CP_STOP-th write into the project on.
const SHIM = join(BASE, 'shim');
write(join(SHIM, 'cp'), '#!/bin/bash\nfor last; do :; done\ncase $last in .claude/*) n=$(($(cat "$CP_COUNT" 2>/dev/null) + 1)); echo "$n" >"$CP_COUNT"; [ "$n" -lt "$CP_STOP" ] || exit 1 ;; esac\nexec /bin/cp "$@"\n');
chmodSync(join(SHIM, 'cp'), 0o755);

// ── cases: [name, body returning [actual, expected]] ─────────────────────────
const cases = [
  ['GIVEN a project WHEN install runs THEN every value lands literally, and a second install is refused, live and disabled', async () => {
    const root = project('install');
    const first = await install(root);
    const before = tree(root);
    const live = await install(root);
    const off = await gen(root, V1, 'disable');
    const parked = await install(root);
    const on = await gen(root, V1, 'enable');
    const ig = read(join(root, IG));
    return [{
      codes: [first, live, off, parked, on].map(r => r.code), created: first.lines.filter(l => /^(CREATED|INTENT_GUARD)/.test(l)), warnings: first.lines.filter(l => /^(⚠️|❌)/.test(l)),
      named: [live.stderr.includes(`${SR}/SKILL.md exists`), parked.stderr.includes('SKILL.md.disabled exists')],
      same: isDeepStrictEqual(tree(root), before),
      skill: read(join(root, SR, 'SKILL.md')),
      scope: read(join(root, SR, 'references/scope.md')).split('\n').at(-4),
      gates: read(join(root, SR, 'scripts/review.sh')).split('\n').slice(3, -2),
      guard: [ig.includes('TEMPLATE HEADER'), ig.includes('\n\n\n'), ig.split('\n').at(-2)],
    }, {
      codes: [0, 1, 0, 1, 0], created: [...FILES.map(p => `CREATED ${p}`), `CREATED ${f('slots.txt')}`, `CREATED ${f('.baseline')}`, `INTENT_GUARD: CREATED ${IG}`], warnings: [],
      named: [true, true], same: true,
      skill: TEMPLATES['SKILL.md.template'].replaceAll('{{PROJECT_NAME}}', () => SLOTS.PROJECT_NAME).replace('{{FILE_GROUP_MAP}}', () => MAP)
        .replace('{{PLUGIN_VERSION}}', '1.0.0').replace('{{CONTENT_VERSION}}', '1.0.0').replace('{{GENERATED_BY}}', 'brewcode:superreview-setup').replace('{{LAST_UPDATED}}', TODAY),
      scope: 'Why: costs $1 & more \\1.',
      gates: ['  :', '  gate test . package.json npm test', 'gate lint . package.json npm run lint'],
      guard: [false, false, `<!-- generated_by: brewcode:superreview-setup - version 1.0.0 - content_version 1.0.0 - last_updated ${TODAY} -->`],
    }];
  }],

  ...[
    ['misses a slot', ({ GATES, ...rest }) => slotText(rest), '❌ missing slots: GATES '],
    ['holds an unknown slot', s => slotText({ ...s, GATE: 'x' }), '❌ unknown slots: GATE '],
    ['holds an empty value', s => slotText({ ...s, GATES: '' }), '❌ empty slot: GATES (write none)'],
    ['gives a slot twice', s => `${slotText(s)}@@ GATES\nx\n`, '❌ slot given twice: GATES'],
    ['puts two lines where one fits', s => slotText({ ...s, TEAM_NOTE: 'a\nb' }), '❌ slot TEAM_NOTE must be one line'],
    ...['"', '\\'].map(mark => [`has ${mark} in the project name`, s => slotText({ ...s, PROJECT_NAME: `a ${mark}b` }), '❌ PROJECT_NAME stands in a quoted YAML value: leave out " and \\']),
    ['names an agent that does not exist', s => slotText({ ...s, FILE_GROUP_MAP: MAP.replace('dev', 'ghost') }), '❌ unknown agent: ghost is neither in .claude/agents/ nor built in'],
  ].map(([what, input, message], i) => [`GIVEN input that ${what} WHEN install runs THEN it says so and writes nothing`, async () => {
    const root = project(`refuse-${i}`);
    const before = tree(root);
    const r = await gen(root, V1, 'install', { input: input(SLOTS) });
    return [{ code: r.code, message: `${r.stdout}${r.stderr}`.split('\n').includes(message), tree: isDeepStrictEqual(tree(root), before) }, { code: 1, message: true, tree: true }];
  }]),

  ['GIVEN an install that was committed and cloned WHEN the clone upgrades twice THEN every file has its baseline and the second run changes nothing', async () => {
    const root = project('origin');
    const clone = join(BASE, 'clone');
    await install(root);
    await run(root, 'bash', ['-c', "git init -q && echo '*' > .git/info/exclude"]);
    const ignored = await gen(root, V1, 'validate');
    await run(root, 'bash', ['-c', `: > .git/info/exclude && git add -A && git -c user.name=t -c user.email=t@t commit -qm i && git clone -q . "${clone}"`]);
    const same = await gen(clone, V1, 'upgrade --apply');
    const dirty = await run(clone, 'git', ['status', '--porcelain']);
    const up = await gen(clone, V2, 'upgrade --apply');
    const after = tree(clone);
    const again = await gen(clone, V2, 'upgrade --apply');
    return [{ ignored: ignored.lines, same: same.lines, dirty: dirty.stdout, up: statusLines(up), again: again.lines, stable: isDeepStrictEqual(tree(clone), after) }, {
      ignored: [`⚠️ git ignores ${f('.baseline')}: 'git add -f ${SR} ${IG}', else a clone has no review or cannot upgrade it`, '✅ valid'],
      same: [...FILES, IG].map(p => `SAME ${p}`), dirty: '',
      up: [`UPDATE ${f('SKILL.md')} +1 -1`, `UPDATE ${f('references/agent-prompt.md')} +1 -1`, `NEW ${f('references/new.md')}`, `UPDATE ${f('references/scope.md')} +1 -1`,
        `NEEDS-SLOT NEW_FACT for ${f('references/validator.md')}`, `SAME ${f('scripts/review.sh')}`, `SAME ${IG}`, `ORPHAN ${f('references/report-template.md')}`],
      again: [`SAME ${f('SKILL.md')}`, `SAME ${f('references/agent-prompt.md')}`, `SAME ${f('references/new.md')}`, `SAME ${f('references/scope.md')}`, `NEEDS-SLOT NEW_FACT for ${f('references/validator.md')}`,
        `SAME ${f('scripts/review.sh')}`, `SAME ${IG}`, `ORPHAN ${f('references/report-template.md')}`],
      stable: true,
    }];
  }],

  ['GIVEN an edited line, a removed section, a clash and a deleted file WHEN upgrade runs THEN edits stay, the clash stays stale until it is accepted', async () => {
    const root = project('merge');
    await install(root);
    const skill = join(root, SR, 'SKILL.md'), scope = join(root, SR, 'references/scope.md');
    change(skill, '## Extras\n\nOptional advice.\n\n', '');
    change(skill, 'Mode {MODE}', 'Our mode {MODE}');
    change(scope, 'Rule one.', 'Our rule.');
    rmSync(join(root, SR, 'scripts/review.sh'));
    const before = tree(root), edited = read(skill);

    const dry = await gen(root, V2, 'upgrade');
    const untouched = isDeepStrictEqual(tree(root), before);
    const up = await gen(root, V2, 'upgrade --apply');
    const versions = ['SKILL.md', 'references/scope.md', 'references/validator.md', 'scripts/review.sh'].map(p => stamp(join(root, SR, p)));
    const merged = read(skill), clash = read(scope);
    const marked = /whole file with markers: (.*)/.exec(up.stdout)[1], text = read(marked);
    rmSync(dirname(marked), { recursive: true });

    const refused = await gen(root, V2, `accept ${f('references/scope.md')} --stdin`, { input: text });
    const accepted = await gen(root, V2, `accept ${f('references/scope.md')} --stdin`, { input: clash.replace('Our rule.', 'Our rule two.') });
    const orphan = await gen(root, V2, `accept ${f('references/report-template.md')}`);
    const stored = await gen(root, V2, 'slot NEW_FACT', { input: 'two' });
    const last = await gen(root, V2, 'upgrade --apply');
    const lines = [`MERGE ${f('SKILL.md')} +1 -1`, `UPDATE ${f('references/agent-prompt.md')} +1 -1`, `NEW ${f('references/new.md')}`, `CONFLICT ${f('references/scope.md')} 1 hunks`,
      `NEEDS-SLOT NEW_FACT for ${f('references/validator.md')}`, `NEW ${f('scripts/review.sh')}`, `SAME ${IG}`, `ORPHAN ${f('references/report-template.md')}`];
    return [{
      dry: statusLines(dry), untouched, up: statusLines(up), versions, merged, clash: clash.includes('Our rule.\n') && !clash.includes('<<<'),
      hunk: up.stdout.includes('<<<<<<< yours\nOur rule.\n||||||| old template\nRule one.\n=======\nRule two.\n>>>>>>> new template'), marked: text.includes('<<<<<<< yours'),
      refused: [refused.code, refused.stderr.trim()], accepted: accepted.lines, orphan: orphan.lines, stored: stored.lines, last: statusLines(last),
      scope: [stamp(scope), read(scope).includes('Our rule two.')], validator: [stamp(join(root, SR, 'references/validator.md')), read(join(root, SR, 'references/validator.md')).includes('Check two.')],
    }, {
      dry: lines, untouched: true, up: lines, versions: ['2.0.0 2.0.0', '1.0.0 1.0.0', '1.0.0 1.0.0', '2.0.0 2.0.0'],
      merged: edited.replace('Step one.', 'Step one, better: references/new.md.').replaceAll('"1.0.0"', '"2.0.0"'), clash: true, hunk: true, marked: true,
      refused: [1, `❌ conflict markers left in the text, ${f('references/scope.md')} is unchanged`], accepted: [`ACCEPTED ${f('references/scope.md')}`], orphan: [`ACCEPTED ${f('references/report-template.md')}`],
      stored: [`STORED NEW_FACT in ${f('slots.txt')}`],
      last: [`SAME ${f('SKILL.md')}`, `SAME ${f('references/agent-prompt.md')}`, `SAME ${f('references/new.md')}`, `SAME ${f('references/scope.md')}`, `UPDATE ${f('references/validator.md')} +1 -1`, `SAME ${f('scripts/review.sh')}`, `SAME ${IG}`],
      scope: ['2.0.0 2.0.0', true], validator: ['2.0.0 2.0.0', true],
    }];
  }],

  ['GIVEN edited files WHEN a slot changes THEN only the files that use it change and versions stay; after the upgrade a clash ends with the new value, the edit and the new template', async () => {
    const root = project('slot');
    await install(root);
    const skill = join(root, SR, 'SKILL.md');
    change(skill, 'Optional advice.', 'Our advice.');
    const before = tree(root);
    const merged = await gen(root, V2, 'slot FILE_GROUP_MAP', { input: MAP.replace('api', 'core') });
    const after = tree(root), version = stamp(skill);
    await gen(root, V2, 'upgrade --apply');
    change(skill, '| core |', '| ours |');
    const clash = await gen(root, V2, 'slot FILE_GROUP_MAP', { input: MAP.replace('api', 'third') });
    const live = read(skill), marked = /whole file with markers: (.*)/.exec(clash.stdout)?.[1] ?? '', text = read(marked);
    if (marked) rmSync(dirname(marked), { recursive: true });
    const solved = text.replace(/<<<<<<< yours\n[^]*?=======\n([^]*?)>>>>>>> new template\n/, '$1').replace('| third |', '| third, ours |');
    const accepted = await gen(root, V2, `accept ${f('SKILL.md')} --stdin`, { input: solved });
    const last = await gen(root, V2, 'upgrade');
    const unknown = await gen(root, V2, 'slot NO_SUCH', { input: 'x' });
    const empty = await gen(root, V2, 'slot TEAM_NOTE');
    const quoted = await gen(root, V2, 'slot PROJECT_NAME', { input: 'a "b"' });
    const has = body => ['Our advice.', 'Step one, better', '| ours |', '| third, ours |'].filter(t => body.includes(t));
    return [{
      merged: statusLines(merged), changed: Object.keys(after).filter(p => after[p] !== before[p]), version, clash: statusLines(clash), live: has(live),
      accepted: accepted.lines, last: statusLines(last)[0], solved: has(read(skill)), unknown: [unknown.code, unknown.stderr.split(';')[0]], empty: [empty.code, empty.stderr.trim()], quoted: [quoted.code, quoted.stderr.trim()],
    }, {
      merged: [`MERGE ${f('SKILL.md')} +1 -1`, `STORED FILE_GROUP_MAP in ${f('slots.txt')}`], changed: [f('SKILL.md'), f('slots.txt')], version: '1.0.0 1.0.0',
      clash: [`CONFLICT ${f('SKILL.md')} 1 hunks`, `STORED FILE_GROUP_MAP in ${f('slots.txt')}`], live: ['Our advice.', 'Step one, better', '| ours |'],
      accepted: [`ACCEPTED ${f('SKILL.md')}`], last: `SAME ${f('SKILL.md')}`, solved: ['Our advice.', 'Step one, better', '| third, ours |'],
      unknown: [1, '❌ unknown slot NO_SUCH'], empty: [1, '❌ empty slot: TEAM_NOTE (write none)'],
      quoted: [1, '❌ PROJECT_NAME stands in a quoted YAML value: leave out " and \\'],
    }];
  }],

  ['GIVEN a file in conflict WHEN upgrade runs THEN its new parts beside the conflict are printed too, and nothing is written', async () => {
    const root = project('beside');
    await install(root);
    change(join(root, SR, 'references/scope.md'), 'Rule one.', 'Our rule.');
    const before = tree(root), up = await gen(root, V2B, 'upgrade');
    const part = up.stdout.split(`=== ${f('references/scope.md')}, new parts that fit beside the conflict and come with it\n`)[1]?.split('\n--- a/')[0];
    return [{ part: part?.split('\n').filter(l => /^[-+](?![-+])/.test(l)), same: isDeepStrictEqual(tree(root), before) }, { part: ['-# Scope', '+# Scope of work'], same: true }];
  }],

  // The head of review.sh as 7.0.0 and 7.0.1 wrote it: moving the PATHSPEC line below new text costs the owner this edit.
  ['GIVEN an owner pattern in review.sh of 7.0 WHEN upgrade brings the shipped script THEN it merges and the owner line is the only one', async () => {
    const shipped = readFileSync(join(SKILL_SRC, 'references/review.sh.template'), 'utf8'), line = "PATHSPEC=({{PATHSPEC}} ':(exclude).claude/reports/*_superreview/*')";
    const old = `${shipped.split('\n').slice(0, 5).join('\n')}\n${line}\nBOARD=({{BOARD_DIRS}})\nID_RE='{{TASK_ID_RE}}'\n\ndie() { exit 1; }\n{{GATES}}\n`;
    const [from, to] = [['v70', '1.0.0', old], ['v80', '2.0.0', shipped]].map(([name, version, text]) => plugin(name, version, { 'review.sh.template': () => text }));
    const root = project('pathspec'), script = join(root, SR, 'scripts/review.sh');
    await gen(root, from, 'install', { input: slotText({ ...SLOTS, PATHSPEC: "'*.py'", BOARD_DIRS: 'none', TASK_ID_RE: 'none' }) });
    change(script, "'*.py'", "'*.py' '*.sql'");
    const up = await gen(root, to, 'upgrade --apply');
    return [[statusLines(up).filter(l => l.includes('review.sh')).map(l => l.split(' ')[0]), read(script).split('\n').filter(l => l.startsWith('PATHSPEC='))],
      [['MERGE'], [line.replace('{{PATHSPEC}}', "'*.py' '*.sql'")]]];
  }],

  // 7.0 had no section 4; new text at the very end of a file meets the rule an owner appended there.
  ['GIVEN an owner rule at the end of agent-prompt.md of 7.0 WHEN upgrade brings the shipped text THEN it merges, rule and new section included', async () => {
    const shipped = readFileSync(join(SKILL_SRC, 'references/agent-prompt.md'), 'utf8'), old = shipped.replace(/\n## 4\. [^]*?(?=\n## |$)/, '').trimEnd() + '\n';
    const [from, to] = [['tail7', '1.0.0', old], ['tail8', '2.0.0', shipped]].map(([name, version, text]) => plugin(name, version, { 'agent-prompt.md': () => text }));
    const root = project('tail'), path = join(root, SR, 'references/agent-prompt.md');
    await gen(root, from, 'install', { input: slotText(SLOTS) });
    write(path, `${read(path)}\n## House rule\n\nNever report line length.\n`);
    const up = await gen(root, to, 'upgrade --apply'), again = await gen(root, to, 'upgrade');
    const state = r => statusLines(r).filter(l => l.includes('agent-prompt')).map(l => l.split(' ')[0]);
    return [[state(up), state(again), ['## 4. ', '\nNever report line length.\n'].map(t => read(path).includes(t))], [['MERGE'], ['SAME'], [true, true]]];
  }],

  ['GIVEN owner lines near the changed ones WHEN upgrade stops at any write THEN the next run finds a false conflict only if it stopped between a file and its template', async () => {
    const steps = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(async stop => {
      const root = project(`half-${stop}`), env = { PATH: `${SHIM}:${process.env.PATH}`, CP_COUNT: join(BASE, `half-count-${stop}`), CP_STOP: String(stop) };
      await install(root);
      change(join(root, SR, 'references/scope.md'), 'Why:', 'Ours.\n\nWhy:');
      const cut = await gen(root, V2B, 'upgrade --apply', { env });
      return [stop, cut.code, statusLines(await gen(root, V2B, 'upgrade')).some(l => l.startsWith('CONFLICT'))];
    }));
    return [{ codes: new Set(steps.map(s => s[1])), clash: steps.filter(s => s[2]).map(s => s[0]) }, { codes: new Set([1]), clash: [5, 6] }]; // 5 and 6 lie between the file and its template
  }],

  ['GIVEN slots.txt is gone or lacks values WHEN validate runs THEN it names them and is not valid until each is stored', async () => {
    const root = project('values'), path = join(root, SR, 'slots.txt');
    await install(root);
    const line = (await gen(root, V1, 'validate')).lines;
    rmSync(path);
    const gone = await gen(root, V1, 'validate');
    await gen(root, V1, 'slot GATES', { input: SLOTS.GATES });
    const part = await gen(root, V1, 'validate');
    for (const [name, value] of Object.entries(SLOTS)) await gen(root, V1, `slot ${name}`, { input: value });
    const full = await gen(root, V1, 'validate');
    const all = Object.keys(SLOTS).sort(), text = names => `❌ ${f('slots.txt')} lacks ${names.join(' ')}: restore it from git, else store each value again with 'slot NAME'`;
    return [[line, gone.code, gone.lines, part.code, part.lines, full.lines], [['✅ valid'], 1, [text(all)], 1, [text(all.filter(n => n !== 'GATES'))], ['✅ valid']]];
  }],

  ['GIVEN an older SKILL.md that the user keeps WHEN upgrade runs THEN files that came later are neither missing nor new', async () => {
    const root = project('kept');
    await install(root);
    change(join(root, SR, 'SKILL.md'), 'Step one.', 'Our step.');
    const up = await gen(root, V2, 'upgrade --apply');
    await gen(root, V2, `accept ${f('SKILL.md')}`);
    const later = await gen(root, V2, 'upgrade --apply');
    const valid = await gen(root, V2, 'validate');
    const of = r => statusLines(r).filter(l => /SKILL|new\.md/.test(l));
    return [{ up: of(up), later: of(later), created: existsSync(join(root, SR, 'references/new.md')), valid: valid.lines },
      { up: [`CONFLICT ${f('SKILL.md')} 1 hunks`], later: [`SAME ${f('SKILL.md')}`], created: false, valid: ['✅ valid'] }];
  }],

  ['GIVEN an install of an old release without baseline WHEN upgrade, accept, slot and validate run THEN nothing is written or called valid, and the clean start they name keeps values and owner rules', async () => {
    const root = project('old'), rule = 'Our rule beside theirs.', agentPrompt = join(root, SR, 'references/agent-prompt.md');
    await install(root);
    change(join(root, IG), 'content_version: "1.0.0"', 'content_version: "0.9.0"');
    change(agentPrompt, '# Brief', `${rule}\n\n# Brief`);
    const edited = read(agentPrompt);
    const kept = read(join(root, SR, 'slots.txt'));
    for (const name of ['.baseline', 'slots.txt']) rmSync(join(root, SR, name));
    const before = tree(root);
    const refused = [];
    for (const [args, input] of [['upgrade --apply'], [`accept ${f('SKILL.md')}`], [`accept ${f('SKILL.md')} --stdin`, 'x\n'], ['slot GATES', 'x'], ['validate'], ['status']]) {
      const r = await gen(root, V1, args, { input });
      refused.push([r.code, /'uninstall', delete .*, 'install' with these values/.test(r.stdout + r.stderr), r.lines.includes('✅ valid')]);
    }
    const up = await gen(root, V1, 'upgrade --apply'), status = await gen(root, V1, 'status');
    const guard = status.lines.filter(l => l.includes('has the text of version')); // deleting the agent would lose it: upgrade writes nothing here
    const untouched = isDeepStrictEqual(tree(root), before);
    await gen(root, V1, 'uninstall');
    rmSync(join(root, IG));
    const back = await gen(root, V1, 'install', { input: kept });
    await gen(root, V1, `accept ${f('references/agent-prompt.md')} --stdin`, { input: edited });
    const later = await gen(root, V2, 'upgrade --apply');
    const text = read(agentPrompt);
    return [{ refused, up: statusLines(up), errors: status.lines.filter(l => l.startsWith('❌')), guard, untouched, back: back.code, later: statusLines(later).slice(0, 2), text: [text.includes('Brief two.'), text.includes(rule)] }, {
      refused: [[0, true, false], [1, true, false], [1, true, false], [1, true, false], [1, false, false], [0, false, false]],
      up: FILES.map(p => `NO-BASELINE ${p}`), errors: [`❌ missing: ${f('.baseline')}, no upgrade is possible without it. Restore it from git, or see what 'upgrade' prints`], guard: [], untouched: true, back: 0,
      later: [`UPDATE ${f('SKILL.md')} +1 -1`, `MERGE ${f('references/agent-prompt.md')} +1 -1`], text: [true, true],
    }];
  }],

  ['GIVEN an install that stops at any write WHEN the next command runs THEN upgrade completes it, and install while the templates are not stored yet', async () => {
    const whole = project('whole');
    await install(whole);
    const content = root => Object.fromEntries(Object.entries(tree(root)).filter(([p]) => !p.endsWith('.baseline')));
    const steps = await Promise.all([1, 2, 3, 5, 7, 8].map(async stop => {
      const root = project(`stop-${stop}`), env = { PATH: `${SHIM}:${process.env.PATH}`, CP_COUNT: join(BASE, `count-${stop}`), CP_STOP: String(stop) };
      const cut = await gen(root, V1, 'install', { input: slotText(SLOTS), env });
      const next = stop < 2 ? await install(root) : await gen(root, V1, 'upgrade --apply');
      const last = await gen(root, V1, 'upgrade');
      return [stop, cut.code, /'upgrade --apply' finishes the install/.test(cut.stderr), next.code, isDeepStrictEqual(content(root), content(whole)), statusLines(last).every(l => l.startsWith('SAME '))];
    }));
    return [steps, [[1, 1, false, 0, true, true], ...[2, 3, 5, 7, 8].map(stop => [stop, 1, true, 0, true, true])]];
  }],

  ['GIVEN a folder that cannot be written WHEN install runs THEN nothing was written and the same call works later', async () => {
    const root = project('readonly'), agents = join(root, '.claude/agents'), before = tree(root);
    chmodSync(agents, 0o555);
    const refused = await install(root), after = tree(root);
    chmodSync(agents, 0o755);
    const again = await install(root);
    return [[refused.code, refused.stderr, isDeepStrictEqual(after, before), again.code], [1, '❌ cannot write to .claude/agents: nothing was written\n', true, 0]];
  }],

  ['GIVEN an intent-guard of another release WHEN install and status run THEN they name its version until upgrade wrote the current one; a foreign or current one is not named', async () => {
    const old = '---\nname: intent-guard\ngenerated_by: "brewcode:superreview-setup"\nversion: "0.9.0"\ncontent_version: "0.9.0"\n---\nOld.\n';
    const named = r => r.lines.filter(l => l.includes('has the text of version')).map(l => l.split(' and stays')[0]);
    const seen = [];
    for (const [name, text] of [['old', old], ['foreign', old.replace('superreview-setup', 'x')], ['current', old.replaceAll('0.9.0', '1.0.0')]]) {
      const root = project(`guard-${name}`);
      write(join(root, IG), text);
      seen.push([named(await install(root)), named(await gen(root, V1, 'status')), read(join(root, IG)) === text]);
      rmSync(join(root, IG));
      await gen(root, V1, 'upgrade --apply');
      seen.push(named(await gen(root, V2, 'status')));
    }
    const line = [`⚠️ ${IG} has the text of version 0.9.0`];
    return [seen, [[line, line, true], [], [[], [], true], [], [[], [], true], []]];
  }],

  ['GIVEN an install with reports WHEN uninstall, install from the kept slots.txt and purge run THEN the agent stays both times and only purge deletes reports', async () => {
    const root = project('remove');
    const report = '.claude/reports/20260101-000000_superreview/REPORT.md';
    await install(root);
    write(join(root, report), 'r\n');
    const kept = read(join(root, SR, 'slots.txt'));
    const un = await gen(root, V1, 'uninstall');
    const afterUninstall = Object.keys(tree(root));
    const back = await gen(root, V1, 'install', { input: kept });
    const slots = read(join(root, SR, 'slots.txt')) === kept;
    const purge = await gen(root, V1, 'purge');
    const agents = [IG, '.claude/agents/team/dev-file.md'], skip = '.claude/setup-skip.txt';
    return [{ codes: [un.code, back.code, purge.code], afterUninstall, slots, reuse: back.lines.includes(`INTENT_GUARD: REUSE ${IG}`), afterPurge: Object.keys(tree(root)) },
      { codes: [0, 0, 0], afterUninstall: [...agents, report, skip], slots: true, reuse: true, afterPurge: [...agents, skip] }];
  }],

  ['GIVEN skip lines of other setups, the last without a newline WHEN a removal, a second one and a new install run THEN only our own line comes once and goes, and an empty file goes', async () => {
    const seen = [];
    for (const [name, before] of [['foreign', 'own-setup never\nsuperreview-setup never'], ['name', 'superreview-setup\nown-setup never\nsuperreview-setup'], ['bare', null]]) for (const word of ['uninstall', 'purge']) {
      const root = project(`skip-${name}-${word}`), path = join(root, '.claude/setup-skip.txt');
      await install(root);
      if (before) write(path, before);
      await gen(root, V1, word); await gen(root, V1, word);
      const removed = read(path);
      await install(root);
      seen.push([removed, read(path)]);
    }
    const line = `superreview-setup removed ${TODAY}\n`, foreign = [`own-setup never\n${line}`, 'own-setup never\n'], bare = [line, '(ABSENT)'];
    return [seen, [foreign, foreign, foreign, foreign, bare, bare]];
  }],

  ['GIVEN a skip list that cannot be read, or does not name us WHEN a removal or an install runs THEN no byte of it is lost, and an unreadable one stops the removal before it deletes', async () => {
    const seen = [], text = 'own-setup never'; // no newline at the end
    for (const [name, mode] of [['closed', 0o000], ['other', 0o644]]) {
      const root = project(`list-${name}`), path = join(root, '.claude/setup-skip.txt');
      write(path, text);
      chmodSync(path, mode);
      const first = await install(root), removal = mode ? null : await gen(root, V1, 'uninstall');
      if (existsSync(path)) chmodSync(path, 0o644);
      seen.push([first.code, removal?.code, removal?.stderr.split('\n').includes('❌ cannot read .claude/setup-skip.txt: nothing was deleted'), existsSync(join(root, SR, 'SKILL.md')), read(path)]);
    }
    return [seen, [[0, 1, true, true, text], [0, undefined, undefined, true, text]]];
  }],

  // B1-B7 come from the former teams-setup suite: that skill calls `emit-agent` and reads its one status line.
  ...[
    ['b1 a foreign agent with a token', '---\nname: intent-guard\n---\n\nUse {REQUEST_ID}.\n', 'REUSE', '{REQUEST_ID}'],
    ['b2 a foreign file without our frontmatter', '# somebody else\n\nnotes about {TICKET_ID}\n', 'REUSE', '{TICKET_ID}'],
    ['b3 a foreign agent without tokens', '---\nname: intent-guard\n---\n\nOurs.\n', 'REUSE', ''],
    ['b5 an empty file', '', 'CREATED', ''],
    ['b7 no file', null, 'CREATED', ''],
  ].map(([what, body, word, reported], i) => [`GIVEN ${what} WHEN emit-agent runs THEN stdout is one ${word} line`, async () => {
    const root = project(`agent-${i}`);
    if (body !== null) write(join(root, IG), body);
    const r = await gen(root, V1, 'emit-agent --slots', { input: slotText(BLOCKS), env: { PROJECT_NAME: 'shop & co' } });
    const text = read(join(root, IG));
    return [{ code: r.code, stdout: r.stdout, silent: r.stderr === '', reported: r.stderr.includes(reported), kept: text === body,
      blocks: Object.values(BLOCKS).every(value => text.includes(value)), title: text.includes('# intent-guard (shop & co)'), tree: Object.keys(tree(root)) }, {
      code: 0, stdout: `INTENT_GUARD: ${word} ${IG}\n`, silent: reported === '', reported: true, kept: word === 'REUSE',
      blocks: word === 'CREATED', title: word === 'CREATED', tree: [IG, '.claude/agents/team/dev-file.md'],
    }];
  }]),

  ['GIVEN a block is missing WHEN emit-agent runs THEN it names it and writes nothing', async () => {
    const root = project('agent-block'), { DRIFT_EXAMPLES_TABLE, ...rest } = BLOCKS;
    const r = await gen(root, V1, 'emit-agent --slots', { input: slotText(rest) });
    return [[r.code, r.stdout, r.stderr, existsSync(join(root, IG))], [1, '', '❌ missing slots: DRIFT_EXAMPLES_TABLE \n', false]];
  }],

  // bsdtar stops at the end mark: with a pipe `gzip` died on the rest and a healthy baseline was called unreadable.
  ['GIVEN a baseline with long padding, and a cut one WHEN upgrade runs THEN the first is read and the second named', async () => {
    const root = project('baseline'), path = join(root, SR, '.baseline');
    await install(root);
    const packed = readFileSync(path);
    writeFileSync(path, gzipSync(Buffer.concat([gunzipSync(packed), Buffer.alloc(4 << 20)])));
    const padded = await gen(root, V1, 'upgrade');
    writeFileSync(path, packed.subarray(0, 200));
    const cut = await gen(root, V1, 'upgrade');
    return [{ padded: [padded.code, statusLines(padded)], cut: [cut.code, cut.stdout, cut.stderr.trimEnd().split('\n').at(-1)] },
      { padded: [0, [...FILES, IG].map(p => `SAME ${p}`)], cut: [1, '', `❌ cannot read ${f('.baseline')}: restore it from git`] }];
  }],

  ['GIVEN a damaged install WHEN validate runs THEN each defect has its line, and a review without experts only warns', async () => {
    const root = project('damaged');
    await install(root, { ...SLOTS, FILE_GROUP_MAP: MAP.replace('`dev`', 'Explore') });
    const warned = await gen(root, V1, 'validate');
    const skill = join(root, SR, 'SKILL.md');
    change(skill, 'Step one.', 'Step {{GATES}} $1.\nsubagent_type="ghost"');
    change(skill, 'DEGRADED -> Explore', '`phantom`');
    change(join(root, SR, 'scripts/review.sh'), 'gates() {', 'gates( {');
    change(join(root, IG), 'name: intent-guard', 'name: guard');
    rmSync(join(root, SR, 'references/validator.md'));
    const broken = await gen(root, V1, 'validate');
    const errors = broken.lines.filter(l => l.startsWith('❌'));
    return [{ warned: [warned.code, ...warned.lines], code: broken.code, errors: errors.map(l => l.split(': line')[0]) }, {
      warned: [0, '⚠️ DEGRADED: no project agent owns a file group, every review goes to generic agents', '✅ valid'],
      code: 1, errors: [`❌ unfilled slots in ./${f('SKILL.md')}: GATES `, `❌ ./${f('SKILL.md')} line 28: Claude Code replaces $0-$9 in a skill, write \${1} or move it to review.sh`,
        `❌ missing: ./${f('references/validator.md')}`, `❌ ./${f('scripts/review.sh')} is not valid bash: ./${f('scripts/review.sh')}`,
        `❌ ./${IG} has no 'name: intent-guard', the review cannot start it`, '❌ unknown agent: ghost is neither in .claude/agents/ nor built in', '❌ unknown agent: phantom is neither in .claude/agents/ nor built in'],
    }];
  }],

  ['GIVEN an agent that was there before and cites headings WHEN validate runs THEN only the lost ones are named, and upgrade writes the agent of this version after it was deleted', async () => {
    const root = project('cites');
    write(join(root, IG), '---\nname: intent-guard\n---\nThe JSON of `references/agent-prompt.md` SS Finding format, nothing after it. Read `references/agent-prompt.md` § Brief, `scope.md` section 2 and `scope.md` section 9 first.\n');
    await install(root);
    change(join(root, SR, 'references/scope.md'), 'Rule one.', '## 2. Owners\n\nRule one.');
    const kept = await gen(root, V1, 'validate');
    rmSync(join(root, IG));
    const up = await gen(root, V1, 'upgrade --apply'), after = await gen(root, V1, 'validate');
    const lost = (heading, file) => `⚠️ ./${IG} cites "${heading}" in ${file}, which has no such heading: correct that line, or delete the agent and run upgrade`;
    return [{ kept: [kept.code, ...kept.lines], up: statusLines(up).at(-1), after: after.lines }, {
      kept: [0, lost('Finding format', 'agent-prompt.md'), lost('9 first', 'scope.md'), '✅ valid'], up: `NEW ${IG}`, after: ['✅ valid'],
    }];
  }],

  ['GIVEN a review at the top of a repository WHEN status runs in folders below THEN it names the nearest review, live or disabled, also where Git refuses, but not from a repository of its own and not without git', async () => {
    const root = project('above'), sub = join(root, 'mod/deep'), own = join(root, 'other');
    await install(root);
    for (const dir of [sub, own]) mkdirSync(dir, { recursive: true });
    const plain = await gen(sub, V1, 'status');
    mkdirSync(join(root, '.git')); // no repository yet: every git call fails here
    const refused = await gen(sub, V1, 'status');
    for (const dir of [root, own]) await run(dir, 'git', ['init', '-q']);
    const all = [plain, await gen(sub, V1, 'status'), await gen(sub, V1, 'scan'), await gen(own, V1, 'status'), await gen(root, V1, 'status'), refused];
    await gen(root, V1, 'disable');
    all.push(await gen(sub, V1, 'status'));
    write(join(root, 'mod', SR, 'SKILL.md'), '# own\n');
    all.push(await gen(sub, V1, 'status'));
    const none = 'superreview: not installed', top = [none, `ABOVE=${root}`];
    return [all.map(r => [r.lines[0], ...r.lines.filter(l => l.startsWith('ABOVE='))]), [[none], top, top, [none], ['superreview: enabled'], top, top, [none, `ABOVE=${root}/mod`]]];
  }],

  ['GIVEN the shipped templates WHEN install gets exactly the slots of slots.md THEN the review is valid, upgrade finds nothing to do, and an arbiter must exist but owns no group', async () => {
    const root = project('shipped');
    const own = { ...SLOTS, ARBITER_AGENT: 'dev', SCOPE_AGENT: 'Explore', TRACKER_LABEL: 'GitHub issues', PATHSPEC: "'*.py' '*Dockerfile*'", BOARD_DIRS: 'none', TASK_ID_RE: 'T-[0-9]+' };
    const listed = [...read(join(SKILL_SRC, 'references/slots.md')).matchAll(/^- `([A-Z_]+)`: /gm)].map(m => m[1]);
    const shipped = join(SKILL_SRC, 'scripts/generate.sh');
    const slots = edit => slotText(Object.fromEntries(listed.map(name => [name, { ...own, ...edit }[name] ?? 'none'])));
    const ghost = await gen(root, shipped, 'install', { input: slots({ ARBITER_AGENT: 'ghost' }) });
    const alone = await gen(project('arbiter'), shipped, 'install', { input: slots({ FILE_GROUP_MAP: MAP.replace('`dev`', 'Explore') }) });
    const first = await gen(root, shipped, 'install', { input: slots() });
    const valid = await gen(root, shipped, 'validate');
    const up = await gen(root, shipped, 'upgrade');
    return [{ ghost: [ghost.code, ghost.lines], alone: [alone.code, alone.lines[0]], first: [first.code, first.stderr], valid: valid.lines, up: statusLines(up), stamps: new Set([...FILES, IG].map(p => typeof stamp(join(root, p)))) },
      { ghost: [1, ['❌ unknown agent: ghost is neither in .claude/agents/ nor built in']], alone: [0, '⚠️ DEGRADED: no project agent owns a file group, every review goes to generic agents'],
        first: [0, ''], valid: ['✅ valid'], up: [...FILES, IG].map(p => `SAME ${p}`), stamps: new Set(['string']) }];
  }],

  ['GIVEN a project with nested agents, rules and packages WHEN scan runs THEN roster, gate candidates and rule table are ready to use', async () => {
    const root = project('scan');
    await run(root, 'git', ['init', '-q']);
    write(join(root, '.claude/rules/avoid.md'), '---\npaths: x\n---\n# Avoid | never\n');
    write(join(root, 'модуль/package.json'), '{ "scripts": { "test": "x", "lint": "y" } }\n');
    write(join(root, 'модуль/tests/a.test.js'), '');
    write(join(root, '.github/workflows/ci.yml'), 'on: push\n');
    const r = await gen(root, V1, 'scan');
    const part = title => r.stdout.split(`\n--- ${title}`)[1]?.split('\n\n---')[0].split('\n').slice(1).filter(Boolean);
    return [{ code: r.code, agents: part('Project agents'), folders: part('Folders with files'), ci: part('CI files'), gates: part('GATES candidates'), rules: part('RULE_POINTER_TABLE draft') }, {
      code: 0, agents: ['.claude/agents/team/dev-file.md :: dev :: owns src/api'], folders: ['1 .github/workflows', '1 модуль', '1 модуль/tests'], ci: ['.github/workflows/ci.yml'],
      gates: ['gate test модуль - npm run test', 'gate lint модуль - npm run lint'],
      rules: ['| File | What it decides |', '|---|---|', '| `.claude/rules/avoid.md` | Avoid / never |'],
    }];
  }],

  ['GIVEN npm packages with and without dependencies WHEN scan runs THEN each gate needs the node_modules that npm makes for it, or nothing', async () => {
    const root = project('npm'), pkg = (dir, script, more = {}) => write(join(root, dir, 'package.json'), JSON.stringify({ scripts: { [script]: 'x' }, ...more }, null, 2));
    pkg('mono', 'test', { workspaces: ['pkg/*'] });
    pkg('mono/pkg/own', 'build', { devDependencies: { typescript: '7.0.1' } });
    pkg('app', 'build', { devDependencies: { typescript: '7.0.1' } });
    pkg('app/sub', 'lint', { dependencies: {} });
    pkg('app/web', 'test', { dependencies: { react: '19.2.0' } });
    pkg('tool', 'test', { dependencies: {}, peerDependenciesMeta: { react: { optional: true } } });
    const r = await gen(root, V1, 'scan');
    return [[r.stderr, ...r.lines.filter(l => l.startsWith('gate '))], ['', 'gate build app node_modules npm run build', 'gate lint app/sub ../node_modules npm run lint', 'gate test app/web node_modules npm run test',
      'gate test mono node_modules npm run test', 'gate build mono/pkg/own ../../node_modules npm run build', 'gate test tool - npm run test']];
  }],
];

let failed = 0;
for (const [name, outcome] of await Promise.all(cases.map(async ([name, body]) => [name, await body().catch(e => [String(e.stack), 'no exception'])]))) {
  const ok = isDeepStrictEqual(...outcome);
  if (!ok) failed++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n       expected ${JSON.stringify(outcome[1], null, 1)}\n       actual   ${JSON.stringify(outcome[0], null, 1)}`}`);
}
rmSync(BASE, { recursive: true, force: true });
console.log(`\n${failed ? 'FAIL' : 'PASS'}  passed=${cases.length - failed} failed=${failed}`);
process.exit(failed ? 1 : 0);
