import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-11-14 (owner, from the phone): five gaps on the run page.
//  1. A picked segment type did not say how long it lasted: the summary line now ends with its total time.
//  2. "פתיחת הכול" stood above the type chips, beside the title: it is the last chip of their row.
// 2026-11-17 (owner): the chips wrapped loosely with "פתיחת הכול" hanging beside a lone chip. The chips now stand
//  on an even grid, "open all" heads the table's chevron column, and "הכול" also ends with the total time.
//  3+4. A km read "3 s fast" at 5:04 against a target of 5:12: the gap was counted from the range widened by the
//       tolerance. It is counted from the target the panel shows.
//  5. A grey smear beside the chart: an absurd pace stretched the axis into dozens of labels (unit test
//     execution-columns.test.ts); here the axis is checked to carry three labels at most.
test.use({ storageState: authFile('noa') });

const seconds = (clock: string) => {
  const [minutes, rest] = clock.split(':').map(Number);
  return minutes * 60 + rest;
};

test('a picked segment type sums its time, and "open all" sits in the chips row', async ({ page }) => {
  // The seeded run has one step type (no chips): every second step becomes a float, as in float-not-rest.spec.ts.
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    (body.plannedVsActual?.groups ?? []).forEach((group: { intensity: string; plannedNotes: string }, index: number) => {
      if (index % 2 === 1) Object.assign(group, { intensity: 'Recovery', plannedNotes: 'medium' });
    });
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const card = page.getByTestId('review-segments');
  await expect(card).toBeVisible();
  const summary = page.getByTestId('review-segments-summary');
  const chips = page.getByTestId('review-segments-type-filter');
  await expect(chips).toBeVisible();
  // "All" carries the main part's total time too (owner 2026-11-17).
  await expect(summary).toContainText(/זמן כולל\s*\S*\d+:\d\d/);

  const openAll = page.getByTestId('review-segments-open-all');
  if ((await openAll.count()) > 0) {
    // Heads the chevron column of the table (owner 2026-11-17), out of the chips row and never beside the title.
    await expect(chips.getByTestId('review-segments-open-all')).toHaveCount(0);
    await expect(page.locator('.g-ladder-head').getByTestId('review-segments-open-all')).toBeVisible();
  }
  // The chips stand on an even grid: every chip of a row starts on the same top line and is as wide as the others.
  const boxes = await chips.getByRole('button').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect()).map((r) => ({ y: Math.round(r.y), w: Math.round(r.width) })));
  expect(new Set(boxes.map((box) => box.w)).size).toBe(1);
  const perRow = [...boxes.reduce((rows, box) => rows.set(box.y, (rows.get(box.y) ?? 0) + 1), new Map<number, number>()).values()];
  expect(perRow.every((count) => count === perRow[0] || count === perRow[0] - 1)).toBe(true);
  await card.screenshot({ path: `test-results/segments-chips-grid-${test.info().project.name}.png` });

  await chips.getByRole('button', { name: /^ריצה/ }).click();
  await expect(summary).toContainText(/זמן כולל\s*\S*\d+:\d\d/);
  await card.screenshot({ path: `test-results/run-page-fixes-segments-${test.info().project.name}.png` });
  // Every other type sums itself too.
  const runLine = await summary.textContent();
  await chips.getByRole('button', { name: /בינוני/ }).click();
  await expect(summary).toContainText(/זמן כולל\s*\S*\d+:\d\d/);
  // The floats sum themselves, not the run segments again, and carry no "segments in target" count.
  await expect(summary).not.toHaveText(runLine!);
  await expect(summary).not.toContainText('מקטעים ביעד');
  await chips.getByRole('button', { name: 'הכול', exact: true }).click();
  await expect(summary).toContainText('זמן כולל');
  // 2026-11-21 (owner): the line under the title follows the chip. "All" sums the whole list (runs and floats), so
  // it differs from "Run"; the rest line leads with its own count and length, never the run segments' length.
  await expect(summary).not.toHaveText(runLine!);
  const allKm = Number((await summary.textContent())!.match(/(\d+\.\d\d) ק"מ/)![1]);
  const runKm = Number(runLine!.match(/(\d+\.\d\d) ק"מ/)![1]);
  expect(allKm).toBeGreaterThan(runKm);
  await chips.getByRole('button', { name: /בינוני/ }).click();
  await expect(summary).toHaveText(/^(\d+ × |\d+ מקטעים · )?[^·]*\d/);
  await card.screenshot({ path: `test-results/segments-summary-float-${test.info().project.name}.png` });
});

test('the gap on a column adds up with the pace and the target beside it, and the axis keeps to three labels', async ({ page }) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const stage = page.getByTestId('execution-stage');
  await expect(stage).toBeVisible();
  const warm = page.getByTestId('execution-filter-warm');
  if ((await warm.count()) > 0 && (await warm.getAttribute('aria-pressed')) !== 'true') await warm.click();

  // The axis labels are the only clock texts drawn on the wall, before the floor.
  const axisLabels = await stage.locator('svg').evaluate((svg) => {
    const wall = svg.querySelector('polygon')?.parentElement;
    return wall ? [...wall.children].filter((node) => node.tagName === 'text' && /^\d+:\d\d$/.test((node.textContent ?? '').trim())).length : -1;
  });
  expect(axisLabels).toBeGreaterThanOrEqual(0);
  expect(axisLabels).toBeLessThanOrEqual(3);

  // Walk every column with the arrows: wherever the panel names a gap in seconds beside a single target pace,
  // the three numbers must add up.
  const panel = page.getByTestId('execution-segment-panel');
  await expect(panel).toBeVisible();
  const next = panel.getByRole('button', { name: 'העמודה הבאה' });
  const previous = panel.getByRole('button', { name: 'העמודה הקודמת' });
  while (await previous.isEnabled()) await previous.click();
  let checked = 0;
  for (let guard = 0; guard < 80; guard += 1) {
    const title = (await page.getByTestId('execution-panel-title').textContent()) ?? '';
    const text = (await panel.textContent()) ?? '';
    const gap = text.match(/(מהיר|איטי) מהיעד ב-(\d+)s/);
    const parts = await panel.locator('dl > div').evaluateAll((nodes) => Object.fromEntries(nodes.map((node) => [
      (node.querySelector('dt')?.childNodes[0]?.textContent ?? '').trim(), (node.querySelector('dd bdi')?.textContent ?? '').trim(),
    ])));
    // Only a single km or rep: a whole set shows the mean of its reps.
    const single = /מתוך/.test(title);
    if (gap && single && /^\d+:\d\d$/.test(parts['קצב'] ?? '') && /^\d+:\d\d$/.test(parts['יעד'] ?? '')) {
      const diff = seconds(parts['קצב']) - seconds(parts['יעד']);
      expect(Math.abs(Math.abs(diff) - Number(gap[2])), `${title}: ${parts['קצב']} vs ${parts['יעד']} reads ${gap[0]}`).toBeLessThanOrEqual(1);
      expect(diff < 0 ? 'מהיר' : 'איטי').toBe(gap[1]);
      checked += 1;
    }
    if (!(await next.isEnabled())) break;
    await next.click();
  }
  test.info().annotations.push({ type: 'columns checked', description: String(checked) });
  await page.getByTestId('execution-profile').screenshot({ path: `test-results/run-page-fixes-chart-${test.info().project.name}.png` });
});

test('five step types stand on full rows of equal chips, as on the owner\'s interval run (2026-11-17)', async ({ page }) => {
  // Warm-up, run, recovery, cool-down and "All": five chips, 3 + 2 on a phone, one row on a computer.
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const groups = body.plannedVsActual?.groups ?? [];
    groups.forEach((group: { intensity: string; plannedNotes: string }, index: number) => {
      if (index === 0) Object.assign(group, { intensity: 'Warmup' });
      else if (index === groups.length - 1) Object.assign(group, { intensity: 'Cooldown' });
      else if (index % 2 === 0) Object.assign(group, { intensity: 'Recovery', plannedNotes: '' });
    });
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const chips = page.getByTestId('review-segments-type-filter');
  await expect(chips).toBeVisible();
  const boxes = await chips.getByRole('button').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect()).map((r) => ({ y: Math.round(r.y), w: Math.round(r.width) })));
  expect(boxes.length).toBeGreaterThanOrEqual(4);
  expect(new Set(boxes.map((box) => box.w)).size).toBe(1);
  const rows = new Set(boxes.map((box) => box.y)).size;
  expect(rows).toBe(test.info().project.name === 'phone' && boxes.length > 3 ? 2 : 1);
  await page.getByTestId('review-segments').screenshot({ path: `test-results/segments-five-chips-${test.info().project.name}.png` });
});

test('a cool-down the watch only touched reads "—" across, not a pace with no km (owner 2026-11-17)', async ({ page }) => {
  // Stop pressed right after the main part: the watch gives the cool-down 4 m in 3.6 s, a 14:53 pace and a 130 HR.
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const groups = body.plannedVsActual?.groups ?? [];
    groups.push({
      ...groups[groups.length - 1], stepIndex: 99, intensity: 'Cooldown', plannedNotes: '', actualPace: 893, actualPaceDisplay: '14:53', actualLaps: [],
      actualSummary: { lapCount: 1, distanceKm: 0, measuredDistanceKm: 0.004, timeSeconds: 3.6, time: '0:04', avgPace: '14:53', avgHr: 130 },
    });
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const row = page.getByTestId('review-segments-table').getByTestId('review-segment-99');
  await expect(row).toBeVisible();
  await expect(row.locator('.g-ladder-pace')).toHaveText('—');
  await expect(row.locator('.g-ladder-hr')).toHaveText('—');
  await expect(row).not.toContainText('14:53');
  await page.getByTestId('review-segments').screenshot({ path: `test-results/segments-sliver-cooldown-${test.info().project.name}.png` });
});

test('the ends are rows of the segments table, done/planned only where the part fell short (owner 2026-11-22, 2026-11-30)', async ({ page }) => {
  // Idan 2026-11-21: stopped a 10-minute cool-down after a minute; a second 5-minute one ran in full.
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const groups = body.plannedVsActual?.groups ?? [];
    const last = groups[groups.length - 1];
    const cooldown = (stepIndex: number, planned: number, done: number, km: number) => ({
      ...last, stepIndex, intensity: 'Cooldown', plannedNotes: '', plannedDistanceKm: null, plannedTimeSeconds: planned,
      hasActualData: true, hasReliableMapping: true, actualPace: Math.round(done / km), actualPaceDisplay: '', actualLaps: [],
      actualSummary: { lapCount: 1, distanceKm: km, measuredDistanceKm: km, timeSeconds: done, time: '', avgPace: '', avgHr: 120 },
    });
    groups.push(cooldown(98, 600, 62.6, 0.07), cooldown(99, 300, 300, 0.9));
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  // One flow (owner 2026-11-30): the cool-downs are rows of the segments table, after the segments, in run order.
  const table = page.getByTestId('review-segments-table');
  const short = table.getByTestId('review-segment-98');
  const full = table.getByTestId('review-segment-99');
  // Cut short: "1:03" over "/10:00"; run in full: "5:00" alone.
  await expect(short.getByTestId('review-segment-time-98')).toHaveText('1:03/10:00');
  await expect(full.getByTestId('review-segment-time-99')).toHaveText('5:00');
  // The name stands in the bar's column, and time, distance, pace and HR line up under the table's header.
  await expect(short.locator('.g-ladder-step-name')).toBeVisible();
  const head = table.locator('.g-ladder-head');
  for (const cell of ['.g-ladder-time', '.g-ladder-dist', '.g-ladder-pace', '.g-ladder-hr']) {
    const top = await head.locator(cell).boundingBox();
    const under = await short.locator(cell).boundingBox();
    expect(Math.abs((top!.x + top!.width / 2) - (under!.x + under!.width / 2))).toBeLessThan(2);
  }
  const rows = await table.locator('[data-testid^="review-segment-"]').evaluateAll((all) => all.map((el) => el.getAttribute('data-testid')));
  expect(rows.indexOf('review-segment-98')).toBeLessThan(rows.indexOf('review-segment-99'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('review-segments').screenshot({ path: `test-results/segments-ends-table-${test.info().project.name}.png` });
});
