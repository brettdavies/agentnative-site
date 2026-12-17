// What the website MCP tools answer with, and the refusals their source gates
// share.

import { auditErrorFor } from '../../../shared/audit-events';
import { sitePairOf } from '../../../shared/audit-routes';
import { coerceUrl } from '../../audit-web/cache';
import { prepareWebTarget, type WebTarget, type WebTargetRefusal } from '../../audit-web/core';
import { HOURLY_AUDIT_CEILING } from '../../audit-web/limiter';
import { ClientKeyConfigError, type ClientKeyEnv, hmacClientIp } from '../../client-key';
import { CTA } from '../../score/response-shape';

export const SOURCE_IP_REQUIRED =
  'fresh audits require a source IP; missing cf-connecting-ip is not rate-limit-keyable.';
export const BURST_REFUSED = 'audit rate limit exceeded — burst window (30 per 60 seconds per source).';
export const HOURLY_FULL = `audit rate limit exceeded — ${HOURLY_AUDIT_CEILING} fresh audits per hour per source.`;

export function textContent(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

const NOT_SAVED_REASON = /<span data-web-audit-transient>(.*?)<\/span>/s;
const HTML_ENTITIES: Readonly<Record<string, string>> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&amp;': '&',
};

/**
 * The sentence an inline result page prints for why a run was not saved, as
 * text, with the link to the saved scorecard written out after the words it
 * wraps and each time as the full instant its element carries, since the
 * page shows only a day or a clock hour; undefined when the page prints none.
 */
function notSavedMessage(html: string, origin: string): string | undefined {
  const inner = NOT_SAVED_REASON.exec(html)?.[1];
  if (inner === undefined) return undefined;
  return inner
    .replace(/<a href="([^"]*)">(.*?)<\/a>/g, (_anchor, href: string, text: string) => {
      return `${text} (${href.startsWith('/') ? origin : ''}${href})`;
    })
    .replace(/<time datetime="([^"]*)">.*?<\/time>/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:lt|gt|quot|#39|amp);/g, (entity) => HTML_ENTITIES[entity])
    .trim();
}

/**
 * A website result as a tool answers it: the envelope without `summary_html`,
 * the rendered page of a run that was not saved, which is about twice the
 * size of the scorecard it renders and puts the answer past the `tool-result`
 * limit. What the page said about why the run was not saved, and where the
 * saved scorecard is, stays in `message`, ahead of the scorecard so a read cut
 * short keeps it.
 */
export function websiteResult<T extends { summary_html?: string }>(envelope: T, origin: string) {
  const { summary_html, ...rest } = envelope;
  const message = summary_html === undefined ? undefined : notSavedMessage(summary_html, origin);
  return message === undefined ? rest : { message, ...rest };
}

export function jsonRpcError32099(message: string) {
  return {
    content: [
      { type: 'text' as const, text: JSON.stringify({ jsonrpc: '2.0', error: { code: -32099, message } }, null, 2) },
    ],
    isError: true,
  };
}

export function isError(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true };
}

/** The key the source gates count `address` under, or the refusal when the Worker cannot derive one. */
export async function sourceKey(env: ClientKeyEnv, address: string) {
  try {
    return { key: await hmacClientIp(env, address) };
  } catch (err) {
    if (!(err instanceof ClientKeyConfigError)) throw err;
    return {
      refusal: isError(JSON.stringify(auditErrorFor('service_misconfigured', { cta: CTA.installAnc }), null, 2)),
    };
  }
}

/**
 * The tool input's host at its https origin, behind the SSRF gate; a scheme
 * other than http(s) is refused. A refused host in a URL with credentials is
 * refused as the URL, the answer POST /api/score gives that input.
 */
export function siteTarget(url: string): { ok: true; target: WebTarget } | WebTargetRefusal {
  const parsed = coerceUrl(url);
  if (!parsed) return { ok: false, refused: 'url', reason: 'invalid url' };
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, refused: 'url', reason: `scheme ${parsed.protocol} is not http(s)` };
  }
  const prepared = prepareWebTarget(parsed.host);
  if (!prepared.ok && (parsed.username || parsed.password))
    return { ok: false, refused: 'url', reason: prepared.reason };
  return prepared;
}

/**
 * The answer when the stored scorecard of `site` could not be read; a stored
 * record is never reported removed or missing for it. `outcome` says what the
 * failed call left as it was.
 */
export function unreadableRecord(site: string, retryTool: string, outcome = 'it has not been removed') {
  return isError(
    `cache_unavailable: the stored scorecard for ${site} could not be read right now; ${outcome}. Retry ${retryTool} in 30 seconds.`,
  );
}

/** The answer when the record that names a `www.` host's site could not be read; the host's own record is never read in its place. */
export function cacheUnavailable(host: string, retryTool: string, outcome?: string) {
  return unreadableRecord(sitePairOf(host)?.apex ?? host, retryTool, outcome);
}
