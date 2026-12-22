// SPDX-License-Identifier: MIT
// Copyright (c) 2025-2026 Maksim Kochetkov

// One line for the user when the semble rule is active but its MCP server cannot run; '' = healthy, off or not installed.
import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';

const readJson = (path) => { try { return JSON.parse(readFileSync(path, 'utf8').trim()) ?? {}; } catch { return {}; } };
const canRun = (path) => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };

export function sembleNotice(root, env = process.env) {
  const at = (path) => join(root, path);
  if (!existsSync(at('.claude/rules/semble-first.md'))) return '';
  const tracked = readJson(at('.mcp.json'));
  // Turned off by the user: old state file without a tracked server, or the server rejected in project settings.
  if (!tracked.mcpServers?.semble_code && readJson(at('.claude/semble/state.json')).enabled === false) return '';
  if (['settings.json', 'settings.local.json'].some((name) =>
    [readJson(at(`.claude/${name}`)).disabledMcpjsonServers].flat().includes('semble_code'))) return '';
  const profile = readJson(join(env.CLAUDE_CONFIG_DIR || env.HOME || '', '.claude.json'));
  const server = [profile.projects?.[root], tracked, profile]
    .map((scope) => scope?.mcpServers?.semble_code).find(Boolean);
  const uvx = (env.PATH ?? '').split(delimiter).some((dir) => canRun(join(dir, 'uvx')));
  const what = !server ? 'the MCP server semble_code' : server.command === 'uvx' && !uvx ? 'uvx' : '';
  return what && `semble: off, ${what} is missing. Run /brewcode:semble-setup upgrade.`;
}
