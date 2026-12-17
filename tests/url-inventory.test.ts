// Every URL production served before the content change stays reachable: a 200,
// or one 301 that lands on a 200. tests/fixtures/url-inventory.json is the list,
// captured by scripts/url-inventory.ts.

import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { laneOf, splitRepresentation } from '../src/shared/audit-routes';
import { requireDistBuild } from './helpers/dist';
import { inventoryFailure, type SendPath, sendToBuiltSite } from './helpers/url-inventory';
import { REPO_ROOT } from './helpers/workflows';

const DIST_DIR = join(REPO_ROOT, 'dist');
const INVENTORY = JSON.parse(readFileSync(join(REPO_ROOT, 'tests/fixtures/url-inventory.json'), 'utf8')) as {
  captured_at: string;
  urls: string[];
};

async function failures(send: SendPath, paths: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const path of paths) {
    const failure = await inventoryFailure(send, path);
    if (failure !== null) found.push(failure);
  }
  return found;
}

/** A site that answers each listed path as given and 404s the rest. */
function site(answers: Record<string, { status: number; location?: string }>): SendPath {
  return async (path) => {
    const answer = answers[path] ?? { status: 404 };
    return new Response(null, {
      status: answer.status,
      headers: answer.location ? { location: answer.location } : {},
    });
  };
}

describe('production URL inventory', () => {
  test('every captured URL answers 200, or one 301 that lands on a 200', async () => {
    requireDistBuild(DIST_DIR);
    expect(INVENTORY.urls.length).toBeGreaterThan(300);
    const hint = 'Give each moved path a 301 in RETIRED_REDIRECTS (src/shared/audit-routes.ts).';
    expect(await failures(sendToBuiltSite(DIST_DIR), INVENTORY.urls), hint).toEqual([]);
  }, 120_000);

  test('extensionless paths resolve to the built page, as the asset binding serves them', async () => {
    requireDistBuild(DIST_DIR);
    expect(await failures(sendToBuiltSite(DIST_DIR), ['/about', '/fix/llms-txt'])).toEqual([]);
  });

  test('a captured URL the build no longer emits, with no redirect row, fails by name', async () => {
    requireDistBuild(DIST_DIR);
    expect(await failures(sendToBuiltSite(DIST_DIR), ['/about', '/fix/removed-check'])).toEqual([
      '/fix/removed-check answered 404',
    ]);
  });

  test('a redirect that lands on a redirect or a 404 fails', async () => {
    const send = site({
      '/twice': { status: 301, location: '/again' },
      '/again': { status: 301, location: '/ok' },
      '/gone': { status: 301, location: '/missing' },
      '/moved': { status: 301, location: 'https://anc.dev/ok' },
      '/off': { status: 301, location: 'https://example.com/ok' },
      '/temporary': { status: 302, location: '/ok' },
      '/ok': { status: 200 },
    });
    expect(await failures(send, ['/twice', '/gone', '/moved', '/off', '/temporary'])).toEqual([
      '/twice redirects to /again, which answered 301',
      '/gone redirects to /missing, which answered 404',
      '/off redirects off the site, to https://example.com/ok',
      '/temporary answered 302',
    ]);
  });

  test('CLI scorecards are build pages and listed; website result pages are stored records and are not', () => {
    expect(INVENTORY.urls).toContain('/score/ripgrep');
    expect(INVENTORY.urls).toContain('/score/ripgrep/md');
    const websiteResults = INVENTORY.urls.filter((path) => {
      const split = splitRepresentation(path);
      return split !== null && laneOf(split.target) === 'web';
    });
    expect(websiteResults).toEqual([]);
  });
});
