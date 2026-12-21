import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { SKILLS, validateSetup } from '../scripts/validate-setup.mjs';

// The fixture's own .gitignore decides, not the ignore file of whoever runs the test.
Object.assign(process.env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' });

const CONFIG = '[agents]\nenabled = true\n[features]\nplugins = false\nremote_plugin = false\n';
const HIDDEN = '.claude/settings.local.json\n.claude/auth.json\n.claude/history.jsonl\n.claude/sessions/\n.env\n';
const INDEX = '| Rule | Load when | Purpose |\n|---|---|---|\n| [a.md](.claude/rules/a.md) | any | x |\n| [lessons.md](.claude/rules/lessons.md) | any | x |\n';
const skill = name => `---\nname: ${name}\ndescription: Does one thing.\n---\n[a](../../../.claude/rules/a.md#part)\n`;
const alias = (f, name, target) => { rmSync(join(f.root, '.agents/skills', name), { force: true }); symlinkSync(target, join(f.root, '.agents/skills', name)); };

const CASES = [
  ['a complete setup', () => {}, []],
  ['a model pinned for the workspace', f => f.put('.codex/config.toml', `model = "x"\n${CONFIG}`), ['.codex/config.toml: model belongs to the user\'s profile']],
  ['CLAUDE.md as a fallback', f => f.put('.codex/config.toml', `project_doc_fallback_filenames = ["CLAUDE.md"]\n${CONFIG}`), ['.codex/config.toml: project_doc_fallback_filenames belongs to the user\'s profile']],
  ['a default subagent model', f => f.put('.codex/config.toml', CONFIG.replace('[features]', 'default_subagent_model = "x"\n[features]')), ['.codex/config.toml: agents.default_subagent_model belongs to the user\'s profile']],
  ['agents off and plugins on', f => f.put('.codex/config.toml', CONFIG.replace('true', 'false').replace('plugins = false', 'plugins = true')), ['.codex/config.toml: agents.enabled must be true', '.codex/config.toml: features.plugins must be false']],
  ['broken TOML', f => f.put('.codex/config.toml', 'model = ['), ['.codex/config.toml: unreadable or invalid TOML']],
  ['a rule without an index row', f => f.put('.claude/rules/b.md', 'x\n'), ['AGENTS.md: rule index [.claude/rules/a.md, .claude/rules/lessons.md] differs from the files [.claude/rules/a.md, .claude/rules/b.md, .claude/rules/lessons.md]']],
  ['a skill nobody expects', f => f.put('.codex/skills/extra/SKILL.md', skill('extra')), ['.codex/skills: want docs, memory-sync, superreview, found docs, extra, memory-sync, superreview']],
  ['a skill with another name', f => f.put('.codex/skills/docs/SKILL.md', skill('doc')), ['.codex/skills/docs/SKILL.md: missing, or no matching name and description']],
  ['a discovery link to an absolute path', f => alias(f, 'docs', join(f.root, '.codex/skills/docs')), ['.agents/skills/docs: must link to ../../.codex/skills/docs']],
  ['dead links and paths outside fences', f => f.put('.claude/rules/a.md', '[gone](gone.md) `bash web/gone.sh --x` `web/<slot>.sh` `brewtools/page.mdx`\n```\n[ok](nowhere.md) `web/no.sh`\n```\n'), ['.claude/rules/a.md: dead link gone.md', '.claude/rules/a.md: no such path web/gone.sh']],
  ['a lesson about a deleted file', f => f.put('.claude/rules/lessons.md', '- `web/gone.sh` was wrong.\n'), []],
  ['a rule Git does not show', f => f.put('.gitignore', `${HIDDEN}.claude/rules/a.md\n`), ['.gitignore: hides .claude/rules/a.md']],
  ['private files Git would show', f => f.put('.gitignore', HIDDEN.replace('.env\n', '')), ['.gitignore: must hide .env']],
];

for (const [name, change, expected] of CASES) {
  test(`GIVEN ${name} WHEN the setup is checked THEN exactly its errors are listed`, () => {
    const root = mkdtempSync(join(tmpdir(), 'setup-test-'));
    const put = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
    try {
      assert.equal(spawnSync('git', ['init', '-q', root]).status, 0, 'fixture needs a repository');
      put('.gitignore', HIDDEN);
      put('.codex/config.toml', CONFIG);
      put('AGENTS.md', INDEX);
      put('.claude/rules/a.md', 'Rule\n');
      put('.claude/rules/lessons.md', 'Lesson\n');
      mkdirSync(join(root, '.agents/skills'), { recursive: true });
      for (const id of SKILLS) {
        put(`.codex/skills/${id}/SKILL.md`, skill(id));
        symlinkSync(`../../.codex/skills/${id}`, join(root, '.agents/skills', id));
      }
      change({ root, put });
      assert.deepEqual(validateSetup(root), expected, 'error list');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
