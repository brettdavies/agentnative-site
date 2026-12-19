# How do I connect to the anc.dev MCP server?

`POST /mcp` is anc.dev's streamable-HTTP [Model Context Protocol](https://modelcontextprotocol.io/) endpoint for website
audits, scorecards, and the agent-native CLI standard. MCP clients POST JSON-RPC requests there. `GET /mcp` returns `405
Method Not Allowed` with `Allow: POST`. This page describes the endpoint. It is not the endpoint.

- Endpoint: `POST /mcp`
- Wire contract and tool catalog: [/mcp-skill](/mcp-skill)
- JSON server card (SEP-1649): [/.well-known/mcp/server-card.json](/.well-known/mcp/server-card.json). Pointer aliases:
  `/.well-known/mcp`, `/mcp.json`.
- JSON server card (SEP-2127): [/mcp/server-card](/mcp/server-card), served as `application/mcp-server-card+json`.
- ARD manifest listing the SEP-2127 card: [/.well-known/ard.json](/.well-known/ard.json), served as
  `application/ai-catalog+json`. The predecessor path `/.well-known/ai-catalog.json` redirects to it.
- Markdown twin of this page: [/mcp-docs.md](/mcp-docs.md)
- The standard itself: [the homepage](/)

To call the endpoint, read the wire contract above and POST to `/mcp`.
