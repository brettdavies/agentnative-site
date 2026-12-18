The agent gets a `401`, reads your protected-resource metadata, finds the authorization server, and signs in with OAuth.

## The sequence

1. The client calls your MCP endpoint with no token, and the server answers `401` with a `WWW-Authenticate` header that
   names its metadata.
2. The client reads `/.well-known/oauth-protected-resource`, which lists the authorization servers.
3. It reads that server's discovery document, at `/.well-known/oauth-authorization-server` or
   `/.well-known/openid-configuration`.
4. It sends the person to sign in, receives a token, and repeats the request with `Authorization: Bearer`.

A missing link stops the agent at that step, so build them in this order.

```http
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer resource_metadata="https://example.com/.well-known/oauth-protected-resource"
```

## Tell an agent how to get credentials

An `auth.md` file says in prose how to obtain credentials, including an API key where you issue one. The OAuth documents
describe no API keys, so this file is where an agent learns how to get one.

## Check your server

The audit scores the challenge and the enforcement checks only on a server that asks agents to sign in, so a public
server, or one that answers `401` with no metadata naming its endpoint, reads them as not applicable.
[Audit your site](/audit?lane=web) to see each result. Scorecards that showed every check that applied to them passing
on 2026-12-17: [document360.com](/score/document360.com), [intercom.com](/score/intercom.com), and
[supabase.com](/score/supabase.com).

## The checks

{{GUIDE_CHECKS}}
