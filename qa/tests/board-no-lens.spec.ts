import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-18, the coach: "the lens that opens at the bottom of the board, I don't need it any more. Remove it."
// A workout clicked on the board still opens its card with the per-athlete table.
test.use({ storageState: authFile('coach') });

test('the board has no fit lens under it', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the lens was on the computer only');
  await page.goto('/planning/assignments');
  await expect(page.locator('tbody th[scope="row"]').first()).toBeVisible();
  await expect(page.getByTestId('athlete-name-line').first()).toBeVisible();
  await expect(page.getByTestId('fit-lens')).toHaveCount(0);
  await expect(page.getByText('עדשת התאמה')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('board-no-lens-desktop.png'), fullPage: true });
});
