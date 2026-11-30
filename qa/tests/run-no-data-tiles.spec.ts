import { expect, test } from '@playwright/test';
import { athlete, authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-11-30 (owner): the coach run page had a card with cadence and climb under the insights. Both already show
// in the charts and the segments table, so the card is gone for everyone; the segments table follows the insights.
test.use({ storageState: authFile('coach') });

test('coach run page has no cadence/climb card', async ({ page }, info) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}?athleteEmail=${encodeURIComponent(athlete('noa').email)}`);
  await expect(page.getByTestId('review-segments')).toBeVisible();
  await expect(page.getByTestId('review-data-tiles')).toHaveCount(0);
  await page.getByTestId('review-segments').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`coach-run-${info.project.name}.png`) });
});
