// The head record: the day a page's <title> or meta description last changed,
// and the PR gate that holds the committed record to what the build ships.

import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ContentDateError } from '../src/build/content-dates.mjs';
import {
  HEAD_RECORD_PATH,
  headFingerprint,
  loadHeadDates,
  REFRESH_COMMAND,
  readHeadRecord,
} from '../src/build/head-dates.mjs';
import { headTitle } from '../src/shared/search-head';
import { builtHeadFingerprint, sitemapEntries } from './helpers/head-record';

const scratch: string[] = [];
afterAll(async () => {
  for (const dir of scratch) await rm(dir, { recursive: true, force: true });
});

async function recordFile(body: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'head-dates-'));
  scratch.push(dir);
  const file = join(dir, 'head-dates.json');
  await writeFile(file, body);
  return file;
}

const today = () => new Date().toISOString().slice(0, 10);

const page = { canonicalPath: '/p1', title: 'Title', description: 'A description of the page.' };
const entry = (day: string) => ({ head: headFingerprint(headTitle(page.title), page.description), day });

describe('loadHeadDates', () => {
  test('a recorded head gives the page the newer of its day and the day of its inputs', async () => {
    const pageDate = loadHeadDates(await recordFile(JSON.stringify({ '/p1': entry('2026-03-04') })));
    expect(pageDate(page, '2026-01-01')).toBe('2026-03-04');
    expect(pageDate(page, '2026-05-06')).toBe('2026-05-06');
  });

  test('a changed title, a changed description, or an unrecorded page dates today', async () => {
    const pageDate = loadHeadDates(await recordFile(JSON.stringify({ '/p1': entry('2026-03-04') })));
    for (const changed of [
      { ...page, title: 'Another title' },
      { ...page, headTitle: 'A shorter wording' },
      { ...page, description: 'Another description of the page.' },
      { ...page, canonicalPath: '/p2' },
    ]) {
      expect(pageDate(changed, '2026-01-01')).toBe(today());
    }
  });

  test('save keeps an unchanged day, re-dates a changed head, and drops a page the build no longer renders', async () => {
    const gone = { head: '0000000000000000', day: '2026-01-02' };
    const stale = { head: 'ffffffffffffffff', day: '2026-01-03' };
    const file = await recordFile(JSON.stringify({ '/gone': gone, '/p1': entry('2026-03-04'), '/p2': stale }));
    const pageDate = loadHeadDates(file);
    pageDate({ ...page, canonicalPath: '/p2' }, '2026-01-01');
    pageDate(page, '2026-01-01');
    expect(pageDate.save()).toEqual({ total: 2, changed: ['/p2'], removed: ['/gone'] });
    const { head } = entry(today());
    expect(await readFile(file, 'utf8')).toBe(
      `{\n  "/p1": { "head": "${head}", "day": "2026-03-04" },\n  "/p2": { "head": "${head}", "day": "${today()}" }\n}\n`,
    );
  });

  test.each([
    ['has a merge conflict', '{\n<<<<<<< HEAD\n}\n', 'is not valid JSON'],
    ['holds a day that is not YYYY-MM-DD', '{ "/p1": { "head": "0", "day": "2026-3-4" } }\n', '/p1 the day "2026-3-4"'],
    ['is missing', null, 'is missing'],
  ])('a record that %s is refused with the commands that repair it', async (_case, body, problem) => {
    const file = await recordFile(body ?? '');
    if (body === null) await rm(file);
    expect(() => loadHeadDates(file)).toThrow(ContentDateError);
    expect(() => loadHeadDates(file)).toThrow(problem);
    expect(() => loadHeadDates(file)).toThrow(`git checkout origin/dev -- ${HEAD_RECORD_PATH}`);
    expect(() => loadHeadDates(file)).toThrow(REFRESH_COMMAND);
  });
});

async function datedPages(): Promise<Array<{ path: string; lastmod: string }>> {
  const dated = (await sitemapEntries()).flatMap(({ path, lastmod }) => (lastmod === null ? [] : [{ path, lastmod }]));
  expect(dated.length).toBeGreaterThan(0);
  return dated;
}

// An entry for a page the build no longer renders dates nothing, and a release
// tree that withholds a page carries none of its inputs, so only built pages
// are held to the record.
describe('the committed head record matches the build', () => {
  test('every dated page is recorded with the <title> and meta description it ships', async () => {
    const record = readHeadRecord();
    const behind: string[] = [];
    for (const { path } of await datedPages()) {
      if (record[path]?.head !== (await builtHeadFingerprint(path))) behind.push(path);
    }
    expect(behind, `${HEAD_RECORD_PATH} is behind the build. Run \`${REFRESH_COMMAND}\` and commit the file.`).toEqual(
      [],
    );
  });

  test('no page is dated earlier than the day its head last changed', async () => {
    const record = readHeadRecord();
    const early = (await datedPages()).flatMap(({ path, lastmod }) => {
      const day = record[path]?.day;
      return day !== undefined && lastmod < day ? [{ path, lastmod, headChanged: day }] : [];
    });
    expect(early).toEqual([]);
  });
});
