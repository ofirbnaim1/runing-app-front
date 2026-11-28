import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-15: the way into "שבוע מוצע" is on the coach's Today on every day of the week. Before, it showed from
// Thursday to Saturday only: a coach who finished a season on a Sunday could not find where its weeks become
// workouts. The clock is set to a Sunday, the day the entry used to be missing.
test.use({ storageState: authFile('coach') });

test('the weekly approval is reachable from Today on a Sunday, for next week', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-15T09:00:00+02:00'));
  await page.goto('/planning');
  const entry = page.locator('[data-section="week-proposal"], [data-section="week-proposal-empty"]').first();
  await expect(entry).toBeVisible({ timeout: 30_000 });
  // 2026-11-28: both entries are real buttons, like "אימון חדש" / "שיבוץ" / "שיחות".
  await expect(entry).toHaveClass(/g-btn/);
  await expect(page.getByTestId('home-proposal-debrief-link')).toHaveClass(/g-btn/);
  await page.screenshot({ path: `test-results/proposal-every-day-${test.info().project.name}.png` });
  await entry.click();
  await expect(page).toHaveURL(/\/planning\/proposal/);
  await expect(page.getByTestId('week-proposal')).toBeVisible();
  // Next week, one week at a time.
  await expect(page.getByTestId('week-proposal')).toContainText('22–28.11');
});
