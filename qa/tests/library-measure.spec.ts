import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// The Library's distance/time filter (owner 2026-11-21): every type whose workouts are measured both ways has a
// "לפי מרחק / לפי זמן" chip row; a chip lists exactly the number it shows. One run per project (phone, computer).

const OUT = process.env.QA_SHOTS ?? 'test-results/library-measure';

test.use({ storageState: authFile('coach') });

test('every type measured both ways filters by distance and by time, each chip listing its number', async ({ page }, info) => {
  const name = info.project.name;
  await page.goto('/planning/templates');
  const types = ['easy', 'intervals', 'tempo', 'long', 'recovery', 'fartlek'];
  for (const type of types) {
    await page.getByTestId(`lr-type-${type}`).filter({ visible: true }).first().click();
    const row = page.getByTestId('lr-measures').filter({ visible: true });
    await expect(row, `${type} has the distance/time chips`).toBeVisible();
    for (const label of ['לפי מרחק', 'לפי זמן']) {
      const chip = row.getByRole('button', { name: new RegExp(label) });
      await chip.click();
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      const count = Number((await chip.locator('.g-num').innerText()).trim());
      await expect(page.getByTestId('lr-row').filter({ visible: true }), `${type} · ${label}`).toHaveCount(count);
      if (type === 'easy') await page.screenshot({ path: `${OUT}/${name}-easy-${label === 'לפי זמן' ? 'time' : 'distance'}.png` });
      // Tapping it again shows both kinds.
      await chip.click();
      await expect(row.getByRole('button', { name: 'הכול' })).toHaveAttribute('aria-pressed', 'true');
    }
  }
});
