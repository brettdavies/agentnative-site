// The `robots`, `sitemap`, and `content-signals` checks against the forms their
// specs allow: RFC 9309, the sitemaps.org protocol, and contentsignals.org.
// Each case runs the registry's own entry, so the patterns under test are the
// ones the audit uses.

import { describe, expect, test } from 'bun:test';
import { loadRegistry } from '../scripts/web-audit/conformance-corpus';
import { runHttp } from '../src/worker/audit-web/handlers/http';
import type { HandlerContext } from '../src/worker/audit-web/handlers/types';
import { stubFetch } from './helpers/stub-fetch';

const registry = loadRegistry();

async function statusFor(id: string, body: string, contentType: string): Promise<string> {
  const check = registry.checks.find((c) => c.id === id);
  if (!check) throw new Error(`registry has no ${id} check`);
  const fetchImpl = stubFetch(() => new Response(body, { status: 200, headers: { 'content-type': contentType } }));
  const ctx: HandlerContext = {
    base: 'https://example.com/',
    host: 'example.com',
    mcpEndpoint: null,
    protocolVersion: '2025-06-18',
    defaultTimeoutMs: 5000,
    fetchOptions: { fetchImpl },
  };
  return (await runHttp(check, ctx)).status;
}

const TEXT = 'text/plain; charset=utf-8';
const XML = 'application/xml';
const HTML = 'text/html; charset=utf-8';

const APP_SHELLS: ReadonlyArray<readonly [string, string]> = [
  [
    'a document with a doctype',
    '<!DOCTYPE html>\n<html lang="en">\n<head><title>App</title></head>\n<body><div id="root"></div></body>\n</html>\n',
  ],
  ['a minified document', '<!doctype html><html><head></head><body><div id="root"></div></body></html>'],
  ['a document with no doctype', '<html>\n<body><div id="root"></div></body>\n</html>\n'],
  ['a document behind a leading comment', '<!-- build 42 -->\n<!DOCTYPE html>\n<html><body></body></html>\n'],
  [
    'a document with a bare URL on its own line',
    '<!DOCTYPE html>\n<html><body><pre>\nhttps://example.com/docs\n</pre></body></html>\n',
  ],
];

describe('robots: a 200 counts only when the body is not an HTML document', () => {
  for (const [name, body] of APP_SHELLS) {
    test(`an app shell served as HTML is broken: ${name}`, async () => {
      expect(await statusFor('robots', body, HTML)).toBe('broken');
    });
  }

  test('an app shell labelled text/plain is broken too', async () => {
    expect(await statusFor('robots', APP_SHELLS[0][1], TEXT)).toBe('broken');
  });

  // RFC 9309 section 2.2: `robotstxt = *(group / emptyline)`, plus records
  // outside the protocol such as Sitemap (section 2.2.4).
  const valid: ReadonlyArray<readonly [string, string]> = [
    ['a group with rules', 'User-agent: *\nDisallow: /private\nAllow: /\n'],
    ['a group with no rules', 'User-agent: GPTBot\n'],
    ['an empty file', ''],
    ['comments only', '# nothing is disallowed\n'],
    ['a Sitemap record only', 'Sitemap: https://example.com/sitemap.xml\n'],
    ['CRLF line ends', 'User-agent: *\r\nDisallow:\r\n'],
    ['a byte order mark', '﻿User-agent: *\nDisallow:\n'],
    ['a comment that names an HTML tag', '# <html> pages stay crawlable\nUser-agent: *\nAllow: /\n'],
  ];
  for (const [name, body] of valid) {
    test(`passes ${name}`, async () => {
      expect(await statusFor('robots', body, TEXT)).toBe('pass');
    });
  }
});

describe('sitemap: a 200 counts only when the body is a form the sitemaps protocol allows', () => {
  for (const [name, body] of APP_SHELLS) {
    test(`an app shell is broken: ${name}`, async () => {
      expect(await statusFor('sitemap', body, HTML)).toBe('broken');
    });
  }

  const notSitemaps: ReadonlyArray<readonly [string, string, string]> = [
    ['an empty body', '', XML],
    ['a plain-text apology', 'Page not found.\n', TEXT],
    ['a JSON error', '{"error":"not found"}', 'application/json'],
    ['a robots.txt', 'User-agent: *\nSitemap: https://example.com/sitemap.xml\n', TEXT],
    ['an element whose name only starts like a feed', '<feed-list></feed-list>', HTML],
  ];
  for (const [name, body, type] of notSitemaps) {
    test(`${name} is broken`, async () => {
      expect(await statusFor('sitemap', body, type)).toBe('broken');
    });
  }

  const NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';
  const urlset = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="${NS}">\n  <url><loc>https://example.com/</loc></url>\n</urlset>\n`;
  const valid: ReadonlyArray<readonly [string, string, string]> = [
    ['a urlset', urlset, XML],
    ['a urlset served as text/xml', urlset, 'text/xml'],
    [
      'a urlset on one line',
      `<?xml version="1.0"?><urlset xmlns="${NS}"><url><loc>https://example.com/</loc></url></urlset>`,
      XML,
    ],
    ['a urlset whose root tag wraps onto the next line', `<urlset\n  xmlns="${NS}">\n</urlset>\n`, XML],
    [
      'a urlset behind a stylesheet instruction and a comment',
      `<?xml version="1.0"?>\n<?xml-stylesheet type="text/xsl" href="/s.xsl"?>\n<!-- generated -->\n<urlset xmlns="${NS}"></urlset>\n`,
      XML,
    ],
    [
      'a urlset with a namespace prefix',
      `<sm:urlset xmlns:sm="${NS}"><sm:url><sm:loc>https://example.com/</sm:loc></sm:url></sm:urlset>`,
      XML,
    ],
    [
      'a urlset whose XHTML alternates use the html prefix',
      `<urlset xmlns="${NS}" xmlns:html="http://www.w3.org/1999/xhtml">\n<url><loc>https://example.com/</loc>\n<html:link rel="alternate" hreflang="de" href="https://example.com/de"/>\n</url>\n</urlset>\n`,
      XML,
    ],
    [
      'a sitemap index',
      `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="${NS}">\n  <sitemap><loc>https://example.com/s1.xml</loc></sitemap>\n</sitemapindex>\n`,
      XML,
    ],
    [
      'an RSS 2.0 feed',
      '<?xml version="1.0"?>\n<rss version="2.0"><channel><link>https://example.com/</link></channel></rss>\n',
      'application/rss+xml',
    ],
    [
      'an Atom 1.0 feed',
      '<?xml version="1.0"?>\n<feed xmlns="http://www.w3.org/2005/Atom"></feed>\n',
      'application/atom+xml',
    ],
    ['an Atom 0.3 feed', '<?xml version="1.0"?>\n<feed version="0.3" xmlns="http://purl.org/atom/ns#"></feed>\n', XML],
    ['a text file with one URL per line', 'https://example.com/\nhttps://example.com/docs?page=2\n', TEXT],
    ['a one-URL text file with CRLF and a byte order mark', '﻿http://example.com/\r\n', TEXT],
  ];
  for (const [name, body, type] of valid) {
    test(`passes ${name}`, async () => {
      expect(await statusFor('sitemap', body, type)).toBe('pass');
    });
  }
});

describe('content-signals: a Content-Signal line may be limited to a path', () => {
  const robots = (line: string) => `User-agent: *\n${line}\nAllow: /\n`;

  const scoped = [
    'Content-Signal: /blog/ ai-train=no, search=yes, ai-input=no',
    'Content-Signal: /about ai-train=yes, search=yes, ai-input=yes',
    'Content-Signal: /blog/ ai-train=no',
    'content-signal:/\tsearch=yes',
  ];
  for (const line of scoped) {
    test(`passes ${JSON.stringify(line)}`, async () => {
      expect(await statusFor('content-signals', robots(line), TEXT)).toBe('pass');
    });
  }

  const sitewide = [
    'Content-Signal: ai-train=no, search=yes, ai-input=no',
    'content-signal: search=yes',
    'Content-Signal:ai-input=yes',
    '  Content-Signal: ai-train=no',
  ];
  for (const line of sitewide) {
    test(`still passes the site-wide form ${JSON.stringify(line)}`, async () => {
      expect(await statusFor('content-signals', robots(line), TEXT)).toBe('pass');
    });
  }

  const none = [
    'Content-Signal: /blog/',
    'Content-Signal: /blog/ other=yes',
    'Content-Signal: /blog/\nsearch=yes',
    'Content-Signal: blog ai-train=no',
    '# Content-Signal: /blog/ ai-train=no',
  ];
  for (const line of none) {
    test(`reads ${JSON.stringify(line)} as no signal`, async () => {
      expect(await statusFor('content-signals', robots(line), TEXT)).toBe('absent');
    });
  }
});

// The audited site chooses these bodies and nothing caps their size, so a pattern
// that rescans a run of whitespace from every line start stalls the audit.
test('robots and sitemap judge a long run of blank lines in linear time', async () => {
  const blank = '\n'.repeat(200_000);
  const started = performance.now();
  expect(await statusFor('robots', blank, TEXT)).toBe('pass');
  expect(await statusFor('sitemap', blank, TEXT)).toBe('broken');
  expect(performance.now() - started).toBeLessThan(2000);
}, 60_000);
