// The leaderboard's first paint. lane-init stamps a stored CLI lane on <html>,
// the CSS answers that attribute before the radios parse, and a later step
// hands the choice to a radio and removes it. These hold the page in that state
// by dropping lane-init's DOMContentLoaded listener and every external script,
// so what shows is what the attribute and the stylesheet decide.

import { expect, type Page, test } from '@playwright/test';

async function holdPrePaint(page: Page, stored: 'cli' | null) {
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

const board = (page: Page, lane: 'cli' | 'web') => page.locator(`.board[data-s="${lane}"]`);

test.describe('leaderboard pre-paint', () => {
  test('a stored CLI lane shows the CLI board before any later script runs', async ({ page }) => {
    await holdPrePaint(page, 'cli');
    await page.goto('/scorecards');
    // Both preconditions mean the page is still the one lane-init left: once
    // the radio is checked the attribute is gone and :has() decides instead.
    await expect(page.locator('html')).toHaveAttribute('data-surface', 'cli');
    await expect(page.locator('#s-cli')).not.toBeChecked();
    await expect(board(page, 'cli')).toBeVisible();
    await expect(board(page, 'web')).toBeHidden();
  });

  test('no stored lane shows the website board before any later script runs', async ({ page }) => {
    await holdPrePaint(page, null);
    await page.goto('/scorecards');
    await expect(page.locator('html')).not.toHaveAttribute('data-surface');
    await expect(page.locator('#s-web')).toBeChecked();
    await expect(board(page, 'web')).toBeVisible();
    await expect(board(page, 'cli')).toBeHidden();
  });
});
