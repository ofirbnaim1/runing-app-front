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
