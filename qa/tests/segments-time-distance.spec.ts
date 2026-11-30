import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-11-18 (owner): a 10.04 km workout read "10.0 ק"מ" in the segments summary, and a 3-minute segment never said
// how far it went. The total is exact to two places, and every row carries a time column and a distance column,
// like Garmin's lap list; the planned one of the two is bold.
test.use({ storageState: authFile('noa') });

test('the km total is exact and every segment row shows both time and distance', async ({ page }) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const card = page.getByTestId('review-segments');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('review-segments-summary')).toContainText(/\d+\.\d\d ק"מ/);
  await expect(page.getByTestId('review-segments-summary')).not.toContainText(/\d+\.\d ק"מ/);

  const head = card.locator('.g-ladder-head');
  await expect(head.locator('.g-ladder-time')).toHaveText('זמן');
  await expect(head.locator('.g-ladder-dist')).toContainText('מרחק');

  const rows = card.locator('[data-testid^="review-segment-"].g-ladder-row:not(.g-ladder-head)');
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index += 1) {
    const row = rows.nth(index);
    await expect(row.locator('.g-ladder-time bdi').first()).toHaveText(/^(\d+:\d\d(\.\d)?|—)$/);
    await expect(row.locator('.g-ladder-dist bdi').first()).toHaveText(/^(\d+\.\d\d|—)$/);
  }
  // The page never scrolls sideways on the phone with the two columns.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await card.screenshot({ path: `test-results/segments-time-distance-${test.info().project.name}.png` });
});

// 2026-11-30 (owner, phone): a 12 km run's row read "12.001:20:19" — the bold time ran into the distance.
// The seed has no hour-long segment, so the widest real values are written into every row's cells.
// Every row, the header too: the text of each column keeps at least 3px from the next one, and stays in its column.
test('the widest time and distance never touch each other or the next column', async ({ page }, info) => {
  const widths = info.project.name === 'phone' ? [390, 360] : [1440];
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const card = page.getByTestId('review-segments');
  await expect(card).toBeVisible();
  await card.evaluate((root) => {
    for (const row of Array.from(root.querySelectorAll<HTMLElement>('.g-ladder-row:not(.g-ladder-head)'))) {
      row.querySelector('.g-ladder-time bdi')?.replaceChildren('1:20:19');
      row.querySelector('.g-ladder-dist bdi')?.replaceChildren('12.00');
      row.querySelector('.g-ladder-time')?.classList.add('is-lead');
      row.querySelector('.g-ladder-dist')?.classList.add('is-lead');
    }
  });
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    const clashes = await card.evaluate((root) => {
      const out: string[] = [];
      root.querySelectorAll<HTMLElement>('.g-ladder-row').forEach((row, index) => {
        const cells = Array.from(row.children).filter((cell) => /g-ladder-(time|dist|scale|pace|hr|name)\b/.test(cell.className)).map((cell) => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return { name: cell.className.split(' ')[0], text: range.getBoundingClientRect(), box: cell.getBoundingClientRect() };
        }).filter((cell) => cell.text.width > 0).sort((a, b) => a.text.left - b.text.left);
        cells.forEach((cell, i) => {
          if (cell.text.left < cell.box.left - 0.5 || cell.text.right > cell.box.right + 0.5) out.push(`row ${index}: ${cell.name} wider than its column`);
          const next = cells[i + 1];
          if (next && next.text.left - cell.text.right < 3) out.push(`row ${index}: ${cell.name} and ${next.name} ${(next.text.left - cell.text.right).toFixed(1)}px apart`);
        });
      });
      return out;
    });
    expect(clashes, `${width}px`).toEqual([]);
    // Owner's choice: on the phone the bar's header is "Target" alone (the legend names fast and slow); the desktop has all three.
    const words = await card.locator('.g-ladder-head .g-ladder-scale > span').evaluateAll((spans) =>
      spans.filter((span) => (span as HTMLElement).offsetWidth > 0).map((span) => span.textContent));
    expect(words, `${width}px`).toEqual(width < 1024 ? ['יעד'] : ['מהיר', 'יעד', 'איטי']);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${width}px`).toBeLessThanOrEqual(0);
  }
});
