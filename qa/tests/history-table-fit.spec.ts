import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-12-12: on the coach's athlete page the "previous weeks" table grew wider than its card when a week had a long
// quality code, so the long-run column was cut off; a week with two quality workouts showed only one of them.
// The columns are fixed now, every quality workout has its own chip, and a long code wraps at its joints.
test.use({ storageState: authFile('coach') });

const LONG_CODES = ['INTV·4×(1K@T+1m)+3m›4×(1K@T-15s+90sS)·~14.5KM', 'REPS·3K@T+3m›6×(200@R+200)·~12.5KM'];
const LONG_RUN = 'LONG·26K[3]:14K@E›8K@M›4K@HM';

test('the previous-weeks table stays inside its card with two long quality codes and a long run', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the table is the computer layout; the phone shows the weeks as cards');
  const noa = athlete('noa');
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}`);
  const table = page.getByTestId('history-table');
  await table.scrollIntoViewIfNeeded();
  await expect(table).toBeVisible();
  const row = page.getByTestId('history-week-row').first();
  await expect(row).toBeVisible();

  // The worst case, written into the first week: two long quality codes and a long run with a long code.
  await row.evaluate((tr, { quality, long }) => {
    const fill = (cell: Element | null, codes: string[]) => {
      if (!cell) throw new Error('week cell missing');
      const holder = document.createElement('span');
      holder.className = 'flex min-w-0 flex-col items-start gap-1.5';
      for (const code of codes) {
        const chip = document.createElement('span');
        chip.className = 'g-badge g-badge-plain g-num h-auto min-h-6 max-w-full shrink whitespace-normal rounded-lg py-1 leading-snug';
        chip.dataset.testid = 'workout-code-chip';
        const text = document.createElement('bdi');
        text.dir = 'ltr';
        text.className = 'min-w-0';
        text.textContent = code.replace(/-/g, '‑').replace(/([+›·/→])/g, '​$1');
        chip.append(text);
        holder.append(chip);
      }
      cell.replaceChildren(holder);
    };
    fill(tr.querySelector('[data-testid="history-week-quality"]'), quality);
    fill(tr.querySelector('[data-testid="history-week-long"]'), [long]);
  }, { quality: LONG_CODES, long: LONG_RUN });

  const measure = () => table.evaluate((node) => {
    const card = node.parentElement!;
    const cardBox = card.getBoundingClientRect();
    const cells = [...node.querySelectorAll('tbody tr:first-child td')].map((td) => td.getBoundingClientRect());
    const chips = [...node.querySelectorAll('tbody tr:first-child [data-testid="workout-code-chip"]')].map((chip) => {
      const cell = chip.closest('td')!.getBoundingClientRect();
      const own = chip.getBoundingClientRect();
      return own.left >= cell.left - 0.5 && own.right <= cell.right + 0.5;
    });
    return {
      tableWidth: node.scrollWidth,
      cardWidth: card.clientWidth,
      cellsInside: cells.every((cell) => cell.left >= cardBox.left - 0.5 && cell.right <= cardBox.right + 0.5),
      // The report: the card itself grew with the table and ran off the window's edge.
      cardInWindow: cardBox.left >= 0 && cardBox.right <= window.innerWidth,
      cellWidths: cells.map((cell) => Math.round(cell.width)),
      chips,
    };
  });
  // The wide screen and a laptop window (the owner's report came from a 1315 px window).
  for (const width of [1440, 1315, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await measure();
    expect(box.tableWidth, `${width}: the table is not wider than its card`).toBeLessThanOrEqual(box.cardWidth);
    expect(box.cardInWindow, `${width}: the card is inside the window`).toBe(true);
    expect(box.cellsInside, `${width}: every column of the week is inside the card`).toBe(true);
    expect(box.chips, `${width}: two quality chips and the long run, each inside its cell`).toEqual([true, true, true]);
    await table.screenshot({ path: info.outputPath(`history-table-${width}.png`) });
  }

  // A narrow window leaves the table no room for seven columns: the weeks are cards there, as on the phone.
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(table).toBeHidden();
  const card = page.locator('[data-testid="history-week"]:visible').first();
  await expect(card).toBeVisible();
  const cardBox = (await card.boundingBox())!;
  expect(cardBox.x).toBeGreaterThanOrEqual(0);
  expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(1100);
  await page.getByTestId('history-weeks').screenshot({ path: info.outputPath('history-cards-1100.png') });
});
