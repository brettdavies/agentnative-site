Put each page's text in the HTML the server sends, and answer `Accept: text/markdown` with the markdown source of the
page.

## Start with what a plain fetch returns

Fetch your home page with `curl` and read the body. An agent that runs no JavaScript gets that text and nothing else.
When the body is an empty app shell, render the text on the server or at build time first, because every other step
builds on a page that carries its own content.

## Add a markdown twin

A markdown twin is the same page as markdown, at the same URL. Choose it from the `Accept` header, name the headers you
choose on in `Vary` so a shared cache never hands a browser the twin, and open the twin with YAML frontmatter. A client
that states no format preference, such as a shell tool or an assistant fetching a page for a person, can be routed by
its `User-Agent`.

anc.dev answers this request with markdown:

```bash
curl -H 'Accept: text/markdown' https://anc.dev/
```

## Describe the page

A meta description, a JSON-LD block, and semantic landmarks tell a machine what a page is and where its content sits. A
`<noscript>` block names your machine entry points to a client that runs no script.

## Check your pages

[Audit your site](/audit?lane=web) to see each result with the response the audit read. These checks read the home page,
so apply the same rules to every other page an agent lands on. Scorecards that showed every check that applied to them
passing on 2026-12-17: [docs.zapier.com](/score/docs.zapier.com), [zuplo.com](/score/zuplo.com), and
[anc.dev](/score/anc.dev).

## The checks

{{GUIDE_CHECKS}}
