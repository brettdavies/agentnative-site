Publish a server card beside your MCP endpoint at `/server-card`, and list it in an ARD manifest at
`/.well-known/ard.json`.

## Which document does which job

- **MCP server card**, at `<endpoint>/server-card`: one MCP server's name, version, and endpoints.
- **ARD manifest**, at `/.well-known/ard.json`: every agent resource the domain offers.
- **A2A agent card**, at `/.well-known/agent-card.json`: an agent that takes tasks, and its skills.
- **Skills index**, at `/.well-known/agent-skills/index.json`: the skills an agent can install for your product.

A usage doc sits beside them: a short markdown page that says how to call the server.

## Publish in this order

Publish the server card, then list it in the manifest, so a client that knows only your domain finds the card. Add the
usage doc next. Publish an A2A card only when you run an agent, and a skills index only when you ship skills.

A published document lets a client find your server from your domain. It does not mean any client reads it.

## Check your documents

[Audit your site](/audit?lane=web) to see which documents the audit found and how each parsed. Scorecards that showed
every check that applied to them passing on 2026-12-17: [anc.dev](/score/anc.dev), [supabase.com](/score/supabase.com),
and [developers.apideck.com](/score/developers.apideck.com).

## The checks

{{GUIDE_CHECKS}}
