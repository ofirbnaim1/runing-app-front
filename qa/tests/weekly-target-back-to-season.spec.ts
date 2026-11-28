import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-28: the coach typed a weekly goal on a week his season plan drives, regretted it, and had no way to
// return the week to the plan's number (an emptied field was simply not saved). The weekly targets sheet now
// shows the plan's number under the typed goal with "חזרה לתכנית העונה", and saving drops the typed goal.
// The season number is added to the server's answer and the save is caught: nothing is written.
test.use({ storageState: authFile('coach') });

test('a goal typed over the season plan returns to the plan from the weekly targets', async ({ page }) => {
  await page.route(/\/api\/coach\/week-autofill\/context/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const athlete = body.athletes[0];
    if (athlete) {
      athlete.targetKm = 60;
      athlete.targetIsCarried = false;
      athlete.targetFromSeason = false;
      athlete.seasonTargetKm = 66;
    }
    await route.fulfill({ response, json: body });
  });
  let saved: { items?: Array<Record<string, unknown>> } | null = null;
  await page.route(/\/api\/coach\/week-autofill\/settings/, async (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    saved = route.request().postDataJSON();
    await route.fulfill({ json: { athletes: [] } });
  });

  await page.goto('/planning/assignments');
  // The board finishes loading first: a menu opened under a board that is still drawing closes again.
  await page.waitForLoadState('networkidle');
  const direct = page.getByTestId('weekly-targets-button');
  if (await direct.isVisible().catch(() => false)) await direct.click();
  else {
    await page.getByTestId('board-more-menu').first().click();
    await page.getByRole('menuitem', { name: 'יעדים שבועיים' }).click();
  }
  const sheet = page.getByTestId('weekly-targets-sheet');
  await expect(sheet).toBeVisible();
  const back = sheet.getByTestId('target-back-to-season').first();
  await expect(back).toBeVisible();
  // The cell is found by its own input: the link leaves the cell once it is pressed.
  const label = await back.locator('xpath=ancestor::td[1]//input').getAttribute('aria-label');
  const cell = sheet.locator('td', { has: page.getByLabel(label!, { exact: true }) });
  await expect(cell).toContainText('בתכנית העונה: 66 ק"מ');
  // The plan's number and the link each sit on one line under the field.
  expect((await back.boundingBox())!.height).toBeLessThan(32);
  await expect(cell.locator('input')).toHaveValue('60');
  await back.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('typed-over-season.png') });

  await back.click();
  await expect(cell.locator('input')).toHaveValue('66');
  await expect(cell.getByTestId('target-returns-to-season')).toHaveText('יחזור לתכנית העונה בשמירה');
  await page.screenshot({ path: test.info().outputPath('returns-to-season.png') });
  // 2026-11-28: the board re-rendering under the open sheet reloaded it and wiped what was typed. It stays.
  await page.waitForTimeout(1500);
  await expect(cell.locator('input')).toHaveValue('66');

  await sheet.getByTestId('targets-save').click();
  await expect.poll(() => saved?.items?.length ?? 0).toBe(1);
  expect(saved!.items![0].clearTargetThisWeek).toBe(true);
  expect(saved!.items![0].targetKm).toBeUndefined();
  // A context request still on its way when the test ends is not this test's failure.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
