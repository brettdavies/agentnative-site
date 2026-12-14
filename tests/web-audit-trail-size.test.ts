// The declared-hosts trail is stored in the scorecard and served on every
// surface, and a server card can declare as many hosts as its read cap holds.
// The trail keeps every entry the audit sent a request for and every entry a
// row can name, and only the first few of the rest.

import { describe, expect, test } from 'bun:test';
import { loadRegistry } from '../scripts/web-audit/conformance-corpus';
import { domainBudgetRefusal } from '../src/worker/audit-web/domain-budget';
import { runWebAudit } from '../src/worker/audit-web/engine';
import { ALWAYS_ADMIT_BUDGET, type DomainBudget } from '../src/worker/audit-web/follow-requests';
import type { WebScorecard } from '../src/worker/audit-web/scorecard';
import { stubFetch } from './helpers/stub-fetch';

const BASE = 'https://example.com/';
const CARD = `${BASE}.well-known/mcp.json`;
const ARD = `${BASE}.well-known/ard.json`;
const CATALOG = `${BASE}.well-known/api-catalog`;
const CHECK_IDS = ['mcp-initialize', 'mcp-server-card', 'openapi', 'api-catalog', 'json-errors', 'rate-limit-headers'];
const OWN_REMOTE = { type: 'streamable-http', url: `${BASE}mcp` };

/** `count` remotes, each on a host of its own that the audit never requests. */
function extraRemotes(count: number) {
  return Array.from({ length: count }, (_, i) => ({ type: 'streamable-http', url: `https://h${i}.example.net/m` }));
}

const FIRST_FIVE = [0, 1, 2, 3, 4].map((i) => `https://h${i}.example.net/m`);

const json = (body: object) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

const API_CATALOG = {
  linkset: [
    { anchor: 'https://api.example.org/', 'service-desc': [{ href: 'https://specs.example.org/openapi.json' }] },
  ],
};

async function audit(site: Record<string, () => Response>, domainBudget: DomainBudget = ALWAYS_ADMIT_BUDGET) {
  const registry = loadRegistry();
  const fetchImpl = stubFetch((url) => {
    if (url === BASE)
      return new Response('<html><body><h1>x</h1></body></html>', { headers: { 'content-type': 'text/html' } });
    return site[url]?.() ?? new Response('not found', { status: 404 });
  });
  for await (const event of runWebAudit({
    url: BASE,
    registry: { ...registry, checks: registry.checks.filter((c) => CHECK_IDS.includes(c.id)) },
    fetchOptions: { fetchImpl },
    followDeclarations: true,
    domainBudget,
  })) {
    if (event.type === 'complete') return event.scorecard;
  }
  throw new Error('the audit did not complete');
}

const urls = (scorecard: WebScorecard) => (scorecard.declared_hosts ?? []).map((entry) => entry.url);

describe('the stored declared-hosts trail stays small whatever a card declares', () => {
  test('a card listing 4,000 remotes stores the first five and counts the rest', async () => {
    const scorecard = await audit({ [CARD]: () => json({ remotes: [OWN_REMOTE, ...extraRemotes(4000)] }) });

    expect(urls(scorecard)).toEqual(FIRST_FIVE);
    expect(scorecard.declared_hosts_omitted).toBe(3995);
    expect(JSON.stringify(scorecard.declared_hosts).length).toBeLessThan(2 * 1024);
  });

  test('a trail of five entries is stored whole, with no count', async () => {
    const scorecard = await audit({ [CARD]: () => json({ remotes: [OWN_REMOTE, ...extraRemotes(5)] }) });

    expect(urls(scorecard)).toEqual(FIRST_FIVE);
    expect('declared_hosts_omitted' in scorecard).toBe(false);
  });

  test('an entry the audit sent a request for stays, however far down the trail and however it ended', async () => {
    const scorecard = await audit({
      [CARD]: () => json({ remotes: [OWN_REMOTE, ...extraRemotes(20)] }),
      [CATALOG]: () => json(API_CATALOG),
      'https://specs.example.org/openapi.json': () =>
        new Response(null, { status: 301, headers: { location: 'http://specs.example.org/openapi.json' } }),
    });

    expect(urls(scorecard)).toEqual([
      ...FIRST_FIVE,
      'https://api.example.org/',
      'https://specs.example.org/openapi.json',
    ]);
    expect(scorecard.declared_hosts?.at(-1)).toMatchObject({ outcome: 'not-followed', reason: 'insecure-scheme' });
    expect(scorecard.declared_hosts_omitted).toBe(15);
  });

  test('a domain-budget refusal stays, so the save hold still finds it', async () => {
    const scorecard = await audit(
      { [CARD]: () => json({ remotes: [OWN_REMOTE, ...extraRemotes(20)] }), [CATALOG]: () => json(API_CATALOG) },
      {
        keyOf: (hostname) => hostname,
        reserve: async (key) =>
          key.endsWith('example.org') ? { admitted: false, refusedBy: 'hourly-window' } : { admitted: true },
      },
    );

    expect(domainBudgetRefusal(scorecard)).toBe('example.org');
  });

  test('the host an unevaluated row names stays in the trail', async () => {
    const card = (remotes: object[]) => ({ type: 'application/mcp-server-card+json', data: { remotes } });
    const templated = { type: 'streamable-http', url: 'https://{tenant}.example.net/mcp' };
    const scorecard = await audit({
      [ARD]: () =>
        json({
          entries: [
            card([templated, ...extraRemotes(20)]),
            card([{ type: 'streamable-http', url: 'https://10.0.0.1/mcp' }]),
          ],
        }),
    });

    const row = scorecard.results.find((r) => r.id === 'mcp-initialize');
    expect(row?.na_reason).toBe('declared-host-blocked');
    expect(urls(scorecard)).toContain('https://10.0.0.1/mcp');
  });
});
