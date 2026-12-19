import { expect, test, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-19 (his screenshot): the board's title row on the computer had five button looks, two filled lilac buttons
// ("שיבוץ אימון" and the Garmin send), the Garmin send taller than the rest, a green "התכנית מוכנה" and a wide group
// box far from its chevron. His pick (sketch PFT9Xay3…, option א): no "שיבוץ אימון" in the bar, one height for every
// item, no filled button, "⋯" last at the left end; under 1280px the two quiet tools live in "⋯". Read only.
test.use({ storageState: authFile('coach') });

async function openBoard(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/planning/assignments');
  await page.waitForLoadState('networkidle');
  const bar = page.getByTestId('coach-board-header');
  await expect(bar).toBeVisible();
  return bar;
}

test('the board bar: one height, no filled button, no "שיבוץ אימון", "⋯" last', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'computer only: the phone has its own week band');
  const bar = await openBoard(page, 1440);
  await page.screenshot({ path: info.outputPath('board-bar-1440.png'), clip: { x: 0, y: 0, width: 1440, height: 110 } });

  await expect(bar.getByRole('button', { name: 'שיבוץ אימון', exact: true })).toHaveCount(0);
  await expect(bar.locator('.g-btn-accent, .g-btn-good-outline')).toHaveCount(0);
  await expect(bar.getByTestId('weekly-targets-button')).toBeVisible();
  await expect(bar.getByTestId('plan-ready-button')).toBeVisible();

  // Every control of the row stands the same height (the Garmin send was 40 beside 34).
  const heights = await bar.evaluate((el) => [...el.querySelectorAll<HTMLElement>('button, [data-testid="board-week-step"]')]
    .filter((node) => node.offsetParent && !node.closest('[data-testid="board-week-step"] button'))
    .filter((node) => !node.closest('[data-testid="board-week-step"]') || node.dataset.testid === 'board-week-step')
    .map((node) => Math.round(node.getBoundingClientRect().height)));
  expect(new Set(heights).size, `heights ${heights.join(',')}`).toBe(1);

  // "⋯" is the row's last control, at its left end (RTL).
  const more = (await bar.getByTestId('board-more-menu').boundingBox())!;
  const garmin = (await bar.getByTestId('garmin-bulk-send').boundingBox())!;
  expect(more.x).toBeLessThan(garmin.x);

  // On the wide bar the two tools are not repeated in "⋯".
  await bar.getByTestId('board-more-menu').click();
  await expect(page.getByRole('menuitem', { name: 'התכנית מוכנה' })).toBeHidden();
  await expect(page.getByRole('menuitem', { name: 'יעדים שבועיים' })).toBeHidden();
  await page.keyboard.press('Escape');
});

test('a narrow computer keeps the bar on one row: the quiet tools move into "⋯"', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'computer only');
  const bar = await openBoard(page, 1024);
  await page.screenshot({ path: info.outputPath('board-bar-1024.png'), clip: { x: 0, y: 0, width: 1024, height: 110 } });
  await expect(bar.getByTestId('plan-ready-button')).toBeHidden();
  await expect(bar.getByTestId('weekly-targets-button')).toBeHidden();
  const tops = await bar.evaluate((el) => [...el.querySelectorAll<HTMLElement>('button')]
    .filter((node) => node.offsetParent && !node.closest('[data-testid="board-week-step"]'))
    .map((node) => Math.round(node.getBoundingClientRect().top)));
  expect(new Set(tops).size, `tops ${tops.join(',')}`).toBe(1);

  await bar.getByTestId('board-more-menu').click();
  await page.getByRole('menuitem', { name: 'התכנית מוכנה' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});
