// URLs that left the sitemap. submit.py skips every URL that does not answer
// 200, so a gone or moved URL goes to IndexNow from here, in one POST that
// carries the key in its body.

import { type Deps, errorText, ORIGIN, USER_AGENT } from './contract';

const ENDPOINT = 'https://api.indexnow.org/indexnow';

export interface Removed {
  /** Answering 404, 410 or a redirect: what IndexNow asks to hear about. */
  gone: { url: string; status: number }[];
  stillServed: string[];
  unread: string[];
  /** Why the gone URLs did not go out on an applied run. */
  failure: string | null;
}

const isGone = (status: number) => status === 404 || status === 410 || (status >= 300 && status < 400);

async function statusOf(deps: Deps, url: string): Promise<number | null> {
  const probe = new URL(url);
  probe.searchParams.set('v', String(Math.floor(deps.now().getTime() / 1000)));
  try {
    const response = await deps.fetch(probe.toString(), {
      method: 'HEAD',
      redirect: 'manual',
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(30_000),
    });
    return response.status;
  } catch {
    return null;
  }
}

async function post(deps: Deps, key: string, urlList: string[]): Promise<string | null> {
  try {
    const response = await deps.fetch(ENDPOINT, {
      method: 'POST',
      // A followed redirect would resend the body, key included, to wherever it points.
      redirect: 'manual',
      headers: { 'content-type': 'application/json; charset=utf-8', 'user-agent': USER_AGENT },
      body: JSON.stringify({ host: new URL(ORIGIN).host, key, urlList }),
      signal: AbortSignal.timeout(30_000),
    });
    return [200, 202].includes(response.status) ? null : `IndexNow answered HTTP ${response.status}`;
  } catch (error) {
    return `IndexNow could not be reached: ${errorText(error)}`;
  }
}

export async function sendRemoved(deps: Deps, urls: string[], send: { key: string; apply: boolean }): Promise<Removed> {
  const result: Removed = { gone: [], stillServed: [], unread: [], failure: null };
  for (const url of urls) {
    const status = await statusOf(deps, url);
    if (status !== null && isGone(status)) result.gone.push({ url, status });
    else if (status !== null && status >= 200 && status < 300) result.stillServed.push(url);
    else result.unread.push(url);
  }
  if (send.apply && result.gone.length > 0) {
    result.failure = await post(
      deps,
      send.key,
      result.gone.map((g) => g.url),
    );
  }
  return result;
}
