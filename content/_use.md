To audit a website and its MCP server, use [/audit](/audit?lane=web) or the `audit_website` MCP tool, and read the
[guides](/guides) for each topic. To audit a CLI, install the linter (`anc`) locally: see [/install](/install). To
install the agent-native-cli **skill bundle** (the Claude Code / Codex / Cursor / OpenCode skill), see [/skill](/skill).
Agents that speak MCP can connect directly to the streamable-HTTP server at `https://anc.dev/mcp` (`GET` returns 405;
clients `POST`). See [/mcp-docs](/mcp-docs) for the endpoint description and [/mcp-skill](/mcp-skill) for the wire
contract and tool catalog.
