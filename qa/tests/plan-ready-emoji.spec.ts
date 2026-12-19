import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-19 (owner): "תוסיף לי אייקונים בחלון של תכנית האימונים מוכנה". The message box has the chat's emoji
// picker in its corner; a pick goes in at the cursor. Opens the window only: nothing is sent.
test.use({ storageState: authFile('coach') });

test('the plan-ready message box takes an emoji from its picker', async ({ page }, info) => {
  await page.goto('/planning/assignments');
  await page.waitForLoadState('networkidle');
  const direct = page.getByTestId('plan-ready-button');
  if (await direct.isVisible()) await direct.click();
  else {
    await page.getByTestId('board-more-menu').filter({ visible: true }).first().click();
    await page.getByRole('menuitem', { name: 'התכנית מוכנה' }).click();
  }
  const dialog = page.getByTestId('plan-ready-composer');
  await expect(dialog).toBeVisible();

  const note = dialog.getByTestId('plan-ready-note');
  await note.fill('תכנית האימונים לשבוע הבא מוכנה! ');
  await dialog.getByTestId('plan-ready-note-emoji').click();
  const picker = dialog.getByTestId('emoji-picker');
  await expect(picker).toBeVisible();
  await page.screenshot({ path: info.outputPath(`plan-ready-emoji-${info.project.name}.png`) });
  await picker.getByRole('button', { name: '🔥' }).click();
  await expect(note).toHaveValue('תכנית האימונים לשבוע הבא מוכנה! 🔥');

  // The picker stays open for a second pick (like the chat); Escape closes it only, the window stays open.
  await expect(picker).toBeVisible();
  await picker.getByRole('button', { name: '💪' }).click();
  await expect(note).toHaveValue('תכנית האימונים לשבוע הבא מוכנה! 🔥💪');
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(dialog).toBeVisible();
});
