import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-11-18 (owner): a 10.04 km workout read "10.0 ק"מ" in the segments summary, and a 3-minute segment never said
// how far it went. The total is exact to two places, and every row carries a time column and a distance column,
// like Garmin's lap list; the planned one of the two is bold.
test.use({ storageState: authFile('noa') });

test('the km total is exact and every segment row shows both time and distance', async ({ page }) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const card = page.getByTestId('review-segments');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('review-segments-summary')).toContainText(/\d+\.\d\d ק"מ/);
  await expect(page.getByTestId('review-segments-summary')).not.toContainText(/\d+\.\d ק"מ/);

  const head = card.locator('.g-ladder-head');
  await expect(head.locator('.g-ladder-time')).toHaveText('זמן');
  await expect(head.locator('.g-ladder-dist')).toContainText('מרחק');

  const rows = card.locator('[data-testid^="review-segment-"].g-ladder-row:not(.g-ladder-head)');
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index += 1) {
    const row = rows.nth(index);
    await expect(row.locator('.g-ladder-time bdi').first()).toHaveText(/^(\d+:\d\d(\.\d)?|—)$/);
    await expect(row.locator('.g-ladder-dist bdi').first()).toHaveText(/^(\d+\.\d\d|—)$/);
  }
  // The page never scrolls sideways on the phone with the two columns.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await card.screenshot({ path: `test-results/segments-time-distance-${test.info().project.name}.png` });
});
