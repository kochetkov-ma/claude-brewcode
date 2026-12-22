#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// SessionStart "startup": names a newer brewcode release to the user; one request a day, silent otherwise.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sembleNotice } from './semble-notice.mjs';

const API = 'https://api.github.com/repos/kochetkov-ma/claude-brewcode/releases/latest';
const PAGE = 'https://github.com/kochetkov-ma/claude-brewcode/releases/latest';
const DAY_MS = 24 * 60 * 60 * 1000;
const readJson = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return {}; } };

function isNewer(remote, local) {
  const [r, l] = [remote, local].map((v) => v.split('.').map(Number));
  const i = [0, 1, 2].find((n) => r[n] !== l[n]);
  return i !== undefined && r[i] > l[i];
}

async function latestRelease(dir) {
  const file = join(dir, 'update-check.json');
  let { remote, fetchedAtMs } = readJson(file);
  if (Date.now() - fetchedAtMs < DAY_MS) return remote;
  try {
    const res = await fetch(API, { signal: AbortSignal.timeout(3000) });
    if (res.ok) remote = (await res.json()).tag_name.replace(/^v/, '');
  } catch { /* offline: keep the last known release until tomorrow */ }
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify({ remote, fetchedAtMs: Date.now() }));
  return remote;
}

const { CLAUDE_PLUGIN_ROOT: root = '', CLAUDE_PLUGIN_DATA: data } = process.env;
const lines = [];
try { lines.push(sembleNotice(process.env.CLAUDE_PROJECT_DIR)); } catch { /* advisory; the variable is set for every hook */ }
try {
  const local = readJson(join(root, '.claude-plugin', 'plugin.json')).version;
  const remote = local && data && await latestRelease(data);
  if (remote && isNewer(remote, local)) lines.push(`UPDATE brewcode ${local} -> ${remote}: ${PAGE}`);
} catch { /* advisory: a failed check never disturbs a session start */ }
const systemMessage = lines.filter(Boolean).join('\n');
console.log(JSON.stringify(systemMessage ? { systemMessage } : {}));
