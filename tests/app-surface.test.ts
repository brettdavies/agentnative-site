// A website scorecard may carry a star rating only when its item type,
// WebApplication, is true of the site: the stored audit found an API, an MCP
// server, or a sign-in surface. This holds the reader to the audit's own
// gates for those three surfaces, read the way the score reads them.

import { describe, expect, test } from 'bun:test';
import { resolveAntecedent } from '../src/worker/audit-web/antecedents';
import { presentsAppSurface } from '../src/worker/audit-web/app-surface';
import type { WebAuditRegistry } from '../src/worker/audit-web/registry';
import { webRegistryJson } from './helpers/audit-api-env';
import { ctx } from './web-audit-antecedents-helpers';

const registry = JSON.parse(await webRegistryJson()) as WebAuditRegistry;
const scorecardOf = (results: unknown[]) => ({ results });
const unmet = (id: string) => ({ id, status: 'n_a', na_reason: 'antecedent-unmet' });

const APP_SURFACE_GATES = ['api-surface', 'mcp-present', 'auth-present'];

describe('presentsAppSurface', () => {
  test('a row that applied on any check gated on an API, MCP, or auth surface counts, and no other check does', () => {
    const misread: string[] = [];
    for (const check of registry.checks) {
      const expected = APP_SURFACE_GATES.includes(check.antecedent);
      if (presentsAppSurface(scorecardOf([{ id: check.id, status: 'pass' }]), registry) !== expected) {
        misread.push(`${check.id} (${check.antecedent})`);
      }
    }
    expect(misread).toEqual([]);
    // Each of the three gates has checks behind it, so the sweep above tested all three.
    for (const gate of APP_SURFACE_GATES) {
      expect(registry.checks.some((check) => check.antecedent === gate)).toBe(true);
    }
  });

  test('a check that applied and found its document missing still counts: the audit found the surface', () => {
    expect(presentsAppSurface(scorecardOf([{ id: 'openapi', status: 'absent' }]), registry)).toBe(true);
    expect(
      presentsAppSurface(scorecardOf([{ id: 'auth-md', status: 'n_a', na_reason: 'optional-absent' }]), registry),
    ).toBe(true);
  });

  test('a site whose API, MCP, and auth rows are all not applicable presents none', () => {
    const rows = registry.checks
      .filter((check) => APP_SURFACE_GATES.includes(check.antecedent))
      .map((check) => unmet(check.id));
    expect(presentsAppSurface(scorecardOf([...rows, { id: 'llms-txt', status: 'pass' }]), registry)).toBe(false);
  });

  test('a site whose only applied MCP-category row is webmcp presents none', () => {
    expect(presentsAppSurface(scorecardOf([{ id: 'webmcp', status: 'pass' }, unmet('mcp-initialize')]), registry)).toBe(
      false,
    );
  });

  test('an MCP endpoint that requires sign-in counts through its auth rows', () => {
    const rows = [
      { id: 'mcp-initialize', status: 'n_a', na_reason: 'auth-required' },
      { id: 'oauth-discovery', status: 'pass' },
    ];
    expect(presentsAppSurface(scorecardOf(rows), registry)).toBe(true);
    expect(presentsAppSurface(scorecardOf(rows.slice(0, 1)), registry)).toBe(false);
  });

  test('a row whose id the live registry no longer carries does not count', () => {
    expect(registry.checks.some((check) => check.id === 'openapi-retired')).toBe(false);
    expect(presentsAppSurface(scorecardOf([{ id: 'openapi-retired', status: 'pass' }]), registry)).toBe(false);
  });

  test('no registry, or a scorecard with no rows, presents none', () => {
    expect(presentsAppSurface(scorecardOf([{ id: 'openapi', status: 'pass' }]), null)).toBe(false);
    expect(presentsAppSurface({}, registry)).toBe(false);
    expect(presentsAppSurface(null, registry)).toBe(false);
    expect(presentsAppSurface({ results: 'openapi' }, registry)).toBe(false);
  });
});

// The engine writes an `error` resolution as an `error` row, which reads as
// applied, so a gate that resolved to `error` when the root fetch failed
// would turn a failed audit into an app surface.
describe('the three app-surface gates never resolve to error', () => {
  const contexts = {
    'no root response': ctx({ root: null }),
    'a root that never answered': ctx({ root: { status: null, headers: {}, body: '', error: 'timeout' } }),
    'no root response, with an MCP endpoint': ctx({ root: null, mcpEndpoint: 'https://example.com/mcp' }),
  };
  for (const [label, context] of Object.entries(contexts)) {
    test(label, () => {
      for (const gate of ['api-surface', 'mcp-present', 'auth-present'] as const) {
        expect({ gate, resolution: resolveAntecedent(gate, context) }).not.toEqual({ gate, resolution: 'error' });
      }
    });
  }
});
