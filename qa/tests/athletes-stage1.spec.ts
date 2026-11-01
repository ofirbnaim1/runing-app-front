import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// Athletes screen cleanup (2026-11-01, stage 1 of the approved redesign): one word "לטיפול", no refresh buttons, a
// "בהפסקה" filter instead of the Garmin chip, payments a tab on both sides (no header ⋯ on the phone), no hint or
// "טופל" lines, the row ⋯ holds the peek's actions, the peek keeps only its actions and the way to the athlete.
// Only opens screens and menus: nothing is saved.
test.use({ storageState: authFile('coach') });

const noa = athlete('noa');

test('the roster header: "לטיפול", payments tab, no refresh, no Garmin chip, no hint', async ({ page }) => {
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  const main = page.locator('.app-screen').first();
  await expect(main.getByRole('radio', { name: 'תשלומים' })).toBeVisible();
  await expect(main.getByRole('radio', { name: 'סגל', exact: true })).toBeVisible();
  await expect(page.getByTestId('athletes-more')).toHaveCount(0);
  await expect(page.getByTestId('athletes-health-declarations-link')).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'רענון' })).toHaveCount(0);
  await expect(main.getByRole('button', { name: /^Garmin/ })).toHaveCount(0);
  await expect(main.getByText('דורשים תשומת לב')).toHaveCount(0);
  await expect(main.getByText(/לחיצה ארוכה|Press and hold/)).toHaveCount(0);
  await expect(main.locator('[data-handled]')).toHaveCount(0);
  await expect(main.getByRole('button', { name: /^לטיפול/ }).filter({ visible: true }).first()).toBeVisible();
});

test('desktop: the row ⋯ holds the peek actions, then edit and delete', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the row menu is the computer table');
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  await page.locator('tr', { hasText: noa.name }).first().locator('[aria-haspopup="menu"]').last().click();
  const items = page.getByRole('menuitem');
  await expect(items.first()).toBeVisible();
  const labels = (await items.allInnerTexts()).map((text) => text.trim());
  expect(labels).toEqual(['הודעה', 'שיבוץ', 'סטטוס', 'חיזוי', 'עריכה', 'מחיקה']);
});

test('phone: the peek has its actions and the way to the athlete, without edit, select or delete', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the peek is the phone roster');
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  await page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${noa.name}`) }).first().click();
  const peek = page.getByTestId('athlete-peek');
  await expect(peek).toBeVisible();
  for (const action of ['שיבוץ', 'סטטוס', 'חיזוי']) await expect(peek.getByRole('button', { name: action, exact: true })).toBeVisible();
  await expect(peek.getByRole('link', { name: 'הודעה' })).toBeVisible();
  await expect(peek.getByRole('link', { name: 'פתיחת הספורטאי/ת' })).toBeVisible();
  for (const gone of ['עריכה', 'בחירה', 'מחיקה']) await expect(peek.getByRole('button', { name: gone, exact: true })).toHaveCount(0);
});

test('desktop: a reason chip opens what needs handling, and back returns to the roster', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the phone tile opens the peek, whose chip is the same link');
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  const chips = page.locator('table [data-testid="reason-chip-link"]').filter({ visible: true });
  test.skip((await chips.count()) === 0, 'no athlete has a reason in the QA club right now');
  const chip = chips.first();
  if ((await chip.evaluate((el) => el.tagName)) === 'BUTTON') {
    await chip.click();
    await page.getByRole('menuitem').first().click();
  } else {
    await chip.click();
  }
  await expect(page).not.toHaveURL(/\/planning\/athletes(\?|$)/);
  await page.goBack();
  await expect(page).toHaveURL(/\/planning\/athletes/);
});
