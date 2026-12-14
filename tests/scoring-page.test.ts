import { beforeEach, describe, expect, test } from 'bun:test';
import { emitShellTemplate } from '../src/build/shell.mjs';
import { TARGET_MAX_LENGTH } from '../src/shared/audit-routes';
import {
  discoveryLine,
  inlineSubline,
  LANE_EXPECTATION,
  rowHostPhrase,
  webReadingLine,
} from '../src/shared/scoring-copy';
import { handleScoringPage, type ScoringPageEnv } from '../src/worker/audit/scoring-page';
import { resetWebAuditRegistryCacheForTests } from '../src/worker/audit-web/registry';
import { _resetShellTemplateCache } from '../src/worker/shell-template';
import { askAiFooter, laneFooter } from './helpers/ask-ai';
import { webRegistryJson } from './helpers/audit-api-env';
import { scriptSources } from './helpers/html-elements';

// GET /scoring renders the progress page's first paint from the target
// alone. These tests drive the handler against a stub shell and the real
// website registry, and pin the page's contract with its client, its
// headers, and its prose pointer. The suite that checks which scripts load
// uses the real shell template instead, because the stub names none.

const SHELL = `<!doctype html><html><head><title>{{TITLE}}</title><meta name="description" content="{{DESCRIPTION}}" /><link rel="canonical" href="https://anc.dev{{CANONICAL_PATH}}" />
    {{ALTERNATES}}
</head><body><main>{{BODY}}</main><footer><a href="{{MARKDOWN_TWIN_PATH}}">This page as markdown</a></footer></body></html>`;

const SITEKEY = '1x00000000000000000000AA';

function env(sitekey: string | null = SITEKEY, shell: string = SHELL): ScoringPageEnv {
  return {
    ASSETS: {
      async fetch(req: Request | string): Promise<Response> {
        const path = new URL(typeof req === 'string' ? req : req.url).pathname;
        if (path === '/_internal/score-live-shell.html') return new Response(shell, { status: 200 });
        if (path === '/_internal/web-audit-registry.json')
          return new Response(await webRegistryJson(), { status: 200 });
        return new Response('not found', { status: 404 });
      },
    } as Fetcher,
    TURNSTILE_SITEKEY: sitekey ?? undefined,
  } as ScoringPageEnv;
}

// A bare request can route to the markdown twin through the User-Agent
// heuristic, so every HTML request names its Accept.
function get(path: string, headers: Record<string, string> = { accept: 'text/html' }): Request {
  return new Request(`https://anc.dev${path}`, { headers });
}

async function page(path: string, e: ScoringPageEnv = env()): Promise<{ res: Response; html: string }> {
  const res = await handleScoringPage(get(path), e);
  return { res, html: await res.text() };
}

beforeEach(() => {
  _resetShellTemplateCache();
  resetWebAuditRegistryCacheForTests();
});

describe('GET /scoring through the real shell template', () => {
  // A script the shell adds to every page is invisible to the stub above, which
  // names no scripts at all.
  test.each([
    ['a CLI target', '/scoring?target=ripgrep', 200, true],
    ['a website target', '/scoring?target=stripe.dev', 200, true],
    ['no target', '/scoring', 200, false],
    ['a refused target', `/scoring?target=${'a'.repeat(129)}`, 400, false],
  ])('%s loads no WebMCP script', async (_name, path, status, isProgressPage) => {
    const { res, html } = await page(path, env(SITEKEY, emitShellTemplate()));
    expect(res.status).toBe(status);
    expect(html.includes('data-lane=')).toBe(isProgressPage);
    expect(await scriptSources(html)).toContain('/js/theme.js');
    // The whole page, so a preload hint or an inline import counts as well as a tag.
    expect(html).not.toContain('webmcp');
  });
});

describe('GET /scoring?target=', () => {
  test('a CLI target renders its page: lane, target, sitekey meta, the page script, and the probe line', async () => {
    const { res, html } = await page('/scoring?target=ripgrep');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(html).toContain('data-lane="cli"');
    expect(html).toContain('data-target="ripgrep"');
    expect(html).toContain(`name="turnstile-sitekey" content="${SITEKEY}"`);
    expect(html).toContain('src="/js/scoring.js"');
    expect(html).toContain('Auditing <code>ripgrep</code>');
    expect(html).toContain('Installs the tool in a sandbox; usually under a minute.');
    expect(html).toContain('Checking for a recent result');
    expect(html).toContain('<noscript>');
    expect(html).toContain('/score/ripgrep/md');
    expect(html).toContain('get_scorecard');
  });

  test('a website target is normalized to its host and carries the registry check count and the website sentence', async () => {
    const total = (JSON.parse(await webRegistryJson()) as { checks: unknown[] }).checks.length;
    const { html } = await page(`/scoring?target=${encodeURIComponent('https://Anc.dev/docs')}`);
    expect(html).toContain('data-lane="web"');
    expect(html).toContain('data-target="anc.dev"');
    expect(html).toContain(`data-check-total="${total}"`);
    expect(html).toContain('Usually under 30 seconds; longer when the site declares other hosts.');
    expect(html).toContain('get_website_audit');
  });

  test('a target carrying markup renders escaped', async () => {
    const { html } = await page(`/scoring?target=${encodeURIComponent('<script>alert(1)</script>')}`);
    expect(html).not.toContain('<script>alert(1)</script>');
  });

  test('a refused target is a 400 pointer carrying the reason, with no page for the client', async () => {
    const { res, html } = await page(`/scoring?target=${'a'.repeat(129)}`);
    expect(res.status).toBe(400);
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('data-scoring');
    expect(html).not.toContain('/js/scoring.js');
  });

  test('the twin of a target the public audit refuses for good is a 400 naming the command, not a promised result', async () => {
    for (const target of ['localhost%3A3000', '10.0.0.1']) {
      const res = await handleScoringPage(get(`/scoring.md?target=${target}`), env());
      expect(res.status).toBe(400);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const text = await res.text();
      expect(text).toContain('anc web ');
      expect(text).toContain('Auditing it again returns the same answer.');
      expect(text).not.toContain('once the audit finishes');
    }
  });

  test('the page of a target refused for good says so in its first paint, at the status its twin gives', async () => {
    const res = await handleScoringPage(get('/scoring?target=localhost%3A3000'), env());
    expect(res.status).toBe(400);
    const page = await res.text();
    const noscript = page.split('<noscript>')[1]?.split('</noscript>')[0] ?? '';
    expect(noscript).toContain('<code>anc web localhost:3000</code>');
    expect(noscript).toContain('Run it only for a host you chose');
    expect(noscript).not.toContain('saved result');
    expect(page).toContain('anc&#39;s public audit never contacts localhost:3000');
    expect(page).not.toContain('Usually under 30 seconds');
    expect(page).not.toContain('Checking for a recent result');
    expect(page).toContain('data-scoring ');
  });

  test('the twin of a metadata endpoint names no command', async () => {
    const res = await handleScoringPage(get('/scoring.md?target=169.254.169.254'), env());
    expect(await res.text()).not.toContain('anc web');
  });

  test('a GitHub repo URL renders the page for its owner/repo, the way the audit form sends it', async () => {
    const { res, html } = await page('/scoring?target=https://github.com/sindresorhus/gh-home');
    expect(res.status).toBe(200);
    expect(html).toContain('data-lane="cli"');
    expect(html).toContain('data-target="sindresorhus/gh-home"');
    expect(html).toContain('src="/js/scoring.js"');
  });

  test('a target the classifier accepts but no result page can express is the pointer, not a throw', async () => {
    // An owner/repo shorthand classifies fine, yet the result-path builder
    // refuses it. An unauthenticated GET must not reach that RangeError.
    const { res, html } = await page(`/scoring?target=${encodeURIComponent('nlohmann/json')}`);
    expect(res.status).toBe(400);
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('data-scoring');
    expect(html).not.toContain('/js/scoring.js');
  });

  test('refresh=1 carries through to the page, and a plain target carries none', async () => {
    expect((await page('/scoring?target=ouch&refresh=1')).html).toContain('data-refresh="1"');
    expect((await page('/scoring?target=ouch')).html).not.toContain('data-refresh');
  });

  test('an unprovisioned sitekey renders an empty meta, which the client reads as no Start', async () => {
    expect((await page('/scoring?target=ripgrep', env(null))).html).toContain('name="turnstile-sitekey" content=""');
  });
});

describe('GET /scoring: the pointer and the representations', () => {
  test('no target renders the prose pointer to the audit page, with no sitekey and no page script', async () => {
    const { res, html } = await page('/scoring');
    expect(res.status).toBe(200);
    expect(html).toContain('href="/audit"');
    expect(html).not.toContain('turnstile-sitekey');
    expect(html).not.toContain('/js/scoring.js');
  });

  test('every representation is no-store and noindex, with no cache tag', async () => {
    const requests = [
      get('/scoring?target=ripgrep'),
      get('/scoring'),
      get('/scoring.md?target=anc.dev', {}),
      get('/scoring?target=anc.dev', { accept: 'text/markdown' }),
    ];
    for (const req of requests) {
      const res = await handleScoringPage(req, env());
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('x-robots-tag')).toBe('noindex');
      expect(res.headers.get('cache-tag')).toBeNull();
    }
  });

  test('the markdown twin and Accept: text/markdown answer the prose pointer naming both read tools, never Turnstile', async () => {
    for (const req of [
      get('/scoring.md?target=anc.dev', {}),
      get('/scoring?target=anc.dev', { accept: 'text/markdown' }),
    ]) {
      const res = await handleScoringPage(req, env());
      expect(res.headers.get('content-type')).toContain('text/markdown');
      const md = await res.text();
      expect(md).toContain('get_scorecard');
      expect(md).toContain('get_website_audit');
      expect(md).toContain('/score/anc.dev/md');
      expect(md.toLowerCase()).not.toContain('turnstile');
    }
  });

  test('the twin answers a refused target with the status the page gives it, and names the reason', async () => {
    // An agent negotiating markdown would otherwise read a rejection as a
    // successful answer.
    const res = await handleScoringPage(get(`/scoring.md?target=${'a'.repeat(129)}`, {}), env());
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toContain('text/markdown');
    expect(await res.text()).toContain('128 characters');
  });

  test('a POST is 405', async () => {
    const res = await handleScoringPage(
      new Request('https://anc.dev/scoring?target=ripgrep', { method: 'POST' }),
      env(),
    );
    expect(res.status).toBe(405);
  });
});

describe('the progress page says why a result renders in place', () => {
  test('a live run with an errored audit says it was not saved; any other inline result keeps its lane line', () => {
    const errored = { tier: 'live' as const, scorecard: { summary: { error: 1 } } };
    expect(inlineSubline('cli', errored)).toBe(
      'An audit errored, so this result was not saved; running it again scores it fresh.',
    );
    expect(inlineSubline('cli', { tier: 'live', scorecard: { summary: { error: 0 } } })).toBe(
      'This name belongs to a curated tool; this result has no URL.',
    );
    expect(inlineSubline('cli', { ...errored, tier: 'cache' })).toBe(
      'This name belongs to a curated tool; this result has no URL.',
    );
    expect(inlineSubline('web')).toBe('This result was not saved.');
    expect(inlineSubline('web', errored)).toBe('This result was not saved.');
  });
});

describe('the progress page names where a website run reads', () => {
  test('the website lane promises a longer wait when a site declares other hosts, and reads them while it waits', () => {
    expect(LANE_EXPECTATION.web).toBe('Usually under 30 seconds; longer when the site declares other hosts.');
    expect(LANE_EXPECTATION.cli).toBe('Installs the tool in a sandbox; usually under a minute.');
    expect(webReadingLine('stripe.dev', true)).toBe('Reading stripe.dev and any hosts it declares…');
  });

  test('a run that does not follow declared hosts reads only the target while it waits', () => {
    expect(webReadingLine('stripe.dev', false)).toBe('Reading stripe.dev…');
  });

  test('an endpoint on another host is named with the target that declared it; one on the target is not', () => {
    expect(discoveryLine('https://mcp.stripe.com/', 'stripe.dev', true)).toBe(
      'MCP endpoint found at https://mcp.stripe.com/, declared by stripe.dev.',
    );
    expect(discoveryLine('https://anc.dev/mcp', 'anc.dev', true)).toBe('MCP endpoint found at https://anc.dev/mcp.');
    expect(discoveryLine('https://anc.dev/mcp', 'anc.dev', false)).toBe('MCP endpoint found at https://anc.dev/mcp.');
  });

  test('a followed run that finds no endpoint says none was found', () => {
    expect(discoveryLine(null, 'stripe.dev', true)).toBe('No MCP endpoint found.');
  });

  test('a run that did not follow declared hosts and finds no endpoint says the declared hosts went unchecked', () => {
    expect(discoveryLine(null, 'stripe.dev', false)).toBe(
      'No MCP endpoint found on stripe.dev; the hosts it declares were not checked on this run.',
    );
  });

  test('a streamed row names its host only when it is neither the target nor the endpoint, and it ran there', () => {
    expect(rowHostPhrase({ host: 'api.stripe.com' }, 'stripe.dev', 'mcp.stripe.com')).toBe(
      'evaluated at api.stripe.com',
    );
    expect(rowHostPhrase({ host: 'mcp.stripe.com' }, 'stripe.dev', 'mcp.stripe.com')).toBeNull();
    expect(rowHostPhrase({ host: 'stripe.dev' }, 'stripe.dev', 'mcp.stripe.com')).toBeNull();
    expect(rowHostPhrase({}, 'stripe.dev', null)).toBeNull();
    expect(
      rowHostPhrase({ host: 'mcp.example.net', na_reason: 'reciprocity-refused' }, 'stripe.dev', 'mcp.stripe.com'),
    ).toBeNull();
  });
});

describe('GET /scoring states a description search engines can show whole', () => {
  const descriptionOf = (html: string) => html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';

  test.each([
    ['a CLI target of one character', '/scoring?target=x', 'The live CLI audit in progress.'],
    ['a CLI target', '/scoring?target=ripgrep', 'The live CLI audit of ripgrep.'],
    [
      'a website target at the length cap',
      `/scoring?target=${'a'.repeat(63)}.${'b'.repeat(TARGET_MAX_LENGTH - 66)}.c`,
      `The live website audit of ${'a'.repeat(63)}.${'b'.repeat(TARGET_MAX_LENGTH - 66)}.c.`,
    ],
  ])('%s', async (_label, path, expected) => {
    const { html } = await page(path);
    const description = descriptionOf(html);
    expect(description).toBe(expected);
    expect(description.length).toBeGreaterThanOrEqual(25);
    expect(description.length).toBeLessThanOrEqual(160);
  });
});

describe('GET /scoring states a title that names the brand', () => {
  const realShell = emitShellTemplate();
  const titleOf = (html: string) => html.match(/<title>([^<]*)<\/title>/)?.[1];

  test.each([
    ['a one-character target', '/scoring?target=x', 'Auditing x… · agentnative'],
    ['a CLI target', '/scoring?target=ripgrep', 'Auditing ripgrep… · agentnative'],
    ['the pointer page', '/scoring', 'Audit progress · agentnative'],
  ])('%s', async (_label, path, expected) => {
    const { html } = await page(path, env(SITEKEY, realShell));
    expect(titleOf(html)).toBe(expected);
  });

  test('a target at the length cap keeps <title> within 70 characters and names the brand', async () => {
    const target = `${'a'.repeat(63)}.${'b'.repeat(TARGET_MAX_LENGTH - 66)}.c`;
    const { html } = await page(`/scoring?target=${target}`, env(SITEKEY, realShell));
    const title = titleOf(html) ?? '';
    expect(title.length).toBeLessThanOrEqual(70);
    expect(title.endsWith(' · agentnative')).toBe(true);
  });
});

describe('GET /scoring takes its ask-an-AI heading and prompt from the target lane', () => {
  test.each<[string, string, 'cli' | 'web']>([
    ['a website target', '/scoring?target=example.com', 'web'],
    ['a CLI target', '/scoring?target=ripgrep', 'cli'],
    ['no target, so no lane', '/scoring', 'cli'],
  ])('%s', async (_label, path, lane) => {
    const { html } = await page(path, env(SITEKEY, emitShellTemplate()));
    expect(await askAiFooter(html)).toEqual(laneFooter(lane));
  });
});
