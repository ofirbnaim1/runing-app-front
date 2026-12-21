import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-21 (owner screenshot): Ofir had a tempo planned and ran 12 km easy instead. His avatar kept the dashed
// "planned" ring over "12 ק"מ", which read as "planned 12 km". The ring now tells what was run; dashed means only
// "not run yet" (the unplanned ring is solid). The server's day report is given here.
test.use({ storageState: authFile('coach') });

const workout = (id: string, extra: Record<string, unknown>) => ({
  assignedWorkoutId: id, name: 'TMPO', workoutType: 'tempo', isKeySession: true, executionStatus: 'planned',
  plannedDistanceKm: 27.7, plannedDurationSeconds: 7200, plannedAvgPaceSecondsPerKm: 260, plannedForDate: null,
  activityId: null, actualDistanceKm: null, actualDurationSeconds: null, actualAvgPaceSecondsPerKm: null,
  actualAvgHr: null, distanceDeviationPercent: null, durationDeviationPercent: null, compliance: null, easyTooFast: false,
  feedback: null, coachSeen: true, coachSeenAt: null, ...extra,
});

const athlete = (id: string, name: string, status: string, extra: Record<string, unknown>) => ({
  athleteId: id, displayName: name, email: `${id}@qa.test`, groupIds: [], status, flags: [], plannedKm: 0, actualKm: 0,
  plannedDurationSeconds: 0, actualDurationSeconds: 0, complianceScore: null, unplannedRuns: [], unseenCompletedCount: 0,
  workouts: [], ...extra,
});

const easyRun = { activityId: 'qa-ring-easy', name: 'Run', distanceKm: 12, durationSeconds: 3600, avgPaceSecondsPerKm: 300, avgHr: null, feedback: null, coachSeen: true, coachSeenAt: null };

test('the today ring tells what was run: unplanned over a run instead of the workout, done for a workout run early', async ({ page }, info) => {
  await page.route('**/api/coach/day-report**', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({
      response,
      json: {
        ...data,
        athletes: [
          athlete('qa-ring-instead', 'רץ אחרת', 'pending', { plannedKm: 27.7, unplannedRuns: [easyRun], workouts: [workout('w1', {})] }),
          athlete('qa-ring-early', 'רץ מוקדם', 'pending', {
            plannedKm: 20, actualKm: 14,
            workouts: [
              workout('w2', { executionStatus: 'completed', plannedDistanceKm: 14, plannedForDate: '2026-12-23', activityId: 'qa-ring-run', actualDistanceKm: 14 }),
              workout('w3', { name: 'EASY', workoutType: 'easy', isKeySession: false, plannedDistanceKm: 6 }),
            ],
          }),
          athlete('qa-ring-waiting', 'מחכה', 'pending', { plannedKm: 7.5, workouts: [workout('w4', { plannedDistanceKm: 7.5 })] }),
          athlete('qa-ring-free', 'בלי תכנית', 'rest', { unplannedRuns: [{ ...easyRun, activityId: 'qa-ring-free-run', distanceKm: 8 }] }),
        ],
      },
    });
  });
  await page.goto('/');
  const card = page.locator('[data-section="today"]');
  const cell = (name: string) => card.locator('li', { hasText: name });
  await expect(cell('רץ אחרת').locator('.g-cm-att-ring')).toHaveAttribute('data-state', 'unplanned');
  await expect(cell('רץ אחרת').locator('.g-cm-att-sub')).toContainText('12');
  await expect(cell('רץ אחרת').getByRole('link')).toHaveAttribute('title', /תוכנן .*~28.* ק"מ/);
  await expect(cell('רץ מוקדם').locator('.g-cm-att-ring')).toHaveAttribute('data-state', 'completed');
  await expect(cell('מחכה').locator('.g-cm-att-ring')).toHaveAttribute('data-state', 'planned');
  // The count follows the rings: the green one is in "done".
  await expect(card.locator('.g-cm-big')).toHaveText(/^1\//);
  await expect(cell('בלי תכנית').locator('.g-cm-att-ring')).toHaveAttribute('data-state', 'unplanned');
  // Dashed only for "not run yet".
  const style = (name: string) => cell(name).locator('.g-cm-att-ring').evaluate((el) => getComputedStyle(el).borderTopStyle);
  expect(await style('מחכה')).toBe('dashed');
  expect(await style('רץ אחרת')).toBe('solid');
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: info.outputPath(`today-ring-${info.project.name}.png`) });
});
