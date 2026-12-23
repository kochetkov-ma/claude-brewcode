#!/usr/bin/env node
// openclaw/brewpage-share: the small ClawHub package without scripts. Its contract and its two shipped commands.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LIMIT_ARGS, TOKEN, exec, receipt, repo, workspace } from './harness.mjs';

const dir = join(repo, 'openclaw/brewpage-share');
const read = file => readFileSync(join(dir, file), 'utf8');
const skill = read('SKILL.md');
const version = /^version: (\d+\.\d+\.\d+)$/m.exec(skill)?.[1];
const UA = `OpenClawShare/${version} (+https://brewpage.app)`;
const fences = [...skill.matchAll(/```bash\n([\s\S]*?)```/g)].map(match => match[1].trim());

test('GIVEN the package WHEN a catalog scans it THEN members, version, binaries, host and links are exact', () => {
  const both = skill + read('README.md');
  assert.deepEqual({
    members: readdirSync(dir).sort(),
    requires: JSON.parse(/^metadata: (.*)$/m.exec(skill)[1]).openclaw.requires,
    programs: fences.map(code => /\b(curl|jq) /.exec(code)[1]),
    agents: [...new Set(both.match(/OpenClawShare\/[^"`]*/g))],
    hosts: [...new Set(fences.join('\n').match(/https?:\/\/[^/)'" ]+/g))],
    // No saved history, ignore-file edit, environment value, second shell or mail address.
    forbidden: both.match(/gitignore|brewpage-history|brewpage-recovery|\$\{?[A-Z_]{3,}|\beval\b|\b(?:ba|z)?sh -c\b|[\w.]+@[\w-]+\.\w+/g),
    links: ['https://brewpage.app)', 'https://github.com/kochetkov-ma/claude-brewcode)', 'https://brewcode.app)', 'https://clawhub.ai/kochetkov-ma/skills/brewpage-publish)'].filter(link => !read('README.md').includes(`](${link}`)),
  }, { members: ['LICENSE', 'README.md', 'SKILL.md'], requires: { bins: ['curl', 'jq'] }, programs: ['curl', 'jq'], agents: [UA],
    hosts: ['https://brewpage.app'], forbidden: null, links: [] }, 'nothing but the declared parts');
});

for (const shell of ['bash', 'zsh']) test(`GIVEN a file name with shell characters WHEN ${shell} runs the shipped commands THEN one upload goes out and the key stays in the receipt`, async () => {
  const w = workspace();
  const file = join(w.project, 'My $(touch injected) `id` & notes; ü.md');
  const target = join(w.project, 'receipt.json');
  writeFileSync(file, "# It's $(touch injected)\n");
  const run = code => exec(shell, ['-c', code.replace('{file}', () => file).replaceAll('{receipt}', () => target).replace('{days}', '15')], { cwd: w.project, env: { ...w.env, CURL_RESPONSE: JSON.stringify(receipt({ expiresAt: '2027-01-01T00:00:00Z', manageUrl: 'https://brewpage.app/m#' + TOKEN })) } });
  const published = await run(fences[0]);
  const shown = await run(fences[1]);
  const again = await run(fences[0]);
  assert.deepEqual({ published: [published.status, published.stdout, published.stderr], shown: [shown.status, JSON.parse(shown.stdout), shown.stderr], again: [again.status !== 0, again.stdout],
    calls: w.calls().map(call => [call.args, Buffer.from(call.upload, 'base64').toString()]), mode: statSync(target).mode & 0o777, saved: JSON.parse(readFileSync(target, 'utf8')).ownerToken, files: readdirSync(w.project).sort() }, {
    published: [0, '', ''], shown: [0, { link: 'https://brewpage.app/my/Fixture123', expiresAt: '2027-01-01T00:00:00Z', message: null }, ''], again: [true, ''],
    calls: [[['-q', '-sS', ...LIMIT_ARGS, '-A', UA, '-F', `file=@"${file}"`, 'https://brewpage.app/api/files?ttl=15&verbatim=true'], "# It's $(touch injected)\n"]],
    mode: 0o600, saved: TOKEN, files: [file, target].map(path => path.slice(w.project.length + 1)).sort() }, 'an existing receipt stops the second run before any request');
});
