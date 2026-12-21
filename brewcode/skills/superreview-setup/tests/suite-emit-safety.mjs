#!/usr/bin/env node
// generate.sh on scratch projects: install, slot, upgrade, accept, emit-agent, validate. Small fixture templates in two releases.
// Cases run in parallel, each in its own folder; GENERATE_SH=<path> tests another copy of the script.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const SKILL_SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const GENERATOR = readFileSync(process.env.GENERATE_SH || join(SKILL_SRC, 'scripts/generate.sh'), 'utf8');
const BASE = realpathSync(mkdtempSync(join(tmpdir(), 'superreview-emit-')));
const SR = '.claude/skills/superreview';
const IG = '.claude/agents/intent-guard.md';
const TODAY = new Date().toLocaleDateString('sv');

const write = (path, body) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, body); };
const read = path => (existsSync(path) ? readFileSync(path, 'utf8') : '(ABSENT)');
const run = (cwd, cmd, args, { input = '', env = {} } = {}) => new Promise(done => {
  const child = execFile(cmd, args, { cwd, env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...env } }, (error, stdout, stderr) =>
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
# Review of {{PROJECT_NAME}}\n\nMode {MODE}, cost \${HOME}.\n\n## Groups\n\n{{FILE_GROUP_MAP}}\n\n## Extras\n\nOptional advice.\n\n## Steps\n\nStep one.\n\n## End\n\nAgent(subagent_type="intent-guard")\n`,
  'agent-prompt.md': `---\n${FM}\n# Brief\n\nBrief one.\n`,
  'report-template.md': `---\n${FM}\n# Report\n\nLayout.\n`,
  'scope.md.template': `---\n${FM}\n# Scope\n\nWhy: {{TEAM_NOTE}}.\n\nRule one.\n`,
  'validator.md': `---\n${FM}\n# Validator\n\nCheck one.\n`,
  'review.sh.template': '#!/bin/bash\n# brewcode-meta: version={{PLUGIN_VERSION}} content_version={{CONTENT_VERSION}} generated_by={{GENERATED_BY}} last_updated={{LAST_UPDATED}}\ngates() {\n  :\n  {{GATES}}\n}\n',
  'intent-guard.md.template': `---\nname: intent-guard\n${FM}\n<!-- TEMPLATE HEADER for authors\n     only -->\n\n# intent-guard ({{PROJECT_NAME}})\n\n{{EVIDENCE_COMMANDS_BASH}}\n\n{{PROJECT_INVARIANTS_TABLE}}\n\n{{DRIFT_EXAMPLES_TABLE}}\n
<!-- generated_by: brewcode:superreview-setup - version {{PLUGIN_VERSION}} - content_version {{CONTENT_VERSION}} - last_updated {{LAST_UPDATED}} -->\n`,
};
const NEXT = { // what release 2.0.0 changes
  'SKILL.md.template': t => t.replace('Step one.', 'Step one, better.'),
  'agent-prompt.md': t => t.replace('Brief one.', 'Brief two.'),
  'scope.md.template': t => t.replace('Rule one.', 'Rule two.'),
  'validator.md': t => t.replace('Check one.', 'Check {{NEW_FACT}}.'),
};
function plugin(name, version, edit = {}, script = GENERATOR) {
  const skill = join(BASE, name, 'skills/superreview-setup');
  write(join(BASE, name, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'brewcode', version }, null, 2));
  write(join(skill, 'SKILL.md'), `<!-- brewcode-meta: version=${version} content_version=${version} generated_by=brewcode:superreview-setup -->\n`);
  write(join(skill, 'scripts/generate.sh'), script);
  for (const [file, text] of Object.entries(TEMPLATES)) write(join(skill, 'references', file), edit[file]?.(text) ?? text);
  return join(skill, 'scripts/generate.sh');
}
const V1 = plugin('v1', '1.0.0');
const V2 = plugin('v2', '2.0.0', NEXT, GENERATOR.replace('report-template.md|references/report-template.md\n', ''));
const gen = (root, script, args, options) => run(root, 'bash', [script, ...args.split(' ')], options);

const MAP = '| Group | Paths | Agent |\n|---|---|---|\n| api | `src/a\\|b/**` | `dev` |\n| docs | `docs/**` | DEGRADED -> Explore |';
const SLOTS = {
  PROJECT_NAME: 'shop & co \\1', TEAM_NOTE: 'costs $1 & more', FILE_GROUP_MAP: MAP, GATES: 'gate test . package.json npm test\ngate lint . package.json npm run lint',
  PROJECT_INVARIANTS_TABLE: '| scale | small |', DRIFT_EXAMPLES_TABLE: '| deps | a second client |', EVIDENCE_COMMANDS_BASH: '```bash\ngit status --porcelain\n```',
};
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
      scope: 'Why: costs $1 & more.',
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
    await run(root, 'bash', ['-c', `git init -q && git add ${SR}/SKILL.md && echo '*' > .git/info/exclude`]);
    const ignored = await gen(root, V1, 'validate');
    await run(root, 'bash', ['-c', `: > .git/info/exclude && git add -A && git -c user.name=t -c user.email=t@t commit -qm i && git clone -q . "${clone}"`]);
    const same = await gen(clone, V1, 'upgrade --apply');
    const dirty = await run(clone, 'git', ['status', '--porcelain']);
    const up = await gen(clone, V2, 'upgrade --apply');
    const after = tree(clone);
    const again = await gen(clone, V2, 'upgrade --apply');
    return [{ ignored: ignored.lines, same: same.lines, dirty: dirty.stdout, up: statusLines(up), again: again.lines, stable: isDeepStrictEqual(tree(clone), after) }, {
      ignored: [`⚠️ git ignores ${f('.baseline')}: 'git add -f' it and slots.txt, else 'upgrade' cannot merge in a clone`, '✅ valid'],
      same: [...FILES, IG].map(p => `SAME ${p}`), dirty: '',
      up: [`UPDATE ${f('SKILL.md')} +1 -1`, `UPDATE ${f('references/agent-prompt.md')} +1 -1`, `UPDATE ${f('references/scope.md')} +1 -1`,
        `NEEDS-SLOT NEW_FACT for ${f('references/validator.md')}`, `SAME ${f('scripts/review.sh')}`, `SAME ${IG}`, `ORPHAN ${f('references/report-template.md')}`],
      again: [`SAME ${f('SKILL.md')}`, `SAME ${f('references/agent-prompt.md')}`, `SAME ${f('references/scope.md')}`, `NEEDS-SLOT NEW_FACT for ${f('references/validator.md')}`,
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
    const lines = [`MERGE ${f('SKILL.md')} +1 -1`, `UPDATE ${f('references/agent-prompt.md')} +1 -1`, `CONFLICT ${f('references/scope.md')} 1 hunks`,
      `NEEDS-SLOT NEW_FACT for ${f('references/validator.md')}`, `NEW ${f('scripts/review.sh')}`, `SAME ${IG}`, `ORPHAN ${f('references/report-template.md')}`];
    return [{
      dry: statusLines(dry), untouched, up: statusLines(up), versions, merged, clash: clash.includes('Our rule.\n') && !clash.includes('<<<'),
      hunk: up.stdout.includes('<<<<<<< yours\nOur rule.\n||||||| old template\nRule one.\n=======\nRule two.\n>>>>>>> new template'), marked: text.includes('<<<<<<< yours'),
      refused: [refused.code, refused.stderr.trim()], accepted: accepted.lines, orphan: orphan.lines, stored: stored.lines, last: statusLines(last),
      scope: [stamp(scope), read(scope).includes('Our rule two.')], validator: [stamp(join(root, SR, 'references/validator.md')), read(join(root, SR, 'references/validator.md')).includes('Check two.')],
    }, {
      dry: lines, untouched: true, up: lines, versions: ['2.0.0 2.0.0', '1.0.0 1.0.0', '1.0.0 1.0.0', '2.0.0 2.0.0'],
      merged: edited.replace('Step one.', 'Step one, better.').replaceAll('"1.0.0"', '"2.0.0"'), clash: true, hunk: true, marked: true,
      refused: [1, `❌ conflict markers left in the text, ${f('references/scope.md')} is unchanged`], accepted: [`ACCEPTED ${f('references/scope.md')}`], orphan: [`ACCEPTED ${f('references/report-template.md')}`],
      stored: [`STORED NEW_FACT in ${f('slots.txt')}`],
      last: [`SAME ${f('SKILL.md')}`, `SAME ${f('references/agent-prompt.md')}`, `SAME ${f('references/scope.md')}`, `UPDATE ${f('references/validator.md')} +1 -1`, `SAME ${f('scripts/review.sh')}`, `SAME ${IG}`],
      scope: ['2.0.0 2.0.0', true], validator: ['2.0.0 2.0.0', true],
    }];
  }],

  ['GIVEN edited files WHEN a slot changes THEN only the files that use it change, an edit in its place is a conflict, versions stay', async () => {
    const root = project('slot');
    await install(root);
    const skill = join(root, SR, 'SKILL.md');
    change(skill, 'Step one.', 'Our step.');
    const before = tree(root);
    const merged = await gen(root, V2, 'slot FILE_GROUP_MAP', { input: MAP.replace('api', 'core') });
    const after = tree(root);
    change(skill, '| core |', '| ours |');
    const clash = await gen(root, V2, 'slot FILE_GROUP_MAP', { input: MAP.replace('api', 'third') });
    const unknown = await gen(root, V2, 'slot NO_SUCH', { input: 'x' });
    const empty = await gen(root, V2, 'slot TEAM_NOTE');
    return [{
      merged: statusLines(merged), changed: Object.keys(after).filter(p => after[p] !== before[p]), clash: statusLines(clash),
      text: ['Our step.', '| ours |', 'version: "1.0.0"'].map(t => read(skill).includes(t)), stored: read(join(root, SR, 'slots.txt')).includes('| third |'),
      unknown: [unknown.code, unknown.stderr.split(';')[0]], empty: [empty.code, empty.stderr.trim()],
    }, {
      merged: [`MERGE ${f('SKILL.md')} +1 -1`, `STORED FILE_GROUP_MAP in ${f('slots.txt')}`], changed: [f('SKILL.md'), f('slots.txt')],
      clash: [`CONFLICT ${f('SKILL.md')} 1 hunks`, `STORED FILE_GROUP_MAP in ${f('slots.txt')}`], text: [true, true, true], stored: true,
      unknown: [1, '❌ unknown slot NO_SUCH'], empty: [1, '❌ empty slot: TEAM_NOTE (write none)'],
    }];
  }],

  ['GIVEN an install of an old release without baseline WHEN upgrade runs THEN nothing is written, and an accepted file merges from then on', async () => {
    const root = project('old');
    await install(root);
    rmSync(join(root, SR, '.baseline')); rmSync(join(root, SR, 'slots.txt'));
    const skill = join(root, SR, 'SKILL.md');
    change(skill, 'content_version: "1.0.0"\n', '');
    const before = tree(root);
    const up = await gen(root, V1, 'upgrade --apply');
    const untouched = isDeepStrictEqual(tree(root), before);
    const accepted = await gen(root, V1, `accept ${f('SKILL.md')}`);
    const stamped = stamp(skill);
    const later = await gen(root, V2, 'upgrade --apply');
    return [{ code: up.code, up: statusLines(up), untouched, accepted: accepted.lines, stamped, later: statusLines(later).slice(0, 2), name: read(skill).includes(`Review of ${SLOTS.PROJECT_NAME}`) }, {
      code: 0, up: FILES.map(p => `NO-BASELINE ${p}`), untouched: true, accepted: [`ACCEPTED ${f('SKILL.md')}`], stamped: '1.0.0 1.0.0',
      later: [`MERGE ${f('SKILL.md')} +1 -1`, `NO-BASELINE ${f('references/agent-prompt.md')}`], name: true,
    }];
  }],

  ['GIVEN an install with reports WHEN uninstall and purge run THEN the agent stays both times and only purge deletes reports', async () => {
    const root = project('remove');
    const report = '.claude/reports/20260101-000000_superreview/REPORT.md';
    await install(root);
    write(join(root, report), 'r\n');
    const un = await gen(root, V1, 'uninstall');
    const afterUninstall = Object.keys(tree(root));
    const back = await install(root);
    const purge = await gen(root, V1, 'purge');
    const agents = [IG, '.claude/agents/team/dev-file.md'];
    return [{ codes: [un.code, back.code, purge.code], afterUninstall, reuse: back.lines.includes(`INTENT_GUARD: REUSE ${IG}`), afterPurge: Object.keys(tree(root)) },
      { codes: [0, 0, 0], afterUninstall: [...agents, report], reuse: true, afterPurge: agents }];
  }],

  // B1-B7 come from the former teams-setup suite: that skill calls `emit-agent` and reads its one status line.
  ...[
    ['b1 a foreign agent with a token', '---\nname: intent-guard\n---\n\nUse {REQUEST_ID}.\n', '', 'REUSE', '{REQUEST_ID}'],
    ['b2 a foreign file without our frontmatter', '# somebody else\n\nnotes about {TICKET_ID}\n', '', 'REUSE', '{TICKET_ID}'],
    ['b3 a foreign agent without tokens', '---\nname: intent-guard\n---\n\nOurs.\n', '', 'REUSE', ''],
    ['b5 an empty file', '', '', 'CREATED', ''],
    ['b7 no file', null, '', 'CREATED', ''],
    ['no file and the three blocks on stdin', null, ' --slots', 'CREATED', ''],
  ].map(([what, body, option, word, reported], i) => [`GIVEN ${what} WHEN emit-agent${option} runs THEN stdout is one ${word} line`, async () => {
    const root = project(`agent-${i}`);
    if (body !== null) write(join(root, IG), body);
    const blocks = Object.fromEntries(Object.entries(SLOTS).filter(([k]) => k in { PROJECT_INVARIANTS_TABLE: 1, DRIFT_EXAMPLES_TABLE: 1, EVIDENCE_COMMANDS_BASH: 1 }));
    const r = await gen(root, V1, `emit-agent${option}`, { input: slotText(blocks), env: { PROJECT_NAME: 'shop & co' } });
    const text = read(join(root, IG));
    return [{ code: r.code, stdout: r.stdout, silent: r.stderr === '', reported: r.stderr.includes(reported), kept: text === body,
      seeds: text.split('SEEDED-DEFAULT:').length - 1, title: text.includes('# intent-guard (shop & co)'), tree: Object.keys(tree(root)) }, {
      code: 0, stdout: `INTENT_GUARD: ${word} ${IG}\n`, silent: reported === '', reported: true, kept: word === 'REUSE',
      seeds: word === 'CREATED' && !option ? 3 : 0, title: word === 'CREATED', tree: [IG, '.claude/agents/team/dev-file.md'],
    }];
  }]),

  ['GIVEN a damaged install WHEN validate runs THEN each defect has its line, and generic parts only warn', async () => {
    const root = project('damaged');
    const { PROJECT_INVARIANTS_TABLE, ...rest } = SLOTS;
    await install(root, { ...rest, FILE_GROUP_MAP: MAP.replace('`dev`', 'Explore') });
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
      warned: [0, `⚠️ UNTAILORED: generic blocks left in ./${IG} (project-invariants ): fill them with 'slot'`,
        '⚠️ DEGRADED: no project agent owns a file group, every review goes to generic agents', '✅ valid'],
      code: 1, errors: [`❌ unfilled slots in ./${f('SKILL.md')}: GATES `, `❌ ./${f('SKILL.md')} line 28: Claude Code replaces $0-$9 in a skill, write \${1} or move it to review.sh`,
        `❌ missing: ./${f('references/validator.md')}`, `❌ ./${f('scripts/review.sh')} is not valid bash: ./${f('scripts/review.sh')}`,
        `❌ ./${IG} has no 'name: intent-guard', the review cannot start it`, '❌ unknown agent: ghost is neither in .claude/agents/ nor built in', '❌ unknown agent: phantom is neither in .claude/agents/ nor built in'],
    }];
  }],

  ['GIVEN the shipped templates WHEN install gets exactly the slots of slots.md THEN the review is valid and upgrade finds nothing to do', async () => {
    const root = project('shipped');
    const own = { ...SLOTS, ARBITER_AGENT: 'dev', SCOPE_AGENT: 'Explore', TRACKER_LABEL: 'GitHub issues', PATHSPEC: "'*.py' '*Dockerfile*'", BOARD_DIRS: 'none', TASK_ID_RE: 'T-[0-9]+' };
    const listed = [...read(join(SKILL_SRC, 'references/slots.md')).matchAll(/^- `([A-Z_]+)`: /gm)].map(m => m[1]);
    const shipped = join(SKILL_SRC, 'scripts/generate.sh');
    const first = await gen(root, shipped, 'install', { input: slotText(Object.fromEntries(listed.map(name => [name, own[name] ?? 'none']))) });
    const valid = await gen(root, shipped, 'validate');
    const up = await gen(root, shipped, 'upgrade');
    return [{ first: [first.code, first.stderr], valid: valid.lines, up: statusLines(up), stamps: new Set([...FILES, IG].map(p => typeof stamp(join(root, p)))) },
      { first: [0, ''], valid: ['✅ valid'], up: [...FILES, IG].map(p => `SAME ${p}`), stamps: new Set(['string']) }];
  }],

  ['GIVEN a project with nested agents, rules and packages WHEN scan runs THEN roster, gate candidates and rule table are ready to use', async () => {
    const root = project('scan');
    write(join(root, '.claude/rules/avoid.md'), '---\npaths: x\n---\n# Avoid | never\n');
    write(join(root, 'web/package.json'), '{ "scripts": { "test": "x", "lint": "y" } }\n');
    write(join(root, 'web/tests/a.test.js'), '');
    write(join(root, '.github/workflows/ci.yml'), 'on: push\n');
    const r = await gen(root, V1, 'scan');
    const part = title => r.stdout.split(`\n--- ${title}`)[1]?.split('\n\n---')[0].split('\n').slice(1).filter(Boolean);
    return [{ code: r.code, agents: part('Project agents'), folders: part('Folders with files'), ci: part('CI files'), gates: part('GATES candidates'), rules: part('RULE_POINTER_TABLE draft') }, {
      code: 0, agents: ['.claude/agents/team/dev-file.md :: dev :: owns src/api'], folders: ['1 .github/workflows', '1 web', '1 web/tests'], ci: ['.github/workflows/ci.yml'],
      gates: ['gate test web node_modules npm run test', 'gate lint web node_modules npm run lint'],
      rules: ['| File | What it decides |', '|---|---|', '| `.claude/rules/avoid.md` | Avoid / never |'],
    }];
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
