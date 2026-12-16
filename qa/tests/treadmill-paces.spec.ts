import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-12-09 (owner): on a treadmill the watch measures the distance short. The athlete types the treadmill's paces
// ("כיול קצב במסילה"); once saved the table shows the treadmill km with the watch km struck through, the tag
// "מהמסילה" and a treadmill / watch switch. The seeded run is made a treadmill run on the wire.
test.use({ storageState: authFile('noa') });

test('a treadmill run offers the paces sheet, and the saved paces show over the watch values', async ({ page }) => {
  let saved = false;
  let sent: unknown = null;
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}/manual-splits`), async (route) => {
    sent = route.request().postDataJSON();
    saved = true;
    await route.fulfill({ status: 204 });
  });
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.isTreadmill = true;
    const watchView = route.request().url().includes('splits=watch');
    body.manualSplits = saved ? {
      savedAt: '2026-12-09T10:00:00Z',
      applied: !watchView,
      watchTotalDistanceKm: body.totalDistanceKm,
      laps: (body.laps ?? []).map((lap: { lapIndex: number; distanceKm: number }) => ({ lapIndex: lap.lapIndex, distanceKm: lap.distanceKm, watchDistanceKm: Math.round(lap.distanceKm / 1.08 * 1000) / 1000 })),
    } : null;
    // Phase 2: the server re-judges the run on the typed paces; the page reloads it and shows that score.
    if (saved && !watchView && body.compliance) { body.compliance.scorePercent = 97; body.compliance.score = 0.97; }
    await route.fulfill({ response, json: body });
  });

  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const open = page.getByTestId('treadmill-open');
  await expect(open).toBeVisible();
  await page.getByTestId('review-segments').screenshot({ path: `test-results/treadmill-button-${test.info().project.name}.png` });

  await open.click();
  const sheet = page.getByTestId('treadmill-sheet');
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `test-results/treadmill-sheet-${test.info().project.name}.png` });

  // One value for the whole main block, then save.
  const firstInput = sheet.locator('.g-tm-input').first();
  await firstInput.fill('13.5');
  // The total these paces make, as the server will store it (2026-12-16: a wrong total went unnoticed).
  const sum = sheet.getByTestId('treadmill-segments-total');
  await expect(sum).toContainText(/לפי הקצבים שלך: .*\d+\.\d\d.* ק"מ/);
  await page.screenshot({ path: `test-results/treadmill-sheet-filled-${test.info().project.name}.png` });
  await sum.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/treadmill-sheet-sum-${test.info().project.name}.png` });
  await page.getByTestId('treadmill-save').click();
  await expect(sheet).toBeHidden();
  expect(sent).not.toBeNull();

  await expect(page.getByTestId('treadmill-controls')).toContainText('מהמסילה');
  await expect(page.locator('[data-testid^="review-watch-km-"]').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('review-segments').screenshot({ path: `test-results/treadmill-saved-${test.info().project.name}.png` });
  await expect(page.getByTestId('review-summary')).toContainText('97');
  await page.getByTestId('review-summary').screenshot({ path: `test-results/treadmill-summary-${test.info().project.name}.png` });
  // The chart follows the typed paces too (pace line and distance axis, 2026-12-09).
  const streams = page.getByTestId('workout-streams');
  if (await streams.count()) await streams.first().screenshot({ path: `test-results/treadmill-chart-${test.info().project.name}.png` });
});
