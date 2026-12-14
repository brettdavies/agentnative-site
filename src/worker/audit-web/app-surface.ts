// Whether a stored website audit found an app surface: an API, an MCP server,
// or a sign-in surface. A website scorecard's rating names its site as a
// WebApplication, which is true only of such a site; a documentation or
// content site is not one at any score.
//
// Read the way the score reads which surfaces a site presents: from the
// stored rows alone, a row counting when it applied and the live registry
// gates its check on one of the three surfaces. A missing registry, a row
// whose id the registry no longer carries, and a row marked not applicable
// for a reason any check can carry all count as no app surface.
//
// This holds only while the three gates never resolve to `error`, which the
// engine writes as an `error` row that reads as applied; the resolvers in
// antecedents/api.ts, mcp.ts, and auth.ts return `apply` or a not-applicable
// form, and tests/app-surface.test.ts holds them to it.

import type { AntecedentToken, WebAuditRegistry } from './registry';
import { rowApplied, type UniverseRow } from './score';

// The audit's own gates for an API surface, a discovered MCP endpoint, and an
// auth surface. `webmcp` sits in the MCP category but is gated on any HTML
// root, so a category total would read every content site as an app.
const APP_SURFACE_GATES: ReadonlySet<AntecedentToken> = new Set<AntecedentToken>([
  'api-surface',
  'mcp-present',
  'auth-present',
]);

function isRow(value: unknown): value is UniverseRow {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as { id?: unknown; status?: unknown };
  return typeof row.id === 'string' && typeof row.status === 'string';
}

/** True when a stored scorecard holds an applied row on a check the registry gates on an app surface. */
export function presentsAppSurface(scorecard: unknown, registry: Pick<WebAuditRegistry, 'checks'> | null): boolean {
  const results = (scorecard as { results?: unknown } | null)?.results;
  if (registry === null || !Array.isArray(results)) return false;
  const gateOf = new Map(registry.checks.map((check) => [check.id, check.antecedent]));
  return results.some((row) => {
    if (!isRow(row)) return false;
    const gate = gateOf.get(row.id);
    return gate !== undefined && APP_SURFACE_GATES.has(gate) && rowApplied(row);
  });
}
