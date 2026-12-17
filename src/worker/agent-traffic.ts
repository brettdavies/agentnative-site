// The agent-traffic page's figures: each client class's and agent's share of
// the requests for an agent-facing resource, over complete UTC days, read from
// the agent-resource counts. The built page and its twin carry one placeholder;
// this module fills it in each representation, dates the page by the window's
// last day, and tags the response for the daily purge.
//
// A share is published only as a whole percent, and a resource kind with fewer
// requests in the window than the floor publishes none. The floor keeps the
// smallest totals off the page; it does not stop a reader who knows some of the
// requests from narrowing a larger total.

import { escHtml } from '../shared/esc-html';
import { raiseHtmlDate } from '../shared/page-date';
import { raiseFrontmatterDate } from '../shared/twin-frontmatter';
import { AGENT_TRAFFIC_PLACEHOLDER } from './agent-traffic-route';
import { agentTrafficTag } from './audit-web/hit-min-tags';
import { applyHeaders } from './headers';
import type { ResourceKind } from './telemetry/agent-resource';
import type { ClientClass } from './telemetry/client-class';
import { emitLog } from './telemetry/log';
import { type ResourceCount, resourceTally, type TallyEnv, utcDay } from './telemetry/view-tally';

/** A resource kind with fewer requests than this in the window reports no shares. */
export const TRAFFIC_FLOOR = 15;

/** The window is the last complete UTC days, up to this many. */
export const WINDOW_DAYS = 30;

export const UNAVAILABLE_TEXT = 'Figures are unavailable right now.';

export const NOTHING_YET_TEXT =
  'Counting has recorded nothing yet. Figures appear once a complete UTC day has been counted.';

export const TOO_FEW_REQUESTS_TEXT = 'too few requests to report';

const DAY_MS = 86_400_000;

// A kind's name as a sentence subject. Paths are code spans.
const KIND_LABELS: Readonly<Record<ResourceKind, string>> = {
  'llms-txt': '`/llms.txt`',
  'llms-full': '`/llms-full.txt`',
  twin: 'markdown twin',
  'server-card': 'MCP server card',
  mcp: '`/mcp`',
};

const KINDS = Object.keys(KIND_LABELS) as ResourceKind[];

const CLASS_LABELS: Readonly<Record<ClientClass, string>> = {
  browser: 'browsers',
  'ai-fetcher': 'AI fetchers',
  'ai-crawler': 'AI crawlers',
  'search-crawler': 'search crawlers',
  'cli-client': 'command-line clients',
  unknown: 'unrecognized clients',
};

export type TrafficWindow = { from: string; to: string; days: number };

const addDays = (day: string, days: number): string => utcDay(Date.parse(day) + days * DAY_MS);

/**
 * The complete UTC days to report: from the day after the first recorded day,
 * since that day is partial, through yesterday, at most `WINDOW_DAYS` of them.
 * Null when no complete day has been counted.
 */
export function trafficWindow(firstDay: string | null, now: number): TrafficWindow | null {
  if (firstDay === null) return null;
  const to = utcDay(now - DAY_MS);
  const earliest = addDays(firstDay, 1);
  if (earliest > to) return null;
  const capped = addDays(to, 1 - WINDOW_DAYS);
  const from = earliest > capped ? earliest : capped;
  return { from, to, days: Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1 };
}

type Share = { label: string; count: number };

type KindFigures = { kind: ResourceKind; total: number; classes: Share[]; agents: Share[] };

export type TrafficFigures = { window: TrafficWindow; kinds: KindFigures[] } | null;

const byShare = (a: Share, b: Share): number => b.count - a.count || a.label.localeCompare(b.label);

/** Every resource kind's totals over the rows, in a fixed kind order. */
export function summarize(counts: readonly ResourceCount[]): KindFigures[] {
  const found = new Map<ResourceKind, { total: number; classes: Map<string, number>; agents: Map<string, number> }>();
  for (const { kind, clientClass, agent, count } of counts) {
    if (!Object.hasOwn(KIND_LABELS, kind) || !Object.hasOwn(CLASS_LABELS, clientClass)) continue;
    const row = found.get(kind) ?? { total: 0, classes: new Map(), agents: new Map() };
    row.total += count;
    const label = CLASS_LABELS[clientClass];
    row.classes.set(label, (row.classes.get(label) ?? 0) + count);
    if (agent !== null) row.agents.set(agent, (row.agents.get(agent) ?? 0) + count);
    found.set(kind, row);
  }
  const shares = (map: Map<string, number>): Share[] =>
    [...map].map(([label, count]) => ({ label, count })).sort(byShare);
  return KINDS.map((kind) => {
    const row = found.get(kind);
    return {
      kind,
      total: row?.total ?? 0,
      classes: shares(row?.classes ?? new Map()),
      agents: shares(row?.agents ?? new Map()),
    };
  });
}

function percent(count: number, total: number): string {
  const whole = Math.round((100 * count) / total);
  return whole === 0 ? '<1%' : `${whole}%`;
}

const windowText = ({ days, to }: TrafficWindow): string =>
  days === 1 ? `the day to ${to}` : `the ${days} days to ${to}`;

type Group = { lead: string; items: string[] };

type Section = { heading: string; groups: Group[] };

function sections({ window, kinds }: NonNullable<TrafficFigures>): Section[] {
  return kinds.map(({ kind, total, classes, agents }) => {
    const label = KIND_LABELS[kind];
    if (total < TRAFFIC_FLOOR) {
      return { heading: label, groups: [{ lead: 'Shares', items: [TOO_FEW_REQUESTS_TEXT] }] };
    }
    const sentence = (share: Share) =>
      `${percent(share.count, total)} of ${label} requests in ${windowText(window)} came from ${share.label}.`;
    return {
      heading: label,
      groups: [
        { lead: 'By client class', items: classes.map(sentence) },
        ...(agents.length > 0 ? [{ lead: 'By agent', items: agents.map(sentence) }] : []),
      ],
    };
  });
}

const inlineHtml = (text: string): string => escHtml(text).replace(/`([^`]+)`/g, '<code>$1</code>');

const measuredLine = ({ window }: NonNullable<TrafficFigures>): string =>
  `These shares cover requests to anc.dev over ${windowText(window)}, complete UTC days only.`;

function figuresMarkdown(figures: NonNullable<TrafficFigures>): string {
  const body = sections(figures).map(({ heading, groups }) => {
    const lists = groups.map(({ lead, items }) => `${lead}:\n\n${items.map((item) => `- ${item}`).join('\n')}`);
    return [`### ${heading}`, ...lists].join('\n\n');
  });
  return [measuredLine(figures), ...body].join('\n\n');
}

function figuresHtml(figures: NonNullable<TrafficFigures>): string {
  const body = sections(figures).map(({ heading, groups }) => {
    const lists = groups.map(
      ({ lead, items }) =>
        `<p>${escHtml(lead)}:</p>\n<ul>\n${items.map((item) => `<li>${inlineHtml(item)}</li>`).join('\n')}\n</ul>`,
    );
    return [`<h3>${inlineHtml(heading)}</h3>`, ...lists].join('\n');
  });
  return [`<p>${escHtml(measuredLine(figures))}</p>`, ...body].join('\n');
}

/** The figures as the page shows them, in HTML or markdown. */
export function renderFigures(figures: TrafficFigures, markdown: boolean): string {
  if (figures === null) return markdown ? NOTHING_YET_TEXT : `<p>${escHtml(NOTHING_YET_TEXT)}</p>`;
  return markdown ? figuresMarkdown(figures) : figuresHtml(figures);
}

/** Read the window's counts. Throws when the counter is missing or fails to answer. */
export async function readTrafficFigures(env: TallyEnv, now: number): Promise<TrafficFigures> {
  const counts = resourceTally(env);
  if (!counts) throw new Error('VIEW_TALLY binding missing');
  const window = trafficWindow(await counts.firstResourceDay(now), now);
  if (window === null) return null;
  return { window, kinds: summarize(await counts.readResources(window.from, window.to, now)) };
}

type ServeOptions = { request: Request; servedMarkdown: boolean; pathname: string; markdown: boolean; now?: number };

/**
 * The built page with its figures in. A counter that cannot be read serves the
 * page with the unavailable line and no storage, never a placeholder or a
 * stale answer. Filled figures are stored under the page's one tag, which the
 * daily cron purges.
 */
export async function serveAgentTraffic(upstream: Response, env: TallyEnv, opts: ServeOptions): Promise<Response> {
  const now = opts.now ?? Date.now();
  const built = await upstream.text();
  let figures: TrafficFigures = null;
  let failed = false;
  try {
    figures = await readTrafficFigures(env, now);
  } catch (err) {
    failed = true;
    emitLog(
      { scope: 'agent-traffic' },
      { outcome: 'read_failed', error: err instanceof Error ? err.message : String(err) },
      { level: 'warn' },
    );
  }
  const fill = failed
    ? opts.markdown
      ? UNAVAILABLE_TEXT
      : `<p>${escHtml(UNAVAILABLE_TEXT)}</p>`
    : renderFigures(figures, opts.markdown);
  const day = figures?.window.to ?? null;
  const dated = opts.markdown ? raiseFrontmatterDate(built, day) : raiseHtmlDate(built, day);
  // A function replacement keeps `$&` and its siblings in the fill literal.
  const filled = dated.replaceAll(AGENT_TRAFFIC_PLACEHOLDER, () => fill);
  const headers = new Headers(upstream.headers);
  headers.delete('etag');
  headers.delete('last-modified');
  headers.delete('content-length');
  return applyHeaders(new Response(filled, { status: upstream.status, statusText: upstream.statusText, headers }), {
    request: opts.request,
    servedMarkdown: opts.servedMarkdown,
    pathname: opts.pathname,
    cache: failed ? { klass: 'miss' } : { klass: 'hit-1d', tag: agentTrafficTag() },
  });
}
