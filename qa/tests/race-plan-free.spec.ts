import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-03: the race calculator's plan became free (distance + goal time + strategy, no athletes) and its splits
// are the runner's own: they start as 5 km blocks, "הוספת מקטע" adds as many as wanted, ✕ removes one and km / pace
// are typed, with the gap from the goal in words. The same day the forecast breakdown table was cut on the phone
// (the time column off-screen); the plan's splits must fit the phone too. Only opens the screen: nothing is saved.
test.use({ storageState: authFile('coach') });

test('free plan: 10K at 33:00, add and remove splits, a slower pace shows the goal gap', async ({ page }) => {
  await page.goto('/planning/race-calculator');
  await page.waitForLoadState('networkidle');
  await page.getByRole('radio', { name: 'תכנון ריצה' }).first().click();
  await expect(page.getByText('מי רץ')).toHaveCount(0);
  await page.getByRole('radio', { name: '10 ק"מ' }).first().click();
  await page.getByLabel('זמן מטרה').first().click();
  await page.keyboard.type('3300');
  const ok = page.getByRole('button', { name: 'אישור' });
  if (await ok.isVisible().catch(() => false)) await ok.click();

  const splits = page.getByTestId('free-plan-split');
  await expect(splits).toHaveCount(2);
  await expect(page.getByRole('img', { name: 'קצב לכל ק"מ' })).toHaveCount(0);
  await page.getByTestId('free-plan-add').click();
  await page.getByTestId('free-plan-add').click();
  await expect(splits).toHaveCount(4);
  await expect(page.getByText('תואם ליעד')).toBeVisible();

  await page.getByLabel('קצב 0–5 לק"מ').fill('3:22');
  await expect(page.getByText(/איטי מהיעד ב/)).toBeVisible();
  await page.getByRole('button', { name: /^הסרת / }).first().click();
  await expect(splits).toHaveCount(3);

  await page.getByRole('button', { name: 'חשב מחדש לפי היעד' }).click();
  await expect(splits).toHaveCount(2);

  // Every split row stays inside the screen (the phone table of the forecast was cut the same day).
  const width = page.viewportSize()!.width;
  for (const box of await splits.evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().toJSON() as DOMRect)))
    expect(box.right).toBeLessThanOrEqual(width + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
});
