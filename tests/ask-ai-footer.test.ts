// Which prompt each built page's footer hands an assistant. Reads dist/, so
// `bun run build` comes first. The Worker-rendered pages are covered beside
// their routes (audit-result-route.test.ts, scoring-page.test.ts).

import { describe, expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { emitShell } from '../src/build/shell.mjs';
import { askAiLinks, bothSets, CLI_ASK_AI_PROMPT, oneSet, WEB_ASK_AI_PROMPT } from './helpers/ask-ai';

const DIST = join(import.meta.dir, '..', 'dist');

const linksOn = async (page: string) => askAiLinks(await readFile(join(DIST, page), 'utf8'));

describe('the ask-an-AI footer on built pages', () => {
  test('every fix page asks about the website audit', async () => {
    const pages = (await readdir(join(DIST, 'fix'))).filter((file) => file.endsWith('.html'));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      expect(await linksOn(`fix/${page}`), page).toEqual(oneSet(WEB_ASK_AI_PROMPT));
    }
  });

  test('the web scorecard schema page asks about the website audit', async () => {
    expect(await linksOn('web-scorecard-schema.html')).toEqual(oneSet(WEB_ASK_AI_PROMPT));
  });

  test.each(['p1.html', 'score/ripgrep.html', 'scorecard-schema.html', 'about.html', 'audit.html'])(
    '%s asks about the CLI standard',
    async (page) => {
      expect(await linksOn(page)).toEqual(oneSet(CLI_ASK_AI_PROMPT));
    },
  );

  test.each(['index.html', 'scorecards.html'])('%s carries both sets, each marked with its lane', async (page) => {
    expect(await linksOn(page)).toEqual(bothSets());
  });
});

test('emitShell refuses a lane it has no prompt for', () => {
  const page = {
    title: 'About',
    description: 'About anc.dev',
    canonicalPath: '/about',
    breadcrumb: 'About',
    bodyHtml: '<article>body</article>',
    themeInitJs: '',
  };
  for (const lane of ['website', 'deferred']) {
    expect(() => emitShell({ ...page, lane: lane as never }), lane).toThrow(`lane "${lane}"`);
  }
});
