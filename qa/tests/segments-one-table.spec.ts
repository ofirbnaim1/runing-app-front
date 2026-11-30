import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-11-30 (owner, from his run page): the segments card had two tables, the reps and a separate list of the warm-up,
// Strides and cool-down below them. It is one table in workout order now, like Garmin's laps: warm-up, Strides, each
// rep with its recovery right under it, cool-down. Only the reps carry a number; the Strides show their pace however
// fast and open to each stride; a part with no pace target names its feel ("קל") where the target bar stands.
test.use({ storageState: authFile('noa') });

test('one table in workout order: warm-up, Strides with a pace that opens per stride, numbered reps, cool-down', async ({ page }) => {
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const groups = body.plannedVsActual?.groups ?? [];
    const first = groups[0];
    const summary = (km: number, seconds: number, hr: number) =>
      ({ lapCount: 1, distanceKm: km, measuredDistanceKm: km, timeSeconds: seconds, time: '', avgPace: '', avgHr: hr });
    const part = (stepIndex: number, intensity: string, km: number, seconds: number, hr: number, plannedKm: number | null, plannedSeconds: number | null) => ({
      ...first, stepIndex, intensity, plannedNotes: intensity === 'Active' ? 'strides' : 'easy', plannedDistanceKm: plannedKm, plannedTimeSeconds: plannedSeconds,
      hasActualData: true, hasReliableMapping: true, actualPace: Math.round(seconds / km), actualPaceDisplay: '', actualLaps: [],
      actualSummary: summary(km, seconds, hr), repeat: undefined,
    });
    // 20 minutes easy, then 2 × 100 m Strides (one row; the jog between them is covered by segment-ladder.test.ts), before
    // the seeded reps; 10 minutes easy after them.
    groups.unshift(
      { ...part(-6, 'Warmup', 3.6, 1200, 132, null, 1200), plannedPace: null, plannedPaceMin: null, plannedPaceMax: null },
      part(-5, 'Active', 0.1, 20, 150, 0.1, null),
      part(-4, 'Active', 0.1, 21, 155, 0.1, null),
    );
    groups.push(part(98, 'Cooldown', 1.8, 600, 128, null, 600));
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const table = page.getByTestId('review-segments-table');
  await expect(table).toBeVisible();

  // One table: no second list under it.
  await expect(page.getByTestId('review-segments-ends')).toHaveCount(0);
  const order = await table.locator('.g-ladder-row[data-testid]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? ''));
  const at = (id: string) => order.indexOf(id);
  const strides = order.find((id) => /^review-strides-/.test(id)) ?? '';
  const firstRep = order.find((id) => /^review-segment-\d+$/.test(id) && id !== 'review-segment--6' && id !== 'review-segment-98') ?? '';
  expect(at('review-segment--6')).toBeGreaterThanOrEqual(0);
  expect(at('review-segment--6')).toBeLessThan(at(strides));
  expect(at(strides)).toBeLessThan(at(firstRep));
  expect(at(firstRep)).toBeLessThan(at('review-segment-98'));

  // Only the reps are numbered.
  const warmup = table.getByTestId('review-segment--6');
  await expect(warmup.locator('.g-ladder-num')).toHaveText('');
  await expect(table.getByTestId(firstRep).locator('.g-ladder-num')).toHaveText('1');

  // The Strides show their total and their pace (200 m in 41 s = 3:25), then open to each stride.
  const stridesRow = table.getByTestId(strides);
  await expect(stridesRow.locator('.g-ladder-pace')).toHaveText('3:25');
  await stridesRow.click();
  await expect(table.locator('[data-testid*="-split-"]')).toHaveCount(2);

  // Every column sits under its header (the feel word of a step with no target: segment-ladder.test.ts).
  const head = page.getByTestId('review-segments-head');
  for (const cell of ['.g-ladder-time', '.g-ladder-dist', '.g-ladder-pace', '.g-ladder-hr']) {
    const top = await head.locator(cell).boundingBox();
    const under = await warmup.locator(cell).boundingBox();
    expect(Math.abs((top!.x + top!.width / 2) - (under!.x + under!.width / 2))).toBeLessThan(2);
  }
  // Nothing spills sideways, and no text in the card is under 12px.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const smallest = await page.getByTestId('review-segments').evaluate((card) => Math.min(...[...card.querySelectorAll('*')]
    .filter((node) => node.childNodes.length > 0 && [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent!.trim() !== ''))
    .map((node) => parseFloat(getComputedStyle(node).fontSize))));
  expect(smallest).toBeGreaterThanOrEqual(12);
  await page.getByTestId('review-segments').screenshot({ path: `test-results/segments-one-table-${test.info().project.name}.png` });
});
