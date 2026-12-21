#!/usr/bin/env node
// Checks the instructions both tools load: rule index, links and paths in them, the Codex skills, .codex/config.toml, ignore rules.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILLS = ['docs', 'memory-sync', 'superreview'];
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PRIVATE = ['.claude/settings.local.json', '.claude/auth.json', '.claude/history.jsonl', '.claude/sessions/runtime.json', '.env'];
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

function configErrors(root) {
  const parsed = spawnSync('python3', ['-I', '-S', '-c', 'import json,sys,tomllib; print(json.dumps(tomllib.load(open(sys.argv[1],"rb"))))', join(root, '.codex/config.toml')], { encoding: 'utf8' });
  if (parsed.status !== 0) return ['.codex/config.toml: unreadable or invalid TOML'];
  const config = JSON.parse(parsed.stdout);
  const own = ['model', 'model_reasoning_effort', 'review_model', 'approval_policy', 'sandbox_mode', 'permissions', 'project_doc_fallback_filenames'].filter(key => Object.hasOwn(config, key));
  own.push(...['default_subagent_model', 'default_subagent_reasoning_effort'].filter(key => Object.hasOwn(config.agents ?? {}, key)).map(key => `agents.${key}`));
  return [
    ...own.map(key => `.codex/config.toml: ${key} belongs to the user's profile`),
    ...(config.agents?.enabled === true ? [] : ['.codex/config.toml: agents.enabled must be true']),
    ...['plugins', 'remote_plugin'].filter(key => config.features?.[key] !== false).map(key => `.codex/config.toml: features.${key} must be false`),
  ];
}

function skillErrors(root) {
  const errors = [];
  for (const dir of ['.codex/skills', '.agents/skills']) {
    const found = existsSync(join(root, dir)) ? readdirSync(join(root, dir)) : [];
    if (!same(found, SKILLS)) errors.push(`${dir}: want ${SKILLS.join(', ')}, found ${found.sort().join(', ') || 'nothing'}`);
  }
  for (const name of SKILLS) {
    const [file, link] = [join(root, '.codex/skills', name, 'SKILL.md'), join(root, '.agents/skills', name)];
    const head = existsSync(file) ? readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? '' : '';
    if (!head.split('\n').includes(`name: ${name}`) || !/^description: \S/m.test(head)) errors.push(`.codex/skills/${name}/SKILL.md: missing, or no matching name and description`);
    let target = '';
    try { target = readlinkSync(link); } catch { /* reported below */ }
    if (target !== `../../.codex/skills/${name}`) errors.push(`.agents/skills/${name}: must link to ../../.codex/skills/${name}`);
  }
  return errors;
}

// Relative Markdown links, and repository paths in inline code. Lessons may name deleted files; a page `brew*/x.mdx` is relative to the site.
function pathErrors(root, file) {
  const text = readFileSync(join(root, file), 'utf8').replace(/^```[\s\S]*?^```/gm, '');
  const links = [...text.replace(/`[^`\n]*`/g, '').matchAll(/\]\(([^)\s]+)\)/g)].map(m => m[1].split('#')[0]).filter(link => link && !/^[a-z]+:/i.test(link));
  const code = file.endsWith('/lessons.md') ? [] : [...text.matchAll(/`([^`\n]+)`/g)].flatMap(m => m[1].split(/\s+/))
    .filter(word => /^(\.agents|\.claude|\.codex|\.github|brew[a-z-]*|mcp|openclaw|skills|web)\/[\w./-]+$/.test(word) && !/^brew.*\.mdx$/.test(word));
  return [
    ...links.filter(link => !existsSync(resolve(root, dirname(file), link))).map(link => `${file}: dead link ${link}`),
    ...code.filter(path => !existsSync(join(root, path))).map(path => `${file}: no such path ${path}`),
  ];
}

function ignored(root, files) {
  const result = spawnSync('git', ['check-ignore', '--no-index', '--', ...files], { cwd: root, encoding: 'utf8' });
  if (![0, 1].includes(result.status)) throw new Error(`git check-ignore failed: ${result.stderr}`);
  return result.stdout.split('\n').filter(Boolean);
}

export function validateSetup(root = ROOT) {
  const rules = readdirSync(join(root, '.claude/rules')).filter(name => name.endsWith('.md')).map(name => `.claude/rules/${name}`);
  const skills = SKILLS.map(name => `.codex/skills/${name}/SKILL.md`).filter(file => existsSync(join(root, file)));
  const index = [...readFileSync(join(root, 'AGENTS.md'), 'utf8').matchAll(/^\| \[[^\]]+\]\((\.claude\/rules\/[^)]+)\)/gm)].map(m => m[1]);
  const files = ['AGENTS.md', ...rules, ...skills];
  const hidden = ignored(root, PRIVATE);
  const tracked = [...files, '.codex/config.toml', '.codex/scripts/validate-setup.mjs', '.codex/scripts/check-setup-loader.py', ...SKILLS.map(name => `.agents/skills/${name}`)];
  return [
    ...configErrors(root),
    ...(same(index, rules) ? [] : [`AGENTS.md: rule index [${index.sort().join(', ')}] differs from the files [${rules.sort().join(', ')}]`]),
    ...skillErrors(root),
    ...files.flatMap(file => pathErrors(root, file)),
    ...ignored(root, tracked).map(file => `.gitignore: hides ${file}`),
    ...PRIVATE.filter(file => !hidden.includes(file)).map(file => `.gitignore: must hide ${file}`),
  ];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = validateSetup(process.argv[2] ? resolve(process.argv[2]) : ROOT);
  for (const error of errors) console.error(error);
  if (errors.length === 0) console.log(`Instructions valid: ${SKILLS.length} Codex skills, rule index, links, paths, ignore rules`);
  process.exitCode = errors.length ? 1 : 0;
}
