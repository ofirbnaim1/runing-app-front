import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-07: two ways the season plan showed the wrong thing while the server was slow or away.
// A lost preview said "these blocks do not fit" and locked the next step; a preview still on its way landed over what
// was just saved. Every server answer is given here, so nothing is written.

test.use({ storageState: authFile('coach') });

const week = (number: number, weekStart: string, plannedKm: number) => ({
  number, weekStart, phase: 'build', deload: false, deloadByCoach: false, postRace: false, sources: {}, races: [], plannedKm, longKm: 20,
});

const plan = (raceName: string, plannedKm: number) => ({
  clubId: 'c', athleteId: 'a', status: 'draft', raceGoalId: 'g', raceName, raceDate: '2027-02-21', raceDistanceKm: 42.2,
  startWeek: '2026-11-01', deloadEvery: 4,
  blocks: [{ phase: 'build', weeks: 2, keySession: 'tempo_t', secondSession: 'intervals', longRun: 'easy' }],
  weeks: [week(1, '2026-11-01', plannedKm), week(2, '2026-11-08', plannedKm)],
  updatedAt: '', updatedByEmail: '',
});

const context = (raceName: string) => ({
  races: [{ goalId: 'g', name: raceName, date: '2027-02-21', distanceKm: 42.2, priority: 'A', daysUntil: 100 }],
  startingPoint: {}, warnings: [], today: '2026-11-07', plan: plan(raceName, 50),
});

const view = (key: string) => `/planning/athlete-view?athleteId=${encodeURIComponent(athlete(key).athleteId)}&tab=board`;

async function openSheet(page: Page) {
  await page.goto(view('noa'));
  await page.locator('.g-season-open').click();
}

async function openSecondStep(page: Page) {
  await openSheet(page);
  await page.getByTestId('season-next').click();
}

test('a lost preview locks nothing and can be tried again', async ({ page }) => {
  const noa = athlete('noa');
  let serverAway = true;
  await page.route(`**/api/coach/athletes/${noa.athleteId}/season-plan`, (route) => route.fulfill({ json: context('Seville') }));
  await page.route('**/season-plan/preview', (route) => (serverAway
    ? route.abort()
    : route.fulfill({ json: { plan: plan('Seville', 50), warnings: [] } })));

  await openSecondStep(page);
  const lost = page.getByTestId('season-preview-lost');
  await expect(lost).toBeVisible();
  await expect(page.getByTestId('season-next')).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);

  serverAway = false;
  await lost.getByRole('button').click();
  await expect(lost).toHaveCount(0);
});

test('blocks the server refuses still say so and hold the next step', async ({ page }) => {
  const noa = athlete('noa');
  await page.route(`**/api/coach/athletes/${noa.athleteId}/season-plan`, (route) => route.fulfill({ json: context('Seville') }));
  await page.route('**/season-plan/preview', (route) => route.fulfill({ status: 400, json: { message: 'no' } }));

  await openSheet(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByTestId('season-next')).toBeDisabled();
  await expect(page.getByTestId('season-preview-lost')).toHaveCount(0);
});

test('a preview still on its way never lands over what was saved', async ({ page }) => {
  const noa = athlete('noa');
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let previews = 0;
  await page.route(`**/api/coach/athletes/${noa.athleteId}/season-plan`, (route) => (route.request().method() === 'PUT'
    ? route.fulfill({ json: { plan: plan('Seville', 77), warnings: [] } })
    : route.fulfill({ json: context('Seville') })));
  await page.route('**/season-plan/preview', async (route) => {
    previews += 1;
    await held;
    await route.fulfill({ json: { plan: plan('Seville', 33), warnings: [] } }).catch(() => undefined);
  });

  await openSecondStep(page);
  // The newest preview, the one for this step, has to be out before saving: it leaves 300 ms after the step opens.
  await expect.poll(() => previews).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  await page.getByTestId('season-next').click();
  const sheet = page.getByTestId('season-plan-sheet');
  await expect(sheet).toContainText('77');
  release();
  await page.waitForTimeout(500);
  await expect(sheet).toContainText('77');
  await expect(sheet).not.toContainText('33');
});
