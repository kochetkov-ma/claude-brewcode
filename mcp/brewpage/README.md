# BrewPage MCP server

<img src="../../assets/brewpage-logo.svg" width="20" height="20" alt="BrewPage logo"> [BrewPage](https://brewpage.app) hosts HTML, Markdown, static sites, files, JSON and KV and returns a shareable HTTPS link. Its MCP server lets an AI agent publish, update and delete that content and read what visitors save on a page (Page data). No signup or API key is needed to publish.

This folder holds setup notes for coding agents. The server code, OpenAPI contract and full tool reference live in [kochetkov-ma/brewpage-openapi](https://github.com/kochetkov-ma/brewpage-openapi).

| Route | Value |
|-------|-------|
| Remote server (Streamable HTTP, no install) | `https://brewpage.app/mcp` |
| Local stdio server (npm, MIT) | [`brewpage-mcp`](https://www.npmjs.com/package/brewpage-mcp), current version 3.12.1, Node.js 20+ |

The compact catalog has 13 tools, among them `publish`, `update_publication`, `delete_publication`, `read_page_data` and `get_guide`. Each publish returns the reader link and a private management link; keep the management link to yourself.

Publishing works without sign-in. To keep new pages in your BrewPage account, sign in once: Claude Code `/mcp` > **brewpage** > **Authenticate** (or `claude mcp login brewpage`), Codex `codex mcp login brewpage`. Other clients: [sign-in steps](https://brewpage.app/integrations#mcp-sign-in).

## Claude Code

```bash
claude mcp add --transport http brewpage --scope user https://brewpage.app/mcp
```

Leave out `--scope user` to add it to the current project only. Local stdio fallback:

```bash
claude mcp add --transport stdio --scope project brewpage -- npx -y brewpage-mcp@3.12.1
```

## Cursor

Add to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "brewpage": { "url": "https://brewpage.app/mcp" }
  }
}
```

## Codex

```bash
codex mcp add brewpage --url https://brewpage.app/mcp
```

Or add to `~/.codex/config.toml`:

```toml
[mcp_servers.brewpage]
url = "https://brewpage.app/mcp"
```

## OpenCode

```bash
opencode mcp add brewpage --url https://brewpage.app/mcp
```

Add `--global` to use it in every project. Or configure it by hand in `opencode.jsonc`. OpenCode V2 keeps servers under `mcp.servers`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "brewpage": { "type": "remote", "url": "https://brewpage.app/mcp" }
    }
  }
}
```

OpenCode V1 puts the server name directly under `mcp`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "brewpage": { "type": "remote", "url": "https://brewpage.app/mcp", "enabled": true }
  }
}
```

## Other clients

Any MCP client that supports Streamable HTTP can use `https://brewpage.app/mcp`. Clients that start a local server can run `npx -y brewpage-mcp@3.12.1`. More setups (Claude.ai, ChatGPT, VS Code, Gemini CLI): [brewpage.app/integrations](https://brewpage.app/integrations).

## Related

- [MCP server guide](https://github.com/kochetkov-ma/brewpage-openapi/tree/main/mcp-server): all tools, account sign-in, environment settings.
- [API docs](https://kochetkov-ma.github.io/brewpage-openapi/): the REST API behind the server.
- [`skills/brewpage-publish`](../../skills/brewpage-publish/): an agent skill that publishes through this server or REST.
- [`/brewdoc:publish`](https://doc-claude.brewcode.app/brewdoc/skills/publish/): the same workflow in the brewdoc Claude Code plugin.

The hosted BrewPage service is not open source; the MCP server package and the API contract are.
