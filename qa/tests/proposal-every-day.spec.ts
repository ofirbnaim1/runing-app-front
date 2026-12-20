import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-15: the way into "שבוע מוצע" is on the coach's Today on every day of the week. Before, it showed from
// Thursday to Saturday only: a coach who finished a season on a Sunday could not find where its weeks become
// workouts. The clock is set to a Sunday, the day the entry used to be missing.
// 2026-11-29: the proposed week lives on the board. The entry opens the board on next week with its suggestions
// open (the tab beside the board on a computer, the sheet on a phone), not the separate proposal screen.
test.use({ storageState: authFile('coach') });

test('the weekly approval is reachable from Today on a Sunday, for next week, on the board', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-15T09:00:00+02:00'));
  await page.goto('/planning');
  const entry = page.locator('[data-section="week-proposal"], [data-section="week-proposal-empty"]').first();
  await expect(entry).toBeVisible({ timeout: 30_000 });
  // Owner 2026-12-20: both entries are equal parts of one strip (option ג), no longer pills of their own.
  await expect(entry).toHaveClass(/g-cm-seg/);
  await expect(page.getByTestId('home-proposal-debrief-link')).toHaveClass(/g-cm-seg/);
  await page.screenshot({ path: `test-results/proposal-every-day-${test.info().project.name}.png` });
  await entry.click();
  // Next week, one week at a time, on the board.
  await expect(page).toHaveURL(/\/planning\/assignments\?week=2026-11-22&date=2026-11-22&panel=suggestions/);
  await expect(page.getByTestId('suggestions-panel').or(page.getByTestId('suggestions-hidden')).first()).toBeVisible({ timeout: 30_000 });
  // The status filters of the old screen are on the board: הכול / לבדיקה / מוכנים / נדחו.
  if (await page.locator('[data-filter]').count()) {
    await expect(page.locator('[data-filter="warned"]')).toContainText('לבדיקה');
    await expect(page.locator('[data-filter="ready"]')).toContainText('מוכנים');
  }
  await page.screenshot({ path: `test-results/proposal-on-board-${test.info().project.name}.png` });
});
