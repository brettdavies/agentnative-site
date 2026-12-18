// Remediation catalog coverage: every check carries title/goal/fix plus
// optional resources, a live check also carries its fix-page keys, and the
// normalizer rejects any other key.

import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import {
  normalizeWebAuditRegistry,
  normalizeWebRemediation,
  projectWebRemediation,
} from '../src/build/13-web-audit-registry.mjs';
import { QUESTION_MAX } from '../src/shared/search-head';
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

/** A live check's entry with every fix-page key. */
const LIVE = {
  title: 't',
  question: 'How do I publish an llms.txt file?',
  description: 'Publish an llms.txt file that lists the pages an agent should read.',
  what: 'w',
  why: 'y',
  goal: 'g',
  fix: 'f',
  example: '```sh\ncurl https://example.com/llms.txt\n```',
};

/** Normalizes a catalog holding one live entry for `llms-txt`. */
function normalizeLive(entry: Record<string, unknown>) {
  return normalizeWebRemediation({ remediation: { 'llms-txt': entry } }, ['llms-txt']);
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

  test('the served projection holds exactly title, goal, fix and resources', async () => {
    const registry = normalizeWebAuditRegistry(
      yaml.load(await readFile(join(DATA, 'registry.yaml'), 'utf8')) as object,
    );
    const served = projectWebRemediation(
      await readFile(join(DATA, 'remediation.yaml'), 'utf8'),
      registry as Parameters<typeof projectWebRemediation>[1],
    );
    expect(Object.keys(served).length).toBeGreaterThanOrEqual(68);
    for (const entry of Object.values(served)) {
      expect(Object.keys(entry).sort()).toEqual(['fix', 'goal', 'resources', 'title']);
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
    const doc = { remediation: { 'llms-txt': LIVE, 'old-llms': entry } };
    expect(Object.keys(normalizeWebRemediation(doc, ['llms-txt'], ['old-llms']))).toEqual(['llms-txt', 'old-llms']);
    const unknown = { remediation: { ...doc.remediation, 'no-such-check': entry } };
    expect(() => normalizeWebRemediation(unknown, ['llms-txt'], ['old-llms'])).toThrow(
      'orphan remediation "no-such-check"',
    );
    expect(() => normalizeWebRemediation({ remediation: { 'llms-txt': LIVE } }, ['llms-txt'], ['old-llms'])).toThrow(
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

describe('the fix-page keys of a live check', () => {
  test('a complete entry normalizes', () => {
    expect(Object.keys(normalizeLive(LIVE))).toEqual(['llms-txt']);
  });

  test('a missing key aborts naming the file, the id, the key and the edit', () => {
    const { why: _why, ...entry } = LIVE;
    expect(() => normalizeLive(entry)).toThrow(
      'remediation.yaml: llms-txt.why is missing; a live check needs it for its fix page, so add it',
    );
  });

  test('a misspelled key aborts instead of being dropped', () => {
    expect(() => normalizeLive({ ...LIVE, qestion: LIVE.question })).toThrow(
      'remediation.yaml: llms-txt.qestion is not a known key',
    );
  });

  test('a key that is not text is named as such, not as missing', () => {
    expect(() => normalizeLive({ ...LIVE, question: 42 })).toThrow('llms-txt.question is 42, which is not a string');
  });

  test('a question or description written over lines names the line break', () => {
    for (const key of ['question', 'description'] as const) {
      expect(() => normalizeLive({ ...LIVE, [key]: `${LIVE[key]}\n` })).toThrow(`llms-txt.${key} holds a line break`);
    }
  });

  test('an example with no fenced block aborts', () => {
    for (const example of ['curl https://example.com/llms.txt', '```sh\ncurl https://example.com/llms.txt']) {
      expect(() => normalizeLive({ ...LIVE, example })).toThrow('llms-txt.example holds no fenced code block');
    }
  });

  test('a question too long to be a title with the brand aborts', () => {
    const longest = `${'q'.repeat(QUESTION_MAX - 1)}?`;
    expect(() => normalizeLive({ ...LIVE, question: longest })).not.toThrow();
    expect(() => normalizeLive({ ...LIVE, question: `q${longest}` })).toThrow(
      `llms-txt.question is ${QUESTION_MAX + 1} characters`,
    );
  });

  test('a question that is not a question aborts', () => {
    expect(() => normalizeLive({ ...LIVE, question: 'Publish llms.txt' })).toThrow('does not end in "?"');
  });

  test('a description outside the head limits, or not a sentence, aborts', () => {
    const sentence = (length: number) => `${'d'.repeat(length - 1)}.`;
    expect(() => normalizeLive({ ...LIVE, description: sentence(160) })).not.toThrow();
    expect(() => normalizeLive({ ...LIVE, description: sentence(161) })).toThrow(
      'llms-txt.description is 161 characters, outside 25 to 160; shorten it',
    );
    expect(() => normalizeLive({ ...LIVE, description: sentence(24) })).toThrow('lengthen it');
    expect(() => normalizeLive({ ...LIVE, description: 'd'.repeat(40) })).toThrow('does not end a sentence');
  });
});
