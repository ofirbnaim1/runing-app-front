import { expect, test, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-25: the dynamic warm-up. A chapter in the step list of a planned workout (after the warm-up and its Strides, since 2026-11-29) that
// opens the drill player: the figure turns all the way round by hand without closing the sheet, and ✕ returns to the same
// place. Every workout with a warm-up block has all ten; one without a warm-up has none. The workout call is answered here.
test.use({ storageState: authFile('noa') });

const step = (stepKey: string, stepType: string, value: number, unit: string, extra: object = {}) => ({
  stepKey, stepType, advancementType: 'automatic', durationKind: unit === 'meters' ? 'distance' : 'time', durationValue: value, durationUnit: unit,
  plannedNotes: '', targetKind: 'free_text', effortLabel: '', repeatCount: null, children: [], ...extra,
});
const quality = [
  step('w', 'warmup', 20, 'minutes'),
  { ...step('s', 'repeat', 0, 'seconds'), repeatCount: 4, children: [step('s1', 'run', 100, 'meters', { plannedNotes: 'strides' }), step('s2', 'recover', 60, 'seconds')] },
  { ...step('m', 'repeat', 0, 'seconds'), repeatCount: 8, children: [step('m1', 'run', 2, 'minutes'), step('m2', 'recover', 2, 'minutes')] },
  step('c', 'cooldown', 10, 'minutes'),
];

async function openWorkout(page: Page, id: string, body: object) {
  const date = new Date().toISOString().slice(0, 10);
  await page.route(new RegExp(`/api/athlete/planned-workouts/${id}(\\?|$)`), (route) => route.fulfill({
    json: {
      assignedWorkoutId: id, assignmentBatchId: 'qa', athleteId: 'qa', athleteEmail: 'qa@example.com', groupId: null, plannedWorkoutId: 'qa',
      sourceTemplateId: null, scheduledDate: date, name: 'QA', notes: '', code: 'INTV·8×(2m@I/2m)', workoutType: 'intervals', plannedWorkoutKey: 'qa',
      status: 'assigned', executionStatus: 'planned', deliveryStatus: 'sent', resolvedSteps: quality, ...body,
    },
  }));
  await page.goto(`/workouts/scheduled/${id}`);
  await expect(page.getByTestId('scheduled-step-list')).toBeVisible();
}

test('the drills stand after the warm-up and its Strides, the figure turns by hand, and ✕ returns to the same place', async ({ page }) => {
  await openWorkout(page, 'qa-dyn', {});
  const chapters = page.locator('[data-testid=scheduled-step-list] .g-step-chapter');
  const card = page.getByTestId('dynamic-warmup-chapter');
  await expect(card).toContainText('12 תרגילים');
  // 2026-11-29: חימום → Strides → חימום דינמי → main part.
  await expect(chapters.nth(1)).toContainText('Strides');
  await expect(chapters.nth(2)).toHaveAttribute('data-dyn', 'true');
  await card.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `test-results/dynamic-warmup-order-${test.info().project.name}.png` });

  const press = card.getByRole('button');
  await press.evaluate((node) => node.scrollIntoView({ block: 'center' }));
  const before = (await press.boundingBox())!.y;
  await press.click();
  const sheet = page.getByTestId('dynamic-warmup-sheet');
  await expect(sheet.getByRole('heading', { name: 'סיבובי ראש' })).toBeVisible();
  await expect(sheet.locator('.dw-item')).toHaveCount(12);

  const stage = sheet.getByTestId('drill-stage');
  await expect(stage).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  // Neither tag lies on the figure: both stand in the strip under its canvas, in every drill and after a turn.
  const clearOfFigure = async () => {
    const figure = (await stage.locator('canvas').boundingBox())!;
    for (const tag of ['.dw-chip', '.dw-turn']) {
      expect((await sheet.locator(tag).boundingBox())!.y).toBeGreaterThanOrEqual(figure.y + figure.height);
    }
  };
  await clearOfFigure();
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 + 60, { steps: 10 });
  await page.mouse.up();
  await expect(sheet.getByRole('button', { name: 'לזווית ההתחלה' })).toBeVisible();
  await clearOfFigure();

  for (let drill = 2; drill <= 12; drill += 1) {
    await sheet.getByRole('button', { name: 'לתרגיל הבא', exact: true }).click();
    await clearOfFigure();
  }
  await expect(sheet.getByRole('heading', { name: 'B-Skip' })).toBeVisible();
  // The arrows on the picture: the right one goes back, the left one goes on; none past either end.
  const back = sheet.getByRole('button', { name: 'לתרגיל הקודם' });
  const on = sheet.getByRole('button', { name: 'לתרגיל הבא' });
  await expect(on).toHaveCount(0);
  const stageBox = (await stage.boundingBox())!;
  expect((await back.boundingBox())!.x).toBeGreaterThan(stageBox.x + stageBox.width / 2);
  await back.click();
  await expect(sheet.getByRole('heading', { name: 'A-Skip' })).toBeVisible();
  expect((await on.boundingBox())!.x).toBeLessThan(stageBox.x + stageBox.width / 2);
  await on.click();
  await expect(sheet.getByRole('heading', { name: 'B-Skip' })).toBeVisible();
  // Never a scroll inside the player, also with the "done" button of the last drill; nothing cut at its bottom.
  const fit = await sheet.evaluate((dialog) => {
    const body = dialog.querySelector('.g-sheet-body')!;
    const scrolls = [...dialog.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)).length;
    const cut = Math.max(...[...dialog.querySelectorAll('.dw-item, .dw-text, .dw-stage')].map((e) => e.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom));
    return { scrolls, cut };
  });
  expect(fit.scrolls).toBe(0);
  expect(fit.cut).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `test-results/dynamic-warmup-${test.info().project.name}.png` });
  await sheet.getByRole('button', { name: 'סיימתי, חזרה לאימון' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => Math.abs((await press.boundingBox())!.y - before)).toBeLessThan(3);
});

test('an easy run with a warm-up block has all ten drills; a workout without a warm-up none', async ({ page }) => {
  const easy = { code: 'EASY·45m', workoutType: 'easy' };
  await openWorkout(page, 'qa-dyn-easy', { ...easy, resolvedSteps: [step('w', 'warmup', 10, 'minutes'), step('e', 'run', 45, 'minutes')] });
  await expect(page.getByTestId('dynamic-warmup-chapter')).toContainText('12 תרגילים');

  await openWorkout(page, 'qa-dyn-none', { ...easy, resolvedSteps: [step('e', 'run', 45, 'minutes')] });
  await expect(page.getByTestId('dynamic-warmup-chapter')).toHaveCount(0);
});

// 2026-11-26: the one-time Home window that leads to the drills, open to every athlete. It shows the turnable figure,
// its only button opens the coming workout that warms up, and it never comes back on that device.
test('the Home window about the drills shows once and leads to the coming workout', async ({ page }) => {
  const date = new Date().toISOString().slice(0, 10);
  // The saved login marks the window seen; here it is new, once (the second Home visit keeps the flag the press wrote).
  await page.addInitScript(() => {
    if (sessionStorage.getItem('qa-news')) return;
    sessionStorage.setItem('qa-news', '1');
    localStorage.removeItem('rc.dynamicWarmup.news.v2');
  });
  await page.route(/\/api\/athlete\/workouts(\?|$)/, (route) => route.fulfill({
    json: { items: [{ id: 'qa-dyn', type: 'planned', status: 'scheduled', title: 'QA', scheduledDate: date, completedAt: null, activityId: null,
      assignedWorkoutId: 'qa-dyn', plannedWorkoutKey: 'qa', distanceMeters: null, durationSeconds: null, targetSummary: '', source: 'planned', comparisonAvailable: false }] },
  }));
  await page.route(/\/api\/athlete\/planned-workouts\/qa-dyn(\?|$)/, (route) => route.fulfill({
    json: { assignedWorkoutId: 'qa-dyn', scheduledDate: date, name: 'QA', code: 'INTV', workoutType: 'intervals', status: 'assigned', resolvedSteps: quality },
  }));
  await page.goto('/');
  const news = page.getByTestId('dynamic-warmup-news');
  await expect(news).toBeVisible();
  await expect(news.getByTestId('drill-stage')).toBeAttached();
  await news.getByRole('button', { name: 'לראות באימון הקרוב' }).click();
  await expect(page).toHaveURL(/\/workouts\/scheduled\/qa-dyn/);
  await expect(page.getByTestId('dynamic-warmup-chapter')).toBeVisible();

  await page.goto('/');
  await expect(page.getByTestId('home-layout')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('dynamic-warmup-news')).toHaveCount(0);
});
