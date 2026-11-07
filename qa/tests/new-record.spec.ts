import { expect, test } from '@playwright/test';
import { RUN_UNPLANNED, athlete, authFile } from './qa-env';

// 2026-11-03: a race that beats the athlete's record reaches the coach's inbox tagged "שיא אישי · 10 ק"מ" with a
// "לריצה" link to the run; once the coach approves, the athlete's Home celebrates it once ("שיא אישי חדש!" + confetti),
// saying only that the profile was updated. Both server answers are given here.

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('a new-record race is tagged with its distance and links to the run', async ({ page }) => {
    const noa = athlete('noa');
    await page.route('**/api/coach/metric-proposals?**', (route) => route.fulfill({
      json: {
        pendingCount: 1,
        items: [{
          proposalId: 'qa-pr', athleteId: noa.athleteId, athleteName: noa.name, metric: 'thresholdPaceSeconds', unit: 'sec_per_km',
          proposedValue: 236, currentValue: 240, source: 'derived', reason: 'race_result', status: 'pending',
          evidence: { origin: 'activity', activityId: RUN_UNPLANNED, athleteEmail: noa.email, date: '2026-11-01', distanceKm: 10, timeSeconds: 2480, vdot: 50, newPersonalRecord: true },
          createdAt: new Date().toISOString(), decidedAt: null, appliedValue: null, rejectReason: null,
        }],
      },
    }));
    await page.goto('/planning');
    const tag = page.locator('[data-new-record]').first();
    await expect(tag).toContainText(/שיא אישי · 10 ק["״]מ/);
    const row = page.locator('[data-kind="proposal"]').filter({ has: tag });
    await expect(row).not.toContainText('מרוץ לאישור');
    await row.locator('[data-today-run]').click();
    await expect(page).toHaveURL(new RegExp(`/workout/${RUN_UNPLANNED}`));
    await expect(page.getByText('חסר הקשר של ספורטאי/ת')).toHaveCount(0);
  });

  // 2026-11-06: rejecting a race that beats the record asks whether its time is right. A stopped watch must never
  // become the record, so only the explicit "correct" answer sends keepRecord.
  for (const [button, keepRecord] of [['[data-record-wrong]', undefined], ['[data-record-right]', true]] as const) {
    test(`rejecting a new-record race with ${button} sends keepRecord ${keepRecord}`, async ({ page }) => {
      const noa = athlete('noa');
      const proposal = {
        proposalId: 'qa-pr-reject', athleteId: noa.athleteId, athleteName: noa.name, metric: 'thresholdPaceSeconds', unit: 'sec_per_km',
        proposedValue: 236, currentValue: 240, source: 'derived', reason: 'race_result', status: 'pending',
        evidence: { origin: 'activity', activityId: RUN_UNPLANNED, athleteEmail: noa.email, date: '2026-11-01', distanceKm: 10, timeSeconds: 2480, vdot: 50, newPersonalRecord: true },
        createdAt: new Date().toISOString(), decidedAt: null, appliedValue: null, rejectReason: null,
      };
      await page.route('**/api/coach/metric-proposals?**', (route) => route.fulfill({ json: { pendingCount: 1, items: [proposal] } }));
      let body: { keepRecord?: boolean } | null = null;
      await page.route('**/api/coach/metric-proposals/qa-pr-reject/reject', (route) => {
        body = route.request().postDataJSON();
        return route.fulfill({ json: { proposal: { ...proposal, status: 'rejected' }, applied: null, recomputeQueued: false } });
      });
      await page.goto('/planning');
      const row = page.locator('[data-kind="proposal"]').filter({ has: page.locator('[data-new-record]') }).first();
      await row.locator('[data-today-reject]').click();
      const dialog = page.locator('[data-record-reject]');
      await expect(dialog).toContainText('האם הזמן של המרוץ נכון?');
      expect(body).toBeNull();
      await dialog.locator(button).click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => body).not.toBeNull();
      expect(body!.keepRecord).toBe(keepRecord);
    });
  }
});

test.describe('athlete', () => {
  test.use({ storageState: authFile('noa') });

  test('Home celebrates the approved record once, with no paces', async ({ page }) => {
    await page.route('**/api/athlete/metrics', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({
        response,
        json: { ...body, newPersonalRecord: { proposalId: `qa-pr-${Date.now()}`, distanceKm: 10, timeSeconds: 2480, date: '2026-11-01', approvedAt: new Date().toISOString() } },
      });
    });
    await page.goto('/dashboard');
    const popup = page.getByTestId('new-record-celebration');
    await expect(popup).toContainText('שיא אישי חדש!');
    await expect(popup).toContainText('41:20');
    await expect(popup).toContainText(/10 ק["״]מ/);
    await expect(popup).toContainText('השיא עודכן בפרופיל שלך');
    await expect(popup).not.toContainText(/קצב|דק'\/ק"מ/);
    await popup.screenshot({ path: `test-results/new-record-${test.info().project.name}.png` });
    await popup.getByRole('button', { name: 'יופי!' }).click();
    await expect(popup).toHaveCount(0);
  });

  test('a record already shown does not come back', async ({ page }) => {
    const record = { proposalId: 'qa-pr-seen', distanceKm: 5, timeSeconds: 1200, date: '2026-11-01', approvedAt: new Date().toISOString() };
    await page.addInitScript(() => window.localStorage.setItem('rc.newRecord.seen', JSON.stringify(['qa-pr-seen'])));
    await page.route('**/api/athlete/metrics', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), newPersonalRecord: record } });
    });
    const answered = page.waitForResponse('**/api/athlete/metrics');
    await page.goto('/dashboard');
    await answered;
    await expect(page.getByTestId('new-record-celebration')).toHaveCount(0);
  });
});
