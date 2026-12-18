// anc.dev's own llms.txt, as built, held to the site audit's llms.txt checks.

import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { normalizeWebAuditRegistry } from '../src/build/13-web-audit-registry.mjs';
import { CANONICAL_SITE_URL } from '../src/shared/site-url';
import { type AuditEvent, runWebAudit } from '../src/worker/audit-web/engine';
import { ALWAYS_ADMIT_BUDGET } from '../src/worker/audit-web/follow-requests';
import type { WebAuditRegistry } from '../src/worker/audit-web/registry';
import { stubFetch } from './helpers/stub-fetch';

const REPO_ROOT = join(import.meta.dir, '..');
const DIST = join(REPO_ROOT, 'dist');
const REGISTRY_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'registry.yaml');
const LLMS_CHECKS = ['llms-txt', 'llms-txt-format', 'llms-txt-links', 'llms-txt-when-to-use'];
/** Routes the Worker answers itself, so no file in `dist/` stands for them. */
const WORKER_ROUTES = new Set(['/mcp/server-card', '/.well-known/mcp/server-card.json']);

async function llmsRegistry(): Promise<WebAuditRegistry> {
  const raw = await readFile(REGISTRY_PATH, 'utf8');
  const registry = normalizeWebAuditRegistry(yaml.load(raw) as object) as WebAuditRegistry;
  return { ...registry, checks: registry.checks.filter((check) => LLMS_CHECKS.includes(check.id)) };
}

describe("anc.dev's built llms.txt", () => {
  test('passes the four llms.txt checks, with its first eight links answering', async () => {
    const index = await readFile(join(DIST, 'llms.txt'), 'utf8');
    const probed: string[] = [];
    const fetchImpl = stubFetch((url) => {
      const { pathname } = new URL(url);
      if (pathname === '/llms.txt') return new Response(index, { status: 200 });
      probed.push(pathname);
      const served = WORKER_ROUTES.has(pathname) || (pathname !== '/' && existsSync(join(DIST, pathname)));
      return new Response(served ? 'ok' : 'missing', { status: served ? 200 : 404 });
    });
    const events: AuditEvent[] = [];
    for await (const event of runWebAudit({
      url: `${CANONICAL_SITE_URL}/`,
      registry: await llmsRegistry(),
      fetchOptions: { fetchImpl },
      domainBudget: ALWAYS_ADMIT_BUDGET,
    })) {
      events.push(event);
    }
    const rows = events.flatMap((event) => (event.type === 'result' ? [event.result] : []));
    expect(Object.fromEntries(rows.map((row) => [row.id, row.status]))).toEqual(
      Object.fromEntries(LLMS_CHECKS.map((id) => [id, 'pass'])),
    );
    expect(probed).toContain('/guides.md');
  });
});
