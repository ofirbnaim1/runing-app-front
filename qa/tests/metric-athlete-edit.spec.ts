import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-25 owner: a threshold pace Amit typed in his profile read "עמית טנג'י עדכן/ה את הפרופיל ב-24/12/2026" on
// the coach Today — it did not say where the new pace came from. The line now says the athlete typed it himself.

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('a pace the athlete typed says he entered it himself in the profile', async ({ page }) => {
    await page.route('**/api/coach/metric-proposals?**', (route) => route.fulfill({
      json: {
        pendingCount: 1,
        items: [{
          proposalId: 'qa-edit', athleteId: 'qa-edit-athlete', athleteName: 'דנה לוי', metric: 'thresholdPaceSeconds', unit: 'sec_per_km',
          proposedValue: 297, currentValue: 305, source: 'athlete', reason: 'athlete_edit', status: 'pending',
          evidence: { athleteEmail: 'qa@example.com' },
          createdAt: '2026-12-24T11:55:27Z', decidedAt: null, appliedValue: null, rejectReason: null,
        }],
      },
    }));
    await page.goto('/planning');
    const row = page.locator('[data-kind="proposal"]').filter({ hasText: '4:57' }).first();
    await expect(row).toContainText('מדד לאישור', { timeout: 45_000 });
    await expect(row).toContainText(`דנה לוי הזין/ה את הקצב בעצמו/ה בפרופיל · 24/12/2026`);
    await expect(row).not.toContainText('עדכן/ה את הפרופיל');
    if (process.env.QA_SHOT_DIR) await row.screenshot({ path: `${process.env.QA_SHOT_DIR}/metric-edit-${test.info().project.name}.png` });
  });
});
