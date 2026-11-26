import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-26: an athlete ran today the workout planned for yesterday. The coach "היום" did not show it at all; now the
// server returns it with plannedForDate and the day rows say "תוכנן ל־25.11". The server's day report is given here.
test.use({ storageState: authFile('coach') });

test('a workout run today but planned for another day shows on the coach day with its planned date', async ({ page }) => {
  await page.route('**/api/coach/day-report**', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({
      response,
      json: {
        ...data,
        athletes: [{
          athleteId: 'qa-late', displayName: 'בדיקה מאוחרת', email: 'qa-late@qa.test', groupIds: [], status: 'completed',
          flags: [], plannedKm: 8, actualKm: 8, plannedDurationSeconds: 2400, actualDurationSeconds: 2400, complianceScore: null,
          unplannedRuns: [], unseenCompletedCount: 0,
          workouts: [{
            assignedWorkoutId: 'qa-late-w', name: 'EASY', workoutType: 'easy', isKeySession: false, executionStatus: 'completed',
            plannedDistanceKm: 8, plannedDurationSeconds: 2400, plannedAvgPaceSecondsPerKm: 300, plannedForDate: '2026-11-25',
            activityId: 'qa-late-run', actualDistanceKm: 8, actualDurationSeconds: 2400, actualAvgPaceSecondsPerKm: 300,
            actualAvgHr: null, distanceDeviationPercent: 0, durationDeviationPercent: 0, compliance: null, easyTooFast: false,
            feedback: null, coachSeen: true, coachSeenAt: null,
          }],
        }],
      },
    });
  });
  await page.goto('/planning?tab=day');
  await expect(page.getByText('בדיקה מאוחרת').first()).toBeVisible();
  await expect(page.locator('[data-planned-for]').first()).toHaveText('· תוכנן ל־25.11');
});
