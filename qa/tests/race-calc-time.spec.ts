import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-11: the calculator's reference time was a bare text input: the colon had to be typed by hand, a format
// hint ("דד:שש או ש:דד:שש") sat under it and the phone opened the system keyboard. It is the app's time field now,
// like the goal time everywhere else. Only opens the screen: nothing is saved.
test.use({ storageState: authFile('coach') });

test('reference time: digits fill from the right, no colon and no format hint', async ({ page }, info) => {
  await page.goto('/planning/race-calculator');
  await page.waitForLoadState('networkidle');
  const card = page.locator('section[aria-labelledby="rc-who"]').first();
  await expect(card).toBeVisible();
  await expect(card.getByText(/דד:שש/)).toHaveCount(0);
  const field = card.getByRole('textbox', { name: 'זמן' });

  if (info.project.name === 'phone') {
    await field.tap();
    const pad = page.getByTestId('duration-picker');
    await expect(pad).toBeVisible();
    for (const key of ['4', '4', '0', '0']) await pad.getByRole('button', { name: key, exact: true }).tap();
    await expect(field).toHaveValue('0:44:00');
    await page.screenshot({ path: `test-results/race-calc-time-${info.project.name}-keypad.png` });
    await pad.getByRole('button', { name: /אישור/ }).tap();
  } else {
    await field.click();
    await page.keyboard.type('4400');
    await expect(field).toHaveValue('0:44:00');
  }
  await card.screenshot({ path: `test-results/race-calc-time-${info.project.name}.png` });
  // Side by side (computer), the two fields of the card share a top and a height.
  const select = card.locator('#rc-distance');
  const [a, b] = [await select.boundingBox(), await field.boundingBox()];
  if (a && b && Math.abs(a.y - b.y) < 12) {
    expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
  }
});
