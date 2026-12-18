import { expect, test } from '@playwright/test';
import { RUN_UNPLANNED, athlete, authFile } from './qa-env';

// 2026-12-17: a watch sensor spike (204 over 190) from an imported run went into Dia's profile by itself. Now a max
// HR that jumps more than 5 bpm, or comes from an imported run, waits for the coach (activity_max_hr_review). The
// Today row opens the run behind it, so the coach can see the HR graph before deciding.

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('a max HR that waits for the coach opens the run behind it', async ({ page }) => {
    const noa = athlete('noa');
    await page.route('**/api/coach/metric-proposals?**', (route) => route.fulfill({
      json: {
        pendingCount: 1,
        items: [{
          proposalId: 'qa-maxhr', athleteId: noa.athleteId, athleteName: noa.name, metric: 'maxHr', unit: 'bpm',
          proposedValue: 204, currentValue: 190, source: 'garmin', reason: 'activity_max_hr_review', status: 'pending',
          evidence: { date: '2026-10-23', activityId: RUN_UNPLANNED, maxHr: 204, imported: true },
          createdAt: new Date().toISOString(), decidedAt: null, appliedValue: null, rejectReason: null,
        }],
      },
    }));
    await page.goto('/planning');
    const row = page.locator('[data-kind="proposal"]').filter({ hasText: '204' }).first();
    await expect(row).toContainText('מדד לאישור');
    const link = row.locator('[data-today-run]');
    await expect(link).toHaveText('לריצה');
    await expect(link).toHaveAttribute('aria-label', `פתיחת הריצה של ${noa.name}`);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/workout/${RUN_UNPLANNED}`));
  });
});
