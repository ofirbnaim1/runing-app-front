import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-01: the athlete's goal card shows the target pace right after the target time, in the app's pace format:
// "יעד 1:30:00 · 4:16 דק'/ק"מ". The goals call is answered here, so the card always has a goal with a target time.
test.use({ storageState: authFile('noa') });

test('the Home goal card reads the target pace after the target time', async ({ page }) => {
  const date = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  await page.route('**/api/athlete/goals', (route) => route.fulfill({
    json: {
      items: [{
        goalId: 'qa-goal', source: 'calendar_race', name: 'חצי מרתון QA', date, distanceKm: 21.0975,
        targetTime: '1:30:00', targetTimeSeconds: 5400, priority: 'A', status: 'confirmed', daysUntil: 40, isPast: false, canEdit: true,
      }],
      goalA: null,
    },
  }));
  await page.goto('/dashboard');
  const facts = page.getByTestId('home-nearest-goal-facts');
  await expect(facts).toContainText('יעד 1:30:00');
  // 5400 s over 21.0975 km = 4:16 per km.
  await expect(facts).toContainText(/1:30:00\s*·\s*\u2066?4:16\u2069?\s*דק'\/ק"מ/);
  await page.getByTestId('home-nearest-goal').screenshot({ path: `test-results/goal-card-pace-${test.info().project.name}.png` });
});
