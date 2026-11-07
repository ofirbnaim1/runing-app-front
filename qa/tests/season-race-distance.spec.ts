import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-07: a goal typed in the athlete's profile holds no distance, so the season plan stayed empty and nothing said why.
// The season call is answered here with such a race: the coach is told what is missing and sets the distance in the sheet.
test.use({ storageState: authFile('coach') });

const noa = athlete('noa');
const race = { goalId: 'profile_goal', name: 'מרוץ הלילה', date: '2027-02-21', distanceOpen: true, priority: 'A', daysUntil: 100 };
const week = (number: number, weekStart: string, plannedKm: number | null) => ({
  number, weekStart, phase: 'base', deload: false, deloadByCoach: false, postRace: false, sources: {}, races: [], plannedKm,
});
const draft = (km: number | null) => ({
  athleteId: noa.athleteId, status: 'draft', raceGoalId: race.goalId, raceName: race.name, raceDate: race.date, raceDistanceKm: km,
  startWeek: '2026-11-08', deloadEvery: 4, peakWeeklyKm: 80, blocks: [{ phase: 'base', weeks: 2, keySession: km ? 'tempo_t' : null }],
  weeks: [week(1, '2026-11-08', km ? 50 : null), week(2, '2026-11-15', km ? 54 : null)],
});

test('a race with no distance says so, and the coach sets it in the season sheet', async ({ page }) => {
  const sent: Array<number | null> = [];
  await page.route('**/season-plan', (route) => route.fulfill({
    json: { races: [race], draft: draft(null), warnings: [{ code: 'no_race_distance' }], progress: null, startingPoint: { enough: true }, today: '2026-11-07' },
  }));
  await page.route('**/season-plan/preview', (route) => {
    const km = route.request().postDataJSON().raceDistanceKm ?? null;
    sent.push(km);
    return route.fulfill({ json: { plan: draft(km), warnings: km ? [] : [{ code: 'no_race_distance' }] } });
  });

  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}`);
  await page.getByTestId('season-build').click();
  await expect(page.getByText('כדי לחשב את השבועות צריך להגדיר את מרחק המירוץ')).toBeVisible();

  await page.getByRole('button', { name: /מרחק המירוץ/ }).click();
  await page.getByRole('radio', { name: /42\.2/ }).click();

  await expect.poll(() => sent.at(-1)).toBe(42.2);
  await expect(page.getByText('כדי לחשב את השבועות צריך להגדיר את מרחק המירוץ')).toBeHidden();
  await page.screenshot({ path: `test-results/season-race-distance-${test.info().project.name}.png` });
});
