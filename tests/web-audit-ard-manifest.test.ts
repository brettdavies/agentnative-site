// The ard check's evidence is stored with the scorecard and served on every
// surface, so a manifest padded with entries up to the read cap must not
// grow it without limit.

import { describe, expect, test } from 'bun:test';
import { ardRequirements, readArdSchema } from '../src/build/web-audit-ard-schema.mjs';
import type { ProbeResponse } from '../src/worker/audit-web/assert';
import { type ArdManifestWith, runArdManifest } from '../src/worker/audit-web/handlers/ard-manifest';
import type { HandlerContext } from '../src/worker/audit-web/handlers/types';
import type { WebCheck } from '../src/worker/audit-web/registry';

const WITH: ArdManifestWith = {
  retained: 'ard',
  ...(ardRequirements(readArdSchema()) as Omit<ArdManifestWith, 'retained' | 'representative_queries'>),
  representative_queries: { min: 2, max: 5 },
};

const CHECK = { id: 'ard', handler: 'ard-manifest', with: WITH } as unknown as WebCheck;

function servedManifest(manifest: unknown): HandlerContext {
  const response: ProbeResponse = {
    status: 200,
    headers: { 'content-type': 'application/ai-catalog+json' },
    body: JSON.stringify(manifest),
    error: null,
  };
  const doc = { url: 'https://example.com/.well-known/ard.json', response };
  return { retainedDocuments: new Map([['ard', doc]]) } as unknown as HandlerContext;
}

const ENTRY = {
  identifier: 'urn:air:example.com:mcp:svc',
  displayName: 'Example',
  type: 'application/mcp-server-card+json',
  url: 'https://example.com/mcp/server-card',
};

describe('ard evidence on a manifest with many entries', () => {
  test('a broken manifest names its first five problems and counts the rest', async () => {
    const outcome = await runArdManifest(CHECK, servedManifest({ entries: Array.from({ length: 40 }, () => 1) }));
    expect(outcome.status).toBe('broken');
    const named = [0, 1, 2, 3, 4].map((i) => `entries[${i}] is not an object`);
    expect(outcome.evidence[0]?.why).toEqual([[...named, 'and 35 more'].join('; ')]);
  });

  test('a passing manifest names its first five query notes and counts the rest', async () => {
    const outcome = await runArdManifest(CHECK, servedManifest({ entries: Array.from({ length: 8 }, () => ENTRY) }));
    expect(outcome.status).toBe('pass');
    expect(outcome.advisory).toBe('representative-queries');
    expect(outcome.evidence[0]?.why).toEqual([
      'entries[0] carries no representativeQueries; 2 to 5 are recommended',
      'entries[1] carries no representativeQueries; 2 to 5 are recommended',
      'entries[2] carries no representativeQueries; 2 to 5 are recommended',
      'entries[3] carries no representativeQueries; 2 to 5 are recommended',
      'entries[4] carries no representativeQueries; 2 to 5 are recommended',
      'and 3 more',
    ]);
  });
});
