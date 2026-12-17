Publish an OpenAPI description, return errors as JSON, and send rate-limit headers, so an agent can read what your API
takes and why a call failed.

## Describe it first

An agent reads the OpenAPI description to learn your endpoints and their parameters, so it comes before the rest. List
it in an API catalog at `/.well-known/api-catalog` when you publish more than one API.

## Make failure readable

An agent retries, gives up, or asks its person based on what an error says. Answer a client error with a `4xx` and a
JSON body that names the problem, and report the quota left on each response.

```http
HTTP/1.1 429 Too Many Requests
Content-Type: application/json
RateLimit-Limit: 60
RateLimit-Remaining: 0
RateLimit-Reset: 30
Retry-After: 30

{"error": "rate_limited", "message": "Retry after 30 seconds."}
```

To offer the same operations as tools, add [an MCP server](/guides/mcp-server).

## Check your API

The web audit reads these with plain `GET` requests that carry no credentials. [Audit your site](/audit?lane=web) to see
each request and answer. [telnyx.com](/score/telnyx.com) showed every check that applied to it passing on 2026-12-17.

## The checks

{{GUIDE_CHECKS}}
