// The skill's testing reference states three current version numbers. Each row is
// read by its "Identifies" cell and held to the source that number comes from, so
// a release that moves a source fails here until the table follows. Notes on the
// minimum version that carries a feature sit outside the table.

import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANC_VERSION } from '../src/worker/spec-version.gen';
import { REPO_ROOT } from './helpers/workflows';

const BUNDLE = join(REPO_ROOT, 'skill/agent-native-cli');
const SCORECARDS = join(REPO_ROOT, 'scorecards');

function statedVersions(): Map<string, string> {
  const lines = readFileSync(join(BUNDLE, 'references/testing.md'), 'utf8').split('\n');
  const header = lines.findIndex((line) => /^\|\s*Number\s*\|\s*Identifies\s*\|/.test(line));
  const stated = new Map<string, string>();
  if (header === -1) return stated;
  // The line after the header is the delimiter row.
  for (const line of lines.slice(header + 2)) {
    if (!line.startsWith('|')) break;
    const [, number, identifies] = line.split('|').map((cell) => cell.trim());
    stated.set(identifies, number.replaceAll('`', ''));
  }
  return stated;
}

function scorecardSchemaVersions(): string[] {
  const versions = new Set<string>();
  for (const name of readdirSync(SCORECARDS).filter((file) => file.endsWith('.json'))) {
    const scorecard: unknown = JSON.parse(readFileSync(join(SCORECARDS, name), 'utf8'));
    const version =
      typeof scorecard === 'object' && scorecard !== null && 'schema_version' in scorecard
        ? scorecard.schema_version
        : undefined;
    versions.add(String(version));
  }
  return [...versions].sort();
}

describe('skill version table', () => {
  const stated = statedVersions();
  const schemaVersions = scorecardSchemaVersions();

  test('the committed scorecards agree on one schema_version', () => {
    expect(schemaVersions, `scorecards/ carry ${schemaVersions.join(', ')}`).toHaveLength(1);
  });

  test.each([
    ['The spec, principle text', readFileSync(join(BUNDLE, 'spec/VERSION'), 'utf8').trim()],
    ['The `anc` release', ANC_VERSION],
    ['The scorecard schema', schemaVersions.join(', ')],
  ])('the "%s" row states its source\'s version', (row, source) => {
    expect(`${row}: ${stated.get(row)}`).toBe(`${row}: ${source}`);
  });
});
