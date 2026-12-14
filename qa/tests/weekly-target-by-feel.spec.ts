import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-12, proposal debrief s4: an athlete starting out, or back from a break, gets quality sessions by feel. The
// coach marks the athlete himself in the weekly targets sheet ("אימוני איכות": קצב / תחושה), and the week proposal
// then gives sessions with no pace. The save is caught: nothing is written.
test.use({ storageState: authFile('coach') });

test('the coach marks an athlete "by feel" in the weekly targets, and only that athlete is sent', async ({ page }) => {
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
  await expect(sheet.getByRole('columnheader', { name: 'אימוני איכות' })).toBeVisible();

  const groups = sheet.getByRole('radiogroup', { name: /^אימוני האיכות של / });
  await expect(groups.first()).toBeVisible();
  const first = groups.first();
  // Everyone starts by pace: the mark is the coach's own.
  await expect(first.getByRole('radio', { name: 'קצב' })).toBeChecked();
  await first.getByRole('radio', { name: 'תחושה' }).click();
  await expect(first.getByRole('radio', { name: 'תחושה' })).toBeChecked();
  await first.scrollIntoViewIfNeeded();
  // The two words fit their control: nothing is cut or wraps.
  const box = (await first.boundingBox())!;
  expect(box.height).toBeLessThan(48);
  expect(await first.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('by-feel.png') });

  await sheet.getByTestId('targets-save').click();
  await expect.poll(() => saved?.items?.length ?? 0).toBe(1);
  expect(saved!.items![0].qualityByFeel).toBe(true);
  expect(Object.keys(saved!.items![0]).sort()).toEqual(['athleteId', 'qualityByFeel']);
  // A context request still on its way when the test ends is not this test's failure.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
