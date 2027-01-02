# What changed on anc.dev?

A record of what changed on anc.dev, newest first: the published standard, the scorecards and boards, the audits, the
MCP server, and the files agents read.

The standard's own version history lives in the
[spec changelog](https://github.com/brettdavies/agentnative-site/blob/main/src/data/spec/CHANGELOG.md). When a release
moves the site's principle pages to a new spec version, its entry here names the version and links the pages it
touched. Each date is the UTC day the release shipped.

## 2027-01-02

### Changed

- Three pass rates on [/pass-rates](/pass-rates), the guides and the fix pages rise by two points each, from a second
  audit pass over the curated web leaderboard on 2026-12-30.

### Fixed

- The audit profiles link on [/scorecard-schema](/scorecard-schema) opens the section it names.

## 2026-12-30

### Added

- A guide on [checking whether a website is ready for AI agents](/guides/website-readiness): run the audit, read its
  two scores and its N/A rows, fix rows by tier, and audit again.
- [/support](/support) names the MCP server's registry entry and links its Glama connector page.
- [/mcp-skill](/mcp-skill) shows nine more directory badges at the bottom of the page.

### Changed

- The MCP tools `audit_website` and `score_cli` declare `destructiveHint: true`, because a fresh audit replaces a stored
  scorecard. A client that reads the hint can ask before running either one.
- The pass rates on [/pass-rates](/pass-rates), the guides and the fix pages come from the curated web leaderboard's
  scorecards as audited on 2026-12-30.

### Fixed

- A repeat audit of a scoped npm or bun package (`@scope/name`) returns the stored scorecard instead of running again.
- [/fix/mcp-modern-version-reject](/fix/mcp-modern-version-reject) names MCP error -32022 in its title and says how a
  client that receives it should retry.
- Links on the fix pages and in the notes on scorecard pages use the site's link color, so they stay readable when the
  site's theme differs from the system's.

## 2026-12-20

### Added

- A 40-second demo of the MCP server at [/media/anc-mcp-demo.mp4](/media/anc-mcp-demo.mp4): adding it to Claude Code,
  then asking about scorecards, checks and the leaderboards. Videos under `/media/` answer byte-range requests, so
  Safari plays them.
- The MCP server installs as a Gemini CLI extension with
  `gemini extensions install https://github.com/brettdavies/agentnative-site`.
- [/mcp-skill](/mcp-skill) shows the Launch MCP and AllMCPs badges at the bottom of the page.

### Changed

- A live audit installs pip packages published at least 3 days ago, down from 7.
- The pass rates on [/pass-rates](/pass-rates), the guides and the fix pages come from the curated web leaderboard's
  scorecards as audited at 17:00 UTC on 2026-12-19.

### Fixed

- `list_website_audits` returns the website board in descending order of score, the order the board on
  [/scorecards](/scorecards) shows. Under `view: "all"`, its 100-row bound keeps the highest-scoring user-submitted
  sites.

## 2026-12-19

### Added

- [/guides](/guides): nine guides to the web-audit checks, grouped by topic, and [/guides/cli](/guides/cli) for the CLI
  standard, each with a markdown twin. Every fix page links to the guide that covers its check, and the site navigation
  lists Guides and CLI standard.
- [/pass-rates](/pass-rates), the share of the curated web leaderboard that passes each check, also printed on each
  guide and fix page, and [/agent-traffic](/agent-traffic), each client class's and agent's share of the requests for
  the agent-facing files over complete UTC days.
- [/cli](/cli), the homepage with the CLI lane selected, with its own CLI social card in link previews and a markdown
  twin at [/cli.md](/cli.md).

### Changed

- Each `/fix/<id>` page answers a question: what the thing is, why it matters, the fix, an example, how to verify it,
  resources, and a copy-paste prompt. The `goal` and `fix` text that `get_web_remediation`, audit rows and WebMCP return
  changed with it, and so does `contract_fingerprint` on `/api/web-audit/version`.
- The header's primary action reads "Audit your site", the homepage and [/llms.txt](/llms.txt) lead with websites, and
  every page opens on the question it answers. The principle pages point to their step in the CLI guide.
- `audit_website` and `score_cli` leave out `summary_html` unless the call passes `include_summary_html: true`, and the
  four scorecard tools answer in compact JSON sized for Claude Code ([/mcp-skill](/mcp-skill#result-size)). An
  `audit_website` result that was not saved returns `freshness.refresh_after: null` and says why.
- A live audit of a Go module the sandbox cannot install bounces as `install_unsupported` with `pm: "go"`, and the
  scoring page reads "The sandbox can't install a Go module."
- [/privacy](/privacy) says that the operator's audit email carries a failed run's reason, and that the archived logs
  can hold text a visitor typed as an audit target, up to 128 characters.

### Fixed

- The markdown twins at `/scorecards/`, `/index` and `/index/` carry the filled leaderboard, as `/scorecards` and `/`
  do.
- A passing llms.txt format or when-to-use row names the findings it read, where its evidence read `llms.txt -> error`.
- The Leaderboard breadcrumb on a scorecard page opens the board for that scorecard's lane.
- A mistyped website on the audit form gets a message that names websites as well as tools.
- Copy-paste prompts for checks with long audit evidence stay within the 1,500-character WebMCP cap, and
  `get_fix_prompts` returns every prompt.

### Removed

- The install-command pill in the site header. [/install](/install) and [/guides/cli](/guides/cli) carry the commands.

## 2026-12-17

### Added

- [/terms](/terms) and [/support](/support), each with a markdown twin and a footer link. Both name the operator of
  anc.dev, and /support gives `support@anc.dev`.
- Square logo marks at `/logo-512.png`, `/logo-400.png` and `/logo.svg`, listed as the MCP server's icons.
- glama.ai's in-browser Inspector can call the MCP server from a visitor's browser. Calls from that origin read stored
  scorecards and start no audit, and [/auth.md](/auth.md) names the origin.
- A "Connect a client" section on [/mcp-skill](/mcp-skill) with the Claude Code, Codex, Cursor and VS Code steps.

### Changed

- Websites come first. The homepage, [/scorecards](/scorecards) and [/audit](/audit) open on the Website tab, and the
  lane toggle lists Website before CLI; a stored choice or `?lane=` still wins. The MCP server lists its website tools
  first, and [/llms.txt](/llms.txt), [/auth.md](/auth.md), the agent-skills index and the structured data name
  websites before CLIs.
- [/scorecards](/scorecards) shows the heading and lede of the selected leaderboard, and its title and description name
  both.
- The site-wide social card carries three website-first lines, with its meter captioned as anc.dev's website audit
  score on the checks that apply. Pages name the card at a content-hashed URL, so a redrawn card gets a new URL.
- The MCP server is titled "Agent Native (anc.dev)", and every tool description opens with what the tool does and
  names the tool to use instead. The rate-limit section of [/mcp-skill](/mcp-skill) lists the calls that spend no
  metered unit.
- The "Ask an AI" link in the footer asks about the page it sits on: a scorecard, a principle, or a leaderboard.
- `/.well-known/security.txt` names `security@anc.dev`, and [/privacy](/privacy), `/.well-known/ai.txt`,
  [/auth.md](/auth.md) and the structured data name `support@anc.dev`. [/contribute](/contribute) sends spec
  questions, skill issues and leaderboard proposals to this site's repository.

### Fixed

- [/privacy](/privacy) describes the rate-limit counters as they are: each is keyed on an HMAC of the client address,
  never the address, and expires within two hours. Its section on what an MCP tool call stores lists every count and
  log field a call adds.
- With live scoring or the website audit switched off, `score_cli` and `audit_website` no longer send a caller back
  and forth with `get_scorecard` or `get_website_audit`. A tool with a stored scorecard still gets it.
- The website audit form no longer asks to take a site off the leaderboard when nobody touched the listing box, and
  curated websites always stay listed.
- A browser without `:has()` shows one footer "Ask an AI" block, not both.

### Removed

- The `set_website_public_listing` MCP tool. A site's leaderboard listing is set on [/audit](/audit) with
  `?lane=web&target=<domain>`, and `audit_website` returns that URL when a call passes `public_listing`.

## 2026-12-15

### Changed

- The standard's source now lives in this site's repository at `src/data/spec/`, frozen at 0.8.0. The spec link in
  the footer, [/coverage](/coverage), [/contribute](/contribute), the MCP server's `get_spec_section` readme section,
  and the [`agent-native-cli` skill](/skill), now 0.7.5, point there, and /contribute states that the spec takes no
  changes.
- [/privacy](/privacy) names the trace-event fields the archive tier holds and states that its collection begins on
  the day its export is enabled. It also lists the per-audit counts the daily summary is built from and what the audit
  emails and the daily summary now carry.

## 2026-12-14

### Added

- Scorecards at 70 or above carry a star rating that search results can show: CLI scorecards, and website scorecards
  whose audit found an API, an MCP server, or a sign-in. Pages below 70, documentation and content sites, leaderboards,
  and anc's own entries carry none.
- `/api/web-audit/version` answers with the deployed web audit's spec version, registry and contract fingerprints, and
  schema version, so a client holding a copy of the audit's rules can tell whether that copy is current.
- The website audit refuses a local, private, or internal target, and a hostname with no dot such as
  `https://intranet/`, before any request, and names `anc web <host>`, which audits it from your own network
  ([/install](/install#audit-a-local-site)). The audit records such a host as blocked when a site declares it or
  redirects to it, and the rows a hosted audit cannot run name the same command.

### Changed

- Live CLI scoring and every CLI scorecard on [/scorecards](/scorecards) run on anc 0.9.1. The gh scorecard rises
  from 69 to 71 and earns the badge, and anc's own new `web` command takes anc from 100 to 99. When anc audits a
  GitHub branch's source, it no longer flags code inside an inline `#[cfg(test)]` item.
- [/privacy](/privacy) states that anc.dev counts requests for its agent-facing resources (`/llms.txt`,
  `/llms-full.txt`, anything served as markdown, the MCP server cards and MCP calls) per day by client class and an
  automated client's product name, keeps the counts 90 days, and records no address, path or User-Agent text.

### Fixed

- A stored scorecard stays stored when storage briefly cannot read it: the audit form and the MCP scorecard tools answer
  `cache_unavailable` with a retry time instead of reporting it missing or starting a new audit. Website evidence cut
  to 200 characters never splits a character pair.
- Crawlers hit fewer dead ends: markdown twins and result JSON answer `If-None-Match` with 304, `/sitemap.xml.gz`,
  `/sitemaps.xml` and `/score/<cli>.md` redirect to the right page, the sitemap lists publicly listed website results,
  and every https response carries `Strict-Transport-Security`.
- The MCP item in [/llms.txt](/llms.txt) links the endpoint's description, so anc.dev passes its own `llms-txt-links`
  check, and its pages no longer raise the flagged structured-data and Lighthouse warnings.
- Links in the audit failure panel are legible in dark mode, and a fragment link lands its heading below the sticky
  header.
- The `agent-native-cli` skill at [/skill](/skill) is at 0.7.4, and its version table names anc 0.9.1 as the current
  release.

## 2026-12-12

### Added

- A [privacy page](/privacy), linked from every page footer, states what anc.dev derives from a visit, what it never
  stores, and how long each kind of record is kept.
- An [ARD](/.well-known/ard.json) manifest at `/.well-known/ard.json` lists the MCP server card with a display name, a
  description, and five representative queries, and every discovery surface links it with `rel="ard"`.
  `/.well-known/ai-catalog.json` redirects to it with a 301.
- A website scorecard scored under an earlier set of check rules says so: the scorecard page shows a notice with a
  re-run step, the website board marks the row "older rules", and the scorecard JSON and `get_website_audit` carry
  `registry_outdated`.

### Changed

- The website audit's `ai-catalog` check is now [`ard`](/fix/ard): it reads `/.well-known/ard.json` first and the
  legacy location second, and holds the manifest to the ARD v0.91 entry schema. `/fix/ai-catalog` redirects to
  `/fix/ard`.
- The `robots` and `sitemap` checks fail an HTML page, such as a single-page app shell, and `sitemap` needs an XML
  sitemap, a feed, or a list of URLs. The `content-signals` check accepts a signal line limited to a path. The
  [robots](/fix/robots), [sitemap](/fix/sitemap), and [content-signals](/fix/content-signals) fix pages show the
  failure each file prevents, a working example, and how to check it.
- The "Ask an AI" links in the page footer ask about the website audit on website pages, and follow the CLI/Website
  toggle on [/](/), [/scorecards](/scorecards), and [/audit](/audit). Links to audited sites and tools carry
  `rel="nofollow"`, except a curated website scoring 70 or more.

### Fixed

- `/favicon.ico` serves the site icon. `HEAD` on the MCP server cards, the API catalog, and the ARD manifest answers
  like `GET`.
- Light mode reads at AA contrast on the SHOULD labels, the amber score text and `warn` and `partial` badges, and code
  block comments.
- `/fix/well-known-mcp-card` redirects to [/fix/mcp-server-card](/fix/mcp-server-card).

## 2026-12-10

### Added

- The `agent-native-cli` skill installs from a hosted package. [/skill.json](/skill.json) names the archive at
  `/.well-known/agent-skills/agent-native-cli/<version>.tar.gz` with its `source.digest` and `source.size`:
  `source.type` reads `archive` and `source.url` names the archive instead of the git remote. A `VERSION` file beside
  the archive names the current version, and [/skill](/skill) installs the package with `anc skill install <host>` (anc
  0.8.0 or later), a manual download and digest check, or `npx skills add`. Browser agents read the same record through
  the WebMCP tool `get_skill_package`. The skill is at 0.7.1: it carries spec v0.8.0 and describes anc 0.8.0 and
  scorecard schema 0.10, including the `waivers` field on `p5-must-force-yes` rows.

### Changed

- The principle pages move to spec v0.8.0, and the footer and social card show v0.8.0. [P5](/p5) defines a destructive
  operation by its effect and accepts an author's declaration except for `delete`, `destroy`, `purge`, and `wipe`;
  [P2](/p2) accepts an output-format option under another name and defines JSON errors by role; [P1](/p1)'s
  headless-auth requirement covers browser-based flows only; [P7](/p7)'s timeout requirement covers commands that can
  run unbounded; [P1](/p1), [P6](/p6), and [P7](/p7) name more accepted flag spellings; and [P3](/p3)'s bare invocation
  line may carry argument placeholders. [P4](/p4) and [P8](/p8) take wording updates. The "Flag names" section on
  [/about](/about#flag-names) states the v0.8.0 rule: a single-letter flag meets a requirement only when its help
  definition states that requirement's meaning. Every principle page links to it.
- Live CLI audits run on anc 0.8.0, which writes scorecard schema 0.10, and every CLI scorecard on
  [/scorecards](/scorecards) comes from anc 0.8.0 and spec v0.8.0: `p3-must-version` judges `--version` alone, the
  JSON error rows run under a JSON mode a top-level subcommand declares, and `p7-should-timeout` applies only to serving
  and watching commands, so 23 tools score higher, 29 lower, and 60 hold the badge. The [coverage matrix](/coverage)
  follows anc 0.8.0: `p1-should-tty-detection` has its own source audit for prompts read without a stdin terminal
  check, the color terminal check counts toward `p6-must-no-color`, and `p6-agents-md` is gone. The leaderboard lists
  97 tools and no longer lists xsv: Homebrew disabled the xsv formula, so the tool no longer installs.

### Fixed

- `sitemap.xml` lists every `/fix/<id>` page, and the old `/web-audit/skill/<id>` paths and their `.md` twins redirect
  to `/fix/<id>` with a 301. A URL with a trailing slash, such as `/p1/`, redirects with a 301 instead of a temporary
  307.
- Search engines and social cards read the site name as agentnative: `og:site_name` and the JSON-LD `Organization` and
  `WebSite` names say `agentnative`, with `anc.dev` as an alternate name. Pages name the POST-only `/mcp` endpoint as
  code and link [/mcp-docs](/mcp-docs) instead.
- A page's sitemap `<lastmod>`, JSON-LD `dateModified`, `article:modified_time`, and markdown twin date move when only
  its title or meta description changes. Scorecards at schema 0.10 build, and the [scorecard schema](/scorecard-schema)
  documents its `waivers` row field.

## 2026-12-08

### Added

- [llms.txt](/llms.txt) lists each curated website scorecard under a `## Website scorecards` heading, as a link to the
  scorecard's markdown twin named by its domain.

### Changed

- Every page title names agentnative and runs 15 to 70 characters: the home page reads "agentnative: the agent-native
  CLI standard", and every other title ends in "· agentnative". Each page's meta description is plain text of 25 to 160
  characters that ends on a whole sentence, so a search engine can show it whole.
- The MCP server's `tools/list`, `resources/list`, and `resources/templates/list` results carry a five-minute cache
  hint (`ttlMs: 300000`); `resources/read` keeps one hour. Both handshake lanes and the
  [SEP-1649 server card](/.well-known/mcp/server-card.json) declare one capabilities set, with `listChanged: false` for
  tools and resources and no prompts. `set_website_public_listing` declares `openWorldHint: true`, since it changes
  what the public website leaderboard shows.

### Fixed

- The [website audit](/audit) fetches only global addresses, IPv6 included. An IPv6 address that carries an IPv4
  address follows the rule for that IPv4 address.
- The live CLI audit runs an npm or bun package under the command its `package.json` `bin` declares, so the audit of
  `@hono/cli` runs `hono`. When the scorer cannot pick one command, the error names the commands the package declares.
- `get_scorecard`, `get_web_remediation`, and `POST /api/score` answer a name that is not one of their own entries as
  unknown. Curated `get_scorecard` answers and `/score/<tool>/json` report `freshness.scored_at` from the committed
  scorecard's run, and scorecard pages name P4, P5, and P6 the way the principle pages do.

## 2026-11-13

### Added

- The MCP server introduces itself: its handshake carries a title, a description, a link to the
  [client guide](/mcp-skill), and two icons (an SVG and a 180-pixel square PNG), in the `initialize` result and in the `_meta` of
  every result on the 2026-07-28 lane. The [server card](/mcp/server-card) carries the same values, and the title and
  description cover website scoring and the leaderboards as well as CLI scoring and the principles.
- The MCP tool `set_website_public_listing` opts a site in to or out of the public website leaderboard on the
  [scorecards board](/scorecards), and does nothing else.

### Changed

- Every MCP tool refuses an argument it does not declare, with `isError: true` and a message naming the key, where it
  ignored the argument before. The read tools declare `idempotentHint: true`.

### Fixed

- A website audit held back by a declared host's hourly limit keeps the site's leaderboard listing as stored when it
  saves, unless the request chose a listing.

### Removed

- `audit_website` no longer takes `public_listing`, and an audit never changes a site's listing. The tool refuses a
  call that still sends it, with a message that names `set_website_public_listing`.
- `search_tools` no longer takes `principle_min_score`, which filtered nothing.

## 2026-11-12

### Added

- The home page, the principle pages, and the other content pages carry the day their content last changed, as
  `dateModified` in the markdown twin's frontmatter and in the JSON-LD, and as an `article:modified_time` meta tag.
- Scorecard pages carry the day their audit ran in the same three places. The home page and the
  [scorecards board](/scorecards) carry their own content date or the day of the newest website audit they list,
  whichever is newer.
- The markdown twins of [/scorecards](/scorecards), [/coverage](/coverage), [/skill](/skill), and every scorecard open
  with the same `title`, `description`, `url`, and `dateModified` frontmatter as the other pages.

### Changed

- Each `<lastmod>` in the [sitemap](/sitemap.xml) gives the day the page's content last changed instead of the build
  date. A curated CLI or website scorecard uses the day its audit ran.
- This changelog records what changed on anc.dev, release by release since launch, and links the spec repository's
  changelog for the standard's own history.

### Fixed

- The [scorecards board](/scorecards) description names the eight agent-native principles; it said seven.

## 2026-11-11

### Added

- Website audits treat a host and its `www.` sibling as one site when either redirects to the other. The scorecard is
  stored and shown under the bare host, and `/score/www.<domain>` redirects to it.
- The site serves its IndexNow key file at the root.

### Fixed

- The website audit reads a server card that says sign-in is not required and lists no scheme as declaring no
  authentication, so the sign-in checks read not applicable for an open server.
- `score_cli` starts no live audit while live scoring is switched off, and two calls for the same input share one run.
  The [MCP server](/mcp-docs) instructions fit the 4,096 characters Claude Code delivers whole, and every tool declares
  all three behavior hints.
- A CLI scorecard whose stored record cannot be read answers 503 with `Retry-After` instead of 404, a rebuild of the
  website board keeps such a site's row, and two audits started in the same second both run.

### Removed

- The OAuth discovery metadata for the MCP server: `/.well-known/oauth-protected-resource`,
  `/.well-known/oauth-authorization-server`, `/.well-known/jwks.json`, and the `/oauth2/token` stub now answer 404. The
  server needs no sign-in, which [/auth.md](/auth.md) and the server card still state.

## 2026-11-10

### Added

- CLI scorecards that earn the agent-native [badge](/badge), and website scorecards with a headline score of 70 or more,
  can be indexed by search engines, on-demand audits included.
- A CLI scorecard with no repository or homepage links to its package's registry page.

### Changed

- Each live CLI audit installs and runs the tool as an unprivileged user in a new container of its own, and stores only
  a scorecard that matches the published shape. When no container can start, the score API answers 503 `sandbox_busy`.
- A pasted install command names a registry package. One that installs from a URL, a git repository, or a path answers
  `unparseable_install_command`.

### Fixed

- MCP clients on the 2026-07-28 protocol connect again: opening a `subscriptions/listen` stream no longer times out.
- Scorecard pages show every field's text as written and drop query parameters from the address on load, and outbound
  links tell the destination which page sent the visitor.

## 2026-11-09

### Added

- Every scorecard page has its own social card, showing the score in its band color with the audit date or tool version,
  and a clip of about 3.5 seconds that counts up to the score. The page's Open Graph and Twitter tags name both.
- A "Flag names" section on [/about](/about#flag-names) states how a requirement's double-dash flag name applies to
  tools whose help uses single-dash flags.

### Changed

- The principle pages move to spec v0.7.0, and the footer and social card show v0.7.0. [P2](/p2), [P3](/p3), and
  [P5](/p5) take the v0.7.0 rules. Every page's "Measured by" list, [P8](/p8)'s included, names the audit IDs `anc`
  reports, and [P1](/p1), [P4](/p4), [P6](/p6), and [P7](/p7) drop conditions the standard does not have.
- Live CLI scoring and every curated CLI scorecard run on anc 0.7.0. A tool with no skill bundle reads not applicable on
  the P8 bundle rows, and a live run whose audit errored is shown but not saved.

### Fixed

- A GitHub repository URL entered in the [audit form](/audit) runs the audit instead of stopping at "That target has no
  result page".
- [/coverage](/coverage) and the MCP catalog's requirement summaries match the v0.7.0 rules, and the
  [scorecard schema](/scorecard-schema) documents `evidence` on passing rows.

## 2026-10-27

### Changed

- `GET /mcp` answers 405 with `Allow: POST` and a link to the endpoint description, which moves to
  [/mcp-docs](/mcp-docs). `/mcp.md` and `/mcp.html` redirect there.
- The website check `mcp-get-fast-fail` fails a `200` that is not an event stream, and `markdown-vary` passes when
  `Vary` names `Accept` or `*`, without `User-Agent`.

### Fixed

- The llms.txt link checks read a `[text](<url>)` destination without its angle brackets, so a valid link no longer
  reads as dead.
- The MCP server's error summary, in its `initialize` instructions and the [client guide](/mcp-skill), lists the HTTP
  403 `-32000` answer to a disallowed `Origin` or `Host`.

## 2026-10-08

### Changed

- A website audit sends each distinct request to the audited site once, so an audit makes fewer requests with the same
  scores.

### Fixed

- A robots.txt with no `Content-Signal` line, or with no wildcard or AI-crawler group, scores those rows absent instead
  of broken, so an ordinary robots.txt no longer scores below having none.

## 2026-10-06

### Fixed

- A badge URL built from a curated tool's binary name redirects to its canonical [badge](/badge): `/badge/rg.svg` goes
  to `/badge/ripgrep.svg`, so the embed snippet `anc` prints renders. An unknown name still answers 404.

## 2026-10-05

### Added

- anc.dev publishes a SEP-2127 MCP server card at [/mcp/server-card](/mcp/server-card) and an AI catalog at
  `/.well-known/ai-catalog.json`, advertised beside the SEP-1649 card on every discovery surface.

### Changed

- The principle pages move to spec v0.6.0, and the footer and social card show v0.6.0. [P3](/p3) gains the SHOULD that
  command-list entries name the command directly, and [P2](/p2)'s last two exit-code MUSTs render inside the MUST block.
- The website check `mcp-server-card` replaces `well-known-mcp-card` and scores the strongest card a site publishes, in
  either card generation. A SEP-1649 card still earns full credit.
- Live CLI scoring and every curated CLI scorecard run on anc 0.6.0, and a pasted GitHub branch link is audited from
  source.

### Fixed

- The scoring page hides its controls while an audit runs, and the homepage's principles and web-checks headings render
  at their designed size.

## 2026-10-04

### Added

- Website audits follow the hosts a site declares. An MCP endpoint on another host is probed once that host confirms it,
  and the API category is evaluated at the hosts the site's API catalog names. Each result lists the declared hosts and
  the host behind each check.
- An MCP endpoint that requires sign-in scores as present, and three checks score the sign-in itself.
- stripe.dev joins the curated website board.

### Changed

- Website audits send no plaintext request, so a surface reachable only over `http` never scores above a missing one.
  The [web scorecard schema](/web-scorecard-schema) moves to 0.5, which only adds fields.

### Fixed

- `www.anc.dev` redirects to `anc.dev`.
- An MCP probe answered 408 or 429 reads as an operational error, an OpenAPI description larger than 512 KiB counts as
  present, the score copy says what the relative and global scores count, and fix prompts keep the audited site's text
  inside their evidence blocks.

## 2026-09-30

### Added

- Website results group their MCP checks into four protocol lanes (every MCP server, the legacy lane, the modern lane,
  and in-page WebMCP tools), each with its own pass count, on the result page and in its markdown twin.

### Fixed

- Website check rows are readable at phone width.

### Removed

- The `GET /api/score`, `/api/score.json`, and `/api/score.md` read lane. A scorecard reads at `/score/<target>`;
  `POST /api/score` is unchanged.

## 2026-09-15

### Added

- One audit form for CLIs and websites, on the homepage and [/audit](/audit), one progress page, and one result route at
  `/score/<target>` that serves the page, its markdown twin, and JSON. MCP tools return the same result, and a second
  request for a target already being audited joins the running audit.
- Structured data names the site, its breadcrumb trail, and its contact, and the rendered breadcrumb reads from the same
  trail.

### Changed

- [/scorecards](/scorecards) carries the CLI and website leaderboards behind one segment control, and the per-check fix
  skills move to `/fix`.

### Removed

- `/check`, `/web`, `/web/scoring`, `/score/live/<binary>`, and `POST /api/audit-web`. `/web-audit` and `/web/<host>`
  redirect to the new routes; the rest answer 404.

## 2026-09-08

### Fixed

- The install-command copy button uses a defined color token.
- Score endpoints send a `Vary` header that matches what each one negotiates.
- The live-score error panel scrolls by keyboard without scrolling the page behind it.
- A website audit that only the network edge answered reads unreachable instead of scoring the edge's replies.

## 2026-09-04

### Added

- Website result pages give in-page agents a repair queue: the WebMCP tools `get_fix_prompts` and `get_audit_summary`, a
  worksheet filtered by check, keyword, and status, and `cached`, `scored_at`, and `refresh_after` on every per-target
  response.

### Changed

- Audit probes identify themselves with an `anc-web-audit/1.0` User-Agent, and a site that refuses an identified agent
  has the refusal scored as evidence.
- Leftover `/.well-known/mcp.json` and `/mcp.json` aliases score as their own MAY check.
- A repeat website audit reuses the stored result for one minute after scoring, down from five.

### Fixed

- Audits of sites that block or never answer finish with evidence or a "target unreachable" error, instead of hanging or
  saving a 0% scorecard. The scoring page offers a retry when its verification challenge stalls.
- Every link the site emits resolves from the origin serving the request.

## 2026-08-28

### Added

- The MCP server serves both the legacy `initialize` handshake and the header-routed 2026-07-28 lane, so modern clients
  connect without a handshake. All 13 tools carry a `title` and behavior annotations, and the endpoint answers only
  requests whose `Host` names one of the site's hosts.
- The website audit scores MCP protocol eras separately, with conformance probes for each era's error codes and for
  whether a server honors the `Accept` header it advertises.

### Changed

- A working but nonconforming MCP surface scores above a hidden one.

### Fixed

- Scorecard code blocks scroll by keyboard on a narrow screen, and the homepage Score field wraps instead of pushing the
  page into horizontal scroll.

## 2026-08-25

### Added

- Agents and CLI clients get markdown on extensionless URLs, and authored markdown twins carry YAML frontmatter.
- Website audit checks for agent recovery and content honesty (404 behavior, content without JavaScript, reachability
  under agent User-Agents, llms.txt quality, API errors and rate-limit headers, MCP resources), markdown-for-agents and
  frontmatter checks, and an assemble-prompt control on result pages.
- On-demand website audits can opt into the public board.

### Changed

- Negotiated HTML and markdown keep `Vary: Accept, User-Agent` visible to clients, and badges move to badge-maker v6.

### Fixed

- `/llms.txt` and other single-representation files answer on their own path, and a cached website scorecard serves the
  full result.

## 2026-07-18

### Added

- The website leaderboard refreshes weekly and after each deploy, and covers more curated sites.

### Changed

- Website scorecards split "MCP & API" into separate API and MCP categories, and show each check's MUST, SHOULD, or MAY
  tier on its own row.

### Fixed

- A change to the audit registry's shape reflows every cached scorecard on the next rescore.

## 2026-07-15

### Changed

- The homepage `Link` header and a `<noscript>` block on every page name the site's machine entry points, so agents find
  them without running JavaScript.

### Fixed

- The website check `mcp-get-fast-fail` passes a documented `GET` surface on an MCP endpoint. The API-surface check
  stays not applicable for MCP-first sites, and a `sitemap.xml` counts as an API-surface signal.

## 2026-07-14

### Added

- The website agent-readiness audit: enter a domain, watch each check stream in, and share the result page and its
  markdown twin. It checks the site's MCP server, `.well-known` cards, `llms.txt`, content negotiation, robots, and
  DNS-AID.
- Four website tools on the MCP server (`audit_website`, `get_website_audit`, `list_website_audits`,
  `get_web_remediation`), a fix-skill page for every check, a website leaderboard, and the
  [web scorecard schema](/web-scorecard-schema).

### Changed

- Every page uses the shared design system: color, type, and spacing come from design tokens.

### Fixed

- Markdown twins carry no form controls, so `Accept: text/markdown` returns clean prose.
- The website audit form passes its verification challenge on submit, and an audit of anc.dev no longer reports its own
  files as broken.

## 2026-06-23

### Added

- Agent discovery files: a SEP-1649 MCP server card at `/.well-known/mcp/server-card.json`, an
  [API catalog](/.well-known/api-catalog), an agent-skills index, OAuth discovery metadata, and [/auth.md](/auth.md),
  which states the programmatic surfaces need no authentication.
- A WebMCP script exposes the site's tools to in-page agents.

### Changed

- The MCP server card takes the SEP-1649 shape: `transport` becomes an object, and the spec revision moves to
  `protocolVersion`.

## 2026-06-08

### Added

- The homepage names the three ways to use the standard: install `anc`, install the [skill bundle](/skill), or connect
  to the MCP server.
- Every page declares its markdown twin, `/llms.txt`, `/llms-full.txt`, the MCP descriptor, and `/skill.json` in
  `<link rel>` tags, and its JSON-LD describes the MCP server, the `anc` CLI, and the skill bundle.
- An MCP server page with HTML, markdown, and JSON forms, and a server descriptor at `/.well-known/mcp` and `/mcp.json`
  whose URLs name the serving origin.

## 2026-06-06

### Added

- An MCP server at `POST /mcp` with nine tools for the registry, principles, spec sections, and scorecards, live CLI
  audits included, and a client guide at [/mcp-skill](/mcp-skill). It ships behind an operator switch, off until the
  operator turns it on.

## 2026-06-02

### Added

- Cursor and xAI Grok Build join the leaderboard in the agent tier.

### Changed

- The principle pages move to spec v0.5.0, and the footer shows v0.5.0. Every page is revised: [P1](/p1), [P2](/p2),
  [P3](/p3), [P4](/p4), [P5](/p5), [P6](/p6), [P7](/p7), and [P8](/p8). P3 gains a MUST that `--version` prints a
  version line and exits 0, and a SHOULD for a short alias.
- `check` becomes `audit` across the site: `/check` redirects to [/audit](/audit), and scorecards and twins name
  `anc audit`.
- The curated scorecards are scored again with anc 0.5.0, scorecard pages show `opt_out` and `n_a` statuses, and badges
  use five score bands.
- The live-scoring form's examples cover each supported input kind, and a live result reads at `/score/live/<binary>`
  with a markdown twin.

## 2026-05-25

### Added

- Live scoring: paste an install command or a GitHub URL into the homepage form, and the site installs the tool in a
  sandbox container, audits it with anc 0.4.0, and returns a scorecard with a shareable result URL.
- The header links Skill and Contribute, and the footer links the four source repositories.
- JSON-LD on every page names the publishing organization and author.

## 2026-05-15

### Added

- [P8: Discoverable Through Agent Skill Bundles](/p8), the eighth principle.

### Changed

- The principle pages move to spec v0.4.0, and the footer shows v0.4.0. [P1](/p1) requires a secret input path that
  stays out of process listings, [P2](/p2) adds a runtime-discoverable output schema and `--json` aliases, [P4](/p4)
  asks for a concrete remediation and the valid values on a rejected enum, [P6](/p6) adds SIGTERM handling and
  community-standard names, and [P7](/p7) asks that the list ceiling be documented.

### Fixed

- The `cf` registry entry points at its npm page, and [its scorecard](/score/cf) shows the corrected entry.

## 2026-05-03

### Changed

- The footer shows the spec version the principle pages are written to, v0.3.0, and each badge shows the spec version
  its scorecard was scored against.
- The 96 curated scorecards are scored again with anc 0.3.0.

### Fixed

- Scorecard pages no longer link to a wrong `agentnative-cli` commit, the reproduce block in each scorecard's markdown
  twin is tagged `bash`, and `/skill.json` reports the published skill version.

### Removed

- The commit pin and `verify` block in `/skill.json`, and `anc.commit` in scorecards.

## 2026-05-01

### Added

- anc.dev publishes the agent-native CLI standard: seven principles, [P1](/p1) through [P7](/p7), each with MUST,
  SHOULD, and MAY requirements.
- The ANC 100 leaderboard at [/scorecards](/scorecards) scores 96 widely used CLIs, with a scorecard page per tool, the
  [methodology](/methodology), the [coverage](/coverage) matrix, and the [scorecard schema](/scorecard-schema).
- [Badges](/badge) for scored tools, an [install](/install) page for `anc`, and a [skill](/skill) page with
  `/skill.json`.
- Every page has a markdown twin at its `.md` URL or through `Accept: text/markdown`, plus [/llms.txt](/llms.txt) and
  [/llms-full.txt](/llms-full.txt).
