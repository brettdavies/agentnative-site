# What does anc.dev collect from a visit?

anc.dev derives a closed set of fields from each request, such as the path and a client class, and stores no IP address
or raw User-Agent string. This page states what the site derives from a visit, what it never stores, and how long it
keeps each kind of record. It is the upper bound of what the site collects.

## What the site derives from a visit

For every request, whoever or whatever sent it, the site derives at most:

- the path requested and the surface that served it (HTML page, markdown twin, or [MCP](/mcp-docs)), and for an audit
  request, whether it came from the site's own audit page or from another client
- the response status, latency, and cache state
- a client class from a closed taxonomy: a human browser, or one of four automated classes (AI fetcher, AI crawler,
  search crawler, CLI client)

For browser visitors the site also derives the browser family, its version truncated to major.minor, the rendering
engine, and the operating system. For automated clients it derives the product name of the tool.

Requests arriving close together may share a journey key so the site can see which pages a single visit touched. The key
exists only within that window: it is not stored in a cookie, is derived from nothing persistent, and cannot be
reconstructed after the window closes.

## Client addresses and User-Agent strings

No telemetry record the site writes, and no record it exports anywhere, contains a client IP address or a raw User-Agent
string. Both are read in the moment to derive the fields above, then discarded.

No record the site writes, and no rate-limit key or hourly window, holds a client IP address. The platform's per-IP
rate-limit bindings and the hourly windows kept in Workers KV are keyed on an HMAC-SHA-256 of the address under a secret
only the site holds, so one caller's requests are still counted together. Each counter expires within two hours, and the
site uses it for nothing but enforcing its limits.

## How long records are kept

Every telemetry record the site keeps lives in one of six retention tiers, all on the site's hosting platform
(Cloudflare), except the operator emails described under [Email to the operator](#email-to-the-operator), which stay in
the operator's mailbox until the operator deletes them. No third-party analytics infrastructure is involved.

- **View tally, 2 days.** Counts for the current and previous day (UTC), kept only to build the operator's daily summary
  and to hold the audit emails to their daily limit: each audit a visitor started, per target (the audited site or tool,
  or the text typed when no scorecard was saved, cut to 128 characters), kind of audit, surface (the site's audit page,
  its HTTP API, or MCP) and result; how many audits the day has counted against the audit-email limit; scorecard page
  views per scorecard and client class; audit requests answered from an existing scorecard, per kind of audit and
  surface; and scorecard requests per site sitemap check. Older counts are deleted at the next count or the next daily
  summary, whichever comes first.
- **Agent-resource counts, 90 days.** How often the site's agent-facing resources are requested: `/llms.txt`,
  `/llms-full.txt`, anything served as markdown, the MCP server cards, and [MCP](/mcp-docs) calls. One count per day
  (UTC), resource, client class, and product name of an automated client. A count holds no address, no path, and no
  User-Agent text. Requests from the site's own tools that name themselves in their User-Agent are not counted, nor is
  the web audit's AI-fetcher probe. Counts older than 90 days are deleted at the next count.
- **Live tier, 7 days.** Raw operational events for day-to-day monitoring. The platform caps this window at seven days.
- **Zone tier, 90 days.** Daily rollups: coarse aggregates, no per-request rows.
- **Audit analytics tier, 3 months.** One row per command-line tool audit requested through the site's audit form or its
  endpoint: the kind of input, the package manager, the tool name, whether the registry, the cache or a fresh audit
  answered, the error code when there is one, timings, and the response status. The platform caps this window at three
  months.
- **Archive tier, indefinite.** Trace events in an open format, in storage the operator controls. Collection begins on
  the date the operator enables the tier's export. Each event holds only these platform fields: its time
  (`EventTimestampMs`), type (`EventType`), and outcome (`Outcome`); the script's name (`ScriptName`) and version
  (`ScriptVersion`); and the exception (`Exceptions`) and log (`Logs`) records the site's own code produces, which carry
  no client IP address or raw User-Agent string but can hold text a visitor typed as an audit target, up to 128
  characters. The tier has no fixed expiry; records stay until the operator deletes them.

## What the operator can and cannot do

The operator can query trends and shares across the retained records: which client classes visit, which surfaces they
use, how pages perform.

The operator cannot link a visit in one window to a visit in another. No persistent identifier exists in any record, and
journey keys cannot be recovered once their window closes. Cross-window linkage is deliberately given up in the design.

## Email to the operator

The site emails the operator through Cloudflare's email service, to a mailbox at the operator's email provider, outside
Cloudflare, where messages stay until the operator deletes them. An audit email goes out for each audit a visitor starts,
up to a daily limit. It names the audited site or tool, with links to its scorecard and to the site or the tool's source,
its score, when the audit ran, whether the result was fresh or cached, whether it came from the site's audit page, its
HTTP API, or the MCP server, the client class and tool name the site derives for every request, and the MCP client's
self-reported tool name when the request carries one. An audit that did not complete also carries the reason the site
returned for it: an error message or, when an install failed, up to 200 characters of the installer's or package
manager's output. The site also emails the operator when an audit fails or a monitoring check finds a problem; those
messages name what failed and, for an audit, its target. A daily summary opens with the previous day's totals. It then
lists each audit a visitor started, with the audited site or tool, its kind, the surface it came through, its result,
and links to its scorecard and to the site or the tool's source; the audit requests answered from an existing scorecard
without a new audit, which send no email, per kind of audit and surface; the scorecard page views per scorecard and
client class, each with a link to the scorecard; the requests for the agent-facing resources per resource and client
class; and the scorecard requests made by the site's own sitemap checks, which name themselves in their User-Agent and
are counted apart from views. No email contains a visitor's IP address, a User-Agent string, or any identifier that
links one visit to another.

## What an MCP tool call stores

A tool that only reads, such as `get_scorecard` or `list_tools`, stores nothing from the call beyond its place in the
rate-limit counters, one unit in the daily count of MCP calls described under
[How long records are kept](#how-long-records-are-kept), and the request log line below. A call that runs an audit,
`score_cli` or `audit_website`, stores the target it names and the resulting scorecard, which is public at its URL. It is
also counted in the view tally and sent to the operator as an audit email, as described under
[How long records are kept](#how-long-records-are-kept) and [Email to the operator](#email-to-the-operator).

Every call writes one request log line: the protocol era, the method, the name of the tool or resource the call
addresses, the client's self-reported name and protocol version, the host, the response format, the outcome, the error
code when there is one, whether the request came from a listed browser origin, and a coarse timing. The line carries no
IP address and no tool result. A tool call's line names no target. A read of a templated resource names the resource,
which can be a scorecard's binary.

## The performance beacon

Pages served to browsers load the Cloudflare Web Analytics beacon, which measures page views and Core Web Vitals. The
beacon is cookie-free. Through it Cloudflare collects the page URL, performance timings, and the browser type. It sets no
cookies and does no cross-site tracking.

## Who is responsible

The site is operated by Brett Davies, who is the data controller for the processing described on this page; the address
to write to is support@anc.dev. The lawful basis is legitimate interest: operating the site and measuring, in aggregate,
how it is used. Cloudflare processes all traffic as the hosting platform under its standard data processing addendum,
with its EU-approved safeguards covering international transfers. The operator's email provider receives and stores the
operator emails described under [Email to the operator](#email-to-the-operator).

Requests that require identifying you, such as access or erasure, cannot be honored: nothing the site retains identifies
you, so there is no record to look up.

## What gets published

Any statistic the site publishes is a share or a percentage, never a raw count.

This page tracks what the site actually does: when collection changes, the page changes with it, without intentional
lag, though the posture itself may evolve. It is verifiable against the telemetry code in the site's
[public repository](https://github.com/brettdavies/agentnative-site/tree/main/src/worker); every record the site writes
flows through that code.
