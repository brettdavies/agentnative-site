// Which prompt each built page's footer hands an assistant. Reads dist/, so
// `bun run build` comes first. The Worker-rendered pages are covered beside
// their routes (audit-result-route.test.ts, scoring-page.test.ts).

import { describe, expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { emitShell } from '../src/build/shell.mjs';
import {
  type AskAiFooter,
  askAiFooter,
  bothLanesFooter,
  laneFooter,
  leaderboardFooter,
  principleFooter,
  scorecardFooter,
} from './helpers/ask-ai';

const DIST = join(import.meta.dir, '..', 'dist');

const footerOn = async (page: string) => askAiFooter(await readFile(join(DIST, page), 'utf8'));

// The pages that ask something other than the website audit question.
const OWN_QUESTION = /^(score\/.+|p[1-8]\.html|guides\/cli\.html|index\.html|cli\.html|audit\.html|scorecards\.html)$/;

async function builtPages(): Promise<string[]> {
  const files = await readdir(DIST, { recursive: true });
  return files.filter((file) => file.endsWith('.html') && !file.startsWith('_internal/'));
}

describe('the ask-an-AI footer on built pages', () => {
  test.each([1, 2, 3, 4, 5, 6, 7, 8])('/p%i asks about that principle from its own twin', async (n) => {
    expect(await footerOn(`p${n}.html`)).toEqual(principleFooter(n));
  });

  test('every CLI scorecard asks about its tool from its own twin', async () => {
    const pages = (await builtPages()).filter((file) => file.startsWith('score/'));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const name = page.slice('score/'.length, -'.html'.length);
      expect(await footerOn(page), page).toEqual(scorecardFooter(name));
    }
  });

  test('every other page asks about the website audit', async () => {
    const pages = (await builtPages()).filter((file) => !OWN_QUESTION.test(file));
    for (const page of ['terms.html', 'privacy.html', 'support.html', 'about.html', 'install.html']) {
      expect(pages).toContain(page);
    }
    for (const page of pages) {
      expect(await footerOn(page), page).toEqual(laneFooter('web'));
    }
  });

  test('the CLI guide asks about the CLI standard, and a web guide about the website audit', async () => {
    expect(await footerOn('guides/cli.html')).toEqual(laneFooter('cli'));
    expect(await footerOn('guides/llms-txt.html')).toEqual(laneFooter('web'));
  });

  test.each(['index.html', 'cli.html', 'audit.html'])(
    '%s carries both blocks, each marked with its lane',
    async (page) => {
      expect(await footerOn(page)).toEqual(bothLanesFooter());
    },
  );

  test.each(['cli', 'web'] as const)('the leaderboard %s segment asks who leads on its own board', async (lane) => {
    const inLane = ({ links, headings }: AskAiFooter) => ({
      links: links.filter((link) => link.set === lane),
      headings: headings.filter((heading) => heading.set === lane),
    });
    expect(inLane(await footerOn('scorecards.html'))).toEqual(inLane(leaderboardFooter()));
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
