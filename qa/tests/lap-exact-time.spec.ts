import { expect, test } from '@playwright/test';
import { authFile, RUN_UNPLANNED } from './qa-env';

// 2026-11-11: Hananel's 200 m reps read 3:20 and 3:25 in the app while Garmin Connect showed 3:18 and 3:24: the lap
// time was cut to whole seconds before the pace was worked out. A lap carries its exact FIT time now; a short lap
// shows whole seconds (0:40, owner 2026-11-23) and its pace comes from the exact time.
test.use({ storageState: authFile('noa') });

const lap = (lapIndex: number, distanceKm: number, exactTimeSeconds: number) => ({
  lapIndex, distanceKm, time: '', timeSeconds: Math.round(exactTimeSeconds), exactTimeSeconds, avgHr: 160, avgPace: '',
  workoutStepIndex: null, lapTrigger: 'Distance', intensity: 'Active',
});

test('a 200 m lap shows the exact time and the pace Garmin Connect shows', async ({ page }) => {
  await page.route(new RegExp(`/api/workouts/${RUN_UNPLANNED}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    const laps = [lap(0, 0.2, 39.685), lap(1, 0.2, 67.848), lap(2, 0.2, 40.881), lap(3, 0.2, 74.11), lap(4, 1, 338.064)];
    await route.fulfill({ response, json: { ...json, laps } });
  });
  await page.goto(`/workout/${RUN_UNPLANNED}`);
  await page.getByTestId('activity-detail-toggle').click();
  const table = page.getByTestId('recorded-laps-table');
  await expect(table.locator('tbody > tr')).toHaveCount(5);
  const rows = table.locator('tbody > tr');
  // 2026-11-23: the time shows whole seconds (no "0:39.7"); the pace still comes from the exact time.
  await expect(rows.nth(0)).toContainText('0:40');
  await expect(rows.nth(0)).not.toContainText('0:39.7');
  await expect(rows.nth(0)).toContainText('3:18');
  await expect(rows.nth(0)).not.toContainText('3:20');
  await expect(rows.nth(2)).toContainText('0:41');
  await expect(rows.nth(2)).toContainText('3:24');
  await expect(rows.nth(4)).toContainText('5:38');
  await expect(rows.nth(4)).not.toContainText('5:38.1');
  await table.screenshot({ path: `test-results/lap-exact-time-${test.info().project.name}.png` });
});
