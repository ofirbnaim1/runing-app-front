import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-18, owner: easy runs go by heart rate (70% of max HR), not the E pace. The weekly targets sheet has no
// "no target / pace / heart rate" choice any more: the column is "דופק קל" with each athlete's band, and nothing is
// sent unless the coach changes the band. The save is caught: nothing is written.
test.use({ storageState: authFile('coach') });

test('the weekly targets show each athlete\'s easy heart-rate band, with no target-mode choice', async ({ page }) => {
  let saved: { items?: Array<Record<string, unknown>> } | null = null;
  await page.route(/\/api\/coach\/week-autofill\/settings/, async (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    saved = route.request().postDataJSON();
    await route.fulfill({ json: { athletes: [] } });
  });

  await page.goto('/planning/assignments');
  await page.waitForLoadState('networkidle');
  const direct = page.getByTestId('weekly-targets-button');
  if (await direct.isVisible().catch(() => false)) await direct.click();
  else {
    await page.getByTestId('board-more-menu').first().click();
    await page.getByRole('menuitem', { name: 'יעדים שבועיים' }).click();
  }
  const sheet = page.getByTestId('weekly-targets-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('columnheader', { name: 'דופק קל' })).toBeVisible();
  await expect(sheet.getByRole('columnheader', { name: 'יעד לריצה קלה' })).toHaveCount(0);
  await expect(sheet.getByRole('radio', { name: 'ללא יעד' })).toHaveCount(0);

  const low = sheet.getByRole('textbox', { name: /^דופק תחתון של / }).first();
  const high = sheet.getByRole('textbox', { name: /^דופק עליון של / }).first();
  await low.scrollIntoViewIfNeeded();
  await expect(low).toBeVisible();
  const from = Number(await low.inputValue());
  const to = Number(await high.inputValue());
  // The band is 5 bpm wide: 70% of max HR at the top.
  expect(to - from).toBe(5);
  await page.screenshot({ path: test.info().outputPath('easy-hr.png') });

  // Nothing changed: nothing is sent.
  await sheet.getByTestId('targets-save').click();
  await page.waitForTimeout(500);
  expect(saved?.items?.length ?? 0).toBe(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
