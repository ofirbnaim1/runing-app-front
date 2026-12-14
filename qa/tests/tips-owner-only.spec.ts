import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-14: the tips corner is built on the owner's own athlete account only, until he approves the wording.
// Every other athlete sees no card on Home and cannot open /tips (the page and its road are covered by
// tips-road.test.ts and tipsAccess.test.ts).
test.use({ storageState: authFile('noa') });

test('an athlete who is not the owner sees no tips card and cannot open the tips page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('home-layout')).toBeVisible();
  await expect(page.getByTestId('strength-home-card')).toBeVisible();
  await expect(page.getByTestId('tips-home-card')).toHaveCount(0);

  await page.goto('/tips');
  await expect(page.getByTestId('home-layout')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('tips-page')).toHaveCount(0);
});
