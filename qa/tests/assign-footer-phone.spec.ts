import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// Owner 2026-11-23: in the installed phone app the "חזרה" bar of שיבוץ אימון floated in the middle of the screen,
// over the list. It belongs right above the tab bar, in the browser and in the installed app (where the shell
// scrolls, not the document), wherever the list is scrolled.
test.use({ storageState: authFile('coach') });

for (const installed of [false, true]) {
  test(`phone${installed ? ', installed app' : ''}: the footer of שיבוץ אימון sits right above the tab bar, not mid-screen`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'phone layout');
    if (installed) {
      await page.addInitScript(() => {
        Object.defineProperty(window.navigator, 'standalone', { configurable: true, get: () => true });
      });
    }
    await page.goto('/planning/assign');
    await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
    await expect(page.getByTestId('lr-row').first()).toBeVisible({ timeout: 20_000 });
    if (installed) await expect(page.locator('html')).toHaveAttribute('data-page-scroll', 'shell');

    const footer = page.getByTestId('assign-flow-back').filter({ visible: true }).locator('xpath=..');
    const tabBar = page.locator('[data-glass="nav-dock"] .g-tabbar');
    const gap = async () => {
      const foot = (await footer.boundingBox())!;
      const bar = (await tabBar.boundingBox())!;
      return Math.round(bar.y - (foot.y + foot.height));
    };

    // At the top of a long list, and again after scrolling it.
    const first = await gap();
    expect(first).toBeGreaterThanOrEqual(-4);
    expect(first).toBeLessThanOrEqual(24);
    await page.mouse.move(200, 400);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    const scrolled = await gap();
    expect(scrolled).toBeGreaterThanOrEqual(-4);
    expect(scrolled).toBeLessThanOrEqual(24);
  });
}
