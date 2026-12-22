// Creators and references by effect: pointers resolve, the contract passes its validator, examples work, versions match CI.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, test } from 'node:test';

const PLUGIN = resolve(import.meta.dirname, '../..');
const WORK = mkdtempSync(join(tmpdir(), 'creator-contract-'));
after(() => rmSync(WORK, { recursive: true, force: true }));

const read = (path) => readFileSync(join(PLUGIN, path), 'utf8');
const pages = (folder) => readdirSync(join(PLUGIN, folder)).filter((f) => f.endsWith('.md')).sort();
const write = (path, text) => {
  mkdirSync(dirname(join(WORK, path)), { recursive: true });
  writeFileSync(join(WORK, path), text);
};
const run = (command, args, options) => new Promise((done) => {
  execFile(command, args, options, (error, out, err) => done({ rc: error ? error.code : 0, out, err })).stdin.end();
});
// First block that opens with `open` (fence and language).
function block(path, open) {
  const close = open.match(/^\W+/)[0];
  const found = read(path).match(new RegExp(`^${open}\\n([\\s\\S]*?\\n)${close}$`, 'm'));
  assert.notEqual(found, null, `${path} must print a ${open} block`);
  return found[1];
}

const CREATORS = ['agent-creator', 'bash-expert', 'hook-creator', 'mod-creator', 'skill-creator'];
const DEAD_TOOLS = ['Agent', 'AskUserQuestion', 'Glob', 'Grep'];
const CONTRACT = 'references/prompt-contract.md';

describe('creators', { concurrency: true }, () => {
  test('GIVEN every agent file WHEN read THEN its frontmatter works and its path tokens lead to files', () => {
    const actual = pages('agents').map((file) => {
      const [, front, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(read(`agents/${file}`));
      const field = (key) => new RegExp(`^${key}: *(.+)$`, 'm').exec(front)?.[1];
      const tools = field('tools')?.match(/\w+/g) ?? [];
      return {
        file, name: field('name'), model: field('model'), bash: tools.includes('Bash'),
        deadTools: tools.filter((tool) => DEAD_TOOLS.includes(tool)),
        missing: [...body.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}(\/[\w./-]*[\w/-])/g)].map((m) => m[1]).filter((p) => !existsSync(join(PLUGIN, p))),
        // Pasted over at load: a token meant as a name reaches the agent as a folder.
        filledIn: body.match(/\$\{(CLAUDE_PLUGIN_ROOT|CLAUDE_PLUGIN_DATA|CLAUDE_PROJECT_DIR|user_config\.\w+)\}(?!\/)/g) ?? [],
      };
    });
    assert.deepEqual(actual, CREATORS.map((name) => ({
      file: `${name}.md`, name, model: 'inherit', bash: true, deadTools: [], missing: [], filledIn: [],
    })), 'to name a token leave out dollar and braces');
  });

  test('GIVEN the reference names in creators and references WHEN looked up THEN each file exists', () => {
    const known = pages('references');
    const missing = ['agents', 'references'].flatMap((folder) => pages(folder).flatMap((file) =>
      [...read(`${folder}/${file}`).matchAll(/`([a-z]+(?:-[a-z]+)+\.md)\b/g)].filter((m) => !known.includes(m[1])).map((m) => `${file}: ${m[1]}`)));
    assert.deepEqual(missing, [], 'a bare `x-y.md` is a file of references/; an example is `<name>.md`');
  });

  test('GIVEN the owner ruling in frontmatter-fields.md WHEN compared with every shipped skill THEN only the listed ones are open to Claude', () => {
    const ruling = /^.*Model-invocable by owner ruling, `disable-model-invocation: false`:(.*)$/m.exec(read('references/frontmatter-fields.md'))?.[1] ?? '';
    const listed = [...ruling.matchAll(/`(\w+:[\w-]+)`/g)].map((m) => m[1]);
    const flags = Object.fromEntries(['brewcode', 'brewdoc', 'brewtools'].flatMap((plugin) => readdirSync(join(PLUGIN, '..', plugin, 'skills'))
      .filter((skill) => existsSync(join(PLUGIN, '..', plugin, 'skills', skill, 'SKILL.md')))
      .map((skill) => [`${plugin}:${skill}`, /^---\n(?:(?!---$).*\n)*?disable-model-invocation: (.+)$/m.exec(read(`../${plugin}/skills/${skill}/SKILL.md`))?.[1]])));
    const wanted = { ...Object.fromEntries(Object.keys(flags).map((id) => [id, 'true'])), ...Object.fromEntries(listed.map((id) => [id, 'false'])) };
    assert.deepEqual(flags, wanted, 'change the list and the flag together, only by owner ruling');
  });

  test('GIVEN the first table of the contract WHEN a skill follows each row THEN validate-skill.sh has nothing to say', async () => {
    const section = block(CONTRACT, '~~~md');
    const modes = read(CONTRACT).split('\n\n').find((part) => /^\|.*Mutates\?/.test(part)) ?? '';
    // Rows 1-3, the first two write; cells: argument-hint, section, mode table.
    const rows = read(CONTRACT).split('\n').filter((l) => /^\|.*\| (yes|no)\b[^|]*\|$/.test(l)).slice(0, 3).map((l) => l.split(/(?<!\\)\|/).slice(2, 5));
    const quoted = (cell) => /"(.*)"/.exec(cell)?.[1].replaceAll('\\|', '|');
    const actual = await Promise.all(rows.map(async ([hint, ...cells], i) => {
      const [hasSection, hasModes] = cells.map((cell) => / yes\b/.test(cell));
      write(`kind-${i}/SKILL.md`, ['---', `name: kind-${i}`, 'description: "Probe skill."', 'user-invocable: true', 'disable-model-invocation: true',
        ...(/^ no\b/.test(hint) ? [] : [`argument-hint: "${quoted(hint)}"`]), `allowed-tools: [Read${i < 2 ? ', Write' : ''}]`, '---',
        !hasSection ? 'Text.' : hasModes ? section.replace('<default>', '`status`') : section.replace(/^.*<default>.*\n/m, '').replace(/<mode> \(.*?\): /, ''),
        hasModes ? modes : '', `\`\`\`bash\n${block(CONTRACT, '```bash')}\`\`\``].join('\n'));
      const { rc, out, err } = await run('sh', [join(PLUGIN, 'scripts/validate-skill.sh'), join(WORK, `kind-${i}`)]);
      return [rc, ...`${out}${err}`.split('\n').filter((line) => line !== '' && !/^(✅|=== Result)/.test(line))];
    }));
    assert.deepEqual(actual, [[0], [0], [0]], 'contract and validator agree');
  });

  test('GIVEN a hostile prompt WHEN pasted into both heredoc forms of the contract THEN both shells hand it on unchanged', async () => {
    const prompt = '  "it\'s" `touch pwned` $(touch pwned) $HOME ${x:-y} * ; touch pwned\nвторая строка %s \\';
    write('stdin/scripts/x.sh', 'cat\n');
    const [first, ...rest] = block(CONTRACT, '```bash').split('\n');
    const variable = /`(IFS= read .+? \|\| true)`/.exec(read(CONTRACT))?.[1];
    const forms = [[first, ...rest], [variable, ...rest, 'printf %s "$ARGS"']].map((lines) => lines.join('\n').replaceAll('$ARGUMENTS', () => prompt));
    const actual = await Promise.all(forms.flatMap((script) => [['/bin/bash'], ['zsh', '-f']].map(async ([shell, ...flags]) => {
      const cwd = mkdtempSync(join(WORK, 'fence-'));
      return { ...await run(shell, [...flags, '-c', script], { cwd, env: { ...process.env, CLAUDE_SKILL_DIR: join(WORK, 'stdin') } }), files: readdirSync(cwd) };
    })));
    const same = { rc: 0, out: `${prompt}\n`, err: '', files: [] };
    assert.deepEqual(actual, [same, same, same, same], 'text equal, nothing ran');
  });

  test('GIVEN the agent example as printed WHEN it ships in a plugin THEN it validates, and a broken line does not', async () => {
    const example = block('references/agent-frontmatter-fields.md', '```markdown');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: join(WORK, 'config'), CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
    const plugins = { printed: example, broken: example.replace('---\n', '---\nbroken: "\n') };
    const results = await Promise.all(Object.entries(plugins).map(([name, text]) => {
      write(`${name}/.claude-plugin/plugin.json`, JSON.stringify({ name, version: '1.0.0', description: 'Probe.', author: { name: 'probe' } }));
      write(`${name}/agents/example.md`, text);
      return run('claude', ['plugin', 'validate', '--strict', join(WORK, name)], { env });
    }));
    assert.deepEqual(results.map(({ rc }) => rc), [0, 1], results.map(({ out, err }) => out + err).join('\n'));
  });

  test('GIVEN the build CI installs WHEN compared with the references THEN each names it, none over 12 KB', () => {
    const pin = /^ *CLAUDE_CODE_VERSION: "?([\d.]+)"?$/m.exec(read('../.github/workflows/validate.yml'))?.[1];
    const own = pages('references').filter((file) => !/^(hooks|mods)-/.test(file)); // these have own suites
    const checked = {
      ...Object.fromEntries(own.map((file) => [file, /^> verified_on: ([\d.]+)$/m.exec(read(`references/${file}`))?.[1]])),
      'hooks-events.md': /checked on ([\d.]+\d)/.exec(read('references/hooks-events.md'))?.[1],
    };
    assert.deepEqual({ checked, over12000: own.filter((file) => Buffer.byteLength(read(`references/${file}`)) > 12000) },
      { checked: Object.fromEntries(Object.keys(checked).map((file) => [file, pin])), over12000: [] }, 'refresh both together');
  });
});
