import { expect, test, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-12 owner bug: on the board, working on one athlete low on the page, every assign flow closed onto the top
// of the board (the flow closed with a new history entry instead of one step back), so the coach scrolled down to the
// same athlete again after every workout. Only opens screens: nothing is saved. Run with --workers=1.
test.use({ storageState: authFile('coach') });

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

test('the assign flow opened from a board day closes back onto the board where the coach left it', async ({ page }, info) => {
  test.setTimeout(120_000);
  const phone = info.project.name === 'phone';
  // A short window, so the QA club's few rows are enough for the page to scroll.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: phone ? 560 : 460 });
  await page.goto('/planning/assignments');
  await page.waitForLoadState('networkidle');

  // A free day: the "+" of a table cell on the computer, the day's empty slot on the phone.
  const free = (phone ? page.getByTestId('mboard-empty') : page.locator('[data-cell-add]')).filter({ visible: true });
  await expect(free.first()).toBeVisible({ timeout: 20_000 });
  // The phone picks the day first; its bar ("שיבוץ ל־1") stays on screen while the board scrolls.
  if (phone) await free.last().click();
  // Part of the way down (not the very bottom, where a page a few pixels shorter would clamp the position).
  await page.evaluate(() => window.scrollTo(0, Math.round((document.documentElement.scrollHeight - window.innerHeight) * 0.6)));
  await expect.poll(() => scrollY(page)).toBeGreaterThan(80);
  // The app remembers the position on scroll events; give the last one a frame to land.
  await page.waitForTimeout(300);
  const before = await scrollY(page);

  if (phone) await page.getByTestId('day-pick-assign').filter({ visible: true }).click();
  else {
    // A free day that is on screen now: clicking it must not scroll the board first.
    const onScreen = await free.evaluateAll((nodes) => nodes.findIndex((node) => {
      const box = node.getBoundingClientRect();
      return box.top > 160 && box.bottom < window.innerHeight - 100;
    }));
    expect(onScreen).toBeGreaterThanOrEqual(0);
    await free.nth(onScreen).click();
  }
  await expect(page).toHaveURL(/\/planning\/assign\?/);
  await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  await page.getByTestId('assign-flow-back').filter({ visible: true }).click();

  await expect(page).toHaveURL(/\/planning\/assignments(\?|$)/, { timeout: 15_000 });
  await expect(free.first()).toBeVisible({ timeout: 20_000 });
  // Back where the coach was (the rows load after the screen opens, so the position settles a moment later).
  await expect.poll(() => scrollY(page), { timeout: 10_000 }).toBeGreaterThan(before - 12);
  expect(await scrollY(page)).toBeLessThan(before + 12);
  await page.screenshot({ path: `test-results/board-return-scroll-${info.project.name}.png` });
});
