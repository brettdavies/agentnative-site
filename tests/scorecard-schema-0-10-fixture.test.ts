// A real `anc audit --command uv --output json` scorecard at schema 0.10,
// produced by anc built from agentnative-cli `dev` and run through the
// registry join, corpus invariants, page renderers, and JSON envelope that
// `bun run build` uses. uv was scored with AGENTNATIVE_HOME_CONFIG naming a
// file whose `[p5] not_destructive` declares `remove`, so its
// `p5-must-force-yes` row carries a `waivers` entry.

import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { curatedResultEnvelope } from '../src/build/08-scorecards-emit.mjs';
import {
  computeLeaderboard,
  extractTopIssues,
  loadRegistry,
  loadScoredTools,
  runScorecardInvariants,
} from '../src/build/scorecards.mjs';
import { buildScorecardBody, buildScorecardMarkdown } from '../src/build/scorecards-render.mjs';
import { escHtml } from '../src/build/util.mjs';

const REPO_ROOT = new URL('..', import.meta.url).pathname;
const FIXTURE_DIR = join(REPO_ROOT, 'tests', 'fixtures', 'cli-scorecards-0.10');
const FORCE_YES_ROW = 'p5-must-force-yes';

type ResultRow = {
  id: string;
  label: string;
  status: string;
  evidence: string | null;
  waivers?: Array<{ subcommand: string; file: string }>;
};

type LoadedFixture = {
  tool: { name: string; binary: string; description: string };
  scorecard: { schema_version: string; spec_version: string; results: ResultRow[]; badge: { score_pct: number } };
  version: string;
  metadata: { anc: { version: string } };
};

type RankedFixture = LoadedFixture & { rank: number; principleScore: { met: number; total: number } };

async function loadFixtures(): Promise<LoadedFixture[]> {
  const registry = await loadRegistry(join(REPO_ROOT, 'registry.yaml'));
  await runScorecardInvariants(FIXTURE_DIR, registry);
  const { tools, warnings } = await loadScoredTools(FIXTURE_DIR, registry);
  expect(warnings.scorecardOrphans).toEqual([]);
  return tools as LoadedFixture[];
}

function forceYesRow(entry: LoadedFixture): ResultRow {
  const row = entry.scorecard.results.find((r) => r.id === FORCE_YES_ROW);
  if (!row) throw new Error(`${entry.tool.name} has no ${FORCE_YES_ROW} row`);
  return row;
}

describe('schema 0.10 scorecard', () => {
  test('loads through the registry join and corpus invariants', async () => {
    const tools = await loadFixtures();
    expect(tools.map((t) => [t.tool.name, t.scorecard.schema_version])).toEqual([['uv', '0.10']]);
  });

  test('carries the 0.10 waivers row field beside its evidence', async () => {
    const [uv] = await loadFixtures();
    const row = forceYesRow(uv as LoadedFixture);
    expect(row.waivers).toEqual([{ subcommand: 'remove', file: '$AGENTNATIVE_HOME_CONFIG' }]);
    expect(row.evidence).toContain('remove via $AGENTNATIVE_HOME_CONFIG [p5].not_destructive');
  });

  test('renders a scorecard page, a markdown twin, and a JSON envelope', async () => {
    const tools = await loadFixtures();
    for (const entry of computeLeaderboard(tools) as RankedFixture[]) {
      const { tool, scorecard, principleScore, version, metadata } = entry;
      const row = forceYesRow(entry);
      const html = buildScorecardBody(tool, scorecard, extractTopIssues(scorecard), principleScore, version, metadata);
      expect(html).toContain(escHtml(row.label));
      const markdown = buildScorecardMarkdown(tool, scorecard, [], principleScore, version, metadata);
      expect(markdown).toContain(row.label);
      const envelope = curatedResultEnvelope(tool, scorecard, metadata.anc.version, version);
      expect(envelope.scorecard).toEqual(scorecard);
    }
  });
});
