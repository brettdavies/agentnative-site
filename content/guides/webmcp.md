WebMCP is a proposed browser API that lets a web page offer its actions to an agent as typed tools.

## What it changes

An agent in a browser otherwise reads the page and guesses which control to click. With WebMCP the page registers a tool
with a name, a description, and a JSON Schema for its input, and the agent calls it.
[Chrome's WebMCP documentation](https://developer.chrome.com/docs/ai/webmcp) holds the current API.

## A page that registers one tool

```html
<script>
  navigator.modelContext?.registerTool({
    name: 'track_order',
    description: 'Look up the status of one order.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    execute: async ({ id }) => (await fetch(`/api/orders/${id}`)).text(),
  });
</script>
```

## When a page needs it

Add it to a page with actions a person works through: search, filter, book, check out. A page that is only text gains
more from a markdown twin.

The tools exist only while the page is open in a browser. An agent with no browser reaches your site over HTTP or
[an MCP server](/guides/mcp-server).

## Check your page

The audit reads the HTML of your home page for a WebMCP marker. It runs no tool, so a passing result means the HTML
carries a WebMCP marker, not that a tool works or that a browser agent calls it. [Audit your site](/audit?lane=web) to
see the result. Scorecards that showed the check passing on 2026-12-17:
[developers.cloudflare.com](/score/developers.cloudflare.com), [zuplo.com](/score/zuplo.com), and
[anc.dev](/score/anc.dev).

## The check

{{GUIDE_CHECKS}}
