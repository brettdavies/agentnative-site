# Guide demand

The evidence for each guide in `src/data/guides.yaml`: who asks its question, what answers it today, and why the
question is worded as it is. The catalog that maps checks to guides is the source for slugs and questions.

## Sources

| Source             | What it measures                                                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bing Webmaster     | Weekly Bing impressions for a query, US, en-US. "4 wk" is the last four weeks of the read; "long" is the 24 or 25 weeks Bing returns.                           |
| DataForSEO         | Google US monthly search volume, read 2026-12-12. A topic with no read is "not measured".                                                                       |
| Search Console     | Queries that showed anc.dev in Google in the six months to 2026-12-14. None of them is about a guide topic, so no guide cites it.                               |
| Answer engines     | Runs of fixed question sets on 2026-12-12 through Claude, Brave and ChatGPT, and the pages they cited.                                                                      |
| Web search results | The pages a search returns for the guide's question, read through Context.dev on 2026-12-17. They show what a reader finds today, not that any claim is true. |
| Engine read        | One question put on 2026-12-28 to twelve search and AI answer engines (ChatGPT, Gemini, Meta AI, Google AI Mode, Google, Bing, Bing AI, DuckDuckGo, Perplexity, Exa, You.com, Brave): three runs on each engine that writes an answer and one on each results page, 26 answers in all, and the pages they cited. |

## Volumes

| Query                  | Bing 4 wk | Bing long | Bing read to | Google a month |
| ---------------------- | --------- | --------- | ------------ | -------------- |
| `mcp server`           | 2,982     | 19,748    | 2026-12-05   | not measured   |
| `what is an mcp server` | 1,146    | 7,353     | 2026-12-12   | not measured   |
| `model context protocol` | 568     | 4,528     | 2026-12-05   | not measured   |
| `openapi`              | 407       | 3,161     | 2026-12-05   | not measured   |
| `agent skills`         | 270       | 1,897     | 2026-12-05   | not measured   |
| `webmcp`               | 189       | 1,147     | 2026-12-05   | not measured   |
| `robots.txt`           | 166       | 1,149     | 2026-12-05   | not measured   |
| `mcp tools`            | 119       | 780       | 2026-12-05   | not measured   |
| `noscript`             | 112       | 711       | 2026-12-12   | not measured   |
| `sitemap.xml`          | 78        | 419       | 2026-12-05   | not measured   |
| `openapi specification` | 68       | 443       | 2026-12-05   | not measured   |
| `mcp registry`         | 68        | 517       | 2026-12-05   | 1,300          |
| `llms.txt`             | 62        | 524       | 2026-12-05   | 3,600          |
| `schema markup`        | 52        | 381       | 2026-12-05   | not measured   |
| `how to build an mcp server` | 51  | 99        | 2026-12-05   | not measured   |
| `json-ld`              | 49        | 436       | 2026-12-05   | not measured   |
| `well-known`           | 46        | 215       | 2026-12-05   | not measured   |
| `semantic html`        | 31        | 260       | 2026-12-12   | not measured   |
| `claudebot`            | 23        | 186       | 2026-12-12   | not measured   |
| `mcp authentication`   | 19        | 66        | 2026-12-05   | not measured   |
| `404 page`             | 19        | 88        | 2026-12-12   | not measured   |
| `security.txt`         | 12        | 129       | 2026-12-05   | not measured   |
| `agent card`           | 11        | 78        | 2026-12-05   | not measured   |
| `gptbot`               | 10        | 36        | 2026-12-05   | not measured   |
| `mcp oauth`            | 1         | 26        | 2026-12-12   | not measured   |

Google also reads `llms txt generator` at 320 a month, `agent readiness` at 50, `ai agent cli` at 30,
`cli best practices` at 20, and `command line interface guidelines` at 10. Bing returns no data for `ai crawlers`,
`block ai crawlers`, `content signals`, `web bot auth`, `markdown for ai agents`, `content negotiation`,
`mcp server card`, `oauth for mcp`, `agent ready website`, `api for ai agents`, `rate limit headers`,
`agent friendly cli`, and `cli for ai agents`.

## Guides

### website-readiness

"How do I check if my website is ready for AI agents?"

- Volume: `agent readiness` at 50 a month on Google; Bing returns no data for `agent ready website`.
- Engine read: none of the 26 answers cites anc.dev. The pages cited most are blog.cloudflare.com/agent-readiness (15
  of 26), isitagentready.com (12), roe-ai.com/guides/ai-agent-ready-website (11), frase.io/tools/agent-readiness (6),
  and elementor.com/agent-ready (5). Three of the five run a check on a site.
- Wording: the engines' question with "if" for "whether", which brings it under the 56-character limit. The guide owns
  telling whether a site is ready; `/audit` owns running the audit, and `/guides` making a site work.

### llms-txt

"What should be in an llms.txt file?"

- Volume: the strongest Google read of any guide topic (`llms.txt` at 3,600 a month), and `llms.txt` at 62 on Bing.
- Answer engines: ChatGPT answers this exact question by citing single pages that answer it in full.
- Search results: llmstxt.org, a platform's help article with a sample file, Mintlify, and Semrush.
- Wording: the question the answer engines were asked. The syntax question belongs to the `llms-txt-format` fix page.

### content-for-agents

"How do I make my pages readable to AI agents?"

- Volume: low on any one term (`noscript` 112, `schema markup` 52, `json-ld` 49, `semantic html` 31). Bing returns no
  data for `markdown for ai agents` or `content negotiation`.
- Search results: Vercel, web.dev, Chrome for Developers, Semrush, and Evil Martians all answer a form of the question.
- Wording: the form those pages use, "readable".

### mcp-server

"How do I build an MCP server that agents can use?"

- Volume: the largest of any guide (`mcp server` 2,982, `what is an mcp server` 1,146, `model context protocol` 568 on
  Bing).
- Search results: the protocol's own build tutorial, Cloudflare, Microsoft, and Real Python.
- Wording: "build", which the tutorials use. "That agents can use" separates it from a setup guide.

### agent-cards

"Where do I publish an MCP server card?"

- Volume: `mcp registry` at 1,300 a month on Google and 68 on Bing; no data for `mcp server card`.
- Search results: the registry quickstart, xmcp, Clerk, and pages that disagree on the path, which is the question the
  guide answers.

### webmcp

"What is WebMCP?"

- Volume: `webmcp` at 189 on Bing, three times `llms.txt` there.
- Search results: Chrome for Developers and several explainers that answer the definition first.
- Wording: the definition. How to add tools is the `webmcp` fix page's question.

### agent-auth

"How do agents authenticate to my MCP server?"

- Volume: `mcp authentication` at 19 and `mcp oauth` at 1 on Bing.
- Search results: platform documentation from Vercel, Clerk, ClickHouse, and Microsoft, and WorkOS.
- Wording: the site owner's side of the question. Several results answer it for a client.

### crawl-policy

"How do I allow or block AI crawlers on my site?"

- Volume: `claudebot` at 23 and `gptbot` at 10 on Bing; no data for `ai crawlers`.
- Search results: Cloudflare, Hostinger, and Playwire title their pages "block" or "allow or block".
- Wording: "allow or block", from those titles. `robots.txt` rule syntax is the `robots-ai-rules` fix page's question.

### site-discovery

"How do agents find what my site offers?"

- Volume: `robots.txt` at 166, `sitemap.xml` at 78, `well-known` at 46, and `security.txt` at 12 on Bing.
- Search results: several recent explainers on how agents discover a site, none of them from a standards body.

### api

"How do I make my API usable by AI agents?"

- Volume: `openapi` at 407 and `openapi specification` at 68 on Bing.
- Search results: Apidog, freeCodeCamp, DigitalAPI, and others, under "ready for AI agents" and "usable by AI agents".

### cli

"How do I build agent-friendly CLI tools?"

- Volume: no Bing data for any CLI phrasing; `ai agent cli` at 30 a month on Google.
- Answer engines: Claude cited anc.dev in 3 of 3 runs for "agent-friendly CLI tools" and in 0 of 3 for "designing CLIs
  that AI agents operate".
- Search results: CLIRank, DeployHQ's write-up, and several guideline lists.
- Wording: "agent-friendly CLI tools", the phrasing that draws the citation.
