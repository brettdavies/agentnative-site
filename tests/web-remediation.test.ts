// Remediation catalog coverage tests (plan U13, reshaped per plan-003
// U12): every check carries title/goal/fix plus optional resources, and
// the normalizer rejects the retired body/evidence-template shape.

import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { normalizeWebAuditRegistry, normalizeWebRemediation } from '../src/build/13-web-audit-registry.mjs';
import { assertHttp, type ExpectBlock } from '../src/worker/audit-web/assert';

const REPO_ROOT = new URL('..', import.meta.url).pathname;
const DATA = join(REPO_ROOT, 'src', 'data', 'web-audit');

interface RemediationEntry {
  title: string;
  goal: string;
  fix: string;
  resources: Array<{ label: string; url: string }>;
}

async function load() {
  const registry = normalizeWebAuditRegistry(yaml.load(await readFile(join(DATA, 'registry.yaml'), 'utf8')) as object);
  const checks = registry.checks as Array<{ id: string }>;
  const checkIds = checks.map((c) => c.id);
  const remediation = normalizeWebRemediation(
    yaml.load(await readFile(join(DATA, 'remediation.yaml'), 'utf8')) as object,
    checkIds,
    Object.keys(registry.retired ?? {}),
  ) as Record<string, RemediationEntry>;
  return { checkIds, remediation };
}

describe('web remediation catalog coverage', () => {
  test('every registry check id has a remediation entry (no misses across all 68)', async () => {
    const { checkIds, remediation } = await load();
    expect(checkIds.length).toBe(68);
    for (const id of checkIds) {
      expect(remediation[id]).toBeDefined();
      expect(remediation[id].title.length).toBeGreaterThan(0);
      expect(remediation[id].goal.length).toBeGreaterThan(0);
      expect(remediation[id].fix.length).toBeGreaterThan(0);
      expect(Array.isArray(remediation[id].resources)).toBe(true);
    }
  });

  test('the content-signals fix shows a robots.txt line that passes the content-signals check', async () => {
    const { remediation } = await load();
    const registry = normalizeWebAuditRegistry(
      yaml.load(await readFile(join(DATA, 'registry.yaml'), 'utf8')) as object,
    );
    const checks = registry.checks as Array<{ id: string; with?: { expect?: ExpectBlock } }>;
    const expected = checks.find((c) => c.id === 'content-signals')?.with?.expect;
    const examples = [...remediation['content-signals'].fix.matchAll(/`(Content-Signal: [^`]+)`/g)].map((m) => m[1]);
    expect(examples.length).toBeGreaterThan(0);
    for (const body of examples) {
      const verdict = assertHttp(expected ?? {}, { status: 200, headers: {}, body, error: null });
      expect({ body, ok: verdict.ok }).toEqual({ body, ok: true });
    }
  });

  test('no entry carries an evidence slot (evidence is assembled at audit time)', async () => {
    const { remediation } = await load();
    for (const entry of Object.values(remediation)) {
      expect(entry.fix).not.toContain('{{evidence}}');
    }
  });

  test('every resource link is an absolute URL with a label', async () => {
    const { remediation } = await load();
    for (const entry of Object.values(remediation)) {
      for (const resource of entry.resources) {
        expect(resource.label.length).toBeGreaterThan(0);
        expect(resource.url).toMatch(/^https?:\/\//);
      }
    }
  });

  test('an unknown check id aborts normalization (orphan guard)', async () => {
    const doc = { remediation: { 'not-a-check': { title: 't', goal: 'g', fix: 'f' } } };
    expect(() => normalizeWebRemediation(doc, ['llms-txt'])).toThrow(/orphan|no remediation/);
  });

  // A retired id's fix page stays live for the stored rows that link it, so
  // its entry is kept, while an id the registry never knew is still an orphan.
  test('a retired check id keeps its entry, and an id neither live nor retired is an orphan', () => {
    const entry = { title: 't', goal: 'g', fix: 'f' };
    const doc = { remediation: { 'llms-txt': entry, 'old-llms': entry } };
    expect(Object.keys(normalizeWebRemediation(doc, ['llms-txt'], ['old-llms']))).toEqual(['llms-txt', 'old-llms']);
    const unknown = { remediation: { ...doc.remediation, 'no-such-check': entry } };
    expect(() => normalizeWebRemediation(unknown, ['llms-txt'], ['old-llms'])).toThrow(
      'orphan remediation "no-such-check"',
    );
    expect(() => normalizeWebRemediation({ remediation: { 'llms-txt': entry } }, ['llms-txt'], ['old-llms'])).toThrow(
      'retired check "old-llms" has no remediation entry',
    );
  });

  test('a missing remediation entry aborts normalization', async () => {
    const doc = { remediation: {} };
    expect(() => normalizeWebRemediation(doc, ['llms-txt'])).toThrow(/no remediation entry/);
  });

  test('the retired body/evidence_template shape aborts normalization', async () => {
    const doc = {
      remediation: { 'llms-txt': { title: 't', goal: 'g', fix: 'f', body: 'legacy' } },
    };
    expect(() => normalizeWebRemediation(doc, ['llms-txt'])).toThrow(/retired/);
  });

  test('an entry missing goal or fix aborts normalization', async () => {
    expect(() =>
      normalizeWebRemediation({ remediation: { 'llms-txt': { title: 't', fix: 'f' } } }, ['llms-txt']),
    ).toThrow(/goal/);
  });
});
