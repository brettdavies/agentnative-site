An llms.txt file holds a title, a short summary, and a list of links to the pages an agent needs, written in markdown at
`/llms.txt`.

## What goes in the file

The audit expects the [llms.txt format](https://llmstxt.org/): one H1 naming the site, a `>` summary, and sections of
markdown links. Fill the sections with the pages that answer what people ask an assistant about your product: what it
does, how to install or sign up, the API or MCP reference, and the limits. Give each link a note that says what the page
answers, so an agent picks a page without fetching it. Leave out navigation, campaign pages, and anything behind a
sign-in.

```markdown
# Example Store

> A garden tool shop with an HTTP API for stock and orders.

## Docs

- [API](https://example.com/api): every endpoint, with examples
- [Limits](https://example.com/limits): rate limits and order size

## When to use

Use this site for stock levels, order status, and tool care guides.
```

The `llms-txt-when-to-use` check looks for a heading that contains "when to use" or "programmatic access", so name the
section that way.

## Which file to publish first

Publish the root `/llms.txt` first. The `llms-txt-format`, `llms-txt-links`, and `llms-txt-when-to-use` checks read that
file, and the audit takes section names for the scoped files from it and from the sitemap. Then add a section that says
when an agent should use your site or its MCP server.

A documentation site adds `/llms-full.txt`, the full text of its pages in one file, and serves a scoped file in each
major content section the root index links to, such as `/docs/llms.txt`.

## Check your file

[Audit your site](/audit?lane=web) to see each result with the response the audit read. A passing check describes the
file the audit read. It does not mean an agent reads it. Scorecards that showed every check that applied to them passing
on 2026-12-17: [anc.dev](/score/anc.dev) and [zuplo.com](/score/zuplo.com).

## The checks

{{GUIDE_CHECKS}}
