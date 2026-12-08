// What the tests need to know about the committed head record
// (src/build/head-dates.mjs): the entry for a page, the head the built page
// ships, and the day the build takes from the two.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HEAD_RECORD_PATH, headFingerprint } from '../../src/build/head-dates.mjs';

const REPO_ROOT = join(import.meta.dir, '..', '..');
const DIST = join(REPO_ROOT, 'dist');

/** A page date that adds nothing to a page's inputs, for emitter tests that assert input days. */
export const inputDayOnly = Object.assign((_page: { canonicalPath: string }, inputDay: string) => inputDay, {
  save: () => ({ total: 0, changed: [], removed: [] }),
});

export async function headRecord(): Promise<Record<string, { head: string; day: string }>> {
  return JSON.parse(await readFile(join(REPO_ROOT, HEAD_RECORD_PATH), 'utf8'));
}

/** Every URL the built sitemap lists, with its `<lastmod>` or null. */
export async function sitemapEntries(): Promise<Array<{ path: string; lastmod: string | null }>> {
  const xml = await readFile(join(DIST, 'sitemap.xml'), 'utf8');
  return [
    ...xml.matchAll(/<url>\s*<loc>https:\/\/anc\.dev([^<]*)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?\s*<\/url>/g),
  ].map(([, path, lastmod]) => ({ path: path || '/', lastmod: lastmod ?? null }));
}

const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'" };
const unescapeHtml = (text: string) =>
  text.replace(/&(?:lt|gt|amp|quot|#39);/g, (entity) => ENTITIES[entity] ?? entity);

/** The fingerprint of the `<title>` and meta description in a page's built HTML. */
export async function builtHeadFingerprint(path: string): Promise<string> {
  const file = `${path === '/' ? 'index' : path.slice(1)}.html`;
  const html = await readFile(join(DIST, file), 'utf8');
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
  const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1];
  if (title === undefined || description === undefined) {
    throw new Error(`dist/${file} states no <title> or meta description`);
  }
  return headFingerprint(unescapeHtml(title), unescapeHtml(description));
}

/** The head's share of a built page's day: the recorded day, or today when the record is behind the page. */
export async function headDayOf(path: string): Promise<string> {
  const entry = (await headRecord())[path];
  return entry?.head === (await builtHeadFingerprint(path)) ? entry.day : new Date().toISOString().slice(0, 10);
}
