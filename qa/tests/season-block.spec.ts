import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-14: a training block with no race. An athlete with no race gets a season plan too: the coach picks
// "בלוק אימונים בלי מירוץ" where a race is picked, its length and the distance its sessions are for. The card then names
// the block and its last day, never a race. Every server answer is given here, so nothing is written.
test.use({ storageState: authFile('coach') });

const iso = (date: Date) => date.toISOString().slice(0, 10);
const START = new Date(Date.UTC(2026, 10, 15));
const weekStart = (n: number) => iso(new Date(START.getTime() + (n - 1) * 7 * 86_400_000));
const weeksOf = (count: number) => Array.from({ length: count }, (_, index) => ({
  number: index + 1, weekStart: weekStart(index + 1), phase: 'build', deload: (index + 1) % 4 === 0 && index + 1 < count, deloadByCoach: false, postRace: false,
  plannedKm: 40 + index * 2, longKm: 12 + index, sources: {}, keySessionDay: 1, secondSessionDay: 3, keySessionKm: 3, secondSessionKm: 3,
  keySessionTurn: 'intervals', secondSessionTurn: 'tempo_t', longRunTurn: 'easy', races: [],
}));
const blocksOf = (count: number) => [
  { phase: 'build', weeks: count, keySession: 'intervals', secondSession: 'tempo_t', longRun: 'easy' },
  { phase: 'specific', weeks: 0, keySession: 'intervals', secondSession: 'tempo_t', longRun: 'easy' },
  { phase: 'taper', weeks: 0, keySession: 'intervals', secondSession: 'tempo_t', longRun: 'easy' },
];
const racePlan = {
  clubId: 'c', athleteId: 'a', status: 'draft', raceGoalId: 'g', raceName: 'מירוץ 10 ק"מ', raceDate: '2027-02-27', raceDistanceKm: 10,
  startWeek: weekStart(1), deloadEvery: 4, peakWeeklyKm: 60, blocks: blocksOf(15), weeks: weeksOf(15), updatedAt: '', updatedByEmail: '',
};
const blockPlan = (count: number, status = 'draft') => ({
  ...racePlan, status, raceGoalId: '', raceName: '', noRace: true, raceDate: weekStart(count + 1), blocks: blocksOf(count), weeks: weeksOf(count),
});

test('the coach builds a training block with no race, and the card names the block and its last day', async ({ page }) => {
  const who = athlete('noa');
  const previews: Array<{ noRaceWeeks?: number | null; raceDistanceKm?: number | null; raceGoalId?: string }> = [];
  let saved: Record<string, unknown> = racePlan;
  await page.route(`**/api/coach/athletes/${who.athleteId}/season-plan`, (route) => route.fulfill({
    json: route.request().method() === 'GET'
      ? { races: [{ goalId: 'g', name: 'מירוץ 10 ק"מ', date: '2027-02-27', distanceKm: 10, priority: 'A', daysUntil: 105 }], startingPoint: {}, warnings: [], today: iso(new Date()), plan: saved }
      : { plan: saved, warnings: [] },
  }));
  await page.route('**/season-plan/preview', (route) => {
    const body = route.request().postDataJSON();
    previews.push(body);
    saved = body.noRaceWeeks ? blockPlan(body.noRaceWeeks) : racePlan;
    return route.fulfill({ json: { plan: saved, warnings: [] } });
  });

  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(who.athleteId)}&tab=board`);
  await page.locator('.g-season-open').click();
  const sheet = page.getByTestId('season-plan-sheet');
  await expect(sheet).toBeVisible();

  // Where a race is picked: the block is one of the choices.
  await sheet.getByRole('button', { name: /מירוץ יעד/ }).first().click();
  await sheet.getByRole('radio', { name: 'בלוק אימונים בלי מירוץ' }).click();
  const length = page.getByTestId('season-block-weeks');
  await expect(length).toContainText('12 שבועות');
  await expect.poll(() => previews.at(-1)?.noRaceWeeks).toBe(12);
  expect(previews.at(-1)).toMatchObject({ raceGoalId: '', raceDistanceKm: 10 });

  // Another length is one tap, and the server is asked for it.
  await length.getByRole('button').first().click();
  await sheet.getByRole('radio', { name: '16 שבועות' }).click();
  await expect.poll(() => previews.at(-1)?.noRaceWeeks).toBe(16);
  await expect(sheet.getByRole('button', { name: /אימונים לפי מרחק/ })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('season-block-sheet.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  // The card of an approved block: the block, its length and its last day. No race is named.
  saved = blockPlan(16, 'approved');
  await page.reload();
  const line = page.getByTestId('season-block-line');
  await expect(line).toContainText('בלוק אימונים בלי מירוץ · 16 שבועות · עד');
  await expect(page.getByTestId('season-plan-card')).not.toContainText('מירוץ 10');
  await page.getByTestId('season-plan-card').screenshot({ path: test.info().outputPath('season-block-card.png') });
});
