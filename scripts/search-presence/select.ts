// A release's new and changed pages are the difference between the live
// sitemap's content dates and what the last accepted IndexNow send recorded
// (release-baseline.json, kept in the state directory between runs).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ORIGIN } from './contract';

export interface PageDate {
  url: string;
  lastmod: string;
}

export interface Baseline {
  version: 1;
  deployment_id: number;
  sha: string;
  sent_at: string;
  urls: Record<string, string>;
}

export type UrlClass = 'added' | 'changed' | 'tied' | 'removed';

export interface Selected {
  url: string;
  class: UrlClass;
  lastmod: string | null;
  baseline_lastmod: string | null;
}

export interface Selection {
  baseline: 'release-baseline' | 'previous-deployment';
  urls: Selected[];
}

const BASELINE_FILE = 'release-baseline.json';
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };

/** Each `<url>`'s address and day. Throws on anything short of a complete, dated list. */
export function parseSitemap(xml: string): PageDate[] {
  if (!/<urlset[\s>]/.test(xml) || !xml.includes('</urlset>')) throw new Error('not a complete <urlset> sitemap');
  const pages = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((match) => {
    const loc = /<loc>\s*([^<]*?)\s*<\/loc>/.exec(match[1] ?? '')?.[1];
    const lastmod = /<lastmod>\s*(\d{4}-\d{2}-\d{2})/.exec(match[1] ?? '')?.[1];
    if (!loc || !lastmod) throw new Error('a <url> lacks a <loc> or a dated <lastmod>');
    const url = loc.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => ENTITIES[entity] ?? entity);
    // Every listed URL gets probed and may be sent to IndexNow, so none may point elsewhere.
    if (!url.startsWith(`${ORIGIN}/`)) throw new Error(`a <loc> is not on ${ORIGIN}`);
    return { url, lastmod };
  });
  if (pages.length === 0) throw new Error('the sitemap lists no URL');
  return pages;
}

export function utcDay(time: string): string {
  return new Date(time).toISOString().slice(0, 10);
}

function classify(lastmod: string, before: string | undefined, sentDay: string): UrlClass | null {
  if (before === undefined) return 'added';
  if (lastmod > before) return 'changed';
  // A day-only date cannot tell a change made after the send from one the send covered.
  return lastmod === before && lastmod === sentDay ? 'tied' : null;
}

/** With no baseline, the previous production deployment's day stands in for every URL's recorded day. */
export function select(live: PageDate[], baseline: Baseline | null, previousDay: string): Selection {
  if (!baseline) {
    const urls = live
      .filter((page) => page.lastmod >= previousDay)
      .map(
        (page): Selected => ({
          url: page.url,
          class: page.lastmod === previousDay ? 'tied' : 'changed',
          lastmod: page.lastmod,
          baseline_lastmod: null,
        }),
      );
    return { baseline: 'previous-deployment', urls };
  }
  const sentDay = utcDay(baseline.sent_at);
  const urls: Selected[] = [];
  for (const { url, lastmod } of live) {
    const before = baseline.urls[url];
    const found = classify(lastmod, before, sentDay);
    if (found) urls.push({ url, class: found, lastmod, baseline_lastmod: before ?? null });
  }
  const listed = new Set(live.map((page) => page.url));
  for (const [url, before] of Object.entries(baseline.urls)) {
    if (!listed.has(url)) urls.push({ url, class: 'removed', lastmod: null, baseline_lastmod: before });
  }
  return { baseline: 'release-baseline', urls };
}

export const forSubmit = (selection: Selection): string[] =>
  selection.urls.filter((u) => u.class !== 'removed').map((u) => u.url);

export const removedUrls = (selection: Selection): string[] =>
  selection.urls.filter((u) => u.class === 'removed').map((u) => u.url);

export function toTsv(selection: Selection): string {
  const rows = selection.urls.map((u) => [u.url, u.class, u.lastmod ?? '', u.baseline_lastmod ?? ''].join('\t'));
  return `${['url\tclass\tlastmod\tbaseline_lastmod', ...rows].join('\n')}\n`;
}

/**
 * `unsent` holds selected pages the skill skipped for a reason other than "unchanged"; `dropped`, removed URLs
 * IndexNow accepted. Both keep the next release's selection honest about what has not gone out.
 */
export function nextBaseline(input: {
  release: { deployment_id: number; sha: string };
  sentAt: string;
  live: PageDate[];
  previous: Baseline | null;
  unsent: ReadonlySet<string>;
  dropped: ReadonlySet<string>;
}): Baseline {
  const urls: Record<string, string> = {};
  for (const { url, lastmod } of input.live) {
    if (!input.unsent.has(url)) {
      urls[url] = lastmod;
      continue;
    }
    const before = input.previous?.urls[url];
    // Only an older day gets the page selected again; without one it stays out and reads as added.
    if (before !== undefined && before < lastmod) urls[url] = before;
  }
  const listed = new Set(input.live.map((page) => page.url));
  for (const [url, lastmod] of Object.entries(input.previous?.urls ?? {})) {
    if (!listed.has(url) && !input.dropped.has(url)) urls[url] = lastmod;
  }
  return {
    version: 1,
    deployment_id: input.release.deployment_id,
    sha: input.release.sha,
    sent_at: input.sentAt,
    urls,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBaseline(value: unknown): value is Baseline {
  return (
    isRecord(value) &&
    value.version === 1 &&
    typeof value.deployment_id === 'number' &&
    typeof value.sha === 'string' &&
    typeof value.sent_at === 'string' &&
    !Number.isNaN(Date.parse(value.sent_at)) &&
    isRecord(value.urls) &&
    Object.values(value.urls).every((day) => typeof day === 'string')
  );
}

export function readBaseline(stateDir: string): Baseline | null {
  const path = join(stateDir, BASELINE_FILE);
  if (!existsSync(path)) return null;
  const data: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!isBaseline(data)) throw new Error(`${BASELINE_FILE} is not a version 1 release baseline`);
  return data;
}

export function writeBaseline(stateDir: string, baseline: Baseline): void {
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, BASELINE_FILE), `${JSON.stringify(baseline, null, 1)}\n`);
}
