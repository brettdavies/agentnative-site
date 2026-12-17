Publish `robots.txt`, a sitemap, and `Link` relations on your home page, and answer unknown paths with a real `404`.

## How an agent arrives

An agent that knows only your domain works with four things:

- The home page response, whose headers and HTML head name your machine surfaces.
- The sitemap, which lists pages that no link reaches.
- The `404`, which is where it recovers from a wrong guess and where a markdown body can point it to the sitemap or
  `llms.txt`.
- DNS records, which it can read before it sends a request.

```http
Link: </llms.txt>; rel="describedby", </.well-known/api-catalog>; rel="api-catalog"
```

## Start with the status codes

Fix unknown paths that answer `200` first. A site that answers every path with its app shell tells an agent that every
guess was right, and no later step helps it recover.

## Check your site

[Audit your site](/audit?lane=web) to see each request and answer. Scorecards that showed every check that applied to
them passing on 2026-12-17: [anc.dev](/score/anc.dev), [modelcontextprotocol.io](/score/modelcontextprotocol.io), and
[supabase.com](/score/supabase.com).

## The checks

{{GUIDE_CHECKS}}
