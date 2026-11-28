import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// Owner 2026-11-28: wherever the builder asks for time or distance the lap button is a choice too (warm-up and
// cool-down included), and the warm-up's Strides are 4, 3 or 2, picked with one tap.
test.use({ storageState: authFile('coach') });

test('builder: the warm-up can be open, and its Strides are 4, 3, 2 or none', async ({ page }, info) => {
  await page.goto('/planning/templates');
  await page.getByTestId('library-new-workout').filter({ visible: true }).first().click();
  const builder = page.getByTestId('block-builder');
  await expect(builder).toBeVisible();
  const warmup = builder.locator('.g-bb-row').first();
  if ((await warmup.locator('.g-bb-row-btn').getAttribute('aria-expanded')) !== 'true') await warmup.locator('.g-bb-row-btn').click();
  const editor = page.getByTestId('bb-editor').filter({ visible: true }).first();

  const strides = editor.getByRole('radiogroup', { name: 'Strides בסוף החימום' });
  await expect(strides.getByRole('radio')).toHaveText(["4×100 מ'", "3×100 מ'", "2×100 מ'", 'ללא Strides']);
  await strides.getByRole('radio', { name: "3×100 מ'" }).click();
  await expect(warmup.locator('.g-bb-row-sum')).toContainText("Strides 3×100 מ'");

  await editor.getByRole('radiogroup', { name: 'אורך' }).getByRole('radio', { name: 'פתוח · הקפה' }).click();
  await expect(warmup.locator('.g-bb-row-sum')).toContainText('פתוח · הקפה');
  await strides.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('builder-warmup-open-3-strides.png') });

  // The cool-down offers the lap button as well.
  await builder.locator('.g-bb-row').last().locator('.g-bb-row-btn').click();
  await expect(page.getByTestId('bb-editor').filter({ visible: true }).first().getByRole('radio', { name: 'פתוח · הקפה' })).toBeVisible();
});
