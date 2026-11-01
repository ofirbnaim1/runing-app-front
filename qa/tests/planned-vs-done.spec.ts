import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// Athletes screen stage 3 (2026-11-01, C2): 13 weeks of planned against done kilometres, one call for the range.
// The athlete page (both sides) has the card; a tapped week reads its kilometres. The phone peek shows the same
// 13 bar pairs at the trend's height and still opens without scrolling. Only opens screens: nothing is saved.
test.use({ storageState: authFile('coach') });

const noa = athlete('noa');

test('the athlete page: 13 week bars, one plan-vs-actual call, a tapped week reads its kilometres', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (url.includes('/plan-vs-actual') || /\/athletes\/[^/]+\/weekly-summary\?weekStart=/.test(url)) calls.push(url);
  });
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}&tab=performance`);
  const card = page.getByTestId('planned-vs-done');
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading', { name: 'מתוכנן מול בוצע · 13 שבועות' })).toBeVisible();
  const weeks = card.getByTestId('planned-vs-done-week');
  await expect(card.getByRole('status')).toHaveCount(0);
  test.skip((await weeks.count()) === 0, 'the QA athlete has no planned or done kilometres in these 13 weeks');
  await expect(weeks).toHaveCount(13);
  expect(calls.filter((url) => url.includes('/plan-vs-actual')).length).toBe(1);
  expect(calls.filter((url) => url.includes('/weekly-summary?weekStart=')).length).toBeLessThanOrEqual(2);
  await weeks.last().click();
  await expect(weeks.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByTestId('planned-vs-done-line')).toContainText('השבוע עד כה: תוכננו');
  await weeks.last().click();
  await expect(weeks.last()).toHaveAttribute('aria-pressed', 'false');
  await page.screenshot({ path: `test-results/planned-vs-done-${test.info().project.name}.png` });
});

test('phone: the peek shows the 13 week bars and opens without scrolling', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the peek is the phone roster');
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  await page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${noa.name}`) }).first().click();
  const peek = page.getByTestId('athlete-peek');
  const chart = peek.getByTestId('peek-planned-vs-done');
  await expect(chart).toBeVisible();
  await expect(chart.getByTestId('planned-vs-done-week')).toHaveCount(13);
  await chart.getByTestId('planned-vs-done-week').last().click();
  await expect(chart.getByTestId('planned-vs-done-line')).toContainText('השבוע עד כה');
  const scrolls = await peek.evaluate((sheet) => {
    const body = sheet.querySelector('.g-peek-body')?.closest('[data-vaul-drawer], [role="dialog"]') ?? sheet;
    return [...body.querySelectorAll<HTMLElement>('*')].some((el) => el.scrollHeight > el.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(el).overflowY));
  });
  expect(scrolls).toBe(false);
  await page.screenshot({ path: 'test-results/planned-vs-done-peek.png' });
});
