import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-18: on the computer the board's title row (the week, the group, "יעדים שבועיים", "שיבוץ אימון", the
// Garmin send) scrolled away with the page, so changing the week meant scrolling back up. It stays on top now,
// paints the page ground under it, and the next-week arrow still works after a long scroll. Read only.
test.use({ storageState: authFile('coach') });

test('the board title row stays on top while the board scrolls', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'computer only: the phone has its own week band');
  await page.goto('/planning/assignments');
  await page.waitForLoadState('networkidle');
  const bar = page.locator('header.g-topbar', { has: page.getByTestId('coach-board-header') });
  await expect(bar).toBeVisible();

  // The QA club is short: a tall block under the board makes the page scroll the way a full club does.
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '2400px';
    document.querySelector('[data-testid="coach-board"]')!.append(spacer);
  });
  await page.mouse.wheel(0, 220);
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('board-bar-rows-under.png') });
  await page.mouse.wheel(0, 1400);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(800);

  const box = (await bar.boundingBox())!;
  expect(Math.abs(box.y)).toBeLessThan(2);
  // Not see-through: the rows that slide under it are hidden by the page ground.
  expect(await bar.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  await page.screenshot({ path: info.outputPath('board-bar-scrolled.png') });

  const header = page.getByTestId('coach-board-header');
  const before = await header.innerText();
  await header.getByRole('button', { name: /הבא/ }).first().click();
  await expect.poll(() => header.innerText()).not.toBe(before);
  // Still on top after the week changed.
  expect(Math.abs((await bar.boundingBox())!.y)).toBeLessThan(2);
});
