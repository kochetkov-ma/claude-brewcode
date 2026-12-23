#!/usr/bin/env node
// Claude Code's Bash tool runs zsh on macOS: one shipped publish command under `zsh -f`.
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LIMIT_ARGS, STATUS_ARGS, TEXT, UA, exec, fill, publishSlots, workspace } from './harness.mjs';

const hostile = "Fixture it's $(touch injected) `touch ticked` *.md ~ !; && | > out\nline two\n";

test('GIVEN hostile multi-line text WHEN zsh -f parses the shipped command THEN argv is exact, nothing executes and an unescaped quote never reaches curl', async () => {
  const w = workspace();
  const { code, slots } = fill(TEXT, publishSlots({ content: hostile }));
  const zsh = async (name, source) => {
    const file = w.at(name); writeFileSync(file, source);
    return exec('zsh', ['-f', file], { cwd: w.project, env: { ...w.env, ...slots } });
  };
  // Control first: the same text without the quote rule breaks the command, so the escape is what keeps it one argument.
  const broken = await zsh('broken.zsh', code.replaceAll("'\\''", "'"));
  const brokenCalls = w.calls();
  const result = await zsh('case.zsh', code);
  assert.deepEqual({ broken: [broken.status === 0, brokenCalls], out: [result.status, result.stdout, result.stderr], calls: w.calls(),
    executed: ['injected', 'ticked', 'out'].filter(name => existsSync(join(w.project, name))), runs: w.runs() }, {
    broken: [false, []], out: [0, 'OK https://brewpage.app/my/Fixture123\nOWNER TOKEN SAVED\n', ''],
    calls: [{ args: ['-q', '-s', '-A', UA, '-X', 'POST', 'https://brewpage.app/api/html?ns=my&ttl=15&format=markdown', ...LIMIT_ARGS, '-H', 'Content-Type: application/json',
      '-d', '@' + w.tmp + '/brewpage.RUN/payload.json', ...STATUS_ARGS], headers: [], payload: JSON.stringify({ content: hostile }, null, 2) + '\n', upload: null }],
    executed: [], runs: [],
  }, 'zsh hands the runner the same single argument as bash');
});
