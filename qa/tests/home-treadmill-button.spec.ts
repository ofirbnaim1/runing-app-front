import { expect, test } from '@playwright/test';
import { authFile, RUN_UNPLANNED } from './qa-env';

// 2026-12-12 (owner): on Home's Today card a treadmill run gets "כיול קצב במסילה" next to "איך היה?", in addition to
// the button on the run page. It opens the run with the treadmill paces sheet already open. The seeded unplanned run
// is made today's treadmill run on the wire.
test.use({ storageState: authFile('noa') });

const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

test('a treadmill run of today offers the pace calibration on Home, and it opens the paces sheet', async ({ page }) => {
  let typed = false;
  await page.route('**/api/dashboard/home**', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const day = todayKey();
    const [d, m, y] = [day.slice(8, 10), day.slice(5, 7), day.slice(0, 4)];
    const run = {
      activityId: RUN_UNPLANNED, workoutName: '', sport: 'RUNNING', date: `${d}/${m}/${y}`, activityDate: day, localDate: day,
      startTimeUtc: `${day}T05:00:00Z`, totalTime: '1:13:09', totalTimeSeconds: 4389, totalDistanceKm: 12.01, avgHr: 111, avgPace: '6:05',
      source: 'garmin', isPlanned: false, executionStatus: 'unplanned', athleteFeedback: null,
      isTreadmill: true, treadmillPacesTyped: typed,
    };
    delete body.today;
    body.recentWorkouts = [run, ...(body.recentWorkouts ?? []).filter((item: { activityId: string }) => item.activityId !== RUN_UNPLANNED)];
    await route.fulfill({ response, json: body });
  });
  // Nothing planned today, so the card shows the run.
  await page.route('**/api/athlete/workouts**', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const day = todayKey();
    const keep = (item: { scheduledDate?: string | null }) => (item.scheduledDate ?? '').slice(0, 10) !== day;
    await route.fulfill({ response, json: Array.isArray(body) ? body.filter(keep) : { ...body, items: (body.items ?? []).filter(keep) } });
  });
  await page.route(new RegExp(`/api/workouts/${RUN_UNPLANNED}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.isTreadmill = true;
    body.manualSplits = null;
    await route.fulfill({ response, json: body });
  });

  await page.goto('/');
  const card = page.getByTestId('today-card');
  const button = card.getByTestId('today-treadmill');
  await expect(button).toHaveText('כיול קצב במסילה');
  // Both buttons on one line, the rating first (rightmost in RTL), neither cut.
  const actions = card.getByTestId('today-actions');
  await expect(actions.getByRole('button')).toHaveCount(2);
  const boxes = await actions.getByRole('button').evaluateAll((nodes) => nodes.map((node) => {
    const box = node.getBoundingClientRect();
    return { top: Math.round(box.top), left: box.left, right: box.right, scroll: node.scrollWidth - node.clientWidth };
  }));
  expect(boxes[0].top, 'one line').toBe(boxes[1].top);
  expect(boxes[0].left, '"איך היה?" is the first (right) button').toBeGreaterThan(boxes[1].right - 1);
  for (const box of boxes) expect(box.scroll, 'the label is not cut').toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await card.screenshot({ path: `test-results/home-treadmill-${test.info().project.name}.png` });

  await button.click();
  await expect(page).toHaveURL(new RegExp(`/workout/${RUN_UNPLANNED}`));
  await expect(page.getByTestId('treadmill-sheet')).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `test-results/home-treadmill-sheet-${test.info().project.name}.png` });

  // Once the paces are typed, Home stops offering it.
  typed = true;
  await page.goto('/');
  await expect(page.getByTestId('today-card')).toBeVisible();
  await expect(page.getByTestId('today-treadmill')).toHaveCount(0);
});
