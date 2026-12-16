import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-12-16 (owner, phone): the runs-by-week table on the athlete page was cramped: the name squeezed into a narrow
// column beside the numbers, long codes ran out of the cell, the planned day said twice ("- Fri 27"). On the phone
// each run is now two lines: the name across the width, then the date with the numbers under their headers.
// Only opens screens: nothing is saved.
test.use({ storageState: authFile('coach') });

const who = athlete(process.env.QA_ATHLETE ?? 'noa');

test('runs by week: nothing runs out of its cell, the numbers sit under their headers', async ({ page }, info) => {
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(who.athleteId)}&tab=performance`);
  const phone = info.project.name === 'phone';
  const table = page.getByTestId(phone ? 'progress-phone-table' : 'progress-week-table');
  await expect(table).toBeVisible();
  test.skip((await table.getByTestId(phone ? 'progress-row-phone' : 'progress-row').count()) === 0, 'the QA athlete has no runs in the range');
  await table.scrollIntoViewIfNeeded();
  const spill = await table.evaluate((t) => [...t.querySelectorAll<HTMLElement>('td, th')].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent));
  expect(spill).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (phone) {
    const heads = await table.locator('thead tr').last().locator('th').evaluateAll((ths) => ths.slice(2).map((th) => th.getBoundingClientRect()));
    const cells = await table.getByTestId('progress-row-phone-values').first().locator('td').evaluateAll((tds) => tds.slice(1).map((td) => td.getBoundingClientRect()));
    heads.forEach((head, i) => expect(Math.abs(head.left - cells[i].left)).toBeLessThan(1.5));
  }
  await expect(table).not.toContainText(/ - (Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d/);
  await table.screenshot({ path: `test-results/progress-table-${info.project.name}.png` });
});
