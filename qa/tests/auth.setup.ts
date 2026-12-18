import { test as setup, expect } from '@playwright/test';
import { seed, athlete, authFile } from './qa-env';

const logins = [
  { who: 'coach', ...seed.coach },
  { who: 'noa', ...athlete('noa') },
  { who: 'maya', ...athlete('maya') },
  { who: 'itay', ...athlete('itay') },
  { who: 'long', ...athlete('long') },
  { who: 'chain', ...athlete('chain') },
  // An older seed file has no "source": one-source.spec then says to reseed, the other logins still run.
  ...(athlete('source') ? [{ who: 'source', ...athlete('source') }] : []),
];

for (const login of logins) {
  setup(`login ${login.who}`, async ({ page }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill(login.email);
    await page.locator('#login-password').fill(login.password);
    await page.locator('button[type="submit"]').click();
    await expect(page).not.toHaveURL(/\/login/);
    await page.waitForLoadState('networkidle');
    // Dismissed once, like a real user would: otherwise the install card covers every phone screenshot.
    await page.evaluate(() => localStorage.setItem('runcompare.installPrompt.dismissed.v1', '1'));
    // The one-time drills window on Home has no close button; seen once, so it does not block other tests.
    await page.evaluate(() => localStorage.setItem('rc.dynamicWarmup.news.v2', '1'));
    await page.evaluate(() => localStorage.setItem('rc.strength.news.v1', '1'));
    await page.evaluate(() => localStorage.setItem('rc.move-today.news.v1', '1'));
    await page.context().storageState({ path: authFile(login.who) });
  });
}
