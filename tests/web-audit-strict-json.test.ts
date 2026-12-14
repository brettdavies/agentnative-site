// A response body whose JSON holds an unpaired surrogate reads as a body that
// does not parse, at every place the web audit reads fetched JSON (RFC 7493
// §2.1).

import { describe, expect, test } from 'bun:test';
import { type ProbeResponse, parseJsonRpc } from '../src/worker/audit-web/assert';
import { parseJsonObject } from '../src/worker/audit-web/discovery-documents';
import { runApiHygiene } from '../src/worker/audit-web/handlers/api-hygiene';
import { deriveApiProbeUrl } from '../src/worker/audit-web/handlers/api-probe-url';
import { runDnsDoh } from '../src/worker/audit-web/handlers/dns-doh';
import type { HandlerContext } from '../src/worker/audit-web/handlers/types';
import type { WebCheck } from '../src/worker/audit-web/registry';
import { stubFetch } from './helpers/stub-fetch';

// Each `\\ud800` is the six-character escape a server sends, not a code unit in this file.
const IN_STRING = '{"name":"x\\ud800y"}';
const IN_KEY = '{"x\\udc00y":1}';
const PAIRED = '{"name":"\\ud83d\\ude00"}';

const resp = (body: string): ProbeResponse => ({ status: 200, headers: {}, body, error: null });

const ctx = (fetchImpl: typeof fetch): HandlerContext => ({
  base: 'https://example.com/',
  host: 'example.com',
  mcpEndpoint: null,
  protocolVersion: '2025-06-18',
  defaultTimeoutMs: 5000,
  fetchOptions: { fetchImpl },
});

const check = (handler: WebCheck['handler'], withArgs: Record<string, unknown>): WebCheck => ({
  id: 'x',
  category: 'api',
  tier: 'recommended',
  keyword: 'should',
  principle: 'P2',
  site_types: ['all'],
  antecedent: 'none',
  weight: 1,
  title: 't',
  hint: 'h',
  handler,
  with: withArgs,
});

describe.each([
  ['parseJsonRpc', (body: string) => parseJsonRpc(resp(body))],
  ['parseJsonObject', (body: string) => parseJsonObject(resp(body))],
])('%s', (_name, read) => {
  test('reads an unpaired surrogate in a string value as invalid JSON', () => {
    expect(read(IN_STRING)).toBeNull();
    expect(read('{"result":{"list":["ok","\\udfff"]}}')).toBeNull();
  });

  test('reads an unpaired surrogate in an object key as invalid JSON', () => {
    expect(read(IN_KEY)).toBeNull();
    expect(read('{"result":[{"x\\ud800":1}]}')).toBeNull();
  });

  test('parses a paired surrogate escape', () => {
    expect(read(PAIRED)).toEqual({ name: '\u{1F600}' });
  });

  // The depth fits under the probe's body cap, so a server can send it.
  test('reads nesting of any depth', () => {
    const nested = (leaf: string) => `{"a":${'['.repeat(30_000)}${leaf}${']'.repeat(30_000)}}`;
    expect(read(nested('"ok"'))).not.toBeNull();
    expect(read(nested('"\\ud800"'))).toBeNull();
  });
});

describe('a body holding an unpaired surrogate reads as one that does not parse', () => {
  test('API error body', async () => {
    const run = (body: string) =>
      runApiHygiene(
        check('api-hygiene', { op: 'json-errors' }),
        ctx(stubFetch(() => new Response(body, { status: 404, headers: { 'content-type': 'application/json' } }))),
      );
    const unparseable = await run('{');
    expect(unparseable.status).toBe('broken');
    expect(await run('{"error":"\\ud800"}')).toEqual(unparseable);
  });

  test('OpenAPI description', () => {
    const description = (title: string) =>
      `{"openapi":"3.1.0","info":{"title":"${title}"},"paths":{"/items":{"get":{"responses":{"404":{}}}}}}`;
    const derive = (body: string) => deriveApiProbeUrl(body, 'https://example.com/');
    expect(derive(description('files')).url).toBe('https://example.com/items');
    expect(derive(description('\\ud800'))).toEqual(derive('{'));
  });

  test('DNS resolver answer', async () => {
    const run = (body: string) =>
      runDnsDoh(check('dns-doh', { names: ['_mcp._agents.{host}'] }), ctx(stubFetch(() => new Response(body))));
    const unparseable = await run('{');
    expect(unparseable.status).toBe('error');
    expect(await run('{"Status":0,"Answer":[{"data":"\\ud800"}]}')).toEqual(unparseable);
  });
});
