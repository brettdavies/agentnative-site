# MCP server operator runbook

Operator playbook for `POST https://anc.dev/mcp`. Companion to the client-facing skill at
[`content/mcp-skill.md`](../../content/mcp-skill.md) (published at `https://anc.dev/mcp-skill.md`). The client skill
covers the wire contract clients see; this runbook covers the surfaces operators see: kill switches, observability,
posture rationale, spec-revision drift handling, and rate-limit policy. Unpublished by design: the published surface is
the client skill plus the server card at `/.well-known/mcp/server-card.json`, not this runbook.

For the wire itself, read [`mcp-wire-protocol.md`](mcp-wire-protocol.md): the per-lane error-code table with the
producing layer and HTTP-versus-envelope delivery for each code, the SEP-2243 header-mirror rules, the modern `_meta`
envelope, cache-hint scope semantics, and the GET posture. It is the starting point for a protocol-revision bump.

## Kill switches

Four flags gate the MCP surface and what the web audit reaches. Each name carries exactly one binding shape in every
environment, and the flip verb follows the shape.

| Flag                       | Binding shape                                       | Scope                                     | Falsy behavior                                                                                                                                                                                                                          |
| -------------------------- | --------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MCP_ENABLED`              | secret, both environments                           | the entire `/mcp` branch                  | `503 Service Unavailable` with `Retry-After: 3600` and a one-line plain-text body. No JSON-RPC envelope, because the surface is off, not in-error. Discoverability siblings stay live.                                                  |
| `MCP_LIVE_SCORING_ENABLED` | secret, both environments                           | only the `score_cli` tool                 | `score_cli` starts no audit. A registry or cache hit answers as usual; any other input gets `isError: false` with `audited: false`, a "no stored scorecard exists" message and no `next_tool`. `SCORE_KV` `scoring_disabled` answers the same. Read tier stays alive.                    |
| `MCP_LEGACY_ENABLED`       | committed var `"true"`, top-level and `env.staging` | legacy `initialize` lane                  | When `'false'`, shell logs `legacy_rejected` with `error_code: -32022` and returns JSON-RPC `-32022` (`data.supported: ["2026-07-28"]`) before SDK dispatch. Modern lane unaffected.                                                    |
| `WEB_AUDIT_FOLLOW_ENABLED` | var `"true"` on `env.staging`, secret in production | following declared hosts, every web audit | Audits keep running on the site's own origin. The stored scorecard records `follow_declarations: false`, and rows that need a declared host read `n_a` with reason `follow-disabled`. Re-audits save with following off; see the decision flow. |

The split is a decision, not an accident. `MCP_ENABLED` and `MCP_LIVE_SCORING_ENABLED` are secrets because incident
response needs a flip that lands without a deploy and survives the next unrelated one, and because an unset secret reads
as off: absence fails closed. `MCP_LEGACY_ENABLED` is a committed var because the legacy sunset is a planned, reviewable
migration rather than an incident response, and because absence there means dual-stack on.
`tests/wrangler-config.test.ts` pins both halves: the var is `"true"` in both blocks, and neither secret name appears in
any `vars` block.

`WEB_AUDIT_FOLLOW_ENABLED` takes the `WEB_AUDIT_ENABLED` shape: a var on staging, and in production a secret created
before the release that reads it, so an unset value reads as off. The same test pins it on staging and keeps it out of
the top-level `vars` block.

**A binding name is a var or a secret, never both.** `wrangler secret put` against a name declared in any `vars` block
is rejected with Cloudflare API **10053** (`Binding name '<NAME>' already in use`). Never run
`wrangler secret put MCP_LEGACY_ENABLED`, in either environment.

**Production commands carry no `--env` flag.** Production is the top-level `wrangler.jsonc` config and there is no
`env.production` block, so `--env production` fails at config parse
(`No environment found in configuration with name "production"`). Staging is `--env staging`.

Decision flow:

- **Security issue, schema bug, or abuse pattern at the dispatch layer** → flip `MCP_ENABLED` to take the whole endpoint
  offline. Use this when continuing to serve any tool would be a liability.
- **Cost-level emergency (audit budget overrun, container pool saturation, R2 throttling on the cache write path)** →
  set `scoring_disabled` in `SCORE_KV`, which stops every live CLI audit, `score_cli` included (see
  [Live-scoring kill switch interplay](#live-scoring-kill-switch-interplay)). To stop only the MCP audit path and leave
  `/api/score` running, flip `MCP_LIVE_SCORING_ENABLED` instead. Either way the catalog tools and `get_scorecard` keep
  serving cached scorecards, and `score_cli` still answers a stored one. An agent that calls it for an input with none
  gets a typed "disabled" response that names no next tool.
- **A declared host objects to being probed, or the follow phase misbehaves** → flip `WEB_AUDIT_FOLLOW_ENABLED` to
  `false`. Audits keep running and scoring each site's own origin. A stored scorecard keeps the follow state it was
  scored with until it is re-audited, but while following is off every re-audit saves as not followed: the next board
  rescore (weekly, post-deploy, or a registry reflow) rewrites each seeded scorecard it re-audits with
  `follow_declarations: false`, and so does a fresh audit from the form or `audit_website`. A flip in either direction
  makes the next rescore re-audit every seeded domain, whatever its age, so fire the manual rescore trigger after the
  flip (see [Operating the board rescore](./web-audit-operations.md#operating-the-board-rescore)).
- **Legacy client volume has fallen under the sunset thresholds** → flip `MCP_LEGACY_ENABLED`. That is a migration, not
  an emergency; it goes through the committed-edit path below. See Legacy sunset advisory.

### Flipping a secret

```bash
# Production: no --env flag.
wrangler secret put MCP_LIVE_SCORING_ENABLED   # enter: false, to disable only the cost-bearing audit path
wrangler secret put MCP_ENABLED                # enter: false, to take the whole surface offline

# Staging.
wrangler secret put MCP_ENABLED --env staging

# Production only: on staging the name is a var, so `secret put` there is API 10053.
wrangler secret put WEB_AUDIT_FOLLOW_ENABLED   # enter: false, to stop following declared hosts
```

Re-enable with the same command and the value `true`. No deploy in either direction; a warm isolate picks up the new
value on its next request once the secret propagates, roughly 5 to 10 seconds at low traffic.

### Flipping the var

`MCP_LEGACY_ENABLED` has two flip paths, and the choice is about intent rather than convenience.

**Planned sunset: committed edit through a PR.** Change the flag to `"false"` in the target environment's
`wrangler.jsonc` block and merge it. The value is part of the deploy contract, so every later deploy re-asserts it; the
change is reviewable, revertible, and durable.

**Drill or emergency: transient `--var` override.**

```bash
bun x wrangler deploy --var MCP_LEGACY_ENABLED:false              # production
bun x wrangler deploy --env staging --var MCP_LEGACY_ENABLED:false  # staging
```

Three hazards make this the second choice:

- **It ships the local bundle.** `wrangler deploy` uploads whatever the working tree built, not what is deployed. Run it
  only from a clean checkout of the branch that env serves (`main` for production, `dev` for staging) with a fresh
  `bun run build`, or the override also ships unreviewed code.
- **The next deploy silently reverts it.** Any later plain deploy, including a CI deploy fired by an unrelated merge,
  re-asserts the committed `"true"`, re-enabling the legacy lane with no notification.
- **It is not zero-deploy.** The override costs a full deploy cycle, so it is not a substitute for the secret-shaped
  switches during an incident.

Restore by deploying without the override, which reloads the committed literal:

```bash
bun x wrangler deploy --env staging   # or `bun x wrangler deploy` for production
```

## Origin posture: server-to-agent, one listed browser origin

An MCP client is an agent runtime (Claude Code, Codex, Cursor, custom CLIs) that issues no CORS preflight and sends no
`Origin`, so `POST /mcp` returns it no `Access-Control-Allow-Origin` header. A POST carrying a non-localhost `Origin`, the
site's own included, is rejected server-side with HTTP 403 and a JSON-RPC `-32000` envelope on every deployment. That
refusal also covers a CORS-simple cross-site POST, which a browser sends without a preflight.

The threat that drives this posture: a browser-reachable `/mcp` would let any malicious web page trigger `score_cli`
runs charged against the visitor's `cf-connecting-ip` rather than the attacker's. The visitor would burn their own audit
quota, then face rate-limited cache misses on their legitimate calls.

One case is revised. `MCP_BROWSER_ORIGINS` in `src/worker/mcp/browser-origins.ts` lists `https://glama.ai`, whose
Inspector at `https://glama.ai/mcp/inspector` calls the server from the visitor's browser. A request from a listed origin
reaches the read tools only: `score_cli` and `audit_website` answer `audited: false` and draw nothing from the audit
limiters, the hourly windows or the per-domain budget, so a page on that origin cannot spend a visitor's audit quota.
The request still counts against `MCP_LIMITER`. The wire detail is in the
[wire-protocol reference](mcp-wire-protocol.md#cors-for-a-listed-browser-origin). Filter the traffic in `mcp.request` on
`browser_origin: true`. To list another origin, add an entry with its evidence and revise this section and the
`AGENTS.md` paragraph; do not add a wildcard CORS header to this endpoint.

### Host validation

`POST /mcp` checks the `Host` header against a fixed allowlist declared as `MCP_ALLOWED_HOSTNAMES` in
`src/worker/mcp/server.ts`: `anc.dev`, `agentnative-site-staging.brettdavies.workers.dev`, `localhost`, `127.0.0.1`.
Anything else is answered with HTTP 403 and a JSON-RPC `-32000` envelope before the handler runs. That closes DNS
rebinding: with no list passed, the SDK derives a default only for localhost and `workers.dev` endpoints, so a custom
domain accepts whatever hostname resolves to the Worker. `www.anc.dev` never reaches the handler: the Worker redirects
every request on it to `anc.dev` first (308 for a POST, so the method and body survive).

The compare strips the port, so the bare `localhost` entry covers every port the local surfaces bind: `wrangler dev` on
8787, the Playwright `webServer`, and `preflight.sh` in local mode.

The rejection still passes through the CORS strip, so the 403 carries no `access-control-*` header. It is filterable in
`mcp.request` as `outcome: "error"` with `error_code: -32000`.

A wrong allowlist is a total MCP outage, so watch that filter after any edit to the list or to the hostnames it names:

```bash
bun x wrangler tail --env staging --format json | rg 'error_code.:-32000'
```

**`-32000` is shared, so a line carrying it is not proof of a Host rejection.** `allowedOriginHostnames` is set to the
SDK's `localhostAllowedOrigins()`, and the SDK answers an Origin rejection with the same 403 and the same `-32000`. The
list is passed explicitly because the wrapper's default adds the request's own hostname on `*.workers.dev` only, which
would let staging admit a same-origin POST that production rejects. A browser POST carrying an `Origin` that is neither
localhost nor listed lands on a log line the Host rejection cannot be told apart from, because `mcp.request` records the
request `host` from the URL and never the header or the Origin. To separate them, reproduce the call and read
`error.message`: the Host path reports `Invalid Host: <hostname>` or `Missing Host header`, the Origin path reports
`Invalid Origin: <hostname>`.

## Structured logging (`mcp.request`)

Every `POST /mcp` attempt emits **exactly one** PII-free JSON log line with `"event":"mcp.request"`. Replaces the former
`[mcp-call]` shape.

| Field              | Notes                                                                              |
| ------------------ | ---------------------------------------------------------------------------------- |
| `era`              | `legacy` or `modern` (`isLegacyRequest`)                                           |
| `method`           | `Mcp-Method` header when present; else JSON-RPC method when known                  |
| `name`             | `Mcp-Name` when present (nullable)                                                 |
| `client_name`      | Truncated from initialize / `_meta` `clientInfo` when available                      |
| `protocol_version` | From header or `_meta` when available                                              |
| `host`             | Request host                                                                       |
| `response_format`  | `sse` when the served `content-type` is `text/event-stream`, else `json`           |
| `outcome`          | `ok`, `error`, `legacy_rejected`, `rate_limited`, `disabled`, `accept_rejected`, … |
| `error_code`       | Numeric JSON-RPC transport code only (nullable); no tool payloads                  |
| `browser_origin`   | `true` for a request from a listed browser origin; absent for every other request  |
| `ms_bucket`        | `<50`, `50-200`, `200-1000`, `>1000`                                               |

No IP, slug, query text, or tool results appear in the log line. Use Cloudflare rate-limit analytics for IP triage.

### Reading `response_format`

The field records what went on the wire, not what the client asked for, so `response_format:sse` counts real streams and
nothing else.

An SSE-preferring `Accept` does not imply an SSE response. The modern lane runs `responseMode: 'auto'`, which answers a
single JSON body unless a tool emits a related message before its result. No `anc` tool reports progress mid-call, so a
modern-era request answers `application/json` whatever its `Accept` said. The legacy lane does stream: the transport
defaults to SSE, and dispatch coerces that back to JSON only for a JSON-preferring client. A modern-era
`subscriptions/listen` also streams.

Exits that never reach the MCP dispatch log `json`: the `MCP_ENABLED` kill switch (503 `text/plain`) and the Accept
rejection (406 `text/plain`) carry no MCP body, and the field answers "was this a stream". The `legacy_rejected` and
`rate_limited` exits log `json` too; both serve a JSON-RPC error envelope as `application/json`.

```bash
# --search can look empty depending on envelope shape; prefer local filter:
bun x wrangler tail --env staging --format json | rg 'event.:.mcp.request'
```

When triaging era mix before legacy sunset: filter `era:legacy` vs `era:modern` and group by `client_name`. Legacy share
alone is insufficient — review top-N legacy `client_name` values over 30 days before flipping
`MCP_LEGACY_ENABLED=false`.

## Spec revision pin

Declared spec revision `2026-07-28` is pinned in lockstep across:

1. `src/worker/mcp/instructions.ts` — `SPEC_REVISION` in handshake `instructions`.
2. `src/build/11a-discovery-emit.mjs` — server card `protocolVersion`.
3. `content/mcp-skill.md` — wire-level reference block.
4. `AGENTS.md` § MCP server — agent onboarding summary.

Legacy clients may still send `initialize` with client `protocolVersion=2025-06-18`; the SDK dual-stack answers per
pinned server revision. Tests assert literals in `tests/worker-mcp.test.ts`, `tests/build-discovery-emit.test.ts`, and
`tests/e2e/discoverability.e2e.ts`.

When upgrading `@modelcontextprotocol/server` / `agents`:

1. Bump pins in `package.json` and `bun install`.
2. Update all four surfaces above to the new declared revision.
3. Update test literals and `scripts/release/mcp-smoke.sh` checks 1–2.
4. Run `bun run build && bun test` and staging `scripts/release/mcp-smoke.sh <staging-url>` (expect 6/6 scripted
   checks).

## Rate-limit policy rationale

Two limiters, asymmetric posture. The asymmetry is intentional and documented here so a future "let's unify them"
refactor doesn't drop the security argument.

### Read tier (`MCP_LIMITER`): 60 req / 60s per IP, anon fallback allowed

Read tier keys are **era-aware**: `legacy:{hmac}` for legacy requests; `modern:{mcp-name}:{hmac}` when `Mcp-Name`
names a registered tool or resource template (from `registered_tool_names` / `registered_resource_templates` in the
catalog emit); otherwise `modern:{hmac}`. Spoofed `Mcp-Name` values fall back to `modern:{hmac}`. `{hmac}` is the
HMAC-SHA-256 of `cf-connecting-ip` under the `CLIENT_IP_HMAC_SECRET` Worker secret, and `anon` stands in when the header
is missing. With the secret unset the Worker keys nothing: `POST /mcp` answers `500` and logs a `client-key` record that
names the secret.

### Audit tier (`MCP_AUDIT_LIMITER`): 5 audits / 60min per IP, NO anon fallback

Per-request cost is non-trivial (container spawn, R2 write, DO dispatch). A shared anon bucket would be a DoS vector: an
attacker without `cf-connecting-ip` could burn the bucket and lock out every legitimate anonymous caller from auditing.
The mitigation is to reject on missing IP rather than share. The cost difference between read and audit makes the rule
asymmetric.

The hourly ceiling is enforced in two layers because the CF Rate Limiting binding only accepts `period: 10 | 60`
(validated at wrangler parse time):

- **CF binding** enforces 5-per-60-seconds burst floor.
- **KV-backed per-hour window** in `SCORE_KV` enforces the hourly ceiling.

Key shape: `mcp_audit:<hmac>:<hour_bucket>` with a 7200-second TTL (window plus one-hour grace). There's a small TOCTOU
window between read and write but it's bounded by the burst gate; worst-case overshoot is a handful of audits per hour,
not orders of magnitude.

### Tuning

Both ceilings are pre-data placeholders sized from parity with the sister `streamsgrp.com/mcp` deployment. They will be
tuned after 14 days of `mcp.request` log volume by IP and the audit-window distribution from KV; tune to keep p95
traffic under the ceiling rather than guessing.

## Staging proof (dual-stack migration)

Run after the dual-stack Worker is on staging (normally a `dev` merge deploy; a manual
`bun run build && bun x wrangler deploy --env staging` from `feat/mcp-2026-dual-protocol` is acceptable for this proof).
Requires CF Access service-token headers (same pair as `scripts/release/preflight.sh` /
`scripts/release/postflight.sh`).

### Scripted checks (6/6)

```bash
export CF_ACCESS_CLIENT_ID=…
export CF_ACCESS_CLIENT_SECRET=…
scripts/release/mcp-smoke.sh https://agentnative-site-staging.brettdavies.workers.dev
```

Expect **6/6** pass: server card `2026-07-28`, legacy initialize + 13 tools, modern list cache hints, modern
`get_scorecard` hit/miss.

**Check 6 miss input (recorded 2026-08-26):** unknown registry slugs (`nope-not-a-tool`) are validator rejection
(`isError: true`, `unrecognized_input`), not cache-miss. The smoke miss probe uses a well-formed `github_url` absent
from registry + R2 (`https://github.com/example/anc-smoke-no-scorecard`) and expects inner `found: false` +
`next_tool: score_cli`. Curated hits return `source=registry` with `entry` (not always an inline `scorecard` object).

**Legacy Accept / JSON (recorded 2026-08-26):** the agents legacy transport requires dual Accept and defaults to SSE.
Dispatch keeps the dual-Accept rewrite for the SDK, then coerces SSE → `application/json` when `detectMcpFormat`
resolved to JSON (`src/worker/mcp/coerce-json-response.ts`). Modern lane uses `responseMode: 'json'` and needs no
coerce. `createMcpHandler({ corsOptions: false })` plus `stripCorsHeaders` keep POST `/mcp` free of `Access-Control-*`
(KTD-10).

### Check 8 — telemetry (manual)

In one terminal:

```bash
# Prefer no --search first: --search can match the outer wrangler envelope oddly and look empty
# while logs are still flowing. Filter locally once lines appear.
bun x wrangler tail --env staging --format json > /tmp/mcp-tail.json
```

In another, run check 5 from the smoke script (modern `tools/list` with `clientInfo.name: anc-mcp-smoke` in `_meta`).
Confirm exactly **one** JSON log message per POST with `era=modern`, `method=tools/list`, `client_name=anc-mcp-smoke`,
`protocol_version=2026-07-28`, `host`, `outcome=ok`, `ms_bucket` — and **no** IP, slug, or tool-result fields in the
`mcp.request` payload (Cloudflare's outer tail envelope may still show request headers; that is not our log line).

**Observed 2026-08-26 (staging version `a34f7312…`, manual feature-branch deploy):**

```json
{"event":"mcp.request","era":"modern","method":"tools/list","name":null,"client_name":"anc-mcp-smoke","protocol_version":"2026-07-28","host":"agentnative-site-staging.brettdavies.workers.dev","response_format":"json","outcome":"ok","error_code":null,"ms_bucket":"<50"}
```

Scripted smoke: **6/6** (+ symmetry + live-cache `figlet` extension) green after the SSE→JSON coerce and check-6 miss
probe fix.

### Legacy lane disable (staging-only manual)

`MCP_LEGACY_ENABLED` is declared `"true"` in both `wrangler.jsonc` vars blocks, so the drill uses the transient `--var`
override rather than `wrangler secret put`, which the var binding rejects with Cloudflare API **10053**. Full shape and
hazard list: [Kill switches](#kill-switches). Temporary flip:

```bash
bun x wrangler deploy --env staging --var MCP_LEGACY_ENABLED:false
```

1. After that deploy, POST legacy `initialize` → expect HTTP 200 with JSON-RPC `{ "error": { "code": -32022, "message":
   "legacy MCP requests are disabled; use MCP 2026-07-28", "data": { "supported": ["2026-07-28"] } } }`, the request
   `id` echoed, and the shell's log line `"outcome":"legacy_rejected"` with `"error_code":-32022`.
2. Re-run modern checks 5–6 → expect pass.
3. Restore dual-stack (required for normal soak — preflight/postflight legacy recipes assume it):

```bash
bun x wrangler deploy --env staging
```

Plain deploy reloads `"true"` from `wrangler.jsonc` vars.

**Observed 2026-08-26** (staging drill after U6, on the build whose reject envelope was `-32099`): reject envelope and
`legacy_rejected` telemetry matched that build's expectations; modern lane stayed green; restore deploy returned legacy
`initialize` to `server=anc`. The `-32022` envelope above is pinned by the dispatch suite; the next staging drill
re-attests it live.

### Bundle size (U1 gate)

Recorded at implementation time (`wrangler deploy --dry-run --env staging`):

| Ref                    | Total upload | gzip       |
| ---------------------- | ------------ | ---------- |
| `origin/dev` (v1 SDK)  | 3792.53 KiB  | 745.69 KiB |
| dual-stack branch (v2) | 2164.99 KiB  | 411.56 KiB |

Manual staging deploy 2026-08-26 (with coerce): **2166.43 KiB / gzip 411.97 KiB**. Material reduction; no acceptance
waiver required.

## Legacy sunset advisory

Flip `MCP_LEGACY_ENABLED=false` in production only when **both** hold:

1. Legacy share **< 1%** of `mcp.request` volume for **30 consecutive days**.
2. Top-N legacy `client_name` breakdown reviewed — era percentage alone is insufficient; a single long-tail integrator
   may dominate the legacy bucket.

Procedure: staging-first disable → 6/6 modern smoke + legacy-off manual checklist → soak → production flip → monitor
`era:legacy` tail volume for 48h.

The production flip is the committed edit: set the top-level `vars.MCP_LEGACY_ENABLED` to `"false"` in `wrangler.jsonc`
and merge that to `main`. A sunset is a durable state change, so it belongs in the deploy contract where a later deploy
re-asserts it, not in a `--var` override that the next merge silently undoes.

## Discoverability surfaces operators own

Discovery surfaces advertise the MCP endpoint. Operators are responsible for keeping them coherent.

- `/.well-known/mcp/server-card.json`: SEP-1649 canonical server card. `protocolVersion` must match the handshake;
  `documentation` must equal the published client-skill URL (`https://anc.dev/mcp-skill.md`). Legacy aliases
  (`/.well-known/mcp`, `/mcp.json`, `/.well-known/mcp.json`) serve the same JSON body via the Worker.
- `/.well-known/api-catalog`: RFC 9727 link set; `service-desc` and `status` both point at the server card.
- `/auth.md`: the no-auth declaration. The MCP endpoint needs no sign-in, so the site publishes no OAuth metadata:
  `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/.well-known/jwks.json`, and
  `POST /oauth2/token` answer as unknown paths. A client that finds protected-resource metadata concludes it must sign
  in.
- `/.well-known/ai.txt`: `Programmatic-API: https://anc.dev/mcp` plus the support contact (`support@anc.dev`).
- `/.well-known/security.txt`: RFC 9116 contact (`security@anc.dev`); `Expires` must stay at least 300 days in the
  future (tests assert).
- `/llms.txt`: Programmatic access section listing `/mcp`, `/.well-known/mcp/server-card.json`, and the client-skill
  URL.
- `InitializeResult.instructions`: session-time summary plus a pointer back to the client-skill URL.

When the client-skill URL changes (a rename, a domain move), all surfaces have to update together. The drift gate is the
test suite; trust it, but pull the e2e suite locally before deploying to confirm.

## CORS policy

Discovery metadata is **read-only** and returns `Access-Control-Allow-Origin: *` (server card, api-catalog). This is
deliberate: automated scanners and browser-based catalog tools fetch these URLs cross-origin. No credentials or metered
operations are exposed through them.

**Server-to-agent paths omit CORS:**

- `POST /mcp` — JSON-RPC including metered `score_cli`. A browser-reachable endpoint would let any malicious page
  trigger audits charged to the visitor's IP (KTD-10).

Full prose lives in `/auth.md` under **CORS posture**. Do not add CORS to `POST /mcp` without an explicit KTD revision.

## Live-scoring kill switch interplay

`scoring_disabled`, a key in `SCORE_KV`, is the switch that stops every live CLI audit on its own: the browser form on
`/`, direct calls to `/api/score`, and the `score_cli` tool. While it is set, `score_cli` gives the same answer it gives
with `MCP_LIVE_SCORING_ENABLED` off. `MCP_LIVE_SCORING_ENABLED` is the MCP-only switch: it stops `score_cli` and leaves
`/api/score` running. Cached scorecards remain available everywhere under either switch.

When flipping for cost reasons, set `scoring_disabled`; the commands, and the up-to-90-second propagation (a 30-second
in-isolate cache plus the time KV takes to carry a change to every location), are in
[Cost guardrails](../../RELEASES.md#cost-guardrails). When flipping for an MCP-specific issue (a bug in the `score_cli`
tool, an abuse pattern via MCP), flip only `MCP_LIVE_SCORING_ENABLED`.
