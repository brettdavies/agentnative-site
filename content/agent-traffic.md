# Who requests anc.dev's agent-facing files?

Each client class's and agent's share of the requests for anc.dev's agent-facing files, over the last complete UTC days, is listed here.

## Shares by resource kind

{{AGENT_TRAFFIC}}

## What is counted

A request counts when it reached the site's Worker and was answered with a success, an answer the Worker served from its cache included. The resource kinds are the `/llms.txt` index, `/llms-full.txt`, the markdown twin (any other page served as markdown, by a `.md` address or by asking for `text/markdown`), the MCP server cards, and each accepted call to `/mcp`. A request answered before it reaches the Worker is not counted.

The window is the complete UTC days since counting began, at most the latest 30. The day counting began and the current day are partial, so neither is in it. A share is a whole percent of the requests for that kind, and a share under half a percent reads `<1%`. A resource kind with too few requests in the window reports no shares, and no page publishes a request count.

## How clients are told apart

Each request is sorted by its `User-Agent` into browsers, AI fetchers, AI crawlers, search crawlers, command-line clients and unrecognized clients, and an agent the classifier knows is named. The client class shares add up to the whole for a resource kind, and so do the agent shares: an agent's share is a part of its class's share, so the two lists are not added together. A request that declares a crawler's `User-Agent` is counted under that crawler. The count does not verify the claim.

The site's own tools are left out: the web audit's fetches, the sitemap walk, the search-presence walk, the agent-web-audit skill, the release smoke, the URL inventory and the pass-rate script each send a token the count recognizes. Some of anc.dev's own requests are still counted. The audit's probe sends `curl/8.7.1`, which no count can tell from another client sending it, so it reads as a command-line client. The release script that tests the site's ban list sends stock library `User-Agent` strings, which are what it tests. The search checks sent under a `Googlebot` or `Bingbot` `User-Agent` are counted under that crawler.

Counting stores a day, a resource kind, a client class and an agent name. It stores no address, path or `User-Agent` text. [The privacy page](/privacy) states the retention.
