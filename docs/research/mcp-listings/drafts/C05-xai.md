# C05 xAI marketplace form (Grok Bot, Cursor, Grok): draft form

Prepared 2026-12-15 for agentnative-site-prime under U17 of `docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`. Not submitted. KTD6 step 1 re-reads the form before sending.

## Status

- Verdict: blocked-by: R14 (release 1 and U9's gate), U8, U5 (logo URL), O6 (a Turnstile challenge on the send button), Brett's verified name typed at submission, and a decision on the Publisher Terms (see Contradictions).
- Existing listing: not checked.
- Sign-in: none on the page. OAuth: none. CAPTCHA: Turnstile (`data-testid="turnstile-mount"` beside "Submit plugin").

## Form

URL: `https://grok.com/marketplace/submit-a-plugin` (server-rendered; read with a plain GET, 2026-12-15).

| Section | Label | Type | Limit | Required | Value |
| --- | --- | --- | --- | --- | --- |
| 01 You and your organization | First name | text | 40 | yes | Brett's verified name, typed at submission |
| | Last name | text | 40 | yes | Brett's verified name, typed at submission |
| | Work email | email | 254 | yes | `support@anc.dev` |
| | Organization | text | 100 | yes | `anc.dev` (copy.md publisher field) |
| | Organization handle ("Unique, lowercase, no spaces.") | text, `@` prefix | 40 | yes | `brettdavies` |
| 02 The plugin | MCP server URL or public GitHub repository | url | 200 | yes | `https://anc.dev/mcp` |
| | Logo URL ("A square SVG or PNG on a background plate.") | url | 200 | yes | `https://anc.dev/logo-512.png` |
| | Website | text | 200 | no | `anc.dev` |
| | What it does | textarea | 600 | yes | copy.md `d200` |
| | Where should it be listed? | toggles: Grok (Coming soon), Grok Bot, Cursor | many | not marked | Grok Bot, Cursor; Grok if it is selectable |
| 03 Review | How to test it | textarea | 600 | yes | below |
| | I've tested it locally and in the app, and it works as expected. | checkbox | | not marked | ticked only after the test below has been run |
| | By submitting, you agree to the Publisher Terms. | link | | | read back to Brett |

How to test it (443 characters):

```text
Add https://anc.dev/mcp to any MCP client over streamable HTTP; auth: none, no account or API key. Claude Code: claude mcp add --transport http anc https://anc.dev/mcp. Then ask "what is ripgrep's agent-native score?", which calls get_scorecard and spends no audit quota. Only score_cli and audit_website start fresh audits; every other tool reads stored data. Inputs that spend nothing, per tool: https://anc.dev/mcp-skill
```

## Attestations to read back to Brett

- The checkbox: "I've tested it locally and in the app, and it works as expected." It is true only after a run in Grok Bot or Cursor; agentnative-site-prime confirms which app was used.
- "By submitting, you agree to the Publisher Terms." The link goes to `https://cursor.com/marketplace-publisher-terms` (read 2026-12-15), which says:

> "2.2. Review and Approval. Anysphere will review each application to verify Publisher's identity and business legitimacy. We will also review the Plugin's code. We may approve or reject any application for any reason, in our sole discretion."

> "If you are entering into these Publisher Terms on behalf of an entity, you represent that you have the legal authority to bind that entity."

## Confirmation the form promises

> "Every submission is reviewed before it's listed."

Source: `https://grok.com/marketplace/submit-a-plugin`, read 2026-12-15. No success text is in the served markup.

## Contradictions with the plan's A.1 row and the catalog

- The catalog records `sign_in: "Brett"` and `captcha: "unknown"`. The served form has no sign-in and carries a Turnstile challenge, so the send goes to `$B handoff` (O6) rather than O5.
- The form's Publisher Terms are Cursor's marketplace publisher terms, whose review verifies "business legitimacy". Appendix A.2 defers C11 (Cursor Marketplace, direct publish) for that same "business legitimacy" rule and names C05 as the route to Cursor. Submitting C05 accepts those terms. agentnative-site-prime takes this to Brett before sending (R5: business-only channels are skipped).
- The form asks for a first and last name, which the catalog does not record; copy.md covers it ("C05" in its person's-name row).

## Fields copy.md does not supply

- Organization (the name, as distinct from the handle): `anc.dev` from copy.md's publisher field.
- How to test it: copy.md's "Reviewer notes" is still a placeholder; the text above is built from PR #699 strings.
- Whether `logo-512.png` sits on a background plate, as the form asks: depends on U5's file.

## Strings from PR #699

- The Claude Code line, the prompt "what is ripgrep's agent-native score?" and "Only score_cli and audit_website start fresh audits": from `content/mcp-skill.md` "Connect a client" and "Calling every tool without spending a metered unit" (from PR #699 at 4b37886; re-check at landing).

## Blocks

- R14: release 1 live and U9's gate passed; U5 logo.
- U8: review mail goes to `support@anc.dev`.
- Brett's decision on the Publisher Terms' business-legitimacy review.
- O6: the Turnstile challenge.
- Brett's verified name, typed at submission.
- Decision 5: `repo_url_keyed: false`.
