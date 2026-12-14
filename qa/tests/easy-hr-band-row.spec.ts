import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// The coach asked to always see the 70% heart-rate band beside the max HR (2026-12-14): the athlete's
// profile, "Metrics" section. The band is round(0.70 × max HR) with the 5 bpm below it, the same rule
// the board uses for an easy run by heart rate.
test.use({ storageState: authFile('coach') });

test('the metrics card shows the 70% heart-rate band of the athlete', async ({ page }, testInfo) => {
  const noa = athlete('noa');
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}&tab=profile&section=metrics`);
  const row = page.getByTestId('easy-hr-band-row');
  await expect(row).toBeVisible();
  await expect(row).toContainText('טווח דופק 70%');

  // The row follows the max HR tile above it: a value gives the band, no value reads "not set".
  const tile = page.locator('[data-testid="profile-section-metrics"] [data-glass="stat-tile"]', { hasText: 'דופק מרבי' }).first();
  const maxHr = Number((await tile.innerText()).match(/\d{3}/)?.[0] ?? NaN);
  if (Number.isFinite(maxHr)) {
    const high = Math.round(maxHr * 0.7);
    await expect(row).toContainText(`${high - 5}–${high}`);
  } else {
    await expect(row).toContainText('לא הוגדר');
  }
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('metrics.png') });
});
