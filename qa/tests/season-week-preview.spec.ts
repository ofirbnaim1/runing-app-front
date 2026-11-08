import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-08: the season week edit shows the workouts the weekly proposal will suggest, drawn like the proposal
// screen; a B race that takes the long run's place keeps the week's volume and quality and drops only the long run.
// Every server answer is given here, so nothing is written.

test.use({ storageState: authFile('coach') });

const race = { goalId: 'b', name: 'Haifa Half', date: '2026-11-14', distanceKm: 21.1, priority: 'B', replacesKeySession: false, replacesLong: true };

const week = (number: number, weekStart: string, races: unknown[]) => ({
  number, weekStart, phase: 'build', deload: false, deloadByCoach: false, postRace: false, sources: {}, races,
  plannedKm: 70, longKm: races.length ? null : 24,
});

const plan = (athleteId: string) => ({
  clubId: 'c', athleteId, status: 'approved', raceGoalId: 'g', raceName: 'Seville', raceDate: '2027-02-21', raceDistanceKm: 42.2,
  startWeek: '2026-11-08', deloadEvery: 4,
  blocks: [{ phase: 'build', weeks: 2, keySession: 'tempo_t', secondSession: 'intervals_10k', longRun: 'easy' }],
  weeks: [week(1, '2026-11-08', [race]), week(2, '2026-11-15', [])],
  updatedAt: '', updatedByEmail: '',
});

test('a B race in place of the long run: the week keeps its quality, the preview drops only the long run', async ({ page }) => {
  const { athleteId } = athlete('noa');
  await page.route(`**/api/coach/athletes/${athleteId}/season-plan`, (route) => route.fulfill({ json: {
    races: [{ goalId: 'g', name: 'Seville', date: '2027-02-21', distanceKm: 42.2, priority: 'A', daysUntil: 100 }],
    startingPoint: {}, warnings: [], today: '2026-11-05', plan: plan(athleteId),
  } }));
  await page.route('**/season-plan/preview', (route) => route.fulfill({ json: { plan: plan(athleteId), warnings: [] } }));
  await page.route('**/api/coach/week-autofill/context**', (route) => route.fulfill({ json: {
    weekStart: '2026-11-08', today: '2026-11-05',
    athletes: [{
      athleteId, targetKm: 70, targetIsCarried: false, standingTargetKm: 90, previousWeekTargetKm: 70, previousWeekCompletedKm: 70,
      completedKm: 0, unplannedRuns: [], restDays: [], restDaysThisWeek: null, longRunDay: 6,
      easyTarget: { mode: 'none', easySlowPaceSeconds: null, vdot: null, hrLow: 0, hrHigh: 0, maxHr: null },
      blockedDates: [{ date: race.date, reason: 'race', title: race.name, distanceKm: race.distanceKm, racePriority: 'B' }],
      history: {
        recentWeeksKm: [70, 68, 66], lastLongKm: 24, recentQuality: [], painDates: [],
        nextRace: { date: race.date, title: race.name, distanceKm: race.distanceKm, priority: 'B', weeksOut: 0 },
      },
    }],
  } }));

  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athleteId)}&tab=board`);
  await page.locator('.g-season-open').click();
  await page.getByTestId('season-week-1').click();

  const preview = page.getByTestId('season-week-preview');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('האימונים שיוצעו');
  await expect(preview).toContainText('ללא ארוכה השבוע: המירוץ במקומה, לפי תכנית העונה');
  await expect(page.getByTestId('season-plan-sheet')).toContainText('המירוץ במקום');
  await expect(page.getByRole('alert')).toHaveCount(0);
});
