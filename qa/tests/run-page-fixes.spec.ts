import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-11-14 (owner, from the phone): five gaps on the run page.
//  1. A picked segment type did not say how long it lasted: the summary line now ends with its total time.
//  2. "פתיחת הכול" stood above the type chips, beside the title: it is the last chip of their row.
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
  await expect(summary).not.toContainText('זמן כולל');

  const openAll = page.getByTestId('review-segments-open-all');
  if ((await openAll.count()) > 0) {
    // Inside the chips row and below the summary line, never beside the title.
    await expect(chips.getByTestId('review-segments-open-all')).toBeVisible();
    const [button, line] = [await openAll.boundingBox(), await summary.boundingBox()];
    expect(button!.y).toBeGreaterThan(line!.y + line!.height - 1);
  }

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
  await expect(summary).not.toContainText('זמן כולל');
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
