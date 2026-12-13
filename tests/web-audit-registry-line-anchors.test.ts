// Registry body patterns compile under `im` and run over a body the audited
// site chooses, with no size cap. Under `m`, `^` matches at every line start
// and `\s` crosses newlines, so `^\s*` rescans the rest of a run of blank lines
// from each line in it: quadratic in the run's length. `^[ \t]*` stops at the
// first newline.

import { expect, test } from 'bun:test';
import { loadRegistry, regexParityFixture } from '../scripts/web-audit/conformance-corpus';

const LINE_ANCHOR_THEN_WHITESPACE_RUN = /(?<![\\[])\^\\s[*+{]/;

test('no multiline registry pattern starts a line anchor with a run of \\s', () => {
  const offenders = regexParityFixture(loadRegistry())
    .patterns.filter((p) => p.flags.includes('m') && LINE_ANCHOR_THEN_WHITESPACE_RUN.test(p.pattern))
    .map((p) => `${p.check_id} ${p.field}: ${p.pattern}`);
  expect(offenders).toEqual([]);
});
