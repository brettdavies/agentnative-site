// Content-negotiation + header-policy tests for the Worker.
//
// Covers every row of the decision table in docs/DESIGN.md §3.4 / eng review §3
// diagram, plus the Link/X-Llms-Txt/X-Robots-Tag/Cache-Control assertions
// from A8 and P4, plus the staging-host guard (locked decision #4).
//
// We exercise the handler end-to-end against a stubbed env.ASSETS fetcher —
// no wrangler dev needed.

import { beforeEach, describe, expect, test } from 'bun:test';
import { RETIRED_REDIRECTS } from '../src/shared/audit-routes';
import { MCP_DISCOVERY_DOCUMENTS, SEP_1649_CARD_PATH } from '../src/shared/mcp-discovery';
import { SITE_OG_IMAGE_VERSIONED_PATH } from '../src/shared/og-card';
import { SKILL_VERSION_POINTER_PATH, skillArchivePath } from '../src/shared/skill-package-routes';
import { classifyGatewayRequest, detectPreference } from '../src/worker/accept';
import { aggregateKeyFor } from '../src/worker/audit-web/cache';
import { applyHeaders, isRepresentationPinned, isStagingHost, resultCacheClass } from '../src/worker/headers';
import worker from '../src/worker/index';
import { _resetIndexCache } from '../src/worker/score/core';
import { _resetRegistryIndexCache } from '../src/worker/score/registry-lookup';
import { SITEMAP_GUESS_PATHS } from '../src/worker/sitemap';
import { SPEC_VERSION } from '../src/worker/spec-version.gen';

function req(url: string, accept?: string, ua?: string): Request {
  const headers: Record<string, string> = {};
  if (accept !== undefined) headers.accept = accept;
  if (ua !== undefined) headers['user-agent'] = ua;
  return new Request(url, { headers });
}

// Real production User-Agent shapes (token matched, version boilerplate as
// vendors ship it) so the allowlist regressions catch a real UA drift.
const UA = {
  curl: 'curl/8.7.1',
  browser:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
  googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  gptbot: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot',
  claudebot: 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  perplexitybot: 'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://www.perplexity.ai/perplexitybot)',
  chatgptUser:
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
  claudeUser: 'Mozilla/5.0 (compatible; Claude-User/1.0; +Claude-User@anthropic.com)',
  perplexityUser: 'Mozilla/5.0 (compatible; Perplexity-User/1.0; +https://www.perplexity.ai/perplexity-user)',
} as const;

/**
 * Return a stub env.ASSETS whose fetch echoes the requested URL back in
 * both body text and a custom header. The handler under test sees this as
 * an opaque upstream response and layers its own headers on top.
 */
function makeEnv(bodyByPath: Record<string, string> = {}, opts: { notFoundUnlessListed?: boolean } = {}) {
  return {
    ASSETS: {
      async fetch(request: Request | string): Promise<Response> {
        const url = typeof request === 'string' ? request : request.url;
        const isHead = typeof request !== 'string' && request.method === 'HEAD';
        const path = new URL(url).pathname;
        const listed = Object.hasOwn(bodyByPath, path);
        const status = opts.notFoundUnlessListed && !listed ? 404 : 200;
        const body = bodyByPath[path] ?? (status === 404 ? '' : `asset:${path}`);
        const headers: Record<string, string> = { 'X-Echo-Path': path };
        // Mirror Static Assets: .txt files are text/plain, not HTML. Needed so
        // curl-/llms.txt tests can assert the Worker does not overwrite to markdown.
        if (path.endsWith('.txt')) headers['Content-Type'] = 'text/plain';
        if (path.endsWith('.mp4')) headers['Content-Type'] = 'video/mp4';
        // Mirror Static Assets: a HEAD answer has no body.
        return new Response(isHead ? null : body, {
          status,
          headers,
        });
      },
    } as unknown as Fetcher,
  };
}

// ---------------------------------------------------------------------------
// detectPreference — the q-value parsing matrix (eng review §3 diagram).
// ---------------------------------------------------------------------------

describe('detectPreference — content-negotiation decision table', () => {
  test('no Accept header → html (markdown is opt-in)', () => {
    expect(detectPreference(req('https://x/p3'))).toBe('html');
  });

  test('Accept: */* + no UA → html (no markdown-eligible User-Agent)', () => {
    expect(detectPreference(req('https://x/p3', '*/*'))).toBe('html');
  });

  test('Accept: text/html → html', () => {
    expect(detectPreference(req('https://x/p3', 'text/html'))).toBe('html');
  });

  test('Accept: text/markdown → markdown', () => {
    expect(detectPreference(req('https://x/p3', 'text/markdown'))).toBe('markdown');
  });

  test('Accept: text/html,text/markdown;q=0.9 → html (higher q)', () => {
    expect(detectPreference(req('https://x/p3', 'text/html,text/markdown;q=0.9'))).toBe('html');
  });

  test('Accept: text/markdown,text/html;q=0.9 → markdown (higher q)', () => {
    expect(detectPreference(req('https://x/p3', 'text/markdown,text/html;q=0.9'))).toBe('markdown');
  });

  test('Accept: text/markdown;q=0.9,text/html → html (html implicit q=1 wins)', () => {
    expect(detectPreference(req('https://x/p3', 'text/markdown;q=0.9,text/html'))).toBe('html');
  });

  test('Accept: application/json → html (neither accepted type matches; fallback to html)', () => {
    expect(detectPreference(req('https://x/p3', 'application/json'))).toBe('html');
  });

  test('malformed Accept → html (graceful fallback)', () => {
    expect(detectPreference(req('https://x/p3', 'garbage,,,;;;'))).toBe('html');
  });

  test('Accept: text/plain → markdown (plain-text clients want the source)', () => {
    expect(detectPreference(req('https://x/p3', 'text/plain'))).toBe('markdown');
  });
});

// ---------------------------------------------------------------------------
// detectPreference — User-Agent allowlist (fires only on no-preference
// Accept: absent or `*/*`). Explicit Accept always wins over the UA path.
// ---------------------------------------------------------------------------

describe('detectPreference — User-Agent allowlist', () => {
  test('*/* + curl UA → markdown (CLI allowlist)', () => {
    expect(detectPreference(req('https://x/p3', '*/*', UA.curl))).toBe('markdown');
  });

  test('no Accept + curl UA → markdown', () => {
    expect(detectPreference(req('https://x/p3', undefined, UA.curl))).toBe('markdown');
  });

  test('explicit text/html + curl UA → html (explicit Accept wins over UA)', () => {
    expect(detectPreference(req('https://x/p3', 'text/html', UA.curl))).toBe('html');
  });

  test('*/* + browser UA → html', () => {
    expect(detectPreference(req('https://x/p3', '*/*', UA.browser))).toBe('html');
  });

  test('*/* + Googlebot UA → html (SEO firewall: Googlebot sends */*)', () => {
    expect(detectPreference(req('https://x/p3', '*/*', UA.googlebot))).toBe('html');
  });

  test('*/* + GPTBot UA → html (training crawler excluded)', () => {
    expect(detectPreference(req('https://x/p3', '*/*', UA.gptbot))).toBe('html');
  });

  test('*/* + ClaudeBot UA → html (training crawler excluded)', () => {
    expect(detectPreference(req('https://x/p3', '*/*', UA.claudebot))).toBe('html');
  });

  test('*/* + PerplexityBot UA → html (search-index crawler excluded)', () => {
    expect(detectPreference(req('https://x/p3', '*/*', UA.perplexitybot))).toBe('html');
  });

  test('*/* + ChatGPT-User UA → markdown (on-demand user-fetcher allowlisted)', () => {
    expect(detectPreference(req('https://x/p3', '*/*', UA.chatgptUser))).toBe('markdown');
  });

  test('*/* + Claude-User UA → markdown (on-demand user-fetcher allowlisted)', () => {
    expect(detectPreference(req('https://x/p3', '*/*', UA.claudeUser))).toBe('markdown');
  });

  test('*/* + Perplexity-User UA → markdown (on-demand user-fetcher allowlisted)', () => {
    expect(detectPreference(req('https://x/p3', '*/*', UA.perplexityUser))).toBe('markdown');
  });
});

// ---------------------------------------------------------------------------
// classifyGatewayRequest — format-class cache key (edge HIT restore U2 / AE4)
// ---------------------------------------------------------------------------

describe('classifyGatewayRequest — format-class table', () => {
  test('a result path keeps a JSON class: Accept application/json survives the gateway, markdown and HTML classify as elsewhere', () => {
    const json = classifyGatewayRequest(req('https://anc.dev/score/ouch', 'application/json', UA.browser));
    expect(json.headers.get('accept')).toBe('application/json');
    const md = classifyGatewayRequest(req('https://anc.dev/score/ouch', 'text/markdown', UA.browser));
    expect(md.headers.get('accept')).toBe('text/markdown');
    const html = classifyGatewayRequest(req('https://anc.dev/score/ouch', 'text/html', UA.browser));
    expect(html.headers.get('accept')).toBe('text/html');
    const curl = classifyGatewayRequest(req('https://anc.dev/score/ouch', '*/*', UA.curl));
    expect(curl.headers.get('accept')).toBe('text/markdown');
    const elsewhere = classifyGatewayRequest(req('https://anc.dev/about', 'application/json', UA.browser));
    expect(elsewhere.headers.get('accept')).toBe('text/html');
  });

  test('Chrome text/html and Chrome */* share one HTML class after normalize', () => {
    const html = classifyGatewayRequest(req('https://anc.dev/about', 'text/html', UA.browser));
    const star = classifyGatewayRequest(req('https://anc.dev/about', '*/*', UA.browser));
    expect(html.headers.get('accept')).toBe('text/html');
    expect(star.headers.get('accept')).toBe('text/html');
    expect(html.headers.get('user-agent')).toBeNull();
    expect(star.headers.get('user-agent')).toBeNull();
  });

  test('Safari vs Chrome HTML shards collapse to the same UA class', () => {
    const chrome = classifyGatewayRequest(req('https://anc.dev/about', 'text/html', UA.browser));
    const safari = classifyGatewayRequest(
      req(
        'https://anc.dev/about',
        'text/html',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
      ),
    );
    expect(chrome.headers.get('accept')).toBe(safari.headers.get('accept'));
    expect(chrome.headers.get('user-agent')).toBe(safari.headers.get('user-agent'));
  });

  test('curl */* is the markdown class; Chrome text/html is not', () => {
    const curl = classifyGatewayRequest(req('https://anc.dev/', '*/*', UA.curl));
    const chrome = classifyGatewayRequest(req('https://anc.dev/', 'text/html', UA.browser));
    expect(curl.headers.get('accept')).toBe('text/markdown');
    expect(curl.headers.get('user-agent')).toBe('curl/');
    expect(chrome.headers.get('accept')).toBe('text/html');
    expect(chrome.headers.get('user-agent')).toBeNull();
  });

  test('Accept: text/markdown with a browser UA is markdown (explicit Accept wins)', () => {
    const classified = classifyGatewayRequest(req('https://anc.dev/', 'text/markdown', UA.browser));
    expect(classified.headers.get('accept')).toBe('text/markdown');
    expect(classified.headers.get('user-agent')).toBe('curl/');
  });

  test('header-less GET / is the HTML class (no-UA → HTML)', () => {
    const classified = classifyGatewayRequest(req('https://anc.dev/'));
    expect(classified.headers.get('accept')).toBe('text/html');
    expect(classified.headers.get('user-agent')).toBeNull();
  });

  test('GET /mcp is classified as a site page; the gateway never uses that classification', () => {
    // The protocol path skips the cached entrypoint, so this smash is unused.
    const json = classifyGatewayRequest(req('https://anc.dev/mcp', 'application/json'));
    const curl = classifyGatewayRequest(req('https://anc.dev/mcp', '*/*', UA.curl));
    expect(json.headers.get('accept')).toBe('text/html');
    expect(curl.headers.get('accept')).toBe('text/markdown');
  });

  test('the gateway leaves the request host alone', () => {
    const apex = classifyGatewayRequest(req('https://anc.dev/about', 'text/html', UA.browser));
    expect(new URL(apex.url).hostname).toBe('anc.dev');
    const staging = classifyGatewayRequest(
      req('https://agentnative-site-staging.example.workers.dev/about', 'text/html', UA.browser),
    );
    expect(new URL(staging.url).hostname).toBe('agentnative-site-staging.example.workers.dev');
  });

  test('POST /mcp does not smash Accept into the site-surface pair', () => {
    const post = classifyGatewayRequest(
      new Request('https://anc.dev/mcp', {
        method: 'POST',
        headers: { accept: 'application/json, text/event-stream' },
      }),
    );
    expect(post.headers.get('accept')).toBe('application/json, text/event-stream');
  });

  test('/api/score keeps inbound Accept q-values (not smashed to the HTML/markdown pair)', () => {
    const classified = classifyGatewayRequest(
      req('https://anc.dev/api/score', 'text/markdown;q=0.1, application/json;q=0.9'),
    );
    expect(classified.headers.get('accept')).toBe('text/markdown;q=0.1, application/json;q=0.9');
  });
});

describe('gateway dispatch — inner Cached is the fetch target', () => {
  test('ctx.exports.Cached.fetch receives the classified request', async () => {
    const seen: Request[] = [];
    const ctx = {
      exports: {
        Cached: {
          fetch(request: Request) {
            seen.push(request);
            return new Response('inner', { headers: { 'content-type': 'text/html' } });
          },
        },
      },
    } as unknown as ExecutionContext;
    const res = await worker.fetch(req('https://anc.dev/about', '*/*', UA.browser), makeEnv(), ctx);
    expect(await res.text()).toBe('inner');
    expect(seen).toHaveLength(1);
    expect(seen[0]?.headers.get('accept')).toBe('text/html');
    expect(seen[0]?.headers.get('user-agent')).toBeNull();
  });

  test('GET /mcp skips Cached.fetch and returns 405', async () => {
    const seen: string[] = [];
    const ctx = {
      exports: {
        Cached: {
          fetch(request: Request) {
            seen.push(request.headers.get('accept') ?? '');
            return new Response('inner', { headers: { 'content-type': 'text/html' } });
          },
        },
      },
    } as unknown as ExecutionContext;
    const json = await worker.fetch(req('https://anc.dev/mcp', 'application/json'), makeEnv(), ctx);
    const html = await worker.fetch(req('https://anc.dev/mcp', 'text/html', UA.browser), makeEnv(), ctx);
    expect(seen).toEqual([]);
    expect(json.status).toBe(405);
    expect(html.status).toBe(405);
    expect(json.headers.get('allow')).toBe('POST');
    expect(await json.text()).toContain('https://anc.dev/mcp-docs');
  });
});

// ---------------------------------------------------------------------------
// isStagingHost — the three-line guard.
// ---------------------------------------------------------------------------

describe('isStagingHost', () => {
  test('matches *.workers.dev', () => {
    expect(isStagingHost('agentnative-site.brett.workers.dev')).toBe(true);
    expect(isStagingHost('something.workers.dev')).toBe(true);
  });

  test('does not match production domain', () => {
    expect(isStagingHost('anc.dev')).toBe(false);
    expect(isStagingHost('localhost:8787')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Header policy (A8 + P4).
// ---------------------------------------------------------------------------

describe('applyHeaders — HTML branch', () => {
  test('/p3 HTML: Link rel=alternate + X-Llms-Txt + HIT-1d browser TTL', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/p3'),
      servedMarkdown: false,
      pathname: '/p3',
    });
    expect(res.headers.get('Link')).toBe('</p3.md>; rel="alternate"; type="text/markdown"');
    expect(res.headers.get('X-Llms-Txt')).toBe('/llms.txt');
    expect(res.headers.get('Vary')).toBe('Accept, User-Agent');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300, stale-while-revalidate=60');
    expect(res.headers.get('Cache-Control')).not.toContain('s-maxage');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=86400');
    expect(res.headers.get('Cache-Tag')).toBeNull();
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
  });

  // Negotiated HIT-1d uses CDN max-age=86400 without s-maxage on Cache-Control
  // so the custom-domain zone cache cannot store a Vary-stripped copy.
  // Homepage `/` is HIT-min (tested below), not this class.
  test('negotiated /about HTML is HIT-1d: Vary, no s-maxage, CDN 86400, not no-store', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/about'),
      servedMarkdown: false,
      pathname: '/about',
    });
    expect(res.headers.get('Vary')).toBe('Accept, User-Agent');
    expect(res.headers.get('Vary')?.toLowerCase()).not.toContain('accept-encoding');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300, stale-while-revalidate=60');
    expect(res.headers.get('Cache-Control')).not.toContain('s-maxage');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=86400');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).not.toBe('no-store');
    expect(res.headers.get('Cache-Tag')).toBeNull();
  });

  test('/ HTML: Link carries the twin alternate plus the machine-surface discovery rels', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/'),
      servedMarkdown: false,
      pathname: '/',
    });
    expect(res.headers.get('Link')).toBe(
      '</index.md>; rel="alternate"; type="text/markdown", ' +
        '</.well-known/api-catalog>; rel="api-catalog", ' +
        '</.well-known/mcp/server-card.json>; rel="service-desc"; type="application/json", ' +
        '</mcp/server-card>; rel="service-desc"; type="application/mcp-server-card+json", ' +
        '</.well-known/ard.json>; rel="ard"; type="application/ai-catalog+json", ' +
        '</mcp-skill>; rel="service-doc", ' +
        '</.well-known/ai.txt>; rel="service-meta"',
    );
  });

  test('/ HTML: Link names every MCP discovery document with its relation and type, SEP-1649 card first', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/'),
      servedMarkdown: false,
      pathname: '/',
    });
    const entries = (res.headers.get('Link') ?? '').split(', ');
    const documents = MCP_DISCOVERY_DOCUMENTS.map((d) => `<${d.path}>; rel="${d.rel}"; type="${d.type}"`);
    const positions = documents.map((entry) => entries.indexOf(entry));
    expect(positions.every((index) => index >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(documents[0]).toContain(SEP_1649_CARD_PATH);
  });
});

describe('applyHeaders — markdown branch', () => {
  test('/p3.md: Content-Type + X-Robots-Tag noindex + no Vary (path-keyed HIT-1d)', () => {
    const res = applyHeaders(new Response('md'), {
      request: req('https://anc.dev/p3.md'),
      servedMarkdown: true,
      pathname: '/p3.md',
    });
    expect(res.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(res.headers.get('Vary')).toBeNull();
    expect(res.headers.get('Link')).toBeNull();
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=86400');
    expect(res.headers.get('Cache-Control')).not.toContain('s-maxage');
    expect(res.headers.get('Cache-Tag')).toBeNull();
  });

  test('/about.md has no Vary and HIT-1d CDN TTL', () => {
    const res = applyHeaders(new Response('md'), {
      request: req('https://anc.dev/about.md'),
      servedMarkdown: true,
      pathname: '/about.md',
    });
    expect(res.headers.get('Vary')).toBeNull();
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=86400');
    expect(res.headers.get('Cache-Tag')).toBeNull();
  });

  test('negotiated /about markdown keeps Vary and does not send CDN no-store', () => {
    const res = applyHeaders(new Response('md'), {
      request: req('https://anc.dev/about'),
      servedMarkdown: true,
      pathname: '/about',
    });
    expect(res.headers.get('Vary')).toBe('Accept, User-Agent');
    expect(res.headers.get('Cache-Control')).not.toContain('s-maxage');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=86400');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).not.toBe('no-store');
  });
});

describe('applyHeaders — HIT-min live boards', () => {
  test('/ HTML is HIT-min: home tag, split TTL, Vary', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/'),
      servedMarkdown: false,
      pathname: '/',
    });
    expect(res.headers.get('Vary')).toBe('Accept, User-Agent');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=300');
    expect(res.headers.get('Cache-Tag')).toBe('home');
  });

  test('negotiated / markdown is HIT-min with Vary and the home tag', () => {
    const res = applyHeaders(new Response('md'), {
      request: req('https://anc.dev/'),
      servedMarkdown: true,
      pathname: '/',
    });
    expect(res.headers.get('Vary')).toBe('Accept, User-Agent');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=300');
    expect(res.headers.get('Cache-Tag')).toBe('home');
  });

  test('/index.md has no Vary and HIT-min home tag', () => {
    const res = applyHeaders(new Response('md'), {
      request: req('https://anc.dev/index.md'),
      servedMarkdown: true,
      pathname: '/index.md',
    });
    expect(res.headers.get('Vary')).toBeNull();
    expect(res.headers.get('Cache-Tag')).toBe('home');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=300');
  });

  test('/scorecards, its twin, and its lane and view queries share the homepage tag', () => {
    for (const url of [
      'https://anc.dev/scorecards',
      'https://anc.dev/scorecards.md',
      'https://anc.dev/scorecards?lane=web&view=all',
    ]) {
      const res = applyHeaders(new Response('board'), {
        request: req(url),
        servedMarkdown: url.endsWith('.md'),
        pathname: '/scorecards',
      });
      expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
      expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=300');
      expect(res.headers.get('Cache-Tag')).toBe('home');
    }
  });

  // The legacy /web board is served by its dispatch, which names its class;
  // the path itself carries no tag.
  test('/web.md with the served web tag is no-Vary HIT-min even when Link pathname is HTML-canonical /web', () => {
    const res = applyHeaders(new Response('md'), {
      request: req('https://anc.dev/web.md'),
      servedMarkdown: true,
      pathname: '/web',
      cache: { klass: 'hit-min', tag: 'web' },
    });
    expect(res.headers.get('Vary')).toBeNull();
    expect(res.headers.get('Cache-Tag')).toBe('web');
    expect(res.headers.get('Link')).toBeNull();
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=300');
  });

  test('/web?view=all and /web?view=curated carry the served web tag', () => {
    for (const url of ['https://anc.dev/web?view=all', 'https://anc.dev/web?view=curated']) {
      const res = applyHeaders(new Response('html'), {
        request: req(url),
        servedMarkdown: false,
        pathname: '/web',
        cache: { klass: 'hit-min', tag: 'web' },
      });
      expect(res.headers.get('Cache-Tag')).toBe('web');
      expect(res.headers.get('Vary')).toBe('Accept, User-Agent');
    }
  });

  test('a legacy /web/<domain> path without a served class is untagged HIT-1d', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/web/example.com'),
      servedMarkdown: false,
      pathname: '/web/example.com',
    });
    expect(res.headers.get('Cache-Tag')).toBeNull();
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=86400');
  });
});

describe('applyHeaders — cache class served by the result route', () => {
  const web = (representation: 'html' | 'md' | 'json') =>
    resultCacheClass({ curated: false, lane: 'web', target: 'anc.dev', representation });
  const curated = (representation: 'html' | 'md' | 'json') =>
    resultCacheClass({ curated: true, lane: 'cli', target: 'ripgrep', representation });

  test('a website result is HIT-min under web:<host> in every representation', () => {
    const html = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/score/anc.dev'),
      servedMarkdown: false,
      pathname: '/score/anc.dev',
      cache: web('html'),
    });
    expect(html.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(html.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=300');
    expect(html.headers.get('Cache-Tag')).toBe('web:anc.dev');
    expect(html.headers.get('Vary')).toBe('Accept, User-Agent');

    const md = applyHeaders(new Response('md'), {
      request: req('https://anc.dev/score/anc.dev/md'),
      servedMarkdown: true,
      pathname: '/score/anc.dev',
      cache: web('md'),
    });
    expect(md.headers.get('Cache-Tag')).toBe('web:anc.dev');
    expect(md.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=300');
    expect(md.headers.get('Vary')).toBeNull();

    const json = applyHeaders(new Response('{}'), {
      request: req('https://anc.dev/score/anc.dev/json'),
      servedMarkdown: false,
      servedJson: true,
      pathname: '/score/anc.dev',
      cache: web('json'),
    });
    expect(json.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(json.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=300');
    expect(json.headers.get('Cache-Tag')).toBe('web:anc.dev');
    expect(json.headers.get('Vary')).toBeNull();
  });

  test('a live binary carries cli:<binary> and a branch run cli:<owner>/<repo>@<branch>', () => {
    expect(resultCacheClass({ curated: false, lane: 'cli', target: 'ouch', representation: 'json' })).toEqual({
      klass: 'hit-min',
      tag: 'cli:ouch',
    });
    expect(resultCacheClass({ curated: false, lane: 'cli', target: 'o/r@feature', representation: 'html' })).toEqual({
      klass: 'hit-min',
      tag: 'cli:o/r@feature',
    });
    const res = applyHeaders(new Response('{}'), {
      request: req('https://anc.dev/score/ouch/json'),
      servedMarkdown: false,
      servedJson: true,
      pathname: '/score/ouch',
      cache: { klass: 'hit-min', tag: 'cli:ouch' },
    });
    expect(res.headers.get('Cache-Tag')).toBe('cli:ouch');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
  });

  test('a curated slug is HIT-1d under cli:<slug> and its build-emitted JSON is the path-keyed short class with no tag', () => {
    expect(curated('html')).toEqual({ klass: 'hit-1d', tag: 'cli:ripgrep' });
    expect(curated('md')).toEqual({ klass: 'hit-1d', tag: 'cli:ripgrep' });
    expect(curated('json')).toEqual({ klass: 'short' });
    const html = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/score/ripgrep'),
      servedMarkdown: false,
      pathname: '/score/ripgrep',
      cache: curated('html'),
    });
    expect(html.headers.get('Cache-Control')).toBe('public, max-age=300, stale-while-revalidate=60');
    expect(html.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=86400');
    expect(html.headers.get('Cache-Tag')).toBe('cli:ripgrep');
    const json = applyHeaders(new Response('{}'), {
      request: req('https://anc.dev/score/ripgrep/json'),
      servedMarkdown: false,
      servedJson: true,
      pathname: '/score/ripgrep',
      cache: curated('json'),
    });
    expect(json.headers.get('Cache-Control')).toBe('public, max-age=300, s-maxage=86400, stale-while-revalidate=60');
    expect(json.headers.get('Cloudflare-CDN-Cache-Control')).toBeNull();
    expect(json.headers.get('Cache-Tag')).toBeNull();
  });

  test('a 4xx or 5xx is MISS and untagged even when the route named a class', () => {
    for (const status of [404, 503]) {
      const res = applyHeaders(new Response('nope', { status }), {
        request: req('https://anc.dev/score/anc.dev/json'),
        servedMarkdown: false,
        servedJson: true,
        pathname: '/score/anc.dev',
        cache: web('json'),
      });
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('no-store');
      expect(res.headers.get('Cache-Tag')).toBeNull();
    }
  });

  test('a served MISS class makes a 200 uncacheable and drops the tag', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/score/anc.dev?v=123'),
      servedMarkdown: false,
      pathname: '/score/anc.dev',
      cache: { klass: 'miss' },
    });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Cache-Tag')).toBeNull();
  });

  // The path-keyed class is the only one carrying s-maxage, and a bare
  // result path negotiates, so serving it there would let a zone HIT store
  // the response without Vary.
  test('a served short class on a negotiable path demotes to HIT-1d; a pinned one keeps it', () => {
    const negotiable = applyHeaders(new Response('{}'), {
      request: req('https://anc.dev/score/ripgrep', 'application/json'),
      servedMarkdown: false,
      servedJson: true,
      pathname: '/score/ripgrep',
      cache: { klass: 'short' },
    });
    expect(negotiable.headers.get('Cache-Control')).toBe('public, max-age=300, stale-while-revalidate=60');
    expect(negotiable.headers.get('Cache-Control')).not.toContain('s-maxage');
    expect(negotiable.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=86400');

    const pinned = applyHeaders(new Response('{}'), {
      request: req('https://anc.dev/score/ripgrep/json'),
      servedMarkdown: false,
      servedJson: true,
      pathname: '/score/ripgrep',
      cache: { klass: 'short' },
    });
    expect(pinned.headers.get('Cache-Control')).toBe('public, max-age=300, s-maxage=86400, stale-while-revalidate=60');
    expect(pinned.headers.get('Cloudflare-CDN-Cache-Control')).toBeNull();
  });
});

describe('applyHeaders — Link alternates on result pages', () => {
  const MD = '</score/anc.dev/md>; rel="alternate"; type="text/markdown"';
  const JSON_ALT = '</score/anc.dev/json>; rel="alternate"; type="application/json"';

  test('the HTML page and both markdown forms carry the twin and the JSON alternate', () => {
    const html = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/score/anc.dev'),
      servedMarkdown: false,
      pathname: '/score/anc.dev',
    });
    expect(html.headers.get('Link')).toBe(`${MD}, ${JSON_ALT}`);
    const negotiated = applyHeaders(new Response('md'), {
      request: req('https://anc.dev/score/anc.dev'),
      servedMarkdown: true,
      pathname: '/score/anc.dev',
    });
    expect(negotiated.headers.get('Link')).toBe(`${MD}, ${JSON_ALT}`);
    expect(negotiated.headers.get('Vary')).toBe('Accept, User-Agent');
    const pinned = applyHeaders(new Response('md'), {
      request: req('https://anc.dev/score/anc.dev/md'),
      servedMarkdown: true,
      pathname: '/score/anc.dev',
    });
    expect(pinned.headers.get('Link')).toBe(`${MD}, ${JSON_ALT}`);
    expect(pinned.headers.get('Vary')).toBeNull();
  });

  test('the JSON representation carries no Link and no Vary', () => {
    const res = applyHeaders(new Response('{}', { headers: { Link: '</stale>; rel="alternate"' } }), {
      request: req('https://anc.dev/score/anc.dev/json'),
      servedMarkdown: false,
      servedJson: true,
      pathname: '/score/anc.dev',
    });
    expect(res.headers.get('Link')).toBeNull();
    expect(res.headers.get('Vary')).toBeNull();
  });

  test('a page outside the result namespace keeps the single markdown alternate and no Link on its twin', () => {
    const html = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/about'),
      servedMarkdown: false,
      pathname: '/about',
    });
    expect(html.headers.get('Link')).toBe('</about.md>; rel="alternate"; type="text/markdown"');
    const md = applyHeaders(new Response('md'), {
      request: req('https://anc.dev/about.md'),
      servedMarkdown: true,
      pathname: '/about.md',
    });
    expect(md.headers.get('Link')).toBeNull();
  });
});

describe('applyHeaders — MISS class', () => {
  test('Worker 404 is no-store and untagged', () => {
    const res = applyHeaders(new Response('missing', { status: 404 }), {
      request: req('https://anc.dev/anc-web-audit-no-such-page'),
      servedMarkdown: false,
      pathname: '/anc-web-audit-no-such-page',
    });
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('no-store');
    expect(res.headers.get('Cache-Tag')).toBeNull();
  });

  test('Worker 5xx is no-store and untagged so it cannot become a skip-Worker HIT', () => {
    const res = applyHeaders(new Response('boom', { status: 500 }), {
      request: req('https://anc.dev/about'),
      servedMarkdown: false,
      pathname: '/about',
    });
    expect(res.status).toBe(500);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBe('no-store');
    expect(res.headers.get('Cache-Tag')).toBeNull();
  });

  test('pre-audit /web/<domain> 404 is no-store and untagged so the first audit is visible', () => {
    const res = applyHeaders(new Response('not audited', { status: 404 }), {
      request: req('https://anc.dev/web/never-audited.dev'),
      servedMarkdown: false,
      pathname: '/web/never-audited.dev',
      cache: { klass: 'hit-min', tag: 'web:never-audited.dev' },
    });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Cache-Tag')).toBeNull();
  });

  test('/scoring with a target and /scoring.md are MISS on 200', () => {
    const page = applyHeaders(new Response('progress'), {
      request: req('https://anc.dev/scoring?target=ripgrep'),
      servedMarkdown: false,
      pathname: '/scoring',
    });
    expect(page.headers.get('Cache-Control')).toBe('no-store');
    expect(page.headers.get('Cloudflare-CDN-Cache-Control')).toBe('no-store');
    expect(page.headers.get('Cache-Tag')).toBeNull();
    const twin = applyHeaders(new Response('progress'), {
      request: req('https://anc.dev/scoring.md'),
      servedMarkdown: true,
      pathname: '/scoring.md',
    });
    expect(twin.headers.get('Cache-Control')).toBe('no-store');
    expect(twin.headers.get('Cloudflare-CDN-Cache-Control')).toBe('no-store');
  });
});

describe('applyHeaders — /audit prefill demotion', () => {
  test('/audit with a query is HIT-min with no tag; bare /audit stays HIT-1d', () => {
    const prefilled = applyHeaders(new Response('form'), {
      request: req('https://anc.dev/audit?lane=web&target=example.com'),
      servedMarkdown: false,
      pathname: '/audit',
    });
    expect(prefilled.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(prefilled.headers.get('Cache-Control')).not.toContain('s-maxage');
    expect(prefilled.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=300');
    expect(prefilled.headers.get('Cache-Tag')).toBeNull();
    expect(prefilled.headers.get('Vary')).toBe('Accept, User-Agent');
    const bare = applyHeaders(new Response('form'), {
      request: req('https://anc.dev/audit'),
      servedMarkdown: false,
      pathname: '/audit',
    });
    expect(bare.headers.get('Cache-Control')).toBe('public, max-age=300, stale-while-revalidate=60');
    expect(bare.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=86400');
    expect(bare.headers.get('Cache-Tag')).toBeNull();
  });
});

describe('applyHeaders — untwinned source (.txt / .xml)', () => {
  test('/llms.txt keeps upstream text/plain, edge TTL, and no HTML/markdown chrome', () => {
    const res = applyHeaders(new Response('# index\n', { headers: { 'Content-Type': 'text/plain' } }), {
      request: req('https://anc.dev/llms.txt', '*/*', UA.curl),
      servedMarkdown: false,
      pathname: '/llms.txt',
    });
    expect(res.headers.get('Content-Type')).toBe('text/plain');
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=86400');
    expect(res.headers.get('Vary')).toBeNull();
    expect(res.headers.get('Link')).toBeNull();
    expect(res.headers.get('X-Llms-Txt')).toBeNull();
    expect(res.headers.get('Content-Security-Policy')).toBeNull();
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBeNull();
  });
});

describe('applyHeaders — JSON branch (skill-distribution)', () => {
  test('/skill.json: application/json + CORS + noindex + short cache + no Link', () => {
    const res = applyHeaders(new Response('{}'), {
      request: req('https://anc.dev/skill.json'),
      servedMarkdown: false,
      pathname: '/skill.json',
    });
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(res.headers.get('Cache-Control')).toContain('stale-while-revalidate=60');
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=86400');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBeNull();
    expect(res.headers.get('Vary')).toBeNull();
    // No markdown-twin advertisement on JSON paths.
    expect(res.headers.get('Link')).toBeNull();
    expect(res.headers.get('X-Llms-Txt')).toBeNull();
  });

  test('synthetic /foo.json also matches the JSON-extension branch (forward-compat for any /<slug>.json)', () => {
    const res = applyHeaders(new Response('{}'), {
      request: req('https://anc.dev/foo.json'),
      servedMarkdown: false,
      pathname: '/foo.json',
    });
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  test('non-.json path keeps HTML-branch headers (Link rel=alternate present)', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/installer'),
      servedMarkdown: false,
      pathname: '/installer',
    });
    expect(res.headers.get('Content-Type')).not.toBe('application/json; charset=utf-8');
    expect(res.headers.get('Link')).toContain('rel="alternate"');
  });
});

describe('applyHeaders — SVG branch (badge surface)', () => {
  test('/badge/<tool>.svg: image/svg+xml + CORS + short cache + no noindex + no Link', () => {
    const res = applyHeaders(new Response('<svg></svg>'), {
      request: req('https://anc.dev/badge/rg.svg'),
      servedMarkdown: false,
      pathname: '/badge/rg.svg',
    });
    expect(res.headers.get('Content-Type')).toBe('image/svg+xml; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Cache-Control')).toContain('stale-while-revalidate=60');
    // SVGs are public-by-default — no noindex (production hosts; staging
    // gets noindex via the .workers.dev guard regardless of branch).
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
    // No markdown-twin advertisement on SVG paths.
    expect(res.headers.get('Link')).toBeNull();
    expect(res.headers.get('X-Llms-Txt')).toBeNull();
  });

  test('badge SVG on staging (.workers.dev) still gets noindex via the staging guard', () => {
    const res = applyHeaders(new Response('<svg></svg>'), {
      request: req('https://agentnative-site-staging.workers.dev/badge/rg.svg'),
      servedMarkdown: false,
      pathname: '/badge/rg.svg',
    });
    expect(res.headers.get('Content-Type')).toBe('image/svg+xml; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  test('non-.svg path does not get the SVG content-type', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/badge'),
      servedMarkdown: false,
      pathname: '/badge',
    });
    expect(res.headers.get('Content-Type')).not.toBe('image/svg+xml; charset=utf-8');
    expect(res.headers.get('Link')).toContain('rel="alternate"');
  });
});

describe('applyHeaders — hashed assets', () => {
  test('/fonts/* gets immutable cache', () => {
    const res = applyHeaders(new Response('woff2'), {
      request: req('https://anc.dev/fonts/uncut-sans-variable.woff2'),
      servedMarkdown: false,
      pathname: '/fonts/uncut-sans-variable.woff2',
    });
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });

  test('the content-hashed social card gets immutable cache', () => {
    const res = applyHeaders(new Response('png'), {
      request: req(`https://anc.dev${SITE_OG_IMAGE_VERSIONED_PATH}`),
      servedMarkdown: false,
      pathname: SITE_OG_IMAGE_VERSIONED_PATH,
    });
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });
});

describe('applyHeaders — staging-host guard (locked decision #4)', () => {
  test('HTML on .workers.dev gets X-Robots-Tag: noindex', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://agentnative-site.brett.workers.dev/p3'),
      servedMarkdown: false,
      pathname: '/p3',
    });
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    // Link + X-Llms-Txt still present on HTML.
    expect(res.headers.get('Link')).toContain('rel="alternate"');
  });

  test('fonts on .workers.dev still immutable-cached AND noindex', () => {
    const res = applyHeaders(new Response('woff2'), {
      request: req('https://agentnative-site.brett.workers.dev/fonts/uncut-sans-variable.woff2'),
      servedMarkdown: false,
      pathname: '/fonts/uncut-sans-variable.woff2',
    });
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });

  test('production host does NOT get noindex on HTML', () => {
    const res = applyHeaders(new Response('html'), {
      request: req('https://anc.dev/p3'),
      servedMarkdown: false,
      pathname: '/p3',
    });
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// End-to-end handler: asset-lookup rewrite for the markdown branch.
// ---------------------------------------------------------------------------

describe('worker.fetch — CN rewrite + asset lookup', () => {
  test('/p3 no Accept → fetches /p3 (HTML, auto-trailing-slash resolves to p3.html)', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://anc.dev/p3'), env, {} as ExecutionContext);
    expect(res.headers.get('X-Echo-Path')).toBe('/p3');
    expect(res.headers.get('Link')).toContain('</p3.md>');
  });

  test('/p3 with Accept: text/markdown → fetches /p3.md (rewritten)', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://anc.dev/p3', 'text/markdown'), env, {} as ExecutionContext);
    expect(res.headers.get('X-Echo-Path')).toBe('/p3.md');
    expect(res.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  test('/p3.md any Accept → fetches /p3.md (suffix wins)', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://anc.dev/p3.md', 'text/html'), env, {} as ExecutionContext);
    expect(res.headers.get('X-Echo-Path')).toBe('/p3.md');
    expect(res.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
  });

  test('/ with Accept: text/markdown → fetches /index.md', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://anc.dev/', 'text/markdown'), env, {} as ExecutionContext);
    expect(res.headers.get('X-Echo-Path')).toBe('/index.md');
  });

  test('/ with */* + curl UA → fetches /index.md (bare `curl anc.dev`)', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://anc.dev/', '*/*', UA.curl), env, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Echo-Path')).toBe('/index.md');
    expect(res.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('Vary')).toBe('Accept, User-Agent');
  });

  // Regression: markdown-UA rewrite used to look up /llms.txt.md and 404.
  // Bare `curl /llms.txt` must return the file as text/plain; `curl /` still
  // negotiates the homepage twin (test above).
  test('/llms.txt with */* + curl UA is 200 text/plain, not a rewritten 404', async () => {
    const env = makeEnv({ '/llms.txt': '# The agent-native standard\n' }, { notFoundUnlessListed: true });
    const res = await worker.fetch(req('https://anc.dev/llms.txt', '*/*', UA.curl), env, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Echo-Path')).toBe('/llms.txt');
    expect(res.headers.get('Content-Type')).toBe('text/plain');
    expect(res.headers.get('Content-Type')).not.toContain('markdown');
    expect(await res.text()).toContain('# The agent-native standard');
    expect(res.headers.get('Content-Security-Policy')).toBeNull();
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=86400');
  });

  test('/robots.txt and /sitemap.xml skip the markdown twin rewrite', async () => {
    const env = makeEnv(
      { '/robots.txt': 'User-agent: *\n', '/sitemap.xml': '<urlset/>' },
      { notFoundUnlessListed: true },
    );
    const robots = await worker.fetch(req('https://anc.dev/robots.txt', '*/*', UA.curl), env, {} as ExecutionContext);
    const sitemap = await worker.fetch(req('https://anc.dev/sitemap.xml', '*/*', UA.curl), env, {} as ExecutionContext);
    expect(robots.status).toBe(200);
    expect(robots.headers.get('X-Echo-Path')).toBe('/robots.txt');
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers.get('X-Echo-Path')).toBe('/sitemap.xml');
  });

  test('/ with */* + browser UA → HTML branch (fetches /)', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://anc.dev/', '*/*', UA.browser), env, {} as ExecutionContext);
    expect(res.headers.get('X-Echo-Path')).toBe('/');
  });

  test('/p3 with Accept: text/html,text/markdown;q=0.9 → HTML branch', async () => {
    const env = makeEnv();
    const res = await worker.fetch(
      req('https://anc.dev/p3', 'text/html,text/markdown;q=0.9'),
      env,
      {} as ExecutionContext,
    );
    expect(res.headers.get('X-Echo-Path')).toBe('/p3');
  });

  test('/p3 with */* → HTML branch', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://anc.dev/p3', '*/*'), env, {} as ExecutionContext);
    expect(res.headers.get('X-Echo-Path')).toBe('/p3');
  });

  test('/p3 with malformed Accept → HTML branch', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://anc.dev/p3', 'garbage,,,;;;'), env, {} as ExecutionContext);
    expect(res.headers.get('X-Echo-Path')).toBe('/p3');
  });

  test('staging .workers.dev: HTML branch still adds noindex', async () => {
    const env = makeEnv();
    const res = await worker.fetch(req('https://agentnative-site.brett.workers.dev/p3'), env, {} as ExecutionContext);
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(res.headers.get('Link')).toContain('</p3.md>');
  });

  test('/skill.json with Accept: text/markdown returns the JSON, not a 404 from CN rewrite', async () => {
    const env = makeEnv({ '/skill.json': '{"schema_version":1}' });
    const res = await worker.fetch(req('https://anc.dev/skill.json', 'text/markdown'), env, {} as ExecutionContext);
    // CN rewrite must skip .json paths so the asset lookup stays on /skill.json.
    expect(res.headers.get('X-Echo-Path')).toBe('/skill.json');
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(await res.text()).toBe('{"schema_version":1}');
  });

  test('/skill.json no Accept header: JSON branch headers applied', async () => {
    const env = makeEnv({ '/skill.json': '{}' });
    const res = await worker.fetch(req('https://anc.dev/skill.json'), env, {} as ExecutionContext);
    expect(res.headers.get('X-Echo-Path')).toBe('/skill.json');
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('skill package files', () => {
  const ARCHIVE = skillArchivePath('0.6.0');
  const POINTER = SKILL_VERSION_POINTER_PATH;
  const BYTES = '\u001f\u008bgzip bytes';

  function stamped(path: string) {
    return applyHeaders(new Response('x'), {
      request: req(`https://anc.dev${path}`),
      servedMarkdown: false,
      pathname: path,
    });
  }

  test('the archive: gzip type, no Content-Encoding, CORS, noindex, immutable, no twin headers', () => {
    const res = stamped(ARCHIVE);
    expect(res.headers.get('Content-Type')).toBe('application/gzip');
    expect(res.headers.get('Content-Encoding')).toBeNull();
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(res.headers.get('Link')).toBeNull();
    expect(res.headers.get('X-Llms-Txt')).toBeNull();
    expect(res.headers.get('Vary')).toBeNull();
    expect(res.headers.get('Content-Security-Policy')).toBeNull();
  });

  test('a Content-Encoding the asset layer set is removed from the archive', () => {
    const res = applyHeaders(new Response('x', { headers: { 'Content-Encoding': 'gzip' } }), {
      request: req(`https://anc.dev${ARCHIVE}`),
      servedMarkdown: false,
      pathname: ARCHIVE,
    });
    expect(res.headers.get('Content-Encoding')).toBeNull();
  });

  test('an archive path that answers 404 keeps the asset layer content type and is not cached as immutable', () => {
    const res = applyHeaders(new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/html' } }), {
      request: req(`https://anc.dev${skillArchivePath('9.9.9')}`),
      servedMarkdown: false,
      pathname: skillArchivePath('9.9.9'),
    });
    expect(res.headers.get('Content-Type')).toBe('text/html');
    expect(res.headers.get('Cache-Control')).not.toContain('immutable');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  test('the version pointer: plain text, short cache, CORS, noindex, no twin headers', () => {
    const res = stamped(POINTER);
    expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=86400');
    expect(res.headers.get('Cache-Control')).toContain('stale-while-revalidate=60');
    expect(res.headers.get('Cloudflare-CDN-Cache-Control')).toBeNull();
    expect(res.headers.get('Link')).toBeNull();
    expect(res.headers.get('X-Llms-Txt')).toBeNull();
    expect(res.headers.get('Vary')).toBeNull();
  });

  test('both paths are pinned to one representation', () => {
    expect(isRepresentationPinned(ARCHIVE)).toBe(true);
    expect(isRepresentationPinned(POINTER)).toBe(true);
  });

  test.each([
    ['no Accept header', undefined, undefined],
    ['Accept: */* from curl', '*/*', UA.curl],
    ['Accept: text/markdown', 'text/markdown', undefined],
    ['an agent User-Agent', undefined, UA.claudeUser],
  ])('the archive answers its own bytes under %s', async (_label, accept, ua) => {
    const env = makeEnv({ [ARCHIVE]: BYTES });
    const res = await worker.fetch(req(`https://anc.dev${ARCHIVE}`, accept, ua), env, {} as ExecutionContext);
    expect(res.headers.get('X-Echo-Path')).toBe(ARCHIVE);
    expect(res.headers.get('Content-Type')).toBe('application/gzip');
    expect(await res.text()).toBe(BYTES);
  });

  test.each([
    ['no Accept header', undefined, undefined],
    ['Accept: */* from curl', '*/*', UA.curl],
    ['Accept: text/markdown', 'text/markdown', undefined],
    ['an agent User-Agent', undefined, UA.claudeUser],
  ])('the version pointer answers its own bytes as text/plain under %s', async (_label, accept, ua) => {
    const env = makeEnv({ [POINTER]: '0.6.0\n' });
    const res = await worker.fetch(req(`https://anc.dev${POINTER}`, accept, ua), env, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Echo-Path')).toBe(POINTER);
    expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=86400');
    expect(await res.text()).toBe('0.6.0\n');
  });

  test('HEAD on the archive carries the same headers', async () => {
    const env = makeEnv({ [ARCHIVE]: BYTES });
    const res = await worker.fetch(
      new Request(`https://anc.dev${ARCHIVE}`, { method: 'HEAD' }),
      env,
      {} as ExecutionContext,
    );
    expect(res.headers.get('Content-Type')).toBe('application/gzip');
    expect(res.headers.get('Content-Encoding')).toBeNull();
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });

  test('a version with no archive answers 404', async () => {
    const env = makeEnv({}, { notFoundUnlessListed: true });
    const res = await worker.fetch(req(`https://anc.dev${skillArchivePath('9.9.9')}`), env, {} as ExecutionContext);
    expect(res.status).toBe(404);
  });
});

describe('the demo video is one representation', () => {
  const VIDEO = '/media/anc-mcp-demo.mp4';

  test('the path is pinned', () => {
    expect(isRepresentationPinned(VIDEO)).toBe(true);
  });

  test.each([
    ['no Accept header from curl', undefined, UA.curl],
    ['Accept: */* from curl', '*/*', UA.curl],
    ['Accept: */* from python-requests', '*/*', 'python-requests/2.32.3'],
    ['Accept: text/markdown', 'text/markdown', undefined],
  ])('answers the video, not a twin or the 404 page, under %s', async (_label, accept, ua) => {
    const env = makeEnv({ [VIDEO]: 'mp4-bytes' }, { notFoundUnlessListed: true });
    const res = await worker.fetch(req(`https://anc.dev${VIDEO}`, accept, ua), env, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Echo-Path')).toBe(VIDEO);
    expect(res.headers.get('Content-Type')).toBe('video/mp4');
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=86400');
    expect(res.headers.get('Vary')).toBeNull();
    expect(await res.text()).toBe('mp4-bytes');
  });
});

describe('byte ranges on the demo video', () => {
  const VIDEO = '/media/anc-mcp-demo.mp4';
  const BYTES = '0123456789';
  const fetchVideo = (headers: Record<string, string>, method = 'GET', path = VIDEO) =>
    worker.fetch(
      new Request(`https://anc.dev${path}`, { method, headers }),
      makeEnv({ [path]: BYTES }),
      {} as ExecutionContext,
    );

  test.each([
    ['bytes=0-1', 'bytes 0-1/10', '01'],
    ['bytes=4-', 'bytes 4-9/10', '456789'],
    ['bytes=-3', 'bytes 7-9/10', '789'],
    ['bytes=8-100', 'bytes 8-9/10', '89'],
    ['bytes=-100', 'bytes 0-9/10', BYTES],
  ])('%s answers 206 with that slice', async (range, contentRange, slice) => {
    const res = await fetchVideo({ Range: range });
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe(contentRange);
    expect(res.headers.get('Content-Length')).toBe(String(slice.length));
    expect(res.headers.get('Accept-Ranges')).toBe('bytes');
    expect(res.headers.get('Content-Type')).toBe('video/mp4');
    expect(await res.text()).toBe(slice);
  });

  test.each(['bytes=10-', 'bytes=12-14', 'bytes=-0'])('%s cannot be satisfied and answers 416', async (range) => {
    const res = await fetchVideo({ Range: range });
    expect(res.status).toBe(416);
    expect(res.headers.get('Content-Range')).toBe('bytes */10');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.text()).toBe('');
  });

  test.each<[string, Record<string, string>]>([
    ['no Range header', {}],
    ['two ranges', { Range: 'bytes=0-1,4-5' }],
    ['an If-Range header', { Range: 'bytes=0-1', 'If-Range': '"etag"' }],
    ['a reversed range', { Range: 'bytes=5-2' }],
    ['an empty range', { Range: 'bytes=-' }],
    ['another unit', { Range: 'items=0-1' }],
  ])('%s answers the whole file and advertises ranges', async (_label, headers) => {
    const res = await fetchVideo(headers);
    expect(res.status).toBe(200);
    expect(res.headers.get('Accept-Ranges')).toBe('bytes');
    expect(res.headers.get('Content-Range')).toBeNull();
    expect(await res.text()).toBe(BYTES);
  });

  test('HEAD advertises ranges and ignores Range', async () => {
    const res = await fetchVideo({ Range: 'bytes=0-1' }, 'HEAD');
    expect(res.status).toBe(200);
    expect(res.headers.get('Accept-Ranges')).toBe('bytes');
    expect(res.headers.get('Content-Length')).toBe(String(BYTES.length));
    expect(res.headers.get('Content-Range')).toBeNull();
    expect(await res.text()).toBe('');
  });

  test('a missing video keeps its 404 and offers no ranges', async () => {
    const res = await worker.fetch(
      new Request(`https://anc.dev${VIDEO}`, { headers: { Range: 'bytes=0-1' } }),
      makeEnv({}, { notFoundUnlessListed: true }),
      {} as ExecutionContext,
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('Accept-Ranges')).toBeNull();
  });

  test('a file outside /media/ ignores Range', async () => {
    const res = await fetchVideo({ Range: 'bytes=0-1' }, 'GET', '/og-image.png');
    expect(res.status).toBe(200);
    expect(res.headers.get('Accept-Ranges')).toBeNull();
    expect(await res.text()).toBe(BYTES);
  });
});

// ---------------------------------------------------------------------------
// Shared negotiation predicate. The CN rewrite and the Vary writer must
// classify the same path set; expectations derive from the exported
// predicate rather than a duplicated path list so a drift in either layer
// fails here.
// ---------------------------------------------------------------------------

describe('negotiation predicate — CN rewrite and applyHeaders agree', () => {
  // A prior test in the same isolate can cache a real registry index. With
  // that cache warm, /badge/rg.svg redirects before the asset lookup.
  beforeEach(() => {
    _resetRegistryIndexCache();
  });
  const paths = [
    '/p3',
    '/about',
    '/p3.md',
    '/skill.json',
    '/badge/rg.svg',
    '/llms.txt',
    '/robots.txt',
    '/sitemap.xml',
    '/og-image.png',
    SITE_OG_IMAGE_VERSIONED_PATH,
    '/fonts/uncut-sans-variable.woff2',
  ];

  test('applyHeaders stamps Vary exactly on the paths the predicate leaves negotiable', () => {
    for (const path of paths) {
      const res = applyHeaders(new Response('body'), {
        request: req(`https://anc.dev${path}`),
        servedMarkdown: path.endsWith('.md'),
        pathname: path,
      });
      expect(`${path} vary=${res.headers.get('Vary') !== null}`).toBe(`${path} vary=${!isRepresentationPinned(path)}`);
    }
  });

  test('the CN rewrite negotiates exactly the paths the predicate leaves negotiable', async () => {
    const env = makeEnv();
    for (const path of paths) {
      const res = await worker.fetch(req(`https://anc.dev${path}`, 'text/markdown'), env, {} as ExecutionContext);
      const expected = isRepresentationPinned(path) ? path : `${path}.md`;
      expect(`${path} → ${res.headers.get('X-Echo-Path')}`).toBe(`${path} → ${expected}`);
    }
  });
});

// ---------------------------------------------------------------------------
// Agent-readiness discovery surfaces. Worker tests cover descriptor aliases
// (all paths serve the same /.well-known/mcp body).
// ---------------------------------------------------------------------------

describe('worker.fetch — agent-readiness discovery surfaces', () => {
  test('GET /.well-known/api-catalog → application/linkset+json + CORS + noindex', async () => {
    const env = makeEnv({ '/.well-known/api-catalog': '{"linkset":[]}' });
    const res = await worker.fetch(req('https://anc.dev/.well-known/api-catalog'), env, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/linkset+json; charset=utf-8');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    const body = JSON.parse(await res.text()) as { linkset: unknown[] };
    expect(body.linkset).toEqual([]);
  });

  test('GET /.well-known/mcp pointer alias 301s to the canonical server card', async () => {
    const seed = JSON.stringify({
      mcp_endpoint: 'https://anc.dev/mcp',
      url: 'https://anc.dev/mcp',
      documentation: 'https://anc.dev/mcp-skill.md',
      transport: { type: 'streamable-http', endpoint: 'https://anc.dev/mcp' },
    });
    const env = makeEnv({ '/_internal/mcp-server-card.json': seed });
    const canonical = await worker.fetch(
      req('https://staging.example/.well-known/mcp/server-card.json'),
      env,
      {} as ExecutionContext,
    );
    const alias = await worker.fetch(req('https://staging.example/.well-known/mcp'), env, {} as ExecutionContext);
    expect(canonical.status).toBe(200);
    expect(alias.status).toBe(301);
    expect(alias.headers.get('Location')).toBe('https://staging.example/.well-known/mcp/server-card.json');
  });

  test('GET /mcp.json alias 301s to the canonical server card', async () => {
    const env = makeEnv();
    const alias = await worker.fetch(req('https://staging.example/mcp.json'), env, {} as ExecutionContext);
    expect(alias.status).toBe(301);
    expect(alias.headers.get('Location')).toBe('https://staging.example/.well-known/mcp/server-card.json');
  });

  test('GET /.well-known/agent-skills/index.json → application/json', async () => {
    const env = makeEnv({ '/.well-known/agent-skills/index.json': '{"skills":[]}' });
    const res = await worker.fetch(
      req('https://anc.dev/.well-known/agent-skills/index.json'),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(await res.text()).toBe('{"skills":[]}');
  });
});

// ---------------------------------------------------------------------------
// /api/score routing (plan U5). The handler's own behavior is covered by
// tests/score-handler.test.ts; these tests confirm:
//   1. /api/score requests are intercepted BEFORE the asset call (the stub
//      ASSETS fetcher is never reached for /api/score*).
//   2. Asset-first invariant for every other path is preserved.
//   3. q-value content negotiation works on the /api/score* surface.
//      Plan-required test: `text/markdown;q=0.1, application/json;q=0.9`
//      must resolve to JSON, not markdown — guards against substring-
//      match regressions per the `accept-header-q-value` learning.
// ---------------------------------------------------------------------------

describe('worker.fetch — asset-first invariant', () => {
  beforeEach(() => {
    _resetIndexCache();
  });

  test('asset-first invariant: /scorecards/ripgrep still proxies to env.ASSETS', async () => {
    const env = makeEnv({ '/scorecards/ripgrep': 'scorecard html' });
    const res = await worker.fetch(req('https://anc.dev/scorecards/ripgrep'), env, {} as ExecutionContext);
    expect(res.headers.get('X-Echo-Path')).toBe('/scorecards/ripgrep');
  });
});

// R20 with one carve-out: a retired path that had an exact destination on the
// new funnel redirects, and everything else the funnel retired is a 404. A
// redirect to an approximation would be worse than a clear miss, so the table
// in the route module is the whole allowance.
describe('worker.fetch — retired paths', () => {
  beforeEach(() => {
    _resetIndexCache();
  });

  test('the retired entry page 301s to the audit page with its lane, and its twin to the twin', async () => {
    const env = makeEnv({});
    for (const [from, to] of Object.entries(RETIRED_REDIRECTS)) {
      const res = await worker.fetch(req(`https://anc.dev${from}`), env, {} as ExecutionContext);
      expect({ from, status: res.status, location: res.headers.get('location') }).toEqual({
        from,
        status: 301,
        location: to,
      });
      expect(res.headers.get('cache-control')).toBe('public, max-age=300');
    }
  });

  // Every website result path redirects, not a listed set: the host is in the
  // URL, so the rule resolves by shape and covers any domain that was ever
  // audited. A host that differs from its canonical form only in case lands on
  // the canonical result in one hop rather than chaining a second 301.
  test('a website result path redirects to its result, twin and any host included', async () => {
    const env = makeEnv({});
    const cases: Array<[string, string]> = [
      ['/web/anc.dev', '/score/anc.dev'],
      ['/web/modelcontextprotocol.io', '/score/modelcontextprotocol.io'],
      ['/web/developers.cloudflare.com', '/score/developers.cloudflare.com'],
      ['/web/sub.deep.example.co.uk', '/score/sub.deep.example.co.uk'],
      ['/web/example.com:8443', '/score/example.com:8443'],
      ['/web/ANC.dev', '/score/anc.dev'],
      ['/web/anc.dev.md', '/score/anc.dev/md'],
    ];
    for (const [from, to] of cases) {
      const res = await worker.fetch(req(`https://anc.dev${from}`), env, {} as ExecutionContext);
      expect({ from, status: res.status, location: res.headers.get('location') }).toEqual({
        from,
        status: 301,
        location: to,
      });
    }
  });

  // A redirect is only better than a 404 when it lands somewhere real. A
  // reserved name or a deeper path under /web/ has no result to point at.
  // `/score/live/<binary>` is absent here because it is no longer a dispatch
  // decision: the result route reads it as an ordinary target and answers
  // from R2, which tests/audit-result-route.test.ts covers with that env.
  // `notFoundUnlessListed` mirrors Static Assets: a retired path has no asset
  // behind it, so the fall-through is the site 404.
  test('every other retired path is a 404 with no redirect', async () => {
    // The result route reads the registry index before it can answer, so a
    // missing index would be a 503 about the index rather than the 404 the
    // retirement is being asserted on.
    const env = makeEnv(
      { '/registry-index.json': '{"by_slug":{},"by_owner_repo":{}}' },
      { notFoundUnlessListed: true },
    );
    for (const path of [
      '/check',
      '/web',
      '/web.md',
      '/web/scoring',
      '/web/scoring/anc.dev',
      '/web/api',
      '/api/audit-web',
      // The legacy GET read lane. `/api/score` itself still answers POST,
      // which is the transact endpoint; only the `?input=` read and the two
      // suffixed representations are retired.
      '/api/score?input=ripgrep',
      '/api/score.json?input=ripgrep',
      '/api/score.md?input=ripgrep',
    ]) {
      const res = await worker.fetch(req(`https://anc.dev${path}`), env, {} as ExecutionContext);
      expect({ path, status: res.status, location: res.headers.get('location') }).toEqual({
        path,
        status: 404,
        location: null,
      });
    }
  });
});

describe('worker.fetch — agent-friendly 404', () => {
  test('unknown HTML path returns 404 with origin-absolute recovery links and Vary', async () => {
    const env = makeEnv({}, { notFoundUnlessListed: true });
    const res = await worker.fetch(req('https://anc.dev/anc-web-audit-no-such-page'), env, {} as ExecutionContext);
    expect(res.status).toBe(404);
    expect(res.headers.get('Vary')).toBe('Accept, User-Agent');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Cache-Tag')).toBeNull();
    const html = await res.text();
    expect(html).toContain('<h1>Not found</h1>');
    expect(html).toContain('https://anc.dev/sitemap.xml');
    expect(html).toContain('https://anc.dev/llms.txt');
    expect(html).not.toContain('href="/sitemap.xml"');
  });

  test('unknown path with Accept markdown returns 404 markdown linking both recovery URLs', async () => {
    const env = makeEnv({}, { notFoundUnlessListed: true });
    const res = await worker.fetch(
      req('https://anc.dev/anc-web-audit-no-such-page', 'text/markdown'),
      env,
      {} as ExecutionContext,
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('Vary')).toBe('Accept, User-Agent');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Cache-Tag')).toBeNull();
    const md = await res.text();
    expect(md).toContain('[Sitemap](https://anc.dev/sitemap.xml)');
    expect(md).toContain('[llms.txt](https://anc.dev/llms.txt)');
  });

  test('staging origin does not emit the production host in 404 markdown', async () => {
    const env = makeEnv({}, { notFoundUnlessListed: true });
    const res = await worker.fetch(
      req('https://agentnative-site-staging.workers.dev/missing', 'text/markdown'),
      env,
      {} as ExecutionContext,
    );
    const md = await res.text();
    expect(md).toContain('[Sitemap](https://agentnative-site-staging.workers.dev/sitemap.xml)');
    expect(md).not.toContain('https://anc.dev');
  });
});

// includeSubDomains and preload are left off: each commits more than this host
// to HTTPS, which is the domain owner's call.
describe('worker.fetch — Strict-Transport-Security', () => {
  beforeEach(() => {
    _resetIndexCache();
  });

  test.each([
    ['a page', 'https://anc.dev/p1'],
    ['a canonical-host redirect', 'https://www.anc.dev/p1'],
    ['the protocol endpoint', 'https://anc.dev/mcp'],
    ['a static asset', 'https://anc.dev/fonts/inter.woff2'],
  ])('%s over https carries max-age only', async (_name, url) => {
    const res = await worker.fetch(req(url), makeEnv(), {} as ExecutionContext);
    expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000');
  });

  // HSTS covers every port of a host, so a local https check must not pin
  // every localhost dev server to https for a year.
  test.each([
    'http://anc.dev/p1',
    'http://localhost:8787/p1',
    'https://localhost:8787/p1',
    'https://127.0.0.1:8787/p1',
    'https://[::1]:8787/p1',
  ])('%s carries none', async (url) => {
    const res = await worker.fetch(req(url), makeEnv(), {} as ExecutionContext);
    expect(res.headers.get('strict-transport-security')).toBeNull();
  });
});

// Crawlers guess these names for a site's sitemap; each names the one sitemap.
describe('worker.fetch — sitemap names crawlers guess', () => {
  test.each(['/sitemap.xml.gz', '/sitemaps.xml'])('%s answers 301 to /sitemap.xml', async (path) => {
    const env = makeEnv({}, { notFoundUnlessListed: true });
    const res = await worker.fetch(req(`https://anc.dev${path}`), env, {} as ExecutionContext);
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/sitemap.xml');
  });

  test('no guess is also a retired path, so one table answers each path', () => {
    expect([...SITEMAP_GUESS_PATHS].filter((path) => Object.hasOwn(RETIRED_REDIRECTS, path))).toEqual([]);
  });
});

// The homepage's web board is a placeholder in the asset the binding answers.
// A markdown client at /index or /index/ is served /index.md, so the request
// path does not name the asset that holds it.
describe('worker.fetch — the homepage board at the /index spellings', () => {
  const HOME_HTML =
    '<!doctype html><html><head><meta name="turnstile-sitekey" content="{{TURNSTILE_SITEKEY}}"></head>' +
    '<body><div data-s="web">\n{{WEB_BOARD_ROWS}}\n</div></body></html>';
  const HOME_MD = '---\ntitle: anc.dev\n---\n\n## Web leaderboard\n\n{{WEB_BOARD_ROWS}}\n';
  const BOARD_ROW = '| 1 | [top.dev](/score/top.dev) | 85% |';
  const HTML_CLIENT: HeadersInit = { accept: 'text/html,application/xhtml+xml' };
  const MARKDOWN_CLIENTS: Array<[string, HeadersInit]> = [
    ['Accept: text/markdown', { accept: 'text/markdown' }],
    ["curl's User-Agent", { 'user-agent': 'curl/8.7.1' }],
  ];
  const BOARD_CACHING = {
    cacheControl: 'public, max-age=0, must-revalidate',
    cdn: 'public, max-age=300',
    tag: 'home',
  };

  // The asset binding under `auto-trailing-slash`: the page lives at `/`, the
  // twin at `/index.md`, and the other spellings are redirects.
  function homepageEnv() {
    const aggregate = {
      spec_version: SPEC_VERSION,
      generated_at: new Date().toISOString(),
      entries: [
        {
          domain: 'top.dev',
          url: 'https://top.dev/',
          name: 'top.dev',
          description: 'about top.dev',
          score_pct: 85,
          score: { relative: 85, global: 80 },
        },
      ],
    };
    const key = aggregateKeyFor('leaderboard-frontpage', SPEC_VERSION);
    return {
      ASSETS: {
        async fetch(request: Request): Promise<Response> {
          switch (new URL(request.url).pathname) {
            case '/':
              return new Response(HOME_HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
            case '/index.md':
              return new Response(HOME_MD, { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
            case '/index':
            case '/index.html':
              return new Response(null, { status: 307, headers: { location: '/' } });
            case '/index/':
              return new Response(null, { status: 307, headers: { location: '/index' } });
            default:
              return new Response('not found', { status: 404 });
          }
        },
      } as unknown as Fetcher,
      SCORE_CACHE: {
        async get(requested: string) {
          return requested === key ? { json: async () => aggregate } : null;
        },
        async put() {},
        async delete() {},
      } as unknown as R2Bucket,
      TURNSTILE_SITEKEY: 'sitekey-test',
    };
  }

  async function homepageAt(path: string, headers: HeadersInit): Promise<Response> {
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
    return worker.fetch(new Request(`https://anc.dev${path}`, { headers }), homepageEnv(), ctx);
  }

  function cachingOf(resp: Response) {
    return {
      cacheControl: resp.headers.get('cache-control'),
      cdn: resp.headers.get('cloudflare-cdn-cache-control'),
      tag: resp.headers.get('cache-tag'),
      vary: resp.headers.get('vary'),
    };
  }

  describe.each(['/index', '/index/'])('%s', (path) => {
    test.each(MARKDOWN_CLIENTS)('%s is served the filled twin', async (_client, headers) => {
      const resp = await homepageAt(path, headers);
      const md = await resp.text();
      expect({
        status: resp.status,
        type: resp.headers.get('content-type'),
        twin: md.includes('## Web leaderboard'),
        placeholder: md.includes('{{WEB_BOARD_ROWS}}'),
        row: md.includes(BOARD_ROW),
      }).toEqual({ status: 200, type: 'text/markdown; charset=utf-8', twin: true, placeholder: false, row: true });
    });

    test.each(MARKDOWN_CLIENTS)('%s gets the cache class and tag the bare path gets', async (_client, headers) => {
      const bare = cachingOf(await homepageAt('/', headers));
      expect(bare).toEqual({ ...BOARD_CACHING, vary: 'Accept, User-Agent' });
      expect(cachingOf(await homepageAt(path, headers))).toEqual(bare);
    });
  });

  test('an HTML client at /index and /index/ is redirected, so no unfilled page is served', async () => {
    const bare = await homepageAt('/index', HTML_CLIENT);
    const slash = await homepageAt('/index/', HTML_CLIENT);
    expect({
      bare: { status: bare.status, location: bare.headers.get('location') },
      slash: { status: slash.status, location: slash.headers.get('location') },
    }).toEqual({ bare: { status: 307, location: '/' }, slash: { status: 301, location: '/index' } });
    const home = await (await homepageAt('/', HTML_CLIENT)).text();
    expect({ placeholder: home.includes('{{WEB_BOARD_ROWS}}'), row: home.includes('href="/score/top.dev"') }).toEqual({
      placeholder: false,
      row: true,
    });
  });

  const PINNED_BOARD = { ...BOARD_CACHING, vary: 'Accept, User-Agent' };
  const PINNED_REDIRECT = {
    cacheControl: 'public, max-age=300, stale-while-revalidate=60',
    cdn: 'public, max-age=86400',
    tag: null,
    vary: 'Accept, User-Agent',
  };
  const PINNED: Array<[string, string, HeadersInit, number, ReturnType<typeof cachingOf>]> = [
    ['/', 'HTML', HTML_CLIENT, 200, PINNED_BOARD],
    ['/', 'markdown', { accept: 'text/markdown' }, 200, PINNED_BOARD],
    ['/index.md', 'markdown', HTML_CLIENT, 200, { ...BOARD_CACHING, vary: null }],
    ['/index.html', 'HTML', HTML_CLIENT, 307, PINNED_REDIRECT],
    [
      '/index.html',
      'markdown',
      { accept: 'text/markdown' },
      404,
      { cacheControl: 'no-store', cdn: 'no-store', tag: null, vary: 'Accept, User-Agent' },
    ],
  ];

  test.each(PINNED)('%s (%s) keeps its status and caching headers', async (path, _form, headers, status, caching) => {
    const resp = await homepageAt(path, headers);
    expect({ status: resp.status, ...cachingOf(resp) }).toEqual({ status, ...caching });
  });
});
