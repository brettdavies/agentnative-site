// Registry body patterns compile under `im` and run over a body the audited
// site chooses, with no size cap. Under `m`, `^` matches at every line start,
// so a token after it that can match a newline (`\s`, or a class holding `\s`,
// `\n` or `\r`) rescans the rest of a run of blank lines from each line in it:
// quadratic in the run's length. `[ \t]` stops at the first newline.

import { expect, test } from 'bun:test';
import { loadRegistry, regexParityFixture } from '../scripts/web-audit/conformance-corpus';

const LINE_ANCHOR = String.raw`(?<=(?:^|[^\\[])(?:\\\\)*)\^`;
const OPEN_GROUPS = String.raw`(?:\((?:\?:)?)*`;
const NEWLINE_TOKEN = String.raw`(?:\\s|\[[^\]]*(?:\\s|\\n|\\r)[^\]]*\])`;
const ANCHOR_THEN_NEWLINE_TOKEN = new RegExp(LINE_ANCHOR + OPEN_GROUPS + NEWLINE_TOKEN);

test('no multiline registry pattern follows a line anchor with a token that can match a newline', () => {
  const offenders = regexParityFixture(loadRegistry())
    .patterns.filter((p) => p.flags.includes('m') && ANCHOR_THEN_NEWLINE_TOKEN.test(p.pattern))
    .map((p) => `${p.check_id} ${p.field}: ${p.pattern}`);
  expect(offenders).toEqual([]);
});
