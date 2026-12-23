import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-14: the tips corner and the road card on Home are built on the owner's own athlete account only,
// until he approves them. 2026-12-22: the "עוד" tab opened to every athlete, with "אני" and the strength
// workouts only. Every other athlete: "עוד" in the nav, no strength card on Home, no tips row, and /tips sends
// them Home (the nav rules are covered by tipsAccess.test.ts and primaryNavigation.test.ts).
test.use({ storageState: authFile('noa') });

test('an athlete who is not the owner has "עוד" with "אני" and strength, and no tips', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.getByTestId('home-layout')).toBeVisible();
  await expect(page.getByTestId('strength-home-card')).toHaveCount(0);
  await expect(page.getByTestId('tips-road-home-card')).toHaveCount(0);
  await expect(page.locator('a[href="/more"]:visible, nav a[href="/strength"]:visible').first()).toBeVisible();
  await expect(page.locator('a[href="/tips"]')).toHaveCount(0);
  await page.screenshot({ path: `results/more-all-home-${info.project.name}.png` });

  await page.goto('/more');
  await expect(page.getByTestId('more-page')).toBeVisible();
  await expect(page.getByTestId('more-me')).toBeVisible();
  await expect(page.getByTestId('more-strength')).toBeVisible();
  await expect(page.getByTestId('more-tips')).toHaveCount(0);
  await expect(page.getByTestId('brand-splash')).toHaveCount(0, { timeout: 10_000 });
  await page.screenshot({ path: `results/more-all-${info.project.name}.png`, fullPage: true });

  await page.goto('/tips');
  await expect(page.getByTestId('home-layout')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('tips-page')).toHaveCount(0);
});
