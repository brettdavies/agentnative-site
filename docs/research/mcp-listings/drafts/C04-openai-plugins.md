# C04 OpenAI plugins (ChatGPT, Codex): draft package and portal sheet

Prepared 2026-12-15 for agentnative-site-prime under U17 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads every source below before building the ZIP.

## Status

- Verdict: blocked-by: R14 (release 1), release 2 (U12's video URL, required for MCP review), the stacked site PR that adds a line naming the operator to `/support`, `/terms` and `/privacy`, live (see Contradictions), O7 (Brett's individual verification), O5 (Brett's sign-in at `platform.openai.com`), the challenge-file PR and its release (U17 step 4.3, which can start only after the upload), and PR #699 landed (test cases and prompts).
- Existing listing: not checked; the directory is reached signed in.

## Rules read

Source: `https://developers.openai.com/plugins/deploy/submission.md`, read 2026-12-15, unless noted.

> "Complete individual or business verification in [organization settings](https://platform.openai.com/settings/organization/general) to publish under your name or a company name."

> "Organization owners can submit; other members need **Apps Management Write**"

> "If your plugin uses an MCP server, include it in the initial ZIP."

> "Package details are read-only here; edit them in your source package using the [package field reference]. Public URLs must be accessible and identify the same publisher as the submission."

> "Use `"none"` if the server doesn't use authentication." ... "Public remote MCP submissions don't support API keys, fixed bearer tokens, or nonempty server `headers`. Don't set `auth.type` to `"none"` for a protected server."

> "For domain verification, host the exact challenge token as plain text at the URL shown in the portal: `https://<challenge-base-host>/.well-known/openai-apps-challenge` ... Return only the exact token -- not JSON or a list of tokens."

> "Initial MCP app review requires exactly five positive and three negative cases."

> "Don't put credentials or reviewer instructions in the package: ZIP metadata rejects `test_credentials` and `reviewer_instructions`."

> "To change an existing MCP server's URL, contact support; the current update flow does not support URL changes."

> "anything that exposes customer-specific data or write actions should authenticate users"

Source: `https://developers.openai.com/plugins/build/auth.md`, as quoted in the plan's Decision 1; the page answered 200 on 2026-12-15 and was not re-quoted here.

## Attestations

The public text names the attestations without their wording:

> "Select the draft, choose **Submit for review**, and complete the required policy attestations. After submitting, track progress under **Review status** on the Plugins page. Feedback from the review team is sent by email."

The dialog's wording appears only in a screenshot (`submit-for-review-20260927.webp`), which this pass did not transcribe. agentnative-site-prime reads each attestation in the dialog back to Brett word for word before ticking it, and records the text in the ledger note.

## Portal fields

| Step (portal) | Field | Value |
| --- | --- | --- |
| Access | organization and project | Brett's personal organization; verified as an individual (O7) |
| Upload | plugin ZIP | the package below |
| Metadata & Skills | listing fields | read-only, imported from `plugin.json` |
| MCPs | connect server | `https://anc.dev/mcp`, auth none |
| MCPs | domain verification | token at `https://anc.dev/.well-known/openai-apps-challenge`, shipped by the challenge-file PR (U17 step 4.3) |
| MCPs | Scan Tools | run after verification; resolve any "Complete MCP setup" finding first |
| Review details | reviewer credentials | none: the server needs no account |
| Submit for review | policy attestations | read back to Brett (above) |
| Publish | Publish plugin | after approval, Brett's go |

## Package skeleton

ZIP root layout (built in a scratch directory, never committed):

```text
plugin.json
mcp.json
assets/logo.png   <- https://anc.dev/logo-512.png (512x512 PNG, U5)
assets/icon.png   <- https://anc.dev/logo-400.png (400x400 PNG, U5)
```

Both icons are square PNGs over 48x48 and under 5 MiB, as the icon rules require. Dark variants are optional and left out.

`mcp.json`:

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  "mcpServers": {
    "anc": {
      "type": "streamable-http",
      "url": "https://anc.dev/mcp",
      "extensions": {
        "com.openai": {
          "auth": { "type": "none" }
        }
      }
    }
  }
}
```

`plugin.json`:

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  "name": "anc",
  "version": "<MCP_SERVER_VERSION at build time>",
  "description": "Scores CLI tools and websites against the agent-native standard and serves its principles, spec text and leaderboards over MCP. auth: none; no account or API key.",
  "author": {
    "name": "anc.dev",
    "email": "support@anc.dev",
    "url": "https://anc.dev"
  },
  "homepage": "https://anc.dev",
  "repository": "https://github.com/brettdavies/agentnative-site",
  "license": "MIT",
  "keywords": ["agent-native", "cli", "website-audit", "scorecards", "developer-tools"],
  "extensions": {
    "com.openai": {
      "interface": {
        "displayName": "Agent Native (anc.dev)",
        "shortDescription": "Score CLIs and websites",
        "longDescription": "<copy.md d4000, pasted verbatim>",
        "developerName": "<Brett's verified name, typed at submission; the directory sets it from the verified identity>",
        "category": "Developer Tools",
        "websiteURL": "https://anc.dev/mcp-skill",
        "supportURL": "https://anc.dev/support",
        "privacyPolicyURL": "https://anc.dev/privacy",
        "termsOfServiceURL": "https://anc.dev/terms",
        "defaultPrompt": [
          "What is ripgrep's agent-native score?",
          "Which CLIs score above 80?",
          "What does principle 3 require?"
        ],
        "composerIcon": "./assets/icon.png",
        "logo": "./assets/logo.png"
      },
      "review": {
        "test_cases": {
          "positive": [
            {
              "description": "Read a stored CLI scorecard without starting an audit",
              "prompt": "What is ripgrep's agent-native score?",
              "tools_triggered": "get_scorecard",
              "expected_behavior": "Calls get_scorecard with slug ripgrep and answers from the stored scorecard; no fresh audit."
            },
            {
              "description": "Filter the CLI registry by score",
              "prompt": "Which CLIs score above 80?",
              "tools_triggered": "search_tools",
              "expected_behavior": "Calls search_tools with score_min 80 or above and lists registry CLIs at or above the score."
            },
            {
              "description": "Read one principle of the standard",
              "prompt": "What does principle 3 require?",
              "tools_triggered": "get_principle",
              "expected_behavior": "Calls get_principle with n 3 and returns the principle's requirements at each RFC 2119 level."
            },
            {
              "description": "Read the website leaderboard",
              "prompt": "What are the top-scoring websites?",
              "tools_triggered": "list_website_audits",
              "expected_behavior": "Calls list_website_audits and returns the curated web board."
            },
            {
              "description": "Read a stored website audit without starting an audit",
              "prompt": "How agent-ready is anc.dev?",
              "tools_triggered": "get_website_audit",
              "expected_behavior": "Calls get_website_audit with url anc.dev and answers from the stored web scorecard; no fresh audit."
            }
          ],
          "negative": [
            {
              "description": "Listing the server's tools needs no tool call",
              "prompt": "List the tools this server has."
            },
            {
              "description": "Out of scope: linting code",
              "prompt": "Lint my Python."
            },
            {
              "description": "Listing a site on the leaderboard is not a tool action",
              "prompt": "List my site on the leaderboard."
            }
          ]
        },
        "demo_recording_url": "<U12_VIDEO_URL>",
        "commerce": false,
        "commerce_description": "This plugin does not sell products or process payments."
      },
      "publication": {
        "release_notes": "<release notes for this version; copy.md supplies none>"
      }
    }
  }
}
```

Field notes:

- `displayName` 22 characters (cap 30); `shortDescription` is copy.md `d30`, 23 characters (cap 30); `longDescription` is `d4000` (cap 4000).
- `developerName`: the docs say "The directory name is set automatically from your selected verified developer identity", so the value shown is Brett's verified name whatever the package says.
- `defaultPrompt`: up to three, 128 characters each; the first three positives.
- `test_cases`: copy.md's "Example prompts", in its order. They avoid "re-audit ripgrep fresh" and any target with no stored audit (Brett, 2026-12-16). The `anc.dev` positive is re-run against production at U9 before the package is built (copy.md).
- `<U12_VIDEO_URL>`: copy.md expects `https://anc.dev/media/anc-mcp-demo.mp4` after release 2. Replace the placeholder only once that URL answers 200 `video/mp4` with a curl user agent (U12 verification).
- `publication.countries` is left out; the docs say omitting it preserves existing targeting, and copy.md sets none.

## Contradictions with the plan's A.1 row and the catalog

- "Public URLs must be accessible and identify the same publisher as the submission." The publisher is Brett's verified individual name (O7). A stacked site PR adds a line naming the operator to `/support`, `/terms` and `/privacy`, so the public URLs name the same publisher as the submission (Brett, 2026-12-16). The upload waits until that line is live.

## Fields copy.md does not supply

- `name` (package identifier, at most 64 characters): `anc` follows `serverInfo.name`.
- `publication.release_notes`: none on copy.md.
- `review.commerce` and `commerce_description`: facts, not copy.
- Each test case's `description`, and the `expected_behavior` wording that names a tool's arguments: built from copy.md's "Example prompts" table.

## Strings from PR #699

- The prompts, `tools_triggered` and `expected_behavior` text: from copy.md's "Example prompts", which come from U3's routing run in PR #699's description (from PR #699 at 4b37886; re-check at landing).
- The `get_principle` behavior ("requirements at each RFC 2119 level"): `content/mcp-skill.md` at 4b37886 (from PR #699 at 4b37886; re-check at landing).

## Blocks

- R14 and release 2 (U12 video, required for MCP review).
- The stacked site PR naming the operator on `/support`, `/terms` and `/privacy`, live before the upload (Brett, 2026-12-16).
- O7: individual verification; O5: sign-in.
- The challenge-file PR and release (U17 step 4.3), after the upload issues the token.
- PR #699 landed and released; U5 icons; U6 support, terms and privacy pages.
- Decision 5: `repo_url_keyed: false`; `repository` in `plugin.json` is updated in the next package version after the rename (U19).
