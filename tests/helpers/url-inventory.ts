// What a built deployment answers for one path, shared by the inventory test and
// the capture that classifies each production URL.

import worker from '../../src/worker/index';
import { _resetIndexCache } from '../../src/worker/score/core';
import { distResolvingAssetsEnv } from './dist';
import { withLogCapture } from './log-capture';

const ORIGIN = 'https://anc.dev';

// A score route reads its card from the bucket; a build-emitted page needs none.
const EMPTY_SCORE_CACHE = {
  async get() {
    return null;
  },
  async head() {
    return null;
  },
} as unknown as R2Bucket;

export type SendPath = (path: string) => Promise<Response>;

export function sendToBuiltSite(distDir: string): SendPath {
  const env = { ...distResolvingAssetsEnv(distDir), SCORE_CACHE: EMPTY_SCORE_CACHE };
  _resetIndexCache();
  return async (path) => {
    const { result } = await withLogCapture(() =>
      worker.fetch(new Request(`${ORIGIN}${path}`), env as never, {} as ExecutionContext),
    );
    return result;
  };
}

/** Why `path` answers neither a 200 nor one 301 that lands on a 200, or null when it does. */
export async function inventoryFailure(send: SendPath, path: string): Promise<string | null> {
  const first = await send(path);
  if (first.status === 200) return null;
  const location = first.headers.get('location');
  if (first.status !== 301 || location === null) return `${path} answered ${first.status}`;
  const target = new URL(location, ORIGIN);
  if (target.origin !== ORIGIN) return `${path} redirects off the site, to ${location}`;
  const second = await send(`${target.pathname}${target.search}`);
  return second.status === 200 ? null : `${path} redirects to ${location}, which answered ${second.status}`;
}
