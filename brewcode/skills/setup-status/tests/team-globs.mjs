#!/usr/bin/env node
// Team globs in Phase 1 (GLOB, parking) and Phase 2b (PAIRS): one level under .claude/teams, symlinks followed.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const STATUS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BC = resolve(STATUS_DIR, '../..');
const TRACE_OPS = join(BC, 'skills/teams-setup/scripts/trace-ops.sh');
const fences = ['references/phase1-probes.md', 'references/phase2-stamps.md']
  .flatMap(f => [...readFileSync(join(STATUS_DIR, f), 'utf8').matchAll(/```bash\n([\s\S]*?)\n```/g)].map(m => m[1]));
const fence = marker => fences.find(b => b.includes(marker));
const probe = fence("done <<'PATHS'").replace(/<<'PATHS'\n[\s\S]*?\nPATHS/, "<<'PATHS'\n.claude/teams/*/team.md\n.claude/teams/*/trace-ops.sh\nPATHS");
const parking = fence('echo "CONFLICT $f"');
const pairs = fence("<<'PAIRS'").replace('BC=/abs/brewcode/root; BT=/abs/brewtools/root; BD=/abs/brewdoc/root',
  'BC="${SUBST_BC}"; BT=/nonexistent; BD=/nonexistent');
const TEAM = '# Team\n\n## Agents\n\n| Agent | Domain |\n|-------|--------|\n| `alpha` | code |\n\n## Trace\n';

// GIVEN a layout: `linked` = .claude/teams is a symlink to ../shared; `nested` = an archived team.md two levels down.
function project(t, { linked, nested }) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'setup-status-teamglob-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const proj = join(root, 'project'), teams = linked ? join(root, 'shared') : join(proj, '.claude/teams');
  mkdirSync(join(teams, 'dev'), { recursive: true });
  mkdirSync(join(proj, '.claude/agents'), { recursive: true });
  if (linked) symlinkSync('../../shared', join(proj, '.claude/teams'));
  writeFileSync(join(teams, 'dev/team.md'), TEAM);
  copyFileSync(TRACE_OPS, join(teams, 'dev/trace-ops.sh'));
  writeFileSync(join(proj, '.claude/agents/alpha.md'), '# alpha\n');
  if (nested) {
    mkdirSync(join(teams, 'old/archive'), { recursive: true });
    writeFileSync(join(teams, 'old/archive/team.md'), TEAM.replace('alpha', 'ghost'));
    copyFileSync(TRACE_OPS, join(teams, 'old/archive/trace-ops.sh'));
  }
  return proj;
}

function run(proj, script, shell) {
  const r = spawnSync(shell, [...(shell === 'zsh' ? ['-f'] : ['-e', '-o', 'pipefail']), '-c', script.replaceAll('${CLAUDE_SKILL_DIR}', '${SUBST_SKILL_DIR}')], {
    cwd: tmpdir(), encoding: 'utf8', timeout: 10000,
    env: { ...process.env, HOME: proj, CLAUDE_PROJECT_DIR: proj, SUBST_SKILL_DIR: STATUS_DIR, SUBST_BC: BC },
  });
  return [r.status, ...r.stdout.split('\n').filter(line => line.includes('teams/') || line.includes('team:'))];
}

test('GIVEN a symlinked teams dir and a nested archived team.md WHEN the team globs run under bash and zsh -f THEN only one-level teams count, through the link', t => {
  const layouts = { linked: { linked: true, nested: false }, nested: { linked: false, nested: true } };
  const actual = Object.fromEntries(Object.entries(layouts).map(([name, layout]) => {
    const proj = project(t, layout);
    return ['bash', 'zsh'].map(shell => [`${name} ${shell}`, { probe: run(proj, probe, shell), parking: run(proj, parking, shell), pairs: run(proj, pairs, shell) }]);
  }).flat());
  const want = {
    probe: [0, 'GLOB .claude/teams/*/team.md (1)', 'GLOB .claude/teams/*/trace-ops.sh (1)'],
    parking: [0, 'LIVE   team:dev alpha'],
    pairs: [0, 'SAME    .claude/teams/dev/trace-ops.sh'],
  };
  assert.deepEqual(actual, { 'linked bash': want, 'linked zsh': want, 'nested bash': want, 'nested zsh': want },
    'rv9 F4: find -path never entered a symlinked .claude/teams (row 1 read missing); F5: * matched / so old/archive counted as a team');
});
