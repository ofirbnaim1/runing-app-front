import { test, expect, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// The computer's side drawer sits beside the page, never over its text (owner 2026-11-28: a card opened at the side
// lay on the text of the screen behind it). Under 1200px there is no room for both: it opens over a scrim.
test.use({ storageState: authFile('coach') });

/** How many visible texts of the page lie under the drawer. */
async function textsUnderDrawer(page: Page): Promise<number> {
  return page.evaluate(() => {
    const drawer = document.querySelector('[data-sheet="side"]')!;
    const walker = document.createTreeWalker(document.querySelector('.g-shell')!, NodeFilter.SHOW_TEXT);
    let covered = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (!box.width || box.bottom < 0 || box.top > innerHeight) continue;
      // The start edge of the text (the right one, in Hebrew): a line cut by its own scrolling box never counts.
      const at = document.elementFromPoint(Math.min(innerWidth - 1, box.right - 2), box.top + box.height / 2);
      if (at && drawer.contains(at)) covered += 1;
    }
    return covered;
  });
}

const DRAWERS = [
  { name: 'Library quick look', path: '/planning/templates', open: '[data-testid="lr-row"]', drawer: 'library-quick-look' },
  { name: 'week proposal athlete', path: '/planning/proposal', open: '[data-testid="proposal-table"] tbody tr td:nth-child(3)', drawer: 'proposal-side' },
  { name: 'athlete peek', path: '/planning/athletes', open: '[data-athlete-row] td:nth-child(4)', drawer: 'athlete-peek' },
  { name: 'board workout card', path: '/planning/assignments', open: '[data-testid="coach-board"] button[data-edge]', drawer: 'board-workout-card' },
];

for (const item of DRAWERS) {
  test(`computer: the ${item.name} drawer sits beside the page, not over it`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the phone opens a bottom sheet');
    await page.goto(item.path);
    await page.locator(item.open).first().click();
    const drawer = page.getByTestId(item.drawer);
    await expect(drawer).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-side-sheet', '');

    // The page ends before the drawer starts, and no text of the page is under it.
    await expect.poll(async () => {
      const shell = (await page.locator('.g-shell-main').boundingBox())!;
      const box = (await drawer.boundingBox())!;
      return shell.x >= box.x + box.width;
    }).toBe(true);
    expect(await textsUnderDrawer(page)).toBe(0);
    await expect(page.locator('.g-side-scrim')).toBeHidden();

    // Closing gives the page its width back.
    await page.getByTestId(`${item.drawer}-close`).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-side-sheet', '');
  });
}

test('computer: with a workout card docked the board keeps all seven days and the Library column steps aside', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'computer layout');
  await page.goto('/planning/assignments');
  await page.locator('[data-testid="coach-board"] button[data-edge]').first().click();
  await expect(page.getByTestId('board-workout-card')).toBeVisible();
  await expect(page.locator('[data-board-library]')).toBeHidden();
  const drawer = (await page.getByTestId('board-workout-card').boundingBox())!;
  const lastDay = (await page.locator('[data-testid="coach-board"] thead th').last().boundingBox())!;
  expect(lastDay.x).toBeGreaterThanOrEqual(drawer.x + drawer.width);
});

test('narrow computer window: the drawer opens over a scrim, and a click on the scrim closes it', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'computer layout');
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto('/planning/templates');
  await page.locator('[data-testid="lr-row"]').first().click();
  await expect(page.getByTestId('library-quick-look')).toBeVisible();
  const scrim = page.locator('.g-side-scrim');
  await expect(scrim).toBeVisible();
  await scrim.click({ position: { x: 900, y: 400 } });
  await expect(page.getByTestId('library-quick-look')).toBeHidden();
});

test('computer: a menu keeps a margin from the edge of the window', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'computer layout');
  await page.goto('/planning/templates');
  await page.getByTestId('library-menu').filter({ visible: true }).first().click();
  const menu = (await page.getByRole('menu').boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(12);
});
