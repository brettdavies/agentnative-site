# Agent Instructions

The agentnative spec site. This file is for any agent (Claude Code or otherwise) opening this repo fresh.

## Project

anc.dev helps a web or API developer make a site work for agents: it audits the site, explains each check, and gives the
fix. The CLI standard, the 8 principles for CLI tools that agents operate, is a second track, and
`brettdavies/agentnative-cli` (`anc`) measures it. Wherever a surface names both websites and CLIs, websites come first.
[`docs/research/VOICE.md`](docs/research/VOICE.md) assigns each page its register.

## Authoritative scope

The scope for v0 is decided and lives in:

- `~/.gstack/projects/brettdavies-agentnative-site/ceo-plans/2026-04-13-spec-site.md`: approved scope, gaps to close,
  deployment ordering, test plan. Read this before making scope choices.
- `docs/TODOS.md`: deferred work for later phases (live scorecard embed, versioned spec, community PR flow,
  `--agent-caps` docs, davies.fyi cross-link).
- `src/data/spec/`: the spec's home, frozen at 0.8.0. Contains `VERSION` (the spec version, `0.8.0`; exported as
  `SPEC_VERSION` from `src/build/util.mjs`, rendered on no page, and a data field on `/api/score` and
  `/api/web-audit/version`), `CHANGELOG.md`, `principles/p*-*.md` (machine-readable frontmatter, NOT consumed by site
  rendering), `principles/scoring.md`, `principles/flag-names.md`, and a README note. No spec version follows 0.8.0 and
  no change to spec text lands, so never edit these files to match the site. The site's principle copy in
  `content/principles/` is written **manually** from them: no build-time import, no live link. When you write or edit
  site copy, read the relevant `src/data/spec/principles/p<n>-*.md` file first. The two coexist intentionally, because
  they serve different audiences (humans vs machines) and the copy's reconciliation is a deliberate editorial act, not a
  derivation.
- `content/principles/VERSION`: the spec version the site's PROSE has been **reconciled to**. Exported as
  `SITE_SPEC_VERSION` from `src/build/util.mjs` and rendered in the site footer. Bumped MANUALLY by the contributor who
  reconciles `content/principles/p*-*.md` against `src/data/spec/`, because bumping before reconciliation lies to
  visitors about site currency. Never above `SPEC_VERSION`; a lag is honest. The OG card renders the same value;
  regenerate `public/og-image.png` with `bun run og` after a bump. The badge SVGs use a different source (each
  scorecard's own `spec_version` field). Three sources for three different events (spec / score / reconcile).
- Folder contents in [`src/data/spec/README.md`](src/data/spec/README.md); the version table and the cross-repo sync map
  in [`scripts/SYNCS.md`](scripts/SYNCS.md); cross-repo version model at
  [`docs/solutions/best-practices/agentnative-version-model-2026-05-01.md`](docs/solutions/best-practices/agentnative-version-model-2026-05-01.md);
  governing pattern at
  [`docs/solutions/best-practices/cross-repo-artifact-consumption-static-sites-2026-04-21.md`](docs/solutions/best-practices/cross-repo-artifact-consumption-static-sites-2026-04-21.md).

## Thesis

This is the first proof-of-concept for an **agent-native documentation surface**. The CLI tool eats its own dog food at
the CLI layer; the spec site eats its own dog food at the documentation layer via markdown-first authoring, implicit
`.md` URLs, `Accept: text/markdown` content negotiation, `llms.txt` + `llms-full.txt`, Schema.org JSON-LD, stable
anchors, and semantic HTML. Keep this framing in every decision.

## Structure

- `index.html`: the homepage, with the CLI principles in its `#principles` section
- `/fix/<id>`: one page per web-audit check (HTML + `.md` twin), built from `src/data/web-audit/remediation.yaml`: the
  check's question, the answer, the fix, an example, how to verify, and a copy-paste prompt. The `goal`, `fix`, and
  `resources` of the same entry reach `get_web_remediation`, `audit_website` rows, the result page, and WebMCP
- `/guides`, `/guides/<slug>`: topic guides over the web-audit checks, each check in exactly one guide;
  `/guides/website-readiness` holds none, and `/guides/cli` is the CLI standard's home
- `/agent-traffic`: each client class's and agent's share of the requests for the agent-facing resources, over complete
  UTC days (at most the latest 30, from the day after counting began; a resource kind under 15 requests reports none). A
  built page whose one `{{AGENT_TRAFFIC}}` placeholder the Worker fills from the `agent-resource` counts
  (`src/worker/agent-traffic.ts`), in the page and in its twin. A filled page is stored for a day under the
  `agent-traffic` cache tag, which the 06:00 cron purges; a counter that cannot be read serves "Figures are unavailable
  right now" with `no-store`
- `/pass-rates`: each web-audit check's pass rate over the curated web leaderboard, from the committed snapshot
  `src/data/web-audit/pass-rates.json`, which `bun scripts/web-audit/pass-rates.ts` rewrites in a
  `fix/pass-rates-<date>` PR before each release (`RELEASES.md`). The guides' check lists and the fix pages print the
  same rates, so the snapshot is one source and `src/shared/pass-rate.ts` the one formatter. Figures are percentages,
  never counts
- `/audit`: usage for the `anc` CLI (flags, output shapes, audit-ID conventions)
- `/install`: human-facing install page for the `agentnative` CLI itself (HTML + markdown twin only, no JSON manifest;
  `brew`, `cargo`, and platform archives, sourced from `content/install.md`)
- `/about`: attribution, versioning, credits (subtle: the site does not lead with Brett's name)
- `/skill`: human-facing install page for the `agent-native-cli` skill (rendered HTML; mixed-register prose +
  `anc skill install <host>`, a manual download-and-verify install, and the `npx skills add` line)
- `/skill.json`: canonical machine-primary skill record. Same data, agent-readable. `Content-Type: application/json`,
  `X-Robots-Tag: noindex`. `/skill`, `/skill.json`, the agent-skills index entry, and the archive derive from one
  record, built from `skill/agent-native-cli/` (the skill's files, in this repo) and `src/data/skill/skill.json` (its
  stable fields); full surface contract in `DESIGN.md` §3.9
- `/.well-known/agent-skills/agent-native-cli/<version>.tar.gz` and
  `/.well-known/agent-skills/agent-native-cli/VERSION`: the hosted package (a deterministic archive, its digest in the
  record) and the one-line version pointer the skill's `bin/check-update` reads. A PR that changes the package bumps
  `skill/agent-native-cli/VERSION`; `RELEASES.md` § Skill releases holds the contract
- `/api/web-audit/version`: JSON signal (GET and HEAD) a client with a vendored web-audit contract compares against:
  `spec_version`, `registry_fingerprint` (the 12-character prefix scorecards record), `contract_fingerprint` (the
  vendoring contract's `build/FINGERPRINT`, which moves with anything the CLI mirrors except prose),
  `web_schema_version`. Fixed for a given Worker version; HIT-1d, `X-Robots-Tag: noindex`, no `.md` twin
- `content/*.md`: markdown source of truth for every page (principle files, check, about, index)
- Cloudflare Worker: routes requests. `.md` suffix OR `Accept: text/markdown` returns raw markdown source; otherwise
  returns HTML rendered from the same markdown via CommonMark
- **Interactive widgets never live in `content/*.md`.** The `.md` twin (behind a title/description/url frontmatter
  block) and `llms-full.txt` both carry the markdown source's body verbatim, so a raw `<form>`, `<input>`, or `<button>`
  leaks dead controls into the agent-facing surface. A page that needs a browser widget declares a `widget` slot in
  `src/build/07-subpages.mjs` (a `{{PLACEHOLDER}}` that renders as HTML in the page and as a prose pointer in the twin);
  the homepage form lives the same way in `src/build/06-homepage.mjs`. Content markdown stays prose. Enforced by
  `tests/content-no-form-widgets.test.ts` and the `scripts/hooks/pre-commit` widget guard.
- `/llms.txt`, `/llms-full.txt`: llmstxt.org convention (summary index + full concatenated spec)
- `/mcp`: streamable HTTP Model Context Protocol server. Client skill in [`content/mcp-skill.md`](content/mcp-skill.md);
  SEP-2127 server card at `/mcp/server-card`, listed in the ARD manifest at `/.well-known/ard.json`; superseded SEP-1649
  card at `/.well-known/mcp/server-card.json` (legacy aliases `/.well-known/mcp`, `/mcp.json`, `/.well-known/mcp.json`);
  HTML + `.md` twin at `/mcp-skill`
- `/sitemap.xml`, `/robots.txt`: hygiene
- `public/og-image.png`: 1200x630 designed social preview

Plain HTML + minimal CSS + small Worker script. No frontend framework, no build pipeline beyond the Worker's CommonMark
render step. Deploy via `wrangler`.

## MCP server

`POST https://anc.dev/mcp` exposes the catalog over a streamable HTTP MCP server on spec revision `2026-07-28`, with SDK
v2 dual-stack support for legacy (`initialize` → `tools/call`) and modern (SEP-2243 headers + `_meta` in params, no
`initialize`) clients on one endpoint. `GET /mcp` returns 405 (`Allow: POST`, `Cache-Control: no-store`, a
`rel="service-doc"` link to `/mcp-docs`) for every Accept value, and `/mcp/` is a 308 to `/mcp` for every method but
OPTIONS; the endpoint description is [`content/mcp-docs.md`](content/mcp-docs.md) (served at `/mcp-docs`). The client
integration guide is [`content/mcp-skill.md`](content/mcp-skill.md) (served at `/mcp-skill.md` and `/mcp-skill/`);
operator-facing material lives in [`docs/runbooks/mcp-operator.md`](docs/runbooks/mcp-operator.md) and is not published.
This section is the agent-onboarding summary: enough to know what the surface is, what it costs, and how it fails.
[`docs/runbooks/mcp-wire-protocol.md`](docs/runbooks/mcp-wire-protocol.md) is the wire-level reference behind it: the
per-lane error-code table with the producing layer and delivery for each code, the SEP-2243 header mirror, the `_meta`
envelope, cache-hint scope, and the GET posture. Read it before changing anything on the wire or bumping the revision.
[`docs/runbooks/mcp-listings.md`](docs/runbooks/mcp-listings.md) covers listing the server in the official registry and
the directories that copy it: `server.json`, the registry's apex TXT, the support address's mail forward, and the
submission ledger.

**Discovery siblings.** `/mcp/server-card` (SEP-2127 server card, the card of record, served as
`application/mcp-server-card+json`), `/.well-known/ard.json` (ARD v0.91 manifest, served as
`application/ai-catalog+json`, the media type ARD names for a manifest of entries, with one entry of type
`application/mcp-server-card+json` pointing at that card, a `displayName`, and the `representativeQueries` a registry
indexes; ARD's predecessor path `/.well-known/ai-catalog.json` 301s to it), `/.well-known/mcp/server-card.json`
(SEP-1649 card, superseded by the SEP-2127 card and still served with the `protocolVersion` and `mcp_endpoint` the MCP
smoke reads; legacy aliases `/.well-known/mcp`, `/mcp.json`, `/.well-known/mcp.json`), `/.well-known/ai.txt`
(`Programmatic-API` declaration), `/.well-known/security.txt` (RFC 9116 contact), `/llms.txt` (Programmatic access
section). The SEP-2127 card's `websiteUrl` is the client-skill page; the SEP-1649 card's `documentation` field is the
client skill's server-cards section; `initialize.instructions` carries the client-skill pointer plus a session-time
summary. `server/discover` carries the same instructions; the instructions and every tool description stay within the
limits recorded in `src/worker/mcp/client-limits.ts`, which `tests/mcp-client-limits.test.ts` enforces, and those
records are refreshed on each `SPEC_REVISION` bump. The handshake's `serverInfo` (the legacy `initialize` result, and
every modern result's `_meta["io.modelcontextprotocol/serverInfo"]`) and the SEP-2127 card take `title`, `description`,
`websiteUrl`, and `icons` from `mcpServerMetadata` in `src/shared/mcp-discovery.ts`, so the two never disagree; the card
schema caps `title` and `description` at 100 characters. The ARD entry's `displayName` and `description` are the same
title and description, and its `representativeQueries` are `MCP_SERVER_REPRESENTATIVE_QUERIES` in that module; the
manifest validates against the vendored ARD schema (`src/data/web-audit/ard-entry.schema.json`, synced by
`scripts/sync-ard-schema.sh`). The card, the manifest, and the SEP-1649 card are built from seeds and origin-rewritten
at serve time, so staging hands out staging URLs; the card's `name` (`dev.anc/anc`) and the ARD entry's `identifier`
(`urn:air:anc.dev:mcp:anc`) name the server, not the deployment, and stay fixed. The root `Link` header, the `<head>` of
every page the shell renders, the `<noscript>` entry list, `/llms.txt`, the `/.well-known/api-catalog` linkset,
`/auth.md`, and the WebMCP `get_mcp_endpoint` answer all render the three documents from one list,
`MCP_DISCOVERY_DOCUMENTS` in `src/shared/mcp-discovery.ts`, SEP-1649 card first. Both cards carry RFC 8631
`rel="service-desc"`, since neither card spec defines a relation; the manifest carries `rel="ard"`, the relation ARD
v0.91 §5.1 defines. A new discovery document goes into that list, not into each surface.

**Thirteen tools, five resources.** Tools cover five surfaces:

- Registry: `list_tools`, `get_tool`, `search_tools`
- Principles: `list_principles`, `get_principle`
- Spec: `list_spec_sections`, `get_spec_section`
- Scorecards: `get_scorecard` (cache read), `score_cli` (cache-miss audit)
- Web audits: `get_website_audit` (cache read), `audit_website` (fresh audit, never changes a listing),
  `list_website_audits` (curated web board), `get_web_remediation` (per-check fix)

No tool writes a listing. The leaderboard listing is set on the audit page (`/audit?lane=web&target=<domain>`), whose
form carries a Turnstile gate, and `audit_website` refuses a `public_listing` argument with that URL.

Resources: `anc://registry` (concrete) plus four templates `anc://tool/{slug}`, `anc://principle/{n}`,
`anc://spec/{section}`, `anc://scorecard/{binary}`.

**One contract for every tool.** `tests/mcp-tool-contract.test.ts` reads the served `tools/list` in the PR gate and
holds each tool to the same rules: all four behavior hints as booleans, a strict input (`additionalProperties: false`,
with an undeclared argument refused as `isError: true` before the handler runs), a description on every input property,
a name the 2026-07-28 spec allows, a byte budget on the `tools` array, a mention in `content/mcp-skill.md`, an
`outputSchema` unless the tool is on the test's pending list, a description that names each sibling tool its record
lists, no description, instruction or tool-result message that names a tool the server does not list (a retired name
included), no emphasis or steering words in a description, and a description of at most 2,048 UTF-8 bytes. A new tool
registers its input with `z.strictObject` and records its hints in `EXPECTED_TOOL_ANNOTATIONS` and its siblings in
`EXPECTED_TOOL_SIBLINGS` (`tests/helpers/mcp-tools.ts`); the rest of the rules cover it without an edit to the test.

**Five rate limits, two cost profiles.** `MCP_LIMITER` gates every `POST /mcp` at 60 requests per 60 seconds per IP and
falls back to a shared `anon` bucket on missing `cf-connecting-ip`. `MCP_AUDIT_LIMITER` gates `score_cli` cache-miss
audits only, at 5 fresh audits per 60 minutes per IP, with **no anon fallback**. `audit_website` fresh audits key
`WEB_AUDIT_LIMITER_IP` (30 per 60 seconds per IP burst, no anon fallback) plus a shared 30-per-hour-per-IP ceiling;
missing IP returns `-32099` rather than consuming a shared bucket, because the audit cost is non-trivial. A listing
change through the browser form spends one unit of the per-domain flip budget (5 per hour per domain across all
callers); a value already stored takes none. A curated website (one on the web seed) is always listed: a request to
unlist it stores it listed and takes no unit. The browser path reaches the same hourly counter through `POST /api/score`,
gated on a session rather than an IP: a Turnstile solve mints a `__Host-anc-session` cookie, `WEB_AUDIT_LIMITER` caps 10
audits per session per 60 seconds keyed `<sid>:<sha256(target)>`, and `WEB_AUDIT_LIMITER_IP` is the coarse per-IP
fallback. The hourly window is enforced in two layers: the CF Rate Limiting binding only accepts `period: 10 | 60`, so
the binding holds the per-60-seconds burst floor and an application-side KV-backed per-hour window in `SCORE_KV`
(`mcp_audit:<hmac>:<hour_bucket>` / `audit:web:<hmac>:<hour_bucket>`, 2-hour TTL) enforces the 30-per-hour ceiling.
`<hmac>` is the HMAC-SHA-256 of the client address under the `CLIENT_IP_HMAC_SECRET` Worker secret
(`src/worker/client-key.ts`): every key built from an address holds that, never the address, and with the secret unset
`POST /mcp` answers 500 and each fresh-audit path refuses with `service_misconfigured`. `WEB_AUDIT_DOMAIN_LIMITER`
protects third parties rather than anc's own capacity: every audit that follows a site's declarations, on any surface,
draws one unit per declared registrable domain before its first request there, keyed on `sha256(registrable domain)`.
The binding is the burst floor at 10 audits per 60 seconds, applied per Cloudflare location, and a KV-backed window in
`SCORE_KV` (`web_audit_follow:<sha256(domain)>:<hour_bucket>`, 2-hour TTL) is the hourly ceiling at 30 audits. Both
layers are approximate, and a refused domain's hosts receive nothing for that audit.

**Cost gate: `score_cli` never bypasses the cache.** No `force_refresh` flag and no path through the surface that forces
a fresh audit on an already-cached binary. `get_scorecard` is the cheap signal; `score_cli` is the metered one. The two
tools compose the same `/api/score` orchestration core, so cache semantics never drift between MCP and the human form on
`/`.

**Six kill switches, surgical.** `MCP_ENABLED`, `MCP_LIVE_SCORING_ENABLED` and `OG_VIDEO_ENABLED` are secrets in both
environments, flipped with `wrangler secret put` and no deploy; an unset secret reads as off, so absence fails closed.
`MCP_LEGACY_ENABLED` is a committed var, `"true"` in the top-level and `env.staging` `vars` blocks; its sunset flip is a
committed edit through a PR, with `wrangler deploy --var` as the transient drill override. `WEB_AUDIT_ENABLED` and
`WEB_AUDIT_FOLLOW_ENABLED` are `vars` bindings on staging and `wrangler secret put` values on production, where an unset
value reads as off. A binding name is a var or a secret, never both: `wrangler secret put` against a declared var name
is rejected with Cloudflare API 10053. Production commands carry no `--env` flag, because production is the top-level
config and there is no `env.production` block. Per-flag shapes, flip verbs, and the `--var` hazards: the
[operator runbook](docs/runbooks/mcp-operator.md).

- `MCP_ENABLED`: gates the whole `/mcp` branch. Falsy returns `503 Service Unavailable` with `Retry-After: 3600` and a
  one-line plain-text body. No JSON-RPC envelope, because the surface is off, not in-error.
- `MCP_LIVE_SCORING_ENABLED`: gates only `score_cli`, which then starts no audit. A registry or cache hit keeps its
  normal answer, and any other input returns `isError: false` with `audited: false`, a message and no `next_tool`; the
  read tier stays alive.
- `MCP_LEGACY_ENABLED`: gates the legacy lane only. Falsy returns JSON-RPC `-32022` (`data.supported: ["2026-07-28"]`)
  at the shell before the SDK handles legacy `initialize` / stateless legacy calls; modern SEP-2243 requests stay live.
- `WEB_AUDIT_ENABLED`: gates the website audit (`audit_website` and the endpoint's web lane, whose listing-only change
  it gates too). Falsy returns `audited: false` with a disabled message; `get_website_audit` still serves cached web
  scorecards.
- `WEB_AUDIT_FOLLOW_ENABLED`: gates following the hosts a site declares (its MCP server, its API host) on every web
  audit: the endpoint's web lane, `audit_website`, and the rescore. Falsy keeps audits running on the site's own origin;
  the stored scorecard records `follow_declarations: false` and rows that need a declared host read `n_a` with reason
  `follow-disabled`.
- `OG_VIDEO_ENABLED`: gates every og:video render request: the audit hooks, the rescore step, the live CLI write, and
  the curated pass. Falsy asks for nothing; pages keep naming the clips that exist, and a scorecard page without one
  reads `x-anc-clip: off`.

**Errors carry on two layers.** Tool-level failures return `CallToolResult` with `isError: true` plus a textual message;
the JSON-RPC envelope itself is successful. Transport-level failures return JSON-RPC error envelopes at HTTP 200
(`-32099` for rate-limit breach at either limiter; `-32022` with `data.supported: ["2026-07-28"]` when the disabled
legacy lane rejects a request) or at HTTP 400 (`-32700` for malformed JSON with `id: null`; `-32600` for an invalid
batch; `-32020` for a header mismatch; `-32022` with `data.requested` for an unsupported version claim) or at HTTP 403
(`-32000` with `id: null` for an `Origin` header that is neither localhost nor a listed browser origin, or a `Host`
outside the allowlist). The
`405 Method Not Allowed` for any method but POST and the `406 Not Acceptable` Accept-header rejection are the transport
errors that bypass the JSON-RPC envelope. **Cache state is data, not failure**: a `get_scorecard` miss is
`isError: false` with `found: false, next_tool`, and a `score_cli` hit is `isError: false` with
`audited: false, next_tool`.

**Origin posture: server-to-agent, one listed browser origin.** An MCP client is an agent runtime (Claude Code, Codex,
Cursor, custom CLIs) that issues no CORS preflight and sends no `Origin`, so `POST /mcp` returns it no
`Access-Control-Allow-Origin` header. A POST carrying a non-localhost `Origin`, the site's own included, is rejected
server-side with HTTP 403 and `-32000` on every deployment, which also refuses a CORS-simple cross-site POST that skips
preflight. The allowlist is `localhostAllowedOrigins()`, passed explicitly in `src/worker/mcp/server.ts`. A
browser-reachable `/mcp` would let any web page trigger `score_cli` runs charged against the visitor's
`cf-connecting-ip`, so one case is revised by an explicit allow-list: `MCP_BROWSER_ORIGINS` in
`src/worker/mcp/browser-origins.ts` lists `https://glama.ai`, whose in-browser Inspector calls the server from a
visitor's browser, with the evidence beside the entry. The Worker shell matches an `Origin` byte for byte, because the
SDK's check compares hostnames only; `http://glama.ai`, a port, a subdomain, a suffix host, `null` and every other
origin keep the 403. A listed origin's request runs on a second cached handler whose audit tools, `score_cli` and
`audit_website`, answer `audited: false` naming the origin and draw nothing from `MCP_AUDIT_LIMITER`,
`WEB_AUDIT_LIMITER_IP`, the hourly KV windows or the per-domain budget, so a page on a listed origin cannot spend a
visitor's audit budget. The request still passes `MCP_LIMITER`. `OPTIONS /mcp` from a listed origin asking for `POST` or
`GET` answers 204 with `Access-Control-Allow-Origin: <origin>`, `Access-Control-Allow-Methods: POST, GET`, the headers
the SDK client sends, `Access-Control-Max-Age: 600` and `Vary: Origin`; every other `OPTIONS` keeps the 404 with no
`Access-Control-*` header. Every response the `/mcp` branch returns to a listed origin carries
`Access-Control-Allow-Origin` and `Vary: Origin`, never a credentials header, and its `mcp.request` line carries
`browser_origin: true`. A new origin joins the list only with its evidence in the entry and a revision of this
paragraph; its budget policy is the read-only one described here.

**Request log: one structured line per call, AFTER the gate decision.** Every `POST /mcp` request emits one
`event: mcp.request` JSON log line carrying era, method, client name, protocol version, host, response format, outcome,
and ms bucket. It carries no IP, slug, or tool results. Firing after the rate-limit gate keeps Workers Logs volume
bounded under attack while still recording the denial. The log is the public posture for a no-auth catalog: the surface
is open, the inventory is published.

**Spec revision drift gate.** The handshake's `protocolVersion`, `/.well-known/mcp/server-card.json` `protocolVersion`,
`content/mcp-skill.md`'s wire-level reference block, and `src/worker/mcp/instructions.ts`'s `SPEC_REVISION` constant all
carry the same `2026-07-28` literal. Legacy clients may still send `2025-06-18` in `initialize`; the server answers per
SDK dual-stack behavior. `tests/worker-mcp.test.ts` and `tests/e2e/discoverability.e2e.ts` assert each occurrence so a
single-source bump breaks the build.

## og:video

A scorecard link shared in iMessage or Discord plays a ~3.5 s clip that drains the score to zero, climbs back, and ends
on the same card every other platform shows as the still `og:image`. This section is the agent-onboarding summary;
design and the bump rule are in `DESIGN.md` §4.13, setup and cost in `RELEASES.md`, reason codes in
`RELEASES-PREFLIGHT.md`.

**Two Workers.** `anc-og-render` (staging `anc-og-render-staging`, config `src/og-render/wrangler.jsonc`) owns all
drawing: the PNG card, the logo lookup with its `CONTEXT_DEV_API_KEY`, the clip frames, the GIF encode, and the Media
Transformations binding. It serves no public route; the site reaches it only through its `RENDER` service binding, with
four RPC calls: `request`, `requestMany`, `status`, `drawCard`. The site Worker keeps data loading, card keys, the
public routes (`/og/score/<target>/<key>.png`, `/og/clip/<target>/<key>.mp4`), page tags, render requests, and the
`og-rendered` consumer. Nothing under `src/worker/` imports from `src/og-render/` (`tests/og-render-boundary.test.ts`),
and the shared contract lives in `src/shared/og-render.ts`. The render Worker deploys first in each `deploy.yml` job.

**One job per card.** A `RenderJob` Durable Object, named `<target>:<key>`, claims each card's render once however many
triggers ask, and runs it on its own alarm: draw and store the PNG, encode the clip, store it, send `og-rendered`. A
failed attempt rethrows and Cloudflare retries the alarm; the last retry marks the job `failed` for 24 hours. Renders
start from finished audits (the web audit core, the rescore Workflow, the live CLI Durable Object) and from the curated
pass (`POST /api/og-curated-pass` after each deploy, and the weekly cron), never from a page view or a crawler fetch.
Each environment has its own `og-rendered` queue (`og-rendered-staging`, `og-rendered`). The site consumes it in batches
of up to 100 messages, at most 5 s after a clip lands, and purges each batch's page tags in one call, because Workers
Cache purges run at 5 a minute with a burst of 25, shared with every other purge on the account. A refused purge retries
its messages after 60 s, then 120 s, up to 300 s; the sixth refusal acknowledges them with an `og_rendered_gave_up`
`hit-min-purge` record, and the page names its clip once its cached copy expires.

**Diagnostic headers.** Every card PNG response carries `x-anc-card` (`drawn`, `stored`, or `fallback` when the render
Worker could not draw and the site-wide card was served) and, for a drawn or stored card, `x-anc-card-logo` (`homepage`,
`brand`, `stored`, `tile`). A scorecard page carries `x-anc-clip`: `present`, `off`, the job's state (`queued`,
`rendering`, `failed`), `none` when no job holds the card, or `unknown` when the job did not answer within 250 ms; a
live or failed job adds `x-anc-clip-run`, the run id its `og.render` log records carry. Read both from a `?v=` fetch,
which is served uncached.

**Commands.**

```bash
scripts/og/setup.sh staging [--check] [--json]   # one-time setup per environment, idempotent
scripts/og/status.sh <base-url> <target> [--json] # one line per scorecard: card, clip, run id, next command
scripts/og/smoke.sh <base-url>                    # live card and clip smoke on fresh fixture hosts
```

Both og scripts print prose by default and, with `--json`, one object
`{reason, exit_code, message, value, next_step: {action, command, docs}}` whose reason comes from the closed set in
`RELEASES-PREFLIGHT.md`. `status.sh` reads the environment from the base URL (`anc.dev` is production, anything else
staging) and needs `ANC_STAGING_ACCESS_CLIENT_ID` and `ANC_STAGING_ACCESS_CLIENT_SECRET` exported to read staging
through Cloudflare Access.

## Voice

[`docs/research/VOICE.md`](docs/research/VOICE.md) is the voice and the register of every page. In short: every page
answers a question and gives the fix; the site speaks as a **standard**, not a person, with no "we"; answer and task
pages address the reader as "you"; figures carry the set and date they were measured over; and a page claims no more
than the audit measures.

<!-- vale brand.MarketingRegister = NO -->
<!-- The Bad lines quote the register this rule bans, which is the point of
     showing them. Scoped to this block so the rule keeps firing everywhere
     the prose is speaking rather than illustrating. -->

- Good: "CLI tools that block on interactive prompts are invisible to agents. The agent hangs, the user sees nothing,
  and the operation times out silently."
- Bad: "We believe that CLI tools should be non-interactive because agents can't handle prompts."
- Good: "MUST support `--output json` for machine-readable output."
- Bad: "It's really important to have JSON output for your CLI."

<!-- vale brand.MarketingRegister = YES -->

Principle pages use RFC 2119 language (MUST, SHOULD, MAY) for requirements; other pages use plain imperatives. Concrete
examples, not abstractions. Show the failure mode, then show the fix.

The brand voice anchor is the xAI cover letter in the obsidian vault. Brand doc (see cross-repo table) carries
positioning context. Treat its tactical design specifics as placeholders, not settled. The strategic framing (phases,
narrative, attribution rules) is load-bearing.

## Visual design

**Not settled.** Reference-site survey is the first action before writing HTML (see "First action" below). Preferences:

- Simple and traditional, with modern web flair (user-stated)
- clig.dev > 12factor.net as a baseline feel
- Dark mode via `prefers-color-scheme` (no toggle)
- Mobile-first; a11y baseline (skip-link, semantic landmarks, `>= 4.5:1` contrast, `:focus-visible`,
  `prefers-reduced-motion`)

The design-survey step produces a `DESIGN.md` in the repo with palette, type stack, spacing scale, code-block treatment,
and dark/light tokens before any HTML is written.

Design context consumed by the `/impeccable` and `/typeset` skills (users, brand personality, aesthetic direction,
design principles): [`PRODUCT.md`](PRODUCT.md).

## Visual fidelity

Two gates protect against visual regressions slipping past unit tests, which only assert HTML structure, not rendered
appearance.

### Browser-verify before declaring "done"

Any change that touches CSS, design tokens, layout, color, or component HTML must be verified in an actual browser
before the unit is reported complete. `bun test` and `bun run build` going green does not count, because neither renders
the page, neither resolves dark-mode token overrides, neither catches "near-white text on near-white background" failure
modes that surface only under a specific theme.

The verification is mechanical:

1. Open the changed page on staging (or local `bun run dev`) in a browser.
2. Toggle through both themes (light + dark) using the in-page toggle. Confirm the changed surface reads correctly under
   each: text is legible against background, borders register as edges, interactive elements stay distinguishable from
   prose.
3. Capture a screenshot for the PR description when the change is non-trivial.

This rule exists because of a launch-eve regression: `var(--bg-subtle, ...)` shipped where the canonical token is
`--bg-raised`. The fallback hex was a sensible light-mode color, so light mode looked plausible; dark mode left
near-invisible callout text. Tests passed, build was green. Browser-verification would have caught it in 30 seconds. PR
[#50](https://github.com/brettdavies/agentnative-site/pull/50) is the fix; this gate is the prevention.

The rule scales with risk. A typo in a heading: skip. Any new CSS rule, any token change, any layout-affecting HTML
edit: verify.

### Visual-regression snapshot tests

Planned, not yet shipped. Playwright will capture a baseline screenshot of each key surface (leaderboard, per-tool
scorecard pages, `/badge`, `/skill`, the seven principle pages) in both light and dark themes. CI will diff against the
baseline; non-trivial pixel deltas fail the run.

This protects against the failure mode the browser-verify rule depends on humans catching: an agent or human pushes a
"non-visual" change that nonetheless shifts the rendered page. Snapshot tests don't require a brain in the loop.

The tooling is heavier than the lint-rule alternatives (baseline images need maintenance, flake budgets need
discipline), so the rollout is deferred until the design system is stable enough for a baseline to be load-bearing.
Until then, the agent-side browser-verify rule above is the working gate.

## Local dev

`bun run dev` (which runs
`bun run build && wrangler dev -c wrangler.jsonc -c src/og-render/wrangler.jsonc --env staging --local --port 8787`) on
`http://localhost:8787` is the only valid local preview. The second config runs the render Worker in the same session,
so the site's `RENDER` service binding resolves locally. The Worker entrypoint at `src/worker/index.ts` is the source of
content negotiation, the `applyHeaders` policy (`Link: rel=alternate`, `X-Llms-Txt`, staging `X-Robots-Tag: noindex`,
`Cache-Control`), the `/mcp` transport, the `POST /api/score` transact endpoint with the `/scoring` progress page and
the `/score/<target>` result route it forwards to, the retired-path redirects, the `/_internal/*` 404 guard, and the
entry pages' `{{TURNSTILE_SITEKEY}}` substitution. Without the Worker, none of those contracts are visible. Static-file
servers (`python -m http.server`, `serve`, `npx http-server`, etc.) bypass the Worker entirely and produce a false
preview. Never use them to verify any of those surfaces or the `.md`-twin contract.

```bash
bun run dev    # http://localhost:8787, staging bindings, local Worker
```

`--env staging` is load-bearing: it picks up the staging container image pin, the always-pass Turnstile test sitekey,
the staging-only `MCP_CACHE_BYPASS_ALLOWED` / `WEB_AUDIT_ENABLED` / `WEB_AUDIT_FOLLOW_ENABLED` vars, and the staging R2
/ KV / rate-limit namespaces. The top-level (production) env may carry a container pin that fails to boot locally.
`--local` keeps the rate-limit namespaces, R2, and asset directory in-process; dropping it would route to the deployed
staging Worker and bypass the local build.

**`MCP_ENABLED` is a secret, so no `--env` picks it up.** It appears in no `vars` block, and the kill-switch check is
`env.MCP_ENABLED !== 'true'`, so a local run starts with the MCP surface off: `POST /mcp` answers `503` with
`mcp is currently disabled by the operator`. To exercise `/mcp` locally, write `MCP_ENABLED="true"` into
`.dev.vars.staging`, the per-environment local-secret file `wrangler dev --env staging` reads. `.dev.vars*` is
gitignored, so the file is yours alone and never reaches a deploy. Same shape for `MCP_LIVE_SCORING_ENABLED` when
exercising `score_cli`.

**`CLIENT_IP_HMAC_SECRET` is a secret too, and rate-limited requests refuse without it.** `bun run dev` binds the rate
limiters, so `POST /mcp` answers `500` and each fresh audit answers `service_misconfigured` until `.dev.vars.staging`
holds `CLIENT_IP_HMAC_SECRET="<any string>"`. Restart `bun run dev` after adding it.

**Local CLI audits need `CAP_SYS_ADMIN`.** `anc --version` and the audit run under `unshare --net`, which Docker's
default capabilities refuse, so an audit through `bun run dev` fails closed with `anc_version_unreadable` naming the
refused namespace. Cloudflare's default scheduling policy grants the capability; the `durable_object` policy does not
(`tests/wrangler-config.test.ts`).

**The skill package's URLs follow `PUBLIC_BASE_URL`.** `bun run dev` builds without it, so the local `/skill`,
`/skill.json`, and agent-skills index name `https://anc.dev` for the archive, and the manual install and the
`npx skills add` line fetch production's. To install the skill from the local Worker, run
`PUBLIC_BASE_URL=http://localhost:8787 bun run dev`.

**The video binding has no local simulation.** `--local` turns remote bindings off, so a local render cannot call the
Media binding. Set `OG_VIDEO_ENABLED="true"` in the site's `.dev.vars.staging` and `LOCAL_MEDIA_STANDIN="true"` in the
render Worker's `src/og-render/.dev.vars.staging`, and each render stores the committed sample clip
(`src/og-render/fixtures/standin.mp4`) where the binding's output would go; `RenderJob`, its alarm, R2, the
`og-rendered` queue, the purge, the page tags and `x-anc-clip` all run as deployed. The local `CONTEXT_DEV_API_KEY` for
the brand-logo fallback lives in that same render Worker file. Real encoding is checked on staging by the og-cards
smoke. `LOCAL_MEDIA_STANDIN` never appears in a `vars` block (`tests/wrangler-config.test.ts`).

Production-mode preview (rare, only when verifying the production block of `wrangler.jsonc`):

```bash
bun run build
wrangler dev --local --port 8787    # top-level (production) Worker shape, no --env
```

Port `8787` is pinned in the dev script per the `[Always bind local previews to port 8787]` convention; kill anything
already bound there rather than picking a fallback.

## Environments

Two deploy targets, one workflow (`.github/workflows/deploy.yml`):

| Branch | Worker                                     | Host                                               | Exposure                             |
| ------ | ------------------------------------------ | -------------------------------------------------- | ------------------------------------ |
| `dev`  | `agentnative-site-staging` (`env.staging`) | `agentnative-site-staging.<subdomain>.workers.dev` | `noindex`, behind Cloudflare Access. |
| `main` | `agentnative-site` (top-level)             | `anc.dev` (custom domain)                          | Public, full indexing.               |

**A `dev` merge deploys to staging only; `anc.dev` (production) lags until a release lands on `main`.** So the CI deploy
that fires after a `dev` merge is the staging deploy, and production still serves the previous code and content until
the next `main` release. For running the website audit against a target (production, staging behind Access, or the local
engine against a public URL) and for operating the web-board rescore (weekly cron, post-deploy hook, on-demand), see the
[web-audit operations runbook](./docs/runbooks/web-audit-operations.md).

## Cross-repo context

| Repo / Location                                                                                     | What to read                                                                                                                   | Why                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/.gstack/projects/brettdavies-agentnative-site/ceo-plans/2026-04-13-spec-site.md`                 | CEO plan                                                                                                                       | v0 scope, gaps, deployment ordering, test plan. Authoritative.                                                                                                                                                                     |
| `~/.claude/skills/agent-native-cli/references/framework-idioms.md`                                  | Rust/clap patterns                                                                                                             | Code examples for principles.                                                                                                                                                                                                      |
| `~/.claude/skills/agent-native-cli/references/framework-idioms-other-languages.md`                  | Python/Go/Node patterns                                                                                                        | Code examples for other languages.                                                                                                                                                                                                 |
| `~/.gstack/projects/brettdavies-obsidian-vault/brett-main-design-20260413-181410.md`                | Brand system design doc                                                                                                        | HN Launch Package strategy. Strategic framing is load-bearing; tactical visual specifics are placeholders.                                                                                                                         |
| `~/.gstack/projects/brettdavies-agentnative/brett-main-design-20260327-214808.md`                   | agentnative CLI design doc                                                                                                     | The tool this site promotes. The site's `cargo install agentnative` CTA depends on v0.1 of this tool being on crates.io.                                                                                                           |
| `~/.gstack/projects/brettdavies-agentnative/brett-main-naming-rationale-20260327.md`                | Naming rationale                                                                                                               | Why "agentnative" and "anc".                                                                                                                                                                                                       |
| `~/obsidian-vault/Projects/brettdavies-Brand-System/seed-material/xAI-Cover-Letter-VOICE-ANCHOR.md` | Voice anchor                                                                                                                   | Canonical in-voice exemplar for Brett (not this site's tone, but useful for adjacent surfaces).                                                                                                                                    |
| `docs/solutions/` (symlink to `~/dev/solutions-docs/`)                                              | Cross-repo documented solutions; includes the agent-native documentation surface pattern that informs this site's architecture | Organized by category with YAML frontmatter (`module`, `tags`, `problem_type`). Search with `qmd query "<topic>" --collection solutions`. Relevant when researching architecture or tooling patterns before building from scratch. |
| `CONCEPTS.md`                                                                                       | Shared domain vocabulary for this project                                                                                      | Glossary of project-specific terms (entities, named processes, status concepts). Accretes via `ce-compound` / `ce-compound-refresh`; direct edits fine. Relevant when orienting to the codebase or discussing domain concepts.     |
| `~/obsidian-vault/Projects/brettdavies-agentnative/research/index.md`                               | Shared research index for both this site and the `agentnative` CLI linter                                                      | External signal (blog posts, HN threads, competitor CLIs) extracted into curated quotes + principle mapping. Read before writing principle copy or launch framing that cites third parties.                                        |
| `~/.gstack/projects/brettdavies-agentnative-site/brett-main-build-plan-20260414-130000.md`          | Build & distribution plan                                                                                                      | Scaffolding decisions for /ce-plan and /ce-work: target repo tree, build pipeline, deployment. Locked decisions; Cloudflare-specifics verified.                                                                                    |
| `~/.gstack/projects/brettdavies-agentnative-site/brett-main-eng-review-20260414-123800.md`          | Eng review                                                                                                                     | Architecture + code quality + test coverage review for M1. §12 lists all DESIGN.md edits. Decisions resolved; no blockers.                                                                                                         |
| `docs/plans/2026-04-17-001-feat-registry-leaderboard-scorecard-pages-plan.md`                       | Registry + leaderboard plan                                                                                                    | Plan 1 scope: tool registry, pre-computed scorecards, `/scorecards` leaderboard, `/score/<tool>` pages. Plan 2 (live scoring via CF Sandbox) is separate.                                                                          |

## Related repos

- `brettdavies/agentnative-cli` (`~/dev/agentnative`, tmux `anc`): the Rust CLI linter. The site's core CTA links to it.
- `brettdavies/brettdavies` (`~/dev/brettdavies`): GitHub profile. Single-commit policy (amend + force-push-with-lease).
- `brettdavies/davies.fyi`: does not exist yet. The site's /about page will eventually link to it.

## Repo conventions

- **Branches:** `main` (production) and `dev` (integration) are both forever branches. Feature work lands via `feat/*` /
  `fix/*` / `chore/*` → PR to `dev` (squash merge). Dev ships to main via a short-lived `release/*` branch cut from
  `origin/main` with `dev`'s tree overlaid, PR'd to main. `main` blocks direct commits through its ruleset. `dev`
  accepts them, and the dev-only doc paths listed under
  [`RELEASES.md` § Dev-direct exception](./RELEASES.md#dev-direct-exception) are committed that way on purpose: they
  never ship to `main`, so a PR buys nothing. Code goes through a branch and a PR. See [`RELEASES.md`](./RELEASES.md)
  for the full workflow.
- **Commits:** Conventional Commits. Short, specific messages.
- **Worker logs go through the emitter.** Every structured record the Worker writes passes through
  `src/worker/telemetry/log.ts`: a call site names its `scope` (a closed union; adding a scope means adding it there)
  and its fields, and nothing else. The emitter merges the request-scoped ambient fields, caps client-supplied names,
  buckets durations, drops undefined fields, and hands the object to `console` unserialized. Never
  `console.log(JSON.stringify(...))` in Worker code: a hand-built record skips the emitter's envelope, closed scope
  vocabulary, ambient fields, caps and swallow posture. Tests capture records through the emitter's sink
  (`tests/helpers/log-capture.ts`), never by patching `console`.
- **PRs:** Squash merge. PR title becomes commit title; PR body becomes commit body (repo setting:
  `squashMergeCommitMessage: PR_BODY`).
- **Rulesets:** `.github/rulesets/protect-main.json` and `protect-dev.json` are the source of truth for branch
  protection; apply via `gh api` (see `RELEASES.md § Branch protection`).
- **CI:**
- `ci.yml`: fast PR gate (lint · build · test · wrangler dry-run).
- `deep-check.yml`: scheduled Playwright + Lighthouse with a preflight that only runs when ci.yml has passed since the
  last deep-check.
- **Local gate order after a rebase or branch switch: `bun run build` before `bun test`, never the reverse.**
  `tests/regression.test.ts` reads `dist/` directly rather than rebuilding it (see the file's own header comment), and
  `dist/` is gitignored so it does not track the branch or commit currently checked out. Running `bun test` first
  asserts against whatever the *previous* checkout left in `dist/` and fails with output that reads exactly like a
  content regression, when the actual cause is a stale build artifact. `ci.yml` already encodes the correct order (lint
  · build · test); mirror it locally.
- **A changed `<title>` or meta description needs the record rewritten.** `src/data/head-dates.json` holds the day each
  built page's pair last changed (`DESIGN.md` §4.14). A change that rewords one, or adds a page, fails `bun test` until
  `bun run head-dates` rewrites the record; commit it with the change.
- **Assert against the representation you actually received.** Every `/score/<target>` and content page serves an HTML
  page and a markdown twin from one URL, chosen by `Accept`. `curl` sends `Accept: */*` and resolves to the twin, so
  grepping a bare `curl` response for HTML markers (`data-web-audit-context`, `class="web-check"`, a `<time>` element)
  finds nothing on a page that renders them correctly. "The assertion found nothing" and "the feature is missing" are
  indistinguishable until you confirm which document you got. Send an explicit `Accept: text/html,application/xhtml+xml`
  when checking HTML, `Accept: text/markdown` (or the `.md` suffix) when checking the twin, and check a marker unique to
  that representation before trusting a negative result.
- **Playwright browsers:** system-provided on the dev host: dotfiles provisions them into `$PLAYWRIGHT_BROWSERS_PATH`;
  never run `playwright install` locally (the node extractor deadlocks on that kernel). This repo exact-pins
  `@playwright/test` (see `package.json`) to the dotfiles-canonical version so the resolved browser revisions match
  what's provisioned; bump it in dotfiles first. CI runners install their own browsers.
- **Live e2e runs carry the Access cookie, never the service token.** A Playwright run against a deployed Worker
  authenticates once in global setup (`tests/e2e/access-session.ts`): one request that refuses redirects spends the
  service token, and every context starts from the `CF_Authorization` cookie Access answers with. A header reaches every
  third-party script a page loads and every host a redirect names; a cookie stays on the host that set it. Setup sends
  the token only to the staging Worker over https, or to loopback for a fixture. No spec or config may set
  `extraHTTPHeaders` or name the service-token headers (`tests/e2e-credential-guard.test.ts`). A run holding the token
  records no traces and writes no HTML or JSON report, because Playwright writes request headers into all of them and
  this repo's Actions artifacts are public; a local debug run can pass `--trace on`. Access issues the cookie only while
  strict service token authentication is off for the Zero Trust organization: turning it on stops every live run at
  setup with `access-cookie-not-issued`, so change the session module in the same step.
- `deploy.yml`: publishes to the `*.workers.dev` staging on every push to `main`.
- `guard-main-docs.yml`: blocks `docs/plans/`, `docs/solutions/`, `docs/brainstorms/` from reaching main.
- `guard-release-branch.yml`: rejects PRs to main whose head isn't `release/*`.
- `guard-main-provenance.yml`: requires every non-exempt commit in a PR to main to carry a `(#N)` PR reference; skipped
  for `release/*` heads.
- `web-audit-cli-parity.yml`: on a PR that changes `src/data/web-audit/contract/**`, builds CLI `dev` against the PR's
  contract and reports the conformance scenarios where the CLI would diverge, in a job summary and one PR comment.
  Informational and in no ruleset; only a run the contract cannot explain goes red.

## Tool-site sequencing (do not violate)

The site's "Audit your CLI" CTA runs `cargo install agentnative`. That command only succeeds once the tool's v0.1 ships
to crates.io. Until then:

- Local development and `workers.dev` staging deploys are fine.
- Do **not** attach the production domain or publish HN links until `agentnative` v0.1 is installable from crates.io.

## Domain ownership

The production domain (candidates: agentnative.dev / .io / .org) is **Brett's purchase**. An agent cannot buy it. Stub
`wrangler.toml` with a placeholder domain; document the one-line swap procedure for when Brett purchases the real one.

## First action for a fresh agent session

1. Read the CEO plan (link above). This is the single source of truth for v0 scope.
2. Read the eight `src/data/spec/principles/p<n>-*.md` files: the authoritative spec that the site's
   `content/principles/` copy is written from (manually, not auto-derived).
3. Run a reference-site survey for visual design (clig.dev, 12factor.net, htmx.org, rust-lang.org book, json-schema.org,
   fly.io docs, matklad.github.io; pick 3-4 that embody "simple, traditional, modern flair" and extract tokens). Produce
   `DESIGN.md` before writing any HTML.
4. Scaffold the markdown sources in `content/` first, then the Worker + HTML renderer, then wire deploy.
5. Check in with Brett before attaching the production domain.
