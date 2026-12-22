import { expect, test, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// Owner, 2026-12-22: a workout not run yet showed "~12 ק"מ · ~1:05:00 · ~5:25" under its name in the athlete's
// אימונים screen, and read as if it had been run. Now its day card says "מתוכנן" at the top (beside the day and
// date) and the row shows no numbers. The real QA server answers; one planned workout two days ahead is added.
const TITLE = 'QA·PLANNED·AHEAD';

function dayKeyIn(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
}

async function addPlannedAhead(page: Page, dayKey: string) {
  await page.route('**/api/athlete/workouts**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    // A request still on its way when the test ends has no page left to answer.
    const response = await route.fetch().catch(() => null);
    if (!response) return;
    const body = await response.json() as { items: Record<string, unknown>[] };
    const base = body.items.find((item) => item.type === 'planned' && item.assignedWorkoutId);
    if (base) {
      body.items.unshift({
        ...base, id: 'qa-planned-ahead', assignedWorkoutId: 'qa-planned-ahead', plannedWorkoutKey: 'pwk:qa-planned-ahead',
        title: TITLE, status: 'planned', executionStatus: 'planned', scheduledDate: dayKey, completedAt: null, activityId: null,
        compliance: null, comparisonAvailable: false, coachReviewedAtUtc: null, distanceMeters: 12000, durationSeconds: 3900,
      });
    }
    return route.fulfill({ response, json: body });
  });
}

test.describe('athlete', () => {
  test.use({ storageState: authFile('noa') });

  test('a workout not run yet: "מתוכנן" at the top of its day, no estimated numbers', async ({ page }) => {
    const dayKey = dayKeyIn(2);
    await addPlannedAhead(page, dayKey);
    await page.goto(`/workouts?date=${dayKey}`);

    const desktop = (page.viewportSize()?.width ?? 0) >= 1024;
    const card = desktop
      ? page.getByTestId('workouts-desk-day')
      : page.locator(`[data-testid="agenda-day"][data-agenda-day="${dayKey}"]`);
    const row = card.getByTestId('agenda-row').filter({ hasText: TITLE });
    await expect(row).toBeVisible();
    await row.scrollIntoViewIfNeeded();

    await expect(card.locator('.g-ag-head').getByTestId('agenda-planned-tag')).toHaveText('מתוכנן');
    await expect(row.locator('[data-entry-facts]')).toHaveCount(0);
    await expect(row).not.toContainText('~');
    await card.screenshot({ path: `test-results/agenda-planned-tag-${desktop ? 'desktop' : 'phone'}.png` });

    // Computer, month calendar (owner, same day): the cell's line under the name says "מתוכנן", not "~12 ק"מ".
    if (desktop) {
      const chip = page.locator(`[data-testid="month-cell"][data-day="${dayKey}"] [data-testid="month-cell-chip"]`).filter({ hasText: TITLE });
      await expect(chip.locator('.g-mc-chip-state')).toHaveText('מתוכנן');
      await expect(chip).not.toContainText('~');
      await page.locator(`[data-testid="month-cell"][data-day="${dayKey}"]`).screenshot({ path: 'test-results/agenda-planned-tag-month-cell.png' });
    }
  });
});
