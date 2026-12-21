import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-21 (owner): the coach "היום" card showed only initials. The server signs each photo for 10 minutes; a
// phone that kept the home open asked for the photos again later, got 403 and fell back to the letters for good.
// Back in the app after 5 minutes or more, the card now loads the day again (new signed photos) without a skeleton.
test.use({ storageState: authFile('coach') });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('back in the app after a while, the today card signs its photos again', async ({ page }) => {
  await page.clock.install();
  await page.route('**/qa-photo/**', (route) => (route.request().url().includes('expired')
    ? route.fulfill({ status: 403, body: 'expired' })
    : route.fulfill({ status: 200, contentType: 'image/png', body: PNG })));
  let calls = 0;
  await page.route('**/api/coach/day-report**', async (route) => {
    calls += 1;
    const response = await route.fetch();
    const data = await response.json();
    // The first load's photo has expired by the time the browser asks for it; the next load signs it again.
    const photo = calls === 1 ? 'https://qa.test/qa-photo/expired.png' : `https://qa.test/qa-photo/fresh-${calls}.png`;
    await route.fulfill({
      response,
      json: {
        ...data,
        athletes: [{
          athleteId: 'qa-photo', displayName: 'עם תמונה', email: 'qa-photo@qa.test', groupIds: [], status: 'rest', flags: [],
          plannedKm: 0, actualKm: 0, plannedDurationSeconds: 0, actualDurationSeconds: 0, complianceScore: null,
          unplannedRuns: [], unseenCompletedCount: 0, workouts: [], profileImageUrl: photo,
        }],
      },
    });
  });

  await page.goto('/');
  const avatar = page.locator('[data-section="today"] li', { hasText: 'עם תמונה' }).locator('.g-avatar');
  // The expired photo falls back to the initials.
  await expect(avatar).toBeVisible();
  await expect(avatar.locator('img')).toHaveCount(0);
  expect(calls).toBe(1);

  const returnToApp = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  // A short switch away does not load again.
  await page.clock.fastForward('02:00');
  await returnToApp();
  await page.waitForTimeout(300);
  expect(calls).toBe(1);

  await page.clock.fastForward('04:00');
  await returnToApp();
  await expect.poll(() => calls).toBe(2);
  await expect(avatar.locator('img')).toHaveAttribute('src', /fresh-2/);
  // No skeleton on the way: the card stayed on screen.
  await expect(page.locator('[data-section="today"] [aria-busy="true"]')).toHaveCount(0);
});
