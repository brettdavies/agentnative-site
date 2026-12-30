Audit your site at anc.dev: the audit is free, needs no account, and returns a scorecard with the fix for each check the
site fails.

[Audit your site](/audit?lane=web) by entering its domain. The audit takes a public site served over HTTPS. It never
sends a plaintext request, so a site whose root is http, or redirects to http, ends without a score, and it never
contacts a private or local host. An agent runs the same audit with the `audit_website` tool on the
[anc.dev MCP server](/mcp-docs).

## What the audit checks

The audit sends requests to your site from anc.dev and checks each answer. It installs nothing and crawls nothing. The
scorecard groups its checks into six areas:

- **Discoverability**: robots.txt, a sitemap, Link headers and `<link rel>` tags that point at your agent resources, DNS
  records for agent discovery, and what an unknown path returns.
- **Content for agents**: llms.txt, markdown for a client that asks for it, a meta description, JSON-LD, and HTML that
  reads without JavaScript.
- **Bot & crawl policy**: whether AI user agents reach your site, your robots.txt rules for AI crawlers, Content
  Signals, Web Bot Auth, and security.txt.
- **API**: an OpenAPI description, JSON Schemas, an API catalog, JSON error bodies, and rate-limit headers. These apply
  once the audit finds signs of an API.
- **MCP**: your MCP server and its server card. The audit finds the server through a card or at a common path, then
  sends it real requests on both protocol revisions, covering the handshake, the tool list, error codes for bad
  requests, CORS, and sign-in. WebMCP tools in your HTML count here too.
- **Agent discovery & auth**: an ARD manifest, an A2A agent card, agent skills, OAuth discovery, protected resource
  metadata, and auth.md.

A passing check means the audit saw the surface. It does not mean that agents use it or that every client accepts it.
[Pass rates](/pass-rates) lists every check under its guide, with the share of the curated web leaderboard that passes
it.

## Read the result

The scorecard leads with two scores:

- **Relative**, the headline: the points your site earned over the most it could earn on the checks that apply to it. A
  site that passes every check that applies to it scores 100%.
- **Global**: the points it earned over the maximum a single site could earn. It measures how much of the agent-facing
  surface your site offers at all.

Each row reads PASS, NONCOMPLIANT (it works but breaks a detail of its specification), BROKEN (present but invalid),
MISSING, or N/A, and ERROR or SKIP when the check did not finish. A row reads N/A (`n_a` in the JSON) when it holds no
score, and it names the reason, such as a site with no MCP server, an optional (MAY) surface that is not there, an MCP
endpoint that asks for a credential the audit does not hold, or a declared host the audit could not reach. An N/A row
leaves the relative score and stays in the global one, where it earns nothing. The three sign-in checks are the
exception: on an MCP server that does not ask for sign-in, they leave both scores.

The scorecard for [react.dev](/score/react.dev), scored on 2026-12-27, reads 79% relative and 22% global. react.dev
serves no MCP server and shows no API, so the MCP and API rows read N/A: they leave its relative score and hold its
global score down. The [methodology](/methodology#relative-and-global-scores) gives the full scoring rules.

## What to fix first

Each row carries a tier, and the tier sets its weight: 5 points for MUST, 3 for SHOULD, 1 for MAY.

1. Fix the MUST rows, then SHOULD, then MAY.
2. Within a tier, fix BROKEN rows first, then MISSING, then NONCOMPLIANT. A broken surface costs points, because it
   misleads an agent, a missing one earns nothing, and a noncompliant one already earns a quarter of its weight.

None of react.dev's MUST checks applies, so its first fixes are its MISSING SHOULD rows, such as serving markdown to a
client that asks for it.

Each failing row links its fix: what the check wants, an example, and a prompt to paste into your coding agent. With
JavaScript on, the result page also assembles the prompts for every MUST failure into one, with SHOULD and MAY rows as
an option. The [guides](/guides) group the fixes by topic, from [llms.txt](/guides/llms-txt) to
[your MCP server](/guides/mcp-server).

## Confirm the fix

Deploy the fix, then audit the site again and check that the row reads PASS. A result younger than 60 seconds is reused,
so wait a minute before you audit again. Fresh audits are rate limited.
