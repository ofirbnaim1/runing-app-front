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

  // 2026-12-04: a race that beats the record is two separate decisions: the result (record + celebration) and the
  // paces. Nothing is sent until both are answered; a wrong time answers both and never becomes the record.
  const cases = [
    { name: 'right + update', clicks: [['result', 'נכונה'], ['paces', 'עדכון']], endpoint: 'approve', keepRecord: undefined },
    { name: 'right + keep', clicks: [['result', 'נכונה'], ['paces', 'השארה']], endpoint: 'reject', keepRecord: true },
    { name: 'wrong', clicks: [['result', 'לא נכונה']], endpoint: 'reject', keepRecord: undefined },
  ] as const;
  for (const c of cases) {
    test(`a new-record race decided ${c.name} calls ${c.endpoint} with keepRecord ${c.keepRecord}`, async ({ page }) => {
      const noa = athlete('noa');
      const proposal = {
        proposalId: 'qa-pr-split', athleteId: noa.athleteId, athleteName: noa.name, metric: 'thresholdPaceSeconds', unit: 'sec_per_km',
        proposedValue: 236, currentValue: 240, source: 'derived', reason: 'race_result', status: 'pending',
        evidence: { origin: 'activity', activityId: RUN_UNPLANNED, athleteEmail: noa.email, date: '2026-11-01', distanceKm: 10, timeSeconds: 2480, vdot: 50, newPersonalRecord: true },
        createdAt: new Date().toISOString(), decidedAt: null, appliedValue: null, rejectReason: null,
      };
      await page.route('**/api/coach/metric-proposals?**', (route) => route.fulfill({ json: { pendingCount: 1, items: [proposal] } }));
      const calls: { endpoint: string; body: { keepRecord?: boolean } | null }[] = [];
      await page.route(/\/api\/coach\/metric-proposals\/qa-pr-split\/(approve|reject)$/, (route) => {
        const endpoint = route.request().url().endsWith('/approve') ? 'approve' : 'reject';
        calls.push({ endpoint, body: route.request().postDataJSON() });
        return route.fulfill({ json: endpoint === 'approve'
          ? { proposal: { ...proposal, status: 'approved' }, applied: { metric: proposal.metric, value: 236, previousValue: 240 }, recomputeQueued: false }
          : { proposal: { ...proposal, status: 'rejected' }, applied: null, recomputeQueued: false } });
      });
      await page.goto('/planning');
      const row = page.locator('[data-kind="proposal"]').filter({ has: page.locator('[data-new-record]') }).first();
      const decision = row.locator('[data-record-decision]');
      await expect(decision.locator('[data-decision="result"]')).toContainText('תוצאת המרוץ');
      await expect(decision.locator('[data-decision="paces"]')).toContainText('קצב סף');
      const save = decision.locator('[data-decision-save]');
      await expect(save).toBeDisabled();
      for (const [part, name] of c.clicks) await decision.locator(`[data-decision="${part}"]`).getByRole('radio', { name, exact: true }).click();
      if (c.name === 'wrong') await expect(decision.locator('[data-decision="paces"]')).toContainText('הקצבים נשארים');
      await page.screenshot({ path: `test-results/race-split-${c.name.replace(/\W+/g, '-')}-${test.info().project.name}.png`, fullPage: false });
      expect(calls).toHaveLength(0);
      await save.click();
      await expect.poll(() => calls.length).toBe(1);
      expect(calls[0].endpoint).toBe(c.endpoint);
      expect(calls[0].body?.keepRecord).toBe(c.keepRecord);
    });
  }

  // 2026-12-05 (Yuval): a record the watch measured is already in the profile when the card comes. The card says so and
  // asks only "wrong"; with the paces unchanged the save is still there, or the card never leaves the inbox.
  const savedCases = [
    { name: 'paces unchanged', current: 236, click: null, endpoint: 'approve', keepRecord: undefined },
    { name: 'keep the paces', current: 240, click: ['paces', 'השארה'], endpoint: 'reject', keepRecord: true },
    { name: 'wrong', current: 236, click: ['wrong', 'לא נכונה'], endpoint: 'reject', keepRecord: undefined },
  ] as const;
  for (const c of savedCases) {
    test(`a record saved on sync, ${c.name}, calls ${c.endpoint} with keepRecord ${c.keepRecord}`, async ({ page }) => {
      const noa = athlete('noa');
      const proposal = {
        proposalId: 'qa-pr-saved', athleteId: noa.athleteId, athleteName: noa.name, metric: 'thresholdPaceSeconds', unit: 'sec_per_km',
        proposedValue: 236, currentValue: c.current, source: 'derived', reason: 'race_result', status: 'pending',
        evidence: { origin: 'activity', activityId: RUN_UNPLANNED, athleteEmail: noa.email, date: '2026-11-01', distanceKm: 10, timeSeconds: 2480, vdot: 50, newPersonalRecord: true, recordSaved: true },
        createdAt: new Date().toISOString(), decidedAt: null, appliedValue: null, rejectReason: null,
      };
      await page.route('**/api/coach/metric-proposals?**', (route) => route.fulfill({ json: { pendingCount: 1, items: [proposal] } }));
      const calls: { endpoint: string; body: { keepRecord?: boolean } | null }[] = [];
      await page.route(/\/api\/coach\/metric-proposals\/qa-pr-saved\/(approve|reject)$/, (route) => {
        const endpoint = route.request().url().endsWith('/approve') ? 'approve' : 'reject';
        calls.push({ endpoint, body: route.request().postDataJSON() });
        return route.fulfill({ json: { proposal: { ...proposal, status: endpoint === 'approve' ? 'approved' : 'rejected' }, applied: null, recomputeQueued: false } });
      });
      await page.goto('/planning');
      const row = page.locator('[data-kind="proposal"]').filter({ has: page.locator('[data-new-record]') }).first();
      const decision = row.locator('[data-record-decision]');
      const result = decision.locator('[data-decision="result"]');
      await expect(result).toContainText('נכנס לפרופיל');
      await expect(result.getByRole('radio')).toHaveCount(0);
      if (c.click?.[0] === 'paces') await decision.locator('[data-decision="paces"]').getByRole('radio', { name: c.click[1], exact: true }).click();
      if (c.click?.[0] === 'wrong') {
        await result.getByRole('button', { name: c.click[1], exact: true }).click();
        await expect(result).not.toContainText('נכנס לפרופיל');
      }
      const save = decision.locator('[data-decision-save]');
      await expect(save).toBeVisible();
      await expect(save).toBeEnabled();
      await save.click();
      await expect.poll(() => calls.length).toBe(1);
      expect(calls[0].endpoint).toBe(c.endpoint);
      expect(calls[0].body?.keepRecord).toBe(c.keepRecord);
    });
  }

  // 2026-12-05 (Yuval): she typed a 5K the day of her 10K race. The card showed the 10K; it shows the 5K she typed,
  // the record that sets the paces, the race of that day and the link to it.
  test('an entered record shows what was typed, the setting record and the same-day race', async ({ page }) => {
    const noa = athlete('noa');
    const proposal = {
      proposalId: 'qa-pr-entered', athleteId: noa.athleteId, athleteName: noa.name, metric: 'thresholdPaceSeconds', unit: 'sec_per_km',
      proposedValue: 319, currentValue: 319, source: 'athlete', reason: 'race_result', status: 'pending',
      evidence: { origin: 'personal_record', athleteEntered: true, athleteEmail: noa.email, date: '2026-12-04', distanceKm: 5, timeSeconds: 1527, vdot: 37.6,
        bestDistanceKm: 10, bestTimeSeconds: 3118, sameDayRaceName: 'עמק המעיינות · 10K', activityId: RUN_UNPLANNED },
      createdAt: '2026-12-04T19:31:19Z', decidedAt: null, appliedValue: null, rejectReason: null,
    };
    await page.route('**/api/coach/metric-proposals?**', (route) => route.fulfill({ json: { pendingCount: 1, items: [proposal] } }));
    await page.goto('/planning');
    const row = page.locator('[data-kind="proposal"]').filter({ has: page.locator('[data-new-record]') }).first();
    const decision = row.locator('[data-record-decision]');
    await expect(decision.locator('[data-decision="result"]')).toContainText('שיא שהוזן');
    await expect(decision.locator('[data-new-record]')).toContainText(/5 ק["״]מ/);
    await expect(decision.locator('[data-decision="result"]')).toContainText('25:27');
    await expect(decision.locator('[data-decision="context"]')).toContainText('באותו יום: עמק המעיינות · 10K');
    await expect(decision.locator('[data-setting-record]')).toContainText('נקבע לפי');
    await expect(decision.locator('[data-setting-record]')).toContainText('51:58');
    await row.locator('[data-today-run]').click();
    await expect(page).toHaveURL(new RegExp(`/workout/${RUN_UNPLANNED}`));
  });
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
