import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-12-04: on the coach's athlete page an unplanned run was only a dead chip under the week ("Extra runs") and its
// day read "rest day"; the coach could not open it. It is now a row on its day that opens the run.
test.use({ storageState: authFile('coach') });

test('the coach opens an athlete\'s unplanned run from the week card', async ({ page }, info) => {
  const noa = athlete('noa');
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}&tab=board`);
  await expect(page.getByTestId('athlete-week-days')).toBeVisible();

  const rows = page.locator('[data-testid="athlete-week-unplanned"]:visible');
  // The seed's unplanned runs sit in the week it was seeded: step back until that week shows.
  for (let back = 0; back < 4 && (await rows.count()) === 0; back += 1) {
    await page.getByRole('button', { name: 'השבוע הקודם' }).click();
    await page.waitForTimeout(800);
  }
  await expect(rows.first()).toBeVisible();
  await expect(page.getByText('ריצות נוספות')).toHaveCount(0);
  await page.getByTestId('athlete-week-days').screenshot({ path: info.outputPath(`week-${info.project.name}.png`) });

  const target = page.locator(`[data-testid="athlete-week-unplanned"]:visible button`).first();
  await target.click();
  await expect(page).toHaveURL(/\/workout\/99000000\d/);
  await expect(page.getByText('לא מתוכנן').first()).toBeVisible();
  await expect(page.getByText('תכנון מול ביצוע').first()).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: info.outputPath(`run-${info.project.name}.png`) });
});
