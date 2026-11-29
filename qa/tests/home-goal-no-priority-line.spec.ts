import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-29: the Home nearest-goal card shows only the race name, the priority letter and the days left.
// "מירוץ חשוב" (B) beside the letter is gone. The goals call is answered here with a B race in 5 days.
test.use({ storageState: authFile('noa') });

test('the Home goal card has no priority wording beside the letter', async ({ page }) => {
  const date = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await page.route('**/api/athlete/goals', (route) => route.fulfill({
    json: {
      items: [{
        goalId: 'qa-goal-b', source: 'calendar_race', name: 'חצי מרתון עמק המעיינות', date, distanceKm: 21.0975,
        targetTime: '1:11:30', targetTimeSeconds: 4290, priority: 'B', status: 'confirmed', daysUntil: 5, isPast: false, canEdit: true,
      }],
      goalA: null,
    },
  }));
  await page.goto('/dashboard');
  const card = page.getByTestId('home-nearest-goal');
  await expect(card).toContainText('חצי מרתון עמק המעיינות');
  await expect(card.getByTestId('home-nearest-goal-when')).toContainText('5');
  await expect(card).not.toContainText('מירוץ חשוב');
  await expect(card).not.toContainText('מירוץ אימון');
  await card.screenshot({ path: `test-results/home-goal-no-priority-line-${test.info().project.name}.png` });
});
