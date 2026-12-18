import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-18, the coach on the board's athlete cell: "it doesn't look good" -> option A of the sketch: name and every
// state tag on one line, the goal in its own frosted box, the km with a bar. Then: "in the sticky row I want the
// day/date row too". The first athlete gets a goal and a lighter week in the server's answer: nothing is saved.
test.use({ storageState: authFile('coach') });

test('athlete cell: tags on the name line, the goal box, the km bar; the day row sticks on a computer', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  await page.route(/\/api\/coach\/athletes(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    for (const athlete of body.items) athlete.nearestGoal = null;
    body.items[0].nearestGoal = {
      goalId: 'qa-goal', source: 'calendar_race', name: 'חצי מרתון תל אביב', date: '2099-03-20',
      distanceKm: 21.0975, targetTime: '1:45:00', targetTimeSeconds: 6300, priority: 'A', status: 'active',
      daysUntil: 100, isPast: false, canEdit: true,
    };
    await route.fulfill({ response, json: body });
  });
  await page.route(/\/api\/coach\/week-autofill\/context/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    // Every athlete a lighter week, so the one with the goal shows the fullest cell (tag + goal + km).
    for (const athlete of body.athletes) {
      athlete.season = null;
      athlete.history = { ...(athlete.history ?? {}), recentWeeksKm: [50, 45, 40] };
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto('/planning/assignments');

  const goal = page.getByTestId('athlete-board-goal').first();
  await expect(goal).toBeVisible();
  // The box says "goal": no gold "יעד ·" word on the line, the word stays in the hover bubble.
  await expect(goal).not.toContainText('יעד');
  await expect(goal).toHaveAttribute('title', 'יעד');
  await expect(goal).toContainText('1:45:00');

  // "הפחתה" sits on the name line with "לבדיקה", not on a line of its own.
  const tag = page.getByTestId('athlete-deload-tag').first();
  await expect(tag).toBeVisible();
  const line = page.getByTestId(phone ? 'mboard-tags' : 'athlete-name-line').filter({ has: page.getByTestId('athlete-deload-tag') }).first();
  await expect(line).toBeVisible();

  // The km line has its bar wherever it shows a target.
  await expect(page.getByTestId('athlete-week-bar').first()).toBeVisible();

  // Nothing runs out of the name column.
  const box = await goal.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(box.scroll).toBeLessThanOrEqual(box.client + 1);
  const cell = (phone ? page.locator('.g-mboard-name') : page.locator('tbody th[scope="row"]')).filter({ has: page.getByTestId('athlete-board-goal') });
  await cell.screenshot({ path: info.outputPath(`board-name-cell-${info.project.name}.png`) });

  if (!phone) {
    // Hovering the km still opens its rows (scheduled / suggested / quality).
    await page.getByTestId('athlete-week-compact').first().hover();
    await expect(page.getByTestId('athlete-week-line')).toBeVisible();
    await page.mouse.move(5, 5);

    // Scrolled down, the day row stays right under the computer's top bar.
    const head = page.getByTestId('board-head');
    await page.mouse.wheel(0, 700);
    await expect(head).toHaveAttribute('data-stuck', 'true');
    const bar = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--g-desk-bar-h')) || 0);
    await expect.poll(async () => Math.round((await head.boundingBox())!.y)).toBeGreaterThanOrEqual(Math.round(bar) - 1);
    await expect.poll(async () => Math.round((await head.boundingBox())!.y)).toBeLessThanOrEqual(Math.round(bar) + 1);
    await page.screenshot({ path: info.outputPath('board-sticky-days-desktop.png') });
    // Back at the top it sits in its own place again.
    await page.mouse.wheel(0, -2000);
    await expect(head).not.toHaveAttribute('data-stuck', 'true');
  }
});
