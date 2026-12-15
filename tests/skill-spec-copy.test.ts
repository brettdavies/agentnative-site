// skill/agent-native-cli/spec/ is a committed copy of src/data/spec/. A hand
// edit to only one side breaks the byte equality the bundle's published digest
// depends on.

import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

const SITE_SPEC = join(REPO_ROOT, 'src/data/spec');
const BUNDLE_SPEC = join(REPO_ROOT, 'skill/agent-native-cli/spec');

function principleNames(dir: string): string[] {
  return readdirSync(join(dir, 'principles')).sort();
}

describe('vendored spec copies', () => {
  test('the two principles/ directories hold the same names', () => {
    expect(principleNames(BUNDLE_SPEC)).toEqual(principleNames(SITE_SPEC));
  });

  test('the site copy carries the reference documents the principles rely on', () => {
    expect(principleNames(SITE_SPEC)).toEqual(expect.arrayContaining(['flag-names.md', 'scoring.md']));
  });

  test('every principle file is byte-equal in the bundle copy', () => {
    const differing = principleNames(SITE_SPEC).filter(
      (name) =>
        !readFileSync(join(SITE_SPEC, 'principles', name)).equals(readFileSync(join(BUNDLE_SPEC, 'principles', name))),
    );
    expect(differing).toEqual([]);
  });

  test.each(['VERSION', 'CHANGELOG.md'])('%s is byte-equal in the bundle copy', (file) => {
    expect(readFileSync(join(BUNDLE_SPEC, file)).equals(readFileSync(join(SITE_SPEC, file)))).toBe(true);
  });

  test('the bundle carries the reading guide with every relative link made absolute', () => {
    const reading = readFileSync(join(BUNDLE_SPEC, 'reading-the-spec.md'), 'utf8');
    expect(reading.startsWith('## Reading the spec\n')).toBe(true);
    expect(reading).not.toMatch(/\]\((?!https?:|#)/);
  });

  test('the reading guide links no spec-repo URL', () => {
    const reading = readFileSync(join(BUNDLE_SPEC, 'reading-the-spec.md'), 'utf8');
    expect(reading).not.toMatch(/github\.com\/brettdavies\/agentnative\//);
  });
});
