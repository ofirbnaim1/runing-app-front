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

// 2026-12-10 (owner request): the docked keypad covers the goal-time row, so its average-pace hint was hidden while
// typing. The keypad's reserved line now shows the pace live, without moving a key.
test('the keypad shows the average pace of the goal time as it is typed', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone' && info.project.name !== 'desktop', 'phone and computer');
  const { sheet, field } = await openGoalTime(page);
  await sheet.getByTestId('calendar-event-name').getByRole('textbox').fill('מרתון טבריה');
  if (info.project.name === 'phone') await field.tap();
  else await sheet.getByRole('button', { name: /^בחירת זמן מטרה/ }).click();
  const pad = sheet.getByTestId('duration-picker');
  await expect(pad).toBeVisible();
  const key1 = pad.getByRole('button', { name: '1', exact: true });
  const before = await key1.boundingBox();
  await expect(pad.getByTestId('duration-picker-note')).toHaveCount(0);
  for (const key of ['2', '3', '4', '0', '0']) await pad.getByRole('button', { name: key, exact: true }).click();
  await expect(field).toHaveValue('2:34:00');
  await expect(pad.getByTestId('duration-picker-note')).toContainText('3:39');
  // Phone: the docked keys sit still while the line fills. Computer: the pad hangs under the row, whose header pace may wrap.
  if (info.project.name === 'phone') expect((await key1.boundingBox())?.y).toBe(before?.y);
  await page.screenshot({ path: `test-results/goal-time-pace-${info.project.name}.png` });
  // The keypad closed, the open row keeps the pace under the field (not in its header, where it broke the time).
  await pad.getByRole('button', { name: /אישור/ }).click();
  await expect(sheet.getByTestId('duration-field-note')).toContainText('3:39');
  await expect(sheet.getByRole('button', { name: /זמן מטרה/ }).first()).not.toContainText('3:39');
  await page.screenshot({ path: `test-results/goal-time-pace-${info.project.name}-closed.png` });
});

// 2026-11-04 (recurring owner bug): with the keypad open, a tap on another row "did not respond" or "pressed
// something else". Closing on pointerdown collapsed the list under the finger before pointerup. A real finger
// tap has a gap between touchstart and touchend; Playwright's tap() has none, so this test holds the finger.
test('phone: a held finger tap on another row while the keypad is open reaches that row, and the keys sit still', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'phone', 'touch only');
  const { sheet, field } = await openGoalTime(page);
  const cdp = await context.newCDPSession(page);
  const fingerTap = async (box: { x: number; y: number; width: number; height: number }) => {
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(90);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await fingerTap((await field.boundingBox())!);
  const pad = sheet.getByTestId('duration-picker');
  await expect(pad).toBeVisible();
  // The keys do not travel after opening (no smooth scroll, docked in the sheet tray).
  const key1 = pad.getByRole('button', { name: '1', exact: true });
  const first = await key1.boundingBox();
  await page.waitForTimeout(400);
  expect((await key1.boundingBox())?.y).toBe(first?.y);
  expect(await pad.getAttribute('data-docked')).toBe('true');
  for (const key of ['4', '5', '3', '0']) await fingerTap((await pad.getByRole('button', { name: key, exact: true }).boundingBox())!);
  await expect(field).toHaveValue('0:45:30');
  // A held tap on the distance row (above the field, inside the scrolling body) opens that row.
  // The docked pad covers the lower part of the sheet, so the row is brought above the pad first.
  const distance = sheet.getByTestId('calendar-event-distance').getByRole('button').first();
  await distance.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(150);
  const before = await distance.boundingBox();
  expect(before!.y + before!.height).toBeLessThan((await pad.boundingBox())!.y);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: before!.x + before!.width / 2, y: before!.y + before!.height / 2 }] });
  await page.waitForTimeout(90);
  expect((await distance.boundingBox())?.y).toBe(before?.y);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(sheet.getByTestId('calendar-event-distance')).toHaveAttribute('data-open', 'true');
  await expect(pad).toBeHidden();
  // The goal-time row folded (another row opened) and kept its value.
  await expect(sheet.getByRole('button', { name: /זמן מטרה/ }).first()).toContainText('0:45:30');
});
