// Which URLs a release sends: the live sitemap's dates against what the last
// accepted IndexNow send recorded, and the baseline that send leaves behind.

import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Baseline,
  forSubmit,
  nextBaseline,
  parseSitemap,
  readBaseline,
  removedUrls,
  select,
  toTsv,
  writeBaseline,
} from '../scripts/search-presence/select';
import { REPO_ROOT } from './helpers/workflows';

const SHA = 'a'.repeat(40);

const baseline: Baseline = {
  version: 1,
  deployment_id: 1,
  sha: SHA,
  sent_at: '2026-12-10T08:50:00Z',
  urls: {
    'https://anc.dev/old': '2026-12-01',
    'https://anc.dev/moved': '2026-12-01',
    'https://anc.dev/same-day': '2026-12-10',
    'https://anc.dev/gone': '2026-12-01',
  },
};

const live = [
  { url: 'https://anc.dev/old', lastmod: '2026-12-01' },
  { url: 'https://anc.dev/moved', lastmod: '2026-12-14' },
  { url: 'https://anc.dev/same-day', lastmod: '2026-12-10' },
  { url: 'https://anc.dev/new', lastmod: '2026-12-14' },
];

const classOf = (path: string) =>
  select(live, baseline, '2026-12-08').urls.find((u) => u.url === `https://anc.dev/${path}`)?.class;

describe('selection against the release baseline', () => {
  test('a URL absent from the baseline is added', () => {
    expect(classOf('new')).toBe('added');
  });

  test('a later lastmod is changed', () => {
    expect(classOf('moved')).toBe('changed');
  });

  test('an equal lastmod before the day of the send is not selected', () => {
    expect(classOf('old')).toBeUndefined();
  });

  test('an equal lastmod on the day of the send is tied, whatever day the next release runs', () => {
    expect(classOf('same-day')).toBe('tied');
  });

  test('a baseline URL absent from the sitemap is removed', () => {
    expect(classOf('gone')).toBe('removed');
  });

  test('added, changed and tied URLs go to submit.py and removed ones do not', () => {
    const selection = select(live, baseline, '2026-12-08');
    expect(forSubmit(selection).sort()).toEqual([
      'https://anc.dev/moved',
      'https://anc.dev/new',
      'https://anc.dev/same-day',
    ]);
    expect(removedUrls(selection)).toEqual(['https://anc.dev/gone']);
    expect(selection.baseline).toBe('release-baseline');
  });

  test('urls.tsv carries each URL with its class and both dates', () => {
    const lines = toTsv(select(live, baseline, '2026-12-08'))
      .trimEnd()
      .split('\n');
    expect(lines[0]).toBe('url\tclass\tlastmod\tbaseline_lastmod');
    expect(lines).toContain('https://anc.dev/moved\tchanged\t2026-12-14\t2026-12-01');
    expect(lines).toContain('https://anc.dev/gone\tremoved\t\t2026-12-01');
  });
});

describe('selection with no baseline', () => {
  test('every URL dated on or after the previous deployment day is selected', () => {
    const selection = select(live, null, '2026-12-10');
    expect(selection.baseline).toBe('previous-deployment');
    expect(forSubmit(selection).sort()).toEqual([
      'https://anc.dev/moved',
      'https://anc.dev/new',
      'https://anc.dev/same-day',
    ]);
    expect(removedUrls(selection)).toEqual([]);
  });
});

describe('the sitemap', () => {
  test('a sitemap shaped as the live one gives each URL and its day', () => {
    const xml = readFileSync(join(REPO_ROOT, 'tests/fixtures/search-presence/sitemap.xml'), 'utf8');
    expect(parseSitemap(xml)).toEqual([
      { url: 'https://anc.dev/', lastmod: '2026-12-10' },
      { url: 'https://anc.dev/p1', lastmod: '2026-12-10' },
      { url: 'https://anc.dev/about', lastmod: '2026-12-08' },
      { url: 'https://anc.dev/score/ripgrep', lastmod: '2026-12-10' },
    ]);
  });

  test('XML entities in a loc are decoded', () => {
    const xml = '<urlset><url><loc>https://anc.dev/a?x=1&amp;y=2</loc><lastmod>2026-12-10</lastmod></url></urlset>';
    expect(parseSitemap(xml)[0]?.url).toBe('https://anc.dev/a?x=1&y=2');
  });

  test.each([
    ['an HTML error page', '<html><body>502</body></html>'],
    ['a truncated document', '<urlset><url><loc>https://anc.dev/</loc><lastmod>2026-12-10</lastmod></url>'],
    ['an empty list', '<urlset></urlset>'],
    ['a URL with no date', '<urlset><url><loc>https://anc.dev/</loc></url></urlset>'],
    [
      'a URL on another host',
      '<urlset><url><loc>https://anc.dev.example/</loc><lastmod>2026-12-10</lastmod></url></urlset>',
    ],
  ])('%s is refused rather than read as a short list', (_name, xml) => {
    expect(() => parseSitemap(xml)).toThrow();
  });
});

describe('the baseline an accepted send leaves', () => {
  const release = { deployment_id: 2, sha: 'b'.repeat(40) };
  const sentAt = '2026-12-14T10:00:00.000Z';
  const write = (unsent: string[], dropped: string[]) =>
    nextBaseline({ release, sentAt, live, previous: baseline, unsent: new Set(unsent), dropped: new Set(dropped) });

  test('records the release, the send time and each live URL with its day', () => {
    const next = write([], ['https://anc.dev/gone']);
    expect(next).toEqual({
      version: 1,
      deployment_id: 2,
      sha: 'b'.repeat(40),
      sent_at: sentAt,
      urls: Object.fromEntries(live.map((p) => [p.url, p.lastmod])),
    });
  });

  test('a changed page the skill did not send keeps its previous day, so the next release selects it', () => {
    const next = write(['https://anc.dev/moved'], []);
    expect(next.urls['https://anc.dev/moved']).toBe('2026-12-01');
    expect(select(live, next, '2026-12-08').urls.map((u) => u.url)).toContain('https://anc.dev/moved');
  });

  test('an added page the skill did not send stays out', () => {
    const next = write(['https://anc.dev/new'], []);
    expect(next.urls).not.toHaveProperty(['https://anc.dev/new']);
  });

  test('a tied page the skill did not send stays out, because its previous day would read as sent', () => {
    const next = write(['https://anc.dev/same-day'], []);
    expect(select(live, next, '2026-12-08').urls.map((u) => u.url)).toContain('https://anc.dev/same-day');
  });

  test('a removed URL leaves once IndexNow accepted it, and stays until then', () => {
    expect(write([], ['https://anc.dev/gone']).urls).not.toHaveProperty(['https://anc.dev/gone']);
    expect(write([], []).urls['https://anc.dev/gone']).toBe('2026-12-01');
  });

  test('reads back what it wrote, and refuses a file that is not a baseline', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sp-baseline-'));
    expect(readBaseline(dir)).toBeNull();
    writeBaseline(dir, baseline);
    expect(readBaseline(dir)).toEqual(baseline);
    writeFileSync(join(dir, 'release-baseline.json'), '{"version": 2}');
    expect(() => readBaseline(dir)).toThrow('release-baseline.json');
  });
});
