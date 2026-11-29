import { expect, test, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-29: a bell beside every athlete's name on the coach roster: on (green), partly on (yellow,
// a switch turned off) or off (red, no device). The push-status answer is faked here so all three states
// show whatever the test accounts did; nothing is saved.
test.use({ storageState: authFile('coach') });

async function fakePushStatus(page: Page) {
  await page.route('**/api/coach/athletes/push-status', async (route) => {
    // Wait for the roster to draw, then answer for every athlete on the screen, cycling the three states.
    await page.waitForTimeout(2500);
    const ids = await page.evaluate(() => {
      const fromTiles = [...document.querySelectorAll('[data-athlete-tile]')].map((el) => el.getAttribute('data-athlete-tile') ?? '');
      const fromLinks = [...document.querySelectorAll('a[href*="athleteId="]')].map((el) => new URL((el as HTMLAnchorElement).href).searchParams.get('athleteId') ?? '');
      return [...new Set([...fromTiles, ...fromLinks].filter(Boolean))];
    });
    const states = ['on', 'partial', 'off'] as const;
    const body = ids.map((athleteId, index) => {
      const status = states[index % 3];
      return {
        athleteId,
        status,
        devices: status === 'off' ? [] : [{ label: 'iPhone', updatedAt: '2026-11-25T10:00:00Z' }],
        disabledPreferences: status === 'partial' ? ['tomorrowReminder'] : [],
      };
    });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

test('a bell with the notifications state beside each athlete name', async ({ page }, info) => {
  test.setTimeout(60_000);
  await fakePushStatus(page);
  // The status call fires on mount, before the roster draws: reload once so the faked answer sees the ids.
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  await page.reload();
  await page.waitForLoadState('networkidle');
  const bells = page.getByTestId('push-bell').filter({ visible: true });
  await expect(bells.first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-testid="push-bell"][data-status="off"]').filter({ visible: true }).first()).toHaveAttribute('aria-label', /התראות כבויות · אין מכשיר רשום/);
  await expect(page.locator('[data-testid="push-bell"][data-status="partial"]').filter({ visible: true }).first()).toHaveAttribute('aria-label', /כבוי: תזכורת לאימון מחר/);
  // The bell never pushes the page sideways.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/athletes-push-bell-${info.project.name}.png` });
  if (info.project.name === 'phone') {
    await page.locator('[data-athlete-tile] button').first().click();
    await expect(page.getByTestId('athlete-peek').getByTestId('peek-push')).toBeVisible();
    await page.screenshot({ path: 'test-results/athletes-push-bell-peek.png' });
  }
});
