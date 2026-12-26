import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-25 (owner, TMPO·20K@M-2s): the athlete workout page titled the one steady step "ריצה", not "חלק מרכזי", and
// the "הריצה שלך" card told the athlete to run it from the Garmin watch. The step is the main part; the hint is gone.
test.use({ storageState: authFile('noa') });

const step = (stepKey: string, stepType: string, extra: object = {}) => ({
  stepKey, stepType, advancementType: 'lap_button', durationKind: 'open', durationValue: null, durationUnit: '',
  plannedNotes: 'hr easy', targetKind: 'free_text', effortLabel: '', repeatCount: null, children: [], ...extra,
});

test('a steady tempo reads "חלק מרכזי" and the page has no watch hint', async ({ page }) => {
  const id = 'qa-steady';
  const date = new Date().toISOString().slice(0, 10);
  await page.route(new RegExp(`/api/athlete/planned-workouts/${id}(\\?|$)`), (route) => route.fulfill({
    json: {
      assignedWorkoutId: id, assignmentBatchId: 'qa', athleteId: 'qa', athleteEmail: 'qa@example.com', groupId: null, plannedWorkoutId: 'qa',
      sourceTemplateId: null, scheduledDate: date, name: 'TMPO·20K@M-2s·~26.6K', notes: '', code: 'TMPO·20K@M-2s·~30.1KM+', workoutType: 'tempo', plannedWorkoutKey: 'qa',
      status: 'assigned', executionStatus: 'planned', deliveryStatus: 'sent', canMoveToToday: false,
      resolvedSteps: [
        step('w', 'warmup'),
        step('t', 'run', { advancementType: 'automatic', durationKind: 'distance', durationValue: 20, durationUnit: 'km', plannedNotes: '@M-2s', resolvedPaceSecondsPerKm: 215, resolvedDisplayText: '3:35' }),
        step('c', 'cooldown'),
      ],
    },
  }));
  await page.goto(`/workouts/scheduled/${id}`);
  const list = page.getByTestId('scheduled-step-list');
  await expect(list).toBeVisible();
  await expect(list).toContainText('חלק מרכזי');
  await expect(list.locator('.g-step-chapter').filter({ hasText: /^ריצה/ })).toHaveCount(0);
  await expect(page.getByText('אפשר להריץ אותו משעון')).toHaveCount(0);
  await expect(page.getByTestId('linked-run-card')).toHaveCount(0);
  // 2026-12-26: the athlete's short name only, never a code chip with a second total.
  await expect(page.getByTestId('workout-code-chip')).toHaveCount(0);
  await expect(page.getByTestId('brand-splash')).toHaveCount(0);
  await list.evaluate((node) => node.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: `test-results/steady-main-part-${test.info().project.name}.png`, fullPage: true });
});
