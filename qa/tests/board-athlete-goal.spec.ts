import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-18, the coach: under the athlete's name on the board, the goal with its target time and average pace,
// on a computer and on a phone. The first athlete gets a goal in the server's answer: nothing is saved.
test.use({ storageState: authFile('coach') });

test('the goal, its time and average pace show under the athlete name on the board', async ({ page }, info) => {
  await page.route(/\/api\/coach\/athletes(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    for (const athlete of body.items) athlete.nearestGoal = null;
    body.items[0].nearestGoal = {
      goalId: 'qa-goal', source: 'calendar_race', name: 'חצי מרתון ירושלים', date: '2099-03-20',
      distanceKm: 21.0975, targetTime: '1:45:00', targetTimeSeconds: 6300, priority: 'A', status: 'active',
      daysUntil: 100, isPast: false, canEdit: true,
    };
    await route.fulfill({ response, json: body });
  });
  await page.goto('/planning/assignments');

  const goals = page.getByTestId('athlete-board-goal');
  await expect(goals.first()).toBeVisible();
  await expect(goals).toHaveCount(1);
  await expect(goals.first()).toContainText('חצי מרתון ירושלים');
  await expect(page.getByTestId('athlete-board-goal-target')).toContainText('1:45:00');
  await expect(page.getByTestId('athlete-board-goal-target')).toContainText('4:59');
  // The goal stays inside the name column: no line runs out of it.
  const box = await goals.first().evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(box.scroll).toBeLessThanOrEqual(box.client + 1);
  await page.screenshot({ path: info.outputPath(`board-athlete-goal-${info.project.name}.png`) });
});
