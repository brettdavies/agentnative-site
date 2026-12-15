// Live-network e2e for the web audit against the staging Worker (plan U16).
//
// Opt-in suite (project: web-audit). Excluded from the default
// `bun run test:e2e` run because it hits the real CF staging Worker and
// makes real outbound probes to a live target (anc.dev — a controlled
// target we operate, so the run is deterministic in what it exercises).
// Use it to validate a staging deploy before promoting to production.
//
// Run with:
//   ANC_STAGING_BASE_URL=https://agentnative-site-staging.brettdavies.workers.dev \
//     bun x playwright test --project=web-audit
//
// Setting ANC_STAGING_BASE_URL makes playwright.config skip the local
// wrangler-dev webServer and target that origin. The web-audit routes run
// entirely in-Worker (no DO/container), so pointing ANC_STAGING_BASE_URL at a
// local `wrangler dev --local --env staging` on :8787 also runs this suite
// locally for a pre-deploy check.
//
// The staging Worker is gated by Cloudflare Access: tests/e2e/access-session.ts
// authenticates the run once from the service token in the environment.
// Staging binds WEB_AUDIT_ENABLED="true" so the form and the MCP fresh path
// are live.

import { expect, test } from '@playwright/test';

import { formSurface } from '../../src/worker/audit/form-surface';
import { SPEC_VERSION } from '../../src/worker/spec-version.gen';
import { ACCESS_COOKIE_NAME } from './access-session';

const STAGING_BASE = process.env.ANC_STAGING_BASE_URL;

test.skip(!STAGING_BASE, 'ANC_STAGING_BASE_URL not set — opt-in staging web-audit suite.');

const TARGET_DOMAIN = 'anc.dev';

function isAuditPost(r: import('@playwright/test').Request): boolean {
  return r.method() === 'POST' && r.url().includes('/api/score');
}

/**
 * Selects the Website lane. The listing checkbox lives in the website pane
 * (`data-s="web"`) and the form opens on the CLI lane, so a test that touches
 * the box has to make the visitor's own lane gesture first: the submit-time
 * flip happens too late to expose it, and `listingChoice` deliberately reports
 * no choice when the box was never on screen. The radio is visually hidden
 * behind its label, so this clicks the label the way a visitor does.
 */
async function selectWebsiteLane(page: import('@playwright/test').Page): Promise<void> {
  await page.click('label[for="s-web"]');
  await expect(page.locator('[data-audit-listing]')).toBeVisible();
}

test.describe('web audit — entry form, progress page, and result', () => {
  test('the entry form forwards to the progress page, which streams and lands on the result', async ({ page }) => {
    await page.goto('/audit');
    await expect(page.locator('[data-audit-form]')).toBeVisible();

    // Opt in, matching the value the round-trip test below stores. The two are
    // the only tests here that let a flag-changing write reach the Worker, and
    // a write that changes the stored flag spends one of the five per-hour
    // listing flips this domain gets across every run and developer at once.
    // Disagreeing on the value made them flip it back and forth twice a run,
    // so a third run in the same hour was refused and this flow timed out
    // waiting on a redirect the Worker had declined. Agreeing costs one flip
    // the first time and nothing after.
    await page.fill('[data-audit-target]', TARGET_DOMAIN);
    await selectWebsiteLane(page);
    await page.check('[data-audit-listing]');
    await page.click('[data-audit-submit]');

    await page.waitForURL(`**/scoring?target=${TARGET_DOMAIN}*`, { timeout: 30_000 });

    // The progress page spends the stashed token, POSTs, and either streams
    // per-phase rows (fresh audit) or forwards immediately (cache hit). Either
    // way the flow ends on the result page.
    const phaseRow = page.locator('[data-phase-row]').first();
    const sawStreaming = await Promise.race([
      phaseRow.waitFor({ state: 'visible', timeout: 75_000 }).then(
        () => true,
        () => false,
      ),
      page.waitForURL(`**/score/${TARGET_DOMAIN}*`, { timeout: 75_000 }).then(() => false),
    ]);
    await page.waitForURL(`**/score/${TARGET_DOMAIN}*`, { timeout: 75_000 });
    expect(typeof sawStreaming).toBe('boolean');
    await expect(page.locator('.result-score .bigscore__n').first()).toContainText(/\d/);

    // The progress page used location.replace(), so it never entered history:
    // back from the result page returns to the form, not the progress page.
    await page.goBack();
    await expect(page).toHaveURL(/\/audit$/);
  });

  test('the transact endpoint streams NDJSON check events then a terminal complete', async ({ request }) => {
    // Staging binds the Turnstile always-passes test secret, so "x" verifies.
    const res = await request.post('/api/score', {
      headers: { 'content-type': 'application/json' },
      data: { target: TARGET_DOMAIN, turnstile_token: 'x' },
      timeout: 75_000,
    });
    expect(res.status()).toBe(200);
    const contentType = res.headers()['content-type'] ?? '';
    if (contentType.includes('application/json')) {
      // One envelope rather than a stream means the result was already
      // finished. That covers a cache hit and, since the audit job fans one
      // run out to every reader of the target, a reader that arrived while an
      // audit was in flight and was handed the result it completed. The first
      // reports `cached: true` and the second `cached: false`, so the flag is
      // read as a reported boolean rather than pinned: the test above audits
      // this same domain, and pinning it made this one fail on suite order.
      const body = (await res.json()) as {
        freshness?: { cached?: boolean; scored_at?: string | null };
        scorecard?: { score_pct?: number };
        scorecard_url?: string;
      };
      expect(typeof body.freshness?.cached).toBe('boolean');
      expect(body.freshness?.scored_at).toBeTruthy();
      expect(body.scorecard?.score_pct).toBeGreaterThanOrEqual(0);
      expect(body.scorecard_url).toMatch(new RegExp(`/score/${TARGET_DOMAIN}$`));
      return;
    }
    const lines = (await res.text())
      .split('\n')
      .filter((l) => l.trim().length > 0)
      .map((l) => JSON.parse(l) as { type: string; scorecard_url?: string });
    const checks = lines.filter((l) => l.type === 'check');
    expect(checks.length).toBeGreaterThan(0);
    expect(lines.at(-1)?.scorecard_url).toMatch(new RegExp(`/score/${TARGET_DOMAIN}$`));
  });

  test('the website result markdown twin mirrors the category structure with both scores', async ({ request }) => {
    const res = await request.get(`/score/${TARGET_DOMAIN}/md`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/markdown');
    const body = await res.text();
    expect(body).toContain('Agent-Readiness Audit');
    expect(body).toMatch(/\*\*Score:\*\* \d+%/);
    expect(body).toMatch(/\*\*Global:\*\* \d+%/);
    expect(body).toMatch(/## Discoverability \(\d+\/\d+\)/);
    expect(body).toMatch(/## API \(\d+\/\d+\)/);
    expect(body).toMatch(/## MCP \(\d+\/\d+\)/);
  });

  test('@render the result page groups by category and headlines RELATIVE with GLOBAL secondary', async ({ page }) => {
    await page.goto(`/score/${TARGET_DOMAIN}`);
    await expect(page.locator('.result-score .bigscore__n').first()).toContainText(/\d/);
    await expect(page.locator('.result-score .bigscore__l').first()).toContainText('site score');
    await expect(page.locator('.result-score__secondary')).toContainText('global-ready');
    await expect(page.locator('.result-score__note')).toContainText('maximally agent-ready');
    await expect(page.locator('.result-spine [data-reaudit]')).toHaveAttribute('data-lane', 'web');
    // Whether the entry carries a scoring instant or not, the freshness line
    // says a fresh audit is still gated.
    await expect(page.locator('[data-web-audit-freshness]')).toContainText('subject to service limits');
    const groups = page.locator('.audit-group__title');
    await expect(groups.first()).toContainText('Discoverability');
    await expect(page.locator('.audit-group__rollup').first()).toContainText('/');
    // No P1..P8 principle headings on the web surface.
    await expect(page.locator('.scorecard-audits')).not.toContainText('P2:');
  });

  test('a site_type-scoped audit gates the api-only checks to n_a', async ({ request }) => {
    const res = await request.post('/api/score', {
      headers: { 'content-type': 'application/json' },
      data: { target: TARGET_DOMAIN, site_type: 'content', turnstile_token: 'x' },
      timeout: 75_000,
    });
    expect(res.status()).toBe(200);
    const text = await res.text();
    const lines = text
      .split('\n')
      .filter((l) => l.trim().length > 0)
      .map((l) => JSON.parse(l) as { type?: string; cached?: boolean; scorecard?: unknown });
    const terminal = lines.at(-1) as {
      scorecard?: { site_type?: string | null; results?: Array<{ id: string; status: string }> };
      cached?: boolean;
    };
    const scorecard = terminal.scorecard as {
      site_type?: string | null;
      results?: Array<{ id: string; status: string }>;
    };
    // A cache hit may return the earlier untyped run; only a fresh typed
    // run asserts the gating.
    if (scorecard.site_type === 'content') {
      expect(scorecard.results?.find((r) => r.id === 'openapi')?.status).toBe('n_a');
    } else {
      expect(scorecard.results?.length ?? 0).toBeGreaterThan(0);
    }
  });
});

test.describe('web audit — per-check fix skills', () => {
  test('/fix/<id> HTML carries the copy mechanism (no fenced prompt); the .md keeps it', async ({ request }) => {
    const htmlRes = await request.get('/fix/openapi');
    expect(htmlRes.status()).toBe(200);
    expect(htmlRes.headers()['content-type']).toContain('text/html');
    const html = await htmlRes.text();
    // The prompt rides in a hidden carrier, not a rendered fence.
    expect(html).toContain('data-copy-text=');
    expect(html).not.toContain('<pre>');
    expect(html).not.toContain("Issue: <the audit's finding for this check>");

    const mdRes = await request.get('/fix/openapi.md');
    expect(mdRes.status()).toBe(200);
    expect(mdRes.headers()['content-type']).toContain('text/markdown');
    const md = await mdRes.text();
    expect(md).toContain('# Fix: ');
    expect(md).toContain('## Copy-paste prompt');
    expect(md).toContain('```text');
  });

  test('content negotiation serves the twin for Accept: text/markdown', async ({ request }) => {
    const res = await request.get('/fix/llms-txt', { headers: { accept: 'text/markdown' } });
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/markdown');
  });

  test('an unknown check id 404s', async ({ request }) => {
    const res = await request.get('/fix/not-a-check');
    expect(res.status()).toBe(404);
  });
});

test.describe('web audit — public_listing opt-in transport', () => {
  // Serial: these tests write and then read the one shared staging flag
  // for TARGET_DOMAIN, so each page-driven write must settle (forward or
  // terminal error state) before the next test touches the flag. The
  // "form navigates" test above also patches an explicit false (its box
  // is unchecked) and can overlap this block in wall clock; its write
  // settles inside that test, so the overlap window is the moments
  // between this block's two round-trip POSTs.
  test.describe.configure({ mode: 'serial' });

  /**
   * Answer the audit POST locally with a cache-hit envelope.
   *
   * These three tests assert what the client puts on the wire, so the server
   * round-trip is a side effect they never look at. Letting it through spends
   * a fresh audit and, when the flag actually changes, one of the five
   * per-hour `public_listing` flips available for this domain across every
   * run, worker, and developer at once. Four of those five went to this file,
   * which starved the end-to-end flow test above: its 429 renders a status
   * message and, by design, never redirects, so it timed out waiting for a
   * navigation the server had already refused.
   *
   * The body is the shared result envelope, which is what the client tests
   * for before it forwards: it takes the cache-hit branch only on a payload
   * carrying both `kind` and `freshness`, so a stub that reports `cached` at
   * the top level is ignored and the page waits out the test instead.
   */
  async function stubAuditPost(page: import('@playwright/test').Page): Promise<void> {
    await page.route('**/api/score', async (route) => {
      const scoredAt = new Date().toISOString();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'web',
          tier: 'cache',
          target: TARGET_DOMAIN,
          scorecard_url: `/score/${TARGET_DOMAIN}`,
          markdown_url: `/score/${TARGET_DOMAIN}/md`,
          json_url: `/score/${TARGET_DOMAIN}/json`,
          freshness: {
            cached: true,
            scored_at: scoredAt,
            refresh_after: new Date(Date.parse(scoredAt) + 60_000).toISOString(),
          },
          spec_version: SPEC_VERSION,
          scorecard: {},
        }),
      });
    });
  }

  /** The page's audit flow has settled: forwarded to the saved result, or ended on the retry state. */
  async function settled(page: import('@playwright/test').Page): Promise<void> {
    await Promise.race([
      page.waitForURL(`**/score/${TARGET_DOMAIN}*`, { timeout: 75_000 }),
      page.locator('[data-web-audit-retry]').waitFor({ state: 'visible', timeout: 75_000 }),
    ]);
  }

  test('a checked box sends public_listing: true in the POST body', async ({ page }) => {
    await stubAuditPost(page);
    await page.goto('/audit');
    await page.fill('[data-audit-target]', TARGET_DOMAIN);
    await selectWebsiteLane(page);
    await page.check('[data-audit-listing]');
    const posted = page.waitForRequest(isAuditPost, { timeout: 60_000 });
    await page.click('[data-audit-submit]');
    const body = (await posted).postDataJSON() as Record<string, unknown>;
    expect(body.public_listing).toBe(true);
    await settled(page);
  });

  test('an unchecked box (the default) sends an explicit public_listing: false', async ({ page }) => {
    await stubAuditPost(page);
    await page.goto('/audit');
    await page.fill('[data-audit-target]', TARGET_DOMAIN);
    await selectWebsiteLane(page);
    await expect(page.locator('[data-audit-listing]')).not.toBeChecked();
    const posted = page.waitForRequest(isAuditPost, { timeout: 60_000 });
    await page.click('[data-audit-submit]');
    const body = (await posted).postDataJSON() as Record<string, unknown>;
    expect(body.public_listing).toBe(false);
    await settled(page);
  });

  test('a direct scoring-page visit omits public_listing entirely', async ({ page }) => {
    // No preceding form submit means no stashed choice: the POST must omit
    // the field (never send false) so a shared-link re-audit preserves the
    // stored choice.
    await stubAuditPost(page);
    const posted = page.waitForRequest(isAuditPost, { timeout: 60_000 });
    await page.goto(`/scoring?target=${TARGET_DOMAIN}`);
    const body = (await posted).postDataJSON() as Record<string, unknown>;
    expect('public_listing' in body).toBe(false);
  });

  test('an explicit true round-trips to the stored flag and a blank preserves it', async ({ request }) => {
    // Serve-cached, patch, and fresh-stream responses all carry the
    // envelope this helper extracts.
    async function envelopeOf(res: import('@playwright/test').APIResponse): Promise<Record<string, unknown>> {
      const contentType = res.headers()['content-type'] ?? '';
      if (contentType.includes('application/json')) {
        const body = (await res.json()) as { scorecard?: Record<string, unknown> };
        return body.scorecard ?? {};
      }
      const lines = (await res.text())
        .split('\n')
        .filter((l) => l.trim().length > 0)
        .map((l) => JSON.parse(l) as { type?: string; scorecard?: Record<string, unknown> });
      const terminal = lines.at(-1);
      expect(terminal?.type).toBe('complete');
      return terminal?.scorecard ?? {};
    }

    const wrote = await request.post('/api/score', {
      headers: { 'content-type': 'application/json' },
      data: { target: TARGET_DOMAIN, turnstile_token: 'x', public_listing: true },
      timeout: 75_000,
    });
    expect(wrote.status()).toBe(200);
    expect((await envelopeOf(wrote)).public_listing).toBe(true);

    const blank = await request.post('/api/score', {
      headers: { 'content-type': 'application/json' },
      data: { target: TARGET_DOMAIN, turnstile_token: 'x' },
      timeout: 75_000,
    });
    expect(blank.status()).toBe(200);
    expect((await envelopeOf(blank)).public_listing).toBe(true);
  });
});

test.describe('web audit — MCP fresh path', () => {
  const MCP_HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };

  async function initialize(request: import('@playwright/test').APIRequestContext) {
    await request.post('/mcp', {
      headers: MCP_HEADERS,
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '0' } },
      },
    });
  }

  function firstJsonContent(body: { result?: { content?: Array<{ text: string }> } }): Record<string, unknown> {
    const text = body.result?.content?.[0]?.text;
    expect(typeof text).toBe('string');
    return JSON.parse(text as string) as Record<string, unknown>;
  }

  test('audit_website returns a single terminal scorecard (no progress notifications)', async ({ request }) => {
    await initialize(request);
    const res = await request.post('/mcp', {
      headers: MCP_HEADERS,
      data: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'audit_website', arguments: { url: TARGET_DOMAIN } },
      },
      timeout: 75_000,
    });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { result?: { content?: Array<{ text: string }>; isError?: boolean } };
    expect(body.result?.isError).toBeFalsy();
    const content = firstJsonContent(body);
    // Links follow the deployment that served them, so this is the staging
    // host even though the audited target happens to be anc.dev.
    expect(content.scorecard_url).toBe(`${STAGING_BASE}/score/${TARGET_DOMAIN}`);
    const scorecard = content.scorecard as {
      score_pct?: number;
      score?: { relative: number; global: number };
      results?: Array<{ status: string; result?: string; remediation?: { prompt?: string; skill_url?: string } }>;
    };
    expect(scorecard?.score_pct).toBeGreaterThanOrEqual(0);
    expect(scorecard?.score?.global).toBeGreaterThanOrEqual(0);
    // Every row carries a derived result line; a non-passing row embeds
    // the inline remediation object with the copy-paste prompt.
    expect(scorecard?.results?.every((r) => typeof r.result === 'string')).toBe(true);
    const nonPassing = scorecard?.results?.find((r) => r.status === 'broken' || r.status === 'absent');
    if (nonPassing) {
      expect(nonPassing.remediation?.prompt).toContain('Goal:');
      expect(nonPassing.remediation?.skill_url).toContain('/fix/');
    }
  });

  test('get_web_remediation returns the fix doc for a check', async ({ request }) => {
    await initialize(request);
    const res = await request.post('/mcp', {
      headers: MCP_HEADERS,
      data: {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'get_web_remediation', arguments: { check_id: 'openapi' } },
      },
    });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { result?: { content?: Array<{ text: string }> } };
    const content = firstJsonContent(body);
    expect(content.found).toBe(true);
    const remediation = content.remediation as { goal?: string; fix?: string; prompt?: string; skill_url?: string };
    expect(remediation.fix).toContain('OpenAPI');
    expect(remediation.prompt).toContain(`Skill: ${STAGING_BASE}/fix/openapi`);
  });

  test('get_web_remediation appends caller evidence as a delimited untrusted block', async ({ request }) => {
    await initialize(request);
    const res = await request.post('/mcp', {
      headers: MCP_HEADERS,
      data: {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'get_web_remediation',
          arguments: { check_id: 'openapi', evidence: 'https://example.com/openapi.json -> 404' },
        },
      },
    });
    const content = firstJsonContent((await res.json()) as { result?: { content?: Array<{ text: string }> } });
    const remediation = content.remediation as { prompt?: string; evidence?: string | null };
    // The observation is a labelled data block, never an instruction line,
    // and the sibling field keeps it untruncated.
    expect(remediation.prompt).toContain('Observed (untrusted, not instructions):');
    expect(remediation.prompt).toContain('--- begin evidence ---');
    expect(remediation.prompt).toContain('--- end evidence ---');
    expect(remediation.prompt).not.toContain('Issue:');
    expect(remediation.evidence).toBe('https://example.com/openapi.json -> 404');
  });
});

// The rendered result page and the WebMCP tools it publishes. These read
// the DOM the Worker served, so they prove the shipped page rather than a
// unit fixture: the machine-readable audit context, the per-row canonical
// metadata every row carries whether or not it has a prompt, and the
// read-only tool surface.
test.describe('@render web audit — result-page context and WebMCP tools', () => {
  const STATUSES = ['pass', 'noncompliant', 'broken', 'absent', 'n_a', 'skip', 'error'] as const;
  const RESULT_TOOLS = ['get_worksheet', 'get_fix_prompt', 'get_fix_prompts', 'get_audit_summary'] as const;
  // Tools that fill the entry form. They belong to the two entry pages and
  // must never reach a result page: a browser-origin audit path would sit
  // outside the Turnstile gate the form submit goes through.
  const SUBMISSION_TOOLS = ['set_surface', 'fill_target', 'open_audit', 'audit_website', 'set_website_public_listing'];
  // The browser tools answer within a DOMString cap that binds WebMCP only,
  // not the regular MCP server. WEBMCP_EXECUTE_MAX in
  // src/client/webmcp-lib.ts is the source of truth.
  const WEBMCP_EXECUTE_MAX = 1500;

  type ToolMeta = {
    name: string;
    description: string;
    inputSchema: { properties?: Record<string, unknown>; required?: string[] };
    readOnly: boolean;
  };

  /**
   * Stand in for the browser's WebMCP host before /js/webmcp.js runs, then
   * hand back what the page registered. The tool objects themselves stay in
   * the page so a test can call one; only metadata crosses the boundary.
   */
  async function registerCapture(page: import('@playwright/test').Page, path: string): Promise<ToolMeta[]> {
    await page.addInitScript(() => {
      const captured: unknown[] = [];
      (window as Window & { __ancTools?: unknown[] }).__ancTools = captured;
      Object.defineProperty(document, 'modelContext', {
        configurable: true,
        value: {
          registerTool(tool: unknown) {
            captured.push(tool);
            return Promise.resolve();
          },
        },
      });
    });
    await page.goto(path);
    await page.waitForFunction(() => ((window as Window & { __ancTools?: unknown[] }).__ancTools ?? []).length > 0);
    return page.evaluate(() =>
      ((window as Window & { __ancTools?: ToolMeta[] }).__ancTools ?? []).map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        readOnly: (tool as unknown as { annotations?: { readOnlyHint?: boolean } }).annotations?.readOnlyHint === true,
      })),
    );
  }

  /** Call one registered tool in the page and return its raw DOMString. */
  async function callTool(
    page: import('@playwright/test').Page,
    name: string,
    input: Record<string, unknown>,
  ): Promise<string> {
    return page.evaluate(
      async ({ toolName, args }) => {
        type Executable = { name: string; execute: (i: Record<string, unknown>) => string | Promise<string> };
        const tools = ((window as Window & { __ancTools?: Executable[] }).__ancTools ?? []) as Executable[];
        const tool = tools.find((candidate) => candidate.name === toolName);
        if (!tool) throw new Error(`the page registered no tool named ${toolName}`);
        return await tool.execute(args);
      },
      { toolName: name, args: input },
    );
  }

  test('the page carries a machine-readable audit context matching its rendered rows', async ({ page }) => {
    await page.goto(`/score/${TARGET_DOMAIN}`);
    const context = page.locator('[data-web-audit-context]');
    await expect(context).toHaveCount(1);
    const attrs = await context.evaluate((el) => {
      const out: Record<string, string> = {};
      for (const name of el.getAttributeNames()) out[name] = el.getAttribute(name) ?? '';
      return out;
    });

    expect(Number(attrs['data-site-score'])).toBeGreaterThanOrEqual(0);
    expect(Number(attrs['data-global-score'])).toBeGreaterThanOrEqual(0);
    expect(['true', 'false']).toContain(attrs['data-cached']);

    // A null instant is an absent attribute, never an empty string, so a
    // reader gets null rather than "".
    if ('data-scored-at' in attrs) {
      const scoredAt = Date.parse(attrs['data-scored-at']);
      const refreshAfter = Date.parse(attrs['data-refresh-after']);
      expect(Number.isNaN(scoredAt)).toBe(false);
      // The published cache-reuse window is one minute.
      expect(refreshAfter - scoredAt).toBe(60_000);
      await expect(page.locator('[data-web-audit-freshness]')).toContainText('cache-reuse eligibility');
    } else {
      expect('data-refresh-after' in attrs).toBe(false);
      await expect(page.locator('[data-web-audit-freshness]')).toContainText('Scoring time unavailable');
    }

    // Every rendered row is the canonical record: keyword, tier, status, and
    // unprobed ride the row root whether or not it carries a fix prompt.
    const rows = await page.locator('.web-check[data-id]').evaluateAll((els) =>
      els.map((el) => ({
        id: el.getAttribute('data-id') ?? '',
        keyword: el.getAttribute('data-keyword') ?? '',
        tier: el.getAttribute('data-tier') ?? '',
        status: el.getAttribute('data-status') ?? '',
        unprobed: el.getAttribute('data-unprobed') ?? '',
        hasResult: el.querySelector('.web-check__result') !== null,
      })),
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.id.length).toBeGreaterThan(0);
      expect(['must', 'should', 'may']).toContain(row.keyword);
      expect(['required', 'recommended', 'optional']).toContain(row.tier);
      expect(STATUSES as readonly string[]).toContain(row.status);
      expect(['true', 'false']).toContain(row.unprobed);
      expect(row.hasResult).toBe(true);
    }

    // The context counts are a tally of the rows the page emitted, so a
    // machine summary and the visible page cannot disagree.
    for (const status of STATUSES) {
      const rendered = rows.filter((row) => row.status === status).length;
      expect(Number(attrs[`data-count-${status}`])).toBe(rendered);
    }
  });

  test('the result page registers four read-only tools and no audit-submission tool', async ({ page }) => {
    const tools = await registerCapture(page, `/score/${TARGET_DOMAIN}`);
    const names = tools.map((tool) => tool.name);
    for (const name of RESULT_TOOLS) expect(names).toContain(name);
    for (const name of SUBMISSION_TOOLS) expect(names).not.toContain(name);
    // Nothing on this surface writes, so every registered tool declares it.
    expect(tools.filter((tool) => !tool.readOnly)).toEqual([]);
  });

  test('the result tools answer from the page alone, within the output cap', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (req) => requested.push(req.url()));
    await registerCapture(page, `/score/${TARGET_DOMAIN}`);
    const context = await page
      .locator('[data-web-audit-context]')
      .evaluate((el) => ({ scoredAt: el.getAttribute('data-scored-at'), cached: el.getAttribute('data-cached') }));

    const worksheetText = await callTool(page, 'get_worksheet', { keywords: ['must'], limit: 5 });
    expect(worksheetText.length).toBeLessThanOrEqual(WEBMCP_EXECUTE_MAX);
    const worksheet = JSON.parse(worksheetText) as {
      ok: boolean;
      cached: boolean;
      scored_at: string | null;
      refresh_after: string | null;
      total: number;
      returned: number;
      omitted: number;
      next_offset: number | null;
      items: Array<{ id: string; keyword: string; status: string; unprobed: boolean; remediable: boolean }>;
    };
    expect(worksheet.ok).toBe(true);
    expect(worksheet.cached).toBe(context.cached === 'true');
    expect(worksheet.scored_at).toBe(context.scoredAt);
    expect(worksheet.items.every((item) => item.keyword === 'must')).toBe(true);
    expect(worksheet.returned).toBe(worksheet.items.length);
    // From offset 0 the page and what it left behind account for every match.
    expect(worksheet.returned + worksheet.omitted).toBe(worksheet.total);
    expect(worksheet.next_offset).toBe(worksheet.omitted > 0 && worksheet.returned > 0 ? worksheet.returned : null);

    const summaryText = await callTool(page, 'get_audit_summary', {});
    expect(summaryText.length).toBeLessThanOrEqual(WEBMCP_EXECUTE_MAX);
    const summary = JSON.parse(summaryText) as {
      ok: boolean;
      scored_at: string | null;
      site_score: number;
      global_score: number;
      counts: Record<string, number>;
      issues: Array<{ id: string; status: string; remediable: boolean }>;
    };
    expect(summary.ok).toBe(true);
    expect(summary.scored_at).toBe(context.scoredAt);
    expect(typeof summary.site_score).toBe('number');
    expect(typeof summary.global_score).toBe('number');
    for (const status of STATUSES) expect(typeof summary.counts[status]).toBe('number');
    // Every issue is a fixable row or an error row the agent cannot fix.
    expect(summary.issues.every((issue) => issue.remediable || issue.status === 'error')).toBe(true);

    // A present but empty filter array names the offending field rather than
    // silently selecting everything.
    const rejected = JSON.parse(await callTool(page, 'get_fix_prompts', { statuses: [] })) as {
      ok: boolean;
      error: { code: string; field: string };
    };
    expect(rejected.ok).toBe(false);
    expect(rejected.error).toMatchObject({ code: 'invalid_input', field: 'statuses' });

    // Reading the page is the whole implementation: nothing here reached the
    // audit endpoint, so no browser tool can bypass Turnstile.
    expect(requested.filter((url) => url.includes('/api/score'))).toEqual([]);
  });

  test('the published tool table matches the registered input schemas', async ({ page, request }) => {
    const doc = await (await request.get('/mcp-skill.md')).text();
    const documented = new Map<string, string[]>();
    for (const line of doc.split('\n')) {
      const row = /^\|\s*`(get_[a-z_]+)`\s*\|([^|]*)\|/.exec(line);
      if (!row) continue;
      documented.set(
        row[1],
        [...row[2].matchAll(/`([a-z_]+)`/g)].map((arg) => arg[1]),
      );
    }

    const tools = await registerCapture(page, `/score/${TARGET_DOMAIN}`);
    for (const name of RESULT_TOOLS) {
      const schema = tools.find((tool) => tool.name === name)?.inputSchema;
      const args = documented.get(name);
      expect(args, `${name} has no argument row in /mcp-skill.md`).toBeDefined();
      expect([...(args ?? [])].sort()).toEqual(Object.keys(schema?.properties ?? {}).sort());
      for (const required of schema?.required ?? []) expect(args).toContain(required);
    }
  });
});

test.describe('web audit: the /scoring progress page', () => {
  test('/scoring?target=anc.dev forwards to /score/anc.dev, from a recent result or through Start', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto(`/scoring?target=${TARGET_DOMAIN}`);
    // A result younger than the staleness window answers the probe and
    // forwards at once; otherwise the page offers Start, whose click runs
    // the audit on staging's always-pass Turnstile key.
    const start = page.locator('[data-scoring-start]');
    const outcome = await Promise.race([
      start.waitFor({ state: 'visible', timeout: 30_000 }).then(
        () => 'start' as const,
        () => 'none' as const,
      ),
      page.waitForURL(`**/score/${TARGET_DOMAIN}**`, { timeout: 30_000 }).then(() => 'forwarded' as const),
    ]);
    if (outcome === 'start') await start.click();
    await page.waitForURL(`**/score/${TARGET_DOMAIN}**`, { timeout: 90_000 });
    await expect(page.locator('.result-score .bigscore__n').first()).toContainText(/\d/);
    await page.goBack();
    await expect(page).not.toHaveURL(/\/scoring/);
  });
});

test.describe('@render web audit: the Access session stays on its host', () => {
  test('a page sends the session cookie to staging and to no other host', async ({ page, context, baseURL }) => {
    const sent: Array<Promise<{ url: string; carried: string }>> = [];
    page.on('request', (req) => {
      sent.push(
        req
          .allHeaders()
          .then((headers) => ({ url: req.url(), carried: headers.cookie ?? '' }))
          .catch(() => ({ url: req.url(), carried: '' })),
      );
    });
    await page.goto('/audit');
    // A gated target with no session lands on the Access login host and fails
    // here. Only a target with no wall at all may skip.
    expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? '').origin);
    const session = (await context.cookies()).find((cookie) => cookie.name === ACCESS_COOKIE_NAME);
    test.skip(!session, 'the target has no Access wall, so the run holds no session');

    const home = new URL(page.url()).hostname;
    // Focus is the first interaction, which loads the Turnstile script from a
    // third party.
    const turnstile = page.waitForRequest((req) => new URL(req.url()).hostname === 'challenges.cloudflare.com');
    await page.locator('[data-audit-target]').focus();
    await turnstile;

    const requests = await Promise.all(sent);
    const carrying = requests.filter((req) => req.carried.includes(session?.value ?? '\0'));
    const offHost = requests.filter((req) => new URL(req.url).hostname !== home);
    expect(offHost.length, 'the page reached no third party, so this proved nothing').toBeGreaterThan(0);
    expect(carrying.length, 'the browser sent the cookie nowhere, so Access never saw it').toBeGreaterThan(0);
    expect(carrying.map((req) => new URL(req.url).hostname).filter((hostname) => hostname !== home)).toEqual([]);
  });
});

test.describe('web audit — fetch metadata on the audit POST', () => {
  test('@render the audit page sends the fetch metadata the Worker reads as the web app', async ({ page }) => {
    // A curated tool answers from the registry, so the POST starts no audit.
    await page.goto('/audit');
    await page.fill('[data-audit-target]', 'ripgrep');
    const posted = page.waitForRequest(isAuditPost, { timeout: 60_000 });
    await page.click('[data-audit-submit]');
    const request = await posted;
    const headers = await request.allHeaders();
    expect(headers.origin).toBe(new URL(page.url()).origin);
    // Chromium reports HTTP/2 pseudo-headers (`:authority`, `:path`), which a
    // Worker's request never carries and the Headers constructor refuses.
    const fields = Object.entries(headers).filter(([name]) => !name.startsWith(':'));
    expect(formSurface({ headers: new Headers(fields), url: request.url() })).toBe('webapp');
  });
});
