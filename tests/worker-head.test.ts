// HEAD is GET without the content (RFC 9110 §9.3.2): the same status and
// headers, and none of the writes a GET makes behind its response.

import { beforeEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { ARD_LEGACY_PATH, ARD_MANIFEST_PATH, MCP_SERVER_CARD_PATH } from '../src/shared/mcp-discovery';
import worker from '../src/worker/index';
import { MCP_DESCRIPTOR_ALIAS_PATHS, MCP_DESCRIPTOR_CANONICAL_PATH } from '../src/worker/mcp/descriptor-paths';
import { _resetIndexCache } from '../src/worker/score/core';
import type { ViewTally } from '../src/worker/telemetry/view-tally';
import { distAssetsEnv, requireDistBuild } from './helpers/dist';
import { REPO_ROOT } from './helpers/workflows';

const DIST_DIR = join(REPO_ROOT, 'dist');

/** One request through the gateway, with the work it queued behind the response settled. */
async function send(method: string, path: string, accept = '*/*', bindings: object = {}): Promise<Response> {
  const queued: Promise<unknown>[] = [];
  const ctx = { waitUntil: (task: Promise<unknown>) => void queued.push(task) } as unknown as ExecutionContext;
  const response = await worker.fetch(
    new Request(`https://anc.dev${path}`, { method, headers: { accept } }),
    { ...distAssetsEnv(DIST_DIR), ...bindings },
    ctx,
  );
  await Promise.all(queued);
  return response;
}

/** Asserts HEAD matches GET on `path` with no content, and returns the GET status. */
async function expectHeadLikeGet(path: string, accept?: string): Promise<number> {
  const get = await send('GET', path, accept);
  const head = await send('HEAD', path, accept);
  expect({ status: head.status, headers: Object.fromEntries(head.headers) }).toEqual({
    status: get.status,
    headers: Object.fromEntries(get.headers),
  });
  expect(await head.text()).toBe('');
  return get.status;
}

describe('HEAD answers like GET', () => {
  beforeEach(() => {
    requireDistBuild(DIST_DIR);
    _resetIndexCache();
  });

  test.each<[string, number]>([
    [MCP_DESCRIPTOR_CANONICAL_PATH, 200],
    ...[...MCP_DESCRIPTOR_ALIAS_PATHS].map((path): [string, number] => [path, 301]),
    [MCP_SERVER_CARD_PATH, 200],
    ['/.well-known/api-catalog', 200],
    [ARD_MANIFEST_PATH, 200],
  ])('on the discovery path %s', async (path, status) => {
    expect(await expectHeadLikeGet(path)).toBe(status);
  });

  test('on a redirect, Location included', async () => {
    expect(await expectHeadLikeGet(ARD_LEGACY_PATH)).toBe(301);
    const head = await send('HEAD', ARD_LEGACY_PATH);
    expect(head.headers.get('location')).toBe(`https://anc.dev${ARD_MANIFEST_PATH}`);
  });

  test.each([
    ['/p1.md', '*/*'],
    ['/p1', 'text/markdown'],
  ])('on the content page %s (Accept: %s)', async (path, accept) => {
    expect(await expectHeadLikeGet(path, accept)).toBe(200);
  });

  test('on /mcp, which refuses both with the same 405', async () => {
    expect(await expectHeadLikeGet('/mcp')).toBe(405);
  });

  test('on a scorecard page, without counting the view a GET counts', async () => {
    const views: string[] = [];
    const bindings = {
      VIEW_TALLY: {
        idFromName: (name: string) => ({ name }),
        get: () => ({ addView: async (target: string) => void views.push(target) }),
      } as unknown as DurableObjectNamespace<ViewTally>,
    };
    const head = await send('HEAD', '/score/ripgrep/md', '*/*', bindings);
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    expect(views).toEqual([]);
    expect((await send('GET', '/score/ripgrep/md', '*/*', bindings)).status).toBe(200);
    expect(views).toEqual(['ripgrep']);
  });
});
