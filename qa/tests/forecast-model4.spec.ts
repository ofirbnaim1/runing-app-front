import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { athlete, authFile } from './qa-env';

// 2026-11-14 owner: "the breakdown of the measures is not clear", and "I ran a hard course with climbs: does it
// know?". Model 4 shows every row as a time, a race as a race, a hilly run with its flat time, and what did not
// count with the reason. The forecast is fixed here; the numbers themselves are guarded by the backend tests
// (RaceForecastModel4Tests) and the back-test on real results (RaceForecastBacktest). Only opens screens.
test.use({ storageState: authFile('coach') });

const noa = athlete('noa');
const KM = 21.0975;

// Blend 4380 + readiness 0 + gaps 0 + course 40 = model 4420; calibration +20 = forecast 4440.
const forecast = {
  modelVersion: 4, asOf: '2026-11-14', distanceKm: KM, vdot: 65,
  forecastSeconds: 4440, uncalibratedSeconds: 4420, flatSeconds: 4380, courseAscentM: 180,
  conservativeSeconds: 4551, ambitiousSeconds: 4329, spread: 0.025, confidence: 'high', rangeSource: 'model',
  signalSpreadVdot: 0.4, conservativeShiftVdot: 0, floorVdot: null,
  signals: [
    { key: 'pr', vdot: 65, coverage: 1, weight: 0.37, count: 3, timeSeconds: 4375 },
    { key: 'key', vdot: 64.9, coverage: 1, weight: 0.58, count: 2, timeSeconds: 4382 },
    { key: 'all', vdot: 63.5, coverage: 1, weight: 0.05, count: 4, timeSeconds: 4460 },
  ],
  readiness: { ratio: 1, weeklyKm: 100, needWeeklyKm: 55, longestKm: 30, needLongKm: 18, missedWeeks: 0, distanceShare: 0.7 },
  steadyRuns: 4,
  efforts: [
    { kind: 'race', eventId: 'r1', title: 'מירוץ אייל', date: '2026-11-14', km: 15.03, seconds: 3068, avgHr: 165, ascentM: 109, flatSeconds: 3059, equivalentSeconds: 4378, vdot: 64.7, ageMonths: 0, weight: 0.7, activityId: 'run-race' },
    { kind: 'pr', date: '2025-02-28', km: 21.0975, seconds: 4307, equivalentSeconds: 4307, vdot: 66.2, ageMonths: 20.5, weight: 0.09 },
    { kind: 'race_like', date: '2026-10-09', km: 9.89, seconds: 2001, avgHr: 172, equivalentSeconds: 4410, vdot: 64, ageMonths: 1.2, weight: 0.2, activityId: 'run-hard' },
  ],
  blocks: [],
  mainParts: [
    { date: '2026-11-04', name: 'THR · 6×1K@T', vdot: 65, weight: 0.5, activityId: 'run-key-1', parts: [{ kind: 'threshold', reps: 6, km: 6, offsetSeconds: 0, actualPaceSeconds: 214, flatPaceSeconds: 210, targetPaceSeconds: 210, vdot: 65 }] },
    { date: '2026-11-09', name: 'THR · 8×1K@T', vdot: 64.8, weight: 0.5, activityId: 'run-key-2', parts: [{ kind: 'threshold', reps: 8, km: 8, offsetSeconds: 0, actualPaceSeconds: 211, targetPaceSeconds: 210, vdot: 64.8 }] },
  ],
  steadyList: [
    { date: '2026-11-12', activityId: 's1', km: 12, seconds: 3300, avgHr: 150, vdot: 63.5, ascentM: 160, flatSeconds: 3256 },
    { date: '2026-11-10', activityId: 's2', km: 10, seconds: 2760, avgHr: 149, vdot: 63.6 },
    { date: '2026-11-07', activityId: 's3', km: 14, seconds: 3850, avgHr: 151, vdot: 63.2 },
    { date: '2026-11-05', activityId: 's4', km: 8, seconds: 2210, avgHr: 148, vdot: 63.7 },
  ],
  skipped: [
    { source: 'key', date: '2026-11-11', activityId: 'run-key-3', name: 'INTV · 10×400', reason: 'steps_differ' },
    { source: 'all', date: '2026-11-13', activityId: 's5', reason: 'hr_low' },
    { source: 'all', date: '2026-11-08', activityId: 's6', reason: 'hr_low' },
    { source: 'all', date: '2026-11-06', activityId: 's7', reason: 'no_hr' },
  ],
  hrModel: { maxHr: 187, profileMaxHr: 184, observedMaxHr: 187, restingHr: null, ratio: 1.06, races: 2, priorRatio: 1.03 },
  ladder: { blendSeconds: 4380, shiftSeconds: 0, floorSeconds: 0, floorApplied: false, readinessSeconds: 0, continuitySeconds: 0, courseSeconds: 40 },
  calibration: {
    percent: 0.45, seconds: 20,
    races: [{ eventId: 'r1', title: 'מירוץ אייל', date: '2026-11-14', forecastSeconds: 3060, actualSeconds: 3074, gapPercent: 0.45, weight: 1 }],
  },
};

/** SHOT_DATA: a real stored forecast (kept outside the repo) for the report pictures; the tests use the fixed one. */
const shotData = process.env.SHOT_DATA ? JSON.parse(readFileSync(process.env.SHOT_DATA, 'utf8')) : null;

async function openForecast(page: Page, body = forecast, athleteName = noa.name) {
  await page.route('**/api/coach/race-forecasts/athletes/**', (route) => route.fulfill({
    json: {
      athleteId: noa.athleteId, athleteName, distanceKm: KM, garminConnected: true, notEnoughData: false, forecast: body,
      upcomingRace: { eventId: 'race-1', title: 'חצי מרתון חיפה', date: '2026-11-20', approvedGoalSeconds: null },
    },
  }));
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  if (page.viewportSize()!.width >= 768) {
    await page.getByRole('button', { name: `פעולות עבור ${noa.name}` }).first().click();
    await page.getByRole('menuitem', { name: 'חיזוי', exact: true }).click();
  } else {
    await page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${noa.name}`) }).first().click();
    await page.getByTestId('athlete-peek').getByRole('button', { name: 'חיזוי', exact: true }).click();
  }
  const sheet = page.getByTestId('athlete-forecast');
  await expect(sheet.getByTestId('forecast-ladder')).toBeVisible({ timeout: 15_000 });
  return sheet;
}

async function openRung(sheet: ReturnType<Page['getByTestId']>, key: string) {
  const rung = sheet.getByTestId(`forecast-rung-${key}`);
  await rung.scrollIntoViewIfNeeded();
  if ((await rung.getAttribute('aria-expanded')) !== 'true' && (await rung.getAttribute('aria-selected')) !== 'true') await rung.click();
  // Phone: the evidence opens under the rung; computer: in the side panel.
  const phone = (await rung.getAttribute('role')) !== 'tab';
  const panel = phone ? sheet.locator('.g-rf-ev-inline') : sheet.getByTestId('forecast-evidence');
  if (phone) {
    const more = panel.getByRole('button', { name: /הצגת כל/ });
    if (await more.count()) await more.click();
  }
  return panel;
}

test('a race shows as a race, with its climb and its flat time', async ({ page }) => {
  const sheet = await openForecast(page);
  await expect(sheet.getByTestId('forecast-rung-pr')).toContainText('מירוצים ושיאים');
  const panel = await openRung(sheet, 'pr');
  const race = panel.locator('.g-rf-ev-row').filter({ hasText: 'מירוץ אייל' });
  await expect(race).toContainText('מירוץ · מירוץ אייל');
  await expect(race).toContainText("109 מ' עלייה");
  await expect(race).toContainText('במישור');
  await expect(race).toContainText('50:59');
  await expect(race).toContainText('1:12:58');
  await expect(panel.locator('.g-rf-ev-row').filter({ hasText: 'ריצה במאמץ מלא' })).toHaveCount(1);
  await expect(panel).not.toContainText('מאמץ תחרות');
});

test('no rung speaks in VDOT or in weight multipliers', async ({ page }) => {
  const sheet = await openForecast(page);
  const ladder = sheet.getByTestId('forecast-ladder');
  await expect(ladder.locator('.g-rf-rung-weight')).toHaveCount(0);
  for (const rung of await ladder.locator('.g-rf-rung').all()) await expect(rung).not.toContainText('VDOT');
  await expect(sheet.getByTestId('forecast-rung-blend')).toContainText('לפי המשקל של כל מקור');
  await expect(ladder).not.toContainText('8m');
});

test('what did not count is said, with the reason', async ({ page }) => {
  const sheet = await openForecast(page);
  const key = await openRung(sheet, 'key');
  await expect(key.getByTestId('forecast-evidence-note')).toContainText('לא נספר: 11.11 · INTV · 10×400 · מספר הצעדים בשעון שונה מהתכנית');
  await expect(key.locator('.g-rf-ev-row').filter({ hasText: '6×1K' })).toContainText('במישור');
  const all = await openRung(sheet, 'all');
  const notes = all.getByTestId('forecast-evidence-note');
  await expect(notes.filter({ hasText: 'לא נספרו' })).toContainText('2 · דופק מתחת ל-72% מהמרבי');
  await expect(notes.filter({ hasText: 'הדופק נקרא לפי 2 מירוצים' })).toContainText('גבוה ב-6.0%');
  await expect(notes.filter({ hasText: 'דופק מרבי 187' })).toContainText('גבוה מהפרופיל (184)');
  await expect(notes.filter({ hasText: 'אין דופק מנוחה בפרופיל' })).toHaveCount(1);
});

test('the race course has its own rung and the ladder adds up', async ({ page }) => {
  const sheet = await openForecast(page);
  const course = sheet.getByTestId('forecast-rung-course');
  await expect(course).toContainText('מסלול המירוץ');
  await expect(course).toContainText("180 מ' עלייה");
  await expect(course).toContainText('+0:40');
  const order = await sheet.getByTestId('forecast-ladder').locator('[data-testid^="forecast-rung-"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')!.replace('forecast-rung-', '')));
  expect(order).toEqual(['pr', 'key', 'all', 'blend', 'readiness', 'gaps', 'course', 'calibration', 'forecast']);
});

test('computer: the model 4 dialog still does not scroll', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'the wide dialog is the computer');
  await page.setViewportSize({ width: 1280, height: 720 });
  const sheet = await openForecast(page);
  const body = await sheet.locator('.g-sheet-body').evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
  expect(body.scroll).toBeLessThanOrEqual(body.client + 1);
  for (const rung of await sheet.getByTestId('forecast-ladder').locator('[data-testid^="forecast-rung-"]').all())
    await expect(rung).toBeInViewport();
});

test('phone: the sheet stays inside the screen with a rung open', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the accordion is the phone');
  const sheet = await openForecast(page);
  await openRung(sheet, 'pr');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
});

// Pictures for the owner's report: the real component with a real forecast of the new model.
test('report pictures', async ({ page }, info) => {
  test.skip(!shotData || !process.env.SHOT_OUT, 'only with SHOT_DATA and SHOT_OUT');
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1366, height: 768 });
  const sheet = await openForecast(page, shotData.forecast, shotData.athleteName);
  for (const key of ['pr', 'key', 'all']) {
    await openRung(sheet, key);
    await page.waitForTimeout(400);
    await sheet.screenshot({ path: `${process.env.SHOT_OUT}/new-${info.project.name}-${key}.png` });
  }
});
