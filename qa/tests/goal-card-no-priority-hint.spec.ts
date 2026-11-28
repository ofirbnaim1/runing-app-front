import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-28: the athlete's main goals card (You screen) shows no priority line ("יעד ראשי: הקצבים מתוכננים לפיו",
// "מירוץ חשוב", "מירוץ אימון"); only the goals list sheet keeps it. The goals call is answered here.
test.use({ storageState: authFile('noa') });

test('the main goals card has no priority line', async ({ page }) => {
  const date = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  const later = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
  await page.route('**/api/athlete/goals', (route) => route.fulfill({
    json: {
      items: [
        { goalId: 'qa-goal-a', source: 'calendar_race', name: 'חצי מרתון QA', date, distanceKm: 21.0975, targetTime: '1:30:00', targetTimeSeconds: 5400, priority: 'A', status: 'confirmed', daysUntil: 40, isPast: false, canEdit: true },
        { goalId: 'qa-goal-c', source: 'calendar_race', name: '10 ק"מ QA', date: later, distanceKm: 10, targetTime: null, targetTimeSeconds: null, priority: 'C', status: 'confirmed', daysUntil: 90, isPast: false, canEdit: true },
      ],
      goalA: null,
    },
  }));
  await page.goto('/me');
  const timeline = page.getByTestId('goals-timeline');
  await expect(timeline).toContainText('חצי מרתון QA');
  await expect(timeline).not.toContainText('יעד ראשי');
  await expect(timeline).not.toContainText('מירוץ אימון');
  await timeline.screenshot({ path: `test-results/goal-card-no-priority-hint-${test.info().project.name}.png` });
});
