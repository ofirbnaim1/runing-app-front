import fs from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { RUN_WITH_PLAN, athlete, authFile } from './qa-env';

// A card taller than the screen: a full-page picture clipped to it (an element picture of it came out black).
async function shoot(page: Page, card: Locator, path: string) {
  const size = page.viewportSize()!;
  const height = await card.evaluate((el) => el.getBoundingClientRect().height);
  await page.setViewportSize({ width: size.width, height: Math.max(size.height, Math.ceil(height) + 240) });
  // The shell redraws on a resize: wait for the card to be back before the picture.
  await page.waitForTimeout(600);
  await expect(card).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await card.screenshot({ path });
  await page.setViewportSize(size);
}

// Durability of long runs, coach only (owner 2026-12-16): a card on the run page of a run of 90+ moving minutes,
// and the trend in the athlete's performance tab. The QA club has no long run with a stream, so the two coach
// endpoints answer from fixtures (QA_DURABILITY_RUN / QA_DURABILITY_TREND, JSON of the real API), else from a
// small built-in answer; the run page is told the run lasted 2:20.
test.use({ storageState: authFile('coach') });

const fixture = (env: string) => (process.env[env] ? JSON.parse(fs.readFileSync(process.env[env]!, 'utf8')) : null);

const windows = Array.from({ length: 27 }, (_, i) => {
  const minute = 2.5 + i * 5;
  const pct = minute < 100 ? 100 : 100 - (minute - 100) * 0.4;
  return { minute, paceSecondsPerKm: 225, hr: Math.round(36 + (158 - 36) / (pct / 100)), expectedHr: 158, efficiencyPct: pct, excluded: minute <= 10 ? 'warmup' : minute > 125 ? 'cooldown' : null };
});
const builtInRun = {
  activityId: RUN_WITH_PLAN, date: '2026-12-11', workoutName: 'LSD·30K', planned: true, status: 'ok', movingMinutes: 135, distanceKm: 33,
  heldMinutes: 105, breakKm: 26.4, workEndMinutes: 125, decouplingPct: 3.5, endExcessBpm: 7, lowestEfficiencyPct: 94,
  half1: { paceSecondsPerKm: 228, hr: 148, expectedHr: 149 }, half2: { paceSecondsPerKm: 210, hr: 162, expectedHr: 158 },
  tail: { paceSecondsPerKm: 218, hr: 162, expectedHr: 154 }, windows,
};
const rules = { minMovingMinutes: 90, breakBelowPct: 95, recoverAbovePct: 97 };
const freshLine = { interceptBpm: 36.3, slopeBpmPerMps: 25.63, windowCount: 56, sdBpm: 5 };
const runAnswer = fixture('QA_DURABILITY_RUN') ?? { run: builtInRun, freshLine, rules };
const trendAnswer = fixture('QA_DURABILITY_TREND') ?? {
  runs: [{ ...builtInRun, activityId: 'a1', date: '2026-10-23', heldMinutes: 40, decouplingPct: 7.4 }, builtInRun],
  skipped: [{ ...builtInRun, activityId: 'a0', date: '2026-09-24', status: 'no_stream', windows: [] }],
  freshLine, rules, days: 120,
};

async function mockDurability(page: Page) {
  await page.route('**/api/coach/durability/runs/**', (route) => route.fulfill({ json: { ...runAnswer, run: { ...runAnswer.run, activityId: RUN_WITH_PLAN } } }));
  await page.route(/\/api\/coach\/durability(\?|$)/, (route) => route.fulfill({ json: trendAnswer }));
  // The seeded run is short: make it a long run so the page asks for its durability.
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, totalTimeSeconds: 8400 } });
  });
}

test('the coach sees the durability card on a long run, with an explanation for every number', async ({ page }, testInfo) => {
  await mockDurability(page);
  const noa = athlete('noa');
  await page.goto(`/workout/${RUN_WITH_PLAN}?athleteEmail=${encodeURIComponent(noa.email)}`);
  const card = page.getByTestId('durability-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('עמידות');
  await expect(page.getByTestId('durability-held')).toContainText('יציב עד');
  for (const n of [1, 2, 3, 4, 5]) await expect(page.getByTestId(`durability-explain-${n}`)).toBeVisible();
  await expect(page.getByTestId('durability-explain-3')).toContainText('בחצי הראשון');
  await card.scrollIntoViewIfNeeded();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await shoot(page, card, testInfo.outputPath('durability-run.png'));
});

test('the athlete performance tab shows the durability trend of the long runs', async ({ page }, testInfo) => {
  await mockDurability(page);
  const noa = athlete('noa');
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}&tab=performance`);
  const card = page.getByTestId('durability-trend');
  await expect(card).toBeVisible();
  await expect(card).toContainText('עמידות בארוכות');
  await expect(page.getByTestId('durability-skipped')).toContainText('אין לריצה הזו נתונים מפורטים מהשעון');
  for (const n of [1, 2]) await expect(page.getByTestId(`durability-explain-${n}`)).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await shoot(page, card, testInfo.outputPath('durability-trend.png'));
});
