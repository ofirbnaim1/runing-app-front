import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// Athletes screen stage 2 (2026-11-01, the approved redesign): the computer's columns read ספורטאי/ת (group under the
// name) · השבוע ("14 / 50 km" over 7 days, a green check per done day, the week arrows in its header) · הבא (gray "לא מתוכנן" when empty) · לטיפול ·
// יעד קרוב; the phone's peek shows "הבא"; the filters live in the link, so back from an athlete keeps them.
// Only opens screens: nothing is saved.
test.use({ storageState: authFile('coach') });

const noa = athlete('noa');

test('desktop: the default columns, the week arrows in the "השבוע" header, a next workout or "לא מתוכנן"', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the table is the computer roster');
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  const headers = (await page.locator('table.g-roster-table thead th').allInnerTexts()).map((text) => text.trim().split(/\n/)[0].trim()).filter(Boolean);
  // 2026-11-08: "מגמה" removed, and "לטיפול" carries no goal (race / taper lines belong to "יעד קרוב").
  expect(headers.slice(0, 5)).toEqual(['ספורטאי/ת', 'השבוע', 'הבא', 'לטיפול', 'יעד קרוב']);
  await expect(page.getByTestId('roster-trend')).toHaveCount(0);
  const reasonIndex = await page.locator('table.g-roster-table thead th').evaluateAll((ths) => ths.findIndex((th) => (th.textContent ?? '').trim().startsWith('לטיפול')));
  expect(reasonIndex).toBeGreaterThan(0);
  const reasonTexts = await page.locator(`table.g-roster-table tbody tr td:nth-child(${reasonIndex + 1})`).allInnerTexts();
  for (const text of reasonTexts) expect(text).not.toMatch(/בעוד \d+ ימים|ירידת עומס לפני מירוץ|מירוץ קרוב/);
  await expect(page.getByTestId('roster-week-header').getByRole('button', { name: 'השבוע הקודם' })).toBeVisible();
  const row = page.locator('tr', { hasText: noa.name }).first();
  await expect(row.getByTestId('roster-next')).toBeVisible();
  await expect(row.getByTestId('roster-next')).not.toHaveText('');
  await expect(row.getByTestId('roster-week-cell').or(row.locator('td').nth(2)).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/athletes-stage2-desktop.png' });
});

test('phone: the peek shows the week tiles', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the peek is the phone roster');
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  await page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${noa.name}`) }).first().click();
  const tiles = page.getByTestId('athlete-peek').getByTestId('peek-tiles');
  await expect(tiles).toBeVisible();
  // Owner, 2026-12-18: threshold pace, the 70% HR range, easy pace and last run (no done / pace-in-range / VDOT).
  await expect(tiles.locator('.t-caption')).toHaveText(['קצב סף', 'טווח דופק 70%', 'קצב קל', 'ריצה אחרונה']);
});

test('the filters live in the link, and back from an athlete keeps them', async ({ page }, info) => {
  test.setTimeout(90_000);
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  const search = page.locator('.app-screen input[type="search"]').filter({ visible: true }).first();
  await search.fill(noa.name);
  await expect(page).toHaveURL(/[?&]q=/);
  if (info.project.name === 'desktop') {
    await page.locator('tr', { hasText: noa.name }).first().getByRole('link', { name: new RegExp(noa.name) }).click();
  } else {
    await page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${noa.name}`) }).first().click();
    await page.getByTestId('athlete-peek').getByRole('link', { name: 'פתיחת הספורטאי/ת' }).click();
  }
  await expect(page).toHaveURL(/\/planning\/athlete-view\?/);
  await page.goBack();
  await expect(page).toHaveURL(/\/planning\/athletes\?.*q=/);
  await expect(page.locator('.app-screen input[type="search"]').filter({ visible: true }).first()).toHaveValue(noa.name);
});
