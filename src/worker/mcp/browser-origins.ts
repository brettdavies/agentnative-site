// The directory origins whose browser pages may call /mcp, and what the endpoint
// answers them. Every other browser origin keeps the SDK's 403 -32000.

export interface McpBrowserOrigin {
  /** The exact `Origin` header value: scheme, host and no port. */
  origin: string;
  /** Why the origin is listed. */
  evidence: string;
}

export const MCP_BROWSER_ORIGINS: readonly McpBrowserOrigin[] = [
  {
    origin: 'https://glama.ai',
    evidence:
      'Its Inspector at https://glama.ai/mcp/inspector runs in the visitor\'s browser: the FAQ says it "is web-based" and ' +
      '"requests go from your browser to the MCP server" (https://glama.ai/mcp/faq#faq-test-or-debug-mcp-server).',
  },
];

const PREFLIGHT_METHODS = new Set(['POST', 'GET']);

/** The listed origin an `Origin` header equals byte for byte, else null. */
export function listedBrowserOrigin(header: string | null): string | null {
  return MCP_BROWSER_ORIGINS.find((entry) => entry.origin === header)?.origin ?? null;
}

/** The hostnames the SDK's Origin check admits on the browser handler, which compares hostnames only. */
export function browserOriginHostnames(): string[] {
  return MCP_BROWSER_ORIGINS.map((entry) => new URL(entry.origin).hostname);
}

/** The answer to a CORS preflight from a listed origin for POST or GET; null for any other OPTIONS. */
export function browserPreflightResponse(request: Request): Response | null {
  const origin = listedBrowserOrigin(request.headers.get('origin'));
  const method = request.headers.get('access-control-request-method');
  if (origin === null || method === null || !PREFLIGHT_METHODS.has(method)) return null;
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'POST, GET',
      'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-method, mcp-name',
      'access-control-max-age': '600',
      vary: 'Origin',
    },
  });
}

/** The response with the headers that let a listed origin's page read it. */
export function withBrowserCors(response: Response, origin: string): Response {
  const headers = new Headers(response.headers);
  headers.set('access-control-allow-origin', origin);
  headers.append('vary', 'Origin');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** What a tool that starts a fresh audit answers a listed browser origin when the input has no stored scorecard. */
export function browserAuditRefusal(origin: string | null): string {
  return (
    `fresh audits are not run for a request from the browser origin ${origin ?? 'of a listed directory'}, ` +
    'and no stored scorecard exists for this input; an MCP client outside a browser runs the audit.'
  );
}
