import { expect, test } from '@playwright/test';
import { authFile, RUN_UNPLANNED } from './qa-env';

// 2026-12-13: in "איך היה?" the athlete switched "Something hurts" on, the sheet grew, but it stayed at its top, so only
// the upper half of the body map showed under the fold. Switching pain on now scrolls the sheet to the body map.
test.use({ storageState: authFile('noa') });

test('switching pain on brings the whole body map into view', async ({ page }) => {
  await page.goto(`/workout/${RUN_UNPLANNED}`);
  await page.getByTestId('athlete-feedback-chip-button').first().click();
  const sheet = page.getByTestId('athlete-feedback-sheet');
  await expect(sheet).toBeVisible();
  const toggle = sheet.getByTestId('pain-switch');
  if ((await toggle.getAttribute('aria-checked')) === 'true') {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
  }
  await toggle.click();
  const map = sheet.getByTestId('body-map');
  await expect(map).toBeVisible();
  // The whole map (both figures on desktop, the chosen one on the phone) sits inside the sheet's visible body.
  // On desktop the two figures also stand side by side: stacked they were 900px tall, taller than the dialog.
  await expect.poll(() => page.evaluate(() => {
    const sheet = document.querySelector('[data-testid="athlete-feedback-sheet"]')!;
    const m = sheet.querySelector('[data-testid="body-map"]')!.getBoundingClientRect();
    const b = sheet.querySelector('.g-sheet-body')!.getBoundingClientRect();
    return m.top >= b.top - 1 && m.bottom <= b.bottom + 1;
  }), { timeout: 3000 }).toBe(true);
  await page.screenshot({ path: `test-results/feedback-pain-reveal-${test.info().project.name}.png` });
});
