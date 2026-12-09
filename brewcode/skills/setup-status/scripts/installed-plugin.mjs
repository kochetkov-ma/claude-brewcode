#!/usr/bin/env node
// Phase 0: this project's effective install of <plugin>@claude-brewcode (installed_plugins.json, local > project > user).
// Usage: node installed-plugin.mjs <plugin> <cache dir> <project> <project -P> <record>... -> line 1 `row <ver> <scope>`|`norow`|`unreadable`, line 2 root or empty.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [plugin, cache, project, physical, ...files] = process.argv.slice(2);
const isPlugin = dir => existsSync(join(dir, '.claude-plugin', 'plugin.json'));
// Numeric-aware order of version dir names, as `sort -V`.
const byVersion = (a, b) => a.localeCompare(b, 'en', { numeric: true });

let data;
for (const file of files) { try { data = JSON.parse(readFileSync(file, 'utf8')); break; } catch { data = undefined; } }
if (!data || typeof data !== 'object') {
  // No readable record: newest cache dir that is not orphaned (uninstalled or downgraded away).
  let dirs = [];
  try { dirs = readdirSync(cache).filter(d => statSync(join(cache, d)).isDirectory() && !existsSync(join(cache, d, '.orphaned_at'))); } catch { dirs = []; }
  const newest = dirs.sort(byVersion).at(-1);
  process.stdout.write(`unreadable\n${newest ? join(cache, newest) : ''}\n`);
  process.exit(0);
}
const rows = [].concat(data.plugins?.[`${plugin}@claude-brewcode`] ?? []);
const at = scope => rows.find(e => (e?.scope ?? 'user') === scope && (scope === 'user' || [project, physical].includes(e.projectPath)));
const row = at('local') ?? at('project') ?? at('user');
if (!row?.version) { process.stdout.write('norow\n\n'); process.exit(0); }
const root = [row.installPath, join(cache, row.version)].find(dir => typeof dir === 'string' && dir && isPlugin(dir)) ?? '';
process.stdout.write(`row ${row.version} ${row.scope ?? 'user'}\n${root}\n`);
