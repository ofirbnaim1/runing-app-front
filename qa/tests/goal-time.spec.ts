import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-01: the goal-time wheels jumped, fought the sheet drag and were slow to reach 1:45:00.
// Now a timer keypad (phone) and a typed field with arrows (computer). Opens the add-goal sheet only: nothing is saved.
test.use({ storageState: authFile('noa') });

async function openGoalTime(page: import('@playwright/test').Page) {
  await page.goto('/me');
  await page.getByTestId('me-edit-goals').click();
  await page.getByTestId('goals-manage-add').click();
  const sheet = page.getByTestId('calendar-event-dialog');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: /זמן מטרה/ }).first().click();
  const field = sheet.getByRole('textbox', { name: /זמן מטרה/ });
  await expect(field).toBeVisible();
  return { sheet, field };
}

test('phone: the keypad fills digits from the right and refuses 75 minutes', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the keypad opens on touch');
  const { sheet, field } = await openGoalTime(page);
  await field.tap();
  const pad = sheet.getByTestId('duration-picker');
  await expect(pad).toBeVisible();
  await expect(sheet.getByRole('listbox')).toHaveCount(0);
  for (const key of ['4', '5', '3', '0']) await pad.getByRole('button', { name: key, exact: true }).tap();
  await expect(field).toHaveValue('0:45:30');
  await pad.getByRole('button', { name: 'מחיקת ספרה' }).tap();
  await expect(field).toHaveValue('0:04:53');
  for (let i = 0; i < 3; i += 1) await pad.getByRole('button', { name: 'מחיקת ספרה' }).tap();
  await expect(field).toHaveValue('');
  // 2026-11-01: on the way to 7500 the time reads 0:00:75 for a moment; its message must not move the keys (⌫ hit 9).
  const backKey = pad.getByRole('button', { name: 'מחיקת ספרה' });
  const before = await backKey.boundingBox();
  for (const key of ['7', '5']) await pad.getByRole('button', { name: key, exact: true }).tap();
  await expect(field).toHaveValue('0:00:75');
  expect((await backKey.boundingBox())?.y).toBe(before?.y);
  for (const key of ['0', '0']) await pad.getByRole('button', { name: key, exact: true }).tap();
  expect((await backKey.boundingBox())?.y).toBe(before?.y);
  await expect(field).toHaveValue('0:75:00');
  await expect(pad.getByRole('button', { name: /אישור/ })).toBeDisabled();
  await expect(sheet.getByText('דקות ושניות עד 59')).toBeVisible();
  await page.screenshot({ path: 'test-results/goal-time-keypad-phone.png' });
});

test('computer: typing 14500 reads 1:45:00 and the arrows change the minutes', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'typing and arrows are the computer way');
  const { field } = await openGoalTime(page);
  await field.click();
  await page.keyboard.type('14500');
  await expect(field).toHaveValue('1:45:00');
  await field.evaluate((el: HTMLInputElement) => el.setSelectionRange(3, 3));
  await page.keyboard.press('ArrowUp');
  await expect(field).toHaveValue('1:46:00');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(field).toHaveValue('1:36:00');
  await page.screenshot({ path: 'test-results/goal-time-keypad-desktop.png' });
});
