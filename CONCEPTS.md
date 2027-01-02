# Concepts

Shared domain vocabulary for this project — entities, named processes, and status concepts with project-specific
meaning. Seeded with core domain vocabulary, then accretes as ce-compound and ce-compound-refresh process learnings;
direct edits are fine. Glossary only, not a spec or catch-all.

## The standard

### anc

The agent-native compliance auditor: the `anc` CLI inspects a tool's command-line interface against the agent-native
principles and emits a scorecard. It is the engine behind both batch scoring and the live-scoring sandbox; this site is
its public registry and results surface. The CLI itself lives in a separate repository.

### Agent-native principle

One of the eight principles (P1 through P8) that define what makes a CLI usable by an AI agent rather than only a human:
non-interactive defaults, structured parseable output, progressive help discovery, fail-fast actionable errors, safe
retries with explicit mutation boundaries, composable predictable commands, bounded high-signal responses, and a
discoverable skill bundle. A scorecard asserts which principles a tool meets and at what score. The canonical principle
text is the spec in `src/data/spec/`, frozen at 0.8.0; site copy is written from it deliberately, not imported at
build time.

### Flag-name reading rule

The standard's rule for matching a flag named in a requirement against a tool's help: a single-dash spelling stands in
for the double-dash name only in a help that declares no double-dash names, and a single letter meets a requirement only
when its help definition states that requirement's meaning. Every **Agent-native principle** that names a flag is read
through it, and the site states it once and links to it from each principle rather than restating it per page.

### Reconciled spec version

The spec version the site's hand-written principle copy has been checked against, bullet by bullet, and brought in line
with; it is the version the footer and the social card claim. It moves only after that reconciliation, so it may trail
the spec version but never leads it, and it is independent of the spec version each
**Scorecard** records about the auditor that produced it.

### Badge

The agent-native badge a tool earns when its scorecard clears the credit-weighted pass threshold. It is the headline
compliance signal on a tool's scorecard and the mark a project displays to claim agent-native status. The threshold is a
scoring-policy value, not fixed in this glossary.

### Score floor

The one headline score a scorecard must reach for every decision that turns on a floor, held in `SCORE_FLOOR_PCT`
(`src/shared/score-floor.ts`) beside the predicate `clearsScoreFloor`. Its readers: the **Badge** copy and band color,
the leaderboard callout, whether an on-demand website result is indexed, whether a curated site's result follows its
link to the site, which website results the sitemap lists, and whether a scorecard carries a star rating. Each reader
adds its own conditions to the shared number, and a headline that is not a number never clears it. The CLI writes a
scorecard's `badge.eligible` against its own copy of the floor, which on-demand CLI indexing reads; a test holds that
copy, the floor in `src/data/spec/principles/scoring.md`, and the constant to one value.

## Visitor preference

### Visitor surface preference

The visitor's chosen lane, Website or CLI (`web` | `cli`), stored in `localStorage` under `anc-surface`. Web is the
default: with nothing stored, or with storage blocked, the website lane shows, with and without JavaScript. The one
writer is the Website|CLI segment on the homepage, the leaderboard, and the audit page: changing it records the choice
and swaps the panes in place, and visiting a page writes nothing. The WebMCP `set_surface` tool drives that segment on
the homepage and the audit page. All three pages open on the stored lane, except when the URL names a lane: a
`?lane=`, or `/cli`, the homepage with the CLI lane selected. The header's Leaderboards and Audit links each have one
destination, whatever is stored. With JavaScript off the segment still swaps panes through `:has()`, and nothing is
stored.

## Content surface

### Markdown twin

The markdown version of every content page, served at the same path with a `.md` suffix, under an explicit markdown
`Accept`, or when Accept is absent/`*/*` and the client is a markdown-eligible agent (for example curl). It opens with a
short frontmatter block (title, description, canonical URL) followed by the source body verbatim, with site-internal
links resolved to absolute URLs. The frontmatter-free body is what gets concatenated into `llms-full.txt`. It is the
agent-facing half of the site's dual-surface contract: one markdown source emits both an HTML page for browsers and this
twin for agents. HTML smokes must send `Accept: text/html`; bare curl is not a browser.

Because the twin's body is the source verbatim, only prose belongs in the content source. Interactive HTML that renders
correctly in the HTML page leaks dead controls into the twin, so browser widgets are declared in a build template and
substituted per surface rather than authored inline.

### Format-class edge cache

The skip-Worker cache in front of this Worker (Cloudflare Workers Caching), keyed on a tiny agent-vs-browser class plus
`Accept` for negotiated URLs. A HIT on those URLs must still show `Vary: Accept, User-Agent`. Exact User-Agent strings
are not the class; a gateway normalizes them before the cached entrypoint. Zone Cache Rules are a different cache and do
not skip this Worker.

### HIT-1d / HIT-min / MISS

The three classes the format-class edge cache sorts a negotiated page into. HIT-1d holds bake-at-build pages, curated
scorecard pages included, for about a day and starts empty on a new Worker version. HIT-min holds live pages (the
homepage, the leaderboard, live and website scorecards) for minutes, and browsers revalidate on every view. MISS is
never stored: error responses, the progress page, and a fetch made to bypass the cache.

A stored page can carry a Cache-Tag naming what it shows, and a purge by that tag evicts it early: a HIT-min page when
the data behind it is rewritten, a curated HIT-1d scorecard page when its social clip lands. Every purge draws on one
small account-wide purge budget, so purges are batched. Homepage HTML and homepage markdown share HIT-min because they
are one object that includes the live web pane.

## Audit funnel

### Target

The one noun both lanes take: the string a visitor or an agent submits to be audited, at most 128 characters.
Classification decides the lane from the shape alone, so nothing asks the reader which kind of thing they typed. A tool
name, an install command, or a GitHub URL classifies CLI, and a GitHub URL naming a branch classifies as its own
branch-scoped kind; a domain or a URL classifies website. The classifier returns the normalized form every later surface
keys on, or a rejection carrying both a reason and the sentence shown to the reader. Top-level page names are reserved
and a target can never shadow one. A branch name whose last path segment is `md`, `json` or `html` is refused, because
the result page's address reads that segment as the format.

### Progress page

`/scoring?target=<t>`, the single page both lanes run on. The Worker paints it from the target alone; the client owns
every state after that, spending a stashed admission token, probing without one, or waiting for the reader to press
Start, then rendering the stream and forwarding to the result. A result with no page of its own carries no
`scorecard_url` and renders inline on this page instead of forwarding, and a refresh in the same tab restores it. That
covers a website audit that saved no scorecard, a binary that shadows a curated slug, a binary the result route refuses,
and an errored live CLI run. With no target it serves a pointer to the audit page, and a refused target serves that
pointer with the reason. The page exists for one run, so it is neither cached at the edge nor indexed, and it never
loads the in-page tool script: a tool that could reach it could make it transact.

### Result envelope

The one object every result representation is built from, so a result page, its markdown twin, and its JSON cannot
disagree about what was scored. It names the lane, the tier it was served at, the target, the three representation URLs,
the freshness pair, the spec version it was scored under, and the scorecard itself. A curated registry result, a live
CLI result, and a website result each have their own builder, and all three produce this shape. Distinct from the
scorecard, which is the audit's own output and rides inside the envelope as a single field.

### Unsaved result

A result an audit hands back to its caller without storing a scorecard for it: a website run that did not follow the
hosts the site declares, a run a declared host's spent hourly budget held back, a CLI run that errored, or a binary name
no page can carry. It has no result page, markdown twin or JSON URL of its own, and its **Result envelope** carries no
refresh time, since no stored record backs one. The rendered page that stands in for those URLs is left out of a tool's
answer unless the caller asks for it, and a website answer says why the run was not saved. Distinct from a cache hit,
which serves a result already stored.

### Visitor-started audit

An audit run the site executes because a request asked for one: through the audit form, `score_cli`, or `audit_website`.
A request answered from an existing scorecard before a run starts is not one, nor is a request that attaches to a run
already in progress, nor a rescore, which is the site's own run. A visitor-started audit can still end on an existing
scorecard, when discovery resolves the target to one the site holds. On production each one emails the operator, up to a
daily cap.

### View tally

The site's two-day count of what the operator's daily summary reports: scorecard page views per scorecard and client
class, requests answered from an existing scorecard without a new run, the sitemap walks' requests, and the day's
visitor-started audits. A view is a `GET` that was answered with a scorecard page or its markdown twin; a request from
one of the site's own sitemap walks is not a view.

## Live scoring

### anc100

The curated registry of CLI tools used as the canonical scoring corpus. It is the source of truth for the leaderboard,
per-tool scorecard pages, and the live-scoring sandbox's install table. Each row is a registry entry. The name is fixed;
the actual count drifts above and below 100 as tools join and leave.

### Registry entry

A single row in the anc100 registry. Carries the tool's URL-safe name, the binary it installs, the install command, the
project's tier (workhorse, agent, or notable), the creator, and the audit profile that shapes how `anc audit` scores it.
Lookup is dual-keyed by name (URL slug) and by GitHub owner/repo.

### Tier

The registry classification of why a tool is in the corpus, independent of the score it earns: `workhorse` (ubiquitous
general-purpose tools), `agent` (tools built for or aimed at agents), or `notable` (included for other noteworthy
reasons). Set per registry entry. A **Result envelope** uses the same word for something else: which step answered the
request, such as the registry or a fresh run.

### Audit profile

A named scoring profile that adapts `anc audit` to a tool's interface style, so principles are applied appropriately
rather than uniformly (for example, a file-traversal utility versus a human-facing TUI). Set per registry entry; it
shapes which checks apply and how they weigh.

### Live-scoring sandbox

The system at `anc.dev` that accepts a user's install command, installs the named tool in an ephemeral container, runs
`anc audit` against the installed binary, and returns a scorecard. One container per scoring request — no shared state
across requests. The runtime is a Cloudflare Durable Object pool fronted by a Worker that resolves the input to an
install spec before dispatching to the container.

### Score (verb) / Scoring

Producing a scorecard by running `anc audit` against a tool. Score happens at two scales: batch scoring (the build-time
pipeline that scores the whole anc100 list once per release) and live scoring (per-request, on user input, in the
live-scoring sandbox).

### Scorecard

The structured JSON `anc audit` produces for a single tool, asserting which of the 8 agent-native principles the tool's
CLI meets and at what score. Each principle has weighted checks; the badge surfaces the percentage pass rate. Committed
scorecards ship with the site; live-scoring scorecards stream back to the user and are kept in the **Live cache**.

### Live cache

Where the **Live-scoring sandbox** keeps the scorecards it produces, so a repeat request for the same **Target** returns
the stored **Scorecard** without running the sandbox again. A branch-scoped target's entry is a snapshot for its result
page; a new request for it always runs the sandbox.

An entry is keyed by the target and the spec version the site was built with, not by the anc version that wrote it, so
an anc upgrade that leaves the spec version alone keeps serving results the earlier anc wrote until they expire. Entries
expire a fixed time after they are written, and a hit does not extend one. A **Registry entry** that carries a committed
scorecard wins over the live cache. The MCP audit tool reports a cache hit as its own source, distinct from a fresh
audit and from a registry scorecard. Only staging lets an MCP audit skip the cache; on any environment, a re-audit from
a result page skips it and runs the sandbox.

### Install spec

The resolved, executable form of a user's input after the Worker's resolution layer runs. Names a package manager, a
package or URL, and the binary the post-install check verifies on `PATH`. The Durable Object only ever sees an install
spec, never the raw user input.

### Bounce

A live-scoring outcome where the request ends without a scorecard and the user gets an explanation panel instead: the
input never resolved to an installable tool, the resolved install produced no binary, or the install itself failed. A
bounce is a first-class result, not an error page; each bounce class carries its own headline, guidance, and, when there
is failure output worth surfacing, the truncated stderr so the user can see why. Distinct from a scoring error (the
pipeline broke) and from a low score (the pipeline finished).

## Web audit

### Web audit

The in-Worker website agent-readiness audit: registry-driven network probes (HTTP requests, a JSON-RPC handshake, a CORS
preflight, DNS-over-HTTPS lookups) of a site's agent-facing surfaces, streamed check-by-check and cached as a web
scorecard at a shareable per-domain page. There is no crawler; every check is a bounded probe.

### Web scorecard

The structured JSON a web audit produces. Distinct from the CLI scorecard and versioned by its own schema: it carries
the two scores (relative and global), per-category rollups, and per-check rows with tri-state outcomes and the reason a
row is not applicable; every serving surface (result page, markdown twin, MCP tools) attaches remediation pointers to
non-passing rows.

### Antecedent

The runtime gate deciding whether a web-audit check applies to a site. Resolved from the declared site type, MCP
discovery, the canonical root fetch, or another check's probe result — never a fresh fetch. An unmet antecedent makes
the check not applicable (excluded from the relative score, still in the global denominator), which is different from
the check failing.

### Site type

The caller-declared scope of a web audit: a content site or an API/application. Checks outside the declared type are not
applicable; declaring nothing runs everything, and MCP surfaces are auto-detected from discovery regardless of the
declaration.

### Tri-state outcome

The web audit's distinction for a probed surface that does not pass: absent (not there), broken (present but invalid),
noncompliant (usable by an agent but violating a spec detail), or not applicable. Noncompliant earns a quarter of a
pass's credit, so showing an imperfect surface beats withdrawing it. Broken is priced worse than absent because a
malformed surface actively misleads agents; an optional surface that is absent counts as not applicable, never as a
miss.

### Relative score / Global score

The two scores one web-audit run produces, each covering what an agent at the audit's vantage can verify. Relative (the
headline) measures the site against only the checks that apply to it, so a site perfect for its type approaches the
maximum; the web leaderboard ranks by it. Global measures the same outcomes against the most a single site could earn:
every check in the registry outside a group of alternatives, not-applicable ones included, plus each alternative design
the site presents, or the largest when it presents none. A check the audit could not reach (sign-in blocked it, or a
host is private or unreachable) earns nothing, is excluded from relative, and stays in global; a check the audit reached
scores on the answer it got, so a lane a server refuses without asking for sign-in reads as it does on an open server.
Alternatives are designs, never access limits: the only group is MCP access, whose sign-in checks count for a site that
presents the protected design (a token-less handshake, or the request that found the endpoint when neither handshake
drew a 401 or a result, drew a 401 its RFC 9728 metadata backs) or one with no MCP endpoint. Exposing and nailing more
surfaces scores higher, and global breaks ties between equal relative scores on the board.

### Vantage

What a web audit could reach and whether a request carried a credential, recorded on every web scorecard: public (a
target on the public internet, from anc.dev or an `anc web` run) or local (an `anc web` run against a target on the
runner's own network), with an `anc web` request optionally carrying a credential to the audited MCP endpoint. A score
covers what an agent at that vantage can verify, and the public board lists anc.dev's own audits only.

### Guide

A topic page that answers the one question a site owner or tool builder asks, such as how to allow or block AI crawlers,
and links the pages that carry the answer. A web guide groups web-audit checks and links the **Fix skill** page of each,
except a guide that walks the audit as a whole, which holds none; every live check belongs to exactly one web guide, so
the guides together cover the whole audit and no check is explained twice, and a check listed in none or in two fails
the build. The CLI guide holds no checks: it walks the CLI standard's principles in the order a tool is built.

### Fix skill

The per-check remediation page for a web-audit check, served at a content URL with a markdown twin and listed as a
pointer entry in the agent-skills discovery index. Scorecard remediation prompts point agents at it as the durable
how-to-fix reference.

### Assemble prompt

The `/web/<domain>` HTML widget that concatenates those per-check prompts for failed rows. Default selection is MUST
failures (`broken` or `absent`); SHOULD and MAY are independent opt-ins, and an empty MUST set does not pull them in. It
mounts in the browser only, so the markdown twin keeps per-check fenced prompts and no-JS HTML has no dead controls.

### Leaderboard aggregate

The precomputed board object the homepage web pane, the MCP board listing, and the curated view at `/scorecards` all
read: a ranked full board plus a top-N frontpage slice, rebuilt from the per-domain web scorecards. It keeps those
surfaces in agreement, so a fresh audit cannot leave one showing a different score than another. When it is absent (a
fresh deploy, or a spec-version change that rotates every cached key) the surfaces that depend on it render a
scoring-in-progress state until the next rescore rebuilds it.

### Board view

The two ways the website board at `/scorecards` (and its markdown twin) renders the ranked list: the curated view shows
only the leaderboard aggregate's registry-seeded rows; the all view, the default, adds the non-expired, public-vantage
audits of user-submitted sites that opted in to public listing, read live rather than from the aggregate. The MCP board
listing offers both views, defaults to curated, and caps the user-submitted rows at 100. The homepage pane is curated
only.

### Public listing

A per-domain, submitter-set boolean stored on a web-audit envelope and mirrored into the R2 board metadata, recording
whether the submitter consents to that domain appearing on public board-listing surfaces. A curated (seeded) domain is
always listed: a request to leave it unlisted stores it listed, and every result reports it listed. For any other domain
an explicit value takes effect, an omitted value never erases a previously stored choice, and only the domain's
first-ever audit defaults it to unlisted. The entry form sends a value only when the visitor's box says one, so an
untouched box omits it. Because the flag is out-of-band state relative to an audit's own inputs, every write path capable
of rewriting a domain's stored audit, a fresh submission, a flag-only patch, a scheduled rescore, or a
registry-fingerprint reflow, must explicitly resolve and carry it forward, or it silently reverts to the default.

### Staleness window

More than one independent threshold gates behavior from the same web-audit freshness stamp, and they must not be
conflated. One controls whether an on-demand request serves the cached result or falls through to a fresh audit; a
separate one controls how long an unseeded entry stays visible before it ages off the board's display, even though the
underlying cached record persists. The two are tuned independently for different jobs, and a write path that restamps
freshness for an unrelated reason resets both at once, whether or not that is intended. Distinct from the cadence a Web
rescore batch uses to decide which curated domains are due for re-audit, a third, separately-tuned window. A fourth
bounds how long a saved result stands in place of a re-audit that a declared domain's spent hourly budget limited; past
it, that re-audit replaces the result as any audit would.

### Web rescore

The batch process that re-audits the curated board domains that are due (never audited, not audited within the batch's
rotation window, or scored under another registry; all of them after a registry or follow-switch change) and rebuilds
the leaderboard aggregate. It takes them in rounds of up to 20, starting with the oldest, and rebuilds after each round
until every due domain has had one attempt. It runs on a weekly schedule and after each deploy; only one batch runs at a
time, so overlapping triggers coalesce rather than double-spending the audit budget. It is what keeps the board's live
scores fresh without committing any scorecard snapshots. Distinct from an on-demand audit of a single domain, which
caches its own result without starting a batch.

### Site fold

A bare host and its `www.` host treated as one audited site because the first redirect from either root lands on the
other. The audit resolves the pair before it probes, checks the host the redirect lands on, and stores one scorecard
under the bare host with both hosts in `site_hosts`; `/score/www.<domain>` then answers a 301 to the bare host's page. A
`www.` host with no such redirect is its own site. Distinct from a declared host, which is a different site the audited
site names.

### Declared host

A host the entry site names in one of its own machine-readable surfaces: the MCP server card's remote or transport URL,
an api-catalog anchor, the catalog's service-desc target, or RFC 9728 protected-resource metadata. The target of a
redirect to another origin, answered to a discovery POST on one of the entry site's own MCP paths, is a declared host
too, and the POST is never re-sent there. A declared host is evaluated for the entry site's scorecard and never receives
a scorecard of its own from that audit.

### Follow phase

The bounded slice of a web audit, after MCP discovery and before wave 1, in which declared hosts are fetched: documents
by GET through the public-URL guard, one hop from the entry origin, under a wall-clock budget and per-audit caps on
distinct hosts and requests. Exhaustion resolves dependent rows to not-applicable and never marks the audit incomplete.

### Reciprocity

The proof required before the audit sends an MCP wire probe to a declared host off the entry origin: an artifact the
endpoint's own host publishes naming that exact endpoint, either a SEP-2127 card at `<endpoint>/server-card`, an entry
in that host's own ARD manifest (at `/.well-known/ard.json`, or at the legacy `/.well-known/ai-catalog.json` when the
first holds none), or RFC 9728 protected-resource metadata whose `resource` is the endpoint. A 405, an `Allow` header,
or a JSON-RPC envelope admits nothing, since any POST-only route answers that way. Every failure mode collapses into one
outcome, reciprocity refused, so a caller cannot distinguish them.

### Endpoint of record

The one MCP endpoint a web audit evaluates: the entry origin's own endpoint when it has one, otherwise the first
followed remote. Other remotes are recorded in the declared-hosts trail as not followed.

### Declared-hosts trail

The scorecard's top-level list of declared URLs and each one's outcome: followed, reciprocity refused, not followed,
blocked, unreachable, or budget exceeded. Every entry the audit followed or requested, or that a result row can name, is
kept, plus at most five others; `declared_hosts_omitted` counts the rest. It is the reader's explanation for why an
entry site carries rows evaluated at another host.

### Registry fingerprint

The hash of the normalized web-audit registry, minus its site-only fields, together with the follow policy version. The
rescore Workflow compares it, and the follow kill-switch state it records beside it, against the values it stored on its
last run to decide whether the curated seeds must reflow. The switch stays out of the hash, so staging and production
agree on the fingerprint. Its first 12 characters are stamped on each saved scorecard as the registry it was scored
under. When that stamp differs from the current one or is missing, web result responses (`/score/<target>/json`,
`POST /api/score`, `get_website_audit`, `audit_website`) and `list_website_audits` rows carry `registry_outdated: true`,
a flag computed on each read and never stored, and the result page and website board say the same in words.

### Watched source

An entry in the standards manifest: an external specification artifact the registry relies on, with its stability tier,
source type, pinned value, and canonicalization rule. The scheduled spec-drift poll compares each watched source against
its pin and opens one issue per drifted source.

## Social cards

### Curated pass

The batch that asks for a scorecard clip for every curated CLI card and every seeded website card whose clip is missing
or stale. It runs after each deploy and on the weekly schedule, because curated cards change with a deploy or age out
without an audit to ask for them; live audits ask for their own clips as they finish. While the og:video switch is off
the pass asks for nothing and still reports success, so turning the switch on is followed by running the pass by hand.

## Agent discovery

### MCP endpoint

The site's Model Context Protocol server at `/mcp`: a streamable-HTTP, JSON-RPC surface that exposes the anc100 registry
and scoring tools to agents. GET returns 405 Method Not Allowed (`Allow: POST`) for every Accept value. The endpoint
description is `/mcp-docs`. POST carries JSON-RPC. Unauthenticated by design, because the catalog is public.

### MCP era

Which of two protocol generations a single `POST /mcp` request belongs to, `legacy` or `modern`. The server classifies
every request on arrival and carries that classification through the rate-limit key, the legacy kill switch, and the
`mcp.request` log line, so era is the axis operators group by when judging whether the legacy lane can be retired. Era
is a property of the request, not of the client or the connection: one agent can send both.

### Legacy lane

The era path for clients that open with an `initialize` handshake rather than the modern request headers. The server
answers statelessly, with no session to resume. `MCP_LEGACY_ENABLED` gates this lane alone: set to `false`, a legacy-era
request is rejected with JSON-RPC `-32022` naming the served revision under `data.supported`, and the modern lane keeps
serving. The lane is scheduled for sunset, so its traffic share and its top client names are the evidence that decision
rests on.

### Modern lane

The era path for clients that skip the handshake and address the server directly, carrying the protocol revision in an
`MCP-Protocol-Version` header, the operation in `Mcp-Method`, and client capabilities in `_meta` inside JSON-RPC params.
Two behaviors exist only here: a rate-limit key narrows to the named tool when `Mcp-Name` identifies a registered one,
and list and read results carry the server's cache hints (`ttlMs`, `cacheScope`). Nothing publishes a list change, so
list freshness rides the hints: five minutes for the three list methods, one hour for resource reads. This is the lane
the site's declared spec revision describes.

### MCP server card

The machine-readable descriptor of the MCP endpoint, following the SEP-2127 shape: a static document naming the server
in reverse-DNS form, its title, description, and version, and its one `streamable-http` remote, the MCP endpoint. It is
served at `<endpoint>/server-card` (`/mcp/server-card`, the location SEP-2127 reserves) as
`application/mcp-server-card+json`, and the ARD manifest at `/.well-known/ard.json` lists it, which is how a client
finds it without guessing. It describes identity and connection only; the server's tools and resources stay subject to
runtime listing. The card validates against the vendored extension schema. Its version matches the `serverInfo` the
endpoint reports, and its name is that server name under the reverse-DNS namespace of the canonical host (`dev.anc/anc`
for `serverInfo.name` `anc`). The SEP-1649 card at `/.well-known/mcp/server-card.json` is superseded by it and is still
served, carrying the protocol revision, the transport, the no-authentication declaration, and the capabilities object
the handshake reports on both lanes (no list-change notifications, no prompts); the legacy alias paths permanently
redirect to that path.

### Discovery surface

Any machine-readable endpoint that lets an agent find and use the MCP endpoint without reading the HTML site: the MCP
server card and the ARD manifest that lists it, the RFC 9727 api-catalog, the agent-skills index, and the AI-signal
lines in `robots.txt` / `ai.txt`. The family is served by the Worker and is the agent-facing twin of the human
navigation; every entry points at the same MCP endpoint, so drift between them breaks discoverability. DNS-AID is the
DNS-layer counterpart, discoverable before any HTTP fetch.

### DNS-AID

The DNS-layer member of the agent-discovery family: `SVCB` records published under the domain's `_agents` namespace that
point an agent at the MCP endpoint's host, port, and protocol over DNS, so a resolver-only client finds the service
without an HTTP fetch. The records carry connectivity only (host, port, ALPN), not the endpoint path; the path still
comes from the MCP server card. Unlike the Worker-served discovery surfaces, these live in the zone's DNS, are validated
over DNS-over-HTTPS, and are signed with DNSSEC.

### Origin rewrite

The Worker behavior of rewriting absolute URLs in a discovery surface to the inbound request's origin at serve time, so
staging and local previews return self-consistent URLs (their own host) instead of the production host baked in at
build. Every origin-aware surface must go through the one shared rewrite path; a surface served as a verbatim static
asset silently skips it and reports the wrong origin.

## Telemetry

### Client class

The closed taxonomy classifying every visitor for telemetry: browser, ai-fetcher, ai-crawler, search-crawler,
cli-client, or unknown. Derived at the gateway from the original User-Agent before normalization deletes or rewrites it,
and carried on page-serving records; agent identity comes from the taxonomy's own table, never from stored User-Agent
text. Distinct from the markdown-eligibility class the format-class edge cache keys on — that class routes content, this
one describes the audience, and their token lists differ deliberately.

### Delivery surface

The channel a response reaches a visitor through: the HTML page, the markdown twin, or the MCP endpoint. Telemetry
groups consumption share by this axis. Distinct from the visitor surface preference, which is a stored CLI-vs-Website
leaderboard choice, not a channel.

### Co-browsing

A human and an agent sharing one browsing session, as with WebMCP-style in-page tools. The agent side generates no
origin traffic of its own, so co-browsing is invisible to server-side telemetry; what the client layer can observe is
established by measurement before any backend consumes it.

### Telemetry lake

The permanent, open-format store of the site's raw telemetry events: Workers trace events delivered through a managed
export chain into Apache Iceberg tables on the site's own R2 bucket, queried through the Basin SQL editor. It is the
only layer that can answer months-horizon questions; the live Workers Logs window and the coarse zone rollups sit in
front of it with platform-capped retention.

## Releases

### Release overlay

How the site ships: a release branch is cut from main, takes dev's whole tree at one dev commit, drops the paths that
never ship and any feature held back from that release, and merges to main as one squash commit. Main and dev share no
recent history, so the overlay asserts the end state instead of merging. A file that exists only on main is deleted by
the next overlay unless it was synced back to dev after its release, which is why the changelog has to reach dev.

### Image promotion

The release step that moves production's live-scoring container to the image staging already runs. Staging's image pin
advances first and soaks; the release that ships the change adds one commit to its **Release overlay** pointing
production's pin at the same image, and checks on a release refuse two pins that name different images. A low-risk image
change may move both pins together in one change instead. The promoted pin reaches dev after the release like any other
change made only on main, or the next overlay carries the old pin back.

A promotion that changes the anc version but not the spec version leaves the **Live cache** holding results the earlier
anc wrote, so showing that the promoted image runs needs a target the cache does not hold, or a re-audit.

### Deploy stamp

The site's release version, `<base>.<epoch>-g<sha7>`: a major.minor base that only a maintainer raises, the committer
time of the dev commit the release overlay ships, and that commit's short hash. The same commit always yields the same
stamp, and a stamp that would not sort above every earlier release is refused. Each release carries it in its tag,
branch name, GitHub Release, and changelog heading; no page displays it, and the footer keeps showing the spec version.

A stamp names a commit, so it holds only when the release's tree is that commit's: every step of the cut reads the one
recorded commit, never dev's current tip.

### Retired path

A URL the site once served that now answers the site's 404 or a permanent redirect to its replacement, never a 200; the
release's retired gate checks each listed path, and one sample of each family rule, against the live edge. A rule that
retires a whole family of paths answers 301 for members and 404 for the rest.
