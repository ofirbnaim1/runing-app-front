import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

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
