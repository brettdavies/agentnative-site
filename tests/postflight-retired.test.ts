// scripts/release/postflight.sh's `retired` gate reads each retired redirect
// from the deployed edge after a release purges the zone. Its rows are bash
// literals, so this holds them to what the Worker serves.

import { beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RETIRED_REDIRECTS } from '../src/shared/audit-routes';
import worker from '../src/worker/index';
import { _resetIndexCache } from '../src/worker/score/core';
import { distAssetsEnv, requireDistBuild } from './helpers/dist';
import { REPO_ROOT } from './helpers/workflows';

const POSTFLIGHT = join(REPO_ROOT, 'scripts/release/postflight.sh');
const DIST_DIR = join(REPO_ROOT, 'dist');

/** The gate's `<path>|<location>` rows, keyed by path. */
function gateRedirects(): Map<string, string> {
  const script = readFileSync(POSTFLIGHT, 'utf8');
  const block = /^RETIRED_REDIRECTS=\(\n([\s\S]*?)^\)/m.exec(script);
  if (!block) throw new Error('RETIRED_REDIRECTS=( ... ) not found in scripts/release/postflight.sh');
  return new Map([...block[1].matchAll(/^\s*"([^"|]+)\|([^"]+)"/gm)].map(([, path, location]) => [path, location]));
}

/** The paths the gate expects to answer 404 with no redirect. */
function gateRetiredPaths(): string[] {
  const script = readFileSync(POSTFLIGHT, 'utf8');
  const block = /^RETIRED_PATHS=\(\n([\s\S]*?)^\)/m.exec(script);
  if (!block) throw new Error('RETIRED_PATHS=( ... ) not found in scripts/release/postflight.sh');
  return [...block[1].matchAll(/^\s*(\/\S+)\s*$/gm)].map(([, path]) => path);
}

// A score route reads its card from the bucket; the gate's sample target has none.
const EMPTY_SCORE_CACHE = {
  async get() {
    return null;
  },
  async head() {
    return null;
  },
} as unknown as R2Bucket;

describe('postflight retired gate', () => {
  beforeEach(() => {
    _resetIndexCache();
  });

  test('checks every retired redirect the Worker serves, at the same destination', () => {
    const gate = gateRedirects();
    for (const [path, location] of Object.entries(RETIRED_REDIRECTS)) {
      expect(gate.get(path), `scripts/release/postflight.sh RETIRED_REDIRECTS must carry "${path}|${location}"`).toBe(
        location,
      );
    }
  });

  test('every path it expects to be gone answers 404 with no Location from the Worker', async () => {
    requireDistBuild(DIST_DIR);
    const paths = gateRetiredPaths();
    expect(paths.length).toBeGreaterThan(5);
    for (const path of paths) {
      const res = await worker.fetch(
        new Request(`https://anc.dev${path}`, { method: 'HEAD' }),
        { ...distAssetsEnv(DIST_DIR), SCORE_CACHE: EMPTY_SCORE_CACHE },
        {} as ExecutionContext,
      );
      expect(
        { status: res.status, location: res.headers.get('location') },
        `scripts/release/postflight.sh RETIRED_PATHS lists "${path}", which the Worker must answer 404 with no Location`,
      ).toEqual({ status: 404, location: null });
    }
  });
});
