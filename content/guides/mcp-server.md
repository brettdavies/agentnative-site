Serve streamable HTTP, list typed tools, reject bad requests with JSON-RPC codes, and serve clients with or without
`initialize`.

## Serve clients with and without a handshake

A client on protocol revision `2025-06-18` opens a session with `initialize`. A client on
[revision `2026-07-28`](https://modelcontextprotocol.io/specification/2026-07-28) sends its first request with no
handshake and names the method in a header. One endpoint serves both, and the audit scores each on its own checks.

## Work in this order

1. Make a session work: `initialize`, the capabilities it advertises, and `tools/list`.
2. Add the stateless requests: `server/discover` and `tools/list` with no `initialize` before it.
3. Refuse what you cannot serve with the right code, for an unknown method, an unknown tool, bad JSON, and an
   unsupported revision.
4. Settle the transport: how you answer `Accept`, what a `GET` returns, and which browser origins may call you.

## What a session answers

The first answer the audit reads is the reply to `initialize`:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "protocolVersion": "2025-06-18",
    "capabilities": { "tools": {} },
    "serverInfo": { "name": "example-server", "version": "1.0.0" }
  }
}
```

## What the audit sends

The audit finds your server from a server card, published at a well-known path or at your endpoint's path plus
`/server-card`, or from an ARD manifest, and otherwise tries the common paths. It reads the status and the error code of
each answer. It runs none of your tools, so a passing server still needs tool names and descriptions an agent can choose
between.

A server that requires sign-in answers these probes with `401`, and the audit does not score the checks it cannot reach.
It scores the sign-in surfaces in [agent sign-in](/guides/agent-auth) instead.

## Check your server

[Audit your site](/audit?lane=web) to see each request and what your server answered. Scorecards that showed every check
that applied to them passing on 2026-12-17: [context7.com](/score/context7.com),
[modelcontextprotocol.io](/score/modelcontextprotocol.io), and [docs.zapier.com](/score/docs.zapier.com).

## The checks

{{GUIDE_CHECKS}}
