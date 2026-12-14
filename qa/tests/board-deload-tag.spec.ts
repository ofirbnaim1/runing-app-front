import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-12, the coach: a lighter week is written under the athlete's name on the board, on a computer and on a phone.
// The first athlete's last 3 weeks are made to not drop in the server's answer (the proposal's 4th-week rule): nothing is saved.
test.use({ storageState: authFile('coach') });

test('a lighter week shows "הפחתה" under the athlete name, only for that athlete', async ({ page }, info) => {
  let deloadId = '';
  await page.route(/\/api\/coach\/week-autofill\/context/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const athlete of body.athletes) {
      athlete.season = null;
      athlete.history = { ...(athlete.history ?? {}), recentWeeksKm: [10, 30, 20] };
    }
    deloadId = body.athletes[0].athleteId;
    body.athletes[0].history.recentWeeksKm = [50, 45, 40];
    await route.fulfill({ response, json: body });
  });
  // The plain board, the suggestions closed: the mark does not depend on them.
  await page.goto('/planning/assignments');

  const tags = page.getByTestId('athlete-deload-tag');
  await expect(tags.first()).toBeVisible();
  await expect(tags).toHaveCount(1);
  await expect(tags.first()).toHaveText('הפחתה');
  expect(deloadId).not.toBe('');
  await page.screenshot({ path: info.outputPath(`board-deload-tag-${info.project.name}.png`) });
});
