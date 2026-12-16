import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-12-16 (owner, phone): the runs-by-week table on the athlete page "does not look good on the phone". He chose
// option B: no table on the phone. A band per week (sticky under the top bar), a card per quality run with its main
// part in three big tiles and the whole run under them, the rest folded into one line per week.
// Only opens screens: nothing is saved.
test.use({ storageState: authFile('coach') });

const who = athlete(process.env.QA_ATHLETE ?? 'noa');

test('runs by week: phone list of cards, computer table, nothing spills', async ({ page }, info) => {
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(who.athleteId)}&tab=performance`);
  const card = page.getByTestId('progress-runs');
  await page.waitForLoadState('networkidle');
  test.skip(!(await card.isVisible()), 'the QA athlete has no runs in the range');
  const phone = info.project.name === 'phone';
  if (phone) {
    await expect(card.getByTestId('progress-phone-list')).toBeVisible();
    await expect(card.locator('table:visible')).toHaveCount(0);
    // The week band sticks under the top bar: no ancestor may clip or scroll it.
    const clipping = await card.getByTestId('progress-phone-list').evaluate((list) => {
      const out: string[] = [];
      for (let el = list.parentElement; el && el !== document.body; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.overflowY !== 'visible' || style.overflowX === 'hidden') out.push(`${el.tagName}.${el.className}`.slice(0, 80));
      }
      return out;
    });
    expect(clipping).toEqual([]);
  } else {
    await expect(card.getByTestId('progress-week-table')).toBeVisible();
  }
  const spill = await card.evaluate((root) => [...root.querySelectorAll<HTMLElement>('*')]
    .filter((el) => el.offsetParent && el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible')
    .map((el) => el.textContent));
  expect(spill).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(card).not.toContainText(/ - (Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d/);
  await card.screenshot({ path: `test-results/progress-runs-${info.project.name}.png` });
});
