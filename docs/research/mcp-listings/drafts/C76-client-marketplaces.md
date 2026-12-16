# C76 client marketplaces: one read each

Prepared 2026-12-15 for agentnative-site-prime under U16 step 4 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. One plain GET per marketplace, first screen only, read 2026-12-15.

## Status

- Verdict: one marketplace has a submission path: Kilo, by PR, approved as a free PR channel outside Appendix A.1 (Brett, 2026-12-16). The rest show none for a third-party MCP server, or could not be read.

## Per marketplace

| Marketplace | Page read | What it showed | Submission path |
| --- | --- | --- | --- |
| Kilo | `https://kilo.ai/docs/automate/mcp/using-in-kilo-code` and the GitHub repo `Kilo-Org/kilo-marketplace` | The repo describes itself as "A curated collection of Skills, MCP Servers, and Modes for enhancing AI agent capabilities across the Kilo ecosystem" (last push 2026-11-03) | yes: a PR to `Kilo-Org/kilo-marketplace`. Its CONTRIBUTING file and entry format were not read. Brett approves the PR as a free PR channel outside Appendix A.1 (Brett, 2026-12-16). |
| Kimi | `https://www.kimi.com/` | a script shell with no readable text | none seen; not readable without running script |
| Langdock | `https://docs.langdock.com/en/using-langdock/guides/integrations/mcp/mcp` (redirected) | the page titled "Model Context Protocol (MCP)", covering MCP use inside Langdock | none seen on the first screen; users add servers in their own workspace |
| HubSpot | `https://developers.hubspot.com/docs/apps/developer-platform/list-apps/listing-your-app/listing-your-app` | "HubSpot Marketplace, Listing your app" | the marketplace lists apps built on HubSpot's developer platform, not third-party MCP servers (my read of the page title and section, not a quoted rule) |
| Canva | `https://www.canva.dev/docs/apps/submitting-apps/` | "Submitting apps - Canva Developers SDK Documentation"; "The Canva Apps SDK, Connect APIs, and MCP are now unified in the Canva Developers SDK." | submission is for apps built on Canva's SDK; no path for an outside MCP server was seen |
| Figma | `https://help.figma.com/hc/en-us/articles/360042293394-Publish-plugins-to-the-Figma-Community` | HTTP 403, a security block ("An action you just performed triggered a security alert and blocked your access to this page.") | not read; stopped at the block |
| Vercel Connect | `https://vercel.com/docs/integrations/create-integration/submit-integration` | the page answered 200; its first screen named Vercel MCP | an integration submission for Vercel Marketplace partners; no path for an outside MCP server was seen on the first screen |

## Rows for the ledger

- Kilo: a PR channel, approved (Brett, 2026-12-16); C76's ledger rows track this PR.
- Kimi, Langdock, HubSpot, Canva, Vercel Connect: no submission path found for this server; the reason goes in the catalog's C76 entry, not in a ledger row.
- Figma: not read (403 block); the catalog's C76 entry records that, or a person re-reads it.

## Contradictions with the plan's A.1 row and the catalog

- The roundups' "no submission path found" holds for six of seven; Kilo has a public PR-based marketplace, which the catalog's C76 entry and the plan's A.2 row record.

## Blocks

- Kilo: R14 (release 1 and U9's gate), then U15's procedure, starting with the repo's CONTRIBUTING file and entry format.
