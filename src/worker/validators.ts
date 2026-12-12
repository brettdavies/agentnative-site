import { isScorePath } from '../shared/audit-routes';
import { isGetOrHead } from './accept';
import { sha256Hex } from './audit-web/cache';

/**
 * Give a Worker-built markdown page, or a result page's JSON, an `ETag` from a
 * hash of its body. HTML gets none: the edge's analytics injection removes an
 * HTML page's tag in production. A response that already has a tag, such as a
 * static asset, keeps it; a `no-store` response is never revalidated, so it
 * gets none.
 */
export async function withBodyTag(request: Request, response: Response): Promise<Response> {
  if (!isGetOrHead(request.method) || response.status !== 200 || response.headers.has('etag')) return response;
  if (!isTaggedRepresentation(request, response)) return response;
  if (/\bno-store\b/i.test(response.headers.get('cache-control') ?? '')) return response;

  const body = await response.text();
  const headers = new Headers(response.headers);
  headers.set('etag', `"${(await sha256Hex(body)).slice(0, 32)}"`);
  return new Response(body, { status: 200, statusText: response.statusText, headers });
}

function isTaggedRepresentation(request: Request, response: Response): boolean {
  const type = response.headers.get('content-type') ?? '';
  if (type.startsWith('text/markdown')) return true;
  return type.startsWith('application/json') && isScorePath(new URL(request.url).pathname);
}

/**
 * The request the cache and the asset binding see. The client's
 * `If-None-Match` is removed so neither can answer or store a 304: how Workers
 * Caching treats a conditional request on a fill is not documented, and
 * `answerConditional` answers it at the gateway instead.
 */
export function withoutConditional(request: Request): Request {
  if (!isGetOrHead(request.method) || !request.headers.has('if-none-match')) return request;
  const headers = new Headers(request.headers);
  headers.delete('if-none-match');
  return new Request(request, { headers });
}

/**
 * A 304 for a GET or HEAD whose `If-None-Match` matches the 200's `ETag`; any
 * other response unchanged. The unsent body is read to its end rather than
 * cancelled: on a cache miss it is the stream filling the cache.
 */
export function answerConditional(
  request: Request,
  response: Response,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
): Response {
  const etag = response.headers.get('etag');
  if (etag === null || response.status !== 200 || !isGetOrHead(request.method)) return response;
  if (!ifNoneMatchMatches(request.headers.get('if-none-match'), etag)) return response;
  if (response.body) ctx.waitUntil(response.body.pipeTo(new WritableStream()));
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return new Response(null, { status: 304, headers });
}

// If-None-Match uses weak comparison (RFC 9110 §13.1.2): an edge that
// compresses the body may hand the client the tag as W/"...".
function ifNoneMatchMatches(header: string | null, etag: string): boolean {
  if (header === null) return false;
  if (header.trim() === '*') return true;
  const opaque = (tag: string) => tag.trim().replace(/^W\//, '');
  return header.split(',').some((tag) => opaque(tag) === opaque(etag));
}
