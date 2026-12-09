import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-09: beside the ring the roster read "ק"מ 15 / 11" — the Hebrew line flipped "11 / 15", so a coach read
// the target out of the done amount. "done / target" is now one left-to-right run: the done number sits left of
// the target on screen, on the phone list, in the phone peek and in the computer table. Only opens screens.
test.use({ storageState: authFile('coach') });

/** x of the first and the last number inside the element, in screen order. */
async function numbersLeftToRight(locator: import('@playwright/test').Locator): Promise<number[]> {
  return locator.evaluate((element) => {
    const found: Array<{ x: number; value: number }> = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      for (const match of text.matchAll(/\d+(?:\.\d+)?/g)) {
        const range = document.createRange();
        range.setStart(node, match.index ?? 0);
        range.setEnd(node, (match.index ?? 0) + match[0].length);
        found.push({ x: range.getBoundingClientRect().left, value: Number(match[0]) });
      }
    }
    return found.sort((a, b) => a.x - b.x).map((item) => item.value);
  });
}

test('phone list: "done / target" reads done first (left), then the target', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the list rows are the phone roster');
  await page.addInitScript(() => localStorage.setItem('rc.athletes.mobileView', 'list'));
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  const lines = page.locator('.g-athlete-line .g-tile-target').filter({ hasText: '/' });
  await expect(lines.first()).toBeVisible();
  const count = await lines.count();
  for (let i = 0; i < count; i += 1) {
    const text = (await lines.nth(i).textContent()) ?? '';
    expect(text).toMatch(/^⁦\d+(\.\d)? \/ \d+(\.\d)?(m)?⁩/);
    const done = Number(text.replace('⁦', '').split(' / ')[0]);
    expect((await numbersLeftToRight(lines.nth(i)))[0]).toBe(done);
  }
  await page.screenshot({ path: 'test-results/athletes-km-order-phone.png' });
});

test('computer table: the done number is left of the target', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the table is the computer roster');
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  const cells = page.getByTestId('roster-week-cell').filter({ hasText: '/' });
  await expect(cells.first()).toBeVisible();
  const first = cells.first().locator('span').first();
  const done = Number(((await first.locator('b').textContent()) ?? '').trim());
  const order = await numbersLeftToRight(first);
  expect(order[0]).toBe(done);
  await page.screenshot({ path: 'test-results/athletes-km-order-desktop.png' });
});
