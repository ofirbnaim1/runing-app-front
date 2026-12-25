import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-08 owner request: the coach's athlete forecast must not scroll on a computer, and the breakdown becomes a
// ladder "from the sources to the forecast" with the evidence behind each rung. The same day the impacts table was
// found to split the calibrated time (it must split the model time). The forecast is fixed here (a long list of
// steady runs, an upcoming race, a calibration) so the layout is tested at its fullest. Only opens screens.
test.use({ storageState: authFile('coach') });

const noa = athlete('noa');
const KM = 10;

const steady = Array.from({ length: 30 }, (_, i) => ({
  date: `2026-10-${String(30 - (i % 28)).padStart(2, '0')}`, activityId: `s${i}`, km: 10 + (i % 5), seconds: 3000 + i * 20, avgHr: 150 + (i % 6), vdot: 48 + (i % 4) * 0.5,
}));

// Blend 2440 + readiness 39 + gaps 11 = model 2490; calibration +30 = forecast 2520.
const forecast = {
  modelVersion: 3, asOf: '2026-11-08', distanceKm: KM, vdot: 49.2,
  forecastSeconds: 2520, uncalibratedSeconds: 2490, conservativeSeconds: 2570, ambitiousSeconds: 2470,
  spread: 0.02, confidence: 'high', signalSpreadVdot: 1.4, conservativeShiftVdot: 0, floorVdot: null,
  signals: [
    { key: 'pr', vdot: 50.5, coverage: 0.6, weight: 0.25, count: 2, timeSeconds: 2440 },
    { key: 'key', vdot: 50, coverage: 1, weight: 0.55, count: 3, timeSeconds: 2481 },
    { key: 'all', vdot: 48.5, coverage: 1, weight: 0.2, count: 30, timeSeconds: 2550 },
  ],
  readiness: { ratio: 0.8, weeklyKm: 42, needWeeklyKm: 50, longestKm: 16, needLongKm: 16, missedWeeks: 1 },
  steadyRuns: 30,
  efforts: [
    { kind: 'pr', date: '2026-09-20', km: 10, seconds: 2440, vdot: 50.5, ageMonths: 1.6, weight: 0.7 },
    { kind: 'race_like', date: '2026-10-12', km: 5, seconds: 1190, vdot: 50.2, ageMonths: 0.9, weight: 0.3 },
  ],
  blocks: [],
  mainParts: [
    { date: '2026-10-21', name: 'INT · 5×1K@I', vdot: 50, parts: [{ kind: 'interval', reps: 5, km: 5, offsetSeconds: 0, actualPaceSeconds: 228, targetPaceSeconds: 230, vdot: 50 }] },
    { date: '2026-10-28', name: 'THR · 3×2K@T', vdot: 49.8, parts: [{ kind: 'threshold', reps: 3, km: 6, offsetSeconds: 0, actualPaceSeconds: 245, targetPaceSeconds: 246, vdot: 49.8 }] },
    { date: '2026-11-04', name: 'INT · 6×800@I', vdot: 50.2, parts: [{ kind: 'interval', reps: 6, km: 4.8, offsetSeconds: 0, actualPaceSeconds: 226, targetPaceSeconds: 230, vdot: 50.2 }] },
  ],
  steadyList: steady,
  ladder: { blendSeconds: 2440, shiftSeconds: 0, floorSeconds: 0, floorApplied: false, readinessSeconds: 39, continuitySeconds: 11 },
  calibration: {
    percent: 1.2, seconds: 30,
    races: [{ eventId: 'e1', title: 'מירוץ תל אביב', date: '2026-02-27', forecastSeconds: 2460, actualSeconds: 2490, gapPercent: 1.2, weight: 0.6 }],
  },
};

async function openForecast(page: Page) {
  await page.route('**/api/coach/race-forecasts/athletes/**', (route) => route.fulfill({
    json: {
      athleteId: noa.athleteId, athleteName: noa.name, distanceKm: KM, garminConnected: true, notEnoughData: false, forecast,
      upcomingRace: { eventId: 'race-1', title: 'מירוץ הלילה', date: '2026-12-10', approvedGoalSeconds: null },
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

/** The seconds of a rung's value ("+0:39", "40:40", "−0:12"); null without one. */
function seconds(text: string): number | null {
  const match = text.replace(/\s/g, '').match(/([+−-]?)(\d+):(\d{2})(?::(\d{2}))?/);
  if (!match) return null;
  const [, sign, a, b, c] = match;
  const total = c != null ? Number(a) * 3600 + Number(b) * 60 + Number(c) : Number(a) * 60 + Number(b);
  return sign === '−' || sign === '-' ? -total : total;
}

test('the ladder adds up from the weighted average to the forecast', async ({ page }) => {
  const sheet = await openForecast(page);
  const value = async (key: string) => seconds(await sheet.getByTestId(`forecast-rung-${key}`).locator('.g-rf-rung-value').first().innerText());
  const blend = await value('blend');
  const steps = await Promise.all(['readiness', 'gaps', 'calibration'].map(value));
  expect(blend).toBe(2440);
  expect(blend! + steps.reduce((sum, step) => sum! + step!, 0)!).toBe(await value('forecast'));
  await expect(sheet.getByTestId('forecast-rung-shift')).toHaveCount(0);
  await expect(sheet.getByTestId('forecast-rung-floor')).toHaveCount(0);
});

for (const size of [{ width: 1366, height: 768 }, { width: 1280, height: 720 }]) {
  test(`computer ${size.width}×${size.height}: the forecast dialog does not scroll, long evidence scrolls in its own panel`, async ({ page }, info) => {
    test.skip(info.project.name === 'phone', 'the wide dialog is the computer');
    await page.setViewportSize(size);
    const sheet = await openForecast(page);
    await sheet.getByTestId('forecast-rung-all').click();
    await expect(sheet.getByTestId('forecast-evidence-rows').locator('.g-rf-ev-row')).toHaveCount(30);
    const body = await sheet.locator('.g-sheet-body').evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
    expect(body.scroll).toBeLessThanOrEqual(body.client + 1);
    const box = (await sheet.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height + 1);
    // Every rung of the ladder is on screen without scrolling.
    for (const rung of await sheet.getByTestId('forecast-ladder').locator('[data-testid^="forecast-rung-"]').all())
      await expect(rung).toBeInViewport();
  });
}

// A row of the evidence opens its run; Back returns to the same forecast with the same rung open (back one step).
test('a run in the breakdown opens, and Back returns to the same forecast and rung', async ({ page }, info) => {
  await page.route(/\/api\/workouts\/s0(\?|$)/, (route) => route.fulfill({ status: 404, json: { message: 'not in this test' } }));
  const sheet = await openForecast(page);
  const all = sheet.getByTestId('forecast-rung-all');
  await all.scrollIntoViewIfNeeded();
  await all.click();
  const run = sheet.getByTestId('forecast-evidence-run').first();
  await run.scrollIntoViewIfNeeded();
  await run.click();
  await expect(page).toHaveURL(/\/workout\/s0$/);
  await page.getByRole('button', { name: 'חזרה אל ספורטאים' }).first().click();
  await expect(page).toHaveURL(/\/planning\/athletes\?.*forecast=/);
  const back = page.getByTestId('athlete-forecast');
  await expect(back.getByTestId('forecast-ladder')).toBeVisible({ timeout: 15_000 });
  const rung = back.getByTestId('forecast-rung-all');
  await expect(rung).toHaveAttribute(info.project.name === 'phone' ? 'aria-expanded' : 'aria-selected', 'true');
  // Closing the forecast takes its state out of the link.
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/forecast=/);
});

// The race "פירוט" from the coach Today: on a computer the same no-scroll wide dialog, with the earlier races and the
// pace table beside the summary instead of under it.
test('computer: the race detail dialog does not scroll and its panels switch', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'the wide dialog is the computer');
  await page.setViewportSize({ width: 1280, height: 720 });
  const item = {
    eventId: 'race-1', athleteId: noa.athleteId, athleteName: noa.name, title: 'מירוץ הלילה', date: '2026-12-10', daysUntil: 32,
    distanceKm: KM, status: 'planned', goalStatus: 'pending', forecast, notEnoughData: false, forecastFrozen: false,
    athleteGoalSeconds: 2500, approvedGoalSeconds: 2520,
  };
  await page.route(/\/api\/coach\/race-forecasts\/suggestions(\?|$)/, (route) => route.fulfill({ json: { items: [item] } }));
  await page.route(/\/api\/coach\/race-forecasts\/race-1(\?|$)/, (route) => route.fulfill({ json: { race: item, pastRaces: [] } }));
  await page.goto('/planning');
  await page.waitForLoadState('networkidle');
  await page.locator('[data-section="race-goals"]').getByRole('button', { name: 'פירוט', exact: true }).first().click();
  const sheet = page.getByTestId('race-forecast-detail');
  await expect(sheet.getByTestId('forecast-ladder')).toBeVisible({ timeout: 15_000 });
  const body = await sheet.locator('.g-sheet-body').evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
  expect(body.scroll).toBeLessThanOrEqual(body.client + 1);
  const box = (await sheet.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(721);
  // 2026-12-25: when the ladder is taller than its column, it squeezed the panel tabs and cut their top off. The tabs
  // keep their full height and the ladder scrolls inside.
  const tabs = sheet.getByRole('radiogroup', { name: 'פירוק החישוב' });
  for (const height of [720, 640, 560]) {
    await page.setViewportSize({ width: 1280, height });
    await expect.poll(() => tabs.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
    const tabsBox = (await tabs.boundingBox())!;
    const firstTab = (await sheet.getByRole('radio', { name: 'פירוק החישוב' }).boundingBox())!;
    expect(firstTab.y).toBeGreaterThanOrEqual(tabsBox.y - 1);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await sheet.getByRole('radio', { name: 'טבלת קצבים' }).click();
  await expect(sheet.getByTestId('race-forecast-panel-splits')).toBeVisible();
  await sheet.getByRole('radio', { name: 'מירוצים קודמים' }).click();
  await expect(sheet.getByTestId('race-forecast-panel-past')).toBeVisible();
});

test('phone: one rung opens at a time and the sheet stays inside the screen', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the accordion is the phone');
  const sheet = await openForecast(page);
  const all = sheet.getByTestId('forecast-rung-all');
  await all.scrollIntoViewIfNeeded();
  await all.click();
  await expect(all).toHaveAttribute('aria-expanded', 'true');
  await expect(sheet.getByTestId('forecast-evidence-rows')).toHaveCount(1);
  const width = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
});
