// /cli opens the homepage on the CLI lane, whatever the visitor last chose, and
// never shows the website board first. Two views of the same promise: the first
// paint held before any script runs (the markup and the stylesheet decide), and
// the settled page after every script has run (surface.ts must not move it).

import { expect, type Page, test } from '@playwright/test';

type Stored = 'web' | 'cli' | null;

const board = (page: Page, lane: 'cli' | 'web') => page.locator(`.board[data-s="${lane}"]`);

async function store(page: Page, stored: Stored) {
  await page.addInitScript((lane) => {
    if (lane) localStorage.setItem('anc-surface', lane);
  }, stored);
}

// Hold the page before any later script runs: no external bundle loads and no
// DOMContentLoaded listener fires, so what shows is the served markup under the
// stylesheet.
async function holdPrePaint(page: Page, stored: Stored) {
  await page.addInitScript((lane) => {
    if (lane) localStorage.setItem('anc-surface', lane);
    const add = document.addEventListener.bind(document);
    document.addEventListener = (
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) => {
      if (type !== 'DOMContentLoaded') add(type, listener, options);
    };
  }, stored);
  await page.route(/\/js\/.*\.js(\?.*)?$/, (route) => route.abort());
}

// Sample the website board once per frame from the first frame on, so a flash
// that a settled-state assertion would miss is recorded.
async function recordWebBoardFrames(page: Page) {
  await page.addInitScript(() => {
    const frames: boolean[] = [];
    (window as unknown as { __webBoardFrames: boolean[] }).__webBoardFrames = frames;
    const sample = () => {
      const web = document.querySelector<HTMLElement>('.board[data-s="web"]');
      if (web) frames.push(getComputedStyle(web).display !== 'none');
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

const sampledWebBoard = (page: Page) =>
  page.evaluate(() => (window as unknown as { __webBoardFrames: boolean[] }).__webBoardFrames);

test.describe('/cli first paint', () => {
  for (const stored of ['web', null, 'cli'] as const) {
    test(`with ${stored ?? 'nothing'} stored, the markup alone shows the CLI board`, async ({ page }) => {
      await holdPrePaint(page, stored);
      await page.goto('/cli');
      await expect(page.locator('#s-cli')).toBeChecked();
      await expect(page.locator('#s-web')).not.toBeChecked();
      await expect(board(page, 'cli')).toBeVisible();
      await expect(board(page, 'web')).toBeHidden();
    });
  }

  test('/ is still the website board when held the same way', async ({ page }) => {
    await holdPrePaint(page, 'web');
    await page.goto('/');
    await expect(page.locator('#s-web')).toBeChecked();
    await expect(board(page, 'web')).toBeVisible();
    await expect(board(page, 'cli')).toBeHidden();
  });
});

test.describe('/cli once every script has run', () => {
  for (const stored of ['web', null] as const) {
    test(`with ${stored ?? 'nothing'} stored, the CLI lane stays selected, is never preceded by the website board, and writes nothing`, async ({
      page,
    }) => {
      await store(page, stored);
      await recordWebBoardFrames(page);
      await page.goto('/cli', { waitUntil: 'load' });
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#s-cli')).toBeChecked();
      await expect(board(page, 'cli')).toBeVisible();
      await expect(board(page, 'web')).toBeHidden();
      const frames = await sampledWebBoard(page);
      expect(frames.length).toBeGreaterThan(0);
      expect(frames.every((shown) => !shown)).toBe(true);
      expect(await page.evaluate(() => localStorage.getItem('anc-surface'))).toBe(stored);
    });
  }

  test('/ still opens on the website lane when web is stored', async ({ page }) => {
    await store(page, 'web');
    await page.goto('/', { waitUntil: 'load' });
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#s-web')).toBeChecked();
    await expect(board(page, 'web')).toBeVisible();
    await expect(board(page, 'cli')).toBeHidden();
  });

  test('choosing Website on /cli is a gesture, so it is remembered', async ({ page }) => {
    await store(page, null);
    await page.goto('/cli', { waitUntil: 'load' });
    await page.waitForLoadState('networkidle');
    await page.locator('label[for="s-web"]').click();
    await expect(board(page, 'web')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('anc-surface'))).toBe('web');
  });
});

test.describe('a lane choice survives a reload', () => {
  for (const [from, to] of [
    ['/cli', '/'],
    ['/?lane=cli', '/'],
    ['/scorecards?lane=cli', '/scorecards'],
  ] as const) {
    test(`Website chosen on ${from} is what a reload shows`, async ({ page }) => {
      await page.goto(from, { waitUntil: 'load' });
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#s-cli')).toBeChecked();
      await page.locator('label[for="s-web"]').click();
      await page.reload({ waitUntil: 'load' });
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#s-web')).toBeChecked();
      await expect(board(page, 'web')).toBeVisible();
      await expect(board(page, 'cli')).toBeHidden();
      const { pathname, search } = new URL(page.url());
      expect(`${pathname}${search}`).toBe(to);
    });
  }
});
