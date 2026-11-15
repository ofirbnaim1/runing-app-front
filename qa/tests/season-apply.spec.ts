import { expect, test, type Route } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-14: "apply also to". The coach takes one athlete's season plan as the pattern for others: athletes with the
// same goal are ticked, each row shows that athlete's own numbers, a typed peak computes the row again, and saving
// makes a draft for each ticked athlete. Every server answer is given here, so nothing is written.
test.use({ storageState: authFile('coach') });

const iso = (date: Date) => date.toISOString().slice(0, 10);
const START = new Date(Date.UTC(2026, 10, 8));
const weekStart = (n: number) => iso(new Date(START.getTime() + (n - 1) * 7 * 86_400_000));
const KM = [52, 56, 60, 48, 62, 66, 70, 56, 72, 76, 80, 64, 80, 78, 62, 45];
const weeks = KM.map((km, index) => {
  const n = index + 1;
  return {
    number: n, weekStart: weekStart(n), phase: n <= 8 ? 'build' : n <= 14 ? 'specific' : 'taper', deload: n % 4 === 0 && n < 15, deloadByCoach: false, postRace: false,
    plannedKm: km, longKm: 20 + index, sources: {}, keySessionDay: 1, secondSessionDay: 3, keySessionKm: 7, secondSessionKm: 5,
    keySessionTurn: 'tempo_t', secondSessionTurn: 'intervals', longRunTurn: 'easy', races: [],
  };
});
const plan = {
  clubId: 'c', athleteId: 'a', status: 'approved', raceGoalId: 'g', raceName: 'מרתון טבריה', raceDate: '2027-02-27', raceDistanceKm: 42.2,
  startWeek: weekStart(1), deloadEvery: 4, peakWeeklyKm: 80, peakLongKm: 35, rulesVersion: '2026-11-14',
  blocks: [
    { phase: 'build', weeks: 8, keySession: 'tempo_t', secondSession: 'intervals', longRun: 'easy' },
    { phase: 'specific', weeks: 6, keySession: 'tempo_m', secondSession: 'intervals', longRun: 'marathon_part' },
    { phase: 'taper', weeks: 2, keySession: 'tempo_t', secondSession: 'intervals', longRun: 'easy' },
  ],
  weeks, approvedAt: '2026-11-08T08:00:00Z', updatedAt: '2026-11-08T08:00:00Z', updatedByEmail: '',
};
const context = {
  races: [{ goalId: 'g', name: 'מרתון טבריה', date: '2027-02-27', distanceKm: 42.2, priority: 'A', daysUntil: 105 }],
  startingPoint: {}, warnings: [], today: iso(new Date()), plan,
};

test('a change of structure is passed on to the plans made from a plan, only where the coach ticks', async ({ page }) => {
  const source = athlete('noa');
  const moved = athlete('maya');
  const same = athlete('itay');
  const requests: Array<{ save: boolean; athleteIds: string[] }> = [];
  await page.route(`**/api/coach/athletes/${source.athleteId}/season-plan`, (route) => route.fulfill({ json: { ...context, copyCount: 2 } }));
  await page.route(`**/api/coach/athletes/${source.athleteId}/season-plan/apply-change`, async (route: Route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    const rows = [
      { athleteId: moved.athleteId, status: 'approved', weeksChanged: 9, firstChangedWeek: '2026-11-29', saved: body.save },
      { athleteId: same.athleteId, status: 'draft', weeksChanged: 0, firstChangedWeek: null, saved: false },
    ];
    return route.fulfill({ json: { rows: body.save ? rows.filter((row) => body.athleteIds.includes(row.athleteId)) : rows } });
  });

  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(source.athleteId)}&tab=board`);
  await page.getByTestId('season-apply-change').click();
  const sheet = page.getByTestId('season-change-sheet');
  await expect(sheet).toBeVisible();

  // The plan the change moves is ticked and says how much; the one already the same cannot be ticked.
  await expect(page.getByTestId(`season-change-pick-${moved.athleteId}`)).toBeChecked();
  await expect(page.getByTestId(`season-change-row-${moved.athleteId}`)).toContainText('9 שבועות משתנים');
  await expect(page.getByTestId(`season-change-row-${moved.athleteId}`)).toContainText('מאושרת');
  await expect(page.getByTestId(`season-change-pick-${same.athleteId}`)).toBeDisabled();
  await expect(page.getByTestId(`season-change-row-${same.athleteId}`)).toContainText('כבר באותו מבנה');
  await expect(page.getByTestId('season-change-save')).toHaveText('עדכון תכנית אחת');
  await page.screenshot({ path: test.info().outputPath('season-change.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  await page.getByTestId('season-change-save').click();
  await expect(page.getByTestId('season-change-done')).toContainText('תכנית אחת עודכנה');
  await expect(page.getByTestId('season-change-done')).toContainText(moved.name);
  expect(requests.at(-1)).toEqual({ save: true, athleteIds: [moved.athleteId] });
  await page.getByTestId('season-change-finish').click();
  await expect(sheet).toBeHidden();
});

test('the coach applies one plan to athletes with the same goal, each with their own numbers', async ({ page }) => {
  const source = athlete('noa');
  const same = athlete('maya');
  const other = athlete('itay');
  const row = (athleteId: string, extra: Record<string, unknown> = {}) => ({
    athleteId, existing: 'none', suggested: false, sameDistance: true, warnings: [], saved: false,
    raceName: 'מרתון טבריה', raceDate: '2027-02-27', raceDistanceKm: 42.2, weeks: 16, startingWeeklyKm: 40, peakWeeklyKm: 64, topWeekKm: 64, topLongKm: 30, ...extra,
  });
  const requests: Array<{ save: boolean; targets: Array<{ athleteId: string; peakWeeklyKm?: number | null; replaceExisting?: boolean }> }> = [];
  await page.route(`**/api/coach/athletes/${source.athleteId}/season-plan`, (route) => route.fulfill({ json: context }));
  await page.route(`**/api/coach/athletes/${source.athleteId}/season-plan/apply`, async (route: Route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    if (body.targets.length === 0) {
      return route.fulfill({ json: { rows: [
        row(same.athleteId, { suggested: true }),
        row(other.athleteId, { existing: 'approved', raceName: 'מרתון ירושלים', raceDate: '2027-03-20', weeks: 19, peakWeeklyKm: 86, topWeekKm: 86, topLongKm: 35 }),
        { athleteId: 'no-race', existing: 'none', suggested: false, sameDistance: false, warnings: [], saved: false, blocked: 'no_target_race' },
      ] } });
    }
    return route.fulfill({ json: { rows: body.targets.map((target: { athleteId: string; peakWeeklyKm?: number | null }) => row(target.athleteId, {
      suggested: target.athleteId === same.athleteId, peakWeeklyKm: target.peakWeeklyKm ?? 64, topWeekKm: target.peakWeeklyKm ?? 64, saved: body.save,
    })) } });
  });

  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(source.athleteId)}&tab=board`);
  await page.getByTestId('season-apply').click();
  const sheet = page.getByTestId('season-apply-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('בנייה 8 · ספציפי 6 · טייפר 2');

  // The athlete with the same goal is ticked; the one with a plan is not, and says what ticking does; no race = no tick.
  const pick = (id: string) => page.getByTestId(`season-apply-pick-${id}`);
  await expect(pick(same.athleteId)).toBeChecked();
  await expect(pick(other.athleteId)).not.toBeChecked();
  await expect(pick('no-race')).toBeDisabled();
  await expect(page.getByTestId(`season-apply-row-${other.athleteId}`)).toContainText('כבר יש תכנית עונה מאושרת');
  await expect(page.getByTestId(`season-apply-row-${same.athleteId}`)).toContainText(same.name);
  await expect(page.getByTestId('season-apply-create')).toHaveText('יצירת טיוטה אחת');

  // A typed peak computes that athlete's row again: the top week follows it.
  const peak = page.getByTestId(`season-apply-peak-${same.athleteId}`);
  await peak.fill('70');
  await peak.blur();
  await expect(page.getByTestId(`season-apply-row-${same.athleteId}`)).toContainText('70');
  expect(requests.at(-1)).toMatchObject({ save: false, targets: [{ athleteId: same.athleteId, peakWeeklyKm: 70 }] });
  await page.screenshot({ path: test.info().outputPath('season-apply-pick.png'), fullPage: true });

  // No sideways scroll, on the phone and on the computer.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  await page.getByTestId('season-apply-create').click();
  await expect(page.getByTestId('season-apply-done')).toContainText('נוצרה טיוטה אחת');
  await expect(page.getByTestId(`season-apply-open-${same.athleteId}`)).toBeVisible();
  expect(requests.at(-1)).toMatchObject({ save: true, targets: [{ athleteId: same.athleteId, peakWeeklyKm: 70, replaceExisting: false }] });
  await page.screenshot({ path: test.info().outputPath('season-apply-done.png'), fullPage: true });
  await page.getByTestId('season-apply-finish').click();
  await expect(sheet).toBeHidden();
});

// 2026-11-15: two bugs found walking the flow for two athletes. "פתיחה" on the created draft changed the address
// only: the screen stayed on the first athlete with the sheet open. And a start typed right before a peak sent two
// requests whose answers could land in the wrong order, leaving the row on the older numbers.
test('the created draft opens the other athlete, and the newest numbers of a row win', async ({ page }) => {
  const source = athlete('noa');
  const target = athlete('maya');
  const row = (extra: Record<string, unknown> = {}) => ({
    athleteId: target.athleteId, existing: 'none', suggested: true, sameDistance: true, warnings: [], saved: false,
    raceName: 'מרתון טבריה', raceDate: '2027-02-27', raceDistanceKm: 42.2, weeks: 16, startingWeeklyKm: 40, peakWeeklyKm: 64, topWeekKm: 64, topLongKm: 30, ...extra,
  });
  await page.route(`**/api/coach/athletes/${source.athleteId}/season-plan`, (route) => route.fulfill({ json: context }));
  await page.route(`**/api/coach/athletes/${target.athleteId}/season-plan`, (route) => route.fulfill({
    json: { ...context, plan: { ...plan, status: 'draft', approvedAt: null, copiedFromAthleteId: source.athleteId, copiedAt: '2026-11-15T08:00:00Z' } },
  }));
  await page.route(`**/api/coach/athletes/${source.athleteId}/season-plan/apply`, async (route: Route) => {
    const body = route.request().postDataJSON();
    if (body.targets.length === 0) return route.fulfill({ json: { rows: [row()] } });
    const typed = body.targets[0] as { startingWeeklyKm?: number | null; peakWeeklyKm?: number | null };
    // The request with the start alone is answered late, after the one that also holds the peak.
    if (!body.save && typed.peakWeeklyKm == null) await new Promise((resolve) => setTimeout(resolve, 1500));
    return route.fulfill({ json: { rows: [row({ peakWeeklyKm: typed.peakWeeklyKm ?? 64, topWeekKm: typed.peakWeeklyKm ?? 55, saved: body.save })] } });
  });

  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(source.athleteId)}&tab=board`);
  await page.getByTestId('season-apply').click();
  const line = page.getByTestId(`season-apply-row-${target.athleteId}`);
  await expect(line).toBeVisible();

  const start = page.getByTestId(`season-apply-start-${target.athleteId}`);
  const peak = page.getByTestId(`season-apply-peak-${target.athleteId}`);
  await start.fill('36');
  await start.blur();
  await peak.fill('70');
  await peak.blur();
  await expect(line).toContainText('70');
  // The late answer (top week 55) has arrived by now and must not replace the newer one.
  await page.waitForTimeout(2000);
  await expect(line).toContainText('70');
  await expect(line).not.toContainText('55');

  await page.getByTestId('season-apply-create').click();
  await page.getByTestId(`season-apply-open-${target.athleteId}`).click();
  await expect(page.getByTestId('season-apply-sheet')).toBeHidden();
  await expect(page.getByTestId('athlete-header')).toContainText(target.name);
  await expect(page.getByTestId('season-origin')).toBeVisible();
});
