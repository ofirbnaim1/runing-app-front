import { expect, test } from '@playwright/test';
import { authFile, RUN_UNPLANNED } from './qa-env';

// 2026-11-07: Krispel ran a structured long run from the watch with no plan here, and "פרטי הפעילות" listed 30 flat
// rows ("הקפה 1…30") because Garmin cuts each step into 1 km laps. The card shows the steps; the laps are answered here.
test.use({ storageState: authFile('noa') });

const lap = (lapIndex: number, workoutStepIndex: number, intensity: string, distanceKm: number, timeSeconds: number) => ({
  lapIndex, distanceKm, time: '', timeSeconds, avgHr: 150, avgPace: '', workoutStepIndex, lapTrigger: 'Distance', intensity,
});

test('a structured run from the watch reads as its steps, not its km laps', async ({ page }) => {
  await page.route(new RegExp(`/api/workouts/${RUN_UNPLANNED}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    const shape: Array<[number, string, number, number]> = [
      [0, 'Warmup', 1, 300], [0, 'Warmup', 1, 300], [0, 'Warmup', 0.15, 39],
      [1, 'Active', 1, 230], [1, 'Active', 1, 230], [1, 'Active', 1, 230],
      [2, 'Active', 1, 218], [2, 'Active', 1, 218], [2, 'Active', 0.07, 24],
      [3, 'Cooldown', 1, 320], [3, 'Cooldown', 0.54, 184],
    ];
    await route.fulfill({ response, json: { ...json, laps: shape.map((row, index) => lap(index, ...row)) } });
  });
  await page.goto(`/workout/${RUN_UNPLANNED}`);
  await page.getByTestId('activity-detail-toggle').click();
  const table = page.getByTestId('recorded-laps-table');
  await expect(table.locator('tbody > tr')).toHaveCount(4);
  await expect(table).toContainText('חימום');
  await expect(table).toContainText('ריצה 1');
  await expect(table).toContainText('ריצה 2');
  await expect(table).toContainText('שחרור');
  await expect(table).toContainText('2.15');
  await expect(table).not.toContainText('הקפה');
  await expect(page.getByTestId('activity-detail-summary')).toContainText('4 מקטעים');
  // A clock only: with its unit the pace ran into the heart rate on a phone. The duration has its column, once.
  await expect(table).not.toContainText("דק'");
  await expect(table.locator('[data-testid="segments-phone-extra"]', { hasText: 'משך' })).toHaveCount(0);
  await table.screenshot({ path: `test-results/unplanned-steps-${test.info().project.name}.png` });
});
