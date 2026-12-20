// The terms and support pages, the privacy page's contact line, and the footer
// that links them, read from the built dist/. One support constant feeds every
// page that names the address, so a page that drifts from it fails here.

import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SUPPORT_CONTACT_EMAIL } from '../src/shared/operator-contact';
import { requireDistBuild } from './helpers/dist';
import { REPO_ROOT } from './helpers/workflows';

const DIST_DIR = join(REPO_ROOT, 'dist');
const NEW_PAGES = ['terms', 'support'] as const;
const PAGES_NAMING_THE_ADDRESS = ['terms', 'support', 'privacy'] as const;

async function dist(name: string): Promise<string> {
  requireDistBuild(DIST_DIR);
  return readFile(join(DIST_DIR, name), 'utf8');
}

describe('terms and support pages (built dist/)', () => {
  test.each([...NEW_PAGES])(
    '/%s builds an HTML page and a markdown twin with title, description and url front matter',
    async (name) => {
      const twin = await dist(`${name}.md`);
      const frontmatter = twin.slice(0, twin.indexOf('\n---', 4));
      expect(frontmatter).toMatch(/^---\ntitle: .+/);
      expect(frontmatter).toMatch(/\ndescription: .{20,}/);
      expect(frontmatter).toContain(`\nurl: https://anc.dev/${name}`);
      const html = await dist(`${name}.html`);
      expect(html).toContain(`<link rel="canonical" href="https://anc.dev/${name}">`);
      expect(html).not.toContain('---\ntitle:');
    },
  );

  test.each([...NEW_PAGES])('/%s is in the sitemap and under llms.txt "## Pages"', async (name) => {
    expect(await dist('sitemap.xml')).toContain(`<loc>https://anc.dev/${name}</loc>`);
    const llms = await dist('llms.txt');
    const pages = llms.slice(llms.indexOf('## Pages'));
    expect(pages).toContain(`](https://anc.dev/${name}.md)`);
  });

  test.each([...NEW_PAGES])('/%s names who operates the site, in its HTML and its twin', async (name) => {
    for (const file of [`${name}.html`, `${name}.md`]) {
      expect((await dist(file)).replace(/\s+/g, ' ')).toContain('The operator of anc.dev is Brett Davies.');
    }
  });

  test('/support links the Glama connector and names the registry entry, in its HTML and its twin', async () => {
    for (const file of ['support.html', 'support.md']) {
      const page = await dist(file);
      expect(page).toContain('https://glama.ai/mcp/connectors/dev.anc/anc');
      expect(page).toContain('dev.anc/anc');
    }
  });

  test('every page footer links both pages', async () => {
    const html = await dist('index.html');
    expect(html).toContain('<a href="/terms">Terms</a>');
    expect(html).toContain('<a href="/support">Support</a>');
  });
});

describe('the support address (built dist/)', () => {
  test.each([...PAGES_NAMING_THE_ADDRESS])(
    '%s names the support constant in its HTML, its twin and llms-full.txt',
    async (name) => {
      expect(await dist(`${name}.html`)).toContain(SUPPORT_CONTACT_EMAIL);
      expect(await dist(`${name}.md`)).toContain(SUPPORT_CONTACT_EMAIL);
    },
  );

  test('llms-full.txt carries the support address', async () => {
    expect(await dist('llms-full.txt')).toContain(SUPPORT_CONTACT_EMAIL);
  });

  test('the privacy page names the support address as the contact and no longer names the repository for it', async () => {
    const privacy = await dist('privacy.md');
    expect(privacy.replace(/\s+/g, ' ')).toContain(`the address to write to is ${SUPPORT_CONTACT_EMAIL}`);
    expect(privacy).not.toContain('is the contact channel');
  });

  test('the privacy page says what an MCP tool call stores', async () => {
    const privacy = await dist('privacy.md');
    expect(privacy).toContain('## What an MCP tool call stores');
    const text = privacy.replace(/\s+/g, ' ');
    expect(text).toContain('one unit in the daily count of MCP calls');
    expect(text).toContain('counted in the view tally and sent to the operator as an audit email');
    expect(text).toContain('whether the request came from a listed browser origin');
    expect(text).toContain('The line carries no IP address and no tool result.');
    expect(text).toContain("A tool call's line names no target.");
  });

  test('the privacy page says the rate-limit counters hold an HMAC of the address and expire within the KV window', async () => {
    const privacy = (await dist('privacy.md')).replace(/\s+/g, ' ');
    expect(privacy).toContain(
      'No record the site writes, and no rate-limit key or hourly window, holds a client IP address.',
    );
    expect(privacy).toContain('keyed on an HMAC-SHA-256 of the address under a secret only the site holds');
    expect(privacy).not.toContain("keyed on the client's IP address");
    expect(privacy).toContain('Each counter expires within two hours');
    const limiter = await readFile(join(REPO_ROOT, 'src/worker/audit-web/limiter.ts'), 'utf8');
    const ttl = Number(/const HOURLY_KV_TTL_SECONDS = (\d+);/.exec(limiter)?.[1]);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(2 * 3600);
  });
});
