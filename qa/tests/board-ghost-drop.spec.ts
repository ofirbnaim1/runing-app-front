import { expect, test, type Locator, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// Dragging a week-proposal run (a ghost) on the board (owner 2026-12-05, "a drop on a day with a run adds, never
// refuses"): dropped on a day that already holds a proposed run it is added beside it; dropped right on that run the
// two become one run with both lengths. It used to answer "היום הזה לא פנוי לריצה". Nothing is written: the ghosts
// live in the coach's draft until approved. Computer only (a mouse drag). Run with --workers=1.
test.use({ storageState: authFile('coach') });
test.describe.configure({ mode: 'serial' });

const easyGhosts = (page: Page) => page.locator('[data-board-ghost*=":easy:"]');
const kmOf = async (ghost: Locator) => Number((/קל · (\d+)/.exec(await ghost.innerText()) ?? [])[1] ?? NaN);
const cellOf = (ghost: Locator) => ghost.locator('xpath=ancestor::*[@data-board-cell][1]');

/** The board two weeks ahead with the week proposal shown. */
async function openWeek(page: Page) {
  await page.goto('/planning/assignments');
  await page.waitForLoadState('networkidle');
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'השבוע הבא' }).first().click();
    await page.waitForLoadState('networkidle');
  }
  const show = page.getByRole('button', { name: 'הצגת הצעות' });
  if (await show.count()) await show.first().click();
  await expect(easyGhosts(page).first()).toBeAttached({ timeout: 20_000 });
}

/** Two easy ghosts of one athlete on two different days: [dragged, target]. */
async function pair(page: Page): Promise<[Locator, Locator]> {
  const ids = await easyGhosts(page).evaluateAll((nodes) => nodes.map((node) => ({
    id: node.getAttribute('data-board-ghost') ?? '',
    cell: node.closest('[data-board-cell]')?.getAttribute('data-board-cell') ?? '',
  })));
  for (const a of ids) {
    const athlete = a.cell.split('|')[0];
    const b = ids.find((other) => other.cell !== a.cell && other.cell.split('|')[0] === athlete);
    // A ghost id names the day and slot, not the athlete: the cell scopes it.
    const at = (g: { id: string; cell: string }) => page.locator(`[data-board-cell="${g.cell}"] [data-board-ghost="${g.id}"]`);
    if (b) return [at(a), at(b)];
  }
  throw new Error('no athlete with two easy proposed runs on two days this week');
}

async function drag(page: Page, from: Locator, to: { x: number; y: number }) {
  const box = (await from.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 6, box.y + box.height / 2 + 6, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.move(to.x, to.y);
}

test('a proposed run dropped on a day with another proposed run is added beside it', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a mouse drag: the computer board only');
  test.setTimeout(120_000);
  await openWeek(page);
  const [dragged, target] = await pair(page);
  const fromCell = await cellOf(dragged).getAttribute('data-board-cell');
  const toCell = cellOf(target);
  const toKey = await toCell.getAttribute('data-board-cell');
  await toCell.scrollIntoViewIfNeeded();
  const box = (await toCell.boundingBox())!;
  // The empty part of the day, under the run that is already there.
  await drag(page, dragged, { x: box.x + box.width / 2, y: box.y + box.height - 6 });
  await expect(page.getByText(/^העברה ל/).first(), 'the drag tooltip should offer the move, not refuse it').toBeVisible();
  await page.mouse.up();
  await expect(page.getByText('היום הזה לא פנוי לריצה')).toHaveCount(0);
  await expect(page.locator(`[data-board-cell="${toKey}"] [data-board-ghost]`)).toHaveCount(2);
  await expect(page.locator(`[data-board-cell="${fromCell}"] [data-board-ghost*=":easy:"]`)).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('ghost-added.png') });
});

test('a proposed run dropped right on another proposed run makes one run of both lengths', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a mouse drag: the computer board only');
  test.setTimeout(120_000);
  await openWeek(page);
  const [dragged, target] = await pair(page);
  const sum = (await kmOf(dragged)) + (await kmOf(target));
  const toKey = await cellOf(target).getAttribute('data-board-cell');
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  await drag(page, dragged, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await expect(page.getByText('איחוד לריצה אחת').first()).toBeVisible();
  await page.mouse.up();
  const merged = page.locator(`[data-board-cell="${toKey}"] [data-board-ghost]`);
  await expect(merged).toHaveCount(1);
  await expect(merged.first()).toContainText(`קל · ${sum}`);
  await page.screenshot({ path: info.outputPath('ghost-merged.png') });
});
