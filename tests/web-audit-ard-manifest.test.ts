// The ard check holds a manifest to the requirements of the vendored ARD
// entry schema, which the registry build reads into the built registry.
// These pin the two together: the built lists are the schema's own, the
// handler refuses what a full JSON Schema validator refuses, each grading
// branch lands where the check's rule puts it, the evidence stays bounded,
// and the build stops when it cannot read the schema or the check
// hand-authors what the schema supplies.

import { afterAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import * as yaml from 'js-yaml';
import { emitWebAuditRegistry, normalizeWebAuditRegistry } from '../src/build/13-web-audit-registry.mjs';
import { ardRequirements, readArdSchema, VENDORED_ARD_SCHEMA_PATH } from '../src/build/web-audit-ard-schema.mjs';
import type { ProbeResponse } from '../src/worker/audit-web/assert';
import {
  type ArdManifestWith,
  ardManifestEvidence,
  ardManifestProblems,
  runArdManifest,
} from '../src/worker/audit-web/handlers/ard-manifest';
import type { HandlerContext, ProbeOutcome } from '../src/worker/audit-web/handlers/types';
import type { WebCheck } from '../src/worker/audit-web/registry';

const REGISTRY_PATH = join(new URL('..', import.meta.url).pathname, 'src', 'data', 'web-audit', 'registry.yaml');

type Def = { required?: string[]; oneOf?: Array<{ required?: string[] }>; properties?: Record<string, unknown> };
type Schema = { $defs: Record<string, Def> };
const SCHEMA = readArdSchema() as Schema;

const WITH: ArdManifestWith = {
  retained: 'ard',
  ...(ardRequirements(SCHEMA) as Omit<ArdManifestWith, 'retained' | 'representative_queries'>),
  representative_queries: { min: 2, max: 5 },
};

const CHECK = { id: 'ard', handler: 'ard-manifest', with: WITH } as unknown as WebCheck;

const ENTRY = {
  identifier: 'urn:air:example.com:mcp:svc',
  displayName: 'Example',
  type: 'application/mcp-server-card+json',
  url: 'https://example.com/mcp/server-card',
};
const QUERIES = ['find example tools', 'score a CLI'];
const VALID = { entries: [{ ...ENTRY, representativeQueries: QUERIES }] };

const tmpDirs: string[] = [];
afterAll(async () => {
  for (const dir of tmpDirs) await rm(dir, { recursive: true, force: true });
});

async function tmp(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

/** The ard check the build writes, read back from its output file. */
async function builtArdCheck(ardSchemaPath: string) {
  const distDir = await tmp('web-audit-registry-');
  await mkdir(join(distDir, '_internal'));
  await emitWebAuditRegistry({ registryPath: REGISTRY_PATH, distDir, ardSchemaPath });
  const built = JSON.parse(await readFile(join(distDir, '_internal', 'web-audit-registry.json'), 'utf8')) as {
    checks: Array<{ id: string; with: ArdManifestWith }>;
  };
  const check = built.checks.find((c) => c.id === 'ard');
  if (check === undefined) throw new Error('no ard check in the built registry');
  return check;
}

function fullValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(SCHEMA, 'ard');
  const validate = ajv.getSchema('ard#/$defs/ArdManifest');
  if (validate === undefined) throw new Error('the vendored schema defines no ArdManifest');
  return validate;
}

function response(overrides: Partial<ProbeResponse>): ProbeResponse {
  return {
    status: 200,
    headers: { 'content-type': 'application/ai-catalog+json' },
    body: '',
    error: null,
    ...overrides,
  };
}

function retained(resp: ProbeResponse, legacy = false): HandlerContext {
  const path = legacy ? '/.well-known/ai-catalog.json' : '/.well-known/ard.json';
  const doc = { url: `https://example.com${path}`, response: resp, ...(legacy ? { legacy: true as const } : {}) };
  return { retainedDocuments: new Map([['ard', doc]]) } as unknown as HandlerContext;
}

const served = (manifest: unknown, legacy = false) => retained(response({ body: JSON.stringify(manifest) }), legacy);

describe('the built registry carries the vendored ARD schema requirements', () => {
  test('the manifest and entry required fields, the locators, and the identifier pattern are the schema own', async () => {
    const check = await builtArdCheck(VENDORED_ARD_SCHEMA_PATH);
    const { ArdManifest, ArdEntry, EntryFields } = SCHEMA.$defs;
    expect(check.with.manifest_required.map((rule) => rule.field)).toEqual(ArdManifest.required ?? []);
    expect(check.with.entry_required.map((rule) => rule.field)).toEqual(ArdEntry.required ?? []);
    expect(check.with.locators.map((rule) => rule.field)).toEqual(
      (ArdEntry.oneOf ?? []).flatMap((b) => b.required ?? []),
    );
    const identifier = EntryFields.properties?.identifier as { pattern: string };
    expect(check.with.identifier_pattern).toBe(identifier.pattern);
    expect(check.with.representative_queries).toEqual({ min: 2, max: 5 });
  });

  test('the handler refuses each required-field omission and each malformed entry the full schema refuses', () => {
    const validate = fullValidator();
    expect(validate(VALID)).toBe(true);
    expect(ardManifestProblems(VALID, WITH)).toEqual([]);
    const without = (field: string) => {
      const entry: Record<string, unknown> = { ...ENTRY };
      delete entry[field];
      return { entries: [entry] };
    };
    const cases: Array<{ manifest: unknown; problem: string }> = [
      { manifest: {}, problem: 'missing required field entries' },
      { manifest: { entries: {} }, problem: 'entries is not array' },
      ...WITH.entry_required.map(({ field }) => ({
        manifest: without(field),
        problem: `entries[0] missing required field ${field}`,
      })),
      ...WITH.entry_required.map(({ field }) => ({
        manifest: { entries: [{ ...ENTRY, [field]: 42 }] },
        problem: `entries[0] ${field} is not string`,
      })),
      { manifest: { entries: [42] }, problem: 'entries[0] is not an object' },
      {
        manifest: { entries: [{ ...ENTRY, identifier: 'svc' }] },
        problem: 'entries[0] identifier is not an ARD URN (urn:air:<publisher>:<name>)',
      },
      {
        manifest: without('url'),
        problem: 'entries[0] carries neither url nor data; exactly one is required',
      },
      {
        manifest: { entries: [{ ...ENTRY, data: {} }] },
        problem: 'entries[0] carries both url and data; exactly one is required',
      },
      {
        manifest: { entries: [{ ...ENTRY, url: '/mcp/server-card' }] },
        problem: 'entries[0] url is not an absolute URI',
      },
      { manifest: { entries: [{ ...ENTRY, url: 42 }] }, problem: 'entries[0] url is not string' },
    ];
    for (const { manifest, problem } of cases) {
      const problems = ardManifestProblems(manifest as Record<string, never>, WITH).join('; ');
      expect({ problem, schemaAccepts: validate(manifest), problems }).toEqual({
        problem,
        schemaAccepts: false,
        problems: expect.stringContaining(problem),
      });
    }
  });
});

describe('the ard row for each kind of manifest of record', () => {
  const note = (i: number, text: string) => `entries[${i}] ${text}`;
  const cases: Array<{
    name: string;
    ctx: HandlerContext;
    status: ProbeOutcome['status'];
    advisory?: ProbeOutcome['advisory'];
    why: string[];
  }> = [
    { name: 'a valid manifest at ard.json', ctx: served(VALID), status: 'pass', why: [] },
    {
      name: 'a valid manifest at the legacy location',
      ctx: served(VALID, true),
      status: 'pass',
      advisory: 'superseded',
      why: [],
    },
    {
      name: 'a legacy-location manifest short of queries keeps superseded and names the shortfall',
      ctx: served({ entries: [ENTRY] }, true),
      status: 'pass',
      advisory: 'superseded',
      why: [note(0, 'carries no representativeQueries; 2 to 5 are recommended')],
    },
    {
      name: 'queries that are not strings',
      ctx: served({ entries: [{ ...ENTRY, representativeQueries: [1, 2] }] }),
      status: 'pass',
      advisory: 'representative-queries',
      why: [note(0, 'representativeQueries is not an array of strings')],
    },
    {
      name: 'more queries than recommended',
      ctx: served({ entries: [{ ...ENTRY, representativeQueries: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }] }),
      status: 'pass',
      advisory: 'representative-queries',
      why: [note(0, 'carries 7 representativeQueries; 2 to 5 are recommended')],
    },
    {
      name: 'a body that is not a JSON object',
      ctx: retained(response({ body: '<html>not found</html>' })),
      status: 'broken',
      why: ['the manifest is not a JSON object'],
    },
    {
      name: 'a body cut at the read cap',
      ctx: retained(response({ body: '{"entries":[', truncated: true })),
      status: 'broken',
      why: ['the manifest was cut at the 256 KiB read cap'],
    },
    { name: 'a 404', ctx: retained(response({ status: 404 })), status: 'absent', why: [] },
  ];

  for (const { name, ctx, status, advisory, why } of cases) {
    test(name, async () => {
      const outcome = await runArdManifest(CHECK, ctx);
      expect({ status: outcome.status, advisory: outcome.advisory, why: outcome.evidence[0]?.why }).toEqual({
        status,
        advisory,
        why,
      });
    });
  }

  test('a 5xx is not read as absence', async () => {
    const outcome = await runArdManifest(CHECK, retained(response({ status: 503 })));
    expect(outcome.status).not.toBe('absent');
    expect(outcome.status).not.toBe('pass');
  });

  test('no manifest of record reads absent', async () => {
    const outcome = await runArdManifest(CHECK, { retainedDocuments: new Map() } as unknown as HandlerContext);
    expect(outcome.status).toBe('absent');
  });
});

describe('a broken manifest at ard.json beside the legacy location', () => {
  const LEGACY_URL = 'https://example.com/.well-known/ai-catalog.json';
  const NOTE = `a valid manifest is published at the legacy location ${LEGACY_URL}`;
  const beside = (current: ProbeResponse, legacy: unknown): HandlerContext => {
    const doc = {
      url: 'https://example.com/.well-known/ard.json',
      response: current,
      alternate: { url: LEGACY_URL, response: response({ body: JSON.stringify(legacy) }) },
    };
    return { retainedDocuments: new Map([['ard', doc]]) } as unknown as HandlerContext;
  };

  test.each([
    [
      'a body that does not parse, with a valid legacy manifest',
      beside(response({ body: '{' }), VALID),
      ['the manifest is not a JSON object', NOTE],
    ],
    [
      'a manifest short of the schema, with a valid legacy manifest',
      beside(response({ body: '{}' }), VALID),
      ['missing required field entries', NOTE],
    ],
    [
      'a manifest short of the schema, with a legacy manifest short of it too',
      beside(response({ body: '{}' }), {}),
      ['missing required field entries'],
    ],
  ])('%s reads broken', async (_label, ctx, why) => {
    const outcome = await runArdManifest(CHECK, ctx);
    expect({ status: outcome.status, why: outcome.evidence[0]?.why }).toEqual({ status: 'broken', why });
  });

  test('the row evidence names the legacy manifest', async () => {
    const outcome = await runArdManifest(CHECK, beside(response({ body: '{' }), VALID));
    expect(ardManifestEvidence(outcome)).toBe(
      `https://example.com/.well-known/ard.json -> 200 (the manifest is not a JSON object; ${NOTE})`,
    );
  });
});

describe('ard evidence on a manifest with many entries', () => {
  test('a broken manifest names its first five problems and counts the rest', async () => {
    const outcome = await runArdManifest(CHECK, served({ entries: Array.from({ length: 40 }, () => 1) }));
    expect(outcome.status).toBe('broken');
    const named = [0, 1, 2, 3, 4].map((i) => `entries[${i}] is not an object`);
    expect(outcome.evidence[0]?.why).toEqual([[...named, 'and 35 more'].join('; ')]);
  });

  test('a passing manifest names its first five query notes and counts the rest', async () => {
    const outcome = await runArdManifest(CHECK, served({ entries: Array.from({ length: 8 }, () => ENTRY) }));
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

describe('the registry build stops without a readable ARD schema', () => {
  const withDefs = (defs: Record<string, Def>) => ({ ...SCHEMA, $defs: { ...SCHEMA.$defs, ...defs } });

  test('a missing vendored file fails the build, naming the sync script', async () => {
    const dir = await tmp('web-audit-ard-missing-');
    await expect(builtArdCheck(join(dir, 'ard-entry.schema.json'))).rejects.toThrow(
      /ARD schema not readable.*sync-ard-schema\.sh/,
    );
  });

  test('an entry definition with no required array fails the build', async () => {
    const dir = await tmp('web-audit-ard-no-required-');
    const { required: _required, ...entry } = SCHEMA.$defs.ArdEntry;
    const path = join(dir, 'ard-entry.schema.json');
    await writeFile(path, JSON.stringify(withDefs({ ArdEntry: entry })));
    await expect(builtArdCheck(path)).rejects.toThrow(/no required array at/);
  });

  test('a required field with a format the handler does not check fails the build', () => {
    const fields = SCHEMA.$defs.EntryFields;
    const displayName = { type: 'string', format: 'email' };
    const edited = withDefs({ EntryFields: { ...fields, properties: { ...fields.properties, displayName } } });
    expect(() => ardRequirements(edited)).toThrow(/declares format "email"/);
  });

  test('a locator branch that names other than one required field fails the build', () => {
    const entry = { ...SCHEMA.$defs.ArdEntry, oneOf: [{ required: ['url', 'data'] }, { required: ['data'] }] };
    expect(() => ardRequirements(withDefs({ ArdEntry: entry }))).toThrow(/oneOf is not one required field per branch/);
  });

  test('an identifier with no pattern fails the build', () => {
    const fields = SCHEMA.$defs.EntryFields;
    const identifier = { type: 'string' };
    const edited = withDefs({ EntryFields: { ...fields, properties: { ...fields.properties, identifier } } });
    expect(() => ardRequirements(edited)).toThrow(/identifier declares no pattern/);
  });
});

describe('the registry build guards the ard check', () => {
  const doc = () => yaml.load(readFileSync(REGISTRY_PATH, 'utf8')) as { checks: Array<Record<string, unknown>> };
  const withArd = (edit: (check: Record<string, unknown>) => Record<string, unknown>) => {
    const parsed = doc();
    return { ...parsed, checks: parsed.checks.map((c) => (c.id === 'ard' ? edit(c) : c)) };
  };
  const ardWith = () => (doc().checks.find((c) => c.id === 'ard')?.with ?? {}) as Record<string, unknown>;

  test('a hand-authored entry_required list is refused, since the build reads it from the schema', () => {
    const edited = withArd((c) => ({ ...c, with: { ...ardWith(), entry_required: [] } }));
    expect(() => normalizeWebAuditRegistry(edited)).toThrow(/hand-authors with\.entry_required/);
  });

  test('missing or inverted representative_queries bounds are refused', () => {
    const { representative_queries: _bounds, ...bare } = ardWith();
    expect(() => normalizeWebAuditRegistry(withArd((c) => ({ ...c, with: bare })))).toThrow(
      /needs with\.representative_queries/,
    );
    const inverted = { ...bare, representative_queries: { min: 5, max: 2 } };
    expect(() => normalizeWebAuditRegistry(withArd((c) => ({ ...c, with: inverted })))).toThrow(
      /needs with\.representative_queries/,
    );
  });

  test('the ard-manifest handler is refused outside the retained-document rule', () => {
    const { eval: _rule, ...bare } = doc().checks.find((c) => c.id === 'ard') ?? {};
    expect(() => normalizeWebAuditRegistry(withArd(() => bare))).toThrow(/needs eval retained-document/);
  });
});
