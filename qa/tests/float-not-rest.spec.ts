import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-11-01: a fartlek recovery at medium effort (FRTK·20×(1m@fast/1m)) read "1m מנוחה" beside "בינוני".
// A float is running, so its line reads "1m" with its feel and never "מנוחה". The workout call is answered here.
test.use({ storageState: authFile('noa') });

const feel = (stepKey: string, stepType: string, notes: string, label: string) => ({
  stepKey, stepType, advancementType: 'automatic', durationKind: 'time', durationValue: 1, durationUnit: 'minutes',
  plannedNotes: notes, targetKind: 'effort_label', effortLabel: label, repeatCount: null, children: [],
});

test('a fartlek float at medium effort is never called a rest', async ({ page }) => {
  const date = new Date().toISOString().slice(0, 10);
  await page.route(/\/api\/athlete\/planned-workouts\/qa-float(\?|$)/, (route) => route.fulfill({
    json: {
      assignedWorkoutId: 'qa-float', assignmentBatchId: 'qa', athleteId: 'qa', athleteEmail: 'qa@example.com', groupId: null,
      plannedWorkoutId: 'qa', sourceTemplateId: null, scheduledDate: date, name: 'פארטלק QA', notes: '', code: 'FRTK·20×(1m@fast/1m)',
      plannedWorkoutKey: 'qa', status: 'scheduled', deliveryStatus: 'sent',
      resolvedSteps: [{
        stepKey: 'r', stepType: 'repeat', advancementType: 'automatic', durationKind: 'time', durationValue: 0, durationUnit: 'seconds',
        plannedNotes: '', repeatCount: 20, children: [feel('a', 'run', 'fast', 'Fast'), feel('b', 'recover', 'medium', 'Medium')],
      }],
    },
  }));
  await page.goto('/workouts/scheduled/qa-float');
  const list = page.getByTestId('scheduled-step-list');
  await expect(list).toContainText('בינוני');
  await expect(list).not.toContainText('מנוחה');
  await list.screenshot({ path: `test-results/float-not-rest-${test.info().project.name}.png` });
});

// 2026-11-11: an assigned FRTK whose float carries its feel only as the resolved effort (no planned notes) still read
// "1m מנוחה" beside "בינוני". The float now reads "1m"; the bare rest after a stride, with nothing beside it, keeps "מנוחה".
test('a float known only by its resolved effort is never called a rest; a bare rest still is', async ({ page }) => {
  const date = new Date().toISOString().slice(0, 10);
  await page.route(/\/api\/athlete\/planned-workouts\/qa-float-effort(\?|$)/, (route) => route.fulfill({
    json: {
      assignedWorkoutId: 'qa-float-effort', assignmentBatchId: 'qa', athleteId: 'qa', athleteEmail: 'qa@example.com', groupId: null,
      plannedWorkoutId: 'qa', sourceTemplateId: null, scheduledDate: date, name: 'פארטלק QA', notes: '', code: 'FRTK·20×(1m@fast/1m)',
      plannedWorkoutKey: 'qa', status: 'scheduled', deliveryStatus: 'sent',
      resolvedSteps: [{
        stepKey: 's', stepType: 'repeat', advancementType: 'automatic', durationKind: 'time', durationValue: 0, durationUnit: 'seconds',
        plannedNotes: '', repeatCount: 4, children: [
          { ...feel('c', 'run', 'strides', ''), targetKind: 'free_text', durationKind: 'distance', durationValue: 100, durationUnit: 'meters' },
          { ...feel('d', 'recover', '', ''), targetKind: '' },
        ],
      }, {
        stepKey: 'r', stepType: 'repeat', advancementType: 'automatic', durationKind: 'time', durationValue: 0, durationUnit: 'seconds',
        plannedNotes: '', repeatCount: 20, children: [feel('a', 'run', '', 'Fast'), feel('b', 'recover', '', 'Medium')],
      }],
    },
  }));
  await page.goto('/workouts/scheduled/qa-float-effort');
  const list = page.getByTestId('scheduled-step-list');
  await expect(list).toContainText('בינוני');
  await expect(list.getByText('מנוחה')).toHaveCount(1);
  await list.screenshot({ path: `test-results/float-effort-${test.info().project.name}.png` });
});

// 2026-11-02: Aviv's FRTK run page still read "מנוחה" in the segments ladder under every 1m@fast. The seeded planned run
// answers with its recoveries as floats at medium effort; the ladder's rest rows then read "בינוני" and never "מנוחה".
test('the run page segments ladder calls a float by its feel, never a rest', async ({ page }) => {
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    // The seeded run has no recoveries: every second step becomes a float at medium effort (fast / medium, like 1m/1m).
    (body.plannedVsActual?.groups ?? []).forEach((group: { intensity: string; plannedNotes: string }, index: number) => {
      if (index % 2 === 1) Object.assign(group, { intensity: 'Recovery', plannedNotes: 'medium' });
    });
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const rows = page.locator('[data-testid^="review-segment-"] .g-ladder-chev[aria-expanded]');
  await expect(rows.first()).toBeVisible();
  for (const chevron of await rows.all()) if ((await chevron.getAttribute('aria-expanded')) === 'false') await chevron.click();
  const rests = page.locator('[data-testid$="-rest"]');
  await expect(rests.first()).toBeVisible();
  for (const rest of await rests.all()) {
    await expect(rest).toContainText('בינוני');
    await expect(rest).not.toContainText('מנוחה');
  }
  await page.screenshot({ path: `test-results/float-ladder-${test.info().project.name}.png`, fullPage: true });
});

// 2026-11-02: the segments card filters by step type like Garmin and opens every row at once. "בינוני" lists only the
// floats, "ריצה" only the segments (no float opens under them), "פתיחת הכול" opens and closes every chevron.
test('the segments card filters by step type and opens every row at once', async ({ page }) => {
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    (body.plannedVsActual?.groups ?? []).forEach((group: { intensity: string; plannedNotes: string }, index: number) => {
      if (index % 2 === 1) Object.assign(group, { intensity: 'Recovery', plannedNotes: 'medium' });
    });
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const chips = page.getByTestId('review-segments-type-filter');
  await expect(chips).toBeVisible();
  const chevrons = page.locator('[data-testid^="review-segment-"] .g-ladder-chev[aria-expanded]');
  const rests = page.locator('[data-testid$="-rest"]');

  const openAll = page.getByTestId('review-segments-open-all');
  await openAll.click();
  for (const chevron of await chevrons.all()) await expect(chevron).toHaveAttribute('aria-expanded', 'true');
  await expect(rests.first()).toBeVisible();
  await openAll.click();
  for (const chevron of await chevrons.all()) await expect(chevron).toHaveAttribute('aria-expanded', 'false');

  await chips.getByRole('button', { name: /בינוני/ }).click();
  await expect(rests.first()).toBeVisible();
  const rows = page.locator('[data-testid^="review-segment-"]');
  for (const row of await rows.all()) {
    await expect(row).toHaveAttribute('data-testid', /-rest$/);
    await expect(row).toContainText('בינוני');
  }

  await chips.getByRole('button', { name: /^ריצה/ }).click();
  await expect(chevrons.first()).toBeAttached();
  for (const chevron of await chevrons.all()) if ((await chevron.getAttribute('aria-expanded')) === 'false') await chevron.click();
  await expect(rests).toHaveCount(0);
  await page.screenshot({ path: `test-results/segments-filter-${test.info().project.name}.png`, fullPage: true });
});

// 2026-11-04: dragging the segments filter chips moved the whole row in every direction, and the last chip was cut at the
// card edge. The chips wrap now: the row has nothing to scroll and every chip sits inside the card.
test('the segments filter chips stay put under a finger and fit the card', async ({ page }) => {
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    (body.plannedVsActual?.groups ?? []).forEach((group: { intensity: string; plannedNotes: string }, index: number) => {
      if (index % 2 === 1) Object.assign(group, { intensity: 'Recovery', plannedNotes: 'medium' });
    });
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const chips = page.getByTestId('review-segments-type-filter');
  await expect(chips).toBeVisible();
  const row = await chips.evaluate((element) => {
    element.scrollBy(40, 40);
    const style = getComputedStyle(element);
    return { left: element.scrollLeft, top: element.scrollTop, overflowX: style.overflowX, overflowY: style.overflowY };
  });
  expect(row).toEqual({ left: 0, top: 0, overflowX: 'visible', overflowY: 'visible' });
  const card = await page.getByTestId('review-segments').boundingBox();
  for (const chip of await chips.getByRole('button').all()) {
    const box = await chip.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(card!.x);
    expect(box!.x + box!.width).toBeLessThanOrEqual(card!.x + card!.width);
  }
  await chips.screenshot({ path: `test-results/segments-chips-${test.info().project.name}.png` });
});

// 2026-11-02: a recovery run to a pace (400m@M) is running too: its row reads the pace as the code writes it, never "מנוחה".
test('a recovery run to a pace reads its pace in the segments ladder, never a rest', async ({ page }) => {
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    (body.plannedVsActual?.groups ?? []).forEach((group: { intensity: string; plannedNotes: string }, index: number) => {
      if (index % 2 === 1) Object.assign(group, { intensity: 'Recovery', plannedNotes: 'vdot_marathon' });
    });
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  await page.getByTestId('review-segments-open-all').click();
  const rests = page.locator('[data-testid$="-rest"]');
  await expect(rests.first()).toBeVisible();
  for (const rest of await rests.all()) {
    await expect(rest).toContainText('@M');
    await expect(rest).not.toContainText('מנוחה');
  }
  await expect(page.getByTestId('review-segments-type-filter')).toContainText('@M');
});
