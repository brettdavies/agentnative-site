# DESIGN.md — agentnative spec site

Status: PROPOSED (revision 2). Authored by `/design-consultation` on 2026-04-13, revised 2026-04-14 after first-round
feedback. Supersedes the tentative stack and visual placeholders in the CEO plan and AGENT.md where they conflict.

Companion artifacts split by role. Shipped artifacts (those a release of the site needs to build/render) live with the
rest of the shipped tree under `src/` and `scripts/`. Show-your-work research artifacts (palette analysis report,
preview HTML, concept variants) live under `docs/research/design/` on the `dev` branch only. `guard-main-docs.yml` gates
them off `main` so production stays free of engineering working notes. Research-only paths below are referenced by name;
check out `dev` to read them locally.

**Shipped — consumed by the site build, present on `main`:**

- [`src/styles/foundation.css`](src/styles/foundation.css): generated drop-in stylesheet. Contains palette custom
  properties (light default, dark via `prefers-color-scheme`, explicit `[data-theme]` overrides), typography tokens
  (`--font-sans`, `--font-mono`, scale), and the shipped 7b inline-keyword rules. `@font-face` declarations are
  deliberately NOT in this file (see §4.3). They live in the site build so the stylesheet is safe to load from any
  origin without phantom 404s. Copied byte-for-byte to `dist/css/foundation.css` by `src/build/assets.mjs`.
- [`scripts/og/og.html`](scripts/og/og.html) + [`scripts/og/og.css`](scripts/og/og.css) — production source-of- truth
  for the social card. Rendered to `public/og-image.png` by `scripts/og/generate.ts` (Playwright + Sharp, ≤150 KB PNG).

**Research / show-your-work — `dev` branch only (referenced by name, no link from `main`):**

- `docs/research/design/color-analysis.md` — show-your-work color report: culori + apca-w3 tool outputs, WCAG and APCA
  contrast tables, gamut verification, swatch preview. No CSS embedded in the report; the stylesheet is
  `src/styles/foundation.css` above.
- `docs/research/design/must-should-may-preview.html` — renders the shipped typography + 7b keyword treatment (with a 7a
  plain-bold baseline alongside for contrast) in both color modes via a three-state theme toggle (system / light /
  dark). Loads Uncut Sans from Fontshare and Monaspace Xenon from jsdelivr so the fonts render without `/fonts/`
  self-hosting. Links `src/styles/foundation.css` directly — no palette or keyword CSS inlined.
- `docs/research/design/og-concepts/` — OG image concept variants explored before settling on the production card.
- `docs/research/design/README.md` — explains the research subsystem and reproduction steps.

**Generator — `scripts/design/`** (tooling, not shipped to dist but lives on `main`):

- [`scripts/design/generate-palette.mjs`](scripts/design/generate-palette.mjs) — the script that emits both artifacts:
  writes `src/styles/foundation.css` and (on the `dev` branch) `docs/research/design/color-analysis.md`. Run via
  `cd scripts/design && bun install && bun run generate` (or `bun run scripts/design/generate-palette.mjs` from the repo
  root).

## 1. Summary

The agentnative spec site is the first proof-of-concept for an **agent-native documentation surface**. Every decision
here ladders up to one question: does this choice make the site more agent-legible without making it less human-legible?
When they conflict we default to agent-legibility. The human case survives simple HTML; the agent case does not survive
hidden state or heavy client runtimes.

**Decision A (tech stack): static-site generation from markdown via a small custom build pipeline, served by a thin
Cloudflare Worker for content negotiation.** SSG is a hard requirement; SSR and CSR are explicitly out. Astro +
Starlight is more viable in April 2026 than it was twelve months ago because three community plugins
(`starlight-dot-md`, `starlight-llms-txt`, `starlight-copy-button`) now solve most of the agent-native concerns out of
the box. It is still the second-best choice for this specific site because Starlight is built for 50- to 5,000-page
documentation sets; at nine pages, its overhead exceeds its payoff, and `Accept: text/markdown` header negotiation still
requires a Worker regardless of framework. Astro without Starlight is the credible middle ground. Flip conditions are
concrete and documented below.

**Decision B (visual system): cool-neutral palette at hue 250, navy accent in the same family, deliberately-designed
dark mode (not inverted), Pangram Pangram's Uncut Sans (body + display) paired with GitHub Next's Monaspace Xenon
(code), both OFL, self-hosted, chosen via the impeccable font-selection procedure to avoid the reflex-defaults (Inter,
IBM Plex, Fraunces, etc.), code as a first-class visual element, `prefers-color-scheme` *plus* a visible user toggle,
sticky mini-TOC on desktop.** A reproducible tool run backs palette and contrast work; see
`docs/research/design/color-analysis.md` for inputs, outputs, WCAG + APCA numbers, and every clamped value. The
foundation stylesheet (palette + typography tokens + keyword rules) lives at `src/styles/foundation.css`. `@font-face`
declarations live in the site build, not the foundation (see §4.3). MUST / SHOULD / MAY keywords ship option 7b (inline
color only). The originally-proposed 7b-plus side-stripe variant was pulled after it hit impeccable's banned-pattern
list, with block-level alternatives (leading tag, background fill) deferred to live-site iteration. Preview at
`docs/research/design/must-should-may-preview.html`.

**JS posture.** Pragmatic. JS is fine; the total homepage budget is 2 MB. We still reject shipping a framework runtime
for state the site does not use, we still do syntax highlighting at build time, and we still treat every new dependency
as an opt-in that needs a one-line justification in this file. But the bar is "does it earn its place," not "is it under
a byte count." Use the native Clipboard API directly (which needs no library), and when a browser-quirk floor genuinely
demands one, name it.

Both decisions assume the invariants restated in §3.4: markdown is the source of truth, same `.md` renders the HTML and
is served raw for content negotiation and `llms-full.txt`, stable per-principle anchors, `llms.txt` + `llms-full.txt` at
root, Schema.org `TechArticle` JSON-LD per page, mobile-first, a11y baseline, SSG hard.

## 2. Reference survey

Eight sites studied, mixed across the three groups in the session spec. One paragraph each.

### Group 1 — starred references

**developers.cloudflare.com.** Astro + Starlight; the stack-default benchmark. Borrow: tight type rhythm, generous
vertical whitespace between prose and code, distinct code-block background with unobtrusive border, a copy button on
every fenced block, tabbed language samples where they add signal, dark mode that looks intentional rather than
auto-inverted, stable anchor targets with an on-hover anchor affordance, sidebar TOC that tracks scroll position. Avoid:
the full Starlight chrome (breadcrumbs, "on this page" floating TOC, version switcher, search overlay) for a nine-page
site; the marketing-adjacent navigation. One-line vibe: "RFC written in a codebase with a styleguide." Tech: Astro 6 +
Starlight 0.38 + Cloudflare Pages/Workers; server-rendered, ≤~40 KB JS per page, Shiki via expressive-code.

**clig.dev.** Single-column, centered, ~700 px measure, geometric sans with generous leading, muted neutral palette,
understated navy accent, all content on one page with anchors. Borrow: the confidence to commit to one long page; the
restrained palette; the subtle `<h2>` separators that double as section breaks without decorative lines; the quiet
footer that reads like a colophon. Avoid: the slightly clubby author-first framing (agentnative speaks as a standard,
not a person); the code blocks under-index on density (we will be code-heavier). One-line vibe: "a well-edited zine on
how to build CLIs." Tech: Jekyll-ish static; effectively plain HTML.

**github.com/brettdavies/lmgroktfy.** Vibe-calibration only. Borrow: honest product copy, minimal chrome, the "it is
obvious what this is" feel. Avoid: the product-landing gradient and form-forward layout; this is a spec site, not a
product page. One-line vibe: "single-purpose, confident." Tech: not directly knowable from the surface.

### Group 2 — other spec and standards surfaces

**12factor.net.** Numbered-principle layout the agentnative spec structurally resembles, anchor-per-principle, RFC
voice. Borrow: the numbered-section pattern; the confidence to have no sidebar nav and rely on in-page anchors. Avoid:
the dated visual (serif body, flat blue links, '90s table-of-contents chrome); the lack of any visual treatment on code.
One-line vibe: "a standard that has aged like a standard, honestly." Tech: static HTML, likely Jekyll.

**rust-lang.org/book.** The code-heavy reference point. Borrow: generous code-block padding; mono that actually renders
as mono on every platform; syntax highlighting that prefers readability over rainbow; left sidebar `<details>`-style TOC
on desktop; the way inline `code` and block code share a visual family. Avoid: the mdBook default chrome (print button,
in-header search, theme switcher) since we do not need them; the slightly heavy dark theme. One-line vibe: "a textbook
that wants to be referenced." Tech: mdBook; static HTML with a small client-side search bundle.

**json-schema.org** and **semver.org** as a pair. Both tiny, authoritative, text-first. Borrow from semver: the
near-absurd simplicity of a single page with an anchored list of MUST/SHOULD statements, readable in a single scroll,
citable by fragment; the footer-only attribution. Borrow from json-schema: the distinction between the spec surface and
the implementation surface (we mirror this: the site is the spec, the CLI repo is the implementation). One-line vibe:
"the shortest document that could possibly replace itself." Tech: both plain HTML / static.

### Group 3 — agent-native and AI-dev surfaces

**anthropic.com/claude/docs.** Clean, dense, type-led; code blocks treated as equal citizens to prose; dark mode by
default on many paths. Borrow: the way code is centered in the reading flow rather than pushed to a sidebar; the
prompt-and-response pair as a native layout; the restraint on decoration. Avoid: the corporate nav chrome (we have no
product to sell); the soft-rounded cards (clashes with RFC voice). One-line vibe: "engineering docs that trust the
reader." Tech: Next.js; not a template we would reach for at our scale.

**llmstxt.org.** The canonical source for the `llms.txt` convention we are implementing. Borrow: the willingness to be
small; the specification-first layout; the direct example in the middle of the page rather than linked off. Avoid: the
mixed-body feel (drifts between spec, blog post, and FAQ). One-line vibe: "a proposal that is also the worked example."
Tech: static; plain HTML.

### Reference benchmark, not a candidate

**Mintlify.** Commercial platform; ships the full agent-native documentation surface natively: auto `/llms.txt`,
`/llms-full.txt`, `.md` URL suffix, `Accept: text/markdown` content negotiation, `Link` and `X-Llms-Txt` response
headers, and a `noindex` hint on the markdown variant so search engines don't double-index. If we were publishing a
product docs site for a for-profit tool we would seriously evaluate it. For a standard we own end-to-end and publish
under our own domain, it is a useful reference for what "done" looks like, not a platform to buy into.

## 3. Decision A — tech stack

### 3.1 Hard requirement: SSG

Static site generation, full stop. HTML rendered from markdown at build time, uploaded as static assets, served from
edge storage via a Worker for routing. This is non-negotiable for three reasons:

1. **Agent cacheability.** Agents fetch, reuse, and cite URLs. Static HTML is identical byte-for-byte across fetches,
   cache cleanly at every layer, and never depend on a live server.
2. **Tail-risk floor.** The site stays reachable even if the build pipeline breaks. Last good commit is always a
   deployable artifact.
3. **Thesis fit.** The `Accept: text/markdown` and `.md` suffix behavior become trivial when the markdown source **is**
   the artifact: the Worker serves bytes, it doesn't synthesize them.

SSR is out because it adds a runtime dependency (on every request) for content that does not change between deployments.
CSR is out because it puts the single most important thing on the site (the spec text) behind a client runtime, which
defeats the agent case entirely.

### 3.2 Candidates evaluated

1. **Plain HTML from markdown via a small custom build pipeline + Cloudflare Worker** (CEO plan's default)
2. **Astro + Starlight** (with `starlight-dot-md`, `starlight-llms-txt`, `starlight-copy-button`)
3. **Astro without Starlight**
4. **Hugo + Cloudflare Worker shim** for content negotiation
5. **Eleventy + Cloudflare Worker shim**
6. **Writing HTML by hand** (no markdown source); listed to reject

Explicitly NOT a candidate: Cheng Lou's Pretext (per session spec; no image-wrapping need).

### 3.3 Scored table

Scoring 1 (bad) to 5 (great). "MD-SoT fit" = markdown-source-of-truth fit. "CN story" = content-negotiation story for
`/p1.md` **and** `Accept: text/markdown` header on the same URL. "CF deploy" = Cloudflare deploy story. "Std iter" =
maintenance cost when the standard iterates. "Thesis fit" = alignment with the agent-native documentation surface
philosophy.

| Criterion                 | Plain+Worker | Astro+Starlight | Astro alone | Hugo+Worker | Eleventy+Worker | Hand-HTML |
| ------------------------- | -----------: | --------------: | ----------: | ----------: | --------------: | --------: |
| Simplicity                |            5 |               3 |           4 |           3 |               3 |         5 |
| Bloat risk                |            5 |               3 |           4 |           4 |               4 |         5 |
| MD-SoT fit                |            5 |               5 |           5 |           5 |               5 |         1 |
| CN story (`.md` + Accept) |            5 |               4 |           4 |           4 |               4 |         5 |
| Clickable codeblock       |            5 |               5 |           5 |           4 |               4 |         5 |
| Tabbed multi-lang code    |            5 |               5 |           4 |           3 |               3 |         4 |
| Theme-toggle + prefers-cs |            5 |               5 |           5 |           5 |               5 |         5 |
| CF deploy                 |            5 |               5 |           5 |           4 |               4 |         5 |
| Std iter cost             |            4 |               3 |           4 |           4 |               4 |         1 |
| Thesis fit                |            5 |               4 |           4 |           4 |               4 |         1 |
| **Total (/50)**           |       **49** |          **42** |      **44** |      **40** |          **40** |    **37** |

Changes from revision 1:

- **Astro + Starlight moved 35 → 42** on the strength of `starlight-dot-md` solving the `.md` suffix,
  `starlight-llms-txt` solving index generation, `starlight-copy-button` shipping a tested copy UX, and Starlight 0.38
  treating dark-mode toggle as built-in (the CEO plan's no-toggle stance is softened per user direction).
- Astro-alone moved 43 → 44 to match the revised theme-toggle criterion.
- Plain+Worker holds at 49; MD-SoT fit and thesis fit are unchanged by ecosystem movement.
- Hand-HTML unchanged; still rejected.

### 3.4 Recommendation

**Ship on plain HTML generated from markdown by a ≤200-line build script, routed by a ≤80-line Cloudflare Worker.** This
is still the right call, and the argument has tightened since revision 1.

What the build step does, in order: read `content/*.md`, parse with `unified` (`remark-parse` + `remark-gfm`), extract
headings for anchor generation (`rehype-slug`), syntax-highlight with `shiki` at build (emits dual-theme inline styles),
convert to HTML with `remark-rehype` + `rehype-stringify`, template into a single shared HTML shell, write
`dist/*.html`, copy source `.md` files to `dist/*.md`, generate `dist/llms.txt` and `dist/llms-full.txt` from the
content index, emit `dist/sitemap.xml`, `dist/og-image.png`, and its content-hashed copy `dist/og-image-<hash>.png`
(both copied from `public/og-image.png`; see §3.4.1, §4.13, and `scripts/og/generate.ts`). Dependencies are all
build-time and pinned.

The Worker serves static assets from `env.ASSETS` with a markdown-twin content-negotiation branch. A request receives
the `.md` twin when the path ends in `.md`, when `Accepts(req).type(['text/html', 'text/markdown', 'text/plain'])`
resolves to markdown or plain text (proper RFC 7231 q-value parsing via the
[`accepts`](https://www.npmjs.com/package/accepts) npm package, because bare `includes("text/markdown")` mishandles
`q=0` rejections and comma-separated media ranges), or, when the client states no content-type preference (`Accept`
absent or `*/*`), when its `User-Agent` is on a strict allowlist of CLI tools and AI on-demand user-fetchers (`curl`,
`wget`, `ChatGPT-User`, `Claude-User`, `Perplexity-User`, and peers). An explicit `Accept` wins over the User-Agent
path, so browsers, Googlebot, and AI training/search-index crawlers stay on HTML. Extensionless HTML and markdown
responses carry `Vary: Accept, User-Agent` because the twin is negotiated on the same URL; explicit `.md` is one
representation and omits `Vary`. Every HTML response carries `Link` and `X-Llms-Txt` (the Mintlify pattern); the
markdown variant carries `X-Robots-Tag: noindex` so search engines do not double-index. Deploy is `wrangler deploy`.
Rollback is `wrangler rollback`.

**Static-asset binding (A12).** `env.ASSETS` is the
[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) binding, configured in
`wrangler.jsonc` with `assets.directory = "./dist"` and `assets.binding = "ASSETS"`. NOT KV. NOT R2. NOT the legacy
`@cloudflare/kv-asset-handler` package. `env.ASSETS.fetch(request)` resolves static files from `./dist` with
`html_handling: "auto-trailing-slash"` applied by the platform.

**Response headers (A8).** Exact values pinned here so the Worker and tests agree:

- **HTML responses** carry `Link: </p<n>.md>; rel="alternate"; type="text/markdown"` and `X-Llms-Txt: /llms.txt`.
- **Markdown responses** carry `Content-Type: text/markdown; charset=utf-8` and `X-Robots-Tag: noindex`.
- **Result pages** (`/score/<target>`, its `/md` twin, and the negotiated markdown form) carry two alternates in `Link`:
  `</score/<target>/md>; rel="alternate"; type="text/markdown"` and
  `</score/<target>/json>; rel="alternate"; type="application/json"`, byte-equal to the page's `<head>` alternates. The
  `/json` representation carries no `Link` and no `Vary`.
- **Website result pages** (`/score/<host>`, HTML) are indexable when the host is seeded or its headline score
  (`score.relative`, else `score_pct`, else 0) clears the score floor of 70, and carry `X-Robots-Tag: noindex` below
  that. The floor is one shared constant, `SCORE_FLOOR_PCT` in `src/shared/score-floor.ts`, which every floor decision
  reads: badge copy and band color, the leaderboard callout, this indexing rule, a curated site's followed link, website
  sitemap entries, and the star-rating markup (§4.14). A headline that is not a number never clears it. The `/md` twin
  and the `/json` representation carry `noindex` at every score, as does the in-flight 202.
- **Validators.** A Worker-built 200 markdown response, or a result page's 200 JSON, without `no-store` carries a strong
  `ETag`: the first 32 hex digits of the SHA-256 of its body, quoted. Static assets keep the asset binding's tag. A
  Worker-built HTML page carries none: Cloudflare Web Analytics automatic setup injects its beacon into HTML at the edge
  and removes the tag, so production HTML has no validator, a limit accepted at the site's crawl volume. The gateway
  `fetch` removes `If-None-Match` before the cache and the asset binding see the request, and answers a `GET` or `HEAD`
  whose `If-None-Match` matches the 200's tag under weak comparison, or is `*`, with a 304 carrying the 200's headers
  minus `Content-Length`. No response carries `Last-Modified`: a content date does not move when the template, the
  stylesheet hash, or a board changes the bytes.
- **Every https response** to a host other than a loopback name (`localhost`, `127.0.0.1`, `[::1]`) carries
  `Strict-Transport-Security: max-age=31536000`, set by the gateway `fetch`. It names no `includeSubDomains` and no
  `preload`.

**Cache strategy (P4).** Three classes, written only by `applyHeaders` (`src/worker/headers.ts`). A route that knows
more than the path can tell passes the class it served (the result route: a curated slug and a live binary share a path
shape); a 4xx/5xx or an always-MISS path is MISS regardless.

- **HIT-1d** — bake-at-build HTML/markdown (`/about`, `/p1`–`/p8`, bare `/audit`, curated `/score/<slug>` and its `/md`
  twin, `/mcp-skill`, `/mcp-docs`, other spec/docs pages without a live board), plus `/api/web-audit/version`, a JSON
  signal whose values only a deploy moves. Browser: `Cache-Control: public, max-age=300, stale-while-revalidate=60` (no
  `s-maxage`; that re-arms the custom-domain zone HIT that stored the Worker response and dropped `Vary`). Edge:
  `Cloudflare-CDN-Cache-Control: public, max-age=86400`. Extensionless pages keep `Vary: Accept, User-Agent`. Explicit
  `.md` and the JSON signal are one representation (no `Vary`). A new Worker version starts with an empty cache
  (`cache.cross_version_cache` stays off). Path-keyed `/llms.txt`, `.json`, `.svg`, and the curated `/score/<slug>/json`
  keep `Cache-Control: public, max-age=300, s-maxage=86400, stale-while-revalidate=60` with no `Vary`.
- **HIT-min** — the live board and live results, every representation alike: `/`, `/index.md`, `/cli`, `/cli.md`,
  `/scorecards`, `/scorecards.md`, and their `?lane=`/`?view=` queries; `/sitemap.xml`, which the Worker dates from the
  same board data; a live or branch-scoped `/score/<target>` with its `/md` and `/json`; and a website `/score/<host>`
  with its `/md` and `/json`. Browser: `Cache-Control: public, max-age=0, must-revalidate` so a tag purge is visible on
  the next navigation. Edge: `Cloudflare-CDN-Cache-Control: public, max-age=300`. `Cache-Tag: home` on `/`,
  `/index.md`, `/cli`, `/cli.md`, `/scorecards*`, and `/sitemap.xml`; `web:{host}` on a website result; `cli:{binary}`
  on a live CLI result and `cli:{owner}/{repo}@{branch}` on a branch run. The Durable Object purges the `cli:` tag after
  its R2 write; the web stream and the rescore workflow purge `web:{host}` with `web` and `home`. `/audit` with a query
  string is HIT-min with no tag, so a prefill hop never mints a day-long edge key. Explicit `.md` and `/md` twins and
  `/json` still have no `Vary`.
- **MISS** — every-request `Cache-Control: no-store` plus `Cloudflare-CDN-Cache-Control: no-store`, untagged.
  `/scoring*`, `GET` and `POST /mcp` (the protocol endpoint sets `no-store` itself and never enters the cached
  entrypoint), `/api/score`, a `/score/<target>?v=` fetch, the 202 in-progress `/json`, and every Worker 4xx/5xx
  (including a never-audited `/score/<target>`). A stored 5xx would otherwise become a skip-Worker HIT.

Hashed immutable assets (fonts at `/fonts/*`, the social card at its content-hashed `/og-image-<hash>.png`) carry
`Cache-Control: public, max-age=31536000, immutable`. `/og-image.png` serves the current card on the short cache.

**404 handling (A10).** Uses the Workers Static Assets default 404 body; no custom 404 page in v0.

**Why this wins for this site, specifically.**

- **Nine pages.** Everything a framework provides by default (sidebar nav, search indexing, component library,
  multi-version switcher) is either unused or faintly in the way.
- **Content-negotiation semantics stay in one file we own.** Even with Starlight's plugin ecosystem,
  `Accept: text/markdown` on the same URL is not a plugin; it is a Worker concern. If the Worker exists regardless, the
  framework's incremental value for this site collapses to "it generates the HTML shell," which we can do in ~40 lines
  of templating.
- **Plugin supply chain.** With Astro + Starlight + three agent-native plugins, we depend on four moving parts
  maintained by different humans on different release cadences. Each Starlight major-version upgrade risks plugin lag.
  Plain+Worker depends on `unified` and `shiki`, both mature and move slowly in breaking ways.
- **Dogfooding the spec's own thesis.** The standard says "small, explicit, composable tools." The site's architecture
  is part of the spec's argument.
- **Upgrade cost over a decade.** HTML does not churn. CommonMark and Shiki are reasonable to pin and replace.

**Cost honestly stated.** We write ~200 lines of build script. We write ~80 lines of Worker. We do not get Starlight's
prebuilt components free. Specifically, we hand-wire click-to-copy (native Clipboard API, ~40 lines), anchor-copy
buttons (~30 lines), and CSS-only tabbed code (radio/`:checked`, ~60 lines CSS, no JS). The theme toggle (§4.9) is ~40
lines of JS + CSS. Total hand-rolled surface ≈ 450 lines across HTML template + Worker + JS + CSS, plus the build
script. Auditable in one sitting.

**CI pipeline (A9).** `.github/workflows/ci.yml` runs on every `pull_request` and must pass before merge:

```text
markdownlint-cli2  →  bun run build  →  bun test  →  bun x playwright test
                  →  bun x @lhci/cli autorun  →  bun x wrangler deploy --dry-run
```

Each stage gates the next. `bun test` includes the three CRITICAL regression snapshots (anchor-slug, `llms.txt` shape,
markdown byte-equivalence) from the eng review. Lighthouse CI asserts the 800 KB page-payload regression gate on `/p1`
(§4.8.1); merge-blocking, scoped to catch runaway growth, not enforce an absolute target. `wrangler deploy --dry-run`
validates the Worker + assets bundle without publishing. A separate `.github/workflows/deploy.yml` runs on push-to-main
and performs the real `wrangler deploy` via `cloudflare/wrangler-action@v3`.

### 3.4.1 Content layout and build contract

The site's copy lives under `content/`. The build step concatenates the principle files into the single long index page
at build time, AND renders each principle to its own per-URL endpoint so per-principle citations (`/p3`, `/p3.md`)
resolve independently.

**File layout (source):**

```text
content/
  _intro.md                                           # framing text above the principles on the index page
  principles/
    p1-non-interactive-by-default.md
    p2-structured-parseable-output.md
    p3-progressive-help-discovery.md
    p4-fail-fast-actionable-errors.md
    p5-safe-retries-mutation-boundaries.md
    p6-composable-predictable-command-structure.md
    p7-bounded-high-signal-responses.md
  check.md
  about.md
```

Filename convention for principles is load-bearing: `p<n>-<slug>.md` where `<slug>` matches the locked anchor IDs in
§3.5. The build derives per-principle URLs (`/p<n>`), anchor slugs (`#p<n>-<slug>`), and the order of concatenation from
the filename. No separate manifest file, no frontmatter ordering key.

**Build-step outputs (`dist/`):**

| Source                                                           | Emitted as               | Notes                                                                                                                                                                                                            |
| ---------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_intro.md` + `principles/p[1-7]-*.md`                           | `index.html`, `index.md` | Intro concatenated with all seven principles in numeric order; each principle wrapped in `<section id="p<n>-<slug>">`.                                                                                           |
| `principles/p<n>-<slug>.md`                                      | `p<n>.html`, `p<n>.md`   | Per-principle page. HTML has the same header/footer chrome as index; markdown is the source behind a `title`/`description`/`url`/`dateModified` frontmatter block (§4.14), site-relative links made absolute.    |
| `check.md`                                                       | `check.html`, `check.md` | Sub-page; flat layout (not `check/index.html`); no mini-TOC.                                                                                                                                                     |
| `about.md`                                                       | `about.html`, `about.md` | Sub-page; flat layout (not `about/index.html`); no mini-TOC.                                                                                                                                                     |
| all principle files (titles + slugs)                             | `llms.txt`               | llmstxt.org index: project title, one-paragraph summary, H2-delimited "Principles" section listing all seven with their `.md` URLs.                                                                              |
| `_intro.md` + `principles/p[1-7]-*.md` + `check.md` + `about.md` | `llms-full.txt`          | Concatenation of everything, each section delimited per the A5 format block below (`# <Title>` heading, `Source:` + `Canonical-Markdown:` URL headers, body, `---` separator); single-fetch endpoint for agents. |
| all URLs                                                         | `sitemap.xml`            | Plain sitemap; no priority hacks. Each `<lastmod>` is the page's content date (§4.14); the Worker dates a seeded web result, which renders from R2, when it serves the file.                                     |
| brief in §4.13                                                   | `og-image.png`           | Generated out-of-band via `bun run og` (Playwright→Sharp→PNG, see `scripts/og/generate.ts`); committed. Not regenerated on every build.                                                                          |

**Static asset + CSS + JS pipeline (A2, C3):**

| Source                      | Emitted as                                  | Notes                                                                                                                                                                                                                                   |
| --------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/styles/foundation.css` | `dist/css/foundation.css`                   | Byte-for-byte copy (C3). `cmp -s src/styles/foundation.css dist/css/foundation.css` passes. Source of truth for palette + type tokens + RFC-keyword color rules.                                                                        |
| templated `site.css`        | `dist/css/site.css`                         | Additive-only: `@font-face` (Uncut Sans + Monaspace Xenon), layout (grid, measure, mini-TOC sticky), code-block chrome, theme-toggle widget, copy-button widget, Shiki dual-theme CSS bridge (§4.6). No overrides of foundation tokens. |
| `public/fonts/*.woff2`      | `dist/fonts/*.woff2`                        | Self-hosted variable woff2 files per §4.3. Served under `/fonts/`, not `/assets/fonts/`. `@font-face` in `site.css` references `/fonts/…`.                                                                                              |
| `src/client/theme-init.ts`  | inline `<script>` in `<head>` of every HTML | Compiled + minified by `bun build`, then INLINED (not `<script src>`) so the `[data-theme]` attribute is on `<html>` before first paint, preventing dark-mode flash.                                                                    |
| `src/client/theme.ts`       | `dist/js/theme.js`                          | Loaded via `<script defer>` in `<body>` close. Handles toggle clicks, `localStorage` writes, `matchMedia` change events.                                                                                                                |
| `src/client/clipboard.ts`   | `dist/js/clipboard.js`                      | Loaded via `<script defer>`. Click-to-copy on every `<pre>` + copy-anchor on every heading. Uses `navigator.clipboard.writeText` with the pre-2022 Safari fallback from §4.8.                                                           |

The HTML shell emits exactly two `<link rel="stylesheet">` tags in `<head>`, in this order:

```html
<link rel="stylesheet" href="/css/foundation.css">
<link rel="stylesheet" href="/css/site.css">
```

Foundation first, site second; cascade order is load-bearing. `site.css` additive rules override nothing in
`foundation.css`; it supplies what foundation deliberately omits (see §4.3 `@font-face` rationale).

**Asset resolution (A4).** Under `html_handling: "auto-trailing-slash"` + flat layout (all nine HTML files at `dist/`
root alongside their `.md` twins):

| Request path | Resolution                                                     |
| ------------ | -------------------------------------------------------------- |
| `/p3`        | 200 → serves `dist/p3.html`                                    |
| `/audit`     | 200 → serves `dist/audit.html`                                 |
| `/about`     | 200 → serves `dist/about.html`                                 |
| `/audit/`    | 301 → redirects to `/audit` (the Worker upgrades the 307)      |
| `/p3.html`   | 307 → redirects to `/p3`                                       |
| `/p3.md`     | 200 → serves `dist/p3.md` (no html_handling applies; not HTML) |

Canonical URLs are extension-less, no trailing slash, uniform across all nine pages (`/`, `/p1`…`/p7`, `/audit`,
`/about`). No `check/index.html` / `about/index.html` asymmetry.

**`llms-full.txt` per-section format (A5).** Each section (`_intro`, p1…p7, `check`, `about`) is emitted in this exact
shape, concatenated in source order, separated by a bare `---` line:

```text
# <Title>

Source: <html-url>
Canonical-Markdown: <md-url>

<body markdown, verbatim from source>

---
```

Example: the `p3` section opens with `# Progressive help discovery`, then `Source: https://anc.dev/p3`,
`Canonical-Markdown: https://anc.dev/p3.md`, a blank line, the file body, a blank line, `---`. Agents consuming
`llms-full.txt` can split on `^---$` to recover individual sections and resolve per-section citations to either the HTML
or the markdown twin.

**Build-step semantics:**

- **Order is by filename.** `p1-...md` ships first, `p7-...md` last. Files sort lex-numerically. Introducing `p8-...` in
  a future revision extends the list without any manifest edit.
- **Markdown source round-trip is byte-equivalent.** The `/p3.md` endpoint serves exactly the bytes of
  `content/principles/p3-progressive-help-discovery.md`: no re-rendering, no re-wrapping. The HTML path at `/p3` and `/`
  is a derivative. If the site render ever drifts from the source (e.g., adds presentational markup the source does not
  have), the markdown channel wins.
- **`content/_intro.md` is the only hand-authored framing text.** Everything else is either principle content or
  sub-page content. No site-render concerns leak into `_intro.md` (no chrome, no TOC fragments, no header duplicates).
- **Shiki + remark plugins** (the inline-keyword pass from §4.7) run during HTML render only. The source `.md` stays
  untouched: the `/p3.md` response has `MUST` / `SHOULD` / `MAY` as plain uppercase, no class wrappers.

A ~200-line Node build script implements this. Pseudocode sketch (not the final code, lives in `scripts/build/` once the
implementation session starts):

```js
// Sort principle files by their leading `p<n>-` numeric prefix.
const principles = await sortedGlob("content/principles/p*-*.md");

for (const p of principles) {
  const { slug, n } = parseFilename(p);       // e.g., "p3", "progressive-help-discovery"
  const html = await renderMarkdown(p);       // unified → remark → shiki → rehype
  await writeHtml(`dist/p${n}.html`, wrapChrome(html, { anchor: `p${n}-${slug}` }));
  await writeFile(`dist/p${n}.md`, await readFile(p));
}

const indexHtml = wrapChrome(
  (await renderMarkdown("content/_intro.md")) +
    (await Promise.all(principles.map(renderPrinciple))).join("\n"),
  { isIndex: true }
);
await writeHtml("dist/index.html", indexHtml);
await writeFile("dist/index.md", concat("content/_intro.md", ...principles));

await writeFile("dist/llms.txt",      buildLlmsIndex(principles));
await writeFile("dist/llms-full.txt", buildLlmsFull(principles, "content/audit.md", "content/about.md"));
await writeFile("dist/sitemap.xml",   buildSitemap([...principles, "check", "about"]));
```

### 3.5 Invariants (hold regardless of stack)

Markdown is the source of truth. Same `.md` renders the HTML and is served raw for `/p1.md`, `/p1` under
`Accept: text/markdown`, and `/llms-full.txt`. `llms.txt` + `llms-full.txt` at site root per llmstxt.org. Schema.org
`TechArticle` JSON-LD in every HTML `<head>`. **Anchor slugs LOCKED, do not rename:** `#p1-non-interactive-by-default`,
`#p2-structured-parseable-output`, `#p3-progressive-help-discovery`, `#p4-fail-fast-actionable-errors`,
`#p5-safe-retries-mutation-boundaries`, `#p6-composable-predictable-command-structure`,
`#p7-bounded-high-signal-responses`. No tier keyword (MUST/SHOULD/MAY) in the slug. Once shipped these are permanent
citation primitives. Any rename breaks every inbound link, blog quote, HN comment, or agent citation. If a principle is
merged or split in the upstream `principles/` source, follow the propagation protocol in `principles/AGENTS.md` and
treat the old slug as a permanent 301 target. Version and date in footer. Deploy on Cloudflare Workers with Static
Assets. SSG hard. Mobile-first. A11y baseline: skip-link, semantic landmarks, `prefers-reduced-motion`,
`:focus-visible`, contrast verified in `docs/research/design/color-analysis.md`. `Link` and `X-Llms-Txt` response
headers advertising the indexes. `X-Robots-Tag: noindex` on the markdown variant to prevent search-engine
double-indexing.

### 3.6 Second-best: Astro without Starlight

Scores 44/50 and is the credible fallback. Gives us a tested markdown pipeline, zero client JS by default, first-class
Shiki integration via `@astrojs/markdown-remark`, and the Astro CLI/dev-server ergonomics a hand-rolled build lacks. It
loses to plain+Worker on thesis fit (we still ship a framework) and on CN story parity (Astro emits `/p1/index.html`; we
either adopt a slightly non-conventional URL shape, configure output to flatten to `/p1.html`, or implement the `.md`
suffix in the Worker the same way as plain-HTML, in which case we kept the Worker work and paid for Astro anyway). Good
choice if Brett wants the dev-server comfort and the community-maintained markdown pipeline.

### 3.7 Flip conditions (what would change the recommendation)

- **Scope crosses ~20 pages.** Hand-built navigation, per-page frontmatter wrangling, and a custom search solution start
  eating more time than a framework would. At ~20 pages we revisit Astro-alone; at ~40 we revisit Starlight.
- **Versioning becomes real.** Phase 2+ work (docs/TODOS.md P2) introducing per-version spec rendering tips toward a
  framework with first-class version handling. Starlight earns its keep here.
- **Client-side search becomes a requirement.** We do not need it for nine pages, but a "search across all principles"
  add-on requires either a 20–50 KB client bundle (pagefind, flexsearch) or a server endpoint.
- **We share a docs theme across multiple properties.** If `agentnative-site`, `davies.fyi`, and a future third site
  converge on a common layout, moving all three to a shared Astro theme is cheaper than maintaining three bespoke
  pipelines.

### 3.8 Delta from the CEO plan

Clarification for `/plan-eng-review`: the AGENT.md phrase "no build pipeline beyond the Worker's CommonMark render step"
should be amended. The CommonMark + Shiki render happens at **build time** on the author's machine (and in CI), not at
request time in the Worker. The Worker only routes. This matches the Shiki-at-build guidance in the agent-native
documentation surface pattern at
`docs/solutions/architecture-patterns/agent-native-documentation-surface-2026-04-13.md`.

### 3.9 Skill distribution: `/skill`, `/skill.json`, and the hosted package

One tree, one package, one record. The skill's files live in this repo under `skill/agent-native-cli/`. The build packs
the git-tracked files into one archive and emits a record that every surface projects from, so a version, a digest, and
an install command cannot differ between the surfaces that state them. Agents fetch `/skill.json` (canonical,
machine-primary). Humans fetch `/skill` (HTML render, identical commands).

**Architecture: agent-primary.** The JSON is the contract; the HTML is a templated render. v1 ships singular `/skill`
for the single advertised skill (`agent-native-cli`); per-skill `/skill/<name>` URLs remain deferred until N>1. When a
second skill ships, `/skill` becomes an index and per-skill content moves under `/skill/<name>`. The Worker's
JSON-extension dispatch is already shape-agnostic, so no Worker code change is anticipated for that transition.

**Package (`src/build/skill-package.mjs`).** The builder lists the tracked files with `git ls-files -s`, sorts them by
path, and writes a `ustar` archive with owner and group IDs 0, `mtime` 0, no owner names, and the index's mode (`0644`
or `0755`), inside a gzip stream of stored deflate blocks with header bytes `1f 8b 08 00 00 00 00 00 00 ff`. The bytes
depend on the tracked tree and its index modes alone, so one tree has one SHA-256. The build fails by path on a tracked
symlink, a file whose name starts with a dot, a path over 100 bytes, or a path segment outside `[A-Za-z0-9._-]`, because
the installer enforces the same rules, and on a `VERSION` that is not one SemVer line. The archive's root holds
`SKILL.md`, with no wrapper directory.

**URLs.** The package adds two URLs under `/.well-known/agent-skills/agent-native-cli/`:

| URL                | Content                                                | Cache                                 |
| ------------------ | ------------------------------------------------------ | ------------------------------------- |
| `<version>.tar.gz` | The archive, `application/gzip`, no `Content-Encoding` | `public, max-age=31536000, immutable` |
| `VERSION`          | The version, one line, `text/plain; charset=utf-8`     | Path-keyed short cache                |

Both answer with `Access-Control-Allow-Origin: *` and `X-Robots-Tag: noindex`, and neither carries a markdown twin, a
`Link` header, or `Vary`: each has one representation, and a client that hashes the bytes must receive them unchanged.
`/.well-known/agent-skills/index.json` lists the skill as an `archive` entry whose `url` and `digest` equal the record's
`source.url` and `source.digest`.

**Source split.** `src/data/skill/skill.json` holds only the stable fields (identity, description, license,
`destinations`, `uninstall`, `skill_page_html`). The build owns `version`, `source`, `install`, `update`, and
`anc_min_version`, and `loadSkillData()` rejects a source that carries one of them, so the source cannot disagree with
the package. Other failures reject the build at startup too: a missing required key, an empty `destinations` map, a
destination that does not start with `~/` or end with `/agent-native-cli`.

**`/skill.json` shape (`schema_version` 1; only keys are added):**

| Key                 | Type    | Notes                                                                                         |
| ------------------- | ------- | --------------------------------------------------------------------------------------------- |
| `schema_version`    | integer | `1`. Bump on incompatible structural change.                                                  |
| `type`              | string  | `"agent-skill"`.                                                                              |
| `name`              | string  | `"agent-native-cli"`. Slug, kebab-case.                                                       |
| `version`           | string  | SemVer, read from `skill/agent-native-cli/VERSION`.                                           |
| `description`       | string  | One sentence.                                                                                 |
| `principles_url`    | string  | `https://anc.dev/p1`.                                                                         |
| `license`           | string  | `"MIT OR Apache-2.0"`.                                                                        |
| `source.type`       | string  | `"archive"`.                                                                                  |
| `source.url`        | string  | The archive URL for this version, on the origin the build targets.                            |
| `source.digest`     | string  | `sha256:` plus 64 lowercase hex characters, over the archive's bytes.                         |
| `source.size`       | integer | The archive's length in bytes.                                                                |
| `source.media_type` | string  | `"application/gzip"`.                                                                         |
| `source.files`      | array   | One `{path, digest, size}` object per packed file, sorted by path.                            |
| `destinations`      | object  | Per-host map: `claude_code`, `codex`, `cursor`, `factory`, `kiro`, `opencode` → install path. |
| `install`           | object  | Per-host map → `anc skill install <host>`.                                                    |
| `update`            | string  | `anc skill update <host>`.                                                                    |
| `anc_min_version`   | string  | The first `anc` release whose `anc skill install` reads the archive.                          |
| `uninstall`         | string  | `rm -rf <install-dir>`.                                                                       |
| `skill_page_html`   | string  | `https://anc.dev/skill`.                                                                      |

`dist/skill.json` is byte-stable: keys sorted at every level, two-space indent, trailing newline, and pure ASCII (a
non-ASCII character is a `\uXXXX` escape). The post-build minification step leaves it as written.

**Verification.** A consumer verifies in three steps: fetch the record, download `source.url`, and compare the archive's
SHA-256 with `source.digest`. The check proves the archive is the one the record names. It adds no second root of trust,
because both come from anc.dev over HTTPS. `/skill` states this in its trust paragraph.

**`/skill` content.** One page, from the record: `anc skill install <host>` per host and `--all`, a manual install
(`curl`, a checksum check, and `tar -xzf` into the host's directory), the
`npx skills add https://anc.dev --skill agent-native-cli -g -a <agent> -y` line, update, uninstall, the trust paragraph,
and a programmatic pointer. The page and its markdown twin read the record's values, never their own copies.

**Header contract (`src/worker/headers.ts`).** The Worker's HTML/markdown branches are joined by a JSON-extension branch
detected by URL ending in `.json` (extension, not prefix; any `/<slug>.json` endpoint reuses the branch, so the v2
per-skill `/skill/<name>.json` lands on the same code path with no Worker change):

```text
Content-Type:                application/json; charset=utf-8
Cache-Control:               public, max-age=300, s-maxage=86400, stale-while-revalidate=60
Access-Control-Allow-Origin: *
X-Robots-Tag:                noindex
```

No `Link: rel="alternate"` and no `X-Llms-Txt` on JSON paths, because there's no markdown twin for `.json`. The
`Accept: text/markdown` content-negotiation rewrite in `src/worker/index.ts` short-circuits on `.json` paths so
`Accept: text/markdown` against `/skill.json` returns the JSON unchanged rather than 404'ing on a non-existent
`/skill.json.md` twin. The archive and pointer branches are in the URL table above.

**Build-step outputs (added to the §3.4.1 table):**

| Source                                    | Emitted as                                                                        | Notes                                                              |
| ----------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `skill/agent-native-cli/` (tracked files) | `dist/.well-known/agent-skills/agent-native-cli/<version>.tar.gz` and `…/VERSION` | The archive and its pointer, from one package build.               |
| `skill/agent-native-cli/` (tracked files) | `dist/_internal/skill/agent-native-cli/**`                                        | A private per-file copy for the Worker; `/_internal/*` is a 404.   |
| `src/data/skill/skill.json` + the package | `dist/skill.json`, `dist/skill.html`, `dist/skill.md`                             | Canonical JSON + HTML render + markdown twin, all from one record. |

`/skill` enters `sitemap.xml` and `llms.txt` (under a `## Skill` section); `/skill.json` enters `llms.txt` but NOT the
sitemap because `X-Robots-Tag: noindex` keeps it out of search engines.

**Release runbook entry.** The skill-release procedure lives in `RELEASES.md` § Skill releases: the versioning contract,
the preflight identity gate, the five-URL cache purge, the postflight checks, and the rollback rules. Update detection
at install sites is handled by the skill bundle's `bin/check-update`, which reads the version pointer, not by a record
field.

### 3.10 CLI install — `/install`

Different surface, same dispatch mechanism. `/install` is the human-facing install page for the `agentnative` CLI tool
itself: `brew install brettdavies/tap/agentnative`, `cargo install agentnative`, platform archives. Two representations:
HTML (`/install`) and the markdown twin (`/install.md` or `Accept: text/markdown` against `/install`). **No JSON
manifest.** The CLI is human-installable via the package managers documented on the page; an agent-friendly install
manifest is not in scope today, and `/install.json` returns 404 by not emitting the asset.

The page is content-driven from `content/install.md` and runs through the same `subPages` pipeline as `/methodology` and
`/scorecard-schema`; no dedicated emitter. The 404 contract for `/install.json` is upheld by asset absence: Cloudflare's
`not_found_handling: "404-page"` (`wrangler.jsonc`) returns the standard 404 page for any path that has no asset. A
build-time regression test (`tests/regression.test.ts` regression #6) asserts `dist/install.json` is not emitted, so a
future edit can't accidentally re-create it.

`/install` is the canonical home for the brew/cargo install lines. Three places that previously inlined those commands
now link here instead:

- `content/audit.md`'s `## Install` section — collapsed to a one-line link to `/install`.
- `src/build/build.mjs`'s leaderboard methodology HTML — links to `/install` instead of inlining brew/cargo.
- `src/build/scorecards-render.mjs`'s per-tool scorecard CTA — links to `/install` instead of inlining brew.

A grep-based assertion in regression #6 fails the build if `brew install brettdavies/tap/agentnative` or
`cargo install agentnative` ever reappears outside `content/install.md`.

## 4. Decision B — visual system

One direction. The CEO plan's stated preference ("simple and traditional with modern web flair, clig.dev >
12factor.net") is specific enough to commit to a single system.

### 4.1 Palette (summary; full methodology in `docs/research/design/color-analysis.md`)

Cool-neutral base, hue 250, one accent in the same hue family, three semantic warm-or-cool accents for MUST / SHOULD /
MAY. The choice of cool over warm is load-bearing for spec adoption: research summarized below lands decisively on cool
neutrals for technical documentation. The full ramps, WCAG ratios, APCA Lc values, and gamut-clamping record live in
`docs/research/design/color-analysis.md`, all generated by `scripts/design/generate-palette.mjs` using `culori` and
`apca-w3`.

**Why cool, not warm: color psychology for spec adoption.** Synthesized from 2026 industry sources (see sources appendix
at end of file). Three findings drive the call:

1. **Cool neutrals read as credible and logical in developer-facing contexts.** Blue-tinged grays and cool off-whites
   are the consistent pattern across enterprise dev tools, design systems (Material, Fluent, Carbon), and long-form
   technical documentation. Warm neutrals carry approachability and reduced-sterility, which is the right call for
   consumer or lifestyle brands but *not* for a standard expecting adoption based on authority.
2. **Trust decision happens in ~50 ms, driven by color first.** Readers decide "does this feel trustworthy" before they
   read a word. A spec site has exactly one shot at that first impression, and the spec's credibility is the asset being
   defended. Cool = "engineered." Warm = "approachable." We want engineered.
3. **Selective warm accents in semantic callouts are the consensus best practice.** Cool base + warm attention-getters
   (MUST keyword in red-orange, SHOULD in ochre) is the pattern that balances cool-credibility with necessary visual
   priority for the MUST/SHOULD/MAY triad.

This reverses revision 1's warm-neutral palette. The warm palette would have been distinctive but wrong for a standard
courting developer adoption.

**Emitted token summary** (full table with OKLCH, hex, and contrast in `docs/research/design/color-analysis.md`):

| Role             | Light (hex) | Dark (hex) | Notes                                                                                                                        |
| ---------------- | ----------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `--bg`           | `#fafbfd`   | `#060a0e`  | Page background.                                                                                                             |
| `--bg-code`      | `#f0f4f7`   | `#0d1218`  | Inline + block code background.                                                                                              |
| `--border`       | `#cfd5db`   | `#222a32`  | Hairline dividers, code-block border.                                                                                        |
| `--fg-muted`     | `#626a72`   | `#818a94`  | Muted captions/meta. Clears WCAG AA small-text in both modes (5.3:1 light, 5.7:1 dark).                                      |
| `--fg-secondary` | `#6a7278`   | `#a3a9af`  | Readable secondary text: site tagline, eyebrow labels, footer meta, captions under 18px. Passes WCAG AA 4.5:1.               |
| `--fg-body`      | `#1a2026`   | `#dfded8`  | Body prose. Warm off-white in dark mode.                                                                                     |
| `--fg-heading`   | `#070c11`   | `#f3f2ed`  | Headings.                                                                                                                    |
| `--accent`       | `#0058aa`   | `#6dbdff`  | Links, focus ring, copy-button hover.                                                                                        |
| `--must`         | `#af2b25`   | `#ff9c8d`  | RFC keyword: MUST.                                                                                                           |
| `--should`       | `#945f0e`   | `#f6b669`  | RFC keyword: SHOULD.                                                                                                         |
| `--may`          | `#007980`   | `#64d1d7`  | RFC keyword: MAY.                                                                                                            |
| `--band-low`     | `#b63230`   | `#f9776e`  | Score-band text, <50. Grading axis (fail/warn/pass), distinct from the obligation tiers.                                     |
| `--band-mid`     | `#895706`   | `#f3ae58`  | Score-band text, 50–79.                                                                                                      |
| `--band-high`    | `#00792f`   | `#5ac576`  | Score-band text, ≥80. The pass green has no obligation-tier counterpart, keeping the two axes readable as different systems. |
| `--band-*-bar`   | (vivid)     | (vivid)    | Meter fills. Decoupled from the text shades and brighter; the adjacent numeral always restates the value (non-text UI).      |
| `--meter-track`  | `#d9dfe5`   | `#1d252d`  | Empty-meter substrate; darkened (light) / raised (dark) so partial fills read.                                               |

All body pairs (`--fg-body`, `--fg-secondary`, `--fg-heading`, `--accent`) pass WCAG AA (≥4.5:1) **and** APCA body
minimum (|Lc| ≥ 60) in both modes. Headings exceed AAA. `--fg-muted` clears WCAG AA small-text in both modes; its
dark-mode APCA sits below the 60 body floor (a known WCAG/APCA divergence on light-on-dark), so the generator pins it
with a per-token assertion rather than letting it regress. The band text shades clear AA on the page background; the
`--band-*-bar` fills and `--meter-track` are exempt as non-text UI. The generator fails the whole run (no files written)
when any text-bearing token drops below its WCAG or APCA floor on the page background. The amber shades also render on
darker surfaces (`--should` and `--band-mid` on `--bg-raised`, `--band-mid` on the warn pill's tint of itself), so
`tests/color-contrast.test.ts` holds them to AA on each.

### 4.2 Dark mode is deliberately designed (not inverted)

Per user direction ("inverted neutrals are acceptable only if they are what would have been chosen otherwise"). The dark
palette was designed independently, not derived by flipping lightness. Four deliberate deviations from a pure inversion:

1. **Background at L=14, not L=0.** Near-black, not pitch-black. Pitch-black produces halation around body text on LCDs.
   L=14 is approximately GitHub-dark and VS Code-dark, the level the industry has converged on.
2. **Mid-range chroma slightly higher (up to 0.02) than light-mode mid-range.** Low-chroma grays on dark backgrounds
   read dead; a hint of hue keeps the UI from feeling Kindle-adjacent.
3. **Text top tones warm-shift to hue 95** (warm off-white), not hue 250 (cool near-white). Cool text on a cool dark
   background vibrates; a warm-white text tier is the standard dark-theme comfort move. Same chroma, same perceived
   lightness, different hue.
4. **L curve is smoother through the 30–60 range** than the light-mode curve, because dark UI needs more separation in
   the mid-grays for borders, muted text, and raised surfaces.

Each deviation is documented inline in `scripts/design/generate-palette.mjs` (`DARK_SCALE` comments) so a future
reviewer sees the *why* alongside the numbers.

### 4.3 Type stack

**Ship Pangram Pangram's [Uncut Sans](https://fontshare.com/fonts/uncut-sans) for body + display, and GitHub Next's
[Monaspace Xenon](https://monaspace.githubnext.com/) for code.** Both OFL. Chosen via the full font-selection procedure
in [impeccable's typography reference](.claude/skills/impeccable/reference/typography.md), not from the training-data
defaults (Inter, IBM Plex, Fraunces, Space Grotesk, Instrument Serif, which impeccable ships a reflex-fonts-to-reject
list for). See session notes in [`PRODUCT.md`](PRODUCT.md) for the 3-word brand voice ("opinionated, precise, inviting")
that drove the pick.

**Stacks emitted in [`src/styles/foundation.css`](src/styles/foundation.css)**, reproduced here for review; do not
hand-edit the CSS, change the generator:

```css
--font-sans:    "Uncut Sans", ui-sans-serif, system-ui, -apple-system,
                "Segoe UI", Roboto, "Helvetica Neue", sans-serif,
                "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol";
--font-mono:    "Monaspace Xenon", ui-monospace, "SF Mono", "Cascadia Code",
                Menlo, Consolas, "Liberation Mono", monospace;
--font-display: var(--font-sans);   /* single family by default */

--ff-sans:      "kern" 1, "liga" 1, "clig" 1;
--ff-mono:      "kern" 1, "liga" 0, "clig" 0, "calt" 0;
--ff-tabular:   "tnum" 1, "kern" 1;  /* version/date footer, numeric tables */
```

Ligatures and contextual alternates are OFF in mono so spec operators (`>=`, `!=`, `->`, `|>`, `->|`) render with
explicit character shapes, critical for a document whose correctness depends on the reader seeing exactly what is
written. Body ligatures stay on because common ligatures (fi, fl, ffi) improve Latin prose readability with no operator
risk.

**Production loading.** The `@font-face` declarations live in the **site build's** CSS, not in `foundation.css`. Keeping
them out of `foundation.css` means the generated stylesheet is safe to load from any origin without phantom 404s against
missing `/fonts/` paths, which matters for design previews, demos, and any consumer that loads `foundation.css` without
the surrounding site. At site-build time, emit the following (into the site's `site.css` or inlined in the HTML shell):

```css
@font-face {
  font-family: "Uncut Sans";
  src: url("/fonts/uncut-sans-variable.woff2") format("woff2-variations");
  font-weight: 100 900;
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+2000-206F, ...;
}
@font-face {
  font-family: "Monaspace Xenon";
  src: url("/fonts/monaspace-xenon-variable.woff2") format("woff2-variations");
  font-weight: 200 800;
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+2000-206F, ...;
}
```

Also emit `<link rel="preload" as="font" crossorigin>` for both files in the HTML `<head>` so the swap happens on first
paint rather than mid-render. Total shipped: ~35–50 KB gz per family (Latin subset, variable axis), well inside the 1–2
MB page-payload ceiling.

**Metric-matched fallbacks (TO CALIBRATE AT IMPLEMENTATION).** The `@font-face` block above deliberately omits
`ascent-override` / `descent-override` / `size-adjust`. These reduce layout shift during the font-display swap but
require real metric measurement. Before ship: run [Fontaine](https://github.com/unjs/fontaine) (or read tables directly
with `fontkit`) against the shipped woff2 files, compute the overrides, and commit them into the site build's
`@font-face` block. Do not guess; wrong overrides cause visible shift, worse than the default.

**Preview behavior.** `docs/research/design/must-should-may-preview.html` loads both families via CDN `<link>` tags so
nothing needs to be self-hosted for a design review:

- Uncut Sans: [Fontshare](https://fontshare.com) (Pangram Pangram's own CDN) serves the full variable font under family
  name `"Uncut Sans"`.
- Monaspace Xenon: [Fontsource via jsdelivr](https://www.jsdelivr.com/package/npm/@fontsource/monaspace-xenon) serves
  static weight 400 under family name `"Monaspace Xenon"`. We use the static-weight Fontsource package (not
  `@fontsource-variable/*`) because Fontsource does not publish a variable build for Monaspace Xenon
  (`variable_support: false` per their API), and GitHub Next's own variable woff2 cannot be mirrored through jsdelivr
  (the GitHub repo exceeds the 50 MB CDN mirror limit). Weight 400 is enough to render the preview's code samples; no
  italics.

Both CDN packages register their `@font-face` rules under the exact family names `foundation.css` references, so the
preview needs no `--font-*` overrides. If either CDN is blocked (offline demo, strict network), the preview falls back
through the `--font-sans` / `--font-mono` fallback stacks to system fonts. Production does NOT rely on either CDN; it
self-hosts both woff2 files from `/fonts/` using the variable font from GitHub Next's repo directly (checked in to the
site's own assets), per the `@font-face` block documented above.

#### Font supply chain (A11, C4)

Variable woff2 files are checked in to `public/fonts/` and served from `dist/fonts/`: no runtime CDN dependency. Vendor
sources and integrity hashes are pinned and verified by a one-shot script.

| Family              | Source                                                                      | License | Checked-in path                               |
| ------------------- | --------------------------------------------------------------------------- | ------- | --------------------------------------------- |
| Uncut Sans variable | Pangram Pangram ([fontshare.com](https://fontshare.com/fonts/uncut-sans))   | OFL     | `public/fonts/uncut-sans-variable.woff2`      |
| Monaspace Xenon     | GitHub Next ([monaspace.githubnext.com](https://monaspace.githubnext.com/)) | OFL     | `public/fonts/monaspace-xenon-variable.woff2` |

**Pipeline.** `scripts/fonts/download.sh` fetches the woff2 files from their vendor URLs, computes sha256 over each, and
compares against the committed `scripts/fonts/hashes.txt`. Running `scripts/fonts/download.sh --verify` against the
already-checked-in files re-runs the hash check without re-downloading. CI runs `--verify` so drift against the pinned
hashes fails the build. Hash bumps are deliberate: refresh the files, regenerate `hashes.txt`, commit both together.

**Preview vs production (C4).** `docs/research/design/must-should-may-preview.html` loads fonts via CDN (see "Preview
behavior" above) for fast, zero-local-asset design review. Production self-hosts from `/fonts/` with the checked-in
woff2 files. The two surfaces are NOT guaranteed byte-identical across versions: Fontshare can push a new Uncut Sans
revision at any time, and the checked-in production file is pinned by hash. Final visual signoff before the HN launch
MUST run against the production-hosted fonts (via `bun run dev` against the real `dist/` or the staging workers.dev
URL), not the CDN preview, because metric drift between vendor revisions can shift leading and break the §4.4 type-scale
calibration.

### 4.4 Type scale

Modular scale, 1.25 ratio (major third), fluid body via `clamp()` from 17px at 360px viewport up to 18px at ~1100px. H1
also clamps. H2–H4 stay fixed (impeccable's guidance: "Fixed `rem` scales for app UIs, fluid for marketing/content page
headings"; this site is content-page, so body + h1 flex, inner headings do not).

All values emitted as tokens in `foundation.css`:

| Token               | Value                                          | Role                                               |
| ------------------- | ---------------------------------------------- | -------------------------------------------------- |
| `--text-base`       | `1.0625rem` (17px)                             | Reference unit; body floor.                        |
| `--text-body`       | `clamp(1.0625rem, 0.975rem + 0.4vw, 1.125rem)` | Body prose, fluid 17→18px.                         |
| `--text-caption`    | `0.8125rem`                                    | Footer stamp, captions, section eyebrows.          |
| `--text-secondary`  | `0.9375rem`                                    | Sidebar TOC entries, mini-TOC items.               |
| `--text-h4`         | `1rem`                                         | Used sparingly; small-caps labels.                 |
| `--text-h3`         | `1.22rem`                                      | MUST/SHOULD/MAY group heading.                     |
| `--text-h2`         | `1.5rem`                                       | Principle section start.                           |
| `--text-h1`         | `clamp(1.85rem, 1.6rem + 1.2vw, 2.25rem)`      | One per page; fluid display size.                  |
| `--text-code`       | `0.92rem`                                      | Inline + block code body.                          |
| `--leading-body`    | `1.6`                                          | Body line-height.                                  |
| `--leading-heading` | `1.25`                                         | Headings.                                          |
| `--leading-code`    | `1.5`                                          | Code blocks.                                       |
| `--measure`         | `68ch`                                         | Body line length; capped per Butterick 45–75 rule. |
| `--tracking-caps`   | `0.04em`                                       | Small-caps / ALL CAPS labels.                      |
| `--tracking-rfc`    | `0.02em`                                       | MUST/SHOULD/MAY inline keywords.                   |

Weights: body 400, bold-emphasis 600, headings 600. Uncut Sans ships 100–900 (variable axis); we use 400 + 600. Never
more than three weights rendered on one page.

**Ship-time calibration item.** Uncut Sans has a slightly lower x-height than `system-ui` on macOS and slightly higher
than Segoe UI on Windows. The 17→18px body range was tuned against system-ui metrics; with Uncut Sans loaded the
rendered body may read fractionally smaller (x-height-wise, not absolute size). Open
`docs/research/design/must-should-may-preview.html` side-by-side with a reference spec (rust-lang.org/book, clig.dev)
and eyeball whether body wants to bump to `1.125rem` base. If yes: adjust `--text-base` in the generator, re-run,
re-verify APCA (smaller text raises the contrast bar).

Measure: `max-inline-size: var(--measure)` on `<article>`. Paragraphs separated by `0.9em`, no first-line indent.

### 4.5 Spacing scale

```css
--space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
--space-5: 24px; --space-6: 32px; --space-7: 48px; --space-8: 64px;
```

Section gap: `--space-7`. Code block margin-block: `--space-5`.

### 4.6 Code blocks

Most visually load-bearing element. All code authored in markdown with language tags. Highlighted at **build time** via
Shiki using a dual-theme configuration (`github-light` + `github-dark-dimmed`). One rendered `<pre>` serves both modes
via inline CSS custom properties: no client-side theme JS, no FOUC on mode switch.

Treatment:

- Background `var(--bg-code)`, hairline border, radius `6px`, padding `var(--space-4) var(--space-5)`.
- `font-family: var(--font-mono)`, `line-height: var(--leading-code)`, `font-size: var(--text-code)`,
  `font-feature-settings: var(--ff-mono)` (ligatures + contextual alternates OFF for explicit operator shapes).
- Horizontal scroll on overflow; no wrap.
- Language tag in top-right as a `<span>`, `--fg-muted`, `font-size: 0.75rem`, absolute-positioned (parent has
  `position: relative`).

**Round-trip constraint.** Shiki applies highlighting via wrapping `<span>` tags on tokens. The copy button (§4.8)
copies the `textContent` of the `<code>` element, which strips span wrappers and returns original source. The markdown
channel serves the raw `.md` file, so highlighting never contaminates `text/markdown`.

#### Shiki dual-theme config and CSS bridge (A7)

Shiki emits one `<pre>` per fenced block with inline CSS custom properties for each token. With dual-theme mode the
light token color is set via `color:` and the dark color via `--shiki-dark:`. A tiny CSS bridge couples `--shiki-dark`
to the site's `[data-theme]` pattern under both system preference and explicit user override.

Shiki config (passed to `codeToHtml` / `@shikijs/rehype` in the build pipeline):

```js
{
  themes: { light: 'github-light', dark: 'github-dark-dimmed' },
  defaultColor: false,   // do not bake a single color into the `color:` property;
                         // emit both --shiki-light and --shiki-dark custom properties
  colorReplacements: {
    'github-dark-dimmed': { '#768390': '#909dab' },  // comments: the theme's grey is under AA
  },
}
```

CSS bridge (lives in `site.css`, not `foundation.css`, because it depends on Shiki-emitted class shape):

```css
/* Default: light. Shiki's emitted `color:` wins. */

/* OS-level dark, user has NOT overridden. */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .shiki,
  :root:not([data-theme="light"]) .shiki span {
    color: var(--shiki-dark) !important;
    background-color: var(--shiki-dark-bg) !important;
  }
}

/* Explicit user override to dark. Beats the media query via specificity. */
:root[data-theme="dark"] .shiki,
:root[data-theme="dark"] .shiki span {
  color: var(--shiki-dark) !important;
  background-color: var(--shiki-dark-bg) !important;
}
```

`!important` is load-bearing here: Shiki writes its light color inline via `style="color: #..."` on every span, and
inline styles beat non-`!important` rules. The `:not([data-theme="light"])` clause in the media query ensures an OS
preference of dark does not override an explicit user choice of light (mirrors the palette pattern in §4.9).

### 4.7 RFC-keyword treatment — ship 7b (inline), defer block

**Ships: option 7b (inline keyword color only).** The block-level callout variant (originally spec'd as 7b-plus with a
3px left-edge accent stripe) was pulled after impeccable's `<absolute_bans>` rule flagged `border-left > 1px` on
callouts as the #1 most-overused AI-slop pattern. The ban applies regardless of semantic color, radius, opacity, or
variable-name intent. Even a semantic MUST/SHOULD/MAY stripe is banned. The only non-controversial keyword treatment
that survives the ban is the inline color on the word itself.

The shipped CSS (three rules, emitted by `foundation.css`):

```css
.rfc-must   { color: var(--must);   font-weight: 600; letter-spacing: var(--tracking-rfc); }
.rfc-should { color: var(--should); font-weight: 600; letter-spacing: var(--tracking-rfc); }
.rfc-may    { color: var(--may);    font-weight: 600; letter-spacing: var(--tracking-rfc); }
```

Preview at `docs/research/design/must-should-may-preview.html` (dev branch only) shows 7a (plain bold, baseline) vs 7b
(inline color) side by side in both color modes. Contrast validated against APCA body minimum (|Lc| ≥
60) in both modes; see `docs/research/design/color-analysis.md`.

**How the build applies the markup.** A small remark plugin runs a single inline pass at render time. It replaces
bare-word occurrences of `MUST` / `MUST NOT` / `SHOULD` / `SHOULD NOT` / `MAY` in prose text nodes with
`<strong class="rfc-must">MUST</strong>` (and tier-appropriate classes). Skips occurrences inside `<code>`, `<pre>`, and
link labels so we do not recolor shell output or URL text. Cost: ~30 lines. Raw markdown stays unchanged (uppercase
keywords in source) so the `text/markdown` channel is a pristine copy.

**Regex and scope (C2).** The plugin visits mdast `text` nodes only (not `inlineCode`, not `code`, not `link` children)
and replaces matches of:

```text
/\b(MUST(?: NOT)?|SHOULD(?: NOT)?|MAY)\b/g
```

Restriction: the `text` node's ancestor chain MUST NOT include `code`, `inlineCode`, or `link`. The plugin walks parents
at visit time and bails on the node if any disqualifying ancestor is present.

Explicit test cases (wired into `tests/build.test.ts`):

| Input                                     | Expected result                                                                        |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| `Tools MUST NOT block on prompts.`        | `MUST NOT` → single `<strong class="rfc-must">MUST NOT</strong>` (one match, not two). |
| `Agents MUST, at minimum, parse JSON.`    | `MUST` → match (word boundary before `,`).                                             |
| `MUSTARD is yellow.`                      | No match (`\b` excludes trailing letters).                                             |
| `The word "must" is lowercase.`           | No match (regex is uppercase-only; no `i` flag).                                       |
| `` Call `MUST` explicitly. ``             | No match (inlineCode ancestor disqualifies).                                           |
| `[MUST](https://example.com/must)`        | No match (link ancestor disqualifies; link body + href both skipped).                  |
| `## MUST support --json` (heading)        | Match (heading is not an excluded ancestor).                                           |
| `**MUST:** Use try_parse() …` (list item) | Annotate-parent case (see A6 below); no second `<strong>` wrap.                        |

**Nested-strong handling (A6).** In the principle source files the tier markers are authored as `**MUST:**`,
`**SHOULD:**`, `**MAY:**` at the start of requirement list items. After mdast parsing those render as `<strong>MUST:
</strong>`. When the plugin walks into a `text` node whose immediate parent is a `strong` node and the match covers
the full keyword (`MUST` / `MUST NOT` / `SHOULD` / `SHOULD NOT` / `MAY`), it:

1. Adds `class="rfc-must"` (or tier-appropriate) to the existing parent `<strong>`, and
2. Does NOT emit an inner second `<strong>` wrapper.

Detection: the plugin's visitor sees `(node, index, parent)` where `parent.type === 'strong'`. The result is one
`<strong class="rfc-must">MUST:</strong>` instead of the invalid nested
`<strong><strong class="rfc-must">MUST</strong>:</strong>`. Every other context (plain prose, headings, list-item
first-child where the parent is `listItem`/`paragraph`/etc.) uses the default wrap-in-new-`<strong>` behavior.

#### Deferred: block-level treatment (decide once the site is live)

The inline keyword color handles mid-sentence references ("Tools MUST detect invalid state early") well. The *tiered
information architecture* of the principles (`**MUST:**` / `**SHOULD:**` / `**MAY:**` section headers followed by bullet
lists) wants extra visual chunking so a scroll-speed reader can see which tier a given bullet belongs to. The ban
forecloses the side-stripe; two post-ban candidates remain, both to be evaluated against real principle content after
the site is rendering:

1. **Leading RFC tag.** Render each requirement-list item with a colored, bold keyword tag as a left prefix:
   `MUST Use try_parse() instead of parse().` The tag carries the color; no border, no background fill. Reads like a
   rendered RFC draft. Implementation: remark plugin's second pass inserts `<span class="rfc-tag rfc-must">MUST</span>`
   before the `<li>` text; a small CSS rule sets fixed-width inline-block. Cost: ~40 lines of plugin + ~8 lines of CSS.
2. **Full background tint.** Wrap each requirement-list paragraph with `class="callout must"` (or `should` / `may`);
   foundation.css adds `.callout.* { background: var(--must-wash); padding: ... }`: flat fill, no border. Reads as a
   tinted panel, more visual weight than the leading tag. Cost: ~20 lines of plugin + ~6 lines of CSS + three wash
   tokens (the generator knows how to produce them; currently omitted from `foundation.css`). See the generator comment
   where `light["must-wash"]` used to live.

**Why defer.** Taste calls work better against real content than against mockups. Once the site renders with actual
principle copy, a 5-minute toggle between inline-only, leading-tag, and background-tint in a live browser is more
informative than any amount of discussion in advance. The remark plugin and CSS live in the generator and the build, so
the swap is a PR, not an architecture change. Until then: inline only.

### 4.8 Interaction menu

Revised per user direction: "some JS is OK, don't go overboard; use a library if it earns its place." Cross-browser
reality accepted; where the native API is solid in April 2026 we use it directly, and where it is not we name the
library we would reach for.

| #  | Interaction                              | Approach                                                                       | Approx shipped weight |
| -- | ---------------------------------------- | ------------------------------------------------------------------------------ | --------------------: |
| 1  | Click-to-copy on every `<pre>`           | Vanilla `navigator.clipboard.writeText()` with a fallback for pre-2022 Safari (`document.execCommand('copy')` guarded by feature-detect). No library; the native API is boringly reliable. | ~1.2 KB gz JS         |
| 2  | Copy-anchor-link on each heading         | Vanilla: `location.href = url + '#' + id` + Clipboard API. Same fallback path as #1. | ~0.8 KB gz JS         |
| 3  | Tabbed multi-language code (Rust / Python / Go / Node) | CSS-only (hidden radio + `:checked ~ .panel` selectors). Progressive: first panel visible even without CSS. Keyboard-accessible via labels. No JS. | 0 JS; ~80 bytes CSS  |
| 4  | Theme toggle (system / light / dark)     | Vanilla JS reads `localStorage`, sets `[data-theme]` attribute on `<html>`, no flash on load via a tiny inline `<script>` before first paint. See §4.9. | ~1.0 KB gz JS + tiny inline |
| 5  | Syntax highlighting                      | Shiki at **build**, inline CSS variables. No client runtime.                   | 0 JS; CSS only        |
| 6  | Icons (copy, check, anchor)              | Inline SVG per-button, tree-shaken from `lucide` at build, not a client font.   | ~0.3 KB per icon      |

**Total shipped JS for v0**: approximately 3–4 KB gzipped. Well under the relaxed payload budget. No third-party
analytics, no CDN imports at runtime. Every `<script>` tag has one job.

**When we would reach for a library.** Documented up front so `/plan-eng-review` does not have to re-derive:

- **Clipboard quirks beyond Safari pre-2022:** `clipboard-polyfill` (~4 KB gz). Not shipping unless bug reports arrive.
- **Syntax highlighting hovers / diagnostics:** `shiki-twoslash` if we want type-hover tooltips in Rust code blocks.
  Defer; cost grows fast.
- **Keyboard-friendly tab implementation beyond CSS-only:** tiny `<role="tablist">` helper (~1 KB hand-rolled).
  Implement if the CSS-only pattern fails the `axe-core` audit.

**Explicitly rejected:**

- Analytics runtime. Cloudflare's edge request logs cover what we need.
- Client-side search (nine pages).
- Scroll-spy TOC highlighting (`:target` + browser hash-change suffice).
- Code-block line numbers.
- Framework runtime of any kind.

**No-JS progressive enhancement (C6).** The theme toggle and copy buttons depend on JS; the rest of the site does not.
The site degrades cleanly when JS is disabled or fails to load:

```html
<!-- Inline head script (theme-init.ts), runs before first paint. -->
<script>document.documentElement.classList.add('js');</script>
```

```css
/* Hide JS-only widgets when the `.js` class is absent (CSS/no-JS path). */
:root:not(.js) .theme-toggle,
:root:not(.js) .copy-button {
  display: none;
}
```

The `.js` class is set by the inline script (same one that also reads `localStorage` and sets `[data-theme]`) before
first paint. CSS-only widgets (the tabbed multi-language code blocks via hidden radio + `:checked ~ .panel`, `:target`
highlighting, `prefers-color-scheme` dark mode) continue to work with zero JS. Prose, code blocks, anchors, and
navigation are fully functional without the deferred scripts.

### 4.8.1 Performance budget (C1)

Budgets are regression gates, not absolute targets. A Cloudflare edge POP serves each asset in parallel from the nearest
region; the Monaspace woff2 that dominates page weight is cached hard on second hit. Chasing a small absolute page-size
number isn't the meaningful signal for this site; catching a PR that silently doubles the payload is.

| Tier                                   | Budget          | Enforcement                                                                     |
| -------------------------------------- | --------------- | ------------------------------------------------------------------------------- |
| Client JS (target)                     | ≤ 5 KB gzipped  | Build script asserts total of `dist/js/*.js` + inline `theme-init`. PR review.  |
| Client JS (hard ceiling)               | ≤ 20 KB gzipped | Build script fails if exceeded.                                                 |
| Initial page payload (regression gate) | ≤ 2 MB          | `.lighthouserc.json` fires `resource-summary:total:size` error. Merge-blocking. |

"Initial page payload" is HTML + CSS + fonts + JS + any inline SVG on the first render. Total homepage budget is 2 MB.
PRs that legitimately add payload bump the ceiling in the same commit: explicit movement, recorded in the diff.

Client-JS ceilings stay tight (5 KB / 20 KB) because JS bytes run on the main thread and dominate interaction latency in
a way raw page weight does not. The shipped `theme.js` + `clipboard.js` are ~2.5 KB combined gz, with room to spare.

Font-subsetting Monaspace to Latin glyphs is tracked as TODOS P3. When it lands, drop the page-payload ceiling to match
the new reality (~200 KB + 60 KB headroom ≈ 260 KB).

### 4.9 Theme toggle and `prefers-color-scheme` interaction

Ship both the OS-preference default **and** an explicit user toggle. Three states: `system` (follow OS), `light`,
`dark`. Pattern:

```css
/* Default: light */
:root { --bg: ...; /* light tokens */ }

/* OS-level dark preference applies when user has NOT overridden. */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) { --bg: ...; /* dark tokens */ }
}

/* Explicit overrides take precedence over OS preference. */
:root[data-theme="dark"]  { --bg: ...; /* dark tokens */ }
:root[data-theme="light"] { --bg: ...; /* light tokens */ }
```

The `:root[data-theme="dark"]` selector beats the media query because `[data-theme]` has higher specificity than the
unqualified `:root`, and both override the base `:root` rules. The `:not([data-theme="light"])` in the media query
ensures an OS preference of dark does not override an explicit user choice of light.

**JS behavior** (sketch, ~40 lines):

1. An inline `<script>` in `<head>` (before first paint) reads `localStorage.getItem('theme')` and sets
   `<html data-theme="...">`. This avoids a light-flash on a user who prefers dark. Runs synchronously, ~15 lines
   minified, inlined in the HTML shell.
2. A deferred script attaches click handlers to three buttons (`system` / `light` / `dark`). Clicking writes
   `localStorage` and updates the attribute.
3. The `system` state removes the attribute entirely so the media query re-engages.
4. `matchMedia('(prefers-color-scheme: dark)').addEventListener('change', ...)` updates CSS when the OS changes mode,
   but only when the state is `system`.

Full CSS emitted by `scripts/design/generate-palette.mjs` already includes the three selector cases (`:root`,
`:root:not([data-theme="light"])` inside the media query, `:root[data-theme="dark"]`, `:root[data-theme="light"]`).
Dropping the block into the site's stylesheet is the implementation.

Accessibility: the toggle is a `<button>` group with `aria-pressed`, keyboard-navigable. The preview at
`docs/research/design/must-should-may-preview.html` demonstrates the toggle pattern at the page-footer level.

### 4.10 Links, anchors, `:target`

- Link color `var(--accent)`. Underline default (`text-decoration-thickness: 1px`, `text-underline-offset: 2px`).
- `:focus-visible` outline 2px solid accent, offset 2px, radius 2px on all interactive elements.
- `:target`: 2-line left edge accent bar via pseudo-element + `background: var(--accent-subtle)` + `--space-3` padding.
  Persists on load.
- Skip-link as first `<body>` child, visible on focus only.
- Smooth-scroll disabled; `prefers-reduced-motion` irrelevant when no motion ships.

### 4.11 Layout

- **Header**: sticky 62px instrument nav: brand `anc.dev` + tagline (the tagline shows only when the header row's
  content box is at least 1150px wide, and narrower rows hide it rather than wrap it), seven grouped links
  (Leaderboards, Audit, Guides, CLI standard, Install, Skill, About) with `aria-current` derived from the canonical
  path, a single theme-cycle button, and the "Audit your site" primary action, which opens the website lane of `/audit`.
  At 1024px and below the links drop into a panel toggled by a CSS-checkbox hamburger: the checkbox is visually hidden
  but focusable across the full 44px target, so pointer taps and keyboard Space toggle it with zero JS; the nav bundle
  adds Escape-to-close. At 480px and below the action takes a 44px minimum height at a smaller type size, and below
  360px the row tightens its side padding so every control stays on screen at 320px. Routes without a nav entry
  (methodology, coverage, contribute, the web board) stay reachable from the footer meta row and in-page cross-links.
- **Footer**: three centered rows inside a `.container` — the "Ask an AI" provider icons in 42px circles (every inline
  SVG carries explicit width/height; iOS Safari renders viewBox-only inline SVG at 0×0), the mono
  `Source spec · cli · site · skill` row, and the version/doc/machine-surface meta row.
- **Page columns**: each archetype owns its measure. The homepage composes full-bleed sections with an inner
  `.container` (72rem). Reading pages (`/p{N}` and every content subpage) render inside `.doc` (52rem). Scorecard pages
  (CLI, live, and web) render inside `.scorecard-page` (64rem). Boards use the leaderboard table width (92ch).
- Responsive holds at 390/768/1440 with no horizontal overflow on any archetype.

### 4.12 Accessibility baseline

- `<main id="main">` wraps article; skip-link targets it.
- Landmarks: `<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`.
- Strict heading order.
- Native interactive elements only (`<a>`, `<button>`, `<input>`, `<label>`).
- `:focus-visible` everywhere.
- `prefers-reduced-motion` honored.
- Target size ≥ 44×44 CSS pixels on mobile for copy/anchor buttons.
- Contrast verified in `docs/research/design/color-analysis.md`. Both WCAG 2.1 AA and APCA body-minimum pass in both
  modes for all semantic pairs.
- CSS-only tabs: `<label for>` associations; tab panels are `<section role="tabpanel" aria-labelledby="...">`.
  `axe-core` run in CI at `/plan-eng-review` time confirms.

### 4.13 OG image direction (1200×630 brief)

Specification, not a rendered image. Produced out-of-band via `bun run og` (TypeScript Playwright generator at
`scripts/og/generate.ts`), committed as `public/og-image.png`, and copied byte-for-byte into `dist/og-image.png` and
`dist/og-image-<hash>.png` at build time. Not regenerated on every build. The generator is deterministic: same inputs
(`scripts/og/og.html`, `scripts/og/og.css`, `src/styles/foundation.css`, the woff2 fonts on disk) produce byte-identical
output.

The card design landed on 2026-04-30 via a `/design-shotgun` → `/impeccable` → `/typeset` chain (see
`docs/research/design/og-concepts/README.md` (dev branch only) for the round-by-round selection rationale). Final form:

- Dark-mode background (`--bg`).
- Brand row at top, 28px: `anc.dev` (mono Monaspace Xenon, `--accent`) + 32×1px rule + "the agent-native standard" (sans
  Uncut Sans, `--fg-muted`), with a full score meter and its `100` (mono, `--band-high`) at the right edge. Under the
  meter, 18px mono `--fg-secondary`: "anc.dev website audit, checks that apply". The `100` is anc.dev's website audit
  score, the share of applicable checks it passes.
- Manifesto block, 54px (display Uncut Sans), `align-self: end`, sits in the lower half with breathing room above. Three
  lines, one row each, each governed by a color-coded RFC 2119 keyword (700-weight) followed by a 500-weight
  verb-phrase:
- **MUST** publish a machine-readable surface. *(`--must`)*
- **SHOULD** declare how agents connect. *(`--should`)*
- **MAY** decorate for a human reader. *(`--may`)*
- Foot row, 18px mono with tabular figures: cite "one bar for agent-readiness, on two surfaces" + version stamp, which
  `bun run og` reads from `content/principles/VERSION`, the value the site footer shows.
- No logo, no illustration, no gradient, no photography. No side-stripe borders.
- File: `public/og-image.png`, 1200×630, under 150 KB.
- URL: every page's `og:image` and `twitter:image` name `/og-image-<hash>.png`, where the hash comes from the card's
  bytes; `/cli` names the CLI card's. `src/build/00b-og-image-gen.mjs` records both names in
  `src/shared/og-image.gen.ts`; after a redraw, the first `bun run build` rewrites the module and stops, so run it again
  and commit both. `/og-image.png` serves the current site-wide card on the short cache. A hash the deployed build does
  not carry is a 404.
- `og:image:alt` + `twitter:image:alt` for the site-wide card are `SITE_OG_IMAGE_ALT` in `src/shared/og-card.ts`.
  Scorecard pages override both with a sentence that names the brand and the same rounded percent the page shows.
- **The CLI card.** `/cli` is the homepage with the CLI radio checked in the served markup, as a page of its own and not
  a redirect, so a link preview reads its card. Its `og:image`, `twitter:image` and JSON-LD `image` name
  `/og-image-<hash>.png` from `public/og-image-cli.png`, and its `og:url` is `/cli`. Its canonical link is `/`, its
  title, description and `og:title` are the homepage's, and the sitemap omits it. The card is drawn from the same
  `scripts/og/og.html` and layout as the site-wide card, by the same `bun run og`, with the three lines "MUST run
  without prompting.", "SHOULD speak machine-first.", "MAY decorate when a TTY is open." and a meter that shows the anc
  CLI's own score, captioned "anc CLI audit, credit-weighted score". `scripts/og/cards.ts` lists both cards.
  `ANC_CLI_SCORE` there is the `badge.score_pct` of the newest `scorecards/anc-v*.json`, the number `/score/anc` shows:
  `bun run og` refuses to draw a number the scorecard does not state, and `tests/og-cli-card.test.ts` fails when the
  constant and the scorecard disagree. No test reads the number back out of the PNG, so the redraw after a rescore is the
  manual `bun run og` step. The hashed name is `CLI_OG_IMAGE_VERSIONED_PATH` in
  `src/shared/og-image.gen.ts`, copied and cached as the site-wide card's is; the CLI card has no stable path. Its
  `og:image:alt` is `CLI_OG_IMAGE_ALT` in `src/build/06-homepage.mjs`.

**Per-scorecard cards.** `/score/<target>` (curated CLI, live CLI, branch, and website) points `og:image` and
`twitter:image` at `/og/score/<target>/<key>.png`, 1200×630. The site-wide card (`/og-image-<hash>.png`) stays the
default for every other page. The key names everything the card shows: `s<pct>-v<spec>-<edition>-r<template>`
(`s80-v0.6.0-d20261026-r1`),
or `pending` / `unscored` for a card with no number. The edition is a website's UTC audit date (`d<YYYYMMDD>`), the
version number in a CLI tool's `--version` line (`t<version>`, hashed to `h<8 hex>` when it does not fit the key
alphabet, and absent when the line holds no version number), or a branch build's short commit (`g<sha7>`). `r<template>`
is `SCORE_OG_TEMPLATE` in `src/shared/score-og.ts`, bumped with any change to the pixels a card draws; a fingerprint
test over rendered cards fails until it is. Any visible change, a same-score audit on a later day included, mints a new
URL, so an immutable edge cache of the previous PNG never has to be purged. A key that is not the current one 301s to
the key that is. The footer shows the edition, and the image description names the spec version.

The render Worker (`anc-og-render`, `src/og-render/`) draws one fixed SVG (ANC mark, ANC × brand lockup, the percent, a
meter) and turns it into a PNG with resvg-wasm, using static cuts of Uncut Sans and Monaspace Xenon named by the
families their font files declare (`SCORE_OG_FONT`). The site Worker draws nothing: it reads a stored card or asks the
render Worker for one over its `RENDER` service binding, and serves the site-wide `/og-image.png` on the short cache,
with `x-anc-card: fallback`, when that call fails. The brand tile is the homepage's apple-touch icon, PNG/SVG icon, or
`og:image` when it is SVG or at least 128px on each side, fetched over HTTPS inside a two-second budget and the
web-audit host check; otherwise the brand's published logo from context.dev's brand endpoint for the registrable domain
(skipped for code hosts such as `github.com`), whose answer is kept under `og/brand/<sha256(domain)>`. A definitive
result, a logo or a miss, is stored in `SCORE_CACHE` under `og/logo/<sha256(domain)>`, so each domain is looked up once
until the `og-30day-ttl` rule expires it; a lookup that times out or gets no definitive answer stores nothing, and its
card is drawn on the short cache. Only when both sources come up empty is the tile a wordmark. Playwright remains the
generator for the build-time cards, the site-wide card and the CLI card: it cannot run inside the Worker, and a website
scorecard is not known at build time. A finished card is stored in the `SCORE_CACHE` R2 bucket under
`og/score/<sha256(target)>/<key>.png` with its target, key, logo source, scoring time, and template version, so an edge
miss reads it instead of drawing again. Storing a card deletes only the target's cards scored before it, and the
`og-30day-ttl` lifecycle rule bounds the rest. Pending and `unscored` cards are not stored.

**Scorecard clips.** Every finished scorecard also gets a 1200×630 MP4 of about 3.5 s with no audio, named in the page's
`og:video` tags once it exists; iMessage plays it on its own and Discord plays it on click, and every other platform
keeps the PNG. The clip holds the final card, drains the score to zero, climbs back with an ease-out, and holds:
`SCORE_OG_MOTION` in `src/shared/score-og-motion.ts`, 105 frames at 30 fps, color locked to the final score's band,
digits in fixed slots. The motion is values, so a design change swaps frame counts, easing, color mode, or digit mode
without new code. Its first and last frames draw the still card's SVG byte for byte, which is why the clip shares the
card's key: the clip lives at `/og/clip/<target>/<key>.mp4`, stored under `og/clip/<sha256(target)>/<key>.mp4` with the
same metadata and the same older-only pruning. The render Worker draws each frame, reduces it to its own 256-color
palette (one palette from the final card turns the mid-climb bands grey), encodes a GIF, and has the Media
Transformations binding turn it into the MP4. One `RenderJob` Durable Object per card runs that render once, on its own
alarm, whatever asks for it: a finished audit, the rescore Workflow, the live CLI Durable Object, or the curated pass
after a deploy and on the weekly cron. No page view or crawler fetch ever starts one. A stored clip sends `og-rendered`,
and the site purges the page so its next fetch names the clip. Workers Cache purges run at 5 a minute with a burst of
25, shared by every purge on the account, so the site takes up to 100 messages a batch and purges their tags in one
call. A refused purge retries with a growing delay for about 15 minutes, then gives up, and the page names the clip once
its cached copy expires: 300 s for a live result, a day for a curated page.

**Bump rule.** Any change to the card face or to the motion bumps `SCORE_OG_TEMPLATE`. Every key then changes: the
curated pass re-renders curated cards the same day, and a live site gets a card and clip in the new design on its next
audit. Until then its page names the still card alone, because its clip under the new key does not exist yet.

### 4.14 Schema.org / SEO surface

Schema.org `TechArticle` JSON-LD in `<head>` per page, `isPartOf` pointing to the site's `WebSite` node, and
`dateModified` on every dated page. Per the agent-native documentation surface pattern. Twitter card
`summary_large_image`. Open Graph: `og:title`, `og:description`, `og:image`, `og:url`, `og:type="article"`, and
`article:modified_time` on every dated page. Before domain purchase: canonical + og:url use the staging `workers.dev`
host until production cut-over; swap via a single constant in the HTML shell. Documented in `wrangler.toml` per CEO plan
(resolving open question 5.6 with "yes").

**Star rating.** A scorecard page carries one Schema.org `Review` in its graph when the page is indexable, the headline
score it prints is a number that clears the score floor (§3.4), and the target is not anc's own. Every other page
carries none: a scorecard below the floor or marked `noindex`, the leaderboards, the not-found page, `/scoring`, and
every markdown twin and JSON representation.

- The Review rates the reviewed item with the headline the page prints, out of 100 (`bestRating` 100, `worstRating` 0),
  and names the site's Organization by `@id` as `author` and `publisher`. Its `datePublished` is the audit day: the UTC
  day the run started on a curated page, and the record's scoring day on a Worker page. A page whose audit day is
  unknown states no `datePublished`.
- The reviewed item is nested in the Review and states only what the page shows, so each page keeps its two top-level
  `SoftwareApplication` nodes. On a CLI scorecard it is a `SoftwareApplication` with the tool's name,
  `applicationCategory` `DeveloperApplication`, and the one link the page prints (the repository, else the homepage,
  else the package page), omitted when there is none.
- On a website scorecard it is a `WebApplication` with the seed name, else the host, and the audited URL, and it appears
  only where the stored audit found an API, an MCP server, or a sign-in surface: a stored row that applied on a check
  the registry gates on `api-surface`, `mcp-present`, or `auth-present`. A documentation or content site carries none at
  any score. No registry, a row whose check the registry no longer holds, and a row not applicable for a reason any
  check can carry count as no such surface.
- anc's own entries carry none, by rule: a CLI whose GitHub owner is `brettdavies` (the owner of an `owner/repo` or
  branch target or of the registry repo, or for a bare binary the first segment of its path-shaped install package), and
  any host in the `anc.dev` zone.
- The build places the node on curated pages. Worker-rendered result pages fill a deferred slot after the breadcrumb
  slot, writing `<` as the `\u003c` escape so no stored name can end the script element, and removing the slot with
  its comma on a page that carries none.

**Content dates.** Each built page carries one `YYYY-MM-DD` date: the newest change among the content it renders and its
search head. The build computes it once per page (`src/build/content-dates.mjs`, `src/build/head-dates.mjs`) and states
it four times: the sitemap `<lastmod>`, the `TechArticle` `dateModified`, `article:modified_time`, and a `dateModified`
key in the markdown twin's frontmatter. The twin of every dated page, built or Worker-rendered, opens with one
frontmatter block whose first keys are `title`, `description`, `url` (the canonical HTML URL), and `dateModified`,
written by `src/shared/twin-frontmatter.ts`. A result twin's block goes on to name the page's representations (`target`,
`lane`, `tier`, `scorecard_url`, `markdown_url`, `json_url`, `negotiate`); a result whose record states no date keeps
the block without `dateModified`. The `/scoring` progress twin and the not-found twin carry no block.

- **Content** is the `content/**/*.md` files a page renders, the data whose values appear on it, and the copy a build
  module writes into the page (a widget slot's prose, a generated page's lede). Shared layout is not content: the shell,
  nav, footer, CSS, scripts, and template labels that frame per-entry data.
- **A file's date** is the UTC committer day of the last commit that changed it, read from one `git log` walk. On `main`
  a release is one overlay commit, so a production page carries the day its content reached anc.dev. A file with
  uncommitted changes, untracked or edited, dates to today, since its content is changing today; one `git status` call
  finds them, and a clean CI checkout never takes that path.
- **A page built from one entry of a shared file** takes the entry's own date, never the shared file's: a per-tool
  scorecard page takes the day its audit run started (`run.started_at`).
- **An aggregate page** takes the newest date among the rows it ranks plus its own copy.
- **The search head** is the page's `<title>` and meta description. Build modules compose it, and they are not dated
  inputs, because they also change for reasons that leave every head as it was. `src/data/head-dates.json` records, for
  each built page, a fingerprint of the pair and the UTC day it last changed, and no page is dated earlier than that
  day. A head the record does not hold dates the page today, and `bun test` fails until `bun run head-dates` rewrites
  the record. The recorded day is the day of that rewrite, which can precede the release that publishes the change. An
  entry for a page the build no longer renders dates nothing. A missing or damaged record stops the build.

Each page also takes its search head's day. Its other inputs:

| Page                    | Inputs                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                     | `_intro.md`, `_use.md`, every principle, `hero-anc.dev.json`, `06-homepage.mjs`, `audit-form.mjs`, and the CLI board (every scorecard, `registry.yaml`) |
| `/p<n>`                 | `principles/p<n>-<slug>.md`                                                                                                                             |
| `/audit`                | `audit.md`, `_audit-web.md`, `07-subpages.mjs` (the widget slot), `audit-form.mjs`                                                                      |
| other content sub-pages | `content/<name>.md`                                                                                                                                     |
| `/scorecards`           | every scorecard's audit day, `registry.yaml`, `08-scorecards-emit.mjs`, `scorecards-render.mjs`                                                         |
| `/score/<tool>`         | the scorecard's audit day                                                                                                                               |
| `/coverage`             | `coverage-matrix.json`, `coverage.mjs`, `08-scorecards-emit.mjs`                                                                                        |
| `/skill`                | `skill.json`, `skill/agent-native-cli/VERSION`, `skill.mjs`, `skill-page.mjs`                                                                           |
| `/fix/<id>`             | `web-audit/registry.yaml`, `web-audit/remediation.yaml`, `guides.yaml`, `15-web-audit-skills.mjs`, the pass-rate files, the Verify-text modules         |
| `/guides`               | `guides.yaml`, `guides/index.md`, every guide's source, `16-guides.mjs`                                                                                 |
| `/guides/<slug>`        | `guides.yaml`, `guides/<slug>.md`, `16-guides.mjs`, and for a guide that holds checks, `web-audit/remediation.yaml` and the pass-rate files             |

The pass-rate files are `web-audit/pass-rates.json`, `17-pass-rates.mjs` and `shared/pass-rate.ts`; a retired check's
page and a guide that holds no check show no rate and take none of them. The Verify-text modules are
`shared/audit-envelope.ts` and `worker/audit-web/provenance-copy.ts`, which a `/fix/<id>` page takes its Verify values
from.

**Served dates.** The Worker dates what it fills from stored scorecards, in the same four places, with the same day
format. A record or row whose date does not parse states no date; the Worker never invents one.

| Page                                                                        | Date                                                                                                               | Filled by                                                                                                                 |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `/score/<domain>` (seeded and on-demand), live and branch `/score/<target>` | the UTC day of the record's scoring instant (`scored_at`; a CLI record without one falls back to `run.started_at`) | the result route: the shell template's `{{DATE_MODIFIED}}` and `{{MODIFIED_TIME_META}}` slots, and the twin's frontmatter |
| `/`, `/scorecards` (HTML and twin)                                          | whichever is newer: the build's date or the newest `scored_at` among the website board rows shown                  | the board inject, before the rows go in                                                                                   |
| `/sitemap.xml`                                                              | a web result takes its board row's `scored_at`; `/` and `/scorecards` take the day each page states                | `src/worker/sitemap.ts`                                                                                                   |

A board row's `scored_at` is copied from its per-domain record when the rescore rebuilds the aggregates. The served
sitemap reads the same board data as the board pages, so it is cached the same way: HIT-min under the `home` tag the
rebuild already purges. Its `<loc>` list is the build's plus each publicly listed board row whose result page search may
index (the score floor in §3.4), so the list never names a `noindex` page. An unlisted on-demand result is never listed.
The file stays one sitemap, with no sitemap index.

The build refuses to run without the history: on a shallow clone it stops before its first stage and names the fix
(`git fetch --unshallow`, or `fetch-depth: 0` on the CI checkout). It never falls back to the build date. Every workflow
job that runs the build checks out with `fetch-depth: 0`. A file git has no record of (ignored, or missing) also stops
the build.

### 4.15 The instrument component layer

The site's identity is **the instrument**: measurement as the visual language. Committed color, solid surface bands, a
score-meter motif, and the MUST/SHOULD/MAY tri-color used structurally — deliberately outside the saturated
editorial-mono lane. Components live in `src/styles/site.css` on top of the generated `foundation.css`; the shared
markup emitters are wider than the static build: `src/shared/scorecard-format.mjs` and
`src/worker/audit-web/summary-render.ts` both feed the Worker's `/score/<target>` route, which renders a curated CLI
slug, a live binary, a branch snapshot, and a website host from one spine.

- **Two axes, never conflated.** MUST/SHOULD/MAY (`tier-*` classes, `--must/--should/--may`) is the *obligation* axis:
  spec-index ids, tier chips, requirement groups. `band-low/mid/high` (`--band-*`) is the *grading* axis: score
  numerals, meter fills, status chips. Band cutoffs (<50 / 50–79 / ≥80) live in one place — `bandOf()` in
  `src/shared/scorecard-format.mjs` — so every surface grades identically.
- **Meter** (`.meter`): pill track (`--meter-track`) + band-colored fill with a top sheen; the numeral sits beside the
  track in the band's AA text shade. Width 0 leaves the bare track (score 0), width 100 closes the pill;
  `.meter--unscored` renders an empty track with a muted numeral slot. `renderMeter()` is the single emitter.
- **Spec index** (`.spec`, `.spec__row`): two-column principle/check rows — tier-colored mono id, linked title, tier
  chip (`.tier`, outline in `currentColor`), muted description. The homepage renders the eight principles and the five
  web-check categories through it; scorecard principle rows (`.pscore__row`) reuse its id/title treatment and add a
  status pill (`.stpill--pass/warn/fail/na`, tinted via `color-mix`) plus an inline remediation box on non-pass rows.
- **Surface toggle** (`.seg` + `.scope`): hidden radios with pill labels. `.scope:has(#s-web:checked)` swaps every
  `[data-s]` pane — board, spec index, try-form, rubric — together with zero JS; CLI is the no-JS default.
- **Cards and boards**: `.card` is the terminal-flavored proof panel (title bar, command line, `.bigscore` numerals,
  check rows with `.st` chips). `.board` renders leaderboard rows (`.lrow`: rank, name + `.name-sub`, meter). Full-bleed
  section bands use `.band-surface`.
- **The result spine** (`src/shared/result-spine.ts`): every result page opens the same way, whichever lane produced it.
  A crumb back to the board, a mono `h1` naming the target with the lane beside it as a `.tier`-style outline chip, and
  one meta line carrying the tier, the freshness sentence, and the two twin links. Under the spine the lanes differ in
  content, not layout: a CLI result renders principle rows (`.pscore__row`), a website result renders its check rows. A
  result that can be re-audited carries the control as a `.btn--ghost` with tabular numerals, disabled with a countdown
  until `freshness.refresh_after`; a curated page carries none.
- **The progress page** (`/scoring`): the run's phases as status rows, each a `.stpill` that holds a `running` state
  while its phase is open and resolves to pass or fail. It is the one page with no cached form, so it renders per
  request and is never stored at the edge.
- **Dark elevation is token-indirected.** Components consume `--shadow-card`, `--shadow-board`, `--band-surface-bg`,
  `--seg-bg`, `--field-bg`; the dark values swap drop-shadows for raised surfaces with a top edge-highlight, so the
  light/dark fork lives in one token block (§4.2's designed-not-inverted rule, applied to elevation).
- **Reading treatment** (`.doc`): 52rem column, accent prose links, tier-colored `P#` head + tier chip on `/p{N}`, the
  Definition heading visually hidden so its paragraph reads as the lede, MUST/SHOULD/MAY requirement groups as tinted
  full-border boxes (`.normative` — never side-stripes), dark code blocks in both themes, an `anc audit` callout, and a
  prev/next pager.
- **Badge alignment**: the badge SVG's Solid and Critical fills are the ramp's resolved sRGB, hand-maintained in
  `src/build/badge.mjs` (the SVG can't read OKLCH variables — re-resolve on any ramp change). The Qualified fill is
  `#a46400`, lighter than `--band-mid`: it sits under white badge text, where it clears AA, and never on the amber
  surfaces that set the text token's lightness.

## 5. Open questions for Brett — status

Revision 1 open questions with current status:

1. **Webfont vs system stack** → RESOLVED as "pragmatic." Ship system-only for v0; webfont upgrade path documented in
   §4.3. Revisit at first visual polish pass.
2. **Mini-TOC on desktop** → RESOLVED: ship it (§4.11).
3. **Warm vs cool neutrals** → RESOLVED via color-psychology research: cool neutrals for spec credibility (§4.1
   narrative); full palette and contrast in `docs/research/design/color-analysis.md`.
4. **Colorize MUST / SHOULD / MAY** → RESOLVED: ship option 7b (inline keyword color only). The stronger 7b-plus
   side-stripe variant was rejected per impeccable's `<absolute_bans>` (border-left >1px on callouts is the #1 AI-slop
   pattern). Block-level alternatives (leading RFC tag, background-tint fill) deferred to live-site iteration (§4.7).
   Preview at `docs/research/design/must-should-may-preview.html`.
5. **`llms.txt` link in header** → RESOLVED: ship it, recall if it reads cute (§4.11).
6. **`og:url` pre-domain purchase** → RESOLVED: stage on `workers.dev` host, swap constant at cutover (§4.14).

### New questions emerging from revision 2

- **Theme-toggle UI shape.** §4.9 assumes a three-button group in the header (system / light / dark). Alternative: a
  single `<button>` that cycles, smaller footprint, slightly worse discoverability. Default ships the three-button
  pattern; swap is trivial.
- **MUST/SHOULD/MAY transform scope.** The remark plugin rewrites bare `MUST` / `SHOULD` / `MAY` in certain block
  contexts (§4.7). Question: should it also run inside code comments? Current answer: no, because highlighted code
  should not gain new colors from outside the syntax-highlight theme. Worth re-confirming during implementation.
- **Header `llms.txt` link label.** "llms.txt" as bare text (literal wink) vs. "for agents" (explanatory). Default ships
  bare-text; `title="Machine-readable index for AI agents"` on hover.
- **`X-Robots-Tag: noindex` on `.md` variant.** Mintlify ships this and it is probably correct, because search engines
  should not index the markdown (duplicate content). Proposal: ship it. Confirm in `/plan-eng-review`.

## 6. Sources

Research sources cited in this revision:

- WebSearch 2026-04-14: Astro + Starlight markdown endpoints and `.md` content negotiation — surfaced
  `starlight-dot-md`, `starlight-llms-txt`, `starlight-copy-button`, and related March 2026 releases.
- WebSearch 2026-04-14: Mintlify llms.txt / `.md` suffix / content negotiation — confirmed auto-generation,
  `Accept: text/markdown` on same URL, `Link` and `X-Llms-Txt` headers, `X-Robots-Tag: noindex` on markdown variant.
- WebSearch 2026-04-14: Color psychology developer-tool documentation, warm vs cool neutrals — landingpageflow, toptal,
  darosoft, ametra, medium (Qamarjafari 2025), sensationalcolor. Consensus: cool neutrals for developer-facing reference
  material; selective warm accents for MUST/attention callouts.
- In-repo: `docs/solutions/architecture-patterns/agent-native-documentation-surface-2026-04-13.md` — the pattern this
  site instantiates.
- Local clipped references: llmstxt.org, simonwillison.net/2024/Oct/30/jina-meta-prompt, static-web-server.net markdown
  content negotiation, practicaltypography.com (Butterick ten-minutes + summary-of-key-rules), starlight.astro.build
  getting-started.

---

End of DESIGN.md revision 2. Next per session spec: `/plan-eng-review` on AGENT.md + CEO plan + this file, then
`/ce-plan` followed by `/ce-work`.
