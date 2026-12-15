// The rule that tells the site's own audit page from another client on
// POST /api/score. It runs over the headers a request carries; whether a real
// browser sends them is checked in the browser suite.

import { describe, expect, test } from 'bun:test';
import { formSurface } from '../src/worker/audit/form-surface';

const SITE = 'https://anc.dev/api/score';

const surfaceOf = (headers: Record<string, string>, url = SITE) => formSurface({ headers: new Headers(headers), url });

describe('formSurface', () => {
  test('Sec-Fetch-Site: same-origin with no Origin is the web app', () => {
    expect(surfaceOf({ 'sec-fetch-site': 'same-origin' })).toBe('webapp');
  });

  test('an Origin equal to the request URL origin, with no Sec-Fetch-Site, is the web app', () => {
    expect(surfaceOf({ origin: 'https://anc.dev' })).toBe('webapp');
  });

  test('a cross-site fetch with a foreign Origin is the API', () => {
    expect(surfaceOf({ 'sec-fetch-site': 'cross-site', origin: 'https://other.example' })).toBe('api');
  });

  test('a request with no fetch metadata and no Origin, as curl sends, is the API', () => {
    expect(surfaceOf({ 'user-agent': 'curl/8.5.0', accept: '*/*' })).toBe('api');
  });

  test('only the request own origin counts: the site origin on a staging request is the API', () => {
    expect(surfaceOf({ origin: 'https://anc.dev' }, 'https://staging.example.workers.dev/api/score')).toBe('api');
  });

  test.each([['same-site'], ['none'], ['cross-site']])('Sec-Fetch-Site: %s alone is the API', (value) => {
    expect(surfaceOf({ 'sec-fetch-site': value })).toBe('api');
  });

  test('an opaque Origin of null is the API', () => {
    expect(surfaceOf({ origin: 'null' })).toBe('api');
  });

  test('the same origin on another scheme or port is the API', () => {
    expect(surfaceOf({ origin: 'http://anc.dev' })).toBe('api');
    expect(surfaceOf({ origin: 'https://anc.dev:8443' })).toBe('api');
  });
});
