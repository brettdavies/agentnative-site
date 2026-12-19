/**
 * Byte ranges for the videos under /media/. Workers Static Assets answers a
 * Range request with 200 and the whole file, and Safari plays video only from a
 * server that answers 206.
 * https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/#range-requests
 */

const SINGLE_RANGE = /^bytes=(\d*)-(\d*)$/;

/** First and last byte to send, `'unsatisfiable'`, or null when the whole file is the answer. */
function parseRange(header: string | null, size: number): [number, number] | 'unsatisfiable' | null {
  const match = header === null ? null : SINGLE_RANGE.exec(header);
  if (!match) return null;
  const [, first, last] = match;
  if (first === '') {
    if (last === '') return null;
    const suffix = Number(last);
    return suffix === 0 || size === 0 ? 'unsatisfiable' : [Math.max(size - suffix, 0), size - 1];
  }
  const start = Number(first);
  if (last !== '' && Number(last) < start) return null;
  if (start >= size) return 'unsatisfiable';
  return [start, last === '' ? size - 1 : Math.min(Number(last), size - 1)];
}

/**
 * The asset response for a video, with `Accept-Ranges` set and a single byte
 * range cut out of it. Any other path or status passes through untouched. A
 * request with `If-Range`, or with more than one range, gets the whole file.
 *
 * The body is read whole even when no range is asked for, so the 200 that
 * Workers Caching stores has a known length.
 */
export async function withByteRange(request: Request, pathname: string, asset: Response): Promise<Response> {
  if (asset.status !== 200 || !pathname.startsWith('/media/') || !pathname.endsWith('.mp4')) return asset;
  const bytes = await asset.arrayBuffer();
  const size = bytes.byteLength;
  const headers = new Headers(asset.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Length', String(size));

  const asksForRange = request.method === 'GET' && !request.headers.has('If-Range');
  const range = parseRange(asksForRange ? request.headers.get('Range') : null, size);
  if (range === null) return new Response(bytes, { status: 200, headers });
  if (range === 'unsatisfiable') {
    headers.set('Content-Range', `bytes */${size}`);
    headers.set('Content-Length', '0');
    return new Response(null, { status: 416, headers });
  }
  const [start, end] = range;
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}
