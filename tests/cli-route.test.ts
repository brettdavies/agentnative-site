// /cli: the homepage with the CLI lane selected, served as a page of its own
// so a link preview reads its card. Every assertion reads the representation it
// asked for: an explicit Accept for HTML, and the twin by name or by negotiation.

import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SITE_OG_IMAGE_VERSIONED_PATH } from '../src/shared/og-card';
import { applyHeaders, hitMinCacheTag } from '../src/worker/headers';
import worker, { type Env } from '../src/worker/index';
import { distResolvingAssetsEnv, requireDistBuild } from './helpers/dist';

const ROOT = join(import.meta.dir, '..');
const DIST = join(ROOT, 'dist');
const HTML = { Accept: 'text/html,application/xhtml+xml' };
const MARKDOWN = { Accept: 'text/markdown' };

const hashedName = async (file: string) =>
  `/og-image-${createHash('sha256')
    .update(await readFile(join(ROOT, 'public', file)))
    .digest('hex')
    .slice(0, 12)}.png`;

// The asset binding types each file it serves; the bare dist stub does not.
function typedAssets(): Fetcher {
  const assets = distResolvingAssetsEnv(DIST).ASSETS;
  return {
    async fetch(input: Request | string): Promise<Response> {
      const res = await assets.fetch(input as Request);
      const path = new URL(typeof input === 'string' ? input : input.url).pathname;
      const type = path.endsWith('.md') ? 'text/markdown; charset=utf-8' : 'text/html; charset=utf-8';
      return new Response(res.body, { status: res.status, headers: { 'content-type': type } });
    },
  } as unknown as Fetcher;
}

function env(): Env {
  requireDistBuild(DIST);
  return {
    ASSETS: typedAssets(),
    SCORE_CACHE: { get: async () => null, put: async () => {}, delete: async () => {} } as unknown as R2Bucket,
    TURNSTILE_SITEKEY: 'sitekey-test',
  } as unknown as Env;
}

async function get(path: string, headers: HeadersInit): Promise<{ res: Response; body: string }> {
  const res = await worker.fetch(new Request(`https://anc.dev${path}`, { headers }), env(), {
    waitUntil() {},
    passThroughOnException() {},
  } as unknown as ExecutionContext);
  return { res, body: await res.text() };
}

const meta = (html: string, attr: 'property' | 'name', key: string) =>
  new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`).exec(html)?.[1];
const canonical = (html: string) => /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1];
const jsonLdImage = (html: string) => /"image":"([^"]*)"/.exec(html)?.[1];
const radio = (html: string, id: 's-cli' | 's-web') => new RegExp(`<input[^>]*id="${id}"[^>]*>`).exec(html)?.[0] ?? '';
const isChecked = (tag: string) => /\schecked(?:=|\s|>|\/)/.test(tag);

describe('/cli as a page', () => {
  test('answers 200 HTML with the CLI radio checked and the website radio not', async () => {
    const { res, body } = await get('/cli', HTML);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toContain('text/html');
    expect(isChecked(radio(body, 's-cli'))).toBe(true);
    expect(isChecked(radio(body, 's-web'))).toBe(false);
  });

  test('names the CLI social card in og:image, twitter:image and the JSON-LD image', async () => {
    const { body } = await get('/cli', HTML);
    const card = `https://anc.dev${await hashedName('og-image-cli.png')}`;
    expect(card).not.toContain(SITE_OG_IMAGE_VERSIONED_PATH);
    expect(meta(body, 'property', 'og:image')).toBe(card);
    expect(meta(body, 'name', 'twitter:image')).toBe(card);
    expect(jsonLdImage(body)).toBe(card);
  });

  test('describes the CLI card in the image alt text, not the site-wide card', async () => {
    const cli = (await get('/cli', HTML)).body;
    const home = (await get('/', HTML)).body;
    const alt = meta(cli, 'property', 'og:image:alt');
    expect(alt).toContain('MUST run without prompting');
    expect(meta(cli, 'name', 'twitter:image:alt')).toBe(alt);
    expect(alt).not.toBe(meta(home, 'property', 'og:image:alt'));
  });

  test('og:url is /cli and the canonical link is the homepage', async () => {
    const { body } = await get('/cli', HTML);
    expect(meta(body, 'property', 'og:url')).toBe('https://anc.dev/cli');
    expect(canonical(body)).toBe('https://anc.dev/');
  });

  test('keeps the homepage title, description and og:title', async () => {
    const home = (await get('/', HTML)).body;
    const cli = (await get('/cli', HTML)).body;
    expect(/<title>([^<]*)<\/title>/.exec(cli)?.[1]).toBe(/<title>([^<]*)<\/title>/.exec(home)?.[1]);
    for (const [attr, key] of [
      ['name', 'description'],
      ['property', 'og:title'],
      ['property', 'og:description'],
    ] as const) {
      expect(meta(cli, attr, key)).toBeDefined();
      expect(meta(cli, attr, key)).toBe(meta(home, attr, key));
    }
  });

  test('is filled like the homepage: no placeholder is left and the sitekey is set', async () => {
    const { body } = await get('/cli', HTML);
    expect(body).not.toContain('{{');
    expect(meta(body, 'name', 'turnstile-sitekey')).toBe('sitekey-test');
  });

  test('links its own twin', async () => {
    const { body } = await get('/cli', HTML);
    expect(body).toContain('<link rel="alternate" type="text/markdown" href="/cli.md"');
  });

  test('the homepage keeps the site-wide card, the website radio and its own og:url', async () => {
    const { body } = await get('/', HTML);
    const card = `https://anc.dev${SITE_OG_IMAGE_VERSIONED_PATH}`;
    expect(meta(body, 'property', 'og:image')).toBe(card);
    expect(meta(body, 'name', 'twitter:image')).toBe(card);
    expect(jsonLdImage(body)).toBe(card);
    expect(meta(body, 'property', 'og:url')).toBe('https://anc.dev/');
    expect(isChecked(radio(body, 's-web'))).toBe(true);
    expect(isChecked(radio(body, 's-cli'))).toBe(false);
  });
});

describe('the /cli twin', () => {
  const frontmatterUrl = (md: string) => /^url: (.+)$/m.exec(md)?.[1];
  const bodyOf = (md: string) => md.slice(md.indexOf('\n---\n', 4) + 5);

  test('/cli.md is the homepage twin with its url naming /cli', async () => {
    const twin = await get('/cli.md', {});
    const home = await get('/index.md', {});
    expect(twin.res.status).toBe(200);
    expect(twin.res.headers.get('content-type') ?? '').toContain('text/markdown');
    expect(frontmatterUrl(twin.body)).toBe('https://anc.dev/cli');
    expect(frontmatterUrl(home.body)).toBe('https://anc.dev/');
    expect(bodyOf(twin.body)).toBe(bodyOf(home.body));
    expect(twin.body).not.toContain('{{');
  });

  test('Accept: text/markdown on /cli answers the same twin', async () => {
    const negotiated = await get('/cli', MARKDOWN);
    const named = await get('/cli.md', {});
    expect(negotiated.res.status).toBe(200);
    expect(negotiated.res.headers.get('content-type') ?? '').toContain('text/markdown');
    expect(negotiated.body).toBe(named.body);
  });

  test('Accept: text/markdown on /cli/ is filled, answers the same twin and carries the homepage cache tag', async () => {
    const slashed = await get('/cli/', MARKDOWN);
    const named = await get('/cli.md', {});
    expect(slashed.body).not.toContain('{{');
    expect(slashed.body).toBe(named.body);
    expect(slashed.res.headers.get('cache-tag')).toBe(hitMinCacheTag('/'));
  });
});

describe('/cli is the homepage for caching and discovery', () => {
  test('carries the homepage cache tag, so a board purge reaches it', () => {
    expect(hitMinCacheTag('/')).not.toBeNull();
    for (const path of ['/cli', '/cli/', '/cli.md']) expect(hitMinCacheTag(path)).toBe(hitMinCacheTag('/'));
    for (const path of ['/cli/extra', '/clip', '/cli.json']) expect(hitMinCacheTag(path)).toBeNull();
  });

  test('stays out of the sitemap', async () => {
    requireDistBuild(DIST);
    const sitemap = await readFile(join(DIST, 'sitemap.xml'), 'utf8');
    expect(sitemap).toContain('<loc>https://anc.dev/</loc>');
    expect(sitemap).not.toContain('<loc>https://anc.dev/cli</loc>');
    expect(sitemap).not.toContain('<loc>https://anc.dev/cli.md</loc>');
  });
});

describe('the CLI social card', () => {
  test('ships under its content hash, byte for byte', async () => {
    requireDistBuild(DIST);
    const name = await hashedName('og-image-cli.png');
    const shipped = await readFile(join(DIST, name));
    expect(shipped.equals(await readFile(join(ROOT, 'public', 'og-image-cli.png')))).toBe(true);
  });

  test('is cached for a year under that name, as the site-wide card is', async () => {
    const name = await hashedName('og-image-cli.png');
    const headers = applyHeaders(new Response('png'), {
      request: new Request(`https://anc.dev${name}`),
      servedMarkdown: false,
      pathname: name,
    }).headers;
    expect(headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });
});
