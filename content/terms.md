# Terms of use

The terms for using anc.dev: its pages, its audit forms and API, and its MCP server. Using any of them accepts these
terms.

## What the service is

anc.dev publishes the agent-native CLI standard and runs two audits against it. A CLI audit installs a command-line tool
in a sandbox and scores it. A website audit scores a site's readiness for AI agents. Each audit ends in a scorecard at a
stable URL. The service is free, takes no account and no key, and carries no service-level commitment.

## Acceptable use

Every client uses the service for what it is for: reading the standard, and scoring CLIs and websites against it.

- A client MUST stay inside the rate limits in
  [Rate limits you'll actually hit](/mcp-skill#rate-limits-youll-actually-hit). A client MUST NOT work around a limit,
  by rotating addresses, by spreading calls across hosts, or by any other means that spends more than the limit allows.
- A client MUST NOT use repeated audits to put load on a target.
- A client MUST NOT interfere with the operation of the service.

## What an audit does to a third party

A website audit fetches the target's public URLs over https. By default it also follows the hosts the site declares,
such as its MCP server and its API host, within a per-domain budget, and sends JSON-RPC requests to a declared MCP
server once the site's own documents confirm it. A target on a local or private address is refused. The
[methodology](/methodology) page describes each check.

A CLI audit installs the named tool in an isolated sandbox and runs it there.

## Stored results are public

A saved scorecard is public at its URL, in HTML, in markdown and in JSON, and stays until the operator removes it. A
scorecard names its target and what the audit observed. An audit does not list a site on the leaderboard: the listing
box on the audit page does. A question about a stored result goes to [the support address](/support).

## Licenses

The standard's text on this site is available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The code
of the site and its MCP server is available under the MIT License, in the
[site repository](https://github.com/brettdavies/agentnative-site/blob/main/LICENSE).

## No warranty

The service and its scores are provided as they are, without warranty of any kind. A score measures a tool or a site
against the standard on the date of its audit. It is not a certification, a security review or an endorsement. The
operator can change, limit or suspend any part of the service at any time.

## Changes

These terms change by a commit to the site repository, whose history is the record of every version.

## Contact

Questions about these terms go to support@anc.dev. [Support](/support) lists where each kind of issue is filed. The
operator of anc.dev is Brett Davies.
