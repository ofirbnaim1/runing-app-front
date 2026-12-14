import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-14: the tips corner, the "עוד" tab and the road card on Home are built on the owner's own athlete
// account only, until he approves the wording. Every other athlete keeps the app as it was: the strength card
// on Home, "You" in the nav, no "עוד", and /tips and /more send them Home (the pages and the nav rules are
// covered by tips-road.test.ts, tipsDemo.test.ts, tipsAccess.test.ts and primaryNavigation.test.ts).
test.use({ storageState: authFile('noa') });

test('an athlete who is not the owner sees no tips, no "more" tab and no road card', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('home-layout')).toBeVisible();
  await expect(page.getByTestId('strength-home-card')).toBeVisible();
  await expect(page.getByTestId('tips-road-home-card')).toHaveCount(0);
  await expect(page.locator('[data-nav-key="more"]')).toHaveCount(0);
  await expect(page.locator('[data-nav-key="tips"]')).toHaveCount(0);
  await expect(page.locator('[data-nav-key="you"]:visible')).toHaveCount(1);

  for (const path of ['/tips', '/more']) {
    await page.goto(path);
    await expect(page.getByTestId('home-layout')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  }
  await expect(page.getByTestId('tips-page')).toHaveCount(0);
  await expect(page.getByTestId('more-page')).toHaveCount(0);
});
