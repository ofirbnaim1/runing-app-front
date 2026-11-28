import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// Owner 2026-11-28: on a laptop at 100% zoom (a 1280×724 window) step 1 of שיבוץ אימון stopped far above the bottom
// of the window: the flow kept room for a title row that this screen does not show, so an empty band sat under
// "חזרה" while only two workouts fitted in the list. The list and the types rail also showed the computer's grey
// scrollbar with arrows. The flow now reaches the bottom of the window and both columns have a thin quiet scrollbar.
test.use({ storageState: authFile('coach'), viewport: { width: 1280, height: 724 } });

test('laptop at 100%: step 1 of שיבוץ אימון fills the window down to its bottom margin', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'computer layout');
  await page.goto('/planning/assign');
  await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  await expect(page.getByTestId('lr-row').first()).toBeVisible({ timeout: 20_000 });

  const shell = (await page.getByTestId('assign-flow').boundingBox())!;
  const under = Math.round(724 - (shell.y + shell.height));
  // Only the page's bottom margin is left under the flow, never the height of a title row.
  expect(under).toBeGreaterThanOrEqual(0);
  expect(under).toBeLessThanOrEqual(40);

  // "חזרה" closes the flow at its bottom edge, and the page itself does not scroll.
  const back = (await page.getByTestId('assign-flow-back').filter({ visible: true }).locator('xpath=..').boundingBox())!;
  expect(Math.abs(Math.round(back.y + back.height - (shell.y + shell.height)))).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(1);

  for (const col of await page.locator('.g-rl-desk .g-rl-col').all()) {
    expect(await col.evaluate((el) => getComputedStyle(el).scrollbarWidth)).toBe('thin');
  }
  await page.screenshot({ path: info.outputPath('assign-pick-1280x724.png') });
});
