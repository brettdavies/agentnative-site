// The conformance corpus is the golden contract between this engine and the
// CLI's Rust port: every scenario's committed scorecard must be what the
// engine produces today, every registry check must be the subject of a
// scenario, and generation must be deterministic. A registry or engine
// change without a regeneration fails here rather than in the other repo.

import { describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateCorpus, loadRegistry, type RegexParityFixture } from '../scripts/web-audit/conformance-corpus';
import { SCENARIOS } from '../scripts/web-audit/conformance-scenarios';
import {
  CORPUS_DIR,
  REGENERATE_COMMAND,
  SCENARIOS_DIR,
  WEB_AUDIT_REGISTRY_PATH,
} from '../src/build/web-audit-contract-paths.mjs';
import { type ArdManifestWith, ardManifestProblems } from '../src/worker/audit-web/handlers/ard-manifest';
import { scoreWebAudit, universeMaxOf } from '../src/worker/audit-web/score';
import type { WebScorecard } from '../src/worker/audit-web/scorecard';

function committedFiles(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string, rel: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path, relPath);
      else out.set(relPath, readFileSync(path, 'utf8'));
    }
  };
  walk(CORPUS_DIR, '');
  return out;
}

const ARD_IDENTIFIERS_ACCEPTED = [
  'urn:air:example.com:weather',
  'urn:air:anc.dev:mcp:anc',
  'urn:air:example.com:caf%C3%A9',
  "urn:air:example.com:a/b._~!$&'()*+,;=@-z",
];

const ARD_IDENTIFIERS_REJECTED = [
  'urn:air:example.com:café',
  'urn:air:bücher.example:weather',
  'urn:air:example.com:😀',
  'urn:air::weather',
  'urn:air:example.com:',
  'urn:air:example.com::mcp',
  'urn:air:example.com:weather:',
  'urn:air:example.com:weather:mcp:extra',
  'urn:ai:example.com:weather',
  'URN:AIR:example.com:weather',
  'urn:air:my_host.example:weather',
  'urn:air:example.com:a%2',
  'urn:air:example.com:a%zz',
  'urn:air:example.com:weather\n',
  '\nurn:air:example.com:weather',
];

describe('web-audit conformance corpus', () => {
  const registry = loadRegistry();
  const ids = registry.checks.map((c) => c.id);

  test('every registry check is the subject of at least one scenario', () => {
    const covered = new Set<string>();
    for (const scenario of Object.values(SCENARIOS)) for (const id of scenario.covers) covered.add(id);
    const missing = ids.filter((id) => !covered.has(id));
    expect(missing).toEqual([]);
  });

  test('every covers entry names a registry check', () => {
    const known = new Set(ids);
    for (const [name, scenario] of Object.entries(SCENARIOS)) {
      const unknown = scenario.covers.filter((id) => !known.has(id));
      expect({ name, unknown }).toEqual({ name, unknown: [] });
    }
  });

  // The port reproduces live checks; a retired id names nothing it scores.
  test('no scenario names a retired check id, and the server card check is a subject', () => {
    const retired = Object.keys(registry.retired ?? {});
    expect(retired).toContain('well-known-mcp-card');
    const naming = Object.entries(SCENARIOS)
      .filter(([, scenario]) => scenario.covers.some((id) => retired.includes(id)))
      .map(([name]) => name);
    expect(naming).toEqual([]);
    expect(Object.values(SCENARIOS).some((scenario) => scenario.covers.includes('mcp-server-card'))).toBe(true);
  });

  test('the committed corpus is byte-identical to a fresh generation', async () => {
    expect(existsSync(SCENARIOS_DIR)).toBe(true);
    const generated = await generateCorpus(registry);
    const committed = committedFiles();
    const generatedNames = [...generated.keys()].sort();
    expect([...committed.keys()].sort()).toEqual(generatedNames);
    for (const name of generatedNames) {
      if (committed.get(name) !== generated.get(name)) {
        throw new Error(`${name} is stale; run ${REGENERATE_COMMAND} and commit the result`);
      }
    }
  }, 30_000);

  // Saving an audit stamps the registry fingerprint; the engine never does,
  // so the Rust port reproduces the goldens without hashing a registry.
  test('no golden carries a registry fingerprint', () => {
    const stamped = [...committedFiles()]
      .filter(([, text]) => text.includes('registry_fingerprint'))
      .map(([name]) => name);
    expect(stamped).toEqual([]);
  });

  // The index exists so a regeneration that moves a score reads as a short
  // diff of one file; it is only worth reading if it agrees with the goldens.
  test('scores.json indexes each golden: its scores and every row id, status, and na_reason', () => {
    const committed = committedFiles();
    const index = JSON.parse(committed.get('scores.json') ?? 'null') as Record<string, unknown>;
    expect(Object.keys(index)).toEqual(Object.keys(SCENARIOS).sort());
    for (const name of Object.keys(index)) {
      const golden = JSON.parse(committed.get(`scenarios/${name}/scorecard.json`) ?? 'null') as {
        unreachable?: string;
        score_pct: number;
        score: { relative: number; global: number };
        results: Array<{ id: string; status: string; na_reason?: string }>;
      };
      const expected =
        golden.unreachable !== undefined
          ? { unreachable: true }
          : {
              score_pct: golden.score_pct,
              score: { relative: golden.score.relative, global: golden.score.global },
              results: golden.results.map((row) => ({
                id: row.id,
                status: row.status,
                ...(row.na_reason !== undefined ? { na_reason: row.na_reason } : {}),
              })),
            };
      expect({ name, entry: index[name] }).toEqual({ name, entry: expected });
    }
  });

  // Which alternatives a site presents is read from its rows, so a stored
  // scorecard, a re-render, and the CLI's port all reach the global the
  // engine published without rerunning the audit.
  test("every golden's scores recompute from its stored rows and the registry", () => {
    for (const name of Object.keys(SCENARIOS).sort()) {
      const golden = JSON.parse(readFileSync(join(SCENARIOS_DIR, name, 'scorecard.json'), 'utf8')) as
        | WebScorecard
        | { unreachable: string };
      if ('unreachable' in golden) continue;
      const score = scoreWebAudit(golden.results, universeMaxOf(registry, golden.results));
      expect({ name, relative: score.relative, global: score.global }).toEqual({ name, ...golden.score });
    }
  });

  // The fold is part of the port's contract: which name the scorecard carries, where the checks ran, and which hosts
  // the record answers for.
  test('each pair golden records the site name, the origin audited, and the folded hosts', () => {
    const APEX = ['example.com', 'www.example.com'];
    const OVERLONG_LABEL_HOST = `${'a'.repeat(64)}.example.com`;
    const OVERLONG_NAME_HOST = `${['a', 'b', 'c', 'd'].map((c) => c.repeat(63)).join('.')}.example.com`;
    const expected: Record<string, { name: string; target_url: string; site_hosts: string[] | null } | 'unreachable'> =
      {
        'pair-apex-folds-to-www': { name: 'example.com', target_url: 'https://www.example.com/', site_hosts: APEX },
        'pair-www-folds-to-apex': { name: 'example.com', target_url: 'https://example.com/', site_hosts: APEX },
        'pair-sibling-redirects-to-audited-host': {
          name: 'example.com',
          target_url: 'https://example.com/',
          site_hosts: APEX,
        },
        'pair-fold-post-redirect-across-pair': {
          name: 'example.com',
          target_url: 'https://www.example.com/',
          site_hosts: APEX,
        },
        'pair-third-host-redirect': { name: 'example.com', target_url: 'https://example.com/', site_hosts: null },
        'pair-both-roots-answer': { name: 'example.com', target_url: 'https://example.com/', site_hosts: null },
        'pair-www-audited-while-apex-unreachable': {
          name: 'www.example.com',
          target_url: 'https://www.example.com/',
          site_hosts: null,
        },
        'pair-apex-unreachable-www-answers': 'unreachable',
        'pair-ipv4-literal-no-pair': { name: '1.2.3.4', target_url: 'https://1.2.3.4/', site_hosts: null },
        'pair-ipv6-literal-no-pair': { name: '[2600::1]', target_url: 'https://[2600::1]/', site_hosts: null },
        'pair-port-kept-on-both-hosts': {
          name: 'example.com:8443',
          target_url: 'https://example.com:8443/',
          site_hosts: ['example.com:8443', 'www.example.com:8443'],
        },
        'pair-overlong-label-no-pair': {
          name: OVERLONG_LABEL_HOST,
          target_url: `https://${OVERLONG_LABEL_HOST}/`,
          site_hosts: null,
        },
        'pair-overlong-name-no-pair': {
          name: OVERLONG_NAME_HOST,
          target_url: `https://${OVERLONG_NAME_HOST}/`,
          site_hosts: null,
        },
        'pair-underscore-label-no-pair': {
          name: 'a_b.example.com',
          target_url: 'https://a_b.example.com/',
          site_hosts: null,
        },
        'pair-single-label-no-pair': { name: 'example', target_url: 'https://example/', site_hosts: null },
        'pair-www-single-label-pairs-as-is': {
          name: 'www.example',
          target_url: 'https://www.example/',
          site_hosts: null,
        },
      };
    expect(
      Object.keys(SCENARIOS)
        .filter((name) => name.startsWith('pair-'))
        .sort(),
    ).toEqual(Object.keys(expected).sort());
    for (const [name, want] of Object.entries(expected)) {
      const golden = JSON.parse(readFileSync(join(SCENARIOS_DIR, name, 'scorecard.json'), 'utf8')) as
        | WebScorecard
        | { unreachable: string };
      if (want === 'unreachable') {
        expect({ name, reason: 'unreachable' in golden ? golden.unreachable : null }).toEqual({
          name,
          reason: expect.stringContaining('www.example.com answered.'),
        });
        continue;
      }
      if ('unreachable' in golden) throw new Error(`${name} ended unreachable`);
      expect({
        name,
        tool: golden.tool.name,
        target_url: golden.target_url,
        site_hosts: golden.site_hosts ?? null,
      }).toEqual({ name, tool: want.name, target_url: want.target_url, site_hosts: want.site_hosts });
    }
  });

  test('two generations produce identical bytes (determinism)', async () => {
    const first = await generateCorpus(registry);
    const second = await generateCorpus(registry);
    expect([...second.keys()].sort()).toEqual([...first.keys()].sort());
    for (const [name, content] of first) {
      if (second.get(name) !== content) throw new Error(`${name} differs between two generations`);
    }
  }, 30_000);

  test('regex-parity.json holds the ARD identifier pattern under the u flag, with the verdicts the handler gives', () => {
    const { probes, patterns } = JSON.parse(committedFiles().get('regex-parity.json') ?? 'null') as RegexParityFixture;
    const ard = registry.checks.find((check) => check.id === 'ard')?.with as unknown as ArdManifestWith;
    const rows = patterns.filter((row) => row.field === 'identifier_pattern');
    expect(rows.map(({ check_id, pattern, flags }) => ({ check_id, pattern, flags }))).toEqual([
      { check_id: 'ard', pattern: ard.identifier_pattern, flags: 'u' },
    ]);
    const cases = [
      ...ARD_IDENTIFIERS_ACCEPTED.map((identifier) => ({ identifier, accepted: true })),
      ...ARD_IDENTIFIERS_REJECTED.map((identifier) => ({ identifier, accepted: false })),
    ];
    for (const { identifier, accepted } of cases) {
      const table = rows[0].results[probes.indexOf(identifier)];
      const handler = !ardManifestProblems({ entries: [{ identifier }] }, ard).some((problem) =>
        problem.includes('is not an ARD URN'),
      );
      expect({ identifier, table, handler }).toEqual({ identifier, table: accepted, handler: accepted });
    }
  });

  test('the registry carries no lookaround or backreference (the CLI compiles every pattern)', () => {
    const source = readFileSync(WEB_AUDIT_REGISTRY_PATH, 'utf8');
    expect(source).not.toMatch(/\(\?[=!<]/);
    for (const check of registry.checks) {
      const expectBlock = (check.with as { expect?: Record<string, unknown> }).expect ?? {};
      const patterns = [
        expectBlock.content_type,
        (expectBlock.header_regex as { pattern?: string } | undefined)?.pattern,
        expectBlock.body_regex,
        expectBlock.body_not_regex,
        (check.with as { identifier_pattern?: string }).identifier_pattern,
      ].filter((p): p is string => typeof p === 'string');
      for (const pattern of patterns) {
        expect({ id: check.id, pattern }).not.toMatchObject({ pattern: expect.stringMatching(/\(\?[=!<]|\\[1-9]/) });
      }
    }
  });
});
